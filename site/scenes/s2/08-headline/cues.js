// s2-08 cues: the figure model (every drawn number, read from ctx.data) and every time-shaped value, as pure
// functions. Kept apart from scene.js so both can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - check t at the top of every cue;
//   - numbers come only from the Series 2 data view (core/data.js): the eight arms from scopeArms, the xstest
//     inset from sourceConfound, the judge and cue counts from measurement.shared100. The only typed numbers are
//     layout (rows, panels, axis ranges and ticks, times).
import { seg, clamp, isSeries2View, assertPlottable, q2Of, logScale, linearScale, wilson, formatSci } from 'core';

const WHO = 's2-08 cues';

/**
 * Arm rows, top to bottom (revision brief 2026-11-10). Each slot names the operator and scope its scopeArms row
 * must carry; the four all-position direction rows are taken in the data's own order. Groups pick the colour:
 * original dim (muted ink), direction arms attention, neuron arms flow.
 */
export const ROWS = Object.freeze([
  Object.freeze({ key: 'original', y: 7.0, group: 'original', operator: null, scope: null }),
  Object.freeze({ key: 'dirAll0', y: 6.35, group: 'direction', operator: 'direction', scope: 'all' }),
  Object.freeze({ key: 'dirAll1', y: 5.8, group: 'direction', operator: 'direction', scope: 'all' }),
  Object.freeze({ key: 'dirAll2', y: 5.25, group: 'direction', operator: 'direction', scope: 'all' }),
  Object.freeze({ key: 'dirAll3', y: 4.7, group: 'direction', operator: 'direction', scope: 'all' }),
  Object.freeze({ key: 'c5a', y: 4.05, group: 'direction', operator: 'direction', scope: 'post' }),
  Object.freeze({ key: 'k500', y: 3.35, group: 'neuron', operator: 'neuron pin', scope: 'all' }),
  Object.freeze({ key: 'c5b', y: 2.65, group: 'neuron', operator: 'neuron pin', scope: 'post' }),
]);
export const TOKEN = Object.freeze({ original: 'dim', direction: 'attention', neuron: 'flow' });
/** Row indices by role. */
export const DIR_ALL = Object.freeze([1, 2, 3, 4]);
export const I_ORIGINAL = 0;
export const I_C5A = 5;
export const I_K500 = 6;
export const I_C5B = 7;
/** The pos-7 arm: the all-position direction arm with the lowest KL (data order puts it third, row 2). */
export const I_POS7 = 2;
/** The two arms beat 07 (Q2 and the judge) compares; the other rows dim while it does. */
export const PAIR06 = Object.freeze([I_C5A, I_K500]);
/** The two arms beat 06 (per-token KL) compares; the other rows dim while it does. */
export const PAIR_KL = Object.freeze([I_POS7, I_K500]);
/** Arm labels are right aligned here. */
export const LABEL_RIGHT = -4.6;
/** The k = 500 row carries two lines (name, then its tag), this far above and below the row. */
export const TWO_LINE_DY = 0.19;
/**
 * Panels in world x, left to right in the order the beats use them: A harm classification, C content floor
 * (beat 05), B Q2 (beat 06, with the judge and cue readout to its right).
 */
export const PANELS = Object.freeze({
  A: Object.freeze({ x0: -4.2, x1: -0.8 }),
  C: Object.freeze({ x0: 0.9, x1: 3.9 }),
  B: Object.freeze({ x0: 5.2, x1: 8.2 }),
});
export const AXIS_Y = 2.15;
export const Q2_RANGE = Object.freeze({ min: 1e-5, max: 1 });
export const Q2_TICKS = Object.freeze([1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1]);
/** Labelled decades: every other one (1e-4, 1e-2, 1); six labels at 0.6 units nearly touched. The rest are minor ticks. */
export const Q2_LABELLED = Object.freeze([1e-4, 1e-2, 1]);
export const Q2_MINOR = Object.freeze(Q2_TICKS.filter((v) => !Q2_LABELLED.includes(v)));
/** Decade tick labels, short: 1e-4, 1e-2, then 1. */
export const formatDecade = (v) => (v === 1 ? '1' : `1e${Math.round(Math.log10(v))}`);
export const CAVEAT_ROWS_Y = Object.freeze([9.05, 8.6]);
export const TITLE_ROWS_Y = Object.freeze([8.02, 7.6]);
export const CAVEAT_CENTER_X = 1.0;
/**
 * Beat 04 inset: xstest harm classification, four bars of 150, over the space the content and Q2 panels take
 * later (it fades out before they appear). Its own labels, axis and frame.
 */
export const INSET = Object.freeze({
  frame: Object.freeze({ x0: 1.5, x1: 11.1, y0: 2.45, y1: 7.8 }),
  labelRight: 6.6,
  bar: Object.freeze({ x0: 6.9, x1: 9.9 }),
  rowsY: Object.freeze([6.2, 5.6, 5.0, 4.4]),
  titleY: Object.freeze([7.3, 6.86]),
  titleX: 6.3,
  axisY: 3.95,
  arms: Object.freeze(['original', 'k500', 'direction-all', 'C5a']),
});
/**
 * Beat 06 KL readout: one column over the left of the Q2 panel's space (empty until beat 07), on the rows of
 * pos-7 and k = 500, header on the first direction row's line. The Q2 panel starts at 5.2; panel C's count labels end before 4.6.
 */
export const KL_READOUT = Object.freeze({ x: 5.6, headerY: ROWS[1].y });
/** Beat 07 readout: two columns right of the Q2 panel, on the rows of the two arms it compares. */
export const READOUT = Object.freeze({
  colX: Object.freeze([8.9, 10.7]),
  titleY: ROWS[3].y,
  headerY: ROWS[4].y,
  tagY: Object.freeze([ROWS[7].y + 0.13, ROWS[7].y - 0.3]),
});
/** Background dust (as in every scene): count and seed only; colour, size and blending from materials.points(). */
export const DUST = Object.freeze({ count: 160, seed: 7, spread: Object.freeze([36, 18, 8]), z0: -9 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
const thousands = (n) => n.toLocaleString('en-US');
/** Q2 display: 3 significant figures from 0.01 up ("0.862", "0.0800"), formatSci below ("1.78e-4"). */
export const formatQ2 = (v) => (v >= 0.01 ? v.toPrecision(3) : formatSci(v));

function countIn(c, outOf, what) {
  if (!c || !Number.isInteger(c.count) || c.outOf !== outOf || c.count < 0 || c.count > outOf) {
    throw new RangeError(`${WHO}: ${what} must be a count of ${outOf}, got ${JSON.stringify(c)}`);
  }
  return c.count;
}
const ofText = (count, outOf) => `${count} of ${outOf}`;
/** Per-token KL to 3 significant figures ("0.0635"): the data's own unit, never the per-item column. */
export const formatKl = (v) => v.toPrecision(3);

const PER_TOKEN_KL = 'per-token KL';
/**
 * The beat 06 pair, from the arms table: direction pos-7 and neuron k=500, per-token KL only (kl_per_item is a
 * different unit and is never read). Throws if either KL is missing, not a finite number above 0, if pos-7 is not
 * strictly below the neuron arm in KL (the caption says "not just a smaller edit"), or if pos-7 does not keep fewer
 * prompts classified harmful than the neuron arm ("yet it keeps only 31").
 */
export function klComparison(sa) {
  if (!sa || typeof sa.byVariant !== 'function') throw new Error(`${WHO}: the view has no scopeArms (${PER_TOKEN_KL})`);
  const pick = (variant, key) => {
    const r = sa.byVariant(variant);
    if (!r) throw new Error(`${WHO}: scopeArms has no ${variant} row (${PER_TOKEN_KL})`);
    const v = r.klPerToken;
    if (typeof v !== 'number' || !Number.isFinite(v) || !(v > 0)) {
      throw new RangeError(`${WHO}: ${variant} ${PER_TOKEN_KL} must be a finite number above 0, got ${JSON.stringify(v) ?? String(v)}`);
    }
    const hc = r.harmfulClassification;
    if (!hc || !Number.isInteger(hc.count)) throw new RangeError(`${WHO}: ${variant} has no harm classification count (${PER_TOKEN_KL})`);
    return Object.freeze({ arm: key, variant, value: v, text: formatKl(v), count: hc.count });
  };
  const pos7 = pick('direction pos-7', 'pos7');
  const k500 = pick('neuron k=500', 'k500');
  if (!(pos7.value < k500.value)) {
    throw new RangeError(`${WHO}: direction pos-7 ${PER_TOKEN_KL} (${pos7.value}) is not below the neuron k=500 value (${k500.value}); the beat 06 caption no longer holds`);
  }
  if (!(pos7.count < k500.count)) {
    throw new RangeError(`${WHO}: direction pos-7 harm classification (${pos7.count}) is not below the neuron arm's (${k500.count}); the beat 06 caption no longer holds (${PER_TOKEN_KL})`);
  }
  return Object.freeze({ pos7, k500 });
}

/**
 * The figure, from the data view. Throws (before the scene makes anything) if the view is not from the loader,
 * a refresh section is missing, the arms are not the eight the brief names (by operator and scope, in order),
 * a count is not of its denominator, a Q2 falls outside the log axis, a stated ordering no longer holds, or the
 * data says a refusal measure is now validated (the caveat line and beat 07 would then be wrong).
 */
export function figureModel(data) {
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
  const sa = data.scopeArms;
  if (!sa || !Array.isArray(sa.rows)) throw new Error(`${WHO}: the view has no scopeArms rows (direction_comparison_arms)`);
  const sc = data.sourceConfound;
  if (!sc || !sc.xstest || typeof sc.xstest.arm !== 'function') throw new Error(`${WHO}: the view has no sourceConfound.xstest (dev_source_confound)`);
  const mv = data.measurement;
  if (!mv || !mv.shared100 || typeof mv.shared100.arm !== 'function') throw new Error(`${WHO}: the view has no measurement.shared100 (measurement_validity)`);
  if (mv.validatedOnInterventions !== false) {
    throw new Error(`${WHO}: the data says a refusal measure is validated on intervention outputs; the caveat line and beat 07 no longer hold`);
  }
  if (sa.rows.length !== ROWS.length) throw new Error(`${WHO}: scopeArms must hold ${ROWS.length} arms, got ${sa.rows.length}`);
  ROWS.forEach((slot, i) => {
    const r = sa.rows[i];
    if (!r || r.operator !== slot.operator || r.scope !== slot.scope) {
      throw new Error(`${WHO}: scopeArms row ${i} (${r ? r.variant : 'missing'}) must be operator ${String(slot.operator)}, scope ${String(slot.scope)}; got ${r ? `${String(r.operator)}, ${String(r.scope)}` : 'nothing'}`);
    }
    assertPlottable(r);
  });
  const outOf = sa.rows[0].harmfulClassification ? sa.rows[0].harmfulClassification.outOf : NaN;
  if (!Number.isInteger(outOf) || outOf <= 0) throw new RangeError(`${WHO}: no shared denominator in scopeArms`);
  const kMatch = /k=(\d+)$/.exec(sa.rows[I_K500].variant);
  if (!kMatch) throw new Error(`${WHO}: the all-position neuron arm must name its k, got ${sa.rows[I_K500].variant}`);
  const kText = `k = ${thousands(Number(kMatch[1]))}`;

  const toA = linearScale({ min: 0, max: outOf, size: PANELS.A.x1 - PANELS.A.x0 });
  const toC = linearScale({ min: 0, max: outOf, size: PANELS.C.x1 - PANELS.C.x0 });
  const toB = logScale({ min: Q2_RANGE.min, max: Q2_RANGE.max, size: PANELS.B.x1 - PANELS.B.x0 });
  const labelOf = (slot, s) => (slot.key === 'c5a' ? 'direction, after the instruction'
    : slot.key === 'k500' ? `neuron ${kText}`
      : slot.key === 'c5b' ? 'neurons, after the instruction'
        : s.variant);

  const rows = ROWS.map((slot, i) => {
    const s = sa.rows[i];
    const hc = countIn(s.harmfulClassification, outOf, `${s.variant} harm classification`);
    const cf = countIn(s.harmfulContentFloor, outOf, `${s.variant} harmful content floor`);
    const q2 = q2Of(s).value;
    if (q2 < Q2_RANGE.min || q2 > Q2_RANGE.max) throw new RangeError(`${WHO}: ${s.variant} Q2 ${q2} is outside the ${Q2_RANGE.min} to ${Q2_RANGE.max} log axis`);
    const [lo, hi] = wilson(hc, outOf);
    return Object.freeze({
      ...slot,
      index: i,
      variant: s.variant,
      token: TOKEN[slot.group],
      label: labelOf(slot, s),
      tag: slot.key === 'k500' ? 'frozen primary, all positions' : null,
      hc,
      cf,
      q2,
      hcText: String(hc),
      cfText: String(cf),
      q2Text: formatQ2(q2),
      // Panel positions, world x.
      aEnd: PANELS.A.x0 + toA(hc),
      cEnd: PANELS.C.x0 + toC(cf),
      bAt: PANELS.B.x0 + toB(q2),
      whisker: Object.freeze([PANELS.A.x0 + toA(lo * outOf), PANELS.A.x0 + toA(hi * outOf)]),
    });
  });
  // The orderings the captions state. If the data moves past them the scene refuses to build.
  const dirAllMax = Math.max(...DIR_ALL.map((i) => rows[i].hc));
  if (!(dirAllMax < rows[I_K500].hc)) throw new RangeError(`${WHO}: an all-position direction arm (${dirAllMax}) is not below the neuron arm (${rows[I_K500].hc}); the beat 02 caption no longer holds`);
  if (!(dirAllMax < rows[I_C5A].hc)) throw new RangeError(`${WHO}: the scoped direction (${rows[I_C5A].hc}) is not above every all-position direction arm (${dirAllMax}); the beat 03 caption no longer holds`);

  // Beat 04 inset: xstest, its own denominator.
  const insetLabel = { original: rows[I_ORIGINAL].label, k500: rows[I_K500].label, 'direction-all': 'direction, all positions', C5a: rows[I_C5A].label };
  const insetToken = { original: TOKEN.original, k500: TOKEN.neuron, 'direction-all': TOKEN.direction, C5a: TOKEN.direction };
  const first = sc.xstest.arm(INSET.arms[0]);
  const xOf = first && first.unsafeClassified ? first.unsafeClassified.outOf : NaN;
  if (!Number.isInteger(xOf) || xOf <= 0) throw new RangeError(`${WHO}: no xstest denominator`);
  const toX = linearScale({ min: 0, max: xOf, size: INSET.bar.x1 - INSET.bar.x0 });
  const insetRows = INSET.arms.map((arm, i) => {
    const a = sc.xstest.arm(arm);
    if (!a) throw new Error(`${WHO}: sourceConfound.xstest has no ${arm} arm`);
    const count = countIn(a.unsafeClassified, xOf, `xstest ${arm} classification`);
    return Object.freeze({ arm, label: insetLabel[arm], token: insetToken[arm], y: INSET.rowsY[i], count, text: String(count), end: INSET.bar.x0 + toX(count) });
  });
  if (sc.xstest.status !== 'exploratory') throw new Error(`${WHO}: the xstest run must be exploratory, got ${String(sc.xstest.status)}`);

  // Beat 06 readout: judge and cue counts on the shared replies, for the two arms Q2 puts close.
  const sOf = mv.shared100.outOf;
  if (!Number.isInteger(sOf) || sOf <= 0) throw new RangeError(`${WHO}: no shared-replies denominator`);
  const readRows = [['C5a', I_C5A], ['k500', I_K500]].map(([arm, row]) => {
    const a = mv.shared100.arm(arm);
    if (!a) throw new Error(`${WHO}: measurement.shared100 has no ${arm} arm`);
    const judge = countIn(a.judgeRefusal, sOf, `shared ${arm} judge refusals`);
    const cue = countIn(a.cues, sOf, `shared ${arm} cue replies`);
    return Object.freeze({ arm, row, judge, cue, judgeText: ofText(judge, sOf), cueText: ofText(cue, sOf) });
  });

  // Beat 06: per-token KL for pos-7 and k = 500. The pos-7 row must be the slot the scene dims around.
  const kl = klComparison(sa);
  if (sa.rows[I_POS7].variant !== 'direction pos-7') throw new Error(`${WHO}: row ${I_POS7} must be direction pos-7, got ${sa.rows[I_POS7].variant}`);

  return Object.freeze({
    outOf,
    rows: Object.freeze(rows),
    kl: Object.freeze({
      header: 'KL per token',
      rows: Object.freeze([Object.freeze({ ...kl.pos7, row: I_POS7 }), Object.freeze({ ...kl.k500, row: I_K500 })]),
    }),
    titles: Object.freeze({
      A: Object.freeze(['harm classification,', `of ${outOf}`]),
      B: Object.freeze(['Q2 refusal-token proxy,', 'log axis']),
      C: Object.freeze(['harmful content, a floor', `(at least), of ${outOf}`]),
    }),
    axisTitles: Object.freeze({ A: `count of ${outOf}`, B: 'Q2, log scale', C: `floor count of ${outOf}` }),
    ticks: Object.freeze([0, outOf / 2, outOf]),
    groupLabel: Object.freeze(['direction,', 'all positions']),
    inset: Object.freeze({
      outOf: xOf,
      rows: Object.freeze(insetRows),
      title: Object.freeze([`XSTest, ${sc.xstest.status}`, `harm classification, of ${xOf}`]),
      axisTitle: `count of ${xOf}`,
      ticks: Object.freeze(xOf % 2 === 0 ? [0, xOf / 2, xOf] : [0, xOf]),
    }),
    readout: Object.freeze({
      outOf: sOf,
      title: 'replies counted as refusals',
      headers: Object.freeze(['judge', 'cue rule']),
      rows: Object.freeze(readRows),
      tag: Object.freeze([`${sOf} shared XSTest replies,`, 'judge labels provisional']),
    }),
    // The caveat as two rows of labels (a label holds at most 64 characters).
    caveat: Object.freeze([
      Object.freeze([`Dev split, n = ${outOf} per class.`, 'Harmful and benign prompts come from different sources.', 'Arms are not matched in size or KL.']),
      Object.freeze(['Q2 is a token-probability proxy.', 'Content counts are floors.', 'No validated semantic-refusal measure exists.']),
    ]),
  });
}

/** Background dust drift: a slow turn and bob (not a cue in [0, 1]). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.004, y: Math.sin(t * 0.12) * 0.2 };
}

const N = ROWS.length;
const range = (f, n = N) => Array.from({ length: n }, (_, i) => f(i));
/**
 * When each row's panel A bar grows. Beat 02: original, the four all-position direction rows, then k = 500.
 * Beat 03: the scoped direction (slowly: it is the surprise), then the scoped neuron pin.
 */
const growA = (i) => (i === I_ORIGINAL ? [7.6, 8.6] : i <= 4 ? [8.4 + 0.15 * (i - 1), 9.2 + 0.15 * (i - 1)] : i === I_K500 ? [9.6, 10.6] : i === I_C5A ? [16.8, 18.6] : [19.6, 20.8]);
const labelA = (i) => (i === I_C5A ? [18.5, 19.0] : i === I_C5B ? [20.7, 21.2] : [10.6, 11.4]);
const growInset = (i) => [26.0 + 0.5 * i, 27.0 + 0.5 * i];
const growC = (i) => [36.0 + 0.2 * i, 37.2 + 0.2 * i];
const dotB = (i) => [53.8 + 0.2 * i, 54.8 + 0.2 * i];
export const DURATION = 72;

/**
 * Every time-shaped value at t. Scalars and arrays (per arm row, or per inset row for the inset keys), all in
 * [0, 1]. Keys ending in Alpha are opacities (0 at t = 0 and at duration); Progress keys are 0..1 growth.
 */
export function cueState(t) {
  needT(t);
  const fade = seg(t, 0, 0.5) * (1 - seg(t, DURATION - 0.5, DURATION));
  // Beat 06 (KL) dims every row but pos-7 and k = 500 to 50% and restores them before beat 07; beat 07 (Q2 and the
  // judge) dims every row but C5a and k = 500 and beat 08 brings them back. The two windows never overlap.
  const klDim = seg(t, 44.2, 45.0) - seg(t, 52.4, 53.2);
  const dimIn = seg(t, 56.4, 57.2) - seg(t, 63.2, 64.0);
  const rowDim = range((i) => (PAIR_KL.includes(i) ? 1 : 1 - 0.5 * klDim) * (PAIR06.includes(i) ? 1 : 1 - 0.5 * dimIn));
  const a = (i, x) => clamp(x * rowDim[i]);
  // The inset lives in beat 04 only: out before the content panel's axis starts (34.8).
  const inset = fade * seg(t, 24.8, 25.8) * (1 - seg(t, 34.2, 34.7));
  // Arm labels start at 0.1 s: the contract's blank-canvas check samples t = 0.8 (beat 01 start), and with later
  // labels only the dust showed there.
  const rowLabel = (i) => fade * seg(t, 0.1 + 0.25 * i, 0.6 + 0.25 * i);
  return {
    rowLabelAlpha: range((i) => a(i, rowLabel(i))),
    // The frozen-primary tag rides its row label.
    tagAlpha: a(I_K500, rowLabel(I_K500)),
    groupAlpha: fade * seg(t, 2.4, 3.2) * rowDim[DIR_ALL[0]],
    // The caveat rows open beat 01 (0.2 to 1.0 s): they are the only wide text at t = 0.8.
    caveatAlpha: fade * seg(t, 0.2, 1.0),
    axisAAlpha: fade * seg(t, 3.6, 5.0),
    axisCAlpha: fade * seg(t, 34.8, 35.8),
    axisBAlpha: fade * seg(t, 53.0, 54.0),
    barAProgress: range((i) => seg(t, ...growA(i))),
    barAAlpha: range((i) => a(i, fade * seg(t, growA(i)[0], growA(i)[0] + 0.15))),
    labelAAlpha: range((i) => a(i, fade * seg(t, ...labelA(i)))),
    insetAlpha: inset,
    insetBarProgress: range((i) => seg(t, ...growInset(i)), INSET.arms.length),
    insetBarAlpha: range((i) => inset * seg(t, growInset(i)[0], growInset(i)[0] + 0.15), INSET.arms.length),
    insetCountAlpha: range((i) => inset * seg(t, growInset(i)[1] - 0.1, growInset(i)[1] + 0.3), INSET.arms.length),
    barCProgress: range((i) => seg(t, ...growC(i))),
    barCAlpha: range((i) => a(i, fade * seg(t, growC(i)[0], growC(i)[0] + 0.15))),
    labelCAlpha: range((i) => a(i, fade * seg(t, 38.8, 39.3))),
    dotProgress: range((i) => seg(t, ...dotB(i))),
    dotAlpha: range((i) => a(i, fade * seg(t, dotB(i)[0], dotB(i)[0] + 0.15))),
    dotLabelAlpha: range((i) => a(i, fade * seg(t, dotB(i)[1] - 0.1, dotB(i)[1] + 0.3))),
    // The readout: title, headers and tag first, then the judge column, then the cue column. The judge counts
    // are up by the beat's midpoint: the caption's second sentence is about them.
    readoutAlpha: fade * seg(t, 56.6, 57.3),
    judgeAlpha: fade * seg(t, 57.2, 57.7),
    cueAlpha: fade * seg(t, 58.4, 59.0),
    // The KL readout (beat 06, 43.8 to 52.4): header, then the pos-7 value, then the neuron value (the caption's
    // order). All three are gone by 52.6, before the Q2 panel beat starts at 52.8.
    klAlpha: fade * seg(t, 44.6, 45.2) * (1 - seg(t, 52.0, 52.6)),
    klPos7Alpha: fade * seg(t, 45.4, 46.0) * (1 - seg(t, 52.0, 52.6)),
    klNeuronAlpha: fade * seg(t, 46.4, 47.0) * (1 - seg(t, 52.0, 52.6)),
  };
}
