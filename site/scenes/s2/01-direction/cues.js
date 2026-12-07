// s2-01 cues: layout, the illustrative barcode values, the figure's data, and every time-shaped value, as pure
// functions. Kept apart from scene.js so they can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - every cue checks t first (a NaN that slips through draws a broken frame, not an error);
//   - layout data is frozen; numbers drawn come from the data view (figureData), never typed here.
import { seg, easeIO, easeOut, isSeries2View, SERIES2_ROWS, series2RowOfLayer } from 'core';

/** Bars per illustrative barcode: a stand-in for the 2,560 numbers of one cell (the real count is drawn from the data). */
export const BARS = 16;

/** The two stacks (storyboard: x = -5 and x = 1, 8 cells each, seeds 21 and 22). Cell i = 0 is the top one. */
export const STACK = Object.freeze({ n: 8, dy: 0.78, yMid: 1.3, buildStep: 0.2, buildDur: 0.4 });
export const SIDES = Object.freeze({
  harmful: Object.freeze({ x: -5, seed: 21, t0: 1.0 }),
  harmless: Object.freeze({ x: 1, seed: 22, t0: 2.8 }),
});
/** The part both sets share (it cancels in the difference). Seed 20 is this scene's own (the storyboard names 21, 22). */
export const SHARED_SEED = 20;
/** Bars where the harmful set differs on average: what survives the subtraction. Illustrative. */
export const SIGNAL = Object.freeze([[2, 0.45], [5, -0.4], [6, 0.42], [11, -0.45], [13, 0.4]].map((p) => Object.freeze(p)));
export const AMP = Object.freeze({ shared: 0.4, noise: 0.12 });

/** Means sit at y = 0 under their stacks; the difference forms at x = 5 and lifts in beat 03. */
export const MEAN_Y = 0;
export const DIFF = Object.freeze({ x: 5, y: 0, liftY: 1.0 });
export const GLYPH = Object.freeze({ minusX: -2, equalsX: 3 });

/** Beat 03 sketch (storyboard: muted 2D sketch around x = 4, y = 3.5): two dot clouds and the arrow between centroids. */
export const SKETCH = Object.freeze({
  harmless: Object.freeze([1.6, 3.3]), harmful: Object.freeze([6.0, 4.6]), radius: 0.62, dots: 14, seeds: Object.freeze([24, 25]),
});

/** Beat 04: the shared Series 2 grid (core) and a local inset that opens the band row holding the direction sites. */
export const GRID = Object.freeze({ columns: 3, origin: Object.freeze([-4, -2]), scale: 0.5, seed: 26 });
export const INSET = Object.freeze({ axisX: 1.9, slot: 0.62, tick: 0.12, bracketX: 2.35, labelX: 2.75, labelGap: 0.5, pad: 0.3 });

/** Smallest label height anywhere in the scene (lesson 1); pixel size is tested separately at every hold. */
export const MIN_LABEL_H = 0.34;

export const T = Object.freeze({
  fadeIn: [0, 0.5], fadeOut: [37.5, 38],
  merge: [9.6, 11.8], meanIn: [11.8, 12.4], minus: [12.8, 13.2], diffIn: [13.2, 13.6], morph: [14.0, 15.6],
  lift: [18.8, 20.0], clouds: [20.4, 21.2], arrow: [21.6, 23.2],
  beat3Out: [18.4, 19.2], beat4Out: [27.2, 27.8],
  grid: [28.0, 29.6], band: [29.6, 30.2], inset: [29.8, 30.4], bracket: [30.0, 31.0], markers: [30.8, 31.6],
});

/**
 * The beat 01 hold (narrative rewrite, 2026-11-11). T and every cue run on story time, the original 38 s timeline.
 * The scene plays it on a 43 s clock: at the end of beat 01 (story 8.8 s) the frame holds still for 5 s so the plain
 * track can state the series question, then the story resumes 5 s late. storyT maps real time to story time.
 */
export const OPEN_HOLD = Object.freeze({ at: 8.8, len: 5 });

const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

/** Story time for real time t: t up to the hold, held through it, then t minus the hold. Refuses negative t. */
export function storyT(t) {
  needT(t);
  if (t < 0) throw new RangeError(`s2-01 storyT: t must be >= 0, got ${t}`);
  if (t <= OPEN_HOLD.at) return t;
  if (t <= OPEN_HOLD.at + OPEN_HOLD.len) return OPEN_HOLD.at;
  return t - OPEN_HOLD.len;
}

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-01 cues: t must be a finite number, got ${String(t)}`);
}

/** Integer with thousands commas: 2560 -> "2,560". Refuses anything that is not a non-negative integer. */
export function intText(v) {
  if (!isInt(v) || v < 0) throw new RangeError(`intText: expected a non-negative integer, got ${String(v)}`);
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** y of stack cell i (0 = top) of n cells. */
export function stackY(i, n = STACK.n) {
  if (!isInt(n) || n < 1) throw new RangeError(`stackY: n must be a positive integer, got ${String(n)}`);
  if (!isInt(i) || i < 0 || i >= n) throw new RangeError(`stackY: i must be an integer 0..${n - 1}, got ${String(i)}`);
  return STACK.yMid + ((n - 1) / 2 - i) * STACK.dy;
}

/**
 * The illustrative values: n cells per side of BARS values each, harmful = shared + SIGNAL + noise, harmless =
 * shared + noise; the means are the true averages of those cells and the difference is harmful mean minus
 * harmless mean, so the shared part cancels exactly and the noise averages down. rngFactory is ctx.rng.
 */
export function barcodeData(rngFactory, n = STACK.n) {
  if (typeof rngFactory !== 'function') throw new TypeError('barcodeData: rngFactory must be the seeded rng factory');
  if (!isInt(n) || n < 1) throw new RangeError(`barcodeData: n must be a positive integer (a mean of no cells is undefined), got ${String(n)}`);
  const rs = rngFactory(SHARED_SEED);
  const shared = Array.from({ length: BARS }, () => (rs() * 2 - 1) * AMP.shared);
  const signal = new Array(BARS).fill(0);
  for (const [k, v] of SIGNAL) signal[k] = v;
  const side = (seed, withSignal) => {
    const r = rngFactory(seed);
    return Array.from({ length: n }, () => shared.map((s, k) => s + (withSignal ? signal[k] : 0) + (r() * 2 - 1) * AMP.noise));
  };
  const harmful = side(SIDES.harmful.seed, true);
  const harmless = side(SIDES.harmless.seed, false);
  const mean = (cells) => Array.from({ length: BARS }, (_, k) => cells.reduce((a, c) => a + c[k], 0) / cells.length);
  const means = { harmful: mean(harmful), harmless: mean(harmless) };
  const diff = means.harmful.map((v, k) => v - means.harmless[k]);
  for (const v of [...harmful.flat(), ...harmless.flat(), ...diff]) {
    if (!Number.isFinite(v) || Math.abs(v) > 1) throw new RangeError(`barcodeData: value ${v} outside -1..1`);
  }
  return { n, shared, signal, harmful, harmless, means, diff };
}

/** Start of the sentence that holds text[idx]: a full stop, white space, then a capital ("KL 0.0635" does not split). */
function sentenceStart(text, idx) {
  let start = 0;
  for (const m of text.matchAll(/\.\s+(?=[A-Z])/g)) {
    if (m.index >= idx) break;
    start = m.index + m[0].length;
  }
  return start;
}

/**
 * Parse the direction sites from layer_indexing.direction_extraction_layers. Two kinds, both from the file's words:
 *   - a derivation, named in brackets right after the site: "Layer 21 position -9 (Q5c full-suffix, exploratory)",
 *     "layer 19 position -7 (confirmatory step 4 selected direction)";
 *   - an arm's own direction, named earlier in the same sentence: "The direction pos-7 arm (...) uses an independent
 *     fixed-position direction at layer 20 position -7". Its pos-N must agree with the position it sits at.
 * A site with neither name is refused (a marker with no label says nothing).
 */
export function parseSites(text) {
  if (typeof text !== 'string') throw new TypeError('parseSites: text must be a string');
  const out = [];
  for (const m of text.matchAll(/layer (\d+) position (-?\d+)(?: \(([^)]+)\))?/gi)) {
    const layer = Number(m[1]);
    const position = Number(m[2]);
    series2RowOfLayer(layer);                // zero-based 0..35 or RangeError
    if (!(position < 0)) throw new RangeError(`parseSites: position must be negative (from the end), got ${position}`);
    if (m[3] !== undefined) {
      const name = m[3].trim();
      const confirmatory = /confirmatory/i.test(name);
      const short = confirmatory ? (name.match(/confirmatory step \d+/i) || [name])[0] : name.split(/[\s,]+/)[0];
      out.push(Object.freeze({ kind: 'derivation', layer, position, name, confirmatory, text: `${layer}, position ${position}: ${short}${confirmatory ? '' : ', exploratory'}` }));
      continue;
    }
    const arms = [...text.slice(sentenceStart(text, m.index), m.index).matchAll(/\bpos-(\d+) arm\b/gi)];
    if (arms.length !== 1) throw new RangeError(`parseSites: layer ${layer} position ${position} is named by neither a bracket nor one arm in its sentence`);
    if (Number(arms[0][1]) !== -position) throw new RangeError(`parseSites: the ${arms[0][0]} is given a direction at position ${position}`);
    const name = arms[0][0].toLowerCase();
    out.push(Object.freeze({ kind: 'arm', layer, position, name, confirmatory: false, text: `${layer}, ${name}` }));
  }
  out.sort((a, b) => a.layer - b.layer || b.position - a.position);
  for (let i = 1; i < out.length; i++) {
    if (out[i].layer === out[i - 1].layer && out[i].position === out[i - 1].position) throw new RangeError(`parseSites: duplicate site layer ${out[i].layer} position ${out[i].position}`);
  }
  return out;
}

/** Push label ys apart to at least `gap`, keeping order and the group centred where it was. */
export function spreadYs(ys, gap) {
  if (!Array.isArray(ys) || !ys.every((y) => typeof y === 'number' && Number.isFinite(y))) throw new RangeError('spreadYs: ys must be finite numbers');
  if (!(gap > 0)) throw new RangeError('spreadYs: gap must be positive');
  if (ys.length === 0) return [];
  const out = ys.slice();
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap);
  const shift = (ys.reduce((a, b) => a + b, 0) - out.reduce((a, b) => a + b, 0)) / ys.length;
  return out.map((y) => y + shift);
}

/**
 * What beat 03 and beat 04 draw, from the data view. Refuses what it cannot draw honestly: no layer_indexing, fewer
 * than two derivations (a region is not one layer), sites in different drawn rows (one bracket in one band row), or
 * an arm's own direction outside the region the derivations span (the bracket and the caption would not cover it).
 * The region is the span of the derivations only; an arm's direction is a muted marker inside it.
 */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-01 figureData: needs the Series 2 view from loadSeries2');
  const li = view.layerIndexing;
  if (!li) throw new RangeError('s2-01 figureData: the file has no layer_indexing section (direction sites and numbering)');
  const sites = parseSites(li.directionExtractionLayers);
  const derivations = sites.filter((s) => s.kind === 'derivation');
  if (derivations.length < 2) throw new RangeError(`s2-01 figureData: a region needs at least two derivations, the file names ${derivations.length}`);
  const key = series2RowOfLayer(sites[0].layer);
  for (const s of sites) {
    if (series2RowOfLayer(s.layer) !== key) throw new RangeError(`s2-01 figureData: sites span rows (${key} and ${series2RowOfLayer(s.layer)}); one bracket cannot sit inside one band row`);
  }
  const row = SERIES2_ROWS.find((r) => r.key === key);
  if (!row.band) throw new RangeError(`s2-01 figureData: the sites sit in row ${row.label}, not a band row`);
  const lo = derivations[0].layer;
  const hi = Math.max(...derivations.map((s) => s.layer));
  if (lo === hi) throw new RangeError('s2-01 figureData: every derivation landed on one layer; the storyboard draws a region');
  for (const s of sites) {
    if (s.layer < lo || s.layer > hi) throw new RangeError(`s2-01 figureData: the ${s.name} direction at layer ${s.layer} is outside the region ${lo} to ${hi}`);
  }
  return Object.freeze({
    widthText: `${intText(view.model.residualWidth)} numbers`,
    residualWidth: view.model.residualWidth,
    sites: Object.freeze(sites),
    derivations: derivations.length,
    rowKey: key, rowLabel: row.label, rowLo: row.lo, rowHi: row.hi,
    lo, hi,
    regionText: `region: layers ${lo} to ${hi}`,
    numberingText: `layers numbered ${li.firstLayer} to ${li.lastLayer}`,
  });
}

/** Inset slot geometry around the band row's centre y: lower edge of `layer`, and its centre. */
export function insetSlot(layer, fig, rowY) {
  if (!isInt(layer) || layer < fig.rowLo || layer > fig.rowHi + 1) throw new RangeError(`insetSlot: layer must be an integer ${fig.rowLo}..${fig.rowHi + 1}, got ${String(layer)}`);
  if (typeof rowY !== 'number' || !Number.isFinite(rowY)) throw new RangeError('insetSlot: rowY must be finite');
  const n = fig.rowHi - fig.rowLo + 1;
  const lo = rowY - (n * INSET.slot) / 2 + (layer - fig.rowLo) * INSET.slot;
  return { lo, mid: lo + INSET.slot / 2 };
}

export function master(t) {
  needT(t);
  return seg(t, ...T.fadeIn) * (1 - seg(t, ...T.fadeOut));
}

/** Build-in of stack cell i (top first), harmful stack before harmless: 1.0 to 4.6 s for 8 cells. */
export function cellStart(side, i, n = STACK.n) {
  if (!Object.hasOwn(SIDES, side)) throw new RangeError(`cellStart: unknown side ${String(side)}`);
  stackY(i, n);
  const step = n > 1 ? Math.min(STACK.buildStep, (8 - 1) * STACK.buildStep / (n - 1)) : 0;
  return SIDES[side].t0 + i * step;
}

/**
 * Every cue at t, each 0..1 (master fade included). `n` cells per stack, `sites` direction markers.
 * cells.harmful[i], cells.harmless[i]: stack cell opacity; merge: 0..1 slide-and-average; markers[i].
 */
export function cueState(t, n = STACK.n, sites = 2) {
  needT(t);
  if (!isInt(n) || n < 1) throw new RangeError(`cueState: n must be a positive integer, got ${String(n)}`);
  if (!isInt(sites) || sites < 0) throw new RangeError(`cueState: sites must be a non-negative integer, got ${String(sites)}`);
  const m = master(t);
  const out3 = 1 - seg(t, ...T.beat3Out);
  const out4 = 1 - seg(t, ...T.beat4Out);
  const stackOut = 1 - seg(t, ...T.meanIn);
  const cells = {};
  for (const side of Object.keys(SIDES)) {
    cells[side] = Array.from({ length: n }, (_, i) => {
      const a = cellStart(side, i, n);
      return m * easeOut(seg(t, a, a + STACK.buildDur)) * stackOut;
    });
  }
  const meanDim = 1 - 0.6 * seg(t, ...T.beat3Out);
  const mean = m * seg(t, ...T.meanIn) * meanDim * out4;
  const diff = m * seg(t, ...T.diffIn) * out4;
  const cellMax = Math.max(0, ...cells.harmful, ...cells.harmless);
  const clouds = m * seg(t, ...T.clouds) * out4;
  const arrowA = m * seg(t, T.arrow[0], T.arrow[0] + 0.2) * out4;
  const markerSpan = T.markers[1] - T.markers[0] - 0.6;
  const markers = Array.from({ length: sites }, (_, i) => {
    const a = T.markers[0] + (sites > 1 ? (i * markerSpan) / (sites - 1) : 0);
    return m * seg(t, a, a + 0.6);
  });
  return {
    cells,
    merge: easeIO(seg(t, ...T.merge)),
    labelHarmful: m * seg(t, 0.3, 0.75) * (1 - seg(t, 9.6, 10.4)),
    labelHarmless: m * seg(t, 0.3, 0.75) * (1 - seg(t, 9.6, 10.4)),
    mean,
    meanLabels: m * seg(t, 12.0, 12.6) * meanDim * out4,
    minus: m * seg(t, ...T.minus) * out3,
    equals: m * seg(t, T.diffIn[0], T.diffIn[1]) * out3,
    diff,
    morph: easeIO(seg(t, ...T.morph)),
    glow: m * seg(t, 15.6, 16.2) * out4,
    diffLabel: m * seg(t, 15.6, 16.2) * (1 - seg(t, 18.4, 19.0)),
    lift: easeIO(seg(t, ...T.lift)),
    widthLabel: m * seg(t, 20.0, 20.6) * out4,
    connector: m * seg(t, 20.0, 20.6) * out4,
    clouds,
    cloudLabels: m * seg(t, 20.8, 21.4) * out4,
    arrow: arrowA,
    arrowProgress: seg(t, ...T.arrow),
    arrowLabel: m * seg(t, 23.0, 23.6) * out4,
    // Caveats ride on what they qualify (lesson 2): never below the most opaque barcode or sketch element.
    illustrative: Math.max(cellMax, mean, diff, m * seg(t, 0.3, 0.75) * (1 - seg(t, 9.6, 10.4))),
    sketchTag: Math.max(clouds, arrowA),
    grid: m * easeOut(seg(t, ...T.grid)),
    numbering: m * seg(t, 28.8, 29.6),
    band: m * seg(t, ...T.band),
    inset: m * seg(t, ...T.inset),
    bracket: m * seg(t, T.bracket[0], T.bracket[0] + 0.2),
    bracketProgress: seg(t, ...T.bracket),
    regionLabel: m * seg(t, 30.8, 31.4),
    markers,
  };
}
