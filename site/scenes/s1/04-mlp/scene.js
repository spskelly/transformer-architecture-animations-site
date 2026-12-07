// S1-04: vertical flow, the MLP. Shape copied from the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera (validated by defineScene before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE, with materials from
//     ctx.materials; if anything throws midway, what was already made is disposed and detached first.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// The neuron fields, the barcode lift, the "+" glyph, the counter and the elided band are local
// workarounds (NEEDS-CORE.md).
import { defineScene, THEMES, createGrid, makeLabel, disposeLabel, barcodePixels, BARCODE_W, BARCODE_H, CELL } from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, FOCUS, SPACING_X, PER_LAYER,
  FIELD_COLS, FIELD_ROWS, FIELD_W, FIELD_H, BAR_W, BAR_H, EXPLODE_Z, IN_Y, FIELD_Y, OUT_Y, CELL_FIELD_Z, CELL_FIELD_SY,
  RATIO, FIELD_PT, HOT_PT, HOT_N, BAND_PT, LINK, SLAB_X, BAND_W, BAND_H, STEPS, ELIDED_LAYERS, COUNTER, DUST, BRACKET,
  cellBuild, columnDim, cellGlow, tokenOpacity, rowLabelOpacity, bracketAlpha, inputBar, outputBar, plusGlyph,
  fanAlpha, labelAlpha, ringAlpha, fieldState, litStart, bandDrawn, counterValue, slabAlpha, formatCount,
  activations, neuronLocal, dustMotion, outro,
} from './cues.js';

const WHO = 's1-04-mlp';
const rowY = (j) => j + WORLD_Y;
const colX = (i) => (i - FOCUS.col) * SPACING_X;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.edge !== 'function') {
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
    const dark = theme.blending === 'additive';

    // ---- helpers: every resource is registered for disposal the moment it exists ----
    const own = (x) => { disposers.push(() => x.dispose()); return x; };
    const addRoot = (o) => { root.add(o); made.push(o); return o; };
    const label = (text, height, color, role = 'label', font = theme.fonts.label) => {
      const s = makeLabel(THREE, text, { height, color, font });
      disposers.push(() => disposeLabel(s));
      s.userData.role = role;
      s.userData.text = text;
      s.userData.color = color;
      return s;
    };
    const tinted = (mat, hex) => { mat.color.set(hex); return mat; };
    const barTexture = (seed) => {
      const map = own(new THREE.DataTexture(barcodePixels(seed, { alphaFloor: theme.cell.barAlpha }), BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType));
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearFilter;
      map.generateMipmaps = false;
      map.needsUpdate = true;
      return map;
    };
    const lineGeo = (pts) => {
      const g = own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
      return g;
    };

    // ---- the grid (frees its own geometries, textures, labels and cell materials) ----
    const world = addRoot(new THREE.Group());
    world.position.y = WORLD_Y;
    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // ---- background dust (rng is the only randomness) ----
    const r = rng(DUST.seed);
    const dpos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      dpos[k * 3] = (r() - 0.5) * DUST.spread[0];
      dpos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      dpos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = own(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dustMat = own(materials.points());
    const dust = addRoot(new THREE.Points(dustGeo, dustMat));
    dust.userData.role = 'dust';

    // ---- beat 1: muted brackets on both sides of every row-6 cell ----
    const bpts = [];
    const BH = BRACKET.h, BS = BRACKET.foot, BX = BRACKET.x, BZ = CELL.d / 2 + 0.05;
    for (let i = 0; i < NX; i++) {
      for (const side of [-1, 1]) {
        const x = colX(i) + side * BX;
        bpts.push(x, IN_Y - BH, BZ, x, IN_Y + BH, BZ);
        bpts.push(x, IN_Y - BH, BZ, x - side * BS, IN_Y - BH, BZ);
        bpts.push(x, IN_Y + BH, BZ, x - side * BS, IN_Y + BH, BZ);
      }
    }
    const bracketMat = tinted(own(materials.edge()), theme.dim);
    const brackets = addRoot(new THREE.LineSegments(lineGeo(bpts), bracketMat));
    brackets.userData.role = 'brackets';

    // ---- beat 2: the focus cell's barcode (the same bars as the grid cell) and the output barcode ----
    const backGeo = own(new THREE.PlaneGeometry(BAR_W, CELL.h));
    const faceGeo = own(new THREE.PlaneGeometry(BAR_W * 0.92, BAR_H));
    const focusSeed = (Math.imul(GRID_SEED, 100003) + FOCUS.col * NY + FOCUS.row) | 0;
    const makeBar = (seed, role) => {
      const g = new THREE.Group();
      g.userData.role = role;
      const back = new THREE.Mesh(backGeo, own(materials.cellBack()));
      const face = new THREE.Mesh(faceGeo, own(materials.cellBars(barTexture(seed))));
      face.position.z = 0.01;
      face.material.color.set(theme.bars);
      if (dark) face.material.color.multiplyScalar(1.6);
      else face.material.color.lerp(new THREE.Color(theme.flow), 0.35);
      g.add(back, face);
      addRoot(g);
      return { g, back, face };
    };
    const inBar = makeBar(focusSeed, 'inputBar');
    const outBar = makeBar(focusSeed + 4201, 'outputBar');

    // Widen and narrow outlines: barcode corners to field corners.
    const hb = BAR_W / 2, hf = FIELD_W / 2;
    const barTop = IN_Y + CELL.h / 2, fBot = FIELD_Y - FIELD_H / 2, fTop = FIELD_Y + FIELD_H / 2, outBot = OUT_Y - CELL.h / 2;
    const widen = addRoot(new THREE.LineSegments(lineGeo([-hb, barTop, EXPLODE_Z, -hf, fBot, EXPLODE_Z, hb, barTop, EXPLODE_Z, hf, fBot, EXPLODE_Z]), own(materials.edge())));
    const narrow = addRoot(new THREE.LineSegments(lineGeo([-hf, fTop, EXPLODE_Z, -hb, outBot, EXPLODE_Z, hf, fTop, EXPLODE_Z, hb, outBot, EXPLODE_Z]), own(materials.edge())));
    widen.userData.role = 'fan';
    narrow.userData.role = 'fan';

    const plus = addRoot(label('+', 0.9, theme.ink, 'plus', theme.fonts.mono));
    plus.position.set(-hb + 0.25, IN_Y + 0.3, EXPLODE_Z + 0.2);
    const plusBase = plus.scale.clone();

    // ---- neuron fields: one per column, 9,728 points each, one shared layout ----
    const fpos = new Float32Array(PER_LAYER * 3);
    const rowOf = new Uint8Array(PER_LAYER);
    // A small seeded jitter (the same for every field) breaks the lattice so it does not alias into moire.
    const jit = rng(DUST.seed + 2);
    const px = FIELD_W / FIELD_COLS, py = FIELD_H / FIELD_ROWS;
    for (let k = 0; k < PER_LAYER; k++) {
      const [x, y] = neuronLocal(k);
      fpos[k * 3] = x + (jit() - 0.5) * 0.6 * px; fpos[k * 3 + 1] = y + (jit() - 0.5) * 0.6 * py; fpos[k * 3 + 2] = 0;
      rowOf[k] = Math.floor(k / FIELD_COLS);
    }
    const cBase = new THREE.Color(theme.dim).lerp(new THREE.Color(theme.bg), dark ? 0.62 : 0.3);
    const cFlow = new THREE.Color(theme.flow);
    const cHot = dark ? new THREE.Color(theme.ink) : new THREE.Color(theme.flow).lerp(new THREE.Color(theme.ink), 0.25);
    const cardGeo = own(new THREE.PlaneGeometry(FIELD_W + 0.2, FIELD_H + 0.2));
    const cardEdgeGeo = lineGeo([-1, -1, 0, 1, -1, 0, 1, -1, 0, 1, 1, 0, 1, 1, 0, -1, 1, 0, -1, 1, 0, -1, -1, 0].map((v, n) => (n % 3 === 0 ? v * (FIELD_W / 2 + 0.1) : n % 3 === 1 ? v * (FIELD_H / 2 + 0.1) : 0)));
    const fields = [];
    for (let i = 0; i < NX; i++) {
      const act = activations(i);
      const g = new THREE.Group();
      g.userData.role = 'fieldGroup';
      const card = new THREE.Mesh(cardGeo, own(materials.cellBack()));
      card.position.z = -0.02;
      const edge = new THREE.LineSegments(cardEdgeGeo, own(materials.edge()));
      edge.position.z = -0.01;
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
      const col = new Float32Array(PER_LAYER * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = own(materials.points({ size: FIELD_PT }));
      mat.vertexColors = true;
      mat.color.setRGB(1, 1, 1);
      const pts = new THREE.Points(geo, mat);
      pts.userData.role = 'field';
      pts.userData.col = i;
      pts.frustumCulled = false;
      // The brightest neurons of this column, drawn larger so the pattern reads at any size.
      const order = Array.from({ length: PER_LAYER }, (_, k) => k).sort((a, b) => act[b] - act[a] || a - b);
      const hotIdx = order.slice(0, HOT_N);
      if (!hotIdx.includes(LINK.k)) hotIdx[HOT_N - 1] = LINK.k;
      const hpos = new Float32Array(HOT_N * 3);
      hotIdx.forEach((k, n) => { hpos[n * 3] = fpos[k * 3]; hpos[n * 3 + 1] = fpos[k * 3 + 1]; hpos[n * 3 + 2] = 0.005; });
      const hgeo = own(new THREE.BufferGeometry());
      hgeo.setAttribute('position', new THREE.BufferAttribute(hpos, 3));
      const hcol = new Float32Array(HOT_N * 3);
      hgeo.setAttribute('color', new THREE.BufferAttribute(hcol, 3));
      const hmat = own(materials.points({ size: HOT_PT }));
      hmat.vertexColors = true;
      hmat.color.setRGB(1, 1, 1);
      const hot = new THREE.Points(hgeo, hmat);
      hot.userData.role = 'fieldHot';
      hot.frustumCulled = false;
      g.add(card, edge, pts, hot);
      addRoot(g);
      fields.push({ g, card, edge, pts, hot, act, col, hcol, hotIdx, start: litStart(i) });
    }

    // ---- beat 3: the traced neuron, ringed in every field and labelled; no line joins the fields ----
    const lkx = fpos[LINK.k * 3], lky = fpos[LINK.k * 3 + 1];
    const linkY = IN_Y + lky * CELL_FIELD_SY;
    const lz = CELL_FIELD_Z + 0.03;
    const lpts = [];
    const ringR = 0.14;
    const lxs = Array.from({ length: NX }, (_, i) => colX(i) + lkx / RATIO);
    // Rings only, no line between fields (owner decision 2026-10-20): the MLP never crosses columns.
    for (const x of lxs) {
      for (let s = 0; s < 20; s++) {
        const a0 = (s / 20) * Math.PI * 2, a1 = ((s + 1) / 20) * Math.PI * 2;
        lpts.push(x + ringR * Math.cos(a0), linkY + ringR * Math.sin(a0), lz, x + ringR * Math.cos(a1), linkY + ringR * Math.sin(a1), lz);
      }
    }
    // Ink in both themes and drawn over the fields: in dim they vanished on the dark fields, and the
    // field cards hid some of them in light (shots at 23.4 s, 2026-10-20).
    const ringMat = tinted(own(materials.edge()), theme.ink);
    ringMat.depthTest = false;
    const rings = addRoot(new THREE.LineSegments(lineGeo(lpts), ringMat));
    rings.userData.role = 'rings';
    rings.renderOrder = 10;

    // ---- labels ----
    // Width labels in the focus column's own gaps (they sat on neighbouring cells; review 2026-10-20):
    // below the input barcode, between the narrowing outlines above the field, above the output barcode.
    const lblIn = addRoot(label('2,560', 0.3, theme.ink));
    lblIn.position.set(0, IN_Y - CELL.h / 2 - 0.2, EXPLODE_Z);
    const lblField = addRoot(label('9,728', 0.34, theme.ink));
    lblField.position.set(0, fTop + 0.26, EXPLODE_Z);
    const lblOut = addRoot(label('2,560', 0.3, theme.ink));
    lblOut.position.set(0, OUT_Y + CELL.h / 2 + 0.2, EXPLODE_Z);
    const tag = addRoot(label('illustrative activations', 0.22, theme.dim));
    tag.position.set(-hf + 1.45, fTop + 0.24, EXPLODE_Z);
    const tagRow = addRoot(label('illustrative activations', 0.36, theme.dim));
    tagRow.position.set(colX(0) - 3.6, IN_Y, CELL_FIELD_Z);
    const lblLink = addRoot(label('same neuron', 0.42, dark ? theme.dim : theme.ink));
    lblLink.position.set(lxs[NX - 1] + 1.9, linkY, lz);

    // ---- beat 4: the slab, one band of 9,728 points per drawn layer row, and the counter ----
    const bandMat = own(materials.points({ size: BAND_PT }));
    bandMat.vertexColors = true;
    bandMat.color.setRGB(1, 1, 1);
    const grain = rng(DUST.seed + 1);
    const bands = [];
    STEPS.forEach((st, s) => {
      if (st.elided) return;
      // Column-major order, so a partly drawn band fills left to right.
      const p = new Float32Array(PER_LAYER * 3);
      let n = 0;
      for (let c = 0; c < FIELD_COLS; c++) {
        for (let rr = 0; rr < FIELD_ROWS; rr++) {
          p[n * 3] = SLAB_X + (c - (FIELD_COLS - 1) / 2) * (BAND_W / FIELD_COLS);
          p[n * 3 + 1] = rowY(st.row) + (rr - (FIELD_ROWS - 1) / 2) * (BAND_H / FIELD_ROWS);
          p[n * 3 + 2] = 0;
          n += 1;
        }
      }
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const bc = new Float32Array(PER_LAYER * 3);
      for (let k = 0; k < PER_LAYER; k++) {
        const w = 0.35 + 0.65 * grain() ** 2;
        bc[k * 3] = cBase.r + (cFlow.r - cBase.r) * w; bc[k * 3 + 1] = cBase.g + (cFlow.g - cBase.g) * w; bc[k * 3 + 2] = cBase.b + (cFlow.b - cBase.b) * w;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(bc, 3));
      geo.setDrawRange(0, 0);
      const b = addRoot(new THREE.Points(geo, bandMat));
      b.userData.role = 'band';
      b.userData.step = s;
      b.frustumCulled = false;
      bands.push({ b, s });
    });
    const gapStep = STEPS.find((st) => st.elided);
    const lblGap = addRoot(label(`${ELIDED_LAYERS} more layers`, 0.42, theme.dim));
    // Left-anchored at the slab's left edge, clear of column 6 (it touched column 6 in dark; review 2026-10-20).
    lblGap.position.set(SLAB_X - BAND_W / 2 + lblGap.scale.x / 2, rowY(gapStep.row), 0);
    const lblUnit = addRoot(label('MLP neurons', 0.42, theme.dim));

    // Counter: six digit positions (ten sprites each) and one comma, right-aligned.
    const xr = COUNTER.x + 6 * COUNTER.pitch;
    const slotX = (p) => xr - p * COUNTER.pitch + (p === 3 ? 0.25 * COUNTER.pitch : p > 3 ? 0.5 * COUNTER.pitch : 0);
    const digits = [];
    for (let p = 0; p < 7; p++) {
      if (p === 3) { digits.push(null); continue; }
      const set = [];
      for (let d = 0; d < 10; d++) {
        const s = addRoot(label(String(d), COUNTER.h, theme.ink, 'digit', theme.fonts.mono));
        s.position.set(slotX(p), COUNTER.y, 0);
        s.userData.slot = p;
        set.push(s);
      }
      digits.push(set);
    }
    const comma = addRoot(label(',', COUNTER.h, theme.ink, 'comma', theme.fonts.mono));
    comma.position.set(slotX(3), COUNTER.y, 0);
    lblUnit.position.set((slotX(0) + slotX(6)) / 2, COUNTER.y - 0.62, 0);

    // ---- grid state ----
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: (j) => rowLabelOpacity(now, j),
    };

    const lit = new Float32Array(FIELD_ROWS);
    function paintField(f, t) {
      for (let rr = 0; rr < FIELD_ROWS; rr++) {
        const s = f.start + 0.7 * (rr / (FIELD_ROWS - 1));
        const u = Math.min(1, Math.max(0, (t - s) / 0.5));
        lit[rr] = 1 - (1 - u) * (1 - u);                  // easeOut, as cues.litAmount
      }
      const { act, col } = f;
      for (let k = 0; k < PER_LAYER; k++) {
        const v = act[k] * lit[rowOf[k]];
        const c = k * 3;
        if (dark && v > 0.7) {
          const w = (v - 0.7) / 0.3;
          col[c] = cFlow.r + (cHot.r - cFlow.r) * w; col[c + 1] = cFlow.g + (cHot.g - cFlow.g) * w; col[c + 2] = cFlow.b + (cHot.b - cFlow.b) * w;
        } else {
          const w = dark ? v / 0.7 : v;
          col[c] = cBase.r + (cFlow.r - cBase.r) * w; col[c + 1] = cBase.g + (cFlow.g - cBase.g) * w; col[c + 2] = cBase.b + (cFlow.b - cBase.b) * w;
        }
      }
      f.pts.geometry.getAttribute('color').needsUpdate = true;
      const { hcol, hotIdx } = f;
      for (let n = 0; n < HOT_N; n++) {
        const k = hotIdx[n];
        const v = act[k] * lit[rowOf[k]] * (0.82 + 0.18 * Math.sin(t * 2.6 + k * 1.7));
        hcol[n * 3] = cBase.r + (cHot.r - cBase.r) * v; hcol[n * 3 + 1] = cBase.g + (cHot.g - cBase.g) * v; hcol[n * 3 + 2] = cBase.b + (cHot.b - cBase.b) * v;
      }
      f.hot.geometry.getAttribute('color').needsUpdate = true;
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      grid.update(t, state);
      const o = outro(t);
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
      dustMat.opacity = theme.dust.opacity * o;

      bracketMat.opacity = bracketAlpha(t) * o;
      brackets.visible = bracketMat.opacity > 0;

      const ib = inputBar(t);
      inBar.g.position.set(ib.x, ib.y, ib.z);
      inBar.back.material.opacity = ib.opacity * (dark ? 0.45 : 0.8);
      inBar.face.material.opacity = ib.opacity * 0.95;
      inBar.g.visible = ib.opacity > 0;
      const ob = outputBar(t);
      outBar.g.position.set(ob.x, ob.y, ob.z);
      outBar.g.scale.set(ob.sx, 1, 1);
      outBar.back.material.opacity = ob.opacity * (dark ? 0.45 : 0.8);
      outBar.face.material.opacity = ob.opacity * 0.95;
      outBar.g.visible = ob.opacity > 0;

      const fa = fanAlpha(t);
      widen.material.opacity = fa.widen;
      narrow.material.opacity = fa.narrow;
      widen.visible = fa.widen > 0;
      narrow.visible = fa.narrow > 0;
      const pg = plusGlyph(t);
      plus.material.opacity = pg.opacity;
      plus.scale.copy(plusBase).multiplyScalar(pg.scale);
      plus.visible = pg.opacity > 0;

      for (let i = 0; i < NX; i++) {
        const f = fields[i];
        const s = fieldState(t, i);
        f.g.position.set(s.x, s.y, s.z);
        f.g.scale.set(s.sx, s.sy, 1);
        f.g.visible = s.opacity > 0;
        f.card.material.opacity = s.opacity * (dark ? 0.5 : 0.85);
        f.edge.material.opacity = s.opacity * (dark ? 0.35 : 0.5);
        const dens = s.sx * s.sy;
        f.pts.material.opacity = s.opacity * (dark ? Math.min(1, Math.max(0.2, dens ** 0.8)) : Math.min(1, Math.max(0.3, dens ** 0.6)));
        f.pts.material.size = FIELD_PT * s.pt;
        f.hot.material.opacity = s.opacity;
        f.hot.material.size = HOT_PT * Math.max(0.6, s.pt);
        paintField(f, t);
      }
      ringMat.opacity = ringAlpha(t) * o;
      rings.visible = ringMat.opacity > 0;

      const la = labelAlpha(t);
      for (const [s, a] of [[lblIn, la.inW], [lblField, la.fieldW], [lblOut, la.outW], [tag, la.tag], [tagRow, la.tagRow], [lblLink, la.same * o]]) {
        s.material.opacity = a;
        s.visible = a > 0;
      }

      const sa = slabAlpha(t);
      bandMat.opacity = sa.slab * (dark ? 0.09 : 0.95);
      for (const { b, s } of bands) {
        const n = bandDrawn(t, s);
        b.geometry.setDrawRange(0, n);
        b.visible = n > 0 && sa.slab > 0;
      }
      lblGap.material.opacity = sa.gap;
      lblGap.visible = sa.gap > 0;
      lblUnit.material.opacity = sa.title;
      lblUnit.visible = sa.title > 0;

      const text = formatCount(counterValue(t));
      for (let p = 0; p < 7; p++) {
        const ch = p < text.length ? text[text.length - 1 - p] : '';
        if (p === 3) {
          comma.material.opacity = ch === ',' ? sa.counter : 0;
          comma.visible = comma.material.opacity > 0;
          continue;
        }
        for (let dd = 0; dd < 10; dd++) {
          const sp = digits[p][dd];
          sp.material.opacity = ch === String(dd) ? sa.counter : 0;
          sp.visible = sp.material.opacity > 0;
        }
      }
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
