// s2-03 scene: what ablation means (teaching). One layer's neuron field, magnified above its cell: 13 ringed
// points are pinned to their harmless averages (a dial shows one lock), prompts change the rest but not them,
// the same pinned indices show in all 7 columns of the row, then the whole Series 2 grid with no selected neuron
// below layer 18. Every number drawn comes from ctx.data (cues.figureData); positions and values are illustrative.
//
// Shape as in scenes/_template/scene.js: check ctx, build everything under ctx.root with materials from
// ctx.materials, roll back on a failure midway, update(t) sets state from cues only, dispose frees everything.
import { defineScene, THEMES, isSeries2View, createSeries2Grid, createNeuronField, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  TOKENS, NCOLS, FOCUS_COL, ROW_KEY, ROW_Y, GRID, FIELD, EXPLODED, SHRUNK, RING_R, LABEL_H, DIAL_N, PATCH, MAG, DIAL, PROMPTS,
  figureData, pinnedLayout, pointLocal, activationTables, harmlessMeans, patternWeights, pinLock, needleValue, dialAngle,
  fieldXform, rowBuild, cueState,
} from './cues.js';
import { circlePoints, arcPoints2, makeLine, createRingSet, paintField } from './parts.js';

const WHO = 's2-03-ablation';
const BAND_KEYS = new Set(['18-25', '26-30', '31-33', '34', '35']);

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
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
  const { THREE, root, theme, materials, rng, data } = ctx;
  const fig = figureData(data);             // refuses data it cannot draw honestly, before anything is made
  const made = [];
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
    let now = 0;
    let cue = cueState(0);

    const world = new THREE.Group();
    world.name = 'world';
    root.add(world);
    made.push(world);

    const mat = (m) => { disposers.push(() => m.dispose()); return m; };
    const line = (material, points, opts) => { const l = makeLine(THREE, material, points, opts); disposers.push(l.dispose); world.add(l.obj); return l; };
    const labels = [];
    const label = (text, cueKey, { color = theme.dim, weight = 400, x = 0, y = 0, z = 0.2, align = 'center' } = {}) => {
      const s = makeLabel(THREE, text, { height: LABEL_H, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${text}`;
      s.userData.text = text;
      s.userData.cue = cueKey;
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, z);
      world.add(s);
      labels.push(s);
      return s;
    };

    // ---- the Series 2 grid (core), outline cells: the scene is about the neurons, not the cell contents ----
    const grid = createSeries2Grid({
      THREE, root: world, theme, materials, columns: NCOLS, tokens: [...TOKENS],
      origin: [...GRID.origin], scale: GRID.scale, seed: GRID.seed, cellMode: GRID.cellMode,
    });
    disposers.push(() => grid.dispose());
    grid.group.name = 'grid';
    const L = grid.layout;
    // The grid's labels are SERIES2_GRID.labelH (0.34) high, too small for the wide beat-04 shot; regrow them to LABEL_H
    // about the same anchor the grid used (row labels keep their right edge, count labels their left edge, tokens their
    // centre). NEEDS-CORE item 7 asks for a labelH option on createSeries2Grid.
    grid.group.traverse((o) => {
      if (!o.isSprite || !['rowLabel', 'countLabel', 'token'].includes(o.userData.role)) return;
      const h0 = o.scale.y, w0 = o.scale.x;
      o.scale.set(w0 * (LABEL_H / h0), LABEL_H, o.scale.z);
      if (o.userData.role === 'rowLabel') o.position.x -= (o.scale.x - w0) / 2;
      if (o.userData.role === 'countLabel') o.position.x += (o.scale.x - w0) / 2;
      if (o.userData.role === 'token') o.position.y -= (LABEL_H - h0) / 2;   // keep the top edge clear of the cells
    });

    // ---- data for the fields: one pinned list for every column, illustrative activations per column ----
    const rows = fig.rows;
    const count = fig.perLayer;
    const pinned = pinnedLayout(fig.pinned, rng, rows);
    const tables = activationTables(rng, NCOLS, count);
    const harmless = harmlessMeans(rng, pinned);
    const slot = new Int16Array(count).fill(-1);
    pinned.forEach((p, i) => { slot[p.row * FIELD.cols + p.index] = i; });
    const local = pinned.map((p) => pointLocal(p.row, p.index, rows));
    const base = new THREE.Color(theme.dim).lerp(new THREE.Color(theme.bg), 0.55);
    const top = new THREE.Color(theme.flow);

    // ---- one neuron field per column (column FOCUS_COL is the exploded one of beats 01 and 02) ----
    const ringGeo = new THREE.RingGeometry(0.72, 1, 40);
    disposers.push(() => ringGeo.dispose());
    const fields = [];
    for (let c = 0; c < NCOLS; c++) {
      const g = new THREE.Group();
      g.name = `field:${c}`;
      world.add(g);
      const field = createNeuronField({
        THREE, parent: g, materials, theme, rows, perRow: FIELD.cols, selected: pinned.map((p) => ({ row: p.row, index: p.index })),
        illustrative: true, width: FIELD.w, height: FIELD.h,
      });
      disposers.push(() => field.dispose());
      field.mesh.name = `neurons:${c}`;
      const rings = createRingSet(THREE, ringGeo, mat(materials.figureFill('ink')), pinned.length, `rings:${c}`);
      disposers.push(rings.dispose);
      world.add(rings.mesh);
      fields.push({ g, field, rings });
    }

    // ---- magnifier: a ring on the field patch, a 6x inset of the patch with its two pinned points ----
    const pitchX = FIELD.w / FIELD.cols, pitchY = FIELD.h / rows;
    const pw = PATCH.c1 - PATCH.c0 + 1, ph = PATCH.r1 - PATCH.r0 + 1;
    const magLine = mat(materials.figureLine('ink'));
    const patchC = [EXPLODED.x + ((PATCH.c0 + PATCH.c1) / 2 - (FIELD.cols - 1) / 2) * pitchX, EXPLODED.y + ((rows - 1) / 2 - (PATCH.r0 + PATCH.r1) / 2) * pitchY];
    const z2 = EXPLODED.z + 0.03;
    line(magLine, circlePoints(patchC[0], patchC[1], z2, MAG.small), { loop: true, name: 'mag:small' });
    line(magLine, circlePoints(MAG.x, MAG.y, z2, MAG.ring), { loop: true, name: 'mag:ring' });
    line(magLine, Float32Array.of(patchC[0], patchC[1] + MAG.small, z2, MAG.x, MAG.y + MAG.ring, z2), { name: 'mag:link' });
    line(magLine, Float32Array.of(patchC[0], patchC[1] - MAG.small, z2, MAG.x, MAG.y - MAG.ring, z2), { name: 'mag:link' });
    const insetG = new THREE.Group();
    insetG.name = 'inset';
    insetG.position.set(MAG.x, MAG.y, EXPLODED.z);
    world.add(insetG);
    const insetSel = pinned.filter((p) => p.index >= PATCH.c0 && p.index <= PATCH.c1 && p.row >= PATCH.r0 && p.row <= PATCH.r1)
      .map((p) => ({ row: p.row - PATCH.r0, index: p.index - PATCH.c0 }));
    const inset = createNeuronField({
      THREE, parent: insetG, materials, theme, rows: ph, perRow: pw, selected: insetSel, illustrative: true,
      width: pw * pitchX * MAG.zoom, height: ph * pitchY * MAG.zoom,
    });
    disposers.push(() => inset.dispose());
    inset.mesh.name = 'neurons:inset';
    const insetRings = createRingSet(THREE, ringGeo, mat(materials.figureFill('ink')), insetSel.length, 'rings:inset');
    disposers.push(insetRings.dispose);
    world.add(insetRings.mesh);
    insetSel.forEach((p, i) => {
      const x = MAG.x + (p.index - (pw - 1) / 2) * pitchX * MAG.zoom;
      const y = MAG.y + ((ph - 1) / 2 - p.row) * pitchY * MAG.zoom;
      insetRings.setAt(i, x, y, z2, 0.17);
    });
    insetRings.commit();

    // ---- pin dial on the dial neuron: muted arc and harmless-average mark, ink needle, muted leader ----
    const dimLine = mat(materials.figureLine('dim'));
    const a0 = dialAngle(0), a1 = dialAngle(1), ah = dialAngle(DIAL.harmless);
    line(dimLine, arcPoints2(DIAL.x, DIAL.y, z2, DIAL.r, a0, a1), { name: 'dial:arc' });
    line(dimLine, Float32Array.of(DIAL.x + Math.cos(ah) * DIAL.r * 0.8, DIAL.y + Math.sin(ah) * DIAL.r * 0.8, z2, DIAL.x + Math.cos(ah) * DIAL.r * 1.2, DIAL.y + Math.sin(ah) * DIAL.r * 1.2, z2), { name: 'dial:mark' });
    const dl = local[pinned.findIndex((p) => p.row === DIAL_N.row && p.index === DIAL_N.index)];
    line(dimLine, Float32Array.of(DIAL.x - DIAL.r - 0.08, DIAL.y, z2, EXPLODED.x + dl[0] + 0.09, EXPLODED.y + dl[1], z2), { name: 'dial:leader' });
    const needleMat = mat(materials.figureLine('ink'));
    const needle = line(needleMat, new Float32Array(6), { name: 'dial:needle' });

    // ---- beat 04 accent edge on the band rows (no beat-03 link line: owner ruling, nothing crosses columns) ----
    const edgeMat = mat(materials.figureLine('flow'));
    const ex0 = L.colX(0) - L.cellSize.w / 2 - 0.08, ex1 = L.colX(NCOLS - 1) + L.cellSize.w / 2 + 0.06;   // clear of the count labels
    const ey0 = L.rowY('18-25') - L.cellSize.h / 2 - 0.12, ey1 = L.rowY('35') + L.cellSize.h / 2 + 0.12;
    line(edgeMat, Float32Array.of(ex0, ey0, 0.3, ex1, ey0, 0.3, ex1, ey1, 0.3, ex0, ey1, 0.3), { loop: true, name: 'band-edge' });

    // ---- labels (all LABEL_H high; text and numbers from figureData) ----
    const fl = EXPLODED.x - FIELD.w / 2;
    const zf = EXPLODED.z + 0.05;
    label(fig.noneRemoved, 'noneRemoved', { x: fl, y: EXPLODED.y + 0.95, z: zf, align: 'left' });
    const illusTag = label(fig.illus, 'illus', { x: fl, y: EXPLODED.y + 1.6, z: zf, align: 'left' });
    label(PROMPTS[0], 'promptA', { color: theme.ink, weight: 500, x: 0, y: EXPLODED.y + 2.25, z: zf });
    label(PROMPTS[1], 'promptB', { color: theme.ink, weight: 500, x: 0, y: EXPLODED.y + 2.25, z: zf });
    label(fig.pinnedText, 'pinnedText', { color: theme.ink, x: fl, y: EXPLODED.y - 0.95, z: zf, align: 'left' });
    label(fig.dialTitle, 'dial', { x: DIAL.x - DIAL.r - 0.35, y: DIAL.y - DIAL.r - 0.45, z: zf, align: 'left' });   // under the dial, starting right of the pinned-count label (above it, it ran into the field's top label)
    label(fig.harmless, 'dial', { x: DIAL.x + Math.cos(ah) * DIAL.r * 1.25 + 0.08, y: DIAL.y + Math.sin(ah) * DIAL.r * 1.25, z: zf, align: 'left' });
    const rowL = L.colX(0) - L.cellSize.w / 2, rowR = L.colX(NCOLS - 1) + L.cellSize.w / 2;
    label(fig.everyCol, 'everyCol', { x: rowL, y: ROW_Y + 0.8, z: 1, align: 'left' });
    label(fig.oneLayer, 'oneLayerClose', { color: theme.ink, x: rowR, y: ROW_Y + 0.8, z: 1, align: 'right' });
    let rightX = -Infinity;
    grid.group.traverse((o) => { if (o.isSprite && o.userData.role === 'countLabel') rightX = Math.max(rightX, o.position.x + o.scale.x / 2); });
    rightX += 1.0;   // a clear gap, so "8 layers" and the tag beside it do not read as one phrase
    label(fig.oneLayer, 'oneLayerWide', { color: theme.ink, x: rightX, y: ROW_Y, align: 'left' });
    label(fig.illusWide, 'illusWide', { x: rightX, y: ROW_Y - 0.55, align: 'left' });
    label(fig.numbering, 'numberingClose', { x: rowL, y: ROW_Y - 0.8, z: 1, align: 'left' });   // under the row: beside the row label it ran off frame
    label(fig.numbering, 'numberingWide', { x: rowL, y: L.rowY('35') + 0.75, align: 'left' });   // over the top row: right-aligned to the row labels it sat at the left edge
    label(fig.belowText, 'belowTag', { color: theme.ink, x: rightX, y: L.rowY('1-16'), align: 'left' });   // ink: in dim it did not read
    label(fig.aboveText, 'aboveTag', { color: theme.ink, x: rightX, y: L.rowY('31-33'), align: 'left' });
    label(fig.tokenNote, 'tokenNote', { color: theme.ink, x: rightX, y: L.tokenY, align: 'left' });   // beside the token row: under it sat in the caption zone

    // ---- per-frame state ----
    const gridState = {
      build: (_c, key) => rowBuild(now, key) * cue.master,
      dim: () => 1,
      glow: (c, key) => {
        if (!BAND_KEYS.has(key)) return 0;
        const focus = key === ROW_KEY && c === FOCUS_COL ? 0.3 * (1 - cue.bandEdge) * rowBuild(now, key) : 0;
        return Math.min(1, focus + 0.3 * cue.bandEdge);
      },
      // The highlighted row's labels wait for beat 03: in the close shots of beats 01 and 02 they would sit off frame.
      rowLabelOpacity: (key) => 0.9 * rowBuild(now, key) * (key === ROW_KEY ? cue.oneLayer : cue.master),
      countLabelOpacity: (key) => 0.9 * rowBuild(now, key) * (key === ROW_KEY ? cue.oneLayer : cue.master),
    };
    const weightsNow = [1, 0, 0];

    function paintColumn(c, mesh, n, indexOf) {
      const T = tables[c];
      const [w0, w1, w2] = weightsNow;
      const lock = pinLock(now);
      paintField(mesh, n, (q) => {
        const k = indexOf(q);
        const v = w0 * T[0][k] + w1 * T[1][k] + w2 * T[2][k];
        const s = slot[k];
        return s < 0 ? v : v + (harmless[s] - v) * lock;
      }, base, top);
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      cue = cueState(t);
      const w = patternWeights(t);
      weightsNow[0] = w[0]; weightsNow[1] = w[1]; weightsNow[2] = w[2];
      grid.update(t, gridState);

      for (let c = 0; c < NCOLS; c++) {
        const { g, field, rings } = fields[c];
        const xf = fieldXform(t, c, NCOLS);
        const op = cue.fields[c];
        g.position.set(L.colX(c) + xf.x, xf.y, xf.z);
        g.scale.set(xf.sx, xf.sy, 1);
        field.update(t, { opacity: op });
        paintColumn(c, field.mesh, count, (k) => k);     // always, so the colours are a pure function of t
        const r = RING_R.shrunk + (RING_R.exploded - RING_R.shrunk) * (xf.sx - SHRUNK.sx) / (1 - SHRUNK.sx);
        local.forEach(([lx, ly], i) => rings.setAt(i, g.position.x + lx * xf.sx, xf.y + ly * xf.sy, xf.z + 0.03, r));
        rings.commit();
        rings.mesh.material.opacity = Math.min(cue.rings, xf.presence * cue.master);
        rings.mesh.visible = rings.mesh.material.opacity > 0;
      }

      inset.update(t, { opacity: cue.mag });
      paintColumn(FOCUS_COL, inset.mesh, pw * ph, (q) => (PATCH.r0 + Math.floor(q / pw)) * FIELD.cols + PATCH.c0 + (q % pw));
      insetRings.mesh.material.opacity = cue.mag;
      insetRings.mesh.visible = cue.mag > 0;
      magLine.opacity = cue.mag;
      dimLine.opacity = cue.dial * 0.85;
      needleMat.opacity = cue.dial;
      const a = dialAngle(needleValue(t));
      const np = needle.geo.getAttribute('position');
      np.array.set([DIAL.x, DIAL.y, z2, DIAL.x + Math.cos(a) * DIAL.r * 0.92, DIAL.y + Math.sin(a) * DIAL.r * 0.92, z2]);
      np.needsUpdate = true;
      // The illustrative tag follows the focus field down to the row in beat 03 (review: keep it near its row).
      const sh = fieldXform(t, FOCUS_COL, NCOLS);
      const k = (EXPLODED.y - sh.y) / (EXPLODED.y - ROW_Y);
      illusTag.position.set(fl + (rowL - fl) * k + illusTag.scale.x / 2, EXPLODED.y + 1.6 + (ROW_Y + 1.45 - EXPLODED.y - 1.6) * k, zf + (1 - zf) * k);
      edgeMat.opacity = cue.bandEdge * 0.7;
      for (const s of labels) s.material.opacity = cue[s.userData.cue] * 0.92;
      for (const o of world.children) if (o.isLine) o.visible = o.material.opacity > 0;
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    update(0);
    return { update, dispose };
  }
}

export default defineScene(meta, build);
