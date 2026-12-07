// S1-05: horizontal flow, attention. Shape of the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera (defineScene validates them before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t; geom.js the pure paths and ribbons.
//   - build(ctx) checks ctx first, then makes objects only from core factories and ctx.THREE, with
//     materials from ctx.materials. If anything throws midway, what was made is disposed and detached.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// Local stand-ins for what core cannot draw yet (weighted arcs, reverse packets, self-loops, blocked arcs to
// any later column, query and key marks, weight bars, per-row dimming): NEEDS-CORE.md.
import { defineScene, THEMES, createGrid, createAttentionBundle, makeLabel, disposeLabel, ARC_Y } from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, FOCUS_ROW, QCOL, MASK_COL, ARCS, INTRO, QUERIES, BAR, KEY, QUERY,
  TEXT, LABEL_H, LABEL_POS, DUST, colX, rowY,
  cellBuild, rowDim, tokenOpacity, rowLabelOpacity, keyTab, barState, dashOpacity, baselineOpacity,
  weightsLabelOpacity, headsLabelOpacity, introOptions, queryState, plusState, barcodeShift, ambContributions,
  arcState, dustMotion,
} from './cues.js';
import { pathFor, ribbonData, dashKeep, drawCount, pointAt, packetPixels } from './geom.js';


const WHO = 's1-05-attention';
// Dark strokes.width is 0 (core draws 1 px lines); this scene needs line weight to carry the attention
// weight, so dark arcs are ribbons this wide at the heaviest weight's base (light uses its theme width).
const DARK_RIBBON = 0.045;
const PACKET_SIZE = 0.8;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.stroke !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];                         // objects added to root, removed on dispose
  const disposers = [];
  const cleanup = () => runAll([...disposers, ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it
    const look = materials.look;

    const world = new THREE.Group();
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Cell parts, for the per-row dim (NEEDS-CORE 6) and column 5's barcode shift after the merge.
    const cells = [];
    let face = null;
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cells.push({ row, mats: parts.map((c) => c.material) });
      if (col === QCOL && row === FOCUS_ROW) face = parts.find((c) => c.userData.role === 'face') || null;
    });
    const faceX = face ? face.position.x : 0;

    const intro = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: INTRO.layer, src: INTRO.src, targets: [...INTRO.targets], ...introOptions(),
    });
    disposers.push(() => intro.dispose());

    // Shared unit quad for tabs, stubs, bars and the dash; the packet sprite texture for this theme.
    const plane = new THREE.PlaneGeometry(1, 1);
    disposers.push(() => plane.dispose());
    const tex = new THREE.DataTexture(packetPixels(look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => tex.dispose());
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    const own = (mat) => { disposers.push(() => mat.dispose()); return mat; };
    const quad = (mat, role, col) => {
      own(mat);
      const m = new THREE.Mesh(plane, mat);
      m.userData.role = role;
      if (col !== undefined) m.userData.col = col;
      world.add(m);
      return m;
    };
    const sprite = (role) => {
      const s = new THREE.Sprite(own(materials.packet(tex)));
      s.userData.role = role;
      world.add(s);
      return s;
    };
    const label = (text, height, color, pos) => {
      const s = makeLabel(THREE, text, { height, color, weight: 500, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.userData.text = text;
      s.position.set(...pos);
      world.add(s);
      return s;
    };

    const yTop = rowY(FOCUS_ROW) + ARC_Y;
    const keys = Array.from({ length: QCOL + 1 }, (_, i) => {
      const m = quad(materials.stroke('attention'), 'key', i);
      m.position.set(colX(i), rowY(FOCUS_ROW) + KEY.dy, KEY.z);
      return m;
    });
    const bars = Array.from({ length: QCOL + 1 }, (_, i) => quad(materials.stroke('attention'), 'bar', i));
    const dash = quad(materials.figureFill('dim'), 'dash', MASK_COL);
    dash.position.set(colX(MASK_COL), BAR.base + 0.05, BAR.z);
    dash.scale.set(BAR.width, 0.07, 1);
    const baseline = quad(materials.figureFill('dim'), 'baseline');
    baseline.position.set((colX(0) + colX(MASK_COL)) / 2, BAR.base, BAR.z - 0.01);
    baseline.scale.set(colX(MASK_COL) - colX(0) + BAR.width + 0.3, 0.025, 1);
    const queries = QUERIES.map((Q) => ({ stub: quad(materials.stroke('attention'), 'query', Q.col), bead: sprite('queryBead'), Q }));

    const base = look.width > 0 ? look.width : DARK_RIBBON;
    const arcs = ARCS.map((spec) => {
      const blocked = spec.kind === 'blocked';
      const pts = pathFor(spec, colX, rowY);
      const width = base * (blocked ? 0.85 : 0.5 + 1.1 * spec.wn);
      const rd = ribbonData(pts, width, blocked ? dashKeep(pts) : undefined);
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(rd.positions, 3));
      geo.setIndex(rd.index);
      geo.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(geo, own(materials.stroke(blocked ? 'blocked' : 'attention')));
      mesh.userData.role = 'arc';
      mesh.userData.arc = spec;
      world.add(mesh);
      let packet = null, mark = null;
      if (spec.packet) { packet = sprite('packet'); packet.userData.arc = spec; }
      if (blocked) {
        const end = pts.at(-1);
        mark = label(TEXT.cross, LABEL_H.cross, theme.danger, [end[0] + 0.18, end[1] + 0.1, end[2] + 0.15]);
      }
      return { spec, blocked, pts, kept: rd.kept, geo, mesh, packet, mark };
    });

    const weightsLabel = label(TEXT.weights, LABEL_H.weights, theme.dim, LABEL_POS.weights);
    const headsLabel = label(TEXT.heads, LABEL_H.heads, theme.dim, LABEL_POS.heads);
    const plus = label(TEXT.plus, LABEL_H.plus, theme.attention, LABEL_POS.plus);
    const plusScale = [plus.scale.x, plus.scale.y];

    // Background dust last: rng(seed) is the only randomness. The scene made the material, so it disposes it.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    disposers.push(() => dustGeo.dispose());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dustMat = own(materials.points());
    const dust = new THREE.Points(dustGeo, dustMat);
    root.add(dust);
    made.push(dust);

    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: () => 1,
      glow: () => 0,                       // no flow-colour light in this scene; the merge pulse rides on amb
      amb,
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      for (const col of amb) col.fill(0);
      intro.update(t, amb);
      for (const [i, j, v] of ambContributions(t)) amb[i][j] = Math.max(amb[i][j], v);
      grid.update(t, state);
      for (const c of cells) {
        const k = rowDim(t, c.row);
        if (k < 1) for (const m of c.mats) m.opacity *= k;
      }
      if (face) face.position.x = faceX + barcodeShift(t);

      keys.forEach((m, i) => {
        const s = keyTab(t, i);
        m.material.opacity = s.opacity;
        m.scale.set(KEY.w, KEY.h * s.scale, 1);
      });
      bars.forEach((m, i) => {
        const s = barState(t, i);
        const h = Math.max(s.height, 1e-4);
        m.material.opacity = s.height > 0 ? s.opacity : 0;
        m.scale.set(BAR.width, h, 1);
        m.position.set(colX(i), BAR.base + h / 2, BAR.z);
      });
      dash.material.opacity = dashOpacity(t);
      baseline.material.opacity = baselineOpacity(t);
      queries.forEach(({ stub, bead, Q }, q) => {
        const s = queryState(t, q);
        const h = Math.max(QUERY.h * s.rise, 1e-4);
        stub.material.opacity = s.rise > 0 ? s.opacity : 0;
        stub.scale.set(QUERY.w, h, 1);
        stub.position.set(colX(Q.col) + QUERY.dx, yTop + h / 2, KEY.z + 0.36);
        const pulse = 1 + 0.12 * Math.sin(t * 4.2);
        bead.material.opacity = s.rise > 0 ? s.opacity : 0;
        bead.scale.set(QUERY.bead * pulse, QUERY.bead * pulse, 1);
        bead.position.set(colX(Q.col) + QUERY.dx, yTop + h, KEY.z + 0.38);
      });

      for (const a of arcs) {
        const s = arcState(a.spec, t);
        a.geo.setDrawRange(0, drawCount(a.kept, s.draw));
        a.mesh.material.opacity = s.opacity * (a.blocked ? look.blocked : look.arc);
        a.mesh.visible = s.opacity > 0 && s.draw > 0;
        if (a.packet) {
          a.packet.position.set(...pointAt(a.pts, 1 - s.packetU));
          a.packet.material.opacity = s.packetOpacity;
          a.packet.scale.set(PACKET_SIZE * s.packetScale, PACKET_SIZE * s.packetScale, 1);
        }
        if (a.mark) a.mark.material.opacity = s.markOpacity;
      }

      weightsLabel.material.opacity = weightsLabelOpacity(t);
      headsLabel.material.opacity = headsLabelOpacity(t);
      const p = plusState(t);
      plus.material.opacity = p.opacity;
      plus.scale.set(plusScale[0] * p.scale, plusScale[1] * p.scale, 1);

      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
