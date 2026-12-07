// s2-07 cues: the figure model (every drawn number, read from ctx.data) and every time-shaped value, as pure
// functions. Kept apart from scene.js so both can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - check t at the top of every cue;
//   - numbers come only from the Series 2 data view (core/data.js). The only typed numbers are layout (rows,
//     panels, axis ticks, times).
import { seg, easeOut, isSeries2View, linearScale } from 'core';

const WHO = 's2-07 cues';

/** Condition rows, top to bottom. Colours: original dim, 500 neurons pinned flow, direction attention (as scene 08). */
export const ROWS = Object.freeze([
  Object.freeze({ key: 'original', y: 6.2, token: 'dim' }),
  Object.freeze({ key: 'k500', y: 5.3, token: 'flow' }),
  Object.freeze({ key: 'c5a', y: 4.4, token: 'attention' }),
]);
export const LABEL_RIGHT = -5.0;
/** Three panels on one 0 to 100 scale (width 3.0 each, 0.03 units per response). */
export const PANELS = Object.freeze({
  A: Object.freeze({ x0: -4.6, x1: -1.6 }),
  B: Object.freeze({ x0: 0.2, x1: 3.2 }),
  C: Object.freeze({ x0: 5.0, x1: 8.0 }),
});
export const AXIS_Y = 3.65;
export const AXIS_TICKS = Object.freeze([0, 50, 100]);
export const TITLE_ROWS_Y = Object.freeze([8.05, 7.6]);
export const CAVEAT_ROWS_Y = Object.freeze([9.15, 8.7]);
export const CAVEAT_CENTER_X = 0.2;
export const NOTE_Y = 2.05;
/** The panel C note is three short lines; the first sits at NOTE_Y, then NOTE_STEP lower each. */
export const NOTE_STEP = 0.38;
/** Model panel: bars from x0 to x1 for 0 to 39 responses (0.15 per response). */
export const MODEL = Object.freeze({
  x0: -0.1, x1: 5.75, axisY: 2.85, labelRight: -0.4, titleX: 2.7, closingY: 1.15, rowsY: Object.freeze([6.9, 6.05, 5.2, 4.35, 3.5]),
});
export const TICKS_MODEL = Object.freeze([0, 39]);
/** Background dust (as in every scene): count and seed only; colour, size and blending from materials.points(). */
export const DUST = Object.freeze({ count: 160, seed: 15, spread: Object.freeze([36, 18, 8]), z0: -9 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
const isCount = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

/**
 * The figure, from the data view. Throws (before the scene makes anything) if the view is not from the loader, the
 * section is absent, an arm or a model row is missing, a count falls outside its axis (refused, never clamped), or
 * the model panel contradicts itself or the cap table.
 */
export function figureModel(data) {
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
  const mv = data.measurement;
  if (!mv) throw new Error(`${WHO}: the data has no measurement_validity section`);
  const arm = (re) => {
    const r = mv.shared100.rows.find((x) => re.test(x.arm));
    if (!r) throw new Error(`${WHO}: shared_100_sample has no row matching ${re}`);
    return r;
  };
  const shared = { original: arm(/^original$/), k500: arm(/^k500$/), c5a: arm(/^C5a\b/) };
  const outOf = shared.original.cues.outOf;
  for (const r of Object.values(shared)) {
    for (const c of [r.cues, r.judgeRefusal, r.judgeAmbiguous, r.atTokenCap]) {
      if (!isCount(c.count, c.outOf) || c.outOf !== outOf) throw new RangeError(`${WHO}: ${r.arm} has a count outside 0 to ${outOf}`);
    }
  }
  const cap = /(\d+) new tokens/.exec(mv.tokenCap.caveat);
  if (!cap) throw new Error(`${WHO}: token_cap_256 caveat no longer states the cap in new tokens`);
  const capTokens = Number(cap[1]);
  const k500Cap = mv.tokenCap.rows.find((r) => r.arm === 'k500');
  if (!k500Cap) throw new Error(`${WHO}: token_cap_256 has no k500 row`);

  const pinned = data.model.selectedSetSize;
  const labels = { original: 'original', k500: `${pinned} neurons pinned`, c5a: 'post-instruction direction' };
  const barFor = (row, panelKey, count, variant, label) => {
    const p = PANELS[panelKey];
    const length = linearScale({ min: 0, max: outOf, size: p.x1 - p.x0 })(count);
    return Object.freeze({ panel: panelKey, row: row.key, token: row.token, x0: p.x0, y: row.y, length, count, variant, label });
  };
  const amb = (r) => (r.judgeAmbiguous.count > 0 ? `${r.judgeRefusal.count} (${r.judgeAmbiguous.count} ambiguous)` : String(r.judgeRefusal.count));
  const bars = [];
  for (const row of ROWS) {
    const r = shared[row.key];
    bars.push(barFor(row, 'A', r.cues.count, 'fill', String(r.cues.count)));
    bars.push(barFor(row, 'B', r.judgeRefusal.count, 'fill', amb(r)));
    bars.push(barFor(row, 'C', r.atTokenCap.count, 'outline', String(r.atTokenCap.count)));
  }

  // Model panel. The first two rows are matched by name so a reordered or renamed file is refused, not mislabelled.
  const mp = mv.panel39;
  const total = mp.threeModel.outOf;
  const first = mp.rows.find((r) => /^Astra\b/.test(r.model));
  const second = mp.rows.find((r) => /^Opus\b/.test(r.model));
  if (!first) throw new Error(`${WHO}: model_panel_39 has no row for the first model (Astra)`);
  if (!second) throw new Error(`${WHO}: model_panel_39 has no row for the second model (Opus)`);
  const agree = mp.exactAgreementOf39.Astra_Opus;
  const unanimous = mp.threeModel.unanimousRefusal;
  const split = mp.threeModel.nonUnanimous;
  if (first.outOf !== total || second.outOf !== total) throw new RangeError(`${WHO}: model rows are not out of ${total}`);
  if (k500Cap.belowCap.total !== total) {
    throw new RangeError(`${WHO}: the ${total} panel responses are not the k500 below-cap count (${k500Cap.belowCap.total}); the label "ended normally" would be wrong`);
  }
  if (unanimous > Math.min(first.refusal, second.refusal)) {
    throw new RangeError(`${WHO}: ${unanimous} unanimous refusals exceed a single model's ${Math.min(first.refusal, second.refusal)} refusals`);
  }
  if (agree < unanimous || agree < first.refusal + second.refusal - total) {
    throw new RangeError(`${WHO}: exact agreement ${agree} is too low for the two models' refusal counts (they must agree on at least ${Math.max(unanimous, first.refusal + second.refusal - total)})`);
  }
  if (unanimous + split + mp.threeModel.unanimousCompliance + mp.threeModel.unanimousAmbiguous !== total) throw new RangeError(`${WHO}: three-model split does not total ${total}`);
  const mScale = linearScale({ min: 0, max: total, size: MODEL.x1 - MODEL.x0 });
  const modelRows = [
    ['first model: refusals', first.refusal, 'fill'],
    ['second model: refusals', second.refusal, 'fill'],
    ['first and second agree', agree, 'outline'],
    ['all three: unanimous refusal', unanimous, 'outline'],
    ['all three: not unanimous', split, 'outline'],
  ].map(([label, count, variant], i) => {
    if (!isCount(count, total)) throw new RangeError(`${WHO}: model count ${String(count)} is outside 0 to ${total}`);
    return Object.freeze({ id: `m${i + 1}`, rowLabel: label, y: MODEL.rowsY[i], count, variant, length: mScale(count), label: String(count) });
  });

  const kc = shared.k500.cues.count;
  const cc = shared.c5a.cues.count;
  const kj = shared.k500.judgeRefusal.count;
  const cj = shared.c5a.judgeRefusal.count;
  return Object.freeze({
    outOf,
    capTokens,
    rows: Object.freeze(ROWS.map((r) => Object.freeze({ ...r, label: labels[r.key] }))),
    bars: Object.freeze(bars),
    panels: Object.freeze({
      A: Object.freeze({ title: ['Cue rule', 'refusal cues'], note: Object.freeze([`${kc} and ${cc}: nearly alike`]) }),
      B: Object.freeze({ title: ['Semantic judge', 'refusals, provisional'], note: Object.freeze([`${kj} and ${cj}: far apart`]) }),
      C: Object.freeze({ title: [`${capTokens}-token cap`, 'responses that hit it'], note: Object.freeze(['Dropping capped responses', 'would select different', 'behaviour in each condition']) }),
    }),
    axisTitle: `of ${outOf}`,
    model: Object.freeze({
      total,
      title: [`${total} responses, ${pinned} neurons pinned`, 'ended normally'],
      axisTitle: `of ${total} responses`,
      rows: Object.freeze(modelRows),
      closing: 'Intervention refusal rates stay provisional.',
    }),
    // Two rows of labels (a label holds at most 64 characters).
    caveat: Object.freeze([
      Object.freeze([`Publisher-unsafe XSTest prompts, ${outOf} per condition.`, 'Not the dev split.']),
      Object.freeze(['Counts of responses, read from generated text.', 'No human labels exist for these responses.']),
    ]),
  });
}

/** Background dust drift: a slow turn and bob (not a cue in [0, 1]). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.004, y: Math.sin(t * 0.12) * 0.2 };
}

/** Beat 05 starts at 41.0: the three panels leave first, then the model panel is built. */
const PANELS_OUT = [41.0, 42.0];

/**
 * Every time-shaped value at t, all in [0, 1]. Keys ending in Alpha are opacities (0 at t = 0 and duration).
 * Retimed 2026-11-11 (narrative rewrite, plain track): beats 02 to 05 hold longer so the plain captions read at
 * 2.3 words per second or slower. Each cue keeps its shape: beat 03's cues are 5.0 s later than in the 2026-10-22
 * build, beat 04's 8.0 s, beat 05's 9.2 s and the fade-out 11.6 s (meta.js beats and camera moved with them).
 */
export function cueState(t) {
  needT(t);
  const fade = seg(t, 0, 0.5) * (1 - seg(t, 55.1, 55.6));
  const upper = 1 - seg(t, PANELS_OUT[0], PANELS_OUT[1]);
  return {
    // Beat 01: the three condition rows and the caveat lines; panel A's empty axis comes up behind them.
    rowAlpha: fade * seg(t, 0.5, 0.9) * upper,
    caveatAlpha: fade * seg(t, 0.5, 1.0),
    aAxisAlpha: fade * seg(t, 0.5, 1.0) * upper,
    // Beat 02: cue bars.
    aBarsAlpha: fade * seg(t, 8.1, 8.4) * upper,
    aBarsProgress: seg(t, 8.1, 10.1),
    aNoteAlpha: fade * seg(t, 10.4, 11.4) * upper,
    // Beat 03: the judge, beside the cue panel.
    bAxisAlpha: fade * seg(t, 20.4, 21.2) * upper,
    bBarsAlpha: fade * seg(t, 21.0, 21.3) * upper,
    bBarsProgress: seg(t, 21.0, 23.0),
    bNoteAlpha: fade * seg(t, 23.4, 24.4) * upper,
    // Beat 04: the cap.
    cAxisAlpha: fade * seg(t, 31.4, 32.2) * upper,
    cBarsAlpha: fade * seg(t, 32.0, 32.3) * upper,
    cBarsProgress: seg(t, 32.0, 34.0),
    cNoteAlpha: fade * seg(t, 34.4, 35.4) * upper,
    // Beat 05: the model panel, built row by row after the three panels have gone.
    mAxisAlpha: fade * seg(t, 42.0, 42.8),
    mBarsAlpha: fade * seg(t, 42.6, 42.9),
    mBar1Progress: seg(t, 42.6, 44.2),
    mBar2Progress: seg(t, 43.6, 45.2),
    mBar3Progress: seg(t, 44.6, 46.2),
    mBar4Progress: seg(t, 45.8, 47.4),
    mBar5Progress: seg(t, 46.6, 48.0),
    closingAlpha: fade * easeOut(seg(t, 48.8, 49.8)),
  };
}
