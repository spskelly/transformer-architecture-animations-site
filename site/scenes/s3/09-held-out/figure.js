// s3-09 figure data: every number and number-bearing string the scene draws, derived from the generated
// Series 3 module (core/series3-data.js) and nothing else. Pure. The source object is a parameter (default
// SERIES3) so a test can hand in changed numbers and see the figure follow them. It refuses, before the scene
// builds a single object, anything the figure could not show honestly:
//   - an accuracy that is not a fraction in [0, 1], or one above the top of the 0 to 10% axis (a bar may not
//     run off its axis, and the axis range is printed on screen);
//   - head starts that are not two distinct bytes inside the first tape, or that include the usual start;
//   - a pair count that disagrees between the held-out header and its result rows.
import { SERIES3, pct1 } from 'core/series3-data.js';

const WHO = 's3-09 figure';

/** Top of the bar axis, in percent. The storyboard fixes it at 10 (not 100) and the axis says so. */
export const AXIS_MAX_PERCENT = 10;
/** Axis ticks, in percent. */
export const AXIS_TICKS = Object.freeze([0, 5, 10]);
/** The usual rule (training, validation and test): both heads start at byte 0. Not a result. */
export const USUAL_START = 0;
/** Bytes in the run of edits drawn on the illustrative output strip (beat 04). A drawing choice, not data. */
export const EDIT_RUN = 6;

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** A count in full with thousands separators, for example 150000 -> "150,000". */
export function thousands(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${WHO}: a count must be a non-negative integer, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
}

function frac(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`${WHO}: ${name} must be a fraction in [0, 1], got ${String(v)}`);
  return v;
}

/** Bars top to bottom: the model (warn), then the two simple baselines (muted), in the caption's order. */
const BARS = Object.freeze([
  Object.freeze({ key: 'model', name: 'the model', role: 'model' }),
  Object.freeze({ key: 'majority', name: 'majority', role: 'baseline' }),
  Object.freeze({ key: 'nearest-neighbour', name: 'nearest neighbour', role: 'baseline' }),
]);

/** Build the frozen figure spec. Throws on anything the figure cannot show. */
export function figureData(source = SERIES3) {
  if (!source || typeof source !== 'object') throw new TypeError(`${WHO}: the Series 3 data object is required`);
  const { heldout, soup, model } = source;
  if (!heldout || typeof heldout !== 'object') throw new TypeError(`${WHO}: heldout is missing`);
  if (!soup || !Number.isInteger(soup.tapeBytes) || !Number.isInteger(soup.pairBytes) || soup.pairBytes !== 2 * soup.tapeBytes) {
    throw new TypeError(`${WHO}: soup.tapeBytes and soup.pairBytes (two tapes) are required`);
  }
  if (!Array.isArray(soup.ops) || soup.ops.length === 0 || soup.ops.some((o) => !o || !Number.isInteger(o.byte))) throw new TypeError(`${WHO}: soup.ops must list the instruction bytes`);
  if (!model || model.inputTokens !== soup.pairBytes + 2) throw new TypeError(`${WHO}: the model input must be START, the pair bytes and SEP`);
  if (!Number.isInteger(heldout.pairs) || heldout.pairs <= 0) throw new RangeError(`${WHO}: heldout.pairs must be a positive integer, got ${String(heldout.pairs)}`);

  const starts = heldout.head1Starts;
  if (!Array.isArray(starts) || starts.length !== 2) throw new TypeError(`${WHO}: heldout.head1Starts must hold two bytes`);
  for (const s of starts) {
    if (!Number.isInteger(s) || s <= USUAL_START || s + EDIT_RUN > soup.tapeBytes) throw new RangeError(`${WHO}: a held-out head start must be a byte after ${USUAL_START} with room for the edit run inside the first tape, got ${String(s)}`);
  }
  if (!(starts[0] < starts[1])) throw new RangeError(`${WHO}: the two head starts must be distinct and ascending`);
  if (starts[0] < USUAL_START + EDIT_RUN) throw new RangeError(`${WHO}: the changed start is too close to the usual one for the two edit runs to be told apart`);

  const bars = BARS.map((spec) => {
    const row = heldout[spec.key];
    if (!row || typeof row !== 'object') throw new TypeError(`${WHO}: heldout has no ${spec.key} row`);
    if (row.pairs !== heldout.pairs) throw new RangeError(`${WHO}: ${spec.key} was scored on ${String(row.pairs)} pairs, the held-out set has ${heldout.pairs}`);
    const value = frac(row.writtenAcc, `${spec.key} writtenAcc`);
    const percent = value * 100;
    if (percent > AXIS_MAX_PERCENT) throw new RangeError(`${WHO}: ${spec.key} written-byte accuracy ${pct1(value)} is above the ${AXIS_MAX_PERCENT}% axis`);
    return { ...spec, value, percent, text: pct1(value), share: percent / AXIS_MAX_PERCENT };
  });

  return deepFreeze({
    pairs: heldout.pairs,
    starts: [...starts],
    usualStart: USUAL_START,
    pairBytes: soup.pairBytes,
    tapeBytes: soup.tapeBytes,
    instructionBytes: soup.ops.map((o) => o.byte),
    bars,
    axisMax: AXIS_MAX_PERCENT,
    axisTicks: [...AXIS_TICKS],
    axisTitle: `written bytes correct (axis: 0 to ${AXIS_MAX_PERCENT}%, not 100%)`,
    card: [`${thousands(heldout.pairs)} interactions, held out`, 'pilot run, one seed, greedy score'],
    startText: `starts at byte ${starts[0]} or ${starts[1]}`,
    rowNote: `START, ${soup.pairBytes} input bytes, SEP: no token for the rule`,
    stripTitle: `one output, first ${soup.tapeBytes} bytes`,
    // illustrative edit runs on the output strip: where the usual rule would write, and where the changed rule did
    predicted: { from: USUAL_START, count: EDIT_RUN },
    actual: { from: starts[0], count: EDIT_RUN },
  });
}
