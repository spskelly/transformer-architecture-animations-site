// S1-06 scene: cells vs weights. The grid's cells are activations that re-pattern when the prompt
// changes (beats 01, 02, 04); the weights are drawn as identical-per-row arrows between vertically
// adjacent cells plus the embedding and unembedding slabs, and they never move while prompts swap
// (beats 03, 04). Shape as the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds beats and camera; cues.js every time-shaped value; weights.js the pure geometry data.
//   - build(ctx) checks ctx first, makes objects only from core factories and ctx.THREE, materials only
//     from ctx.materials; a throw midway disposes and detaches what was made, then rethrows.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
// Local workarounds for missing core features are listed in NEEDS-CORE.md (barcode re-seeding by
// swapping the grid's face textures, a barcode-to-outline face multiplier, own token labels, weight
// arrows, matrix slabs).
import { defineScene, THEMES, createGrid, makeLabel, disposeLabel, barcodePixels, BARCODE_W, BARCODE_H, CELL } from 'core';
import meta from './meta.js';
import {
  PROMPTS, NX, NY, ROW_LABELS, ROW_GUTTER, WORLD_Y, GRID_SEED, ARROW_ROWS, HIGHLIGHT, SLABS, READOUT, BRACKET, TEXT, DUST,
  colX, cellPattern, cellBuild, columnDim, cellGlow, faceOpacity, tokenLabels, distinctTokens, tagState,
  bracketState, arrowState, highlight, slabState, readoutState, dustMotion,
} from './cues.js';
import { arrowShaft, fanSegments, slabLines } from './weights.js';

const WHO = 's1-06-cells-vs-weights';
const TOKEN_Y = -0.95;                   // core grid token label offset below row 0
const LABEL_Z = 0.3;
const SLAB = { w: (NX - 1) * 2.2 + CELL.w + 0.8, h: 0.34, z: 0.1, labelGap: 0.35 };
// Opacities of the weight marks and muted labels, per theme blending. Fix round 1 (2026-10-20): the light
// theme's fans read faint at 0.6 and the dim-coloured labels were low contrast, so light arrows are scaled
// up (shaftK, fanK, capped at 1) and muted labels draw in ink at a reduced opacity (muted) in both themes.
const LOOK = {
  additive: { slabFill: 0.14, slabEdge: 0.85, slabTicks: 0.42, fanHl: 0.95, shaftHl: 1, shaftK: 1, fanK: 1, muted: 0.6 },
  normal: { slabFill: 0.24, slabEdge: 1, slabTicks: 0.7, fanHl: 1, shaftHl: 1, shaftK: 1.06, fanK: 1.67, muted: 0.95 },
};
const PUNCT = /^[.,;:!?]$/u;              // punctuation-only tokens draw larger (TEXT.punct)
const ELIDED = /^(?:…|\.{3})$/u;          // elision row labels draw larger and lift (as core grid does)

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || ['points', 'figureLine', 'figureFill'].some((k) => typeof materials[k] !== 'function')) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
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
  const cleanup = () => runAll([...disposers.slice().reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it
    const look = LOOK[theme.blending];

    const mat = (kind, token) => {
      const m = kind === 'line' ? materials.figureLine(token) : materials.figureFill(token);
      disposers.push(() => m.dispose());
      return m;
    };
    const geo = (g) => { disposers.push(() => g.dispose()); return g; };
    const label = (text, height, color, weight = 500) => {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.userData.text = text;
      return s;
    };
    const lineGeo = (arr) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      return g;
    };

    // Background dust: rng(seed) is the only randomness. The scene asked for the material, so it frees it.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = lineGeo(pos);
    const dustMat = materials.points();
    disposers.push(() => dustMat.dispose());
    const dust = new THREE.Points(dustGeo, dustMat);
    root.add(dust);
    made.push(dust);

    const world = new THREE.Group();
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);

    // The grid, without its own token labels (the scene swaps them). It frees its own parts on dispose.
    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());
    const { rowY } = grid.layout;

    // Barcode faces and one texture set per prompt. Prompt A's are the grid's own (same seed formula);
    // B's and C's are the scene's (NEEDS-CORE 1). update() points each face at the prompt it shows.
    const faces = Array.from({ length: NX }, () => new Array(NY).fill(null));
    world.traverse((o) => {
      if (o.userData.role === 'face' && o.parent && o.parent.userData.gridCell) {
        const { col, row } = o.parent.userData.gridCell;
        faces[col][row] = o;
      }
    });
    const texSets = PROMPTS.map(() => Array.from({ length: NX }, () => new Array(NY).fill(null)));
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        const f = faces[i][j];
        if (!f) throw new Error(`${WHO}: grid cell (${i}, ${j}) has no barcode face`);
        f.material.map.userData.key = `A:${i}:${j}`;
        texSets[0][i][j] = f.material.map;
      }
    }
    for (let p = 1; p < PROMPTS.length; p++) {
      const base = Math.imul(PROMPTS[p].seed, 100003);
      for (let i = 0; i < NX; i++) {
        for (let j = 0; j < NY; j++) {
          const tex = new THREE.DataTexture(barcodePixels((base + i * NY + j) | 0, { alphaFloor: theme.cell.barAlpha }), BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType);
          disposers.push(() => tex.dispose());
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.magFilter = THREE.LinearFilter;
          tex.minFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          tex.userData.key = `${PROMPTS[p].name}:${i}:${j}`;
          texSets[p][i][j] = tex;
        }
      }
    }

    // Row labels: the scene's own (core's are fixed at 0.42, too small at the wide shots; NEEDS-CORE 7).
    const rowLabels = [];
    for (const [k, text] of Object.entries(ROW_LABELS)) {
      const j = Number(k);
      const elided = ELIDED.test(text);
      const h = TEXT.row * (elided ? TEXT.elision : 1);
      const s = label(text, h, theme.ink, 400);
      s.userData.role = 'rowLabel';
      s.position.set(colX(0) - ROW_GUTTER, rowY(j) + (elided ? TEXT.row * 0.45 : 0), LABEL_Z);
      world.add(s);
      rowLabels.push(s);
    }

    // Token labels: one sprite per distinct text per column (a token shared by two prompts stays put).
    const tokenSprites = [];
    for (let i = 0; i < NX; i++) {
      for (const text of distinctTokens(i)) {
        const s = PUNCT.test(text) ? label(text, TEXT.token * TEXT.punct, theme.ink, 700) : label(text, TEXT.token, theme.ink);
        s.userData.role = 'token';
        s.userData.col = i;
        s.position.set(colX(i), rowY(0) + TOKEN_Y, LABEL_Z);
        world.add(s);
        tokenSprites.push({ s, i, text });
      }
    }

    // "prompt A/B/C" tag, top left of the grid, left edge on the grid's left edge.
    const tagY = rowY(NY - 1) + 1.8;
    const tags = PROMPTS.map((p, k) => {
      const s = label(`prompt ${p.name}`, TEXT.tag, theme.ink, 400);
      s.userData.role = 'tag';
      s.position.set(colX(0) - CELL.w / 2 + s.scale.x / 2, tagY, LABEL_Z);
      world.add(s);
      return { s, k };
    });

    // "activations" bracket on the right of the grid: a square bracket that draws on from its centre.
    const bx = colX(NX - 1) + CELL.w / 2 + 0.45;
    const by0 = rowY(0) - CELL.h / 2 - 0.12;
    const by1 = rowY(NY - 1) + CELL.h / 2 + 0.12;
    const half = (by1 - by0) / 2;
    const bracketGroup = new THREE.Group();
    bracketGroup.position.set(bx, by0 + half, LABEL_Z);
    world.add(bracketGroup);
    const bracketLines = new THREE.LineSegments(lineGeo(new Float32Array([
      -0.3, -half, 0, 0, -half, 0, 0, -half, 0, 0, half, 0, 0, half, 0, -0.3, half, 0,
    ])), mat('line', 'dim'));
    bracketGroup.add(bracketLines);
    const bracketLabel = label(BRACKET.text, TEXT.bracket, theme.ink, 500);
    bracketLabel.position.set(bx + 0.35 + bracketLabel.scale.x / 2, by0 + half, LABEL_Z);
    world.add(bracketLabel);

    // Weight arrows (NEEDS-CORE 3). One shaft geometry for all, one fan geometry per row, and one pair of
    // materials per row, so every arrow in a row is the same object drawn seven times.
    const shaftGeo = geo(new THREE.BufferGeometry());
    shaftGeo.setAttribute('position', new THREE.BufferAttribute(arrowShaft(), 3));
    const arrowRows = [];
    for (let rr = 0; rr < ARROW_ROWS; rr++) {
      const fanGeo = lineGeo(fanSegments(rr, rng));
      const shaftMat = mat('fill', 'ink');
      const fanMat = mat('line', 'ink');
      const groups = [];
      for (let i = 0; i < NX; i++) {
        const g = new THREE.Group();
        g.userData.weightArrow = { row: rr, col: i };
        g.position.set(colX(i), rowY(rr) + 0.5, 0.3);
        const shaft = new THREE.Mesh(shaftGeo, shaftMat);
        shaft.userData.role = 'shaft';
        const fan = new THREE.LineSegments(fanGeo, fanMat);
        fan.userData.role = 'fan';
        g.add(fan, shaft);
        world.add(g);
        groups.push(g);
      }
      arrowRows.push({ groups, shaftMat, fanMat, fanGeo });
    }
    // The highlight: a flow-coloured copy of each arrow in one row, pulsing left to right.
    const hl = [];
    for (let i = 0; i < NX; i++) {
      const g = arrowRows[HIGHLIGHT.row].groups[i];
      const sm = mat('fill', 'flow');
      const fm = mat('line', 'flow');
      const s = new THREE.Mesh(shaftGeo, sm);
      const f = new THREE.LineSegments(arrowRows[HIGHLIGHT.row].fanGeo, fm);
      s.position.z = 0.012; f.position.z = 0.012;
      s.userData.role = 'highlight'; f.userData.role = 'highlight';
      g.add(f, s);
      hl.push({ sm, fm, s, f });
    }

    // Embedding and unembedding slabs (NEEDS-CORE 4): fill, outline and seeded matrix ticks; label at left.
    const slabs = SLABS.map((sd) => {
      const g = new THREE.Group();
      g.userData.slab = sd.key;
      g.position.set(0, sd.worldY - WORLD_Y, SLAB.z);
      const fillGeo = geo(new THREE.PlaneGeometry(SLAB.w, SLAB.h));
      const fill = new THREE.Mesh(fillGeo, mat('fill', 'dim'));
      const { outline, ticks } = slabLines(SLAB.w, SLAB.h, sd.seed, rng);
      const edge = new THREE.LineSegments(lineGeo(outline), mat('line', 'ink'));
      const tick = new THREE.LineSegments(lineGeo(ticks), mat('line', 'ink'));
      g.add(fill, tick, edge);
      world.add(g);
      const s = label(sd.label, TEXT.slabLabel, theme.ink, 500);
      s.userData.slabLabel = sd.key;
      s.position.set(-SLAB.w / 2 - SLAB.labelGap - s.scale.x / 2, sd.worldY - WORLD_Y, LABEL_Z);
      world.add(s);
      return { g, fill, edge, tick, s };
    });

    // The readout, left edge at READOUT.worldX (see meta.js).
    const readout = label(READOUT.text, TEXT.readout, theme.ink, 600);
    readout.userData.role = 'readout';
    const readoutX = READOUT.worldX + readout.scale.x / 2;
    const readoutY = READOUT.worldY - WORLD_Y;
    readout.position.set(readoutX, readoutY, LABEL_Z);
    world.add(readout);

    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      // Every cue is computed before the first write, so a throw cannot leave a half-applied frame.
      const pattern = faces.map((col, i) => col.map((_, j) => cellPattern(t, i, j)));
      const faceK = faceOpacity(t);
      const labelsAt = Array.from({ length: NX }, (_, i) => new Map(tokenLabels(t, i).map((x) => [x.text, x])));
      const tagsAt = tags.map(({ k }) => tagState(t, k));
      const br = bracketState(t);
      const arrowsAt = arrowRows.map((_, rr) => arrowState(t, rr));
      const hlAt = hl.map((_, i) => highlight(t, i));
      const slabsAt = slabs.map((_, k) => slabState(t, k));
      const ro = readoutState(t);
      const d = dustMotion(t);

      grid.update(t, state);
      for (let i = 0; i < NX; i++) {
        for (let j = 0; j < NY; j++) {
          const f = faces[i][j];
          f.material.map = texSets[pattern[i][j]][i][j];
          f.material.opacity *= faceK;
        }
      }
      for (const { s, i, text } of tokenSprites) {
        const x = labelsAt[i].get(text);
        s.material.opacity = x.opacity;
        s.visible = x.opacity > 0.001;
        s.position.y = rowY(0) + TOKEN_Y + x.dy;
      }
      for (const s of rowLabels) s.material.opacity = look.muted * 0.9;
      tags.forEach(({ s }, k) => {
        s.material.opacity = look.muted * tagsAt[k].opacity;
        s.visible = tagsAt[k].opacity > 0.001;
        s.position.y = tagY + tagsAt[k].dy;
      });
      bracketGroup.scale.set(1, Math.max(1e-3, br.progress), 1);
      bracketLines.material.opacity = br.opacity;
      bracketGroup.visible = br.progress > 0.001 && br.opacity > 0.001;
      bracketLabel.material.opacity = look.muted * br.label;
      bracketLabel.visible = br.label > 0.001;
      arrowRows.forEach((row, rr) => {
        const a = arrowsAt[rr];
        row.shaftMat.opacity = Math.min(1, look.shaftK * a.shaft);
        row.fanMat.opacity = Math.min(1, look.fanK * a.fan);
        for (const g of row.groups) {
          g.visible = a.u > 0.001;
          g.position.z = a.z;
          g.scale.setScalar(a.scale);
        }
      });
      hl.forEach((h, i) => {
        h.sm.opacity = look.shaftHl * hlAt[i];
        h.fm.opacity = look.fanHl * hlAt[i];
        h.s.visible = hlAt[i] > 0.001;
        h.f.visible = hlAt[i] > 0.001;
        h.s.scale.setScalar(1 + 0.2 * hlAt[i]);   // the copy swells (at most 1.2x, fan stays inside the 0.9 cell half-width) as the highlight passes
        h.f.scale.setScalar(1 + 0.2 * hlAt[i]);
      });
      slabs.forEach((sl, k) => {
        const st = slabsAt[k];
        sl.g.visible = st.u > 0.001;
        sl.g.scale.set(st.scaleX, 1, 1);
        sl.fill.material.opacity = look.slabFill * st.opacity;
        sl.edge.material.opacity = look.slabEdge * st.opacity;
        sl.tick.material.opacity = look.slabTicks * st.opacity;
        sl.s.material.opacity = look.muted * st.label;
        sl.s.visible = st.label > 0.001;
      });
      readout.material.opacity = ro.opacity;
      readout.visible = ro.opacity > 0.001;
      readout.position.y = readoutY + ro.dy;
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
