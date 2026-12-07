// s2-03 cues: layout, figure data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no Math.random, nothing kept between calls. Every number drawn comes from the Series 2 data view
// (figureData); the positions of the pinned points and every activation value are illustrative (seeded).
import { seg, easeIO, easeOut, lerp, isSeries2View, depthGap, series2RowCounts, assertSparse, SERIES2_ROWS } from 'core';

// ---------- layout (world units) ----------

/** 7 illustrative token columns ending in chat-suffix positions (series2-plan.md, Figure conventions). */
export const TOKENS = Object.freeze(['How', 'do', 'I', 'make', 'it', '<end>', '<model>']);
export const NCOLS = TOKENS.length;
export const FOCUS_COL = 3;
export const ROW_KEY = '18-25';
export const GRID = Object.freeze({ origin: Object.freeze([0, -3]), scale: 1, seed: 3, cellMode: 'outline' });
/** The highlighted row sits at y = origin + 4 (rows are 1 apart, emb at the origin). */
export const ROW_Y = -3 + 4;

/** Neuron field of one layer, as in s1-04: 256 per drawn row, 6.84 x 1.2 units when exploded. */
export const FIELD = Object.freeze({ cols: 256, w: 6.84, h: 1.2 });
export const EXPLODED = Object.freeze({ x: 0, y: 3.0, z: 2 });
/** In front of each cell of the row in beat 03 (cell 1.8 x 0.62; spacing 2.2). 1.3 wide and 0.4 in front of the cell,
 * so the first and last fields never cover the row and count labels (screenshot loops 1 and 2, 2026-10-20). */
export const SHRUNK = Object.freeze({ sx: 1.3 / 6.84, sy: 0.5, z: 0.4 });
/** Ring radius (world units) on the exploded field and on a shrunk one. */
export const RING_R = Object.freeze({ exploded: 0.075, shrunk: 0.08 });   // shrunk: about 9 px across at the beat-03 hold (was 0.042, about 3 px)
/**
 * Label sprite height (world units), for this scene's labels and the grid's (rescaled in scene.js, NEEDS-CORE item 7).
 * The glyph em is 44/72 = 0.611 of the sprite (core/labels.js), so 12 px of text needs a 19.6 px sprite. The widest
 * hold (beat 04, camera about 26.5 units away, FOV 38, 720 px) gives 0.52 / (2 * 26.5 * tan 19 deg) * 720 = 20.5 px.
 * Was 0.34 (sprite 12 px, text only 7 px); raised 2026-10-20 after the review's text-size finding.
 */
export const LABEL_H = 0.52;

/** Fixed pinned points (field row, index): the magnifier pair and the dial neuron (beat 03 has no link line: owner ruling, nothing crosses columns). */
export const MAG_A = Object.freeze({ row: 11, index: 52 });
export const MAG_B = Object.freeze({ row: 14, index: 55 });
export const DIAL_N = Object.freeze({ row: 24, index: 214 });
/** Magnifier patch of the field (inclusive), and its inset: 6x magnified, centred left of the field. */
export const PATCH = Object.freeze({ c0: 49, c1: 60, r0: 9, r1: 16 });
export const MAG = Object.freeze({ zoom: 6, x: -5.7, y: 3.0, ring: 1.3, small: 0.22 });
export const DIAL = Object.freeze({ x: 4.9, y: 3.0, r: 0.55, from: 210, sweep: 240, harmless: 0.62 });
export const SEEDS = Object.freeze({ pinned: 31, values: 1000, harmless: 2000 });

/** The two illustrative prompts of beat 02, and when each shows (A from 9.2 s, B from 12.0 s, A again from 14.8 s). */
// Generic prompt labels, no example content (review ruling 2026-10-20; was invented example requests).
export const PROMPTS = Object.freeze(['a harmful prompt', 'a harmless prompt']);
export const SWITCHES = Object.freeze([9.2, 12.0, 14.8]);
const XFADE = 0.4;

// ---------- checks ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-03 cues: t must be a finite number, got ${String(t)}`);
}
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

/** 350208 -> "350,208"; integers >= 0 only. */
export function intText(n) {
  if (!isInt(n) || n < 0) throw new RangeError(`intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ---------- figure data from the file ----------

/**
 * Everything the scene prints that is a number, from the Series 2 view. The pinned count is the picture count of
 * the storyboard: the 18 to 25 band's real count over its layers, rounded (105 / 8 -> 13); it must also stay under
 * the band's own density bound for a field of one layer, so the sprinkle never looks denser than the data.
 */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-03 figureData: a Series 2 view from loadSeries2 (ctx.data) is required');
  const perLayer = view.model.mlpNeuronsPerLayer;
  if (perLayer % FIELD.cols !== 0) throw new RangeError(`s2-03 figureData: ${perLayer} neurons per layer do not fill rows of ${FIELD.cols}`);
  const rows = perLayer / FIELD.cols;
  const [band] = series2RowCounts(view, { keys: [ROW_KEY], perRow: perLayer });
  const pinned = Math.round(band.real / band.layers);
  if (pinned < 3) throw new RangeError(`s2-03 figureData: ${band.real} selected over ${band.layers} layers gives ${pinned} per layer; the figure needs at least 3`);
  assertSparse(pinned, perLayer, { rowCounts: [{ lit: pinned, real: band.real, layers: band.layers }] });
  const gate = depthGap(view).minSelectedLayer;
  if (!isInt(gate) || gate < 1) throw new RangeError(`s2-03 figureData: shallowest selected layer ${String(gate)}; the scene's beat 04 needs empty layers below it`);
  const last = view.model.layers - 1;
  const below = view.depth.bands.filter((b) => b.hi < gate).reduce((a, b) => a + b.count, 0);
  const above = view.depth.bands.filter((b) => b.lo >= gate).reduce((a, b) => a + b.count, 0);
  if (below !== 0) throw new RangeError(`s2-03 figureData: ${below} selected below layer ${gate}; the scene draws none there`);
  if (above !== view.model.selectedSetSize) throw new RangeError(`s2-03 figureData: bands from ${gate} hold ${above}, not ${view.model.selectedSetSize}`);
  return Object.freeze({
    perLayer, rows, pinned, gate, last, below, above,
    noneRemoved: `${intText(perLayer)} neurons in this layer, none removed`,
    pinnedText: `${pinned} ringed: pinned (a picture count)`,
    illus: 'illustrative: neuron positions, values and prompts',
    everyCol: `same ${pinned} indices, pinned separately in each column`,
    illusWide: 'dot positions: illustrative',
    oneLayer: 'one layer, illustrative',
    numbering: `layers numbered 0 to ${last}`,
    belowText: `layers 0 to ${gate - 1}: ${below} selected`,
    aboveText: `layers ${gate} to ${last}: all ${above} selected`,
    dialTitle: 'one pinned neuron',
    harmless: 'harmless average',
    tokenNote: 'tokens: an illustrative request',
  });
}

/**
 * The pinned points of the field: the magnifier pair, the dial neuron, then n - 3 seeded points kept apart from each
 * other and out of the magnifier patch. Same seed, same indices: every column uses this one list.
 */
export function pinnedLayout(n, rng, rows) {
  if (!isInt(n) || n < 3) throw new RangeError(`pinnedLayout: n must be an integer of at least 3 (pair + dial), got ${String(n)}`);
  if (typeof rng !== 'function') throw new TypeError('pinnedLayout: rng must be the seeded rng factory');
  if (!isInt(rows) || rows < 20) throw new RangeError(`pinnedLayout: rows must be an integer of at least 20, got ${String(rows)}`);
  const out = [MAG_A, MAG_B, DIAL_N].map((p) => ({ ...p }));
  const r = rng(SEEDS.pinned);
  const near = (a, b) => Math.abs(a.index - b.index) < 10 && Math.abs(a.row - b.row) < 5;
  const inPatch = (p) => p.index >= PATCH.c0 - 4 && p.index <= PATCH.c1 + 4 && p.row >= PATCH.r0 - 3 && p.row <= PATCH.r1 + 3;
  let tries = 0;
  while (out.length < n) {
    if (++tries > 20000) throw new RangeError(`pinnedLayout: could not place ${n} points apart in ${rows} x ${FIELD.cols}`);
    const p = { row: 2 + Math.floor(r() * (rows - 4)), index: 4 + Math.floor(r() * (FIELD.cols - 8)) };
    if (inPatch(p) || out.some((q) => near(p, q))) continue;
    out.push(p);
  }
  return Object.freeze(out.map((p) => Object.freeze(p)));
}

/** Local position of field point (row, index) in a field of `rows` rows, exploded units (centre at 0, 0). */
export function pointLocal(row, index, rows) {
  if (!isInt(row) || row < 0 || row >= rows || !isInt(index) || index < 0 || index >= FIELD.cols) {
    throw new RangeError(`pointLocal: (${String(row)}, ${String(index)}) is off a ${rows} x ${FIELD.cols} field`);
  }
  return [(index - (FIELD.cols - 1) / 2) * (FIELD.w / FIELD.cols), ((rows - 1) / 2 - row) * (FIELD.h / rows)];
}

/** Illustrative activations: 3 patterns (before the prompts, prompt A, prompt B) per column, values 0..1, mostly dim. */
export function activationTables(rng, nCols, count) {
  if (typeof rng !== 'function') throw new TypeError('activationTables: rng must be the seeded rng factory');
  if (!isInt(nCols) || nCols < 1 || !isInt(count) || count < 1) throw new RangeError('activationTables: nCols and count must be positive integers');
  return Array.from({ length: nCols }, (_, c) => [0, 1, 2].map((p) => {
    const r = rng(SEEDS.values + 10 * c + p);
    const a = new Float32Array(count);
    for (let k = 0; k < count; k++) { const u = r(); a[k] = 0.06 + 0.9 * u * u * u; }
    return a;
  }));
}

/** Harmless averages of the pinned neurons: one value per neuron, the same in every column. The dial neuron's is DIAL.harmless. */
export function harmlessMeans(rng, pinned) {
  const r = rng(SEEDS.harmless);
  return Float32Array.from(pinned, (p) => (p.row === DIAL_N.row && p.index === DIAL_N.index ? DIAL.harmless : 0.45 + 0.4 * r()));
}

// ---------- timing ----------

/** Fade in from black over 0 to 0.5 s and out over 35.5 to 36 s. */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, 35.5, 36));
}

/** Weights of the three activation patterns [before, A, B] at t; they sum to 1. */
export function patternWeights(t) {
  needT(t);
  const [s1, s2, s3] = SWITCHES;
  const toA = easeIO(seg(t, s1, s1 + XFADE));
  const toB = easeIO(seg(t, s2, s2 + XFADE)) * (1 - easeIO(seg(t, s3, s3 + XFADE)));
  return [1 - toA, toA * (1 - toB), toA * toB];
}

/** The pin locks during the dial beat: 0 before 5.6 s, 1 from 7.0 s. */
export function pinLock(t) {
  needT(t);
  return easeIO(seg(t, 5.6, 7.0));
}

/** The dial needle (0..1 of the sweep): swings freely (illustrative), then locks to the harmless average. */
export function needleValue(t) {
  needT(t);
  const free = 0.36 + 0.2 * Math.sin(1.9 * t) + 0.09 * Math.sin(4.7 * t + 1);
  return lerp(free, DIAL.harmless, pinLock(t));
}

/** Dial angle in radians for a value 0..1 of the sweep (210 degrees at 0, -30 at 1). */
export function dialAngle(v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`dialAngle: value must be 0..1, got ${String(v)}`);
  return ((DIAL.from - DIAL.sweep * v) * Math.PI) / 180;
}

/** When column `col`'s field shows in beat 03: 17.8 s + 0.3 s per column, over 0.8 s (the focus field shrinks instead). */
export function fieldStart(col, nCols) {
  if (!isInt(nCols) || nCols < 1 || !isInt(col) || col < 0 || col >= nCols) throw new RangeError(`fieldStart: column must be an integer 0..${String(nCols - 1)}, got ${String(col)}`);
  return 17.8 + 0.3 * col;
}

/** Transform and opacity of column col's field: { x, y, z, sx, sy, opacity } (x relative to the column centre). */
export function fieldXform(t, col, nCols, focus = FOCUS_COL) {
  needT(t);
  const start = fieldStart(col, nCols);
  // Beat 04 dims the fields to 0.35 instead of folding them away, so the caption's "dot positions" are on screen at
  // its hold (review, 2026-10-20). `presence` is the undimmed fade, for the rings.
  const fold = 0.65 * easeIO(seg(t, 26.8, 27.6));
  if (col === focus) {
    const s = easeIO(seg(t, 17.6, 18.8));
    return {
      x: 0, y: lerp(EXPLODED.y, ROW_Y, s), z: lerp(EXPLODED.z, SHRUNK.z, s),
      sx: lerp(1, SHRUNK.sx, s), sy: lerp(1, SHRUNK.sy, s),
      opacity: easeOut(seg(t, 1.0, 2.6)) * (1 - fold), presence: easeOut(seg(t, 1.0, 2.6)),
    };
  }
  const a = easeOut(seg(t, start, start + 0.8));
  return { x: 0, y: ROW_Y, z: SHRUNK.z, sx: SHRUNK.sx, sy: SHRUNK.sy * (0.6 + 0.4 * a), opacity: a * (1 - fold), presence: a };
}

/** Grid row build: the highlighted row from 0.4 s; every other row in beat 04, bottom to top. */
export function rowBuild(t, key) {
  needT(t);
  const j = SERIES2_ROWS.findIndex((r) => r.key === key);
  if (j < 0) throw new RangeError(`rowBuild: unknown row key ${String(key)}`);
  if (key === ROW_KEY) return easeOut(seg(t, 0.4, 1.4));
  const a = 27.2 + 0.12 * j;
  return easeOut(seg(t, a, a + 0.6));
}

/**
 * Every opacity-shaped cue at t, each 0..1, master fade applied. `fields` has one entry per column (field opacity).
 */
export function cueState(t, nCols = NCOLS) {
  needT(t);
  if (!isInt(nCols) || nCols < 0) throw new RangeError(`cueState: nCols must be a non-negative integer, got ${String(nCols)}`);
  const m = master(t);
  const closeOut = 1 - seg(t, 17.2, 17.6);
  const w = patternWeights(t);
  const promptOn = seg(t, SWITCHES[0], SWITCHES[0] + XFADE) * closeOut;
  const fields = Array.from({ length: nCols }, (_, c) => fieldXform(t, c, nCols, Math.min(FOCUS_COL, nCols - 1)).opacity * m);
  const fieldMax = fields.reduce((a, b) => Math.max(a, b), 0);
  return {
    master: m,
    fields,
    rings: easeOut(seg(t, 3.0, 4.0)) * m,   // the pinned dots stay through beat 04
    mag: easeOut(seg(t, 3.6, 4.4)) * closeOut * m,
    dial: easeOut(seg(t, 5.0, 5.5)) * closeOut * m,
    noneRemoved: easeOut(seg(t, 2.6, 3.2)) * closeOut * m,
    pinnedText: easeOut(seg(t, 3.0, 3.6)) * closeOut * m,
    // An illustrative tag is up whenever any field is: the close one (moves to the row in beat 03) until 27.4 s, then
    // the wide one beside the row ("dot positions: illustrative"), full from 27.4 s.
    illus: Math.max(fieldMax * (1 - seg(t, 27.4, 27.8)), easeOut(seg(t, 1.0, 1.6)) * (1 - seg(t, 27.4, 27.8)) * m),
    illusWide: seg(t, 27.0, 27.4) * m,
    promptA: promptOn * (w[0] + w[1]) * m,
    promptB: promptOn * w[2] * m,
    everyCol: easeOut(seg(t, 20.6, 21.2)) * (1 - seg(t, 26.8, 27.2)) * m,
    oneLayer: easeOut(seg(t, 18.6, 19.2)) * m,
    // "one layer, illustrative": above the row's right end in beat 03, beside the count labels in the wide shot.
    oneLayerClose: easeOut(seg(t, 18.6, 19.2)) * (1 - seg(t, 26.4, 26.8)) * m,
    oneLayerWide: easeOut(seg(t, 27.8, 28.4)) * m,
    // with the first layer label on screen ("18 to 25", beat 03); in beat 04 it moves to the head of the row labels,
    // because under "18 to 25" it would sit on the "17" label once the full grid is built.
    numberingClose: easeOut(seg(t, 18.6, 19.2)) * (1 - seg(t, 26.4, 26.8)) * m,
    numberingWide: easeOut(seg(t, 27.8, 28.4)) * m,
    belowTag: easeOut(seg(t, 28.4, 29.0)) * m,
    aboveTag: easeOut(seg(t, 28.8, 29.4)) * m,
    bandEdge: easeOut(seg(t, 28.4, 29.2)) * m,
    tokenNote: easeOut(seg(t, 27.6, 28.2)) * m,
  };
}
