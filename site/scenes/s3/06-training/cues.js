// s3-06 cues: layout, the data-derived figure content, and every time-shaped value, as pure functions.
// every result number drawn comes from core/series3-data.js (SERIES3.training, SERIES3.earlier); nothing here types one.
// the only typed numbers are layout and timing.
import { seg, easeOut } from 'core';
import { SERIES3, pct1 } from 'core/series3-data.js';
import meta from './meta.js';

export const DURATION = meta.duration;
export const FADE = 0.5;

// ---------- chart layout (world units; series3-plan.md, chart frame F) ----------

export const PLOT = Object.freeze({ x0: -6, x1: 6, y0: 0.8, y1: 7.8 });
/** x tick spacing in steps and y ticks as fractions: axis furniture, not results. */
export const X_TICK_EVERY = 2000;
export const Y_TICKS = Object.freeze([0, 0.25, 0.5, 0.75, 1]);
/** the gap bracket sits this far right of the last checkpoint. */
export const BRACKET_DX = 0.4;

const isFrac = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** integer with thousands commas, locale independent. */
export function intText(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s3-06 intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** training step to x, to scale; off-axis steps throw instead of clamping. */
export function stepX(step, totalSteps) {
  if (!Number.isInteger(totalSteps) || totalSteps < 1) throw new RangeError(`s3-06 stepX: totalSteps must be a positive integer, got ${String(totalSteps)}`);
  if (typeof step !== 'number' || !Number.isFinite(step) || step < 0 || step > totalSteps) {
    throw new RangeError(`s3-06 stepX: step must be within [0, ${totalSteps}], got ${String(step)}`);
  }
  return PLOT.x0 + (step / totalSteps) * (PLOT.x1 - PLOT.x0);
}

/** accuracy (a fraction) to y; values outside [0, 1] throw instead of clamping. */
export function accY(acc) {
  if (!isFrac(acc)) throw new RangeError(`s3-06 accY: accuracy must be a fraction in [0, 1], got ${String(acc)}`);
  return PLOT.y0 + acc * (PLOT.y1 - PLOT.y0);
}

function checkCurve(curve) {
  if (!Array.isArray(curve) || curve.length < 2 || curve.length > 64) throw new TypeError('s3-06: training.curve must be an array of 2 to 64 checkpoints');
  curve.forEach((r, i) => {
    if (!r || typeof r !== 'object') throw new TypeError(`s3-06: curve[${i}] must be an object`);
    if (!Number.isInteger(r.step) || r.step < 0) throw new RangeError(`s3-06: curve[${i}].step must be a non-negative integer, got ${String(r.step)}`);
    if (i > 0 && r.step <= curve[i - 1].step) throw new RangeError(`s3-06: curve steps must ascend (curve[${i}].step = ${r.step})`);
    for (const k of ['greedyWrittenAcc', 'teacherForcedWrittenAcc']) {
      if (!isFrac(r[k])) throw new RangeError(`s3-06: curve[${i}].${k} must be a fraction in [0, 1], got ${String(r[k])}`);
    }
  });
}

/**
 * everything the chart draws, read from SERIES3.training (the 10-epoch run) and SERIES3.earlier (the 3-epoch
 * pilot, whose kept checkpoint is marked on the same curve). refuses data it cannot draw honestly.
 */
export function figureData(training = SERIES3.training, earlier = SERIES3.earlier) {
  if (!training || typeof training !== 'object') throw new TypeError('s3-06 figureData: the SERIES3.training section is required');
  if (!earlier || typeof earlier !== 'object') throw new TypeError('s3-06 figureData: the SERIES3.earlier section is required');
  const { curve, totalSteps, selectedStep } = training;
  checkCurve(curve);
  if (!Number.isInteger(totalSteps) || totalSteps < 1) throw new RangeError(`s3-06 figureData: totalSteps must be a positive integer, got ${String(totalSteps)}`);
  if (curve[0].step !== 0) throw new RangeError(`s3-06 figureData: the first checkpoint must be step 0 (the untrained model), got ${curve[0].step}`);
  if (curve.at(-1).step !== totalSteps) throw new RangeError(`s3-06 figureData: the last checkpoint (${curve.at(-1).step}) must be the last step (${totalSteps})`);
  const selIndex = curve.findIndex((r) => r.step === selectedStep);
  if (selIndex < 0) throw new RangeError(`s3-06 figureData: selectedStep ${String(selectedStep)} is not a checkpoint`);
  // "kept" means chosen by best validation greedy accuracy; refuse a curve where another checkpoint is higher.
  const best = Math.max(...curve.map((r) => r.greedyWrittenAcc));
  if (curve[selIndex].greedyWrittenAcc !== best) throw new RangeError(`s3-06 figureData: step ${selectedStep} is not the best greedy checkpoint; the "kept" label would be wrong`);
  const last = curve.at(-1);
  if (!(last.teacherForcedWrittenAcc > last.greedyWrittenAcc)) throw new RangeError('s3-06 figureData: teacher forced must be above greedy at the last checkpoint for the gap to be drawn');

  // the 3-epoch pilot is the first part of this run: its kept checkpoint must be a point of this curve, with the same value
  const eIndex = curve.findIndex((r) => r.step === earlier.selectedStep);
  if (eIndex < 0) throw new RangeError(`s3-06 figureData: the 3-epoch pick (step ${String(earlier.selectedStep)}) is not a checkpoint of the curve`);
  if (eIndex >= selIndex) throw new RangeError('s3-06 figureData: the 3-epoch pick must come before the kept checkpoint');
  const ePoint = Array.isArray(earlier.curve) ? earlier.curve.find((r) => r.step === earlier.selectedStep) : undefined;
  if (!ePoint || ePoint.greedyWrittenAcc !== curve[eIndex].greedyWrittenAcc) throw new RangeError('s3-06 figureData: the 3-epoch pilot and the 10-epoch curve disagree at the 3-epoch pick');
  if (!Number.isInteger(earlier.epochs) || earlier.epochs < 1) throw new RangeError(`s3-06 figureData: earlier.epochs must be a positive integer, got ${String(earlier.epochs)}`);

  const x = (r) => stepX(r.step, totalSteps);
  const greedy = curve.map((r) => Object.freeze([x(r), accY(r.greedyWrittenAcc)]));
  const teacher = curve.map((r) => Object.freeze([x(r), accY(r.teacherForcedWrittenAcc)]));
  const sel = curve[selIndex];
  const xTicks = [];
  for (let s = 0; s <= totalSteps; s += X_TICK_EVERY) xTicks.push(s);
  const bx = PLOT.x1 + BRACKET_DX;
  return Object.freeze({
    count: curve.length,
    totalSteps,
    greedy: Object.freeze(greedy),
    teacher: Object.freeze(teacher),
    xTicks: Object.freeze(xTicks),
    start: Object.freeze({ x: greedy[0][0], y: greedy[0][1], text: `${pct1(curve[0].greedyWrittenAcc)}, untrained` }),
    selected: Object.freeze({
      index: selIndex, step: sel.step, x: greedy[selIndex][0], y: greedy[selIndex][1], teacherY: teacher[selIndex][1],
      text: `${pct1(sel.greedyWrittenAcc)}, kept`, stepText: `step ${intText(sel.step)}`,
      teacherText: pct1(sel.teacherForcedWrittenAcc),
    }),
    earlier: Object.freeze({
      index: eIndex, step: earlier.selectedStep, x: greedy[eIndex][0], y: greedy[eIndex][1],
      text: `${pct1(curve[eIndex].greedyWrittenAcc)}, ${earlier.epochs}-epoch pick`, stepText: `step ${intText(earlier.selectedStep)}`,
    }),
    bracket: Object.freeze({ from: Object.freeze([bx, greedy.at(-1)[1]]), to: Object.freeze([bx, teacher.at(-1)[1]]) }),
    stepsNote: `${curve.length} checkpoints, ${intText(totalSteps)} steps`,
  });
}

// ---------- the two small diagrams (beats 01 and 02) ----------

/**
 * two strips per diagram: the bytes the model is given (top) and the next byte it predicts (bottom). the bytes are
 * made up for the picture (ctx.rng) and carry an "illustrative" tag. ERR_AT is the first wrong guess on the right.
 */
export const DIAGRAM = Object.freeze({
  cells: 8, cell: 0.7, gap: 0.14, seed: 306,
  leftX: -3.7, rightX: 4.9, givenY: 5.3, predY: 3.2, errAt: 2,
});
const INSTRUCTIONS = Object.freeze([60, 62, 123, 125, 45, 43, 46, 44, 91, 93]);

/** n made-up bytes that are neither zero nor an instruction, from the scene's seeded rng. */
export function diagramBytes(rng, n = DIAGRAM.cells) {
  if (typeof rng !== 'function') throw new TypeError('s3-06 diagramBytes: the seeded rng factory is required');
  if (!Number.isInteger(n) || n < 1 || n > 64) throw new RangeError(`s3-06 diagramBytes: n must be an integer 1 to 64, got ${String(n)}`);
  const r = rng(DIAGRAM.seed);
  const out = [];
  while (out.length < n) {
    const b = 1 + Math.floor(r() * 255);
    if (b <= 255 && !INSTRUCTIONS.includes(b)) out.push(b);
  }
  return out;
}

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-06 cues: t must be a finite number, got ${String(t)}`);
}

/** global fade: in over the first 0.5 s, out over the last 0.5 s. */
export function master(t) {
  needT(t);
  return seg(t, 0, FADE) * (1 - seg(t, DURATION - FADE, DURATION));
}

export const SWEEP = Object.freeze({
  left: Object.freeze({ t0: 2.0, every: 0.75 }),
  right: Object.freeze({ t0: 11.4, every: 0.9 }),
  rise: 0.4,
});
export const DIAGRAMS_OUT = Object.freeze([20.7, 21.4]);

/** when prediction k of a sweep starts to show. */
export function sweepStart(side, k) {
  const s = SWEEP[side];
  if (!s) throw new RangeError(`s3-06 sweepStart: side must be left or right, got ${String(side)}`);
  if (!Number.isInteger(k) || k < 0 || k > DIAGRAM.cells) throw new RangeError(`s3-06 sweepStart: k must be an integer 0..${DIAGRAM.cells}, got ${String(k)}`);
  return s.t0 + k * s.every;
}

/**
 * one diagram at t. given[i] and pred[i] are 0..1 levels per cell; wrong[i] says whether pred cell i (and the
 * given cell that feeds it back) is an error; arrow is the cell being predicted now (-1: none) and its alpha.
 * left: the given row is the true bytes, all present from the start; a cell brightens once it is used as
 * context. right: the given row is the model's own guesses, so cell i only appears after guess i is made, and
 * from ERR_AT on every guess is wrong.
 */
export function diagramState(t, side) {
  needT(t);
  const n = DIAGRAM.cells;
  const out = DIAGRAMS_OUT;
  const alphaIn = side === 'left' ? seg(t, 0.2, 0.8) : seg(t, 9.9, 10.7);
  const opacity = master(t) * alphaIn * (1 - seg(t, out[0], out[1]));
  const given = [];
  const pred = [];
  const wrong = [];
  let cur = -1;
  for (let i = 0; i < n; i += 1) {
    const a = sweepStart(side, i);
    pred.push(easeOut(seg(t, a, a + SWEEP.rise)));
    // cell i joins the context when prediction i + 1 starts (the last one when the sweep is over)
    const used = seg(t, sweepStart(side, i + 1), sweepStart(side, i + 1) + 0.3);
    given.push(side === 'left' ? 0.35 + 0.65 * used : used);
    wrong.push(side === 'right' && i >= DIAGRAM.errAt);
    if (t >= a) cur = i;
  }
  const end = sweepStart(side, n);
  const arrow = cur < 1 ? 0 : seg(t, sweepStart(side, cur), sweepStart(side, cur) + 0.2) * (1 - seg(t, end, end + 0.5));
  return { opacity, given, pred, wrong, cur, arrow: opacity * arrow };
}

/** every chart and label cue at t. all values 0..1. */
export function cueState(t) {
  needT(t);
  const m = master(t);
  const left = diagramState(t, 'left');
  const right = diagramState(t, 'right');
  const errT = sweepStart('right', DIAGRAM.errAt);
  const chart = m * seg(t, 21.3, 22.0);
  const teacherDim = 1 - 0.4 * seg(t, 39.7, 40.5);          // beat 05 is about the greedy series
  return {
    left: left.opacity,
    right: right.opacity,
    leftArrow: left.arrow,
    rightArrow: right.arrow,
    wrongNote: right.opacity * seg(t, errT + 0.3, errT + 0.8),
    restNote: right.opacity * seg(t, errT + 2.4, errT + 3.0),
    illustrative: Math.max(left.opacity, right.opacity),
    chart,
    greedyReveal: seg(t, 22.6, 26.0),
    start: chart * seg(t, 22.8, 23.3),
    selected: m * seg(t, 26.4, 27.0),
    greedyName: m * seg(t, 27.4, 28.0),
    teacher: m * seg(t, 31.2, 31.6) * teacherDim,
    teacherReveal: seg(t, 31.4, 34.6),
    teacherName: m * seg(t, 31.0, 31.4) * teacherDim,   // up before its dots: the series is never unlabelled
    teacherValue: m * seg(t, 34.8, 35.4) * teacherDim,
    bracket: seg(t, 35.4, 36.8),
    bracketAlpha: m * seg(t, 35.4, 35.6),
    bracketLabel: m * seg(t, 36.8, 37.4),
    earlier: m * seg(t, 40.6, 41.4),
  };
}
