// s3-05 cues: layout data, on-screen text and every time-shaped value, as pure functions of t in real
// seconds. Kept apart from scene.js so the timing and the text can be unit tested in Node without a canvas.
// Every number that exists in core/series3-data.js is read from it here; none is typed. The two Series 1
// figures in the comparison line (Qwen3-4B) are not in that module: the layer count comes from core's
// NEURON_SPEC and the width is the one constant typed below.
import { seg, easeOut, easeIO, lerp, gridLayout, NEURON_SPEC } from 'core';
import { SERIES3 } from 'core/series3-data.js';

const M = SERIES3.model;
const SOUP = SERIES3.soup;
/** Whole number with thousands separators. */
const count = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Markers in the vocabulary (START and SEP) and the input bytes between them. */
export const MARKERS = 2;
export const INPUT_BYTES = M.inputTokens - MARKERS;
export const OUTPUT_BYTES = M.outputTokens;
export const BYTE_VALUES = M.vocab - MARKERS;

/** Series 1 model, for the muted comparison line only. */
export const SERIES1 = Object.freeze({ name: 'Qwen3-4B', layers: NEURON_SPEC.layers, width: 2560 });

/**
 * The drawn columns, left to right. The row is elided: `gap` slots stand for the bytes not drawn and show
 * "..." instead of a cell, in the token row and in every grid row, so the picture never reads as 9 tokens.
 */
export const SLOTS = Object.freeze([
  { kind: 'marker', text: 'START' },
  { kind: 'in', text: 'in 1' },
  { kind: 'gap', run: 'in' },
  { kind: 'in', text: `in ${INPUT_BYTES}` },
  { kind: 'marker', text: 'SEP' },
  { kind: 'out', text: 'out 1' },
  { kind: 'out', text: 'out 2' },
  { kind: 'out', text: 'out 3' },
  { kind: 'gap', run: 'out' },
].map((s) => Object.freeze(s)));
export const NX = SLOTS.length;
export const NY = M.layers + 1;            // the embedding row plus one row per layer
export const ELLIPSIS = '…';
export const isGap = (i) => SLOTS[i].kind === 'gap';
export const ROW_TEXT = Object.freeze(Array.from({ length: NY }, (_, j) => (j === 0 ? 'emb' : String(j))));
export const GRID_SEED = 305;

/**
 * World placement. Camera [0, 3, 23], fov 38, and the runner shifts the picture up by 9% of the height:
 * x -14 to 14, y -1.9 (top of the caption zone) to 9.5.
 */
export const MODEL = Object.freeze({ x: -2.6, y: 2.4, scale: 0.85 });
const L = gridLayout({ columns: NX, rows: NY });
export const colX = (i) => L.colX(i);
export const rowY = (j) => L.rowY(j);
/** The grid's outline in the model group's own units (cells are 1.8 x 0.62). */
export const FRAME = Object.freeze({ x0: L.colX(0) - 3.0, x1: L.colX(NX - 1) + 1.2, y0: -0.62, y1: L.rowY(NY - 1) + 0.62 });
export const ROW_LABEL = Object.freeze({ x: L.colX(0) - 2.2, height: 0.56 });
export const GAP_MARK = Object.freeze({ height: 0.95, lift: 0.2 });

/** Token row, in the token group's own units (the same column pitch as the grid). */
export const TOKEN = Object.freeze({
  w: 1.62, h: 0.74, label: 0.56, gapLabel: 1.1, gapLift: 0.24,
  braceY: -0.86, braceLabel: 0.56, braceHead: 0.16,
  fill: 0.3, hollow: 0.4, faint: 0.35,
});
/** The token row starts large and centred (beats 1 and 2), then drops under the grid (beat 3). */
export const TOKEN_HIGH = Object.freeze({ x: 0, y: 4.3, scale: 1.35 });
export const TOKEN_LOW = Object.freeze({ x: MODEL.x, y: 1.12, scale: MODEL.scale });
export const TOKEN_MOVE = Object.freeze([20.2, 21.8]);

const slotRange = (run) => {
  const idx = SLOTS.map((s, i) => (s.kind === run || s.run === run ? i : -1)).filter((i) => i >= 0);
  return [idx[0], idx[idx.length - 1]];
};
/** Braces under the two runs: [first slot, last slot], label, draw-on window. */
export const BRACES = Object.freeze([
  Object.freeze({ run: 'in', slots: Object.freeze(slotRange('in')), text: `${count(INPUT_BYTES)} input bytes`, draw: Object.freeze([9.9, 11.0]) }),
  Object.freeze({ run: 'out', slots: Object.freeze(slotRange('out')), text: `${count(OUTPUT_BYTES)} output bytes`, draw: Object.freeze([11.6, 12.7]) }),
]);

/** Output slots fill one at a time, left to right (beat 2). */
export const OUT_FILL = Object.freeze({ t0: 13.4, step: 1.25, dur: 0.6 });
const OUT_SLOTS = SLOTS.map((s, i) => (s.kind === 'out' || s.run === 'out' ? i : -1)).filter((i) => i >= 0);
/** Reading sweep over START, the input run and SEP (beat 2). */
export const READ = Object.freeze({ t0: 9.9, step: 0.5, width: 0.4 });

/** Attention from one output column (beat 4): every earlier drawn column, never a later one. */
export const SRC = 6;
const earlier = Object.freeze(Array.from({ length: SRC }, (_, k) => SRC - 1 - k));
export const BUNDLES = Object.freeze([
  Object.freeze({ layer: 2, src: SRC, targets: earlier, t0: 30.8, dur: 1.4, stagger: 0.2 }),
  Object.freeze({ layer: 5, src: SRC, targets: earlier, t0: 34.6, dur: 1.4, stagger: 0.2 }),
]);
export const BLOCKED = Object.freeze({ layer: 2, src: SRC, t0: 33.2, dur: 0.7 });
export const ATTENTION_OUT = Object.freeze([38.1, 38.9]);

/** Right-hand panel, world units. */
export const PANEL = Object.freeze({
  x: 6.6,
  readoutY: Object.freeze([6.7, 5.7, 4.7, 3.7]), readoutH: 0.62,
  compareY: Object.freeze([2.3, 1.65]), compareH: 0.48,
  card: Object.freeze({ origin: Object.freeze([8.7, 7.6]), width: 4.9, labelHeight: 0.55 }),
  linkY: 5.8, dash: 0.3, dashGap: 0.2, dashH: 0.08, crossH: 1.5, tagH: 0.48,
  stepsY: Object.freeze([2.7, 1.9]), stepsH: 0.62, stepsX: 10.0,
});
export const VOCAB = Object.freeze({ x: 0, y: 7.3, height: 0.8 });
export const TITLE = Object.freeze({ height: 0.56 });

/** Every string drawn, built from the data. */
export const TEXT = Object.freeze({
  vocab: `${count(M.vocab)} tokens: ${count(BYTE_VALUES)} bytes + START + SEP`,
  title: 'the model',
  readouts: Object.freeze([
    `${count(M.layers)} layers`,
    `${count(M.width)} wide`,
    `${count(M.heads)} heads per layer`,
    `${(M.params / 1e6).toFixed(1)} million weights`,
  ]),
  compare: Object.freeze([`Series 1 model (${SERIES1.name}):`, `${count(SERIES1.layers)} layers, ${count(SERIES1.width)} wide`]),
  rules: Object.freeze(['the rules', SOUP.ops.map((o) => o.char).join(' '), `${count(SOUP.ops.length)} instructions`]),
  notGiven: 'never given',
  steps: Object.freeze([`${count(M.layers)} layers against`, `up to ${count(SOUP.stepLimit)} steps`]),
});

export const DUST = Object.freeze({ count: 260, seed: 35, spread: Object.freeze([40, 22, 12]), y0: 3, z0: -11 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-05 cues: t must be a finite number, got ${String(t)}`);
}
function needIndex(i, n, what) {
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`s3-05 cues: ${what} must be an integer in 0..${n - 1}, got ${String(i)}`);
}

/** Where the token row sits: { x, y, scale }. */
export function tokenPose(t) {
  needT(t);
  const u = easeIO(seg(t, TOKEN_MOVE[0], TOKEN_MOVE[1]));
  return { x: lerp(TOKEN_HIGH.x, TOKEN_LOW.x, u), y: lerp(TOKEN_HIGH.y, TOKEN_LOW.y, u), scale: lerp(TOKEN_HIGH.scale, TOKEN_LOW.scale, u) };
}

/** Slot i of the token row appearing, left to right (beat 1). */
export function slotAlpha(t, i) {
  needT(t); needIndex(i, NX, 'slot');
  const a = 0.5 + i * 0.22;
  return easeOut(seg(t, a, a + 0.8));
}

/** How written slot i is: 1 for what the model reads, 0 to 1 for an output slot as it is written (beat 2). */
export function slotWritten(t, i) {
  needT(t); needIndex(i, NX, 'slot');
  const n = OUT_SLOTS.indexOf(i);
  if (n < 0) return 1;
  const a = OUT_FILL.t0 + n * OUT_FILL.step;
  return easeOut(seg(t, a, a + OUT_FILL.dur));
}

/** A short brightening of slot i: the reading sweep (beat 2), the write flash, and the attention source (beat 4). */
export function slotPulse(t, i) {
  needT(t); needIndex(i, NX, 'slot');
  let p = 0;
  const n = OUT_SLOTS.indexOf(i);
  if (n < 0) {
    const c = READ.t0 + i * READ.step;
    p = Math.exp(-(((t - c) / READ.width) ** 2));
  } else {
    const c = OUT_FILL.t0 + n * OUT_FILL.step + OUT_FILL.dur * 0.5;
    p = Math.exp(-(((t - c) / READ.width) ** 2));
  }
  if (i === SRC) p = Math.max(p, seg(t, 30.2, 30.7) * (1 - seg(t, ATTENTION_OUT[0], ATTENTION_OUT[1])));
  return Math.min(1, p);
}

/** Brace k: draw-on progress 0..1. */
export function braceProgress(t, k) {
  needT(t); needIndex(k, BRACES.length, 'brace');
  return seg(t, BRACES[k].draw[0], BRACES[k].draw[1]);
}

/** The vocabulary readout: up in beat 1, gone as the grid arrives. */
export function vocabAlpha(t) {
  needT(t);
  return easeOut(seg(t, 2.6, 3.6)) * (1 - seg(t, 19.7, 20.4));
}

/** When grid row j starts to rise (beat 3, bottom to top). */
export const rowStart = (j) => 21.6 + j * 0.3;

/** Rise-in of grid cell (i, j). An elided column never builds: it shows "..." instead. */
export function cellBuild(t, i, j) {
  needT(t); needIndex(i, NX, 'column'); needIndex(j, NY, 'row');
  if (isGap(i)) return 0;
  const a = rowStart(j) + i * 0.04;
  return easeOut(seg(t, a, a + 1.0));
}

/** Row label and "..." marks of row j: with the row. */
export function rowAlpha(t, j) {
  needT(t); needIndex(j, NY, 'row');
  return easeOut(seg(t, rowStart(j) + 0.2, rowStart(j) + 1.1));
}

/** The outline and title around the grid. */
export function frameAlpha(t) {
  needT(t);
  return easeOut(seg(t, 21.2, 22.4));
}

export function columnDim(t, _i) {
  needT(t);
  return 1;
}

/** Flow glow: a pulse up the source column as beat 4 starts. */
export function cellGlow(t, i, j) {
  needT(t); needIndex(i, NX, 'column'); needIndex(j, NY, 'row');
  if (i !== SRC) return 0;
  const a = 30.2 + j * 0.08;
  return 0.8 * seg(t, a, a + 0.3) * (1 - seg(t, a + 0.5, a + 1.2));
}

const attentionOut = (t) => 1 - seg(t, ATTENTION_OUT[0], ATTENTION_OUT[1]);

export function bundleAlpha(b, t) {
  needT(t);
  return seg(t, b.t0 - 0.3, b.t0 + 0.2) * attentionOut(t);
}
export function bundleOptions(b) {
  return { t0: b.t0, dur: b.dur, stagger: b.stagger, alpha: (t) => bundleAlpha(b, t) };
}
export function blockedAlpha(t) {
  needT(t);
  return seg(t, BLOCKED.t0, BLOCKED.t0 + 0.3) * attentionOut(t);
}

const READOUT_T = Object.freeze([22.6, 23.2, 23.8, 24.3]);
const panelOut = (t) => 1 - seg(t, 38.3, 39.1);
/** Readout n of the right-hand panel (beat 3), gone before the rules card (beat 5). */
export function readoutAlpha(t, n) {
  needT(t); needIndex(n, READOUT_T.length, 'readout');
  return easeOut(seg(t, READOUT_T[n], READOUT_T[n] + 0.7)) * panelOut(t);
}
export function compareAlpha(t) {
  needT(t);
  return easeOut(seg(t, 26.0, 26.8)) * panelOut(t);
}

/** Beat 5: the rules card, the link toward the model that never completes its meaning, the cross, the readout. */
export function cardAlpha(t) {
  needT(t);
  return easeOut(seg(t, 39.3, 40.2));
}
export function linkProgress(t) {
  needT(t);
  return seg(t, 40.5, 41.4);
}
export function crossAlpha(t) {
  needT(t);
  return seg(t, 41.4, 41.8);
}
export function stepsAlpha(t, n) {
  needT(t); needIndex(n, TEXT.steps.length, 'steps line');
  return easeOut(seg(t, 42.2 + n * 0.4, 42.9 + n * 0.4));
}

export function dustMotion(t) {
  needT(t);
  return { rotY: Math.sin(t * 0.05) * 0.02, y: DUST.y0 + Math.sin(t * 0.15) * 0.3 };
}
