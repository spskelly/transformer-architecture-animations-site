// S1-01: tokens become numbers. The sentence types on and splits into token chips with ID readouts
// (beat 1); the embedding table slab fades in and lengthens downward (beat 2); each chip fetches its row,
// which slides out as a barcode strip (beat 3); the strips drop onto the standard grid's embedding row,
// with the rest of the grid in faint outline above (beat 4). Shape copied from scenes/s1/03-grid:
//   - meta.js holds beats and camera; cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE, with materials
//     from ctx.materials. If anything throws midway, what was made is freed and detached, then it rethrows.
//   - update(t) only sets state from cues; every property it touches is written on every frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// Local stand-ins for the storyboard's NEEDS-CORE items (table slab, text split): NEEDS-CORE.md.
import { defineScene, THEMES, CELL, createGrid, makeLabel, disposeLabel, barcodePixels, BARCODE_W, BARCODE_H } from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, IDS, EXAMPLE, GLYPHS, TEXT, CHIP, SLAB, EMB_Y, UP, DUST, K_STEPS, ID_STEPS,
  FOOT, lookFor, litOpacity, colX, slabRowY, footnoteX, footnoteY, caret, glyph, chip, idIndex, exampleAlpha, footnoteAlpha, slab, rowLight,
  rowTagAlpha, strip, embBuild, embGlow, embToken, embRowLabel, readoutAlpha, upBuild, upRowLabel, dustMotion,
} from './cues.js';

const WHO = 's1-01-tokens';
const EMB_SEED = 0;                         // grid seed of the embedding row; the strips draw the same barcodes
const UP_SEED = 1;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.cellBack !== 'function' || !materials.look) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  const s = theme.strokes;
  if (!s || materials.look.arc !== s.arc || materials.look.width !== s.width || materials.look.packet !== s.packet) {
    throw new TypeError(`${WHO}: ctx.theme "${theme.name}" is not the theme ctx.materials was built from`);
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
    const look = lookFor(theme);
    const own = (x) => { disposers.push(() => x.dispose()); return x; };
    const label = (text, opts) => {
      const s = makeLabel(THREE, text, opts);
      disposers.push(() => disposeLabel(s));
      return s;
    };
    const mono = (text, height, color) => label(text, { height, color, font: theme.fonts.mono });
    const serif = (text, height, color) => label(text, { height, color, font: theme.fonts.label });
    const flowHue = new THREE.Color(theme.flow);
    const edgeHue = new THREE.Color(theme.edge);
    const barsHue = new THREE.Color(theme.bars);
    const tmp = new THREE.Color();
    const { back: BACK, edge: EDGE, face: FACE, gain: GAIN, heat: HEAT } = theme.cell;

    const world = new THREE.Group();
    root.add(world);
    made.push(world);

    // Background dust: rng(seed) is the only randomness. Spread deep enough to sit behind the slab.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = own(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, own(materials.points()));
    root.add(dust);
    made.push(dust);

    // ---------- the table slab (local stand-in, NEEDS-CORE 1) ----------
    const slabG = new THREE.Group();
    world.add(slabG);
    const slabBox = own(new THREE.BoxGeometry(SLAB.w, SLAB.h, SLAB.d));
    const slabEdgeGeo = own(new THREE.EdgesGeometry(slabBox));
    const slabBody = new THREE.Mesh(slabBox, own(materials.cellBack()));
    const slabEdges = new THREE.LineSegments(slabEdgeGeo, own(materials.edge()));
    slabG.add(slabBody, slabEdges);
    // Row lines, top to bottom, interleaved into groups that shimmer out of phase. Density is illustrative.
    const lineGroups = [];
    for (let g = 0; g < SLAB.groups; g++) {
      const ys = [];
      for (let k = g; k < SLAB.lines; k += SLAB.groups) ys.push(SLAB.top - ((k + 0.5) / SLAB.lines) * SLAB.h);
      const arr = new Float32Array(ys.length * 6);
      ys.forEach((y, q) => arr.set([-SLAB.w / 2 + 0.3, y, SLAB.d / 2 + 0.01, SLAB.w / 2 - 0.3, y, SLAB.d / 2 + 0.01], q * 6));
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const lines = new THREE.LineSegments(geo, own(materials.edge()));
      slabG.add(lines);
      lineGroups.push({ lines, geo, first: g, n: ys.length });
    }
    // Lit rows: a bright bar and a soft halo per token, swept left to right.
    const unitPlane = own(new THREE.PlaneGeometry(1, 1));
    const litRows = IDS.map((id) => {
      const bar = new THREE.Mesh(unitPlane, own(materials.stroke('flow')));
      const halo = new THREE.Mesh(unitPlane, own(materials.stroke('flow')));
      bar.position.set(0, slabRowY(id), SLAB.d / 2 + 0.03);
      halo.position.set(0, slabRowY(id), SLAB.d / 2 + 0.02);
      slabG.add(halo, bar);
      return { bar, halo };
    });
    // Brackets and labels: height on the right, width on top.
    const bx = SLAB.w / 2 + 0.4;
    const bracketGeo = own(new THREE.BufferGeometry());
    bracketGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      bx, 0, 0, bx, -1, 0, bx - 0.18, 0, 0, bx, 0, 0, bx - 0.18, -1, 0, bx, -1, 0,
    ]), 3));
    const sideBracket = new THREE.LineSegments(bracketGeo, own(materials.edge()));
    sideBracket.position.y = SLAB.top;
    const topY = SLAB.top + 0.4;
    const topGeo = own(new THREE.BufferGeometry());
    topGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      -SLAB.w / 2, topY, 0, SLAB.w / 2, topY, 0, -SLAB.w / 2, topY, 0, -SLAB.w / 2, topY - 0.18, 0, SLAB.w / 2, topY, 0, SLAB.w / 2, topY - 0.18, 0,
    ]), 3));
    const topBracket = new THREE.LineSegments(topGeo, own(materials.edge()));
    slabG.add(sideBracket, topBracket);
    const sideLabel = serif('about 152,000 rows', 0.46, theme.dim);
    // Upper right, clear of the chips (which sit in front of the slab) and of the lit-row tag above it.
    sideLabel.position.set(bx + 0.35 + sideLabel.scale.x / 2, SLAB.top - 2.2, 0);
    const topLabel = serif('2,560 numbers per row', 0.46, theme.dim);
    topLabel.position.set(0, topY + 0.45, 0);
    const rowTag = serif(`row ${IDS[EXAMPLE]}`, 0.4, theme.ink);
    rowTag.position.set(bx + 0.35 + rowTag.scale.x / 2, slabRowY(IDS[EXAMPLE]), 0.1);
    slabG.add(sideLabel, topLabel, rowTag);

    // ---------- chips, glyphs, caret, footnote ----------
    const chipBox = own(new THREE.BoxGeometry(CHIP.w, CHIP.h, CHIP.d));
    const chipEdgeGeo = own(new THREE.EdgesGeometry(chipBox));
    const chips = TOKENS.map((_, i) => {
      const g = new THREE.Group();
      const back = new THREE.Mesh(chipBox, own(materials.cellBack()));
      const edges = new THREE.LineSegments(chipEdgeGeo, own(materials.edge()));
      g.add(back, edges);
      const ids = ID_STEPS[i].map((s) => {
        const l = mono(s, CHIP.idH, theme.dim);
        l.position.set(0, CHIP.idDy, CHIP.textDz);
        g.add(l);
        return l;
      });
      let example = null;
      if (i === EXAMPLE) {
        example = serif('(example ID)', CHIP.exH, theme.dim);
        example.position.set(0, CHIP.exDy, CHIP.textDz);
        g.add(example);
      }
      world.add(g);
      return { g, back, edges, ids, example };
    });
    const glyphs = GLYPHS.map((G) => {
      const s = mono(G.ch, TEXT.h, theme.ink);
      world.add(s);
      return { s, sx: s.scale.x, sy: s.scale.y };
    });
    const caretMesh = new THREE.Mesh(unitPlane, own(materials.stroke('flow')));
    caretMesh.scale.set(0.05, TEXT.h * 0.78, 1);
    world.add(caretMesh);
    const footnote = serif('word split and IDs are illustrative', 0.36, theme.dim);
    world.add(footnote);

    // ---------- strips: one cell each, barcodes identical to the embedding row's ----------
    const cellBox = own(new THREE.BoxGeometry(CELL.w, CELL.h, CELL.d));
    const cellEdgeGeo = own(new THREE.EdgesGeometry(cellBox));
    const faceGeo = own(new THREE.PlaneGeometry(CELL.w * 0.92, CELL.h * 0.7));
    const strips = TOKENS.map((_, i) => {
      const g = new THREE.Group();
      const map = own(new THREE.DataTexture(barcodePixels((EMB_SEED + i) | 0, { alphaFloor: theme.cell.barAlpha }), BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType));
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearFilter;
      map.generateMipmaps = false;
      map.needsUpdate = true;
      const back = new THREE.Mesh(cellBox, own(materials.cellBack()));
      const face = new THREE.Mesh(faceGeo, own(materials.cellBars(map)));
      face.position.z = CELL.d / 2 + 0.01;
      const edges = new THREE.LineSegments(cellEdgeGeo, own(materials.edge()));
      g.add(back, face, edges);
      world.add(g);
      return { g, back, face, edges };
    });

    // ---------- the grid: embedding row (barcode) and faint outline rows above ----------
    const embWorld = new THREE.Group();
    embWorld.position.y = EMB_Y;
    world.add(embWorld);
    const emb = createGrid({
      THREE, parent: embWorld, materials, theme, columns: NX, rows: 1,
      tokens: [...TOKENS], rowLabels: { 0: 'emb' }, cellMode: 'barcode', seed: EMB_SEED,
    });
    disposers.push(() => emb.dispose());
    const upWorld = new THREE.Group();
    upWorld.position.y = EMB_Y + 1;
    world.add(upWorld);
    const up = createGrid({
      THREE, parent: upWorld, materials, theme, columns: NX, rows: UP.rows,
      rowLabels: { ...UP.labels }, cellMode: 'outline', seed: UP_SEED,
    });
    disposers.push(() => up.dispose());
    // The outline rows must read as faint in both looks; createGrid has no overall opacity, so the scene
    // scales the cell materials after each grid update (NEEDS-CORE 3). Collected once, after build.
    const upMats = [];
    upWorld.traverse((o) => { if (o.material && !o.isSprite) upMats.push(o.material); });
    const readout = mono('2,560', 0.36, theme.ink);
    readout.position.set(colX(EXAMPLE), EMB_Y + 0.5, 0.4);
    world.add(readout);

    const embState = {
      build: (i) => embBuild(now, i), dim: () => 1, glow: (i) => embGlow(now, i),
      tokenOpacity: (i) => embToken(now, i), rowLabelOpacity: () => embRowLabel(now),
    };
    const upState = {
      build: (i, j) => upBuild(now, i, j), dim: () => 1, glow: () => 0, rowLabelOpacity: () => upRowLabel(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;

      // Slab
      const sl = slab(t);
      slabG.position.z = sl.z;
      const h = SLAB.h * sl.grow;
      slabBody.scale.y = sl.grow;
      slabEdges.scale.y = sl.grow;
      slabBody.position.y = SLAB.top - h / 2;
      slabEdges.position.y = SLAB.top - h / 2;
      slabBody.material.opacity = look.slabBack * sl.alpha;
      slabEdges.material.opacity = look.slabEdge * sl.alpha;
      const shown = Math.floor(SLAB.lines * sl.grow + 1e-9);
      lineGroups.forEach((lg, g) => {
        const n = Math.max(0, Math.min(lg.n, Math.ceil((shown - lg.first) / SLAB.groups)));
        lg.geo.setDrawRange(0, n * 2);
        lg.lines.material.opacity = look.lines * sl.alpha * sl.shimmer[g];
      });
      sideBracket.scale.y = h;
      sideBracket.material.opacity = look.bracket * sl.labels;
      topBracket.material.opacity = look.bracket * sl.labels;
      sideLabel.material.opacity = sl.labels;
      topLabel.material.opacity = sl.labels;
      rowTag.material.opacity = rowTagAlpha(t);
      const rowW = SLAB.w - 0.3;
      for (let i = 0; i < NX; i++) {
        const rl = rowLight(t, i);
        const { bar, halo } = litRows[i];
        const w = Math.max(1e-3, rowW * rl.sweep);
        bar.scale.set(w, look.rowBarH, 1);
        halo.scale.set(w, 0.34, 1);
        bar.position.x = -rowW / 2 + w / 2;
        halo.position.x = bar.position.x;
        bar.material.opacity = litOpacity(look, 'rowLit', rl.strength);
        halo.material.opacity = litOpacity(look, 'rowHalo', rl.strength);
        bar.visible = rl.strength > 0.001;
        halo.visible = bar.visible;
      }

      // Caret and glyphs
      const c0 = caret(t);
      caretMesh.position.set(c0.x, c0.y, 0);
      caretMesh.material.opacity = c0.opacity;
      caretMesh.visible = c0.opacity > 0.001;
      for (let g = 0; g < glyphs.length; g++) {
        const st = glyph(t, g);
        const { s, sx, sy } = glyphs[g];
        s.position.set(st.x, st.y, st.z);
        s.scale.set(sx * st.scale, sy * st.scale, 1);
        s.material.opacity = st.opacity;
        s.visible = st.opacity > 0.001;
      }

      // Chips
      for (let i = 0; i < NX; i++) {
        const c = chip(t, i);
        const ch = chips[i];
        ch.g.position.set(c.x, c.y, c.z);
        ch.back.material.opacity = look.chipBack * c.frame;
        tmp.copy(edgeHue).lerp(flowHue, c.lit);
        ch.edges.material.color.copy(tmp);
        ch.edges.material.opacity = Math.min(1, (look.chipEdge + (1 - look.chipEdge) * c.lit) * c.frame);
        const k = idIndex(t, i);
        ch.ids.forEach((l, q) => { l.material.opacity = q === k ? c.id : 0; l.visible = q === k && c.id > 0.001; });
        if (ch.example) ch.example.material.opacity = exampleAlpha(t);
        ch.g.visible = c.frame > 0.001 || c.id > 0.001;
      }
      footnote.position.set(footnoteX(t), footnoteY(t), FOOT.z);
      footnote.material.opacity = footnoteAlpha(t);

      // Strips: the grid's cell look (theme.cell), lit toward the flow colour.
      for (let i = 0; i < NX; i++) {
        const st = strip(t, i);
        const s = strips[i];
        s.g.position.set(st.x, st.y, st.z);
        s.g.scale.set(st.sx, st.sy, 1);
        s.g.visible = st.opacity > 0.001;
        const lit = st.lit;
        s.back.material.opacity = (BACK[0] + BACK[1] * lit) * st.opacity;
        tmp.copy(barsHue);
        if (HEAT > 0) tmp.lerp(flowHue, Math.min(1, lit * HEAT));
        s.face.material.color.copy(tmp.multiplyScalar(1 + lit * GAIN));
        s.face.material.opacity = Math.min(1, FACE[0] + FACE[1] * lit) * st.opacity;
        tmp.copy(edgeHue);
        if (HEAT > 0) tmp.lerp(flowHue, Math.min(1, lit * HEAT));
        s.edges.material.color.copy(tmp.multiplyScalar(1 + lit * GAIN));
        s.edges.material.opacity = Math.min(1, EDGE[0] + EDGE[1] * lit) * st.opacity;
      }

      // Grid
      emb.update(t, embState);
      up.update(t, upState);
      for (const m of upMats) m.opacity *= look.upFaint;
      readout.material.opacity = readoutAlpha(t);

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
