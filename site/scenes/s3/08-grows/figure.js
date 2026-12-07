// s3-08 figure data: every number and number-bearing string the scene draws, derived from the generated
// Series 3 module (core/series3-data.js) and nothing else. Pure. The source object is a parameter (default
// SERIES3) so a test can hand in changed numbers and see the figure follow them. It refuses, before the scene
// builds a single object, anything the figure could not show honestly:
//   - a missing group or milestone checkpoint, or one listed twice;
//   - an accuracy that is not a fraction in [0, 1], or a pair count that is not a positive integer;
//   - the 3-epoch and 10-epoch test rows disagreeing about how many pairs a group holds (they are one test set);
//   - a no-takeover validation curve that is not still rising over its last four checkpoints (the scene says so);
//   - a milestone list that does not rise in step number.
// Step-count bins are not drawn: the only bins on record are for the 3-epoch checkpoint (series 3 plan).
import { SERIES3, pct1 } from 'core/series3-data.js';

const WHO = 's3-08 figure';

/** Draw order and display names of the dataset groups (series3-plan.md, Display names). */
export const GROUPS = Object.freeze([
  Object.freeze({ key: 'random', name: 'random', replicator: false }),
  Object.freeze({ key: 'no-takeover', name: 'no takeover', replicator: false }),
  Object.freeze({ key: 'takeover', name: 'takeover', replicator: true }),
  Object.freeze({ key: 'post-takeover', name: 'after takeover', replicator: true }),
  Object.freeze({ key: 'carryover', name: 'seeded', replicator: true }),
]);

/** The validation checkpoints of the right panel, in training order: the 3-epoch pick, three between, the last. */
export const MILESTONES = Object.freeze([3750, 7500, 10000, 12500, 14280]);
/** The validation group the right panel follows, and how many last checkpoints must still be rising. */
export const FOLLOWED = 'no-takeover';
export const RISING_OVER = 4;

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** A count in full with thousands separators, for example 68628 -> "68,628". */
export function thousands(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${WHO}: a count must be a non-negative integer, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
}

function frac(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`${WHO}: ${name} must be a fraction in [0, 1], got ${String(v)}`);
  return v;
}
function count(v, name) {
  if (!Number.isInteger(v) || v <= 0) throw new RangeError(`${WHO}: ${name} must be a positive integer, got ${String(v)}`);
  return v;
}
function one(list, field, key, what) {
  const found = Array.isArray(list) ? list.filter((r) => r && r[field] === key) : [];
  if (found.length !== 1) throw new Error(`${WHO}: ${what} needs exactly one "${key}" row, found ${found.length}`);
  return found[0];
}
function cell(row, name, what) {
  const c = row[name];
  if (!c || typeof c !== 'object') throw new Error(`${WHO}: ${what} has no ${name} cell`);
  return c;
}

/** Build the frozen figure spec. Throws on anything the figure cannot show. */
export function figureData(series = SERIES3) {
  if (!series || typeof series !== 'object') throw new TypeError(`${WHO}: the Series 3 data object is required`);
  const { test, earlier, training } = series;
  if (!test || typeof test !== 'object' || !Array.isArray(test.groups) || !test.overall || !test.overall.model) throw new TypeError(`${WHO}: test.overall and test.groups are required`);
  if (!earlier || typeof earlier !== 'object' || !earlier.test || !Array.isArray(earlier.test.groups)) throw new TypeError(`${WHO}: earlier.test.groups (the 3-epoch pilot) is required`);
  if (!training || typeof training !== 'object' || !training.groupCurve || !Array.isArray(training.groupCurve[FOLLOWED])) throw new TypeError(`${WHO}: training.groupCurve.${FOLLOWED} is required`);
  const total = count(test.overall.model.pairs, 'test.overall pairs');
  const epochsNow = count(training.epochs, 'training.epochs');
  const epochsThen = count(earlier.epochs, 'earlier.epochs');
  if (epochsThen >= epochsNow) throw new RangeError(`${WHO}: the earlier run (${epochsThen} epochs) must be shorter than the later one (${epochsNow})`);
  const stepsPerEpoch = count(training.stepsPerEpoch, 'training.stepsPerEpoch');

  const groups = GROUPS.map((g) => {
    const row = one(test.groups, 'group', g.key, 'test.groups');
    const old = one(earlier.test.groups, 'group', g.key, 'earlier.test.groups');
    const model = cell(row, 'model', g.key);
    const early = cell(old, 'model', `earlier ${g.key}`);
    const nn = cell(row, 'nearest-neighbour', g.key);
    const acc = frac(model.writtenAcc, `${g.key} written-byte accuracy`);
    const earlyAcc = frac(early.writtenAcc, `${g.key} 3-epoch written-byte accuracy`);
    const pairs = count(model.pairs, `${g.key} pairs`);
    if (count(early.pairs, `${g.key} 3-epoch pairs`) !== pairs) throw new RangeError(`${WHO}: ${g.key} holds ${pairs} test pairs for the 10-epoch row and ${early.pairs} for the 3-epoch row`);
    return {
      key: g.key, name: g.name, replicator: g.replicator,
      acc, accText: pct1(acc), earlyAcc, earlyText: pct1(earlyAcc), pairs, pairsText: `${thousands(pairs)} pairs`,
      nn: frac(nn.writtenAcc, `${g.key} nearest-neighbour accuracy`),
    };
  });

  // right panel: the no-takeover validation curve at a few checkpoints
  const curve = training.groupCurve[FOLLOWED];
  for (let i = 0; i < curve.length; i += 1) {
    if (!curve[i] || !Number.isInteger(curve[i].step)) throw new TypeError(`${WHO}: groupCurve.${FOLLOWED}[${i}].step must be an integer`);
    frac(curve[i].greedyWrittenAcc, `groupCurve.${FOLLOWED}[${i}].greedyWrittenAcc`);
    if (i > 0 && curve[i].step <= curve[i - 1].step) throw new RangeError(`${WHO}: groupCurve.${FOLLOWED} steps must ascend`);
  }
  if (curve.length < RISING_OVER + 1) throw new RangeError(`${WHO}: groupCurve.${FOLLOWED} is too short to say it is still rising`);
  const tail = curve.slice(-RISING_OVER);
  for (let i = 1; i < tail.length; i += 1) {
    if (!(tail[i].greedyWrittenAcc > tail[i - 1].greedyWrittenAcc)) throw new RangeError(`${WHO}: ${FOLLOWED} is not rising over its last ${RISING_OVER} checkpoints (step ${tail[i].step}); the "still rising" note would be false`);
  }
  if (curve.at(-1).step !== MILESTONES.at(-1)) throw new RangeError(`${WHO}: the last milestone (${MILESTONES.at(-1)}) must be the last checkpoint (${curve.at(-1).step})`);
  const picked = training.selectedStep;
  const steps = MILESTONES.map((s) => {
    const p = one(curve, 'step', s, `groupCurve.${FOLLOWED}`);
    const acc = frac(p.greedyWrittenAcc, `${FOLLOWED} at step ${s}`);
    let note = `epoch ${(s / stepsPerEpoch).toFixed(1)}`;
    if (s === earlier.selectedStep) note = `${epochsThen}-epoch pick`;
    else if (s === curve.at(-1).step) note = 'last checkpoint';
    else if (s === picked) note = `${epochsNow}-epoch pick`;
    return { step: s, name: `step ${thousands(s)}`, note, acc, accText: pct1(acc) };
  });
  const rising = steps.every((s, i) => i === 0 || s.acc > steps[i - 1].acc);
  if (!rising) throw new RangeError(`${WHO}: the milestone accuracies do not rise, the panel would not say what the caption says`);

  return deepFreeze({
    total,
    epochsNow,
    epochsThen,
    groups,
    steps,
    lastStep: curve.at(-1).step,
    caveat: 'Test left, validation right. Pilot run, one seed. Greedy.',
    groupTitle: 'by kind of soup',
    groupLegend: `bright bar: ${epochsNow} epochs. muted bar: ${epochsThen} epochs.`,
    nnLegend: 'tick: nearest-neighbour baseline',
    stepTitle: `${FOLLOWED.replace('-', ' ')}, over training`,
    stepLegend: 'validation set, still rising at the end',
    axisTitle: 'written bytes right',
    note: 'still rising',
    card: ['grows with training', 'where it stops is open'],
  });
}
