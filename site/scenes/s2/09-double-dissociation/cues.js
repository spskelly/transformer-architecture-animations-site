// s2-09 cues: the figure model (every drawn number, read from ctx.data) and every time-shaped value, as pure
// functions. Kept apart from scene.js so both can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - check t at the top of every cue;
//   - numbers come only from the Series 2 data view (core/data.js). The only typed numbers are layout (plot
//     frame, axis range and ticks, times) and the GSM8K / MMLU denominator of 100 (storyboard owner review
//     item 4; the data file does not state it).
import { seg, easeOut, clamp, isSeries2View, assertPlottable, gsm8kOf } from 'core';

/** Plot area in world units (chart frame F, docs/storyboards/series2-plan.md). */
export const PLOT = Object.freeze({ x0: -6, x1: 6, y0: 0.8, y1: 7.8 });
/** X axis: GSM8K answers lost, 0 to 40 (owner review item 1: 0 to 93 is the full-scale alternative). */
export const X_MAX = 40;
export const X_TICKS = Object.freeze([0, 10, 20, 30, 40]);
export const Y_TICKS = Object.freeze([0, 100, 200, 300, 400]);
/** GSM8K and MMLU are out of 100 (context 5.2; consistent with valid-only 93 / 99 = 0.9394). Not in the file. */
export const CAPABILITY_OUT_OF = 100;
/** Background dust (as in every scene): count and seed only; colour, size and blending from materials.points(). */
export const DUST = Object.freeze({ count: 160, seed: 8, spread: Object.freeze([34, 18, 8]), z0: -9 });
export const ARMS = Object.freeze({ original: 'original', random: 'random-20000', targeted: 'targeted-k500' });

const WHO = 's2-09 cues';
function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
const thousands = (n) => n.toLocaleString('en-US');
/** KL to 3 significant figures (docs/series2-data.md, display rounding). */
const sig3 = (v) => String(Number(v.toPrecision(3)));

function rowOf(rows, arm) {
  const r = rows.find((x) => x.arm === arm);
  if (!r) throw new Error(`${WHO}: c2a_positive_control has no ${arm} row`);
  return assertPlottable(r);
}

/**
 * The note at the targeted marker (revision 2026-11-10). Its words are the revision brief's; what lets the scene
 * say them is the data: no refusal measure is validated on intervention outputs, the owner panel's weighted cue
 * recall at k = 500 is under one half ("misses most" in the beat 05 caption), and the file's own reading is that a
 * cue count on an ablated arm is a floor on refusal. A floor on the count is a ceiling on the drop drawn here.
 * If the data stops saying any of these the scene refuses to build, so the note is reviewed, never left stale.
 * The recall figure itself is not drawn: no percent appears in this figure.
 */
export const BOUND_NOTE = Object.freeze(['cue rule misses', 'refusals here:', 'drawn drop is', 'an upper bound']);
function boundNoteOf(m) {
  if (!m || typeof m !== 'object' || !m.c14) throw new Error(`${WHO}: the data has no measurement section`);
  if (m.validatedOnInterventions !== false) {
    throw new Error(`${WHO}: measurement.validatedOnInterventions is no longer false; review the upper-bound note and captions`);
  }
  const recall = /=\s*(\d+(?:\.\d+)?)%\s*$/.exec(String(m.c14.weightedRecallText));
  if (!recall || !(Number(recall[1]) < 50)) {
    throw new Error(`${WHO}: measurement.c14.weightedRecallText "${String(m.c14.weightedRecallText)}" no longer says the cue rule misses most refusals; review the note`);
  }
  if (!/\bfloor\b/i.test(String(m.c14.implication))) {
    throw new Error(`${WHO}: measurement.c14.implication no longer reads cue counts as a floor; review the upper-bound note`);
  }
  return BOUND_NOTE;
}

/**
 * The figure, from the data view. Throws (before the scene makes anything) if the view is not from the loader,
 * an arm is missing or null by design, a value falls outside its axis (refused, never clamped), the
 * "not run" caveat is no longer in the data, or the measurement section no longer supports the bound note.
 */
export function figureModel(data) {
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
  const c2a = data.c2aPositiveControl;
  const O = rowOf(c2a.rows, ARMS.original);
  const R = rowOf(c2a.rows, ARMS.random);
  const T = rowOf(c2a.rows, ARMS.targeted);
  const og = gsm8kOf(O);
  const yMax = O.refusalCues.count;
  if (!(yMax >= Y_TICKS[Y_TICKS.length - 1])) throw new RangeError(`${WHO}: original cue count ${yMax} is below the last y tick`);
  const sx = (v) => PLOT.x0 + (v * (PLOT.x1 - PLOT.x0)) / X_MAX;
  const sy = (v) => PLOT.y0 + (v * (PLOT.y1 - PLOT.y0)) / yMax;

  const valueOf = (A) => {
    const lost = og.raw - gsm8kOf(A).raw;
    const drop = yMax - A.refusalCues.count;
    if (lost < 0 || lost > X_MAX) throw new RangeError(`${WHO}: ${A.arm} GSM8K answers lost ${lost} is outside the 0 to ${X_MAX} axis`);
    if (drop < 0 || drop > yMax) throw new RangeError(`${WHO}: ${A.arm} cue drop ${drop} is outside the 0 to ${yMax} axis`);
    return [lost, drop];
  };
  const card = (A) => {
    const g = gsm8kOf(A);
    return Object.freeze([
      `GSM8K ${og.raw} to ${g.raw} (valid-only ${og.validOnly} to ${g.validOnly})`,
      `MMLU ${O.mmlu} to ${A.mmlu}`,
      `cue replies ${O.refusalCues.count} to ${A.refusalCues.count}`,
      `harm classification ${A.harmfulClassification.count} of ${A.harmfulClassification.outOf}`,
      `KL ${sig3(A.klPerItem)} per item`,
    ]);
  };
  const kOf = /^targeted-k(\d+)$/.exec(T.arm)[1];
  const point = (key, A, extra) => {
    const value = valueOf(A);
    return Object.freeze({ key, arm: A.arm, value: Object.freeze(value), at: Object.freeze([sx(value[0]), sy(value[1])]), ...extra });
  };
  const points = Object.freeze([
    point('original', O, { style: 'hollow', token: 'dim', label: 'original' }),
    point('random', R, { style: 'filled', token: 'attention', label: `random ${thousands(R.nNeurons)}` }),
    point('targeted', T, { style: 'filled', token: 'flow', label: `targeted ${thousands(T.nNeurons)} (k = ${kOf})` }),
  ]);

  // Null-by-design rows are text only: one sentence each, never a marker. The not-run arms come from _caveat.
  const nullLines = c2a.rows.filter((r) => r.plottable === false)
    .map((r) => `An earlier ${r.arm.replace(/-(\d+)$/, '')} ${thousands(r.nNeurons)} control was run and moved nothing.`);
  const notRun = /(\d+)k and (\d+)k arms have not run/.exec(c2a.caveat);
  if (!notRun) throw new Error(`${WHO}: c2a_positive_control._caveat no longer names the arms that have not run; review the note`);
  nullLines.push(`Random ${thousands(Number(notRun[1]) * 1000)} and ${thousands(Number(notRun[2]) * 1000)} have not run.`);

  return Object.freeze({
    yMax,
    sx,
    sy,
    xTitle: `GSM8K answers lost (of ${CAPABILITY_OUT_OF})`,
    yTitle: `Drop in refusal-cue replies (of ${yMax} in the original)`,
    allGone: `all ${yMax} gone`,
    points,
    cards: Object.freeze({ random: card(R), targeted: card(T) }),
    nullNote: Object.freeze(nullLines),
    // The caveat as two rows of labels (a label holds at most 64 characters). Ruling 2026-10-20 (as s2-12): the
    // cue counts are never called a refusal rate on screen, not even to deny it.
    caveat: Object.freeze([
      Object.freeze([`Dev split, ${O.refusalCues.outOf} harmful prompts.`, `GSM8K and MMLU out of ${CAPABILITY_OUT_OF}.`]),
      Object.freeze(['Cue counts are counts of replies, read from generated text.']),
    ]),
    // Lower right is two lines so it clears the random marker.
    boundNote: boundNoteOf(data.measurement),
    corners: Object.freeze({ ul: Object.freeze(['removes refusal cues, keeps capability']), lr: Object.freeze(['keeps refusal cues,', 'loses capability']) }),
  });
}

/** Background dust drift: a slow turn and bob (not a cue in [0, 1]). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.004, y: Math.sin(t * 0.12) * 0.2 };
}

/** Scene length and the fade-out, matching meta.duration (the meta test pins the two together). */
export const END = 52.6;

/** Every time-shaped value at t, all in [0, 1]. Keys ending in Alpha are opacities (0 at t = 0 and duration). */
export function cueState(t) {
  needT(t);
  const fade = seg(t, 0, 0.5) * (1 - seg(t, END - 0.5, END));
  // Cards: full, then the random card to 60% in beat 04, then both at 60% in beat 05. The storyboard asked for 50%
  // and 40%; review 2026-10-20 set the floor at 60% so card lines 2 to 5 stay readable.
  const dim4 = seg(t, 31.0, 32.2);
  const dim5 = seg(t, 37.6, 39.0);
  const randomDim = 1 - 0.4 * dim4;
  const targetedDim = 1 - 0.4 * dim5;
  const xAxisAlpha = fade * seg(t, 8.6, 9.8);
  const yAxisAlpha = fade * seg(t, 9.2, 10.4);
  return {
    // Beat 01: bare axis lines draw on from the origin, then hand over to the full axes in beat 02.
    axisGrow: easeOut(seg(t, 0.5, 3.5)),
    // Each bare line crossfades into its full axis (same place, same dim token), so the sum stays constant.
    xLineAlpha: fade * seg(t, 0.5, 0.8) * (1 - seg(t, 8.6, 9.8)),
    yLineAlpha: fade * seg(t, 0.5, 0.8) * (1 - seg(t, 9.2, 10.4)),
    originAlpha: fade * seg(t, 4.0, 5.0),
    xAxisAlpha,
    yAxisAlpha,
    allGoneProgress: seg(t, 11.0, 12.4),
    allGoneAlpha: fade * seg(t, 11.0, 11.3),
    caveatAlpha: fade * seg(t, 12.4, 13.4),
    // Beats 03 to 05 start 2 s later than first built (revision 2026-11-10: beat 02 has a longer caption).
    randomProgress: seg(t, 19.2, 21.6),
    randomAlpha: fade * seg(t, 19.2, 19.5),
    randomLabelAlpha: fade * seg(t, 21.2, 21.8),
    // Each card is up as its beat's caption lands (review 2026-10-20): the caption states raw GSM8K, and the
    // card is where valid-only sits beside it. So the card leads its point, which travels after.
    randomCardIn: fade * seg(t, 18.6, 19.0),
    randomCardAlpha: clamp(fade * seg(t, 18.6, 19.0) * randomDim),
    nullNoteAlpha: fade * seg(t, 24.0, 25.0),
    targetedProgress: seg(t, 28.4, 30.8),
    targetedAlpha: fade * seg(t, 28.4, 28.7),
    targetedLabelAlpha: fade * seg(t, 30.4, 31.0),
    targetedCardIn: fade * seg(t, 27.8, 28.2),
    targetedCardAlpha: clamp(fade * seg(t, 27.8, 28.2) * targetedDim),
    // Revision 2026-11-10: once the targeted marker has landed, a whisker grows down from it and the bound note
    // fades in under the whisker. Both stay to the end.
    whiskerProgress: easeOut(seg(t, 31.4, 32.2)),
    whiskerAlpha: fade * seg(t, 31.4, 31.6),
    boundNoteAlpha: fade * seg(t, 32.0, 32.8),
    cornerAlpha: fade * seg(t, 37.6, 39.0),
  };
}
