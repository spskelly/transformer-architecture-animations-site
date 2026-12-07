// s3-08 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no randomness, no state between calls; t is checked at the top of every cue. Numbers from the
// data module never appear here (they come from figure.js); this file holds positions and times.
import { seg, easeOut } from 'core';

const freeze = (o) => Object.freeze(o);

export const ROWS = 5;

/** Positions in world units on chart frame F (camera [0, 3, 23]). Label heights tuned for 1280x720. */
export const LAYOUT = freeze({
  caveatX: -12,
  caveatY: 10.3,
  titleY: 8.25,
  legendY: 7.62,
  legend2Y: 7.18,               // the nearest-neighbour legend, one line under the bar legend
  rowY: freeze([6.5, 5.45, 4.4, 3.35, 2.3]),
  axisY: 1.6,
  barFull: 6.8,                 // the same length for 100% in both panels, so the panels share one scale
  axisMax: 100,
  axisTicks: freeze([0, 50, 100]),
  nameDY: 0.21,                 // a row's name sits above its row line, its pair count below
  countDY: -0.25,
  // each left row holds two bars: the 10-epoch bar (bright, on top) and the 3-epoch bar (muted, thinner, under it)
  left: freeze({ labelX: -12, barX: -8.6, barDY: 0.14, thickness: 0.3, earlyDY: -0.2, earlyThickness: 0.18, tickHalf: 0.45 }),
  right: freeze({ labelX: 1.0, barX: 3.9, barDY: 0.05, thickness: 0.36 }),
  valueGap: 0.14,
  card: freeze({ origin: freeze([5.5, 10.75]), width: 6.5 }),
  h: freeze({ caveat: 0.46, title: 0.54, legend: 0.44, name: 0.5, count: 0.44, value: 0.52, earlyValue: 0.44, tick: 0.42, note: 0.44, card: 0.46 }),
});

/** Draw-on times, real seconds (the storyboard's beats: 0.8, 7.8, 15.2, 22.2, 32.5). */
export const TIMES = freeze({
  fadeOut: freeze([43.5, 44]),
  header: freeze([0, 0.8]),
  leftRows: 0.5, leftRowStep: 0.45, leftRowDur: 0.9,
  leftAxis: freeze([1.2, 2.6]),
  replicatorBars: 8.2, shortBars: 15.8, barStep: 0.3, barDur: 1.6,
  nnTicks: freeze([10.3, 11.1]),
  rightHeader: freeze([22.4, 23.2]),
  rightRows: 22.6, rightRowStep: 0.15, rightRowDur: 0.6,
  rightBars: 23.4, rightBarStep: 0.15, rightBarDur: 1.4,
  note: freeze([25.6, 26.4]),
  card: freeze([33.2, 34.2]),
  valueDur: 0.5,
});

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-08 cues: t must be a finite number, got ${String(t)}`);
}
function needRow(k) {
  if (!Number.isInteger(k) || k < 0 || k >= ROWS) throw new TypeError(`s3-08 cues: row must be an integer 0..${ROWS - 1}, got ${String(k)}`);
}
function needFlag(b) {
  if (typeof b !== 'boolean') throw new TypeError(`s3-08 cues: the replicator flag must be a boolean, got ${String(b)}`);
}
const ramp = (t, [a, b]) => easeOut(seg(t, a, b));

/** Scene fade: in over 0 to 0.5 s, out over the last half second. */
export function fade(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, TIMES.fadeOut[0], TIMES.fadeOut[1]));
}

/** Caveat line and the left panel title: full by the first beat (0.8 s), so the first caption has its figure. */
export function headerAlpha(t) {
  needT(t);
  return ramp(t, TIMES.header);
}

/** Left panel row labels (name and pair count), top to bottom in beat 01. */
export function leftRowAlpha(t, k) {
  needT(t);
  needRow(k);
  const a = TIMES.leftRows + k * TIMES.leftRowStep;
  return easeOut(seg(t, a, a + TIMES.leftRowDur));
}

/** Left axis, beat 01. */
export function leftAxisAlpha(t) {
  needT(t);
  return ramp(t, TIMES.leftAxis);
}

/**
 * Growth window [start, stop] of the left bar in row k. Replicator rows grow in beat 02, the two others in
 * beat 03; `order` is the row's place among the rows of its own kind (0 first).
 */
export function leftBarWindow(replicator, order) {
  needFlag(replicator);
  needRow(order);
  const a = (replicator ? TIMES.replicatorBars : TIMES.shortBars) + order * TIMES.barStep;
  return [a, a + TIMES.barDur];
}
/** Linear 0..1 progress (createBar applies easeIO). */
export function leftBarProgress(t, replicator, order) {
  needT(t);
  const [a, b] = leftBarWindow(replicator, order);
  return seg(t, a, b);
}
/** The value label fades in once its bar has stopped. */
export function leftValueAlpha(t, replicator, order) {
  needT(t);
  const [, b] = leftBarWindow(replicator, order);
  return easeOut(seg(t, b - 0.3, b - 0.3 + TIMES.valueDur));
}

/** Nearest-neighbour ticks and their legend, late in beat 02. */
export function nnAlpha(t) {
  needT(t);
  return ramp(t, TIMES.nnTicks);
}

/** Right panel title and axis, start of beat 04. */
export function rightHeaderAlpha(t) {
  needT(t);
  return ramp(t, TIMES.rightHeader);
}
/** Right panel row labels, top to bottom. */
export function rightRowAlpha(t, k) {
  needT(t);
  needRow(k);
  const a = TIMES.rightRows + k * TIMES.rightRowStep;
  return easeOut(seg(t, a, a + TIMES.rightRowDur));
}
/** Growth window [start, stop] of the right bar in row k, top to bottom in beat 04. */
export function rightBarWindow(k) {
  needRow(k);
  const a = TIMES.rightBars + k * TIMES.rightBarStep;
  return [a, a + TIMES.rightBarDur];
}
export function rightBarProgress(t, k) {
  needT(t);
  const [a, b] = rightBarWindow(k);
  return seg(t, a, b);
}
export function rightValueAlpha(t, k) {
  needT(t);
  const [, b] = rightBarWindow(k);
  return easeOut(seg(t, b - 0.3, b - 0.3 + TIMES.valueDur));
}

/** The "still rising" note beside the last bar of the right panel. */
export function noteAlpha(t) {
  needT(t);
  return ramp(t, TIMES.note);
}

/** The reading card: beat 05 only, after every bar it rests on. */
export function cardAlpha(t) {
  needT(t);
  return ramp(t, TIMES.card);
}
