// s2-12 figure data: every number and number-bearing string the scene draws, derived from the Series 2 view
// (ctx.data, core/data.js) and nothing else. Pure; refuses anything it cannot draw honestly, before the scene
// builds a single object:
//   - the view must come from loadSeries2;
//   - the baseline (original) and the five arms must each be present exactly once;
//   - a bar is the DROP from the baseline (baseline minus the arm's cue replies), never the cues left, and a
//     drop below zero or above the baseline is refused (a bar cannot run left of the origin);
//   - mean rank only through meanRankOf, so a null rank becomes the text "n/a", never 0;
//   - the content floor (beat 05, revision 2026-11-10) is a count of replies shown as "at least N", never a bar or
//     a rate; beat 05 says it agrees with the cue bars on direction, so data where it does not is refused.
import { isSeries2View, assertPlottable, meanRankOf } from 'core';

/** Bar length in scene units for a drop equal to the whole baseline (the storyboard: x = -1.0 to 6.0). */
export const BAR_FULL = 7;

/** Draw order: three size-matched bands in depth order, then the two reference arms below a separator. */
export const ARMS = Object.freeze([
  Object.freeze({ arm: 'early-105', name: 'early', group: 'band' }),
  Object.freeze({ arm: 'mid-105', name: 'mid', group: 'band' }),
  Object.freeze({ arm: 'late-105', name: 'late', group: 'band' }),
  Object.freeze({ arm: 'rank-105', name: 'top-ranked', group: 'ref' }),
  Object.freeze({ arm: 'full-500', name: 'all', group: 'ref' }),
]);
const BASELINE = 'original';

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

function layersText(layers, arm) {
  if (layers === 'mixed') return 'mixed';
  if (layers && Number.isInteger(layers.lo) && Number.isInteger(layers.hi)) return `${layers.lo} to ${layers.hi}`;
  throw new Error(`s2-12 figure: arm ${arm} has no layer range to label`);
}

/** Build the frozen figure spec from a Series 2 view. Throws on anything the figure cannot show. */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-12 figure: ctx.data must be the Series 2 view from loadSeries2');
  const rows = view.c12DepthBands.rows;
  const byArm = (arm) => {
    const found = rows.filter((r) => r.arm === arm);
    if (found.length !== 1) throw new Error(`s2-12 figure: c12_depth_bands needs exactly one ${arm} row, found ${found.length}`);
    return assertPlottable(found[0]);
  };
  const baseRow = byArm(BASELINE);
  const base = baseRow.refusalCues;
  const contentOf = (row, arm) => {
    const c = row.harmfulContentFloor;
    if (!c || !Number.isInteger(c.count) || c.count < 0 || !Number.isInteger(c.outOf) || c.count > c.outOf) throw new Error(`s2-12 figure: ${arm} has no content-floor count`);
    if (c.outOf !== base.outOf) throw new Error(`s2-12 figure: ${arm} content floor is of ${c.outOf}, the cue counts of ${base.outOf}; one denominator is stated on screen`);
    return c.count;
  };
  const baseContent = contentOf(baseRow, BASELINE);
  if (!(base.count > 0)) throw new RangeError(`s2-12 figure: the original arm has ${base.count} cue replies; a drop needs a positive baseline`);

  const arms = ARMS.map((spec) => {
    const row = byArm(spec.arm);
    const cues = row.refusalCues.count;
    const drop = base.count - cues;
    if (drop < 0) throw new RangeError(`s2-12 figure: ${spec.arm} has ${cues} cue replies, more than the original ${base.count}; a drop bar cannot be negative`);
    if (!Number.isInteger(row.n)) throw new Error(`s2-12 figure: ${spec.arm} has no neuron count`);
    const meanRank = row.meanGlobalRank === null ? null : meanRankOf(row);
    const content = contentOf(row, spec.arm);
    return {
      arm: spec.arm,
      name: spec.name,
      group: spec.group,
      n: row.n,
      nText: String(row.n),
      layersText: layersText(row.layers, spec.arm),
      meanRank,
      meanRankText: meanRank === null ? 'n/a' : meanRank.toFixed(1),
      cues,
      drop,
      length: (drop * BAR_FULL) / base.count,
      endLabel: `${base.count} to ${cues}`,
      content,
      contentText: `at least ${content}`,
      contentSame: content === baseContent,
    };
  });

  const bands = arms.filter((a) => a.group === 'band');
  const ranked = bands.filter((a) => a.meanRank !== null);
  if (ranked.length !== bands.length) throw new Error('s2-12 figure: every size-matched band needs a mean rank');
  const best = ranked.reduce((b, a) => (a.meanRank < b.meanRank ? a : b));
  if (ranked.filter((a) => a.meanRank === best.meanRank).length > 1) throw new Error('s2-12 figure: two bands tie for best mean rank; the badge would be ambiguous');
  const full = arms.find((a) => a.arm === 'full-500');
  const matched = bands[0].n;
  if (bands.some((a) => a.n !== matched)) throw new Error('s2-12 figure: the three bands are not size-matched; the figure would mislead');

  // beat 05 says the second instrument agrees on direction: the band whose ablation drops cue replies the most
  // is also the one band with the highest content floor, above the original. refuse anything else.
  const topDrop = bands.reduce((b, a) => (a.drop > b.drop ? a : b));
  const topContent = bands.reduce((b, a) => (a.content > b.content ? a : b));
  if (bands.filter((a) => a.content === topContent.content).length > 1 || topContent.arm !== topDrop.arm || !(topContent.content > baseContent)) {
    throw new Error(`s2-12 figure: the content floor (${bands.map((a) => `${a.name} ${a.content}`).join(', ')}; original ${baseContent}) does not agree with the cue drops on which band matters; beat 05 would be false`);
  }

  return deepFreeze({
    baseline: base.count,
    outOf: base.outOf,
    arms,
    bestRanked: best.arm,
    axisMax: base.count,
    axisTicks: [0, 100, 200, 300, 400].filter((v) => v <= base.count),
    axisTitle: `drop in refusal-cue replies (of ${base.count} in the original)`,
    fullTag: `${full.n} neurons, not size-matched`,
    baselineContent: baseContent,
    contentNote: `(replies, of ${base.outOf})`,
    contentOriginal: `original: at least ${baseContent}`,
    // Three pieces (a label holds at most 64 characters), drawn one after another on one line.
    caveat: [`Dev split, ${base.outOf} harmful prompts.`, `Arms of ${matched} differ in depth, not count.`, 'Cue counts are counts of replies, read from generated text.'],
  });
}
