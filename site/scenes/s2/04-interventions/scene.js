// s2-04 scene: three kinds of intervention (teaching). One Series 2 grid shows, in turn, the 500 neurons (a field of
// 9,728 points per real layer in each band-row cell, the band counts from the data, the same indices in every column,
// a magnifier on layer 34), the direction-ablation flood over every cell including the embedding row, and the weight
// edits as two strokes per row between rows (with "x N" for compressed rows, 72 in all). Beat 05 sets the three side
// by side as mini grids. Every number drawn comes from ctx.data (cues.figureData).
//
// Shape as in scenes/_template/scene.js: check ctx, build everything under ctx.root with materials from
// ctx.materials, roll back on a failure midway, update(t) sets state from cues only, dispose frees everything.
import { defineScene, THEMES, isSeries2View, createSeries2Grid, createNeuronField, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  TOKENS, NCOLS, GRID, BAND_KEYS, STROKE_KEYS, ZERO_KEYS, MAG_COL, MAG_KEY, INNER, FIELD_Z, MARKER, MAG, STROKE, FLOOD_Z,
  MINI, LABEL_H, KEYS, figureData, c12Note, selection, drawnSelection, cellPoint, FIELD_COL, rowBuild, miniBuild, floodRow, miniFloodRow, strokeDraw,
  miniStrokeDraw, mainXform, cueState, strokeLabel,
} from './cues.js';
import { makeLine, rectPoints, createQuadSet, createRingSet } from './parts.js';

const WHO = 's2-04-interventions';
const BAND = new Set(BAND_KEYS);
// Flood shade opacity: 0.42 on dark; light needs 0.6 for the navy shade to read as colour, not grey (shot loop).
const FLOOD_ALPHA = { dark: 0.42, light: 0.6 };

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
  const fig = figureData(data);              // refuses data it cannot draw honestly, before anything is made
  const c12 = c12Note(data);
  const sel = selection(fig, rng);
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
    const line = (parent, material, points, opts) => { const l = makeLine(THREE, material, points, opts); disposers.push(l.dispose); parent.add(l.obj); return l; };
    const labels = [];
    const label = (text, cueKey, { color = theme.dim, weight = 400, x = 0, y = 0, z = 0.6, align = 'center' } = {}) => {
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
    const plane = new THREE.PlaneGeometry(1, 1);
    disposers.push(() => plane.dispose());
    const ringGeo = new THREE.RingGeometry(0.7, 1, 40);
    disposers.push(() => ringGeo.dispose());

    // ---- three groups: the main grid (shrinks into the left mini grid in beat 05), and the other two mini grids ----
    const groups = [0, 1, 2].map((i) => {
      const g = new THREE.Group();
      g.name = `grid-group:${i}`;
      world.add(g);
      return g;
    });
    groups[1].position.set(MINI.xs[1], MINI.y, 0);
    groups[2].position.set(MINI.xs[2], MINI.y, 0);
    for (const g of [groups[1], groups[2]]) g.scale.setScalar(MINI.scale);
    const grids = groups.map((g, i) => {
      const grid = createSeries2Grid({
        THREE, root: g, theme, materials, columns: NCOLS, tokens: [...TOKENS],
        origin: [...GRID.origin], scale: GRID.scale, seed: GRID.seed + i, cellMode: GRID.cellMode,
      });
      disposers.push(() => grid.dispose());
      grid.group.name = `grid:${i}`;
      return grid;
    });
    const L = grids[0].layout;
    const cw = L.cellSize.w, ch = L.cellSize.h;
    // The grid's labels are SERIES2_GRID.labelH (0.34) high, under 12 px of glyph at these cameras; regrow the main
    // grid's to LABEL_H about the same anchors (row labels keep their right edge, count labels their left, tokens their
    // top). The mini grids' labels stay hidden (NEEDS-CORE item 6 asks for a labelH option).
    grids[0].group.traverse((o) => {
      if (!o.isSprite || !['rowLabel', 'countLabel', 'token'].includes(o.userData.role)) return;
      const h0 = o.scale.y, w0 = o.scale.x;
      o.scale.set(w0 * (LABEL_H / h0), LABEL_H, o.scale.z);
      if (o.userData.role === 'rowLabel') o.position.x -= (o.scale.x - w0) / 2;
      if (o.userData.role === 'countLabel') o.position.x += (o.scale.x - w0) / 2;
      if (o.userData.role === 'token') o.position.y -= (LABEL_H - h0) / 2;
    });
    let rightX = -Infinity;
    grids[0].group.traverse((o) => { if (o.isSprite && o.userData.role === 'countLabel') rightX = Math.max(rightX, o.position.x + o.scale.x / 2); });
    rightX += 0.35;

    // ---- the neuron field: ONE column (FIELD_COL), 1 in SAMPLE neurons of each of layers 18 to 35, each layer placed
    // in its band row's cell. The other columns hold the same set and say so ("same set in every column"). Budget:
    // 18 x 4,864 = 87,552 quads (cues.js BUDGET; 7 full columns were 1.2M and blew the contract timeout).
    const rowsSpec = fig.rows;
    const dsel = drawnSelection(fig, sel);
    const per = fig.drawnPerLayer;
    const selected = [];
    dsel.forEach((list, r) => list.forEach((index) => selected.push({ row: r, index })));
    const rowCounts = rowsSpec.map((r, i) => ({ lit: dsel[i].length, real: r.real, layers: r.layersInBand }));
    const fg = new THREE.Group();
    fg.name = 'field';
    groups[0].add(fg);
    const field = createNeuronField({ THREE, parent: fg, materials, theme, rows: rowsSpec.length, perRow: per, selected, rowCounts });
    disposers.push(() => field.dispose());
    field.mesh.name = 'neurons:field';
    field.mesh.userData.column = FIELD_COL;
    const M = new THREE.Matrix4();
    const x0 = L.colX(FIELD_COL);
    rowsSpec.forEach((row, r) => {
      const lit = new Set(dsel[r]);
      for (let k = 0; k < per; k++) {
        const p = cellPoint(row, k, per);
        const s = lit.has(k) ? MARKER : 1;
        M.makeScale(p.w * s, p.h * s, 1);
        M.setPosition(x0 + p.x, p.y + L.rowY(row.key), FIELD_Z);
        field.mesh.setMatrixAt(r * per + k, M);
      }
    });
    field.mesh.instanceMatrix.needsUpdate = true;
    const fields = [field];

    // ---- the link: one marked index of layer 34 (the one nearest the cell centre), ringed in all 7 columns ----
    const r34 = rowsSpec.findIndex((r) => r.key === MAG_KEY);
    // A drawn neuron (in the 1 in SAMPLE picture), so the ring in the field column sits on a drawn mark.
    const linkK = [...dsel[r34]].sort((a, b) => {
      const pa = cellPoint(rowsSpec[r34], a, per), pb = cellPoint(rowsSpec[r34], b, per);
      return (Math.abs(pa.x) + Math.abs(pa.y)) - (Math.abs(pb.x) + Math.abs(pb.y)) || a - b;
    })[0];
    const lp = cellPoint(rowsSpec[r34], linkK, per);
    const lpFull = cellPoint(rowsSpec[r34], linkK * (fig.perLayer / per), fig.perLayer);   // the same neuron in the full inset
    const ringMat = mat(materials.figureFill('ink'));
    const rings = createRingSet(THREE, ringGeo, ringMat, NCOLS + 1, 'link-rings');
    disposers.push(rings.dispose);
    world.add(rings.mesh);
    const linkPts = new Float32Array(NCOLS * 3);
    for (let c = 0; c < NCOLS; c++) {
      linkPts.set([L.colX(c) + lp.x, L.rowY(MAG_KEY) + lp.y, FIELD_Z + 0.05], c * 3);
      rings.setAt(c, L.colX(c) + lp.x, L.rowY(MAG_KEY) + lp.y, FIELD_Z + 0.06, 0.075);
    }
    rings.setAt(NCOLS, MAG.x + lpFull.x * MAG.zoom, MAG.y + lpFull.y * MAG.zoom, MAG.z + 0.03, 0.17);
    rings.commit();
    const linkMat = mat(materials.figureLine('dim'));
    const link = line(world, linkMat, linkPts, { name: 'link' });

    // ---- magnifier: the 9,728 points of layer 34 in column 4, zoomed, at the same indices (local, NEEDS-CORE item 2) ----
    // Two meshes, colours from theme tokens: every point in a dim mix of theme.dim and theme.bg, the 69 lit ones again
    // on top in theme.flow at marker size (review 2026-10-20: no hex literal for a base colour).
    const insetMat = mat(materials.cellBack());
    insetMat.color.set(theme.dim).lerp(new THREE.Color(theme.bg), 0.55);
    const insetLitMat = mat(materials.cellBack());
    insetLitMat.color.set(theme.flow);
    const inset = new THREE.InstancedMesh(plane, insetMat, fig.perLayer);
    inset.name = 'neurons:inset';
    inset.frustumCulled = false;
    disposers.push(() => inset.dispose());
    const insetLit = new Uint8Array(fig.perLayer);
    for (const k of sel[r34]) insetLit[k] = 1;
    const insetTop = new THREE.InstancedMesh(plane, insetLitMat, sel[r34].length);
    insetTop.name = 'neurons:inset-lit';
    insetTop.frustumCulled = false;
    disposers.push(() => insetTop.dispose());
    let j = 0;
    for (let k = 0; k < fig.perLayer; k++) {
      const p = cellPoint(rowsSpec[r34], k, fig.perLayer);
      M.makeScale(p.w * MAG.zoom, p.h * MAG.zoom, 1);
      M.setPosition(MAG.x + p.x * MAG.zoom, MAG.y + p.y * MAG.zoom, MAG.z);
      inset.setMatrixAt(k, M);
      if (!insetLit[k]) continue;
      M.makeScale(p.w * MAG.zoom * MAG.marker, p.h * MAG.zoom * MAG.marker, 1);
      M.setPosition(MAG.x + p.x * MAG.zoom, MAG.y + p.y * MAG.zoom, MAG.z + 0.01);
      insetTop.setMatrixAt(j++, M);
    }
    inset.instanceMatrix.needsUpdate = true;
    insetTop.instanceMatrix.needsUpdate = true;
    inset.userData.lit = insetLit;
    world.add(inset);
    world.add(insetTop);
    const magMat = mat(materials.figureLine('ink'));
    const iw = INNER.w * MAG.zoom + 0.16, ih = INNER.h * MAG.zoom + 0.16;
    const [sx, sy] = [L.colX(MAG_COL), L.rowY(MAG_KEY)];
    line(world, magMat, rectPoints(MAG.x, MAG.y, MAG.z, iw, ih), { loop: true, name: 'mag:frame' });
    line(world, magMat, rectPoints(sx, sy, FIELD_Z + 0.04, cw + 0.08, ch + 0.08), { loop: true, name: 'mag:source' });
    line(world, magMat, Float32Array.of(sx - cw / 2 - 0.04, sy + ch / 2 + 0.04, FIELD_Z + 0.04, MAG.x - iw / 2, MAG.y - ih / 2, MAG.z), { name: 'mag:link' });
    line(world, magMat, Float32Array.of(sx + cw / 2 + 0.04, sy + ch / 2 + 0.04, FIELD_Z + 0.04, MAG.x + iw / 2, MAG.y - ih / 2, MAG.z), { name: 'mag:link' });

    // ---- flood shade (beat 03 on the main grid, beat 05 on the middle mini grid): one quad per cell ----
    const floodAlpha = FLOOD_ALPHA[theme.name] ?? FLOOD_ALPHA.dark;
    const floodMats = [mat(materials.figureFill('attention')), mat(materials.figureFill('attention'))];
    const floods = [0, 1].map((i) => {
      const q = createQuadSet(THREE, plane, floodMats[i], NCOLS * KEYS.length, `flood:${i}`);
      disposers.push(q.dispose);
      groups[i].add(q.mesh);
      return q;
    });
    // ---- weight-edit strokes (beat 04 on the main grid, beat 05 on the right mini grid): two per row but emb ----
    // Light: strokes in ink, so they do not share the flood's attention colour (review 2026-10-20). Dark keeps attention.
    const strokeToken = theme.name === 'light' ? 'ink' : 'attention';
    const strokeMats = [mat(materials.figureFill(strokeToken)), mat(materials.figureFill(strokeToken))];
    const strokes = [0, 2].map((gi, i) => {
      const q = createQuadSet(THREE, plane, strokeMats[i], STROKE_KEYS.length * 2, `strokes:${i}`);
      disposers.push(q.dispose);
      groups[gi].add(q.mesh);
      return q;
    });
    const sx0 = L.colX(0) - cw / 2 - STROKE.pad, sx1 = L.colX(NCOLS - 1) + cw / 2 + STROKE.pad;

    // ---- labels (all LABEL_H high; text and numbers from figureData) ----
    const topY = L.rowY('35') + 0.95;
    label(fig.numbering, 'numbering', { x: L.rowLabelX, y: topY, align: 'right' });
    label(fig.tokenNote, 'tokenNote', { x: L.rowLabelX, y: L.tokenY, align: 'right' });
    fig.fieldNote.forEach((text, i) => label(text, 'fieldNote', { x: L.countLabelX, y: L.rowY(i ? '34' : '35'), align: 'left' }));
    label(fig.sameSet, 'sameSet', { x: L.colX(0) - cw / 2, y: topY, align: 'left' });
    // Rows 0 and 17 have no count label, so their tags sit at the count-label edge; 1 to 16 follows its "16 layers".
    for (const k of ZERO_KEYS) label(fig.zeroTag, 'zeroTags', { x: k === '1-16' ? rightX : L.countLabelX, y: L.rowY(k), align: 'left' }).name = `label:zero:${k}`;
    // Left of the inset, inside its height: above it they pushed the frame top past the beat-02 camera.
    label(fig.magText, 'magText', { color: theme.ink, weight: 500, x: MAG.x - iw / 2 - 0.35, y: MAG.y + 0.4, align: 'right' });
    label(fig.countNote, 'countNote', { x: MAG.x - iw / 2 - 0.35, y: MAG.y - 0.4, align: 'right' });
    label(fig.insetNote, 'magText', { x: MAG.x + iw / 2 + 0.35, y: MAG.y + 0.4, align: 'left' });
    label(fig.linkText, 'link', { x: MAG.x + iw / 2 + 0.35, y: MAG.y - 0.4, align: 'left' });
    label(fig.floodText, 'floodText', { color: theme.ink, x: 0, y: topY });
    label(fig.embFlood, 'embFlood', { x: L.countLabelX, y: L.rowY('emb'), align: 'left' });
    label(fig.edgeText, 'edgeText', { color: theme.ink, x: 0, y: topY + 0.3 });
    label(fig.embEdge, 'embEdge', { x: L.countLabelX, y: L.rowY('emb'), align: 'left' });
    const strokeLabels = fig.strokeCounts.filter((s) => s.text).map((s) => {
      const l = label(s.text, null, { color: theme.ink, x: sx1 + 0.3, y: L.rowY(s.key), align: 'left' });
      l.userData.strokeKey = s.key;
      return l;
    });
    const miniTop = MINI.y + (L.rowY('35') + ch) * MINI.scale + 0.75;
    fig.miniTitles.forEach((text, i) => label(text, 'miniTitles', { color: theme.ink, weight: 500, x: MINI.xs[i], y: miniTop }));
    label(fig.miniRows, 'miniRows', { x: 0, y: miniTop + 1.0 });
    // The tag: an accent outline on the left mini grid's "18 to 25" row, the tag and its C12 note under the grid.
    const halfW = (L.colX(NCOLS - 1) + cw / 2) * MINI.scale;
    const bandY = MINI.y + L.rowY('18-25') * MINI.scale;
    const tagMat = mat(materials.figureLine('flow'));
    line(world, tagMat, rectPoints(MINI.xs[0], bandY, 0.4, 2 * halfW + 0.16, ch * MINI.scale + 0.14), { loop: true, name: 'tag:row' });
    const under = MINI.y + (L.rowY('emb') - ch / 2) * MINI.scale - 0.62;
    label(c12.tag, 'tag', { color: theme.flow, weight: 500, x: MINI.xs[0] - halfW, y: under, align: 'left' });
    label(c12.note, 'c12', { x: MINI.xs[0] - halfW, y: under - 0.82, align: 'left' });
    // Beat 05 states count versus causal weight on screen (storyboard accuracy note; depth_distribution.shape_notes).
    label(fig.countNote, 'countNote5', { x: MINI.xs[1], y: under, align: 'center' });

    // ---- per-frame state ----
    const mainState = {
      build: (_c, key) => rowBuild(now, key) * cue.master,
      dim: () => 1,
      glow: (_c, key) => (BAND.has(key) ? cue.bandGlow : 0),
      rowLabelOpacity: (key) => 0.9 * rowBuild(now, key) * cue.gridLabels,
      countLabelOpacity: (key) => 0.9 * rowBuild(now, key) * cue.gridLabels * cue.countLabels,
      tokenOpacity: () => rowBuild(now, 'emb') * cue.gridLabels * cue.tokens,
    };
    const miniState = {
      build: (_c, key) => miniBuild(now, key) * cue.mini,
      dim: () => 1,
      glow: () => 0,
      rowLabelOpacity: () => 0,
      countLabelOpacity: () => 0,
      tokenOpacity: () => 0,
    };

    function placeFlood(q, reach) {
      let any = false;
      KEYS.forEach((key, j) => {
        const u = reach(key);
        if (u > 0) any = true;
        for (let c = 0; c < NCOLS; c++) q.setRect(j * NCOLS + c, L.colX(c) - cw / 2, L.rowY(key) - ch / 2, cw, ch * u, FLOOD_Z);
      });
      q.commit();
      return any;
    }
    function placeStrokes(q, draw) {
      let any = false;
      STROKE_KEYS.forEach((key, i) => {
        const d = draw(key);
        if (d > 0) any = true;
        STROKE.dy.forEach((dy, s) => q.setRect(i * 2 + s, sx0, L.rowY(key) + dy - STROKE.thick / 2, (sx1 - sx0) * d, STROKE.thick, STROKE.z));
      });
      q.commit();
      return any;
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      cue = cueState(t);
      const xf = mainXform(t);
      groups[0].position.set(xf.x, xf.y, 0);
      groups[0].scale.setScalar(xf.scale);
      grids[0].update(t, mainState);
      grids[1].update(t, miniState);
      grids[2].update(t, miniState);
      for (const f of fields) f.update(t, { opacity: cue.fields });
      insetMat.opacity = cue.mag;
      insetLitMat.opacity = cue.mag;
      inset.visible = cue.mag > 0;
      insetTop.visible = cue.mag > 0;
      magMat.opacity = cue.mag;
      linkMat.opacity = cue.link * 0.85;
      link.geo.setDrawRange(0, Math.max(0, Math.min(NCOLS, Math.round(1 + cue.linkProgress * (NCOLS - 1)))));
      ringMat.opacity = cue.link;
      tagMat.opacity = cue.tag;
      rings.mesh.visible = cue.link > 0;

      const f0 = placeFlood(floods[0], (key) => floodRow(t, key));
      floodMats[0].opacity = floodAlpha * cue.flood;
      floods[0].mesh.visible = f0 && floodMats[0].opacity > 0;
      const f1 = placeFlood(floods[1], (key) => miniFloodRow(t, key));
      floodMats[1].opacity = floodAlpha * cue.mini;
      floods[1].mesh.visible = f1 && floodMats[1].opacity > 0;
      const s0 = placeStrokes(strokes[0], (key) => strokeDraw(t, key));
      strokeMats[0].opacity = cue.strokes;
      strokes[0].mesh.visible = s0 && cue.strokes > 0;
      const s1 = placeStrokes(strokes[1], (key) => miniStrokeDraw(t, key));
      strokeMats[1].opacity = cue.mini;
      strokes[1].mesh.visible = s1 && cue.mini > 0;

      for (const s of labels) s.material.opacity = (s.userData.cue ? cue[s.userData.cue] : strokeLabel(t, s.userData.strokeKey)) * 0.92;
      for (const l of strokeLabels) l.visible = l.material.opacity > 0;
      world.traverse((o) => { if (o.isLine) o.visible = o.material.opacity > 0; });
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
