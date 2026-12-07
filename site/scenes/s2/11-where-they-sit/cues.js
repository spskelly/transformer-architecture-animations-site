// s2-11 cues: layout, the data-derived figure content, and every time-shaped value, as pure functions.
// Numbers drawn come from the Series 2 view (ctx.data, core/data.js); nothing here types a data value.
import { seg, easeOut, isSeries2View } from 'core';

// ---------- layout (world units; storyboard "Layout") ----------

// Depth axis at x -3.0 on a true scale: slot j spans 0.8 + j x 7 / 36 to 0.8 + (j + 1) x 7 / 36 (as in s2-14).
export const AXIS = Object.freeze({ x: -3.0, y0: 0.8, length: 7, tick: 0.1, titleY: 8.3 });
// Storyboard labels are 0, 5, 10, 15, 18, 20, 25, 30, 35. 20 is dropped: two slots (0.39) from 18, it overlaps
// the 18 label at a readable height (same call as s2-14). Deviation noted in meta.js and the storyboard copy.
export const AXIS_LABELS = Object.freeze([0, 5, 10, 15, 18, 25, 30, 35]);
// Smallest label height (world units). At the widest key (z 24) that is 0.46 x 720 / (2 x 24 x tan 19 deg) = 20 px
// of sprite, a 12 px font (the canvas font is 44 px in a 72 px sprite). Tests project every label at each hold.
export const MIN_LABEL_H = 0.46;
export const BRACKET = Object.freeze({ x: -2.6, tick: 0.12, inset: 0.03 });
// Bars: start x -2.0, thickness 0.16 (constant, encodes nothing), length count x 5.5 / 150 (storyboard).
export const BAR = Object.freeze({ x0: -2.0, thickness: 0.16, perCount: 5.5 / 150 });
// Readout table right of the bars (deviation: the storyboard puts counts at the bar ends, but bands 34 and 35 are
// one slot (0.19) apart, so readable labels there overprint each other). One row per band, at the band's mid
// height when there is room, pushed apart to ROW_GAP otherwise, joined to its bar by a dim leader.
export const TABLE = Object.freeze({ nameX: 3.9, countX: 6.4, avgX: 6.65, rowGap: 0.52, maxTop: 8.0, minBottom: 0.9 });
export const CUM = Object.freeze({ x: 10.1, tick: 0.12 });
export const TAG = Object.freeze({ x: 11.4, pad: 0.14, lineGap: 0.52 });
export const HATCH = Object.freeze({ x0: -2.4, x1: 3.3, step: 0.36 });
export const SCALE_NOTE = Object.freeze({ x: 3.9, y: 1.75, lineGap: 0.55 });

/** Lower edge of slot L (L = layers gives the top edge). */
export function slotLo(L, layers) {
  if (!Number.isInteger(layers) || layers < 1) throw new RangeError(`s2-11 slotLo: layers must be a positive integer, got ${String(layers)}`);
  if (!Number.isInteger(L) || L < 0 || L > layers) throw new RangeError(`s2-11 slotLo: L must be an integer 0..${layers}, got ${String(L)}`);
  return AXIS.y0 + (L * AXIS.length) / layers;
}

/** Centre of slot L: 0.8 + (L + 0.5) x 7 / layers. */
export function slotMid(L, layers) {
  if (!Number.isInteger(L) || L < 0 || L >= layers) throw new RangeError(`s2-11 slotMid: L must be an integer 0..${layers - 1}, got ${String(L)}`);
  return (slotLo(L, layers) + slotLo(L + 1, layers)) / 2;
}

/**
 * Row heights for the readout table: each row at its band's mid height when there is room, else pushed up to
 * `gap` above the row below, then pulled down under `maxTop`. Refuses a set that cannot fit between `minBottom`
 * and `maxTop` without overlap (it never overprints). `mids` must be ascending.
 */
export function rowLayout(mids, { gap = TABLE.rowGap, maxTop = TABLE.maxTop, minBottom = TABLE.minBottom } = {}) {
  if (!Array.isArray(mids) || mids.some((m) => typeof m !== 'number' || !Number.isFinite(m))) throw new TypeError('s2-11 rowLayout: mids must be finite numbers');
  for (let i = 1; i < mids.length; i++) if (!(mids[i] > mids[i - 1])) throw new RangeError('s2-11 rowLayout: mids must be strictly ascending');
  const y = [];
  for (let i = 0; i < mids.length; i++) y.push(i === 0 ? mids[0] : Math.max(mids[i], y[i - 1] + gap));
  for (let i = mids.length - 1; i >= 0; i--) y[i] = Math.min(y[i], i === mids.length - 1 ? maxTop : y[i + 1] - gap);
  if (y.length && y[0] < minBottom - 1e-9) throw new RangeError(`s2-11 rowLayout: ${mids.length} rows do not fit between ${minBottom} and ${maxTop} at ${gap} apart`);
  return y;
}

/** Integer with thousands commas, locale independent: 9728 -> "9,728". */
export function intText(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s2-11 intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Band name as the storyboard writes it: "0 to 17", or "34" for a one-layer band. */
export function bandName(b) {
  return b.lo === b.hi ? String(b.lo) : `${b.lo} to ${b.hi}`;
}

/** Per-layer average text (derived; labelled as an average): "about 13 per layer", or "69 in one layer". */
export function averageText(b) {
  if (b.count === 0) return null;
  return b.layers === 1 ? `${b.count} in one layer` : `about ${Math.round(b.count / b.layers)} per layer`;
}

/** The size-matched depth arms of C12 (layers set, smallest n), bottom to top. */
function depthArms(view) {
  // Depth arms have a { lo, hi } layer range; rank-105 is "mixed" (a string) and the baseline has none.
  const rows = view.c12DepthBands.rows.filter((r) => r.layers && typeof r.layers === 'object' && Number.isInteger(r.n));
  if (rows.length < 2) throw new Error('s2-11 figureData: c12_depth_bands has fewer than two depth arms');
  const n = Math.min(...rows.map((r) => r.n));
  const arms = rows.filter((r) => r.n === n).sort((a, b) => a.layers.lo - b.layers.lo);
  if (arms.length < 2) throw new Error('s2-11 figureData: c12_depth_bands has fewer than two size-matched depth arms');
  return arms;
}

/** Everything the figure draws, read from the view. Refuses a view it cannot draw honestly. */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-11: a view from loadSeries2 is required');
  const { model, depth } = view;
  const layers = model.layers;
  const gate = depth.minSelectedLayer;
  if (!Number.isInteger(gate)) throw new Error('s2-11 figureData: the file has no selected neuron layer');
  const arms = depthArms(view);
  const early = arms[0];
  const late = arms[arms.length - 1];
  // The tags say the late arm moves the cue count least and the early arm most (cues closer to the untouched
  // model = less effect). Refuse to draw them if the file says otherwise.
  const cues = arms.map((a) => a.refusalCues.count);
  if (late.refusalCues.count !== Math.max(...cues) || early.refusalCues.count !== Math.min(...cues)) {
    throw new Error('s2-11 figureData: the C12 arms no longer put the least effect in the top band and the most in the lowest; the importance tags would misstate the data');
  }
  const whole = (lo, hi) => depth.bands.some((b) => b.lo === lo) && depth.bands.some((b) => b.hi === hi);
  if (!whole(late.layers.lo, late.layers.hi) || !whole(early.layers.lo, early.layers.hi)) {
    throw new Error('s2-11 figureData: a C12 arm does not line up with the depth bands');
  }
  const cum = depth.cumulativeAtOrAbove.find((c) => c.layer === late.layers.lo);
  if (!cum) throw new Error(`s2-11 figureData: no cumulative_at_or_above entry for layer ${late.layers.lo}`);

  const mids = depth.bands.map((b) => (slotLo(b.lo, layers) + slotLo(b.hi + 1, layers)) / 2);
  const rows = rowLayout(mids);
  let barIndex = 0;
  const bands = depth.bands.map((b, i) => {
    const below = b.hi < gate;
    const hasBar = b.count > 0;
    const length = b.count * BAR.perCount;
    if (BAR.x0 + length > TABLE.nameX - 0.4) throw new RangeError(`s2-11 figureData: band ${b.label} (${b.count}) would run into the readout table; relayout`);
    return Object.freeze({
      label: b.label, lo: b.lo, hi: b.hi, layers: b.layers, count: b.count,
      y0: slotLo(b.lo, layers), y1: slotLo(b.hi + 1, layers), mid: mids[i], rowY: rows[i],
      below, hasBar, length, bar: hasBar ? barIndex++ : -1,
      late: b.lo >= late.layers.lo && b.hi <= late.layers.hi,
      early: b.lo >= early.layers.lo && b.hi <= early.layers.hi,
      name: bandName(b), countText: String(b.count), avgText: averageText(b),
    });
  });
  const cumBands = bands.filter((b) => b.lo >= cum.layer);
  return Object.freeze({
    layers,
    gate,
    bands: Object.freeze(bands),
    barCount: barIndex,
    axisTitle: `layer (numbered 0 to ${layers - 1})`,
    axisLabels: Object.freeze(AXIS_LABELS.filter((L) => L < layers)),
    cum: Object.freeze({ layer: cum.layer, count: cum.count, text: String(cum.count), y0: cumBands[0].rowY - MIN_LABEL_H / 2 - 0.04, y1: cumBands.at(-1).rowY + MIN_LABEL_H / 2 + 0.04 }),
    // Depth bands is scene 12 since measurement moved to 07 (narrative rewrite 2026-11-11; it said scene 11).
    lateTag: Object.freeze(['essentially nothing when', 'ablated alone (scene 12)']),
    earlyTag: 'carries the effect',
    scaleNote: Object.freeze([`each layer has ${intText(model.mlpNeuronsPerLayer)} neurons;`, `the bars count only the ${model.selectedSetSize}`]),
  });
}

// ---------- timing (real seconds; storyboard "Visible per beat") ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-11 cues: t must be a finite number, got ${String(t)}`);
}

export const BAR_T0 = 18.8;
export const BAR_LAST = 20.4;
export const BAR_GROW = 1.2;
// The late tag ("fewest effects when ablated alone") comes in with the first count row (lesson 2, fix round 1
// 2026-10-20: the qualifier is up whenever a count is). Row i fades in over the last 0.4 s of its bar's grow, and
// bar 0 always starts at BAR_T0, so the first count shows at 18.8 + 1.2 - 0.4 = 19.6 s.
export const TAG_LATE_IN = BAR_T0 + BAR_GROW - 0.4;

/** When bar i of n starts growing: 0.4 s apart from 18.8 s, bottom band first, compressed so the last starts by 20.4 s. */
export function barStart(i, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-11 barStart: n must be a positive integer, got ${String(n)}`);
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`s2-11 barStart: i must be an integer 0..${n - 1}, got ${String(i)}`);
  const step = n === 1 ? 0 : Math.min(0.4, (BAR_LAST - BAR_T0) / (n - 1));
  return BAR_T0 + i * step;
}

/** Global fade: in over 0 to 0.5 s, out over 39.5 to 40 s. */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, 39.5, 40));
}

/** Axis spine progress 0..1 (draws bottom to top 0.2 to 2.6 s; storyboard 1.0 to 3.4, pulled for the blank check). */
export function axisProgress(t) {
  needT(t);
  return easeOut(seg(t, 0.2, 2.6));
}

/**
 * Every cue at t for a figure with n bars. All values 0..1. The scale note rides on the bars (lesson 2: a note
 * that qualifies the bars is up whenever a bar is): its dim and ink copies sum to the largest bar alpha, and the
 * ink copy takes over in beat 05 (storyboard: "scale note fades in 35.0 to 35.8").
 */
export function cueState(t, n) {
  needT(t);
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s2-11 cueState: n must be a non-negative integer, got ${String(n)}`);
  const m = master(t);
  const bars = [];
  const grow = [];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const a = barStart(i, n);
    bars.push(m * seg(t, a, a + 0.15));
    grow.push(seg(t, a, a + BAR_GROW));
    rows.push(m * seg(t, a + BAR_GROW - 0.4, a + BAR_GROW));
  }
  const scaleBase = Math.max(0, ...bars);
  const ink = seg(t, 35.0, 35.8);
  return {
    axis: axisProgress(t),
    axisAlpha: m * seg(t, 0.2, 0.5),
    title: m * seg(t, 1.6, 2.6),
    lowBracket: seg(t, 9.0, 10.2),
    lowBracketAlpha: m * seg(t, 9.0, 9.2),
    zero: m * seg(t, 10.4, 11.0),
    hatch: m * seg(t, 11.2, 12.2),
    gate: m * seg(t, 12.2, 12.8),
    axisGateDim: m * seg(t, 0.2, 0.5) * (1 - seg(t, 12.2, 12.8)),
    upBracket: seg(t, 17.4, 18.6),
    upBracketAlpha: m * seg(t, 17.4, 17.6),
    upZero: m * seg(t, 18.6, 19.0),      // a zero-count band above the gate (none today): row only, no bar
    bars,
    grow,
    rows,
    scaleDim: scaleBase * (1 - ink),
    scaleInk: scaleBase * ink,
    cum: seg(t, 22.4, 23.6),
    cumAlpha: m * seg(t, 22.4, 22.6),
    cumLabel: m * seg(t, 23.6, 24.0),
    tagLate: m * seg(t, TAG_LATE_IN, TAG_LATE_IN + 0.4),
    tagEarly: m * seg(t, 26.4, 27.6),   // "carries the effect" stays in beat 04 with the late-bar dim
    lateDim: 1 - 0.4 * seg(t, 26.4, 27.6),
  };
}
