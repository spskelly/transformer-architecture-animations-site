// s3-10 cues: layout, every string drawn and every time-shaped value, as pure functions of t in real seconds.
// Kept apart from scene.js so timing and text can be unit tested in Node without a canvas.
//   - no clocks, no randomness, no state between calls: the same t gives the same value;
//   - every cue checks t first;
//   - the two numbers on screen (the layer count and the mirror index) are read from core/series3-data.js;
//   - layout data is frozen.
import { seg, easeOut, easeIO, lerp } from 'core';
import { SERIES3, pct1 } from 'core/series3-data.js';

const WHO = 's3-10-open cues';

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
function needInt(v, lo, hi, what) {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new RangeError(`${WHO}: ${what} must be an integer ${lo} to ${hi}, got ${String(v)}`);
  return v;
}

/** Layers of the small model, and the last byte index of a glued pair (output i mirrors input MIRROR - i). */
export const LAYERS = needInt(SERIES3.model.layers, 1, 12, 'SERIES3.model.layers');
export const MIRROR = needInt(SERIES3.soup.pairBytes, 2, 4096, 'SERIES3.soup.pairBytes') - 1;

export const DURATION = 60;   // meta.duration; beat 06 (halfway) holds the finished frame of beat 05
export const NX = 7;                       // three input columns, SEP, three output columns
export const NY = LAYERS + 1;              // embedding row plus the layers
/** What each column stands for. `byte` is the byte index it shows, null for an elided run or SEP. */
export const COLUMNS = deepFreeze([
  { side: 'in', byte: 0, text: '0' },
  { side: 'in', byte: null, text: '...' },
  { side: 'in', byte: MIRROR, text: String(MIRROR) },
  { side: 'sep', byte: null, text: 'SEP' },
  { side: 'out', byte: 0, text: '0' },
  { side: 'out', byte: null, text: '...' },
  { side: 'out', byte: MIRROR, text: String(MIRROR) },
]);
/** The predicted mirror pattern, as column pairs: the k-th output column back to the k-th input column from the right. */
export const PAIRS = deepFreeze([0, 1, 2].map((k) => ({ from: 4 + k, to: 2 - k })));

/** Grid units (core/grid.js): column pitch 2.2, row pitch 1, cell 1.8 by 0.62. */
const PITCH = 2.2;
const CELL_W = 1.8;
const CELL_H = 0.62;
/** The model group: position of the bottom row's centre and its scale. REST for beats 01 to 03, SMALL from beat 04. */
export const REST = deepFreeze({ x: -3.6, y: 2.0, s: 0.6 });
export const SMALL = deepFreeze({ x: -9.95, y: 2.6, s: 0.42 });
const colX = (i, p = REST) => p.x + (i - (NX - 1) / 2) * PITCH * p.s;
const rowY = (j, p = REST) => p.y + j * p.s;
const gridTop = (p) => rowY(NY - 1, p) + (CELL_H / 2) * p.s;
const gridLeft = (p) => colX(0, p) - (CELL_W / 2) * p.s;
const gridRight = (p) => colX(NX - 1, p) + (CELL_W / 2) * p.s;

const H = 0.5;                             // smallest label: about 13.9 px of glyph at 1280x720 in frame F
const RING = { col: 6, row: Math.min(NY - 1, 4) };
const SLOT_B = { x: -2.65, y: SMALL.y, s: SMALL.s };
const STEP_X = -2.6;
const RAW = { x: 3.2, y: 3.9 };
const NAME_Y = 1.2;
const TAG_Y = 0.55;

export const LAYOUT = deepFreeze({
  h: { small: H, name: 0.54, header: 0.56, model: 0.66 },
  pitch: PITCH,
  // local to the model group (grid units)
  box: { x0: -(NX - 1) / 2 * PITCH - CELL_W / 2 - 0.3, x1: (NX - 1) / 2 * PITCH + CELL_W / 2 + 0.3, y0: -CELL_H / 2 - 0.3, y1: NY - 1 + CELL_H / 2 + 0.3 },
  strip: { count: 20, cell: 0.26, gap: (2 * PITCH + CELL_W - 20 * 0.26) / 19, y: -1.25, inX: -2 * PITCH, outX: 2 * PITCH },
  seed: { trained: 31, untrained: 97 },
  // world, model at REST
  modelLabel: { x: REST.x, y: (rowY(0) + rowY(NY - 1)) / 2 },
  colLabelY: rowY(0) - 1.25 * REST.s - 0.62,
  colX: COLUMNS.map((_, i) => colX(i)),
  groupCap: { y: rowY(0) - 1.25 * REST.s - 1.25, inX: colX(1), outX: colX(5) },
  layers: { x: gridLeft(REST) - 0.45, y: (rowY(0) + rowY(NY - 1)) / 2 },
  readout: { x: 3.3, y: [2.65, 2.0], frame: [1.5, 1.45, 5.1, 3.2] },
  ring: {
    col: RING.col, row: RING.row,
    rect: [colX(RING.col) - 0.54 - 0.09, rowY(RING.row) - 0.186 - 0.09, colX(RING.col) + 0.54 + 0.09, rowY(RING.row) + 0.186 + 0.09],
  },
  probe: {
    lead: [[colX(RING.col) + 0.63, rowY(RING.row)], [1.7, rowY(RING.row)]],
    rect: [1.7, rowY(RING.row) - 0.5, 4.9, rowY(RING.row) + 0.5],
    text: { x: 3.3, y: rowY(RING.row) },
    tag: { x: 3.3, y: rowY(RING.row) + 1.0 },
  },
  arcs: { y: gridTop(REST) + 0.12, rise: [0.75, 1.3, 1.85], x: PAIRS.map((p) => [colX(p.from), colX(p.to)]) },
  predTag: { x: REST.x, y: 8.4 },
  formula: { x: -13.2, y: 7.0 },
  // world, beats 04 and 05
  slotB: SLOT_B,
  raw: { ...RAW, count: 20, cell: 0.14, gap: 0.04 },
  names: { y: NAME_Y, tagY: TAG_Y, x: [SMALL.x, SLOT_B.x, RAW.x] },
  bracket: {
    y: 6.1,
    drops: [[SMALL.x, gridTop(SMALL) + 0.25], [SLOT_B.x, gridTop(SLOT_B) + 0.25], [RAW.x, RAW.y + 0.3]],
    label: { x: SLOT_B.x, y: 6.75 },
  },
  step: {
    results: { y: [6.45, 5.95] },
    rect: [STEP_X - 1.4, SMALL.y - 0.13, STEP_X + 1.4, gridTop(SMALL)], x: STEP_X, y: NAME_Y, tagY: TAG_Y,
    strip: { count: 12, cell: 0.16, gap: 0.04, y: SMALL.y - 1.25 * SMALL.s },
  },
  // the checklist card
  list: { frame: [5.55, 1.95, 13.45, 8.6], headerX: 5.95, headerY: 8.0, statusY: 7.3, boxX: 5.95, box: 0.4, textX: 6.65, itemY: [6.35, 5.55, 4.75, 3.95, 3.15, 2.35] },
  stroke: { arc: 0.07, ring: 0.06, plan: 0.045, arcDash: [0.26, 0.2], planDash: [0.16, 0.13] },
});

/** Text that does not depend on the pending status. Numbers come from the data (LAYERS, MIRROR). */
export const TEXT = deepFreeze({
  model: 'model',
  layers: `${LAYERS} layers`,
  groupIn: 'input bytes',
  groupOut: 'output bytes',
  readout: ['measured so far', 'accuracy only'],
  probe: 'replicator?',
  probeTag: 'probe, planned',
  predTag: 'prediction, not observed',
  formula: `output i to input ${MIRROR} - i`,
  names: ['trained', 'untrained', 'raw bytes'],
  nameTags: [null, 'planned control', 'planned floor'],
  bracket: 'planned: the same probe on each',
  step: 'step model: one step at a time',
  stepResults: ['exact on one step', 'doing nothing'],
  listHeader: 'open, no results',
  items: ['probe for replicator, per layer', 'untrained control, raw-byte floor', 'ablation, patching', '10-epoch step model', '30-epoch outcome run', 'swapped-semantics retrain'],
});
/** When each checklist item starts to appear: beat 02, two in beat 04, three in beat 05. */
export const ITEM_T0 = Object.freeze([12.2, 30.2, 34.4, 41.0, 41.8, 42.6]);

/** The strings that depend on the status words (from status.js). */
export function statusText(status) {
  if (!status || typeof status.interpretability !== 'string' || ['outcome30Epoch', 'stepModel10Epoch', 'swappedSemantics'].some((k) => typeof status[k] !== 'string')) {
    throw new TypeError(`${WHO}: statusText needs the result of pendingStatus`);
  }
  // the header already says "no results"; the status line keeps to the first clause so it fits the card
  return Object.freeze({ listStatus: `inside the model: ${status.interpretability.split(',')[0]}` });
}

const NS = SERIES3.step;
/** The two numbers drawn beside the step model (beat 05): exact one-step match, and the do-nothing baseline's. */
export const STEP_RESULT = Object.freeze({
  checkpoint: needInt(NS.selectedStep, 1, 1e9, 'SERIES3.step.selectedStep'),
  exact: NS.test.overall.model.exact,
  noOp: NS.test.overall['no-op'].exact,
  converged: NS.converged,
});
/** The tag under the step model and its two result lines, from SERIES3.step. Refuses a step model that now claims to be converged. */
export function stepText(step = STEP_RESULT) {
  if (step.converged !== false) throw new Error(`${WHO}: the step model is no longer marked not converged; this scene says it is`);
  if (!(step.exact > step.noOp)) throw new RangeError(`${WHO}: the step model does not beat doing nothing; the result lines would mislead`);
  return Object.freeze({
    tag: `checkpoint ${String(step.checkpoint).replace(/\B(?=(\d{3})+$)/g, ',')}, not converged`,
    lines: Object.freeze([`${TEXT.stepResults[0]}: ${pct1(step.exact)}`, `${TEXT.stepResults[1]}: ${pct1(step.noOp)}`]),
  });
}
/** Every string the scene can draw, for the text tests. */
export function allText(status) {
  const s = statusText(status);
  return [
    TEXT.model, TEXT.layers, TEXT.groupIn, TEXT.groupOut, ...TEXT.readout, TEXT.probe, TEXT.probeTag, TEXT.predTag, TEXT.formula,
    ...TEXT.names, ...TEXT.nameTags.filter(Boolean), TEXT.bracket, TEXT.step, TEXT.listHeader, ...TEXT.items,
    ...COLUMNS.map((c) => c.text), s.listStatus, stepText().tag, ...stepText().lines,
  ];
}

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
function needIndex(k, n, what) {
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new TypeError(`${WHO}: ${what} index must be an integer 0 to ${n - 1}, got ${String(k)}`);
}
const T4 = 27.6;                            // end of beat 03: the rest-pose furniture leaves
const T5 = 37.5;                            // end of beat 04: the controls leave
const out3 = (t) => 1 - seg(t, T4, T4 + 0.4);
const out4 = (t) => 1 - seg(t, T5, T5 + 0.4);

/** Whole-scene fade: up over the first half second, down over the last. */
export function fade(t) { needT(t); return seg(t, 0, 0.5) * (1 - seg(t, DURATION - 0.5, DURATION)); }

/** Where the model group sits: REST until beat 04, then it shrinks aside to make room for the controls. */
export function modelPose(t) {
  needT(t);
  const u = easeIO(seg(t, 28.0, 29.4));
  return { x: lerp(REST.x, SMALL.x, u), y: lerp(REST.y, SMALL.y, u), s: lerp(REST.s, SMALL.s, u) };
}

// beat 01: the closed box, the two strips, the readout
export function boxOutline(t) { needT(t); return seg(t, 0.1, 0.7) * lerp(1, 0.45, seg(t, 7.8, 8.8)); }
export function boxFill(t) { needT(t); return seg(t, 0.1, 0.7) * (1 - seg(t, 7.8, 8.8)); }
export function modelLabel(t) { needT(t); return seg(t, 0.3, 0.9) * (1 - seg(t, 7.8, 8.4)); }
export function stripAlpha(t) { needT(t); return seg(t, 0.2, 0.8); }
export function groupCap(t) { needT(t); return seg(t, 0.5, 1.1) * out3(t); }
export function readout(t) { needT(t); return seg(t, 3.0, 3.8) * out3(t); }
/** Beat 01 motion: a pulse runs along the input strip, then the output strip fills in the written-byte colour. */
export function stripLevel(t, side, i, n) {
  needT(t);
  if (side !== 'in' && side !== 'out') throw new TypeError(`${WHO}: strip side must be "in" or "out"`);
  needIndex(i, n, 'strip cell');
  if (side === 'in') {
    const p = seg(t, 0.9, 1.9) * (n + 5) - 3;
    return Math.max(0, 1 - Math.abs(i - p) / 2.5) * seg(t, 0.9, 1.0) * (1 - seg(t, 1.8, 1.9));
  }
  const a = 2.0 + (i / n) * 1.0;
  return 0.75 * easeOut(seg(t, a, a + 0.3)) * (1 - seg(t, 6.4, 7.4));
}

// beat 02: the box opens to the grid, one cell is ringed, a planned probe reads it
export function cellBuild(t, i, j) {
  needT(t); needIndex(i, NX, 'column'); needIndex(j, NY, 'row');
  const a = 8.2 + j * 0.18 + i * 0.05;
  return easeOut(seg(t, a, a + 0.8));
}
export function colLabel(t) { needT(t); return seg(t, 9.4, 10.0) * out3(t); }
export function ring(t) { needT(t); return seg(t, 10.2, 10.8) * (1 - seg(t, 17.3, 17.7)); }
export function probeProgress(t) { needT(t); return easeIO(seg(t, 10.6, 11.4)); }
export function probeAlpha(t) { needT(t); return seg(t, 10.6, 10.8) * (1 - seg(t, 17.3, 17.7)); }
export function probeText(t) { needT(t); return seg(t, 11.1, 11.6) * (1 - seg(t, 17.3, 17.7)); }
export function listHeader(t) { needT(t); return seg(t, 11.6, 12.2); }
export function listStatus(t) { needT(t); return seg(t, 11.9, 12.4); }
export function itemAlpha(t, k) { needT(t); needIndex(k, ITEM_T0.length, 'item'); return seg(t, ITEM_T0[k], ITEM_T0[k] + 0.8); }

// beat 03: the predicted mirror pattern, dashed, drawn on one arc at a time
export function predProgress(t, k) { needT(t); needIndex(k, PAIRS.length, 'arc'); return easeIO(seg(t, 18.4 + 0.7 * k, 19.8 + 0.7 * k)); }
export function predAlpha(t) { needT(t); return seg(t, 18.2, 18.4) * out3(t); }
export function predTag(t) { needT(t); return seg(t, 17.8, 18.2) * out3(t); }
export function formula(t) { needT(t); return seg(t, 20.6, 21.4) * out3(t); }

// beat 04: trained, untrained and raw bytes side by side, one planned probe across the three
export function slotName(t, k) {
  needT(t); needIndex(k, 3, 'slot');
  if (k === 0) return seg(t, 29.4, 30.0);
  return (k === 1 ? seg(t, 30.0, 30.6) : seg(t, 30.8, 31.4)) * out4(t);
}
export function untrainedBuild(t, i, j) {
  needT(t); needIndex(i, NX, 'column'); needIndex(j, NY, 'row');
  const a = 29.5 + j * 0.1 + i * 0.03;
  return easeOut(seg(t, a, a + 0.6)) * out4(t);
}
export function rawAlpha(t) { needT(t); return seg(t, 30.6, 31.2) * out4(t); }
export function bracketProgress(t) { needT(t); return easeIO(seg(t, 31.4, 32.4)); }
export function bracketAlpha(t) { needT(t); return seg(t, 31.4, 31.6) * out4(t); }
export function bracketLabel(t) { needT(t); return seg(t, 32.0, 32.6) * out4(t); }

// beat 05: the second model, built but not converged: solid outline, its checkpoint and two results
export function stepProgress(t) { needT(t); return easeIO(seg(t, 38.3, 39.5)); }
export function stepResult(t) { needT(t); return seg(t, 40.6, 41.4); }
export function stepStrip(t) { needT(t); return 0.6 * seg(t, 39.0, 39.6); }
export function stepAlpha(t) { needT(t); return seg(t, 38.3, 38.5); }
export function stepLabel(t) { needT(t); return seg(t, 39.2, 39.8); }
export function stepTag(t) { needT(t); return seg(t, 40.0, 40.6); }
