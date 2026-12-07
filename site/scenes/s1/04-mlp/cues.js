// Timing and layout cues for S1-04 (vertical flow, the MLP). Pure functions of t, in real seconds as played.
// Kept apart from scene.js so the timing can be tested in Node without a canvas
// (tests/unit/s1-04-mlp-scene.test.mjs). Rules: no clocks, no Math.random, no state between calls;
// every cue checks t first; layout data is frozen.
//
// Coordinates are the scene root's. The grid's parent sits at WORLD_Y, so row j is at y = j + WORLD_Y and
// the focus cell (row 6, column 3 "on") is at (0, 0.5, 0), as in the storyboard.
import { seg, easeIO, easeOut, lerp, clamp, seededRng, CELL, NEURON_SPEC } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
export const ROW_LABELS = Object.freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = 0;
export const SPACING_X = 2.2;
export const FOCUS = Object.freeze({ col: 3, row: 6 });

/** Facts (context doc 1.2, 10.3). */
export const D_MODEL = 2560;
export const PER_LAYER = NEURON_SPEC.perLayer;         // 9,728
export const LAYERS = NEURON_SPEC.layers;              // 36
export const TOTAL = NEURON_SPEC.total;                // 350,208

/** The neuron field: 9,728 points in 256 x 38 (256 * 38 = 9,728), drawn 3.8x the barcode's width (to scale). */
export const FIELD_COLS = 256;
export const FIELD_ROWS = 38;
export const RATIO = PER_LAYER / D_MODEL;              // 3.8
export const BAR_W = CELL.w;                           // 1.8, stands for 2,560
export const BAR_H = CELL.h * 0.7;                     // the grid's barcode face height
export const FIELD_W = BAR_W * RATIO;                  // 6.84
export const FIELD_H = 1.2;
/** Exploded view of the focus cell (beat 2), in front of the grid. */
export const EXPLODE_Z = 2;
export const IN_Y = FOCUS.row + WORLD_Y;               // 0.5: the focus row
export const FIELD_Y = 1.8;
export const OUT_Y = 3.1;
/** Beat 3: a field shrunk back to cell width, standing in front of its own cell. */
export const CELL_FIELD_Z = 0.9;
export const CELL_FIELD_SY = 0.5;                      // 1.8 x 0.6, the cell's footprint
const FACE_Z = CELL.d / 2 + 0.02;

/** Point sizes in world units at full field scale. */
export const FIELD_PT = 0.058;
export const HOT_PT = 0.13;
export const HOT_N = 150;                              // brightest neurons per field, drawn larger
export const BAND_PT = 0.016;

/** Illustrative activations: seeded per column. LINK is the one neuron marked in all 7 fields in beat 3
 * (rings and a label only, no line between fields: owner decision 2026-10-20). */
export const ACT_SEED = 4100;
export const LINK = Object.freeze({ k: 25 * FIELD_COLS + 180, values: Object.freeze([0.85, 0.2, 0.55, 1, 0.1, 0.65, 0.35]) });

/** Beat 3 opening order: left to right, skipping the focus column (already open). */
export const OPEN_ORDER = Object.freeze([0, 1, 2, 4, 5, 6]);
export const OPEN_T0 = 19.4;
export const OPEN_STAGGER = 0.3;

/**
 * Beat 4 slab: one band of 9,728 points per drawn layer row, filled bottom to top. Row 10 ("…") is the
 * elided band, layers 10 to 35: 26 layers. Drawn bands (10) plus elided (26) = 36 layers.
 */
export const SLAB_X = 8.75;
export const BAND_W = 1.0;
export const BAND_H = 0.5;
export const ELIDED_ROW = 10;
export const ELIDED_LAYERS = 26;
export const STEPS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((row) => Object.freeze({
  row, count: row === ELIDED_ROW ? ELIDED_LAYERS * PER_LAYER : PER_LAYER, elided: row === ELIDED_ROW,
})));
export const STEP_T0 = 28.6;
export const STEP_GAP = 0.48;
export const STEP_DUR = 0.6;                           // last step ends at 28.6 + 10 * 0.48 + 0.6 = 34.0
export const COUNTER = Object.freeze({ x: 9.7, y: 0, h: 0.8, pitch: 0.48 });

/** Muted brackets either side of every row-6 cell (beat 1 on): x offset from the column centre, half height, foot. */
export const BRACKET = Object.freeze({ x: CELL.w / 2 + 0.09, h: 0.46, foot: 0.1 });

export const DUST = Object.freeze({ count: 420, seed: 7, spread: Object.freeze([34, 22, 14]), z0: -10 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-04 cues: t must be a finite number, got ${String(t)}`);
}
function needCol(i) {
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-04 cues: column must be an integer in 0..${NX - 1}, got ${String(i)}`);
}
const bell = (t, a, b, c, d) => seg(t, a, b) * (1 - seg(t, c, d));

/** Whole-scene fade, 37 to 38 s. */
export function outro(t) {
  needT(t);
  return 1 - easeIO(seg(t, 37, 38));
}

/** How far beat 2's focus dimming has gone. */
function focusDim(t) {
  return easeIO(seg(t, 9.4, 10.4)) * (1 - easeIO(seg(t, 18.8, 19.8)));
}

/**
 * Rows that sit in the caption zone at beat 2's close camera. They ease out while the focus cell is open
 * (the light shot at 14 s had row 2's edge striking through the beat tag; review 2026-10-20).
 */
export const LOW_ROWS = 2;

/** How far the low rows are out: from 9.4 s until the camera reaches the row view (back 22.4 to 23.2 s). */
function lowOut(t) {
  return easeIO(seg(t, 9.4, 10.4)) * (1 - easeIO(seg(t, 22.4, 23.2)));
}

function needRow(j) {
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-04 cues: row must be an integer in 0..${NY - 1}, got ${String(j)}`);
}

/** Rise-in of cell (i, j): quick (0.8 to about 3.9 s), the viewer has seen the grid in scene 3. */
export function cellBuild(t, i, j) {
  needT(t);
  needRow(j);
  const a = 0.8 + j * 0.17 + i * 0.06;
  return easeOut(seg(t, a, a + 0.9)) * (j <= LOW_ROWS ? 1 - lowOut(t) : 1);
}

/**
 * Column visibility while the focus cell is open (beat 2): the other columns drop to 20%, the focus column
 * to 35%. The grid dims whole columns only, and the focus column's lower rows overprinted the caption tag
 * in light at 14 s (review, 2026-10-20); the exploded view in front carries the focus cell.
 */
export function columnDim(t, i) {
  needT(t);
  needCol(i);
  const d = 1 - (i === FOCUS.col ? 0.65 : 0.8) * focusDim(t);
  return d * outro(t);
}

/** Beat 3 opening time of column i (the focus column opened in beat 2). */
export function openTime(i) {
  needCol(i);
  if (i === FOCUS.col) return 10.8;
  return OPEN_T0 + OPEN_STAGGER * OPEN_ORDER.indexOf(i);
}

/** Start of the light-up sweep of column i's field. */
export function litStart(i) {
  needCol(i);
  return i === FOCUS.col ? 12.8 : openTime(i) + 0.6;
}

/** Light-up of a neuron at field row fraction rf (0 bottom, 1 top): a sweep from the bottom, 1.2 s in all. */
export function litAmount(t, i, rf) {
  needT(t);
  const s = litStart(i) + 0.7 * clamp(rf);
  return easeOut(seg(t, s, s + 0.5));
}

/** Flow glow of grid cell (i, j). */
export function cellGlow(t, i, j) {
  needT(t);
  needCol(i);
  let g = 0;
  if (j === FOCUS.row) {
    g += 0.32 * easeIO(seg(t, 2.6, 3.6)) * (1 - easeIO(seg(t, 27.8, 28.8)));
    if (i === FOCUS.col) g += 0.9 * bell(t, 16.9, 17.4, 17.6, 18.6);   // the residual add lands
    if (i !== FOCUS.col) { const o = openTime(i); g += 0.6 * bell(t, o, o + 0.2, o + 0.3, o + 0.9); }
  }
  if (i === FOCUS.col && j > FOCUS.row) {                               // the updated stream carries on up
    const py = FOCUS.row + (NY - 1 - FOCUS.row) * easeIO(seg(t, 17.4, 18.8));
    g += 0.55 * bell(t, 17.4, 17.6, 18.6, 19.2) * Math.exp(-((j - py) ** 2) / 0.5);
  }
  for (let s = 0; s < STEPS.length; s++) {                              // beat 4: a row pulses as its band fills
    if (STEPS[s].row !== j || STEPS[s].elided) continue;
    const a = STEP_T0 + STEP_GAP * s;
    g += 0.45 * bell(t, a, a + 0.3, a + 0.6, a + 1.4);
  }
  return Math.min(1, g);
}

/**
 * Token labels. They leave for beat 3 (19.0 to 19.8 s) and return for beat 4 (27.8 to 28.6 s): while the
 * camera travels along row 6 they overprinted the beat tag (shots at 22 to 26 s, review 2026-10-20).
 */
export function tokenOpacity(t, i) {
  needT(t);
  const away = easeIO(seg(t, 19.0, 19.8)) * (1 - easeIO(seg(t, 27.8, 28.6)));
  return easeOut(seg(t, 0.6, 1.8)) * columnDim(t, i) * (1 - away);
}

/** Row label opacity; with a row j, the low rows' labels leave with their cells in beat 2. */
export function rowLabelOpacity(t, j) {
  needT(t);
  if (j !== undefined) needRow(j);
  const low = j !== undefined && j <= LOW_ROWS ? 1 - lowOut(t) : 1;
  return easeOut(seg(t, 1.0, 2.4)) * 0.9 * outro(t) * low;
}

/** Muted brackets on both sides of every row-6 cell: the MLP stays inside its column. */
export function bracketAlpha(t) {
  needT(t);
  return 0.75 * easeIO(seg(t, 2.0, 3.0)) * (1 - seg(t, 27.8, 28.6));
}

/** Input barcode of the focus cell: lifts forward from the cell face (9.6 to 10.8 s), fades as the result merges. */
export function inputBar(t) {
  needT(t);
  const u = easeIO(seg(t, 9.6, 10.8));
  return {
    x: 0, y: IN_Y + 0.14 * Math.sin(Math.PI * u), z: lerp(FACE_Z, EXPLODE_Z, u),
    opacity: seg(t, 9.6, 9.9) * (1 - easeIO(seg(t, 16.4, 17.0))),
  };
}

/** Output barcode: narrows out of the field (14.4 to 16.0 s), then merges back into the cell (16.4 to 17.6 s). */
export function outputBar(t) {
  needT(t);
  const n = easeIO(seg(t, 14.4, 16.0));
  const m = easeIO(seg(t, 16.4, 17.6));
  return {
    x: 0,
    y: lerp(lerp(FIELD_Y, OUT_Y, n), IN_Y, m),
    z: lerp(EXPLODE_Z, FACE_Z + 0.02, m),
    sx: lerp(RATIO, 1, n),
    opacity: seg(t, 14.4, 14.8) * (1 - seg(t, 17.3, 17.8)),
  };
}

/** The residual "+": pops in front of the cell as the output lands. */
export function plusGlyph(t) {
  needT(t);
  const a = bell(t, 16.5, 16.9, 17.5, 18.0);
  return { opacity: a, scale: 0.7 + 0.3 * easeOut(seg(t, 16.5, 17.0)) };
}

/** The widen and narrow outlines (input to field, field to output). */
export function fanAlpha(t) {
  needT(t);
  return {
    widen: 0.55 * seg(t, 11.8, 12.8) * (1 - seg(t, 16.4, 17.0)),
    narrow: 0.55 * seg(t, 15.0, 16.0) * (1 - seg(t, 16.4, 17.0)),
  };
}

/** Width labels "2,560", "9,728", "2,560" and the muted "illustrative activations" tags. */
export function labelAlpha(t) {
  needT(t);
  const o = outro(t);
  return {
    inW: seg(t, 10.4, 11.0) * (1 - seg(t, 16.4, 17.0)),
    fieldW: seg(t, 12.2, 12.8) * (1 - seg(t, 19.0, 19.6)),
    outW: seg(t, 15.4, 16.0) * (1 - seg(t, 16.4, 16.9)),
    tag: 0.85 * seg(t, 13.0, 13.6) * (1 - seg(t, 19.0, 19.6)),
    tagRow: 0.85 * seg(t, 21.6, 22.4) * (1 - seg(t, 27.6, 28.2)) * o,
    same: 0.95 * seg(t, 22.6, 23.4) * (1 - seg(t, 27.4, 28.0)),
  };
}

/**
 * The rings round neuron LINK.k in all 7 fields (beat 3). No line joins them: the MLP never crosses
 * columns, and a line across the fields would say it does (owner decision 2026-10-20).
 */
export function ringAlpha(t) {
  needT(t);
  return 0.9 * easeIO(seg(t, 22.4, 23.4)) * (1 - seg(t, 27.4, 28.0));
}

/**
 * Transform and opacity of column i's neuron field. Local field units: FIELD_W x FIELD_H at scale 1.
 * Focus column: emerges from its barcode and widens 3.8x (10.8 to 12.8 s), shrinks back to cell width in
 * front of its cell (19.0 to 20.0 s). Other columns open in place from 19.4 s, 0.3 s apart. All fold into
 * their cells at 28.2 to 28.9 s.
 */
export function fieldState(t, i) {
  needT(t);
  needCol(i);
  const fold = easeIO(seg(t, 28.2, 28.9));
  let x = (i - FOCUS.col) * SPACING_X, y, z, sx, sy, opacity;
  if (i === FOCUS.col) {
    const w = easeIO(seg(t, 10.8, 12.8));
    const sh = easeIO(seg(t, 19.0, 20.0));
    const hover = 0.035 * Math.sin(t * 1.3) * (1 - sh);
    sx = lerp(lerp(1 / RATIO, 1, w), 1 / RATIO, sh);
    sy = lerp(lerp(BAR_H / FIELD_H, 1, w), CELL_FIELD_SY, sh);
    y = lerp(lerp(IN_Y, FIELD_Y, w) + hover * w, IN_Y, sh);
    z = lerp(EXPLODE_Z, CELL_FIELD_Z, sh);
    opacity = seg(t, 10.8, 11.4);
  } else {
    const o = openTime(i);
    const u = easeIO(seg(t, o + 0.2, o + 1.0));
    sx = 1 / RATIO;
    sy = lerp(BAR_H / FIELD_H, CELL_FIELD_SY, u);
    y = IN_Y;
    z = lerp(FACE_Z, CELL_FIELD_Z, easeIO(seg(t, o, o + 0.6)));
    opacity = seg(t, o + 0.2, o + 0.6);
  }
  sy *= 1 - 0.96 * fold;
  z = lerp(z, FACE_Z, fold);
  opacity *= (1 - fold) * outro(t);
  const pt = Math.max(0.36, Math.sqrt(sx * sy));
  return { x, y, z, sx, sy, opacity, pt };
}

/** Fill fraction of slab step s (0 to 1), eased. */
export function stepFill(t, s) {
  needT(t);
  if (!Number.isInteger(s) || s < 0 || s >= STEPS.length) throw new RangeError(`s1-04 cues: step must be an integer in 0..${STEPS.length - 1}, got ${String(s)}`);
  const a = STEP_T0 + STEP_GAP * s;
  return easeIO(seg(t, a, a + STEP_DUR));
}

/** Points drawn in band s (an elided step draws none). */
export function bandDrawn(t, s) {
  const f = stepFill(t, s);
  return STEPS[s].elided ? 0 : Math.round(PER_LAYER * f);
}

/** The counter: drawn points plus the elided layers' count, so it ends at exactly 350,208. */
export function counterValue(t) {
  needT(t);
  let v = 0;
  for (let s = 0; s < STEPS.length; s++) v += Math.round(STEPS[s].count * stepFill(t, s));
  return v;
}

/** Slab, counter and gap-label opacities (beat 4). */
export function slabAlpha(t) {
  needT(t);
  const o = outro(t);
  const g = STEPS.findIndex((s) => s.elided);
  const ga = STEP_T0 + STEP_GAP * g;
  return {
    slab: seg(t, 28.4, 28.8) * o,
    counter: seg(t, 28.4, 29.0) * o,
    gap: 0.9 * seg(t, ga, ga + 0.4) * o,
    title: 0.85 * seg(t, 28.8, 29.4) * o,
  };
}

/** Group a non-negative integer with commas: 350208 -> "350,208". */
export function formatCount(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s1-04 cues: count must be a non-negative integer, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Illustrative activations of column i's 9,728 neurons, 0..1: mostly quiet, a few strong (seeded per
 * column, so each column lights differently). LINK.k is pinned per column so the traced neuron visibly differs.
 */
export function activations(i) {
  needCol(i);
  const r = seededRng(ACT_SEED + i * 7919);
  const a = new Float32Array(PER_LAYER);
  for (let k = 0; k < PER_LAYER; k++) {
    const base = r() ** 4 * 0.55;
    a[k] = r() < 0.02 ? 0.6 + 0.4 * r() : base;
  }
  a[LINK.k] = LINK.values[i];
  return a;
}

/** Local position of neuron k in a field at scale 1: column k mod 256, row k div 256 (row 0 at the bottom). */
export function neuronLocal(k) {
  if (!Number.isInteger(k) || k < 0 || k >= PER_LAYER) throw new RangeError(`s1-04 cues: neuron index must be in 0..${PER_LAYER - 1}, got ${String(k)}`);
  const c = k % FIELD_COLS, r = Math.floor(k / FIELD_COLS);
  return [(c - (FIELD_COLS - 1) / 2) * (FIELD_W / FIELD_COLS), (r - (FIELD_ROWS - 1) / 2) * (FIELD_H / FIELD_ROWS), r / (FIELD_ROWS - 1)];
}

/** Background dust drift: a slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
