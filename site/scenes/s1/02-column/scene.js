// S1-02: one token, one column. Shape of the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera (defineScene validates them before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t; bars.js the barcode patterns.
//   - build(ctx) checks ctx first, then makes objects only from core factories and ctx.THREE, with
//     materials from ctx.materials (never a hex literal, never `new THREE.*Material`). If anything throws
//     midway, what was already made is disposed and detached before the error propagates.
//   - update(t) only sets state from cues, so the same t always gives the same frame. The two faces that
//     redraw as a change merges are redrawn from (t-derived) values only, never from the previous frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// The column is built locally (column.js) instead of with createGrid: see NEEDS-CORE.md item 2.
// Imports: only 'core' (or 'core/<file>.js') and './<file>.js'. Use ctx.THREE, never import three.
import { defineScene, THEMES, CELL, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  TOKEN, NY, ROW_LABELS, ELIDED_ROW, ELIDED_NOTE, WORLD_Y, BAR_SEED, CHANGE_SHARE, CHANGE_STRENGTH, PLUS_X,
  ADDS, DUST,
  cellBuild, cellGlow, rowMix, mergeFlash, changeCard, embScroll, readoutOpacity, tokenOpacity, rowLabelOpacity,
  elidedNoteOpacity, streamLine, streamLabelOpacity, dustMotion,
} from './cues.js';
import { columnPatterns, changePattern, changeWeights, mixPatterns, scrollStrip, drawPattern, texWidth, BARS } from './bars.js';
import { cellGeometries, barTexture, makeCell, cellHues, applyCellLook } from './column.js';

const WHO = 's1-02-column';
const STRIP_TILES = 4;                     // the embedding face scrolls through 4 cell-widths of numbers
const ROW_LABEL = { x: -1.95, height: 0.42, elisionScale: 2.2, z: 0.2 };
const READOUT_X = 1.35;                    // left edge of the beat 01 readout, right of the embedding cell
const VALUES = '0.013  -0.207  0.094  ...';
const MAT_NEEDS = ['cellBack', 'cellBars', 'edge', 'stroke', 'points'];

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || MAT_NEEDS.some((n) => typeof materials[n] !== 'function')) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials (${MAT_NEEDS.join(', ')})`);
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
  const own = (f) => { disposers.push(f); };
  const cleanup = () => runAll([...disposers, ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const label = (text, opts) => {
      const s = makeLabel(THREE, text, opts);
      own(() => disposeLabel(s));
      return s;
    };

    // Background dust first: rng(seed) is the only randomness. Two layers at different depths drift at
    // different rates (parallax). The points materials come from the theme; the scene disposes them.
    const dusts = [];
    for (const d of DUST) {
      const r = rng(d.seed);
      const pos = new Float32Array(d.count * 3);
      for (let k = 0; k < d.count; k++) {
        pos[k * 3] = (r() - 0.5) * d.spread[0];
        pos[k * 3 + 1] = (r() - 0.5) * d.spread[1];
        pos[k * 3 + 2] = d.z0 + r() * d.spread[2];
      }
      const geo = new THREE.BufferGeometry();
      own(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = materials.points({ size: theme.dust.size * d.size });
      own(() => mat.dispose());
      const pts = new THREE.Points(geo, mat);
      root.add(pts);
      made.push(pts);
      dusts.push({ pts, d });
    }

    const world = new THREE.Group();
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);

    const geos = cellGeometries(THREE, own);
    const hues = cellHues(THREE, theme);
    const alphaFloor = theme.cell.barAlpha;
    const { rows, deltas } = columnPatterns(BAR_SEED, [...CHANGE_SHARE]);

    // The column: row 0 scrolls through a long strip that comes to rest on its own pattern; rows with an
    // add redraw their face as the change merges; the rest are static.
    const strip = scrollStrip(BAR_SEED + 100, STRIP_TILES, rows[0]);
    const addByRow = new Map(ADDS.map((ad) => [ad.row, ad]));
    const cells = [];
    for (let j = 0; j < NY; j++) {
      let map, live = null;
      if (j === 0) {
        map = barTexture(THREE, drawPattern(strip, { alphaFloor }), texWidth(strip.h.length), own, 1 / STRIP_TILES);
      } else if (addByRow.has(j)) {
        const pixels = drawPattern(rows[j], { alphaFloor });
        map = barTexture(THREE, pixels, texWidth(BARS), own);
        live = { ad: addByRow.get(j), pixels, weights: changeWeights(deltas[j]), key: '1|0' };
      } else {
        map = barTexture(THREE, drawPattern(rows[j], { alphaFloor }), texWidth(BARS), own);
      }
      const cell = makeCell(THREE, materials, geos, map, own);
      cell.g.position.set(0, j, 0);
      cell.g.userData = { role: 'cell', row: j };
      world.add(cell.g);
      cells.push({ cell, map, live, j });
    }

    // Row labels on the left; an ellipsis is drawn taller and lifted onto its row, as createGrid does.
    const rowLabels = [];
    for (const [k, text] of Object.entries(ROW_LABELS)) {
      const j = Number(k);
      const elided = j === ELIDED_ROW;
      const s = label(text, { height: ROW_LABEL.height * (elided ? ROW_LABEL.elisionScale : 1), color: theme.dim, weight: 400, font: theme.fonts.label });
      s.position.set(ROW_LABEL.x, j + (elided ? ROW_LABEL.height * 0.45 : 0), ROW_LABEL.z);
      world.add(s);
      rowLabels.push({ s, j });
    }
    const note = label(ELIDED_NOTE, { height: 0.34, color: theme.dim, weight: 400, font: theme.fonts.label });
    note.position.set(CELL.w / 2 + 0.3 + note.scale.x / 2, ELIDED_ROW, 0.2);
    world.add(note);

    const token = label(TOKEN, { height: 0.55, color: theme.ink, weight: 500, font: theme.fonts.label });
    token.position.set(0, -0.95, 0.3);
    world.add(token);

    // Beat 01 readout, left-aligned beside the embedding cell. The values are illustrative and say so.
    const leftAt = (s, y) => { s.position.set(READOUT_X + s.scale.x / 2, y, 0.3); world.add(s); return s; };
    const readCount = leftAt(label('2,560 numbers', { height: 0.4, color: theme.ink, weight: 500, font: theme.fonts.label }), 0.24);
    const readValues = leftAt(label(VALUES, { height: 0.3, color: theme.ink, weight: 400, font: theme.fonts.mono }), -0.2);
    const readTag = leftAt(label('illustrative values', { height: 0.26, color: theme.dim, weight: 400, font: theme.fonts.label }), -0.56);

    // Beat 03 change cards: as wide as a cell (the change is 2,560 numbers too), drawn fainter, with a "+".
    const cards = [];
    for (const ad of ADDS) {
      const p = changePattern(deltas[ad.row]);
      const map = barTexture(THREE, drawPattern(p, { alphaFloor }), texWidth(BARS), own);
      const cell = makeCell(THREE, materials, geos, map, own);
      cell.g.userData = { role: 'card', row: ad.row };
      const holder = new THREE.Group();
      holder.add(cell.g);
      world.add(holder);
      const plus = label('+', { height: 0.6, color: theme.ink, weight: 500, font: theme.fonts.mono });
      plus.position.set(PLUS_X, ad.row, 0.45);
      world.add(plus);
      cards.push({ ad, cell, holder, plus });
    }

    // Beat 04 stream line: a thin ribbon up the column's centre, in front of the faces, grown with the pulse.
    const lineGeo = new THREE.PlaneGeometry(1, 1);
    own(() => lineGeo.dispose());
    const lineMat = materials.stroke('flow');
    own(() => lineMat.dispose());
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.userData.role = 'stream';
    const lineW = theme.strokes.width > 0 ? theme.strokes.width * 0.6 : 0.035;
    line.position.z = CELL.d / 2 + 0.04;
    world.add(line);
    const LINE_BOTTOM = -CELL.h / 2;
    const streamLabel = label('residual stream', { height: 0.42, color: theme.flow, weight: 500, font: theme.fonts.label });
    streamLabel.position.set(0, NY - 1 + 0.82, 0.3);
    world.add(streamLabel);

    function redraw(c, u, flash) {
      const key = `${u}|${flash}`;
      if (c.live.key === key) return;      // same inputs give the same pixels: skipping is not state
      const { ad, pixels, weights } = c.live;
      const boost = flash > 0 ? weights.map((w) => w * flash * 0.65) : null;
      drawPattern(mixPatterns(rows[ad.row - 1], rows[ad.row], u), { alphaFloor, boost, out: pixels });
      c.map.needsUpdate = true;
      c.live.key = key;
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      for (const c of cells) {
        applyCellLook(c.cell, theme, hues, { b: cellBuild(t, c.j), glow: cellGlow(t, c.j), baseY: c.j });
        if (c.live) redraw(c, rowMix(t, c.j), mergeFlash(t, c.live.ad));
      }
      cells[0].map.offset.x = embScroll(t);
      for (const { s, j } of rowLabels) s.material.opacity = rowLabelOpacity(t, j);
      note.material.opacity = elidedNoteOpacity(t);
      token.material.opacity = tokenOpacity(t);
      const ro = readoutOpacity(t);
      readCount.material.opacity = ro.count;
      readValues.material.opacity = ro.values;
      readTag.material.opacity = ro.tag;
      for (const k of cards) {
        const st = changeCard(t, k.ad);
        k.holder.position.set(st.x, st.bob, st.z);
        applyCellLook(k.cell, theme, hues, { b: st.build, glow: 0.08 * st.alpha, strength: CHANGE_STRENGTH * st.alpha, baseY: k.ad.row });
        k.cell.g.visible = st.alpha > 0.001;
        k.plus.material.opacity = st.plus;
        k.plus.visible = st.plus > 0.001;
      }
      const sl = streamLine(t);
      const len = Math.max(1e-4, sl.top - LINE_BOTTOM);
      line.scale.set(lineW, len, 1);
      line.position.y = LINE_BOTTOM + len / 2;
      line.material.opacity = 0.85 * sl.alpha;
      line.visible = sl.alpha > 0.001;
      streamLabel.material.opacity = streamLabelOpacity(t);
      for (const { pts, d } of dusts) {
        const m = dustMotion(t, d);
        pts.rotation.y = m.rotY;
        pts.position.y = m.y;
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
