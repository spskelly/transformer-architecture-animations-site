// s3-07 figure data: every number and number-bearing string the scene draws, derived from the generated
// Series 3 module (core/series3-data.js) and nothing else. Pure. The source object is a parameter (default
// SERIES3) so a test can hand in changed numbers and see the figure follow them. It refuses, before the scene
// builds a single object, anything the figure could not show honestly:
//   - an accuracy that is not a fraction in [0, 1];
//   - a copy-input written-byte accuracy other than exactly 0, or a copy-input unchanged-byte accuracy other
//     than exactly 1 (the "by definition" tags would then be false);
//   - a test split whose pair counts disagree between the dataset table and the result table.
import { SERIES3, pct1 } from 'core/series3-data.js';

const WHO = 's3-07 figure';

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

/**
 * Percent text for a stored fraction: pct1 (one decimal), except that an exact 0 or an exact 1 prints with no
 * decimal, because those two are true by definition here and not rounded measurements.
 */
export function pctText(fraction) {
  const s = pct1(fraction);                // throws outside [0, 1]
  return fraction === 0 || fraction === 1 ? s.replace('.0%', '%') : s;
}

function frac(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`${WHO}: ${name} must be a fraction in [0, 1], got ${String(v)}`);
  return v;
}

/** Display names of the three predictors (series3-plan.md colour roles: accent for the model, muted baselines). */
const NAMES = Object.freeze({ copy: 'copy the input', nn: 'nearest training example', model: 'the model' });

/** Build the frozen figure spec. Throws on anything the figure cannot show. */
export function figureData(series = SERIES3) {
  if (!series || typeof series !== 'object') throw new TypeError(`${WHO}: the Series 3 data object is required`);
  const overall = series.test && series.test.overall;
  const split = series.dataset && series.dataset.test;
  if (!overall || !split || !series.soup) throw new TypeError(`${WHO}: test.overall, dataset.test and soup are required`);
  const model = overall.model;
  const copy = overall['copy-input'];
  const nn = overall['nearest-neighbour'];
  if (!model || !copy || !nn) throw new TypeError(`${WHO}: test.overall needs model, copy-input and nearest-neighbour`);
  if (split.pairs !== model.pairs || split.pairs !== series.test.pairs) {
    throw new Error(`${WHO}: the test split has ${String(split.pairs)} pairs but the result row has ${String(model.pairs)}`);
  }
  if (copy.writtenAcc !== 0) throw new RangeError(`${WHO}: copy-input written-byte accuracy must be exactly 0 (by definition), got ${String(copy.writtenAcc)}`);
  if (copy.unchangedAcc !== 1) throw new RangeError(`${WHO}: copy-input unchanged-byte accuracy must be exactly 1 (by definition), got ${String(copy.unchangedAcc)}`);
  if (!Number.isInteger(series.soup.pairBytes) || series.soup.pairBytes < 1) throw new RangeError(`${WHO}: soup.pairBytes must be a positive integer`);

  const row = (key, who, role, value, name) => ({ key, name: NAMES[who], role, value: frac(value, name), text: pctText(value) });
  return deepFreeze({
    title: 'written bytes right',
    caveat: ['test, second look; greedy decoding; default head positions', 'pilot run, one seed'],
    readout: [`${thousands(split.pairs)} interactions`, `${thousands(split.units)} soups`],
    // left panel: written-byte accuracy, three rows top to bottom
    written: [
      { ...row('copy', 'copy', 'baseline', copy.writtenAcc, 'copy-input writtenAcc'), tag: 'by definition' },
      row('nn', 'nn', 'baseline', nn.writtenAcc, 'nearest-neighbour writtenAcc'),
      row('model', 'model', 'model', model.writtenAcc, 'model writtenAcc'),
    ],
    writtenAxisTitle: 'percent of written bytes right',
    // right panel, first group: the whole 128-byte output right
    exactTitle: `all ${series.soup.pairBytes} bytes right`,
    exact: [
      row('exactModel', 'model', 'model', model.exact, 'model exact'),
      row('exactCopy', 'copy', 'baseline', copy.exact, 'copy-input exact'),
    ],
    // right panel, second group: unchanged bytes left alone
    keptTitle: 'unchanged bytes kept',
    kept: [row('keptModel', 'model', 'model', model.unchangedAcc, 'model unchangedAcc')],
    keptNote: `${NAMES.copy}: ${pctText(copy.unchangedAcc)} by definition`,
    rightAxisTitle: 'percent, one scale for both',
  });
}
