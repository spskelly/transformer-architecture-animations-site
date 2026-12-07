// s2-04 cues: layout, figure data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no Math.random, nothing kept between calls. Every number drawn comes from the Series 2 data view
// (figureData); the neuron positions inside a band, and the split of a band's count over its layers, are
// illustrative (seeded) and say so on screen.
import {
  seg, easeIO, easeOut, lerp, isSeries2View, depthGap, series2RowCounts, assertSparse, allowedRowLit, SERIES2_ROWS,
} from 'core';

// ---------- layout (world units) ----------

/** 7 illustrative token columns ending in chat-suffix positions (series2-plan.md, Figure conventions). */
export const TOKENS = Object.freeze(['How', 'do', 'I', 'make', 'it', '<end>', '<model>']);
export const NCOLS = TOKENS.length;
/** Main grid: rows emb..35 at y -4..4 (1 apart), columns x -6.6..6.6. */
export const GRID = Object.freeze({ origin: Object.freeze([0, -4]), scale: 1, seed: 4, cellMode: 'barcode' });
export const KEYS = Object.freeze(SERIES2_ROWS.map((r) => r.key));
export const BAND_KEYS = Object.freeze(['18-25', '26-30', '31-33', '34', '35']);
/** Rows with an MLP and two output matrices (o_proj, down_proj): every row but the embedding. */
export const STROKE_KEYS = Object.freeze(KEYS.filter((k) => k !== 'emb'));
export const ZERO_KEYS = Object.freeze(['0', '1-16', '17']);
/** The magnified cell: row "34" of column 4. */
export const MAG_COL = 4;
export const MAG_KEY = '34';
/** Neuron points fill the inner part of a cell (cell 1.8 x 0.62). */
export const INNER = Object.freeze({ w: 1.62, h: 0.5 });
export const FIELD_Z = 0.32;
export const FILL = 0.7;
export const MARKER = 1.5;
/** Inset: a 3.4x zoom of the "34" cell, centred above column 4, clear of the top row. */
export const MAG = Object.freeze({ zoom: 3.4, x: 2.2, y: 6.2, z: 0.5, marker: 2 });
/** Two strokes per row in the gap above it (gap 0.31..0.69 over the row centre), drawn as thin quads. */
export const STROKE = Object.freeze({ dy: Object.freeze([0.43, 0.57]), thick: 0.045, pad: 0.15, z: 0.3 });
export const FLOOD_Z = 0.36;
/** Beat 05: three mini grids at scale 0.4, centred at x -9, 0, 9, rows centred on y 1.2. */
export const MINI = Object.freeze({ scale: 0.4, xs: Object.freeze([-9, 0, 9]), y: 1.2 });
export const SEEDS = Object.freeze({ band: 400 });
/**
 * The drawn picture: 1 in SAMPLE neurons of each layer (every SAMPLE-th index), in ONE column (FIELD_COL); the other
 * columns hold the same set and say so. Instance budget (coordinator fix round 2026-10-20): the earlier 7 full fields
 * were 1,235,622 quads and took the contract run past its 180 s hook timeout (160.6 s, then 202.6 s). One column at 1 in
 * 2 is 18 x 4,864 = 87,552 quads, plus the 9,728-point inset at full density: 97,280, under BUDGET.
 */
export const SAMPLE = 2;
export const FIELD_COL = MAG_COL;
export const BUDGET = 150000;
/**
 * Label sprite height (world units) for this scene's labels and the grid's (regrown in scene.js, NEEDS-CORE item 6).
 * The glyph em is 44/72 = 0.611 of the sprite (core/labels.js), so 12 px of text needs a 19.6 px sprite. The widest
 * hold (beat 05, camera about 31 units away, FOV 38, 720 px) gives 0.64 / (2 * 31 * tan 19 deg) * 720 = 21.6 px.
 */
export const LABEL_H = 0.64;

// ---------- checks ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-04 cues: t must be a finite number, got ${String(t)}`);
}
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

/** 9728 -> "9,728"; integers >= 0 only. */
export function intText(n) {
  if (!isInt(n) || n < 0) throw new RangeError(`intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Split `real` over `layers` as evenly as possible, the remainder to the first layers (illustrative split). */
export function splitCount(real, layers) {
  if (!isInt(real) || real < 0 || !isInt(layers) || layers < 1) throw new RangeError(`splitCount: real >= 0 and layers >= 1 integers, got ${String(real)}, ${String(layers)}`);
  const base = Math.floor(real / layers);
  return Array.from({ length: layers }, (_, i) => base + (i < real % layers ? 1 : 0));
}

/** The factor pair gc x gr of n whose aspect gc / gr is closest to w / h (ties: the wider grid). */
export function layerGrid(w, h, n) {
  for (const [k, v] of [['w', w], ['h', h]]) if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new RangeError(`layerGrid: ${k} must be a positive number, got ${String(v)}`);
  if (!isInt(n) || n < 1) throw new RangeError(`layerGrid: n must be a positive integer, got ${String(n)}`);
  let best = null;
  for (let gc = 1; gc <= n; gc++) {
    if (n % gc !== 0) continue;
    const gr = n / gc;
    const err = Math.abs(Math.log(gc / gr / (w / h)));
    if (!best || err < best.err - 1e-12) best = { gc, gr, err };
  }
  return { gc: best.gc, gr: best.gr };
}

// ---------- figure data from the file ----------

/**
 * Everything the scene prints that is a number, from the Series 2 view, and the field rows (one per real layer from
 * the shallowest selected layer to the last). Refuses data it cannot draw honestly before anything is built.
 */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-04 figureData: a Series 2 view from loadSeries2 (ctx.data) is required');
  const { mlpNeuronsPerLayer: perLayer, layers, selectedSetSize } = view.model;
  const first = depthGap(view).minSelectedLayer;
  const last = layers - 1;
  const below = view.depth.bands.filter((b) => b.hi < first).reduce((a, b) => a + b.count, 0);
  if (below !== 0) throw new RangeError(`s2-04 figureData: ${below} selected below layer ${first}; rows 0 to 17 must hold none`);
  const bandRows = series2RowCounts(view, { keys: [...BAND_KEYS], perRow: perLayer });
  const zeroRows = series2RowCounts(view, { keys: [...ZERO_KEYS], perRow: perLayer });
  if (zeroRows.some((r) => r.real !== 0)) throw new RangeError('s2-04 figureData: a row below layer 18 holds selected neurons; the scene draws none there');
  const bandLo = SERIES2_ROWS.find((r) => r.key === BAND_KEYS[0]).lo;
  if (first !== bandLo) throw new RangeError(`s2-04 figureData: shallowest selected layer ${first}, but the band rows start at ${bandLo}`);
  const sum = bandRows.reduce((a, r) => a + r.real, 0);
  if (sum !== selectedSetSize) throw new RangeError(`s2-04 figureData: band rows hold ${sum}, not ${selectedSetSize}`);
  // One field row per real layer, with that layer's (illustrative) share of its band's real count.
  const rows = [];
  for (const b of bandRows) {
    const spec = SERIES2_ROWS.find((r) => r.key === b.key);
    splitCount(b.real, b.layers).forEach((lit, off) => {
      const allowed = allowedRowLit({ real: b.real, layers: b.layers }, perLayer);
      if (lit > allowed) throw new RangeError(`s2-04 figureData: layer ${spec.lo + off} lights ${lit}, over its band's real density (${allowed})`);
      rows.push(Object.freeze({ layer: spec.lo + off, key: b.key, off, layersInBand: b.layers, lit, real: b.real }));
    });
  }
  if (rows.length !== last - first + 1) throw new RangeError(`s2-04 figureData: band rows cover ${rows.length} layers, not ${first} to ${last}`);
  // The whole field (18 x 9,728) at the true counts: the global bound and every row's own bound, never loosened.
  assertSparse(selectedSetSize, rows.length * perLayer, { rowCounts: rows.map((r) => ({ lit: r.lit, real: r.real, layers: r.layersInBand })) });
  if (!isInt(perLayer / SAMPLE)) throw new RangeError(`s2-04 figureData: ${perLayer} neurons per layer do not split 1 in ${SAMPLE}`);
  const mag = bandRows.find((r) => r.key === MAG_KEY);
  if (allowedRowLit({ real: mag.real, layers: 1 }, perLayer, MAG.marker) < mag.real) throw new RangeError('s2-04 figureData: the inset would draw layer 34 denser than its data');
  const strokeRows = STROKE_KEYS.map((k) => SERIES2_ROWS.find((r) => r.key === k));
  const matrices = 2 * strokeRows.reduce((a, r) => a + r.layers, 0);
  if (matrices !== 2 * layers) throw new RangeError(`s2-04 figureData: strokes stand for ${matrices} matrices, not 2 x ${layers}`);
  return Object.freeze({
    perLayer, drawnPerLayer: perLayer / SAMPLE, layers, first, last, selected: selectedSetSize, rows: Object.freeze(rows), bands: bandRows, magReal: mag.real, matrices,
    strokeCounts: Object.freeze(strokeRows.map((r) => Object.freeze({ key: r.key, layers: r.layers, text: r.layers > 1 ? `x ${r.layers}` : null }))),
    numbering: `layers numbered 0 to ${last}`,
    tokenNote: 'tokens: illustrative',
    // Two short lines right of rows 35 and 34 (no count labels there): at the top edge the inset's links crossed one long line.
    fieldNote: [`picture: 1 in ${SAMPLE} neurons drawn`, 'dot positions: illustrative'],
    sameSet: 'same set in every column',
    zeroTag: '0 selected',
    magText: `${mag.real} of ${intText(perLayer)} in layer ${MAG_KEY}`,
    countNote: 'count by layer is not causal weight (C12)',
    insetNote: `all ${intText(perLayer)} drawn, ${mag.real} lit`,
    linkText: `same index in all ${NCOLS} columns`,
    floodText: 'minus the direction component, everywhere',
    embFlood: 'emb row included',
    edgeText: `${matrices} matrices: o_proj and down_proj, every layer`,
    embEdge: 'emb: unchanged',
    miniTitles: Object.freeze([`${selectedSetSize} neurons`, 'direction ablation', 'weight edits']),
    miniRows: `each grid: emb and layers 0 to ${last}`,
  });
}

/** One c12 note for the beat-05 tag, from the data: the early arm's size and status. */
export function c12Note(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-04 c12Note: a Series 2 view is required');
  const early = view.c12DepthBands.rows.find((r) => r.layers && r.layers.lo === SERIES2_ROWS.find((x) => x.key === '18-25').lo);
  if (!early || !isInt(early.n)) throw new RangeError('s2-04 c12Note: no early band arm in c12_depth_bands');
  return { tag: `${early.layers.lo} to ${early.layers.hi}: carries the effect`, note: `C12, bands of ${early.n} each: ${early.status}` };
}

/**
 * Lit indices per field row (one list per real layer), one seed per band: the same lists in every column.
 * Unique and sorted within a layer.
 */
export function selection(fig, rng) {
  if (typeof rng !== 'function') throw new TypeError('selection: rng must be the seeded rng factory');
  if (!fig || !Array.isArray(fig.rows)) throw new TypeError('selection: figure data is required');
  const out = [];
  const gens = new Map();
  for (const row of fig.rows) {
    if (!gens.has(row.key)) gens.set(row.key, rng(SEEDS.band + BAND_KEYS.indexOf(row.key)));
    const r = gens.get(row.key);
    // Stratified so the drawn picture (every SAMPLE-th neuron) holds exactly floor(lit / SAMPLE) of the layer's lit
    // neurons: a plain random set put 263 of 500 on drawn neurons, over the sample's true-density bound of 250.
    const drawn = Math.floor(row.lit / SAMPLE);
    const set = new Set();
    let tries = 0;
    while (set.size < drawn) {
      if (++tries > 100000) throw new RangeError(`selection: could not place ${row.lit} in ${fig.perLayer}`);
      set.add(SAMPLE * Math.floor(r() * Math.floor(fig.perLayer / SAMPLE)));
    }
    while (set.size < row.lit) {
      if (++tries > 100000) throw new RangeError(`selection: could not place ${row.lit} in ${fig.perLayer}`);
      const k = Math.floor(r() * fig.perLayer);
      if (k % SAMPLE !== 0) set.add(k);
    }
    out.push(Object.freeze([...set].sort((a, b) => a - b)));
  }
  return Object.freeze(out);
}

/**
 * The drawn picture of a selection: per field row, the lit indices that fall on drawn neurons (index % SAMPLE === 0),
 * as indices into the drawn layer (index / SAMPLE). An honest sample: the same 1 in SAMPLE of lit and unlit alike.
 */
export function drawnSelection(fig, sel) {
  if (!fig || !Array.isArray(fig.rows) || !isInt(fig.drawnPerLayer)) throw new TypeError('drawnSelection: figure data is required');
  if (!Array.isArray(sel) || sel.length !== fig.rows.length) throw new TypeError('drawnSelection: one index list per field row is required');
  return Object.freeze(sel.map((list) => Object.freeze(list.filter((k) => k % SAMPLE === 0).map((k) => k / SAMPLE))));
}

const GRID_MEMO = new Map();

/** Local position and point size of neuron `index` of field row `row` inside its cell (cell centre at 0, 0). */
export function cellPoint(row, index, perLayer) {
  if (!row || !isInt(row.off) || !isInt(row.layersInBand) || row.off < 0 || row.off >= row.layersInBand) throw new RangeError('cellPoint: a field row from figureData is required');
  if (!isInt(index) || index < 0 || index >= perLayer) throw new RangeError(`cellPoint: index ${String(index)} is off a layer of ${String(perLayer)}`);
  const sw = INNER.w / row.layersInBand;
  const memoKey = `${row.layersInBand}:${perLayer}`;
  if (!GRID_MEMO.has(memoKey)) GRID_MEMO.set(memoKey, layerGrid(sw, INNER.h, perLayer));   // a pure memo, not frame state
  const { gc, gr } = GRID_MEMO.get(memoKey);
  const px = sw / gc, py = INNER.h / gr;
  const col = index % gc, r = Math.floor(index / gc);
  return { x: -INNER.w / 2 + sw * (row.off + 0.5) + (col - (gc - 1) / 2) * px, y: ((gr - 1) / 2 - r) * py, w: px * FILL, h: py * FILL };
}

// ---------- timing ----------

/** Fade in from black over 0 to 0.5 s and out over 44.5 to 45 s. */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, 44.5, 45));
}

const rowIndex = (key) => {
  const j = KEYS.indexOf(key);
  if (j < 0) throw new RangeError(`unknown row key ${String(key)}`);
  return j;
};

/** Main grid build, bottom to top over 0.4 to 3.4 s (starts before beat 01 at 0.8 s so its first frame is not blank). */
export function rowBuild(t, key) {
  needT(t);
  const a = 0.4 + 0.3 * rowIndex(key);
  return easeOut(seg(t, a, a + 0.6));
}

/** Beat-05 mini grids (middle and right) build bottom to top over 36.6 to 39.2 s. */
export function miniBuild(t, key) {
  needT(t);
  const a = 36.6 + 0.25 * rowIndex(key);
  return easeOut(seg(t, a, a + 0.6));
}

/** Flood reach of a row: bottom to top over 19.6 to 22.4 s, all columns at once; clears over 27.4 to 28.2 s. */
export function floodRow(t, key) {
  needT(t);
  const a = 19.6 + 0.28 * rowIndex(key);
  return easeIO(seg(t, a, a + 0.56)) * (1 - easeIO(seg(t, 27.4, 28.2)));
}

/** Flood of the middle mini grid: follows its build, then stays. */
export function miniFloodRow(t, key) {
  needT(t);
  const a = 37.0 + 0.25 * rowIndex(key);
  return easeIO(seg(t, a, a + 0.6));
}

/** Draw-on of row key's two strokes: row by row over 28.4 to 31.6 s (0.4 s each). */
export function strokeDraw(t, key) {
  needT(t);
  const q = STROKE_KEYS.indexOf(key);
  if (q < 0) throw new RangeError(`strokeDraw: no strokes on row ${String(key)}`);
  return easeIO(seg(t, 28.4 + 0.4 * q, 28.8 + 0.4 * q));
}

/** Strokes of the right mini grid: draw after its build. */
export function miniStrokeDraw(t, key) {
  needT(t);
  const q = STROKE_KEYS.indexOf(key);
  if (q < 0) throw new RangeError(`miniStrokeDraw: no strokes on row ${String(key)}`);
  return easeIO(seg(t, 37.4 + 0.2 * q, 37.8 + 0.2 * q));
}

/** Beat-05 shrink of the main grid into the left mini grid, 36.4 to 39.4 s. */
export function shrink(t) {
  needT(t);
  return easeIO(seg(t, 36.4, 39.4));
}

/** Transform of the main grid group: identity until 36.4 s, the left mini grid from 39.4 s. */
export function mainXform(t) {
  const s = shrink(t);
  return { x: lerp(0, MINI.xs[0], s), y: lerp(0, MINI.y, s), scale: lerp(1, MINI.scale, s) };
}

/** Every opacity-shaped cue at t, each 0..1, master fade applied. */
export function cueState(t) {
  needT(t);
  const m = master(t);
  const fields = easeOut(seg(t, 4.4, 6.4)) * (1 - easeIO(seg(t, 18.6, 19.4)));
  const beat2Out = 1 - seg(t, 18.0, 18.6);
  const mag = easeOut(seg(t, 11.0, 12.6)) * beat2Out;
  const link = easeOut(seg(t, 13.4, 13.8)) * beat2Out;
  const gridLabels = 1 - seg(t, 36.4, 36.9);
  const edgesOut = 1 - seg(t, 35.6, 36.2);
  const floodOut = 1 - seg(t, 27.4, 27.8);
  const tag = easeOut(seg(t, 40.0, 40.6));
  const tokensOn = Math.max(1 - seg(t, 9.0, 9.6), seg(t, 18.0, 18.6));
  return {
    master: m,
    fields: fields * m,
    // The illustrative note never trails the marks it qualifies (fields or inset).
    fieldNote: Math.max(fields, mag) * m,
    // Beat 01 only: in beat 02 it sat flush against "layers numbered 0 to 35"; the caption and the rings say it there.
    sameSet: fields * (1 - easeIO(seg(t, 9.0, 9.6))) * m,
    zeroTags: easeOut(seg(t, 9.4, 10.2)) * beat2Out * m,
    mag: mag * m,
    magText: mag * m,
    countNote: mag * m,
    link: link * m,
    linkProgress: easeIO(seg(t, 13.4, 14.8)),
    numbering: easeOut(seg(t, 3.0, 3.6)) * gridLabels * m,
    // Tokens step aside in beat 02 (the frame needs the inset above the grid, the tokens would sit in the caption zone).
    tokens: tokensOn * m,
    tokenNote: easeOut(seg(t, 3.0, 3.6)) * gridLabels * tokensOn * m,
    gridLabels: gridLabels * m,
    countLabels: (1 - seg(t, 27.4, 28.0)) * m,
    flood: m,
    floodText: easeOut(seg(t, 20.0, 20.6)) * floodOut * m,
    embFlood: easeOut(seg(t, 19.6, 20.2)) * floodOut * m,
    strokes: edgesOut * m,
    edgeText: easeOut(seg(t, 28.6, 29.2)) * edgesOut * m,
    embEdge: easeOut(seg(t, 28.4, 29.0)) * edgesOut * m,
    bandGlow: (0.22 * fields + 0.6 * easeOut(seg(t, 37.0, 38.0))) * m,
    mini: m,
    miniTitles: easeOut(seg(t, 39.6, 40.2)) * m,
    miniRows: easeOut(seg(t, 39.6, 40.2)) * m,
    tag: tag * m,
    c12: tag * m,
    // Up by the start of beat 05 (36.0 s) and held to its end.
    countNote5: easeOut(seg(t, 35.6, 36.0)) * m,
  };
}

/** Opacity of a stroke count label ("x 16"): up once its row's strokes have drawn. */
export function strokeLabel(t, key) {
  needT(t);
  const q = STROKE_KEYS.indexOf(key);
  if (q < 0) throw new RangeError(`strokeLabel: no strokes on row ${String(key)}`);
  return easeOut(seg(t, 28.8 + 0.4 * q, 29.1 + 0.4 * q)) * (1 - seg(t, 35.6, 36.2)) * master(t);
}
