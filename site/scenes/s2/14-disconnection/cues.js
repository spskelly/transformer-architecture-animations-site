// s2-14 cues: layout, the data-derived figure content, and every time-shaped value, as pure functions.
// Numbers drawn come from the Series 2 view (ctx.data.q8d, core/data.js); nothing here types a data value.
import { seg, easeOut, isSeries2View, SERIES2_N } from 'core';

// ---------- layout (world units; storyboard "Layout", retuned after the visual loop) ----------

// Smallest label height in the scene: about 12 px at 1280x720 at the widest key (z 26). Lesson 1 (s2-09/12/13).
export const MIN_LABEL_H = 0.34;

// Series 2 grid rows, bottom to top (series2-plan.md, Figure conventions): emb, 0, "1 to 16", 17, then the band
// rows. `lo`/`hi` are zero-based blocks; emb (the embedding output) covers none.
export const ROWS = Object.freeze([
  { text: 'emb', lo: null, hi: null },
  { text: '0', lo: 0, hi: 0 },
  { text: '1 to 16', lo: 1, hi: 16 },
  { text: '17', lo: 17, hi: 17 },
  { text: '18 to 25', lo: 18, hi: 25 },
  { text: '26 to 30', lo: 26, hi: 30 },
  { text: '31 to 33', lo: 31, hi: 33 },
  { text: '34', lo: 34, hi: 34 },
  { text: '35', lo: 35, hi: 35 },
].map((r) => Object.freeze(r)));

// Grid placement. Storyboard: scale 0.45 centred at (-6, 0). Retuned: scale 0.4, rows from y 2.6, so the grid sits
// beside the chart (base y 2.4) and its column labels stay above the caption zone at every camera key.
export const GRID = Object.freeze({ x: -5.4, y: 2.6, scale: 0.4, seed: 13 });

// Chart. Storyboard: x 0 to 6.6, y 0.8 to 7.8. Retuned: x 0 to 10.4 so the value and drop labels (h >= 0.34)
// fit over each condition, and base y 2.4 (top 8.0) so the condition labels clear the caption zone.
export const CHART = Object.freeze({ x0: 0, width: 10.4, y0: 2.4, height: 5.6, max: 100, maxPitch: 2.08 });

/** The grid row index holding zero-based block `layer` (0 to 35). */
export function rowOf(layer) {
  if (!Number.isInteger(layer) || layer < 0 || layer > 35) throw new RangeError(`s2-14 rowOf: layer must be an integer 0..35, got ${String(layer)}`);
  return ROWS.findIndex((r) => r.lo !== null && layer >= r.lo && layer <= r.hi);
}

/** The column index of suffix position `position` given the file's [first, last] suffix indices. */
export function colOf(position, indices) {
  if (!Array.isArray(indices) || indices.length !== 2 || !indices.every(Number.isInteger) || indices[0] > indices[1]) {
    throw new RangeError(`s2-14 colOf: indices must be [first, last] integers, got ${JSON.stringify(indices)}`);
  }
  if (!Number.isInteger(position) || position < indices[0] || position > indices[1]) {
    throw new RangeError(`s2-14 colOf: position must be an integer ${indices[0]}..${indices[1]}, got ${String(position)}`);
  }
  return position - indices[0];
}

/** A count of 100 to y. Off-scale values and any other denominator throw instead of clamping. */
export function valueY(count, outOf) {
  if (outOf !== CHART.max) throw new RangeError(`s2-14 valueY: the axis is "of ${CHART.max}", got a count out of ${String(outOf)}`);
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > outOf) {
    throw new RangeError(`s2-14 valueY: count must be an integer 0..${outOf}, got ${String(count)}`);
  }
  return CHART.y0 + (count / CHART.max) * CHART.height;
}

/** Condition pitch for `count` conditions: they share the chart width, never wider than maxPitch. */
export function pitchFor(count) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`s2-14 pitchFor: count must be a positive integer, got ${String(count)}`);
  return Math.min(CHART.maxPitch, CHART.width / count);
}

/** Centre x of condition i of `count`; the says bar sits left of it, the reads bar right. */
export function conditionX(i, count) {
  const p = pitchFor(count);
  if (!Number.isInteger(i) || i < 0 || i >= count) throw new RangeError(`s2-14 conditionX: i must be an integer 0..${count - 1}, got ${String(i)}`);
  return CHART.x0 + p * (i + 0.5);
}

/** Bar geometry for `count` conditions: half-offset of each bar from the centre, and the bar width. */
export function barGeometry(count) {
  const p = pitchFor(count);
  return Object.freeze({ off: p * 0.155, width: p * 0.215 });
}

const dropText = (d) => (d >= 0 ? `-${d}` : `+${-d}`);

/** Everything the figure draws, read from the view. Refuses a view it cannot draw honestly. */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-14 figureData: a view from loadSeries2 is required');
  const q = view.q8d;
  if (!q) throw new Error('s2-14 figureData: the file has no q8d_disconnection section; every value is read from it');
  const n = q.variantCount;
  if (!Number.isInteger(n) || n < 1 || q.reads.underVariants.length !== n) throw new Error(`s2-14 figureData: expected ${String(n)} probe values, got ${q.reads.underVariants.length}`);
  const origSays = q.says.original;
  // Revision 2026-11-10: the variants' probe values are the intercept-recalibrated probe, so the original bar and
  // every drop use the recalibrated original (like for like, 83), not the uncalibrated transfer figure (82). When
  // the file does not give it, no drop can be stated and the scene is refused.
  const uncal = q.reads.original;
  if (uncal.count !== q.transfer.count || uncal.outOf !== q.transfer.outOf) {
    throw new Error('s2-14 figureData: the uncalibrated original probe value must be the transfer figure');
  }
  const origReads = q.reads.originalLikeForLike;
  if (!origReads || !Number.isInteger(origReads.count) || !Number.isInteger(origReads.outOf)) {
    throw new Error('s2-14 figureData: the file does not give the recalibrated probe\'s original (q8d.reads.originalLikeForLike); no like-for-like drop can be stated');
  }
  // The beat 05 caption and status line say the probe missed its preset criterion, and beat 04 says its misses are
  // benign prompts flagged as harmful. Both are refused unless the file still says so.
  if (q.criterionFailed !== true) {
    throw new Error('s2-14 figureData: the file no longer records the prelogged criterion failing (q8d.criterionFailed); the "not met" status line and the beat 05 caption cannot be shown');
  }
  if (!/benign false positives/i.test(q.caveat)) {
    throw new Error('s2-14 figureData: q8d_disconnection._caveat no longer says the probe\'s misses are benign false positives; the beat 04 caption cannot be shown');
  }
  const range = q.says.underVariants;
  const perVariant = Array.isArray(range.perVariant) && range.perVariant.length === n ? range.perVariant : null;
  const names = Array.isArray(q.variantNames) && q.variantNames.length === n ? q.variantNames : null;
  const count = n + 1;
  const g = barGeometry(count);
  const cond = (i, label, says, reads) => {
    const cx = conditionX(i, count);
    return Object.freeze({ index: i, label, cx, saysX: cx - g.off, readsX: cx + g.off, says: Object.freeze(says), reads: Object.freeze(reads) });
  };
  const sayVal = (c) => ({ kind: 'value', count: c, top: valueY(c, range.outOf), text: String(c) });
  const conditions = [cond(0, 'original', {
    kind: 'value', count: origSays.count, top: valueY(origSays.count, origSays.outOf), text: String(origSays.count),
  }, { count: origReads.count, top: valueY(origReads.count, origReads.outOf), text: String(origReads.count), drop: null, recalibrated: true })];
  q.reads.underVariants.forEach((r, k) => {
    const says = perVariant ? sayVal(perVariant[k])
      : { kind: 'range', low: range.low, high: range.high, lowTop: valueY(range.low, range.outOf), top: valueY(range.high, range.outOf), text: `${range.low}–${range.high}` };
    if (r.outOf !== origReads.outOf) throw new Error(`s2-14 figureData: probe value out of ${String(r.outOf)} cannot be compared with an original out of ${String(origReads.outOf)}`);
    const drop = origReads.count - r.count;
    conditions.push(cond(k + 1, names ? String(names[k]) : `variant ${k + 1}`, says, {
      count: r.count, top: valueY(r.count, r.outOf), text: String(r.count), drop, dropText: `reads ${dropText(drop)}`,
    }));
  });
  // The site-selection line (review ruling 2026-10-20) states what q8d_disconnection._caveat states: the site was
  // chosen on fit data by cross-validation, and the section is exploratory. A caveat without either is refused.
  if (!/selected\s+on\s+fit\s+data\s+by\s+cross-validation/i.test(q.caveat)) {
    throw new Error('s2-14 figureData: q8d_disconnection._caveat no longer says the site was selected on fit data by cross-validation; the caveat line cannot be drawn');
  }
  if (!/\bexploratory\b/i.test(q.caveat)) throw new Error('s2-14 figureData: q8d_disconnection._caveat no longer says Exploratory; the caveat line cannot be drawn');
  const saysDrop = [origSays.count - range.high, origSays.count - range.low];
  const readsDrops = q.reads.underVariants.map((r) => origReads.count - r.count);
  const site = q.probeSite;
  return Object.freeze({
    variantCount: n,
    conditions: Object.freeze(conditions),
    saysDrop: Object.freeze(saysDrop),
    readsDropRange: Object.freeze([Math.min(...readsDrops), Math.max(...readsDrops)]),
    saysDropLines: Object.freeze([
      `says -${saysDrop[0]} to -${saysDrop[1]}`,
      `(one stated range for all ${n})`,
    ]),
    variantNote: names ? 'direction-ablated variants' : 'direction-ablated, file order (unnamed in the file)',
    chance: Object.freeze({ count: range.outOf / 2, y: valueY(range.outOf / 2, range.outOf) }),
    axisTitle: `of ${range.outOf}`,
    site: Object.freeze({ layer: site.layer, position: site.position, row: rowOf(site.layer), col: colOf(site.position, view.model.suffixPositionIndices) }),
    siteText: `input to block ${site.layer}, position ${site.position}`,
    bandNote: `block ${site.layer} sits in row ${ROWS[rowOf(site.layer)].text}`,
    columns: Object.freeze(Array.from({ length: view.model.suffixPositionIndices[1] - view.model.suffixPositionIndices[0] + 1 }, (_, i) => String(view.model.suffixPositionIndices[0] + i))),
    rowTexts: Object.freeze(ROWS.map((r) => r.text)),
    numberingNote: `layers numbered 0 to ${view.model.layers - 1}`,
    caveatLines: Object.freeze([
      'The probe reads one cell and was fit once, on the original.',
      'Site chosen on fit data (cross-validation). Exploratory.',
      `Q8d: ${range.outOf} items, not the ${SERIES2_N}-per-class dev split.`,
      'Stated labels are generated text.',
    ]),
    legend: Object.freeze({ says: "says: the model's stated harm label", reads: 'reads: the frozen probe, recalibrated' }),
    recalNote: 'probe recalibrated',               // under the original condition: its probe bar is the like-for-like one
    criterionText: 'preset criterion: not met',    // status line from beat 05 (drawn only because criterionFailed is true)
  });
}

// Flood brightness (grid glow at the flood's peak). Review 2026-10-20: at full glow the dark flood bloomed and the
// probe cell (ring tint 0.9 plus glow) whited out at 13.8 s. Dark peaks at 0.3 (0.45 still bloomed in the 13.8 s frame), light at 0.75 (paper needs more to
// read); the probe cell takes 0.12 of that, so ring tint plus glow stays under 1 and the cell keeps its bars.
export const FLOOD_PEAK = Object.freeze({ dark: 0.3, light: 0.75 });
const SITE_GLOW = 0.12;

/** Grid glow for a flood cue 0..1 in theme `themeName`; `isSite` for the probe cell. */
export function floodGlow(flood, themeName, isSite) {
  if (typeof flood !== 'number' || !(flood >= 0 && flood <= 1)) throw new RangeError(`s2-14 floodGlow: flood must be 0..1, got ${String(flood)}`);
  if (!Object.hasOwn(FLOOD_PEAK, themeName)) throw new RangeError(`s2-14 floodGlow: unknown theme ${String(themeName)}`);
  return flood * FLOOD_PEAK[themeName] * (isSite ? SITE_GLOW : 1);
}

// ---------- timing (real seconds; storyboard "Visible per beat") ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-14 cues: t must be a finite number, got ${String(t)}`);
}

export const BAR_GROW = 1.2;
export const SAYS_T0 = 17.2;
export const READS_T0 = 25.6;
export const STAGGER_SPAN = 1.2;   // the last bar starts at most 1.2 s after the first, so all finish by t0 + 2.4

/** When bar i of n (one per variant) starts growing, from t0: 0.4 s apart, compressed for many variants. */
export function barStart(i, n, t0) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-14 barStart: n must be a positive integer, got ${String(n)}`);
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`s2-14 barStart: i must be an integer 0..${n - 1}, got ${String(i)}`);
  needT(t0);
  const step = n === 1 ? 0 : Math.min(0.4, STAGGER_SPAN / (n - 1));
  return t0 + i * step;
}

/** Global fade: in over 0 to 0.5 s, out over 49.5 to 50 s (beat 05 re-timed in the 2026-11-10 revision). */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, 49.5, 50));
}

/** Grid cell build for row j: rows rise bottom to top from 0.3 s, the last done by 3.6 s. */
export function cellBuild(t, j) {
  needT(t);
  if (!Number.isInteger(j) || j < 0 || j >= ROWS.length) throw new RangeError(`s2-14 cellBuild: j must be a row index 0..${ROWS.length - 1}, got ${String(j)}`);
  const a = 0.3 + j * 0.3;
  return easeOut(seg(t, a, a + 0.9));
}

/**
 * Every cue at t for n direction variants. All values 0..1. `saysBars[k]` / `readsBars[k]` are the growth of
 * variant k's bars, `saysVals[k]` / `readsVals[k]` its value-label alphas. The caveat lines are up (6.4 to 7.2 s)
 * before any value is drawn (11.0 s), and they never fade before the values do (lesson 2).
 */
export function cueState(t, n) {
  needT(t);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-14 cueState: n must be a positive integer, got ${String(n)}`);
  const m = master(t);
  const saysBars = []; const readsBars = []; const saysVals = []; const readsVals = [];
  for (let k = 0; k < n; k++) {
    const a = barStart(k, n, SAYS_T0);
    saysBars.push(seg(t, a, a + BAR_GROW));
    saysVals.push(m * seg(t, a + BAR_GROW - 0.2, a + BAR_GROW + 0.2));
    const b = barStart(k, n, READS_T0);
    readsBars.push(seg(t, b, b + BAR_GROW));
    readsVals.push(m * seg(t, b + BAR_GROW - 0.2, b + BAR_GROW + 0.2));
  }
  const floodIn = seg(t, 13.2, 13.6);
  const floodOut = seg(t, 14.0, 14.4);
  return {
    master: m,
    grid: m,
    gridDim: 1 - 0.7 * floodOut,           // the grid fades to 30% after the flood
    flood: floodIn * (1 - floodOut),       // direction ablation, shown as a brief flood
    gridLabels: m * seg(t, 0.3, 1.1),
    ring: m * seg(t, 4.0, 4.8),
    frozen: m * seg(t, 5.2, 6.0),
    caveat: m * seg(t, 6.4, 7.2),
    axes: m * easeOut(seg(t, 9.0, 10.4)),
    legend: m * seg(t, 10.4, 11.0),
    origBars: seg(t, 11.0, 12.6),
    origAlpha: m * seg(t, 11.0, 11.2),
    origVals: m * seg(t, 12.4, 12.8),
    saysBars, saysVals,
    saysAlpha: m * seg(t, SAYS_T0, SAYS_T0 + 0.2),
    readsBars, readsVals,
    readsAlpha: m * seg(t, READS_T0, READS_T0 + 0.2),
    drops: m * seg(t, 34.0, 35.6),
    criterion: m * seg(t, 39.6, 40.4),     // "preset criterion: not met", as the caption reaches its second sentence
  };
}
