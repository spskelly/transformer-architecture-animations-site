// s3-04-dataset cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// Kept apart from scene.js so the timing and the numbers can be unit tested in Node without a canvas.
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - every number shown on screen is built here from core/series3-data.js, never typed;
//   - layout data is frozen.
import { seg, easeOut, easeIO, lerp, clamp } from 'core';
import { SERIES3, pct1 } from 'core/series3-data.js';

const D = SERIES3.dataset;
const COPY = SERIES3.test.overall['copy-input'];

/** A count in full with thousands separators (series3-plan.md, Rounding). */
export function count(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s3-04 cues: count needs a non-negative integer, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A fraction that is a whole percent by definition (copy-input's two scores), as "0%" or "100%". */
function wholePct(fraction) {
  const p = fraction * 100;
  if (!Number.isInteger(p)) throw new RangeError(`s3-04 cues: ${String(fraction)} is not a whole percent`);
  return `${p}%`;
}

// ---------- the pair (beats 01, 03, 04) ----------

export const PAIR_BYTES = SERIES3.soup.pairBytes;
/** Share of output bytes that differ from the input, measured on the training side. */
export const WRITTEN_SHARE = 1 - D.unchangedRateTrain;
/** Written cells in the illustrative pair: the measured share of one pair, to the nearest cell. */
export const WRITTEN_CELLS = Math.round(PAIR_BYTES * WRITTEN_SHARE);

export const PAIR = Object.freeze({
  cell: 0.16, gap: 0.03,
  rowDy: 1.0,                              // input strip at +rowDy, output strip at -rowDy (pair-local)
  home: Object.freeze([0, 5.0, 0]),        // full size, centred
  mini: Object.freeze([-7.5, 4.4, 0]),     // beat 02: the front card of the stack
  miniScale: 0.4,
  dimOpacity: 0.3,                         // strip opacity once the unchanged cells have gone dim
  litScale: 1.5,                           // a written cell grows a little when it lights, so 16 of 128 read at this size
  seed: 304,
  run: 9,                                  // written cells in one stretch (a copy loop); the rest are scattered
});

/**
 * The illustrative pair: 128 input bytes, 128 output bytes, and the written positions (ascending).
 * Bytes are uniform random over 1 to 255 (as in a young soup); the output equals the input except at the written
 * positions, where the byte always differs. Deterministic for a given rng factory.
 */
export function makePair(rng) {
  if (typeof rng !== 'function') throw new TypeError('s3-04 cues: makePair needs the seeded rng factory');
  const r = rng(PAIR.seed);
  const byte = () => 1 + Math.min(254, Math.floor(r() * 255));   // no zero byte: an empty cell would read as a second seam
  const input = Array.from({ length: PAIR_BYTES }, byte);
  const half = PAIR_BYTES / 2;
  const start = half + Math.min(half - PAIR.run, Math.floor(r() * (half - PAIR.run)));
  const picked = new Set();
  for (let k = 0; k < Math.min(PAIR.run, WRITTEN_CELLS); k += 1) picked.add(start + k);
  let guard = 0;
  while (picked.size < WRITTEN_CELLS && guard < 10000) {
    picked.add(Math.min(PAIR_BYTES - 1, Math.floor(r() * PAIR_BYTES)));
    guard += 1;
  }
  for (let i = 0; picked.size < WRITTEN_CELLS; i += 1) picked.add(i);   // only if the rng never filled it
  const written = [...picked].sort((a, b) => a - b);
  const output = [...input];
  for (const i of written) output[i] = 1 + ((input[i] + Math.min(253, Math.floor(r() * 254))) % 255);
  return Object.freeze({ input: Object.freeze(input), output: Object.freeze(output), written: Object.freeze(written) });
}

// ---------- text, all from the data ----------

export const TEXT = Object.freeze({
  input: `input: the ${PAIR_BYTES} bytes before the run`,
  output: `output: the ${PAIR_BYTES} bytes after`,
  run: 'one run',
  tag: 'illustrative',
  pairs: `${count(D.pairs)} interactions`,
  soups: `from ${count(D.soups)} soups`,
  unchanged: `${pct1(D.unchangedRateTrain)} unchanged`,
  written: `${pct1(WRITTEN_SHARE)} written`,
  copyTitle: 'copy the input:',
  copyWritten: `${wholePct(COPY.writtenAcc)} of written bytes`,
  copyUnchanged: `${wholePct(COPY.unchangedAcc)} of unchanged bytes`,
  heldNote: 'changed rule',
});

/** Dataset groups in soup order, with the display names of series3-plan.md. "seeded" is muted and not explained here. */
export const STAGES = Object.freeze([
  Object.freeze({ key: 'random', label: 'random', muted: false }),
  Object.freeze({ key: 'no-takeover', label: 'no takeover', muted: false }),
  Object.freeze({ key: 'takeover', label: 'takeover', muted: false }),
  Object.freeze({ key: 'post-takeover', label: 'after takeover', muted: false }),
  Object.freeze({ key: 'carryover', label: 'seeded', muted: true }),
]);

export const STACK = Object.freeze({ cards: 12, step: 0.3, w: 25.4, h: 3.2 });   // pair-local units
export const LAYOUT = Object.freeze({
  labelH: 0.6, mediumH: 0.78, bigH: 1.0,
  inputLabelY: 6.85, outputLabelY: 3.15,
  countX: 0.2, countY: 5.7, soupsY: 4.5,
  chipY: 1.9, chipGap: 0.45, chipPad: 0.28,
  readoutY: 1.9, readout2Y: 0.8,
  copyTitleY: 2.3, copyY: 1.1, copyX: 5.6,
});

// ---------- the split bar (beat 05) ----------

const SPLIT_LEN = 22;                      // world units for all the pairs, the gap not included
const parts = [
  { key: 'train', label: 'train', tone: 'flow', opacity: 0.95, side: 'below' },
  { key: 'val', label: 'validation', tone: 'dim', opacity: 0.95, side: 'above' },
  { key: 'test', label: 'test', tone: 'dim', opacity: 0.5, side: 'below' },
  { key: 'heldout', label: 'held out', tone: 'attention', opacity: 0.95, side: 'below' },
];
let x = 0;
export const SPLIT = Object.freeze({
  y: 4.0, h: 1.0, gap: 1.4, length: SPLIT_LEN, x0: -(SPLIT_LEN + 1.4) / 2,
  perPair: SPLIT_LEN / D.pairs,
  titleY: 7.3,
  parts: Object.freeze(parts.map((p) => {
    const pairs = D[p.key].pairs;
    const len = pairs * (SPLIT_LEN / D.pairs);
    const part = Object.freeze({ ...p, pairs, soups: D[p.key].units, len, start: x, count: count(pairs), soupsText: `${count(D[p.key].units)} soups` });
    x += len;
    return part;
  })),
});
export const HELD = SPLIT.parts.length - 1;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-04 cues: t must be a finite number, got ${String(t)}`);
}
function needIndex(k, n, what) {
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new RangeError(`s3-04 cues: ${what} must be an integer 0 to ${n - 1}, got ${String(k)}`);
}

// ---------- time ----------

const OUT = [37.7, 38.7];                  // the pair leaves for the split bar
const TO_MINI = [9.3, 10.7];
const TO_HOME = [18.2, 19.3];
const B2_OUT = [18.2, 18.7];

/** The whole pair: in at the start, out before beat 05. */
export function pairFade(t) {
  needT(t);
  return easeOut(seg(t, 0.15, 0.75)) * (1 - seg(t, OUT[0], OUT[1]));
}

/** 0 at full size, 1 as the front card of the stack (beat 02). */
export function miniAmount(t) {
  needT(t);
  return easeIO(seg(t, TO_MINI[0], TO_MINI[1])) * (1 - easeIO(seg(t, TO_HOME[0], TO_HOME[1])));
}

/** Position and scale of the pair group. */
export function pairPose(t) {
  const u = miniAmount(t);
  return { x: lerp(PAIR.home[0], PAIR.mini[0], u), y: lerp(PAIR.home[1], PAIR.mini[1], u), scale: lerp(1, PAIR.miniScale, u) };
}

/** The output strip arrives after the arrow (beat 01). */
export function outputAppear(t) {
  needT(t);
  return easeOut(seg(t, 3.6, 4.6));
}

/** Arrow between the strips: drawn in beat 01, gone while the pair is small, back for beats 03 and 04. */
export function arrowDraw(t) {
  needT(t);
  return easeOut(seg(t, 2.4, 3.4));
}
function fullSizeOnly(t) {
  return (1 - seg(t, 9.1, 9.5)) + seg(t, 19.2, 19.9);
}
export function arrowAlpha(t) {
  needT(t);
  return seg(t, 2.4, 2.8) * fullSizeOnly(t) * pairFade(t);
}

/** Labels beside the full-size pair. which: 'input', 'tag', 'run', 'output'. */
export function pairLabelOpacity(t, which) {
  needT(t);
  const start = { input: 1.0, tag: 1.4, run: 3.0, output: 4.2 }[which];
  if (start === undefined) throw new RangeError(`s3-04 cues: unknown pair label "${String(which)}"`);
  return seg(t, start, start + 0.6) * fullSizeOnly(t) * pairFade(t);
}

/** Beat 02: card k of the stack (0 is the front card, around the pair itself). */
export function stackCard(t, k) {
  needT(t);
  needIndex(k, STACK.cards, 'card');
  const a = 10.3 + k * 0.14;
  return easeOut(seg(t, a, a + 0.5)) * (1 - seg(t, B2_OUT[0], B2_OUT[1]));
}
export function countOpacity(t) {
  needT(t);
  return seg(t, 10.9, 11.6) * (1 - seg(t, B2_OUT[0], B2_OUT[1]));
}
export function soupsOpacity(t) {
  needT(t);
  return seg(t, 11.7, 12.4) * (1 - seg(t, B2_OUT[0], B2_OUT[1]));
}
export function chipOpacity(t, k) {
  needT(t);
  needIndex(k, STAGES.length, 'chip');
  const a = 12.2 + k * 0.35;
  return seg(t, a, a + 0.6) * (1 - seg(t, B2_OUT[0], B2_OUT[1])) * (STAGES[k].muted ? 0.55 : 1);
}

/** Beat 03: 0 before the unchanged cells dim, 1 once they have. Stays through beat 04. */
export function dimAmount(t) {
  needT(t);
  return easeIO(seg(t, 20.0, 21.6));
}
/** Opacity of a strip's cells (the written positions are redrawn solid on top by the scene). */
export function stripOpacity(t) {
  return pairFade(t) * lerp(1, PAIR.dimOpacity, dimAmount(t));
}
/** The solid muted marks on the written positions, in both strips. */
export function keptOpacity(t) {
  return pairFade(t) * dimAmount(t);
}
export function unchangedReadout(t) {
  needT(t);
  return seg(t, 21.4, 22.2) * (1 - seg(t, 28.1, 28.5));
}
export function writtenReadout(t) {
  needT(t);
  return seg(t, 22.4, 23.1) * (1 - seg(t, 28.1, 28.5));
}

/** Beat 04: written cell n (in tape order) lights in the output strip. 0..1. */
export function writtenLight(t, n) {
  needT(t);
  needIndex(n, WRITTEN_CELLS, 'written cell');
  const a = 29.0 + n * 0.09;
  return easeOut(seg(t, a, a + 0.5));
}
export function litOpacity(t) {
  needT(t);
  return seg(t, 28.9, 29.1) * pairFade(t);
}
/** which: 'title', 'written', 'unchanged'. */
export function copyReadout(t, which) {
  needT(t);
  const start = { title: 30.4, written: 31.0, unchanged: 32.0 }[which];
  if (start === undefined) throw new RangeError(`s3-04 cues: unknown copy readout "${String(which)}"`);
  return seg(t, start, start + 0.7) * (1 - seg(t, OUT[0] - 0.2, OUT[0] + 0.3));
}

/** Beat 05: how far the bar has been drawn, in world units of bar length (0 to SPLIT.length). */
export function splitFront(t) {
  needT(t);
  return easeIO(seg(t, 37.9, 40.6)) * SPLIT.length;
}
/** Drawn length of part k now: always its share of the front, so the parts stay to scale while growing. */
export function partLength(t, k) {
  needIndex(k, SPLIT.parts.length, 'part');
  const p = SPLIT.parts[k];
  return clamp(splitFront(t) - p.start, 0, p.len);
}
/** The held-out part moves away from the rest once it is drawn: 0 touching, 1 a full gap apart. */
export function heldSlide(t) {
  needT(t);
  return easeIO(seg(t, 40.8, 41.6));
}
/** Left edge of part k now. */
export function partX(t, k) {
  needIndex(k, SPLIT.parts.length, 'part');
  return SPLIT.x0 + SPLIT.parts[k].start + (k === HELD ? SPLIT.gap * heldSlide(t) : 0);
}
export function partLabelOpacity(t, k) {
  needT(t);
  needIndex(k, SPLIT.parts.length, 'part');
  const a = [39.6, 40.3, 40.7, 41.6][k];
  return seg(t, a, a + 0.6);
}
export function splitTitleOpacity(t) {
  needT(t);
  return seg(t, 38.4, 39.1);
}
export function heldNoteOpacity(t) {
  needT(t);
  return seg(t, 41.9, 42.5);
}
