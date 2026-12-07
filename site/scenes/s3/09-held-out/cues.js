// s3-09 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no randomness, no state between calls; t is checked at the top of every cue. Numbers from the data
// module never appear here (they come from figure.js); this file holds positions, sizes and times.
import { seg, easeOut, easeIO } from 'core';
import meta from './meta.js';

const freeze = (o) => Object.freeze(o);

/**
 * Positions in world units for frame F (camera z 23). Measured on the 1280x720 frames: the player shows about
 * y -1.9 (top of the caption zone) to y 9.4 (top edge), 45.6 px per unit, so a 0.46 label is a 21 px line.
 */
export const LAYOUT = freeze({
  // top: the glued tape and its head markers
  tape: freeze({ y: 6.5, cell: 0.14, gap: 0.02 }),
  caret: freeze({ top: 0.16, height: 0.42, half: 0.2 }),   // below the tape: tip `top` under its centre line
  headLabelY: 5.5,
  head1LabelStartDX: 3.0,   // head 1's label starts beside head 0's, while both carets sit on the same byte
  startTextDX: 0.5,         // the "starts at byte ..." text begins this far right of the ghost caret
  card: freeze({ origin: freeze([-10.3, 9.1]), width: 6.1, labelHeight: 0.42 }),
  tapeTitle: freeze({ x: 10.3, y: 8.3 }),
  tapeTag: freeze({ x: 10.3, y: 7.72 }),
  // middle: the model's token row
  row: freeze({ y: 3.6, x: 0.6, cell: 0.11, gap: 0.018, boxH: 0.72, pad: 0.25, startW: 1.9, sepW: 1.4, ruleW: 1.6 }),
  bracketDY: 0.7,
  noteY: 2.85,
  dash: freeze({ on: 0.14, off: 0.1 }),
  // bottom left: the three bars
  bars: freeze({ x: -5.3, full: 6.2, rowY: freeze([2.0, 1.3, 0.6]), thickness: 0.42, nameX: -5.6, axisY: 0.05 }),
  // bottom right: the illustrative output strip
  strip: freeze({ x: 5.99, y: 1.3, cell: 0.115, gap: 0.02, titleY: 2.25, predictedY: 1.78, actualY: 0.78, padX: 0.01, padY: 0.13 }),
  h: freeze({ body: 0.5, small: 0.46, tag: 0.42, tick: 0.4, token: 0.46 }),
});

/** Text that carries no number from the data. Number-bearing strings come from figure.js. */
export const TEXT = freeze({
  head0: 'head 0',
  head1: 'head 1',
  tapeTitle: 'one interaction: two tapes, glued',
  illustrativeBytes: 'illustrative bytes',
  start: 'START',
  sep: 'SEP',
  bracket: 'the same tokens either way',
  rule: 'rule',
  notRun: 'not run',
  predicted: 'predicted edits (usual rule)',
  actual: 'edits that happened',
  illustrative: 'illustrative',
});
export const STATIC_TEXT = freeze(Object.values(TEXT));

/** Seed of the illustrative tape bytes (ctx.rng). */
export const TAPE_SEED = 309;
export const BAR_COUNT = 3;
const END = meta.duration;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-09 cues: t must be a finite number, got ${String(t)}`);
}
function needBar(k) {
  if (!Number.isInteger(k) || k < 0 || k >= BAR_COUNT) throw new TypeError(`s3-09 cues: bar must be an integer 0..${BAR_COUNT - 1}, got ${String(k)}`);
}

/** Scene fade: in over 0 to 0.5 s, out over the last 0.5 s. */
export function fade(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, END - 0.5, END));
}

/** The tape, its title and the readout card: full by the first beat start (0.8 s), so that frame is not blank. */
export function tapeAlpha(t) {
  needT(t);
  return easeOut(seg(t, 0, 0.8));
}

/** Head carets and their labels: 0.6 to 1.4 s. */
export function headAlpha(t) {
  needT(t);
  return easeOut(seg(t, 0.6, 1.4));
}

/** Head 1's travel from the usual start (0) to the first held-out start (1): 2.6 to 4.6 s. */
export function headMove(t) {
  needT(t);
  return easeIO(seg(t, 2.6, 4.6));
}

/** The ghost caret at the second held-out start: 4.8 to 5.4 s. */
export function ghostAlpha(t) {
  needT(t);
  return easeOut(seg(t, 4.8, 5.4));
}

/** The "starts at byte ..." text: 5.0 to 5.6 s. */
export function startTextAlpha(t) {
  needT(t);
  return easeOut(seg(t, 5.0, 5.6));
}

/** Beat 02: the token row (START, input bytes, SEP), 10.9 to 12.1 s. */
export function rowAlpha(t) {
  needT(t);
  return easeOut(seg(t, 10.9, 12.1));
}

/** The bracket over the token row draws on over 12.6 to 13.8 s (linear; createBracket eases it). */
export function bracketProgress(t) {
  needT(t);
  return seg(t, 12.6, 13.8);
}

/** The muted "no token for the rule" note: 14.6 to 15.4 s. It stays up through the bars, on purpose. */
export function noteAlpha(t) {
  needT(t);
  return easeOut(seg(t, 14.6, 15.4));
}

/** Beat 03: axis, ticks, title (with the printed range) and the bar names, 19.9 to 20.8 s, before any bar grows. */
export function axisAlpha(t) {
  needT(t);
  return easeOut(seg(t, 19.9, 20.8));
}

/** Bar growth window [start, stop] for bar k, top to bottom, 0.4 s apart. */
export function barWindow(k) {
  needBar(k);
  const a = 20.9 + k * 0.4;
  return [a, a + 1.2];
}

/** Linear 0..1 growth of bar k (the bar eases it). */
export function barProgress(t, k) {
  needT(t);
  const [a, b] = barWindow(k);
  return seg(t, a, b);
}

/** The value at the end of bar k fades in over 0.5 s once the bar stops. */
export function valueAlpha(t, k) {
  needT(t);
  const [, b] = barWindow(k);
  return easeOut(seg(t, b, b + 0.5));
}

/** Beat 04: the output strip, its title and its "illustrative" tag, 28.0 to 29.0 s. */
export function stripAlpha(t) {
  needT(t);
  return easeOut(seg(t, 28.0, 29.0));
}

/** The predicted edits (accent outline and label): 29.4 to 30.2 s. */
export function predictedAlpha(t) {
  needT(t);
  return easeOut(seg(t, 29.4, 30.2));
}

/** The edits that happened (ink cells and label): 31.4 to 32.2 s. */
export function actualAlpha(t) {
  needT(t);
  return easeOut(seg(t, 31.4, 32.2));
}

/** Beat 05: the dashed pending "rule" token, 38.4 to 39.4 s. */
export function pendingAlpha(t) {
  needT(t);
  return easeOut(seg(t, 38.4, 39.4));
}

/** Its "not run" tag: with the token, and full before it, so the token is never up without its tag. */
export function notRunAlpha(t) {
  needT(t);
  return easeOut(seg(t, 38.4, 39.0));
}
