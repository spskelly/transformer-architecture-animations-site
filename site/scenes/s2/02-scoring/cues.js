// s2-02 cues: layout, figure data (from ctx.data only) and every time-shaped value, as pure functions of t in
// real seconds. Kept apart from scene.js so it can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - every cue checks t first (a NaN that slips through draws a broken frame, not an error);
//   - no number from the storyboard is typed here: counts come from view.model through figureData.
import { seg, easeIO, easeOut, isSeries2View } from 'core';

const WHO = 's2-02 cues';

/** Smallest label height in world units (lesson 1: about 12 px at 1280x720 at the beat-05 camera). */
export const MIN_LABEL_H = 0.34;

/**
 * Beat 01 slab (local, NEEDS-CORE.md item 1): the first SHOW_LO and last SHOW_HI layers are drawn as one band
 * of mlp_neurons_per_layer points each; the layers between are one elided band that draws no points and says
 * how many layers it stands for. Row labels are zero-based.
 */
export const SLAB = Object.freeze({
  showLo: 4, showHi: 4, x: 0, width: 10, bandH: 0.5, pitch: 0.9, y0: -2.2,
  cols: 304, rowsPerBand: 32,               // 304 x 32 = 9,728 point slots per band; checked against the data
  // labelH 0.6 (was 0.42): the glyph em is 44/72 of the sprite, so 0.42 gave about 9 px text at the 7.2 s hold
  // (review round 1, 2026-10-20). 0.6 gives about 13 px.
  pointSize: 0.045, labelH: 0.6, labelGap: 0.3,
});
// x 11.4 (was 9.6) so the wider unit labels and the layer note clear the slab's right edge (x 5).
export const COUNTER = Object.freeze({ x: 11.4, y: 2.6, h: 0.8, pitch: 0.5, unitH: 0.66, unitY: [-0.85, -1.5, -2.3] });
export const STEP_T0 = 1.0;                 // slab fills bottom to top, 1.0 to 5.0 s (storyboard)
export const STEP_END = 5.0;
export const STEP_DUR = 0.6;

/** Beats 02 and 03: one neuron pulled out (illustrative choice) and its two factor bars, illustrative lengths. */
export const NEURON = Object.freeze({ x: -3, y: 1, radius: 0.2, fromLayer: 'top-1', fromCol: 0.62, labelH: 0.46, noteH: 0.44, labelY: -0.66, noteY: -1.22 });
export const BARS = Object.freeze({
  x0: -1.8, max: 4, thickness: 0.32, labelH: 0.38,
  fires: Object.freeze({ y: 3.6, value: 0.85 }),   // illustrative fractions of `max`, never data
  writes: Object.freeze({ y: 2.1, value: 0.65 }),
  score: Object.freeze({ y: 0.6 }),
  glyphX: -1.55, glyphH: 0.5, tagY: 4.55,
});

/** Beat 04: gate and value chips, then the double-negative case with a cross. */
export const CHIPS = Object.freeze({
  y: 3.1, w: 1.9, h: 0.8, gateX: -0.6, timesX: 0.75, valueX: 2.1, signY: 2.05, signW: 1.3, signH: 0.66, signTextH: 0.44,
  // The cross is a compact X mark beside the case text (review round 1: the strike over the text hid it).
  // crossW is one arm's length; crossGap is the space between the text's right end and the mark.
  textH: 0.42, caseX: 1.2, caseY: 0.75, caseH: 0.46, dropY: -0.1, dropH: 0.46, crossW: 0.8, crossT: 0.07, crossGap: 0.5,
});

/** Beat 05: the rank strip (x -7 to 7, y -1) and the magnifier on its top end. */
// Label heights 0.48 (were 0.38 to 0.42): about 13 px glyph em at the 38.6 s hold (review round 1, 2026-10-20).
export const STRIP = Object.freeze({ x0: -7, length: 14, y: -1, thickness: 0.3, labelH: 0.48 });
export const MAG = Object.freeze({ cx: -3.6, cy: 3.4, r: 2.1, factor: 50, windowOfTop: 3, barH: 0.42, labelH: 0.48, noteH: 0.48 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}

/** Integer with thousands commas; refuses anything that is not a non-negative integer. */
export function intText(v) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new RangeError(`${WHO}: intText needs a non-negative integer, got ${String(v)}`);
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Bottom-to-top slab steps for `layers`: drawn single layers and at most one elided band. */
export function slabSteps(layers, perLayer) {
  if (!Number.isInteger(layers) || layers < 1) throw new RangeError(`${WHO}: layers must be a positive integer, got ${String(layers)}`);
  if (!Number.isInteger(perLayer) || perLayer < 1) throw new RangeError(`${WHO}: perLayer must be a positive integer, got ${String(perLayer)}`);
  const { showLo, showHi } = SLAB;
  const steps = [];
  if (layers <= showLo + showHi + 1) {
    for (let L = 0; L < layers; L++) steps.push({ lo: L, hi: L, layers: 1, elided: false, count: perLayer, label: String(L) });
  } else {
    for (let L = 0; L < showLo; L++) steps.push({ lo: L, hi: L, layers: 1, elided: false, count: perLayer, label: String(L) });
    const lo = showLo, hi = layers - showHi - 1, n = hi - lo + 1;
    steps.push({ lo, hi, layers: n, elided: true, count: n * perLayer, label: `${lo} to ${hi}`, note: `${n} more layers, not drawn` });
    for (let L = layers - showHi; L < layers; L++) steps.push({ lo: L, hi: L, layers: 1, elided: false, count: perLayer, label: String(L) });
  }
  return Object.freeze(steps.map((s) => Object.freeze(s)));
}

/** Row centre y of slab step s. */
export const slabRowY = (s) => SLAB.y0 + s * SLAB.pitch;

/**
 * Everything the figure draws that comes from the file, checked before anything is built. Throws on a view
 * that is not the loader's, or counts that cannot be drawn honestly (per-layer count that does not fit the
 * band's point slots, a selected set larger than a tenth of the field: the strip slice would stop being thin).
 */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError(`${WHO}: figureData needs the Series 2 view from loadSeries2`);
  const m = view.model;
  const { layers, mlpNeuronsPerLayer: perLayer, mlpNeuronsTotal: total, selectedSetSize: k, selectedFractionOfMlp: fraction } = m;
  if (perLayer > SLAB.cols * SLAB.rowsPerBand) throw new RangeError(`${WHO}: ${perLayer} neurons per layer do not fit ${SLAB.cols * SLAB.rowsPerBand} point slots`);
  if (total !== layers * perLayer) throw new RangeError(`${WHO}: total ${total} is not layers x per layer`);
  if (!(k >= 1 && k * 10 <= total)) throw new RangeError(`${WHO}: selected set ${k} of ${total} is not sparse enough to draw as a slice of the strip`);
  const steps = slabSteps(layers, perLayer);
  const topWidth = STRIP.length * k / total;                     // the true share of the strip
  const windowRanks = MAG.windowOfTop * k;
  const windowWidth = STRIP.length * windowRanks / total;
  const oneIn = Math.round(total / k);
  const pctText = `${(fraction * 100).toFixed(2)}%`;
  return Object.freeze({
    layers, perLayer, total, k, fraction, steps,
    totalText: intText(total),
    perLayerText: `${intText(perLayer)} per layer`,
    unitText: 'MLP neurons',
    layerNote: `layers numbered 0 to ${layers - 1}`,
    topWidth, windowRanks, windowWidth,
    innerWidth: windowWidth * MAG.factor,
    innerTopWidth: topWidth * MAG.factor,
    topText: `top ${intText(k)}`,
    restText: `ranks ${intText(k + 1)} to ${intText(windowRanks)}`,
    enlargedText: `enlarged ${MAG.factor}x`,
    sparsityLines: Object.freeze([`${intText(k)} of ${intText(total)}:`, `about 1 in ${oneIn}, ${pctText}`]),
    stripText: `all ${intText(total)} neurons in score order`,
    rankFirst: 'rank 1: highest score',
    rankLast: `rank ${intText(total)}`,
    oneIn, pctText,
  });
}

/** The illustrative bar lengths (world units); the score is the product of the two factors. */
export function barLengths() {
  return Object.freeze({
    fires: BARS.max * BARS.fires.value,
    writes: BARS.max * BARS.writes.value,
    score: BARS.max * BARS.fires.value * BARS.writes.value,
  });
}

/** Start time of slab step s of n: evenly spaced so the last finishes at STEP_END. */
export function stepStart(s, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`${WHO}: step count must be a positive integer, got ${String(n)}`);
  if (!Number.isInteger(s) || s < 0 || s >= n) throw new RangeError(`${WHO}: step must be an integer in 0..${n - 1}, got ${String(s)}`);
  const gap = n === 1 ? 0 : (STEP_END - STEP_T0 - STEP_DUR) / (n - 1);
  return STEP_T0 + gap * s;
}

/** Fill fraction of step s (0 to 1), eased. */
export function stepFill(t, s, n) {
  needT(t);
  const a = stepStart(s, n);
  return easeIO(seg(t, a, a + STEP_DUR));
}

/** Points drawn in step s: none in the elided band. */
export function bandDrawn(t, steps, s) {
  const f = stepFill(t, s, steps.length);
  return steps[s].elided ? 0 : Math.round(steps[s].count * f);
}

/** The counter: every step's count times its fill, so it ends at exactly the file's total. */
export function counterValue(t, steps) {
  needT(t);
  if (!Array.isArray(steps) || steps.length === 0) throw new RangeError(`${WHO}: steps must be a non-empty array`);
  let v = 0;
  for (let s = 0; s < steps.length; s++) v += Math.round(steps[s].count * stepFill(t, s, steps.length));
  return v;
}

/** Opening fade and closing fade (0.5 s each). */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, 39.5, 40));
}

/** Every opacity and progress of the frame at t. `nSteps` is the slab's step count. */
export function cueState(t, nSteps) {
  needT(t);
  if (!Number.isInteger(nSteps) || nSteps < 1) throw new RangeError(`${WHO}: nSteps must be a positive integer, got ${String(nSteps)}`);
  const m = master(t);
  const slabText = (1 - seg(t, 8.0, 8.6)) * m;
  const steps = Array.from({ length: nSteps }, (_, s) => {
    return { fill: stepFill(t, s, nSteps), label: seg(t, 0.3 + 0.03 * s, 0.7 + 0.03 * s) * slabText };
  });
  const barsAlpha = seg(t, 9.8, 10.0) * (1 - seg(t, 23.6, 24.2)) * m;
  const beat4End = (1 - seg(t, 31.2, 31.8)) * m;
  const mag = easeOut(seg(t, 34.0, 35.6));
  const stripAlpha = seg(t, 31.8, 32.0) * m;
  return {
    m,
    steps,
    slab: seg(t, 0.8, 1.0) * (1 - 0.85 * seg(t, 8.0, 8.6)) * (1 - seg(t, 9.4, 10.0)) * m,
    layerNote: seg(t, 0.5, 0.9) * slabText,
    counter: seg(t, 0.4, 0.8) * slabText,
    neuron: seg(t, 8.2, 8.4) * beat4End,
    lift: seg(t, 8.2, 9.4),
    neuronLabel: seg(t, 9.2, 9.8) * beat4End,
    // The illustrative tag is up whenever any bar is (it rises with the group, before bar 1 starts).
    tag: barsAlpha,
    fires: barsAlpha * seg(t, 10.0, 10.2),
    firesP: seg(t, 10.0, 12.0),
    times: barsAlpha * seg(t, 15.8, 16.2),
    writes: barsAlpha * seg(t, 16.0, 16.2),
    writesP: seg(t, 16.0, 18.0),
    equals: barsAlpha * seg(t, 19.0, 19.2),
    score: barsAlpha * seg(t, 19.0, 19.2),
    scoreP: seg(t, 19.0, 21.0),
    gate: seg(t, 24.4, 24.8) * beat4End,
    value: seg(t, 25.2, 25.6) * beat4End,
    chipTimes: seg(t, 24.8, 25.2) * beat4End,
    opens: seg(t, 24.4, 25.0) * beat4End,
    signs: seg(t, 25.6, 26.0) * beat4End,
    case: seg(t, 26.4, 26.8) * beat4End,
    cross: easeOut(seg(t, 27.0, 28.0)),
    crossAlpha: seg(t, 27.0, 27.2) * beat4End,
    dropped: seg(t, 27.8, 28.4) * beat4End,
    strip: stripAlpha,
    stripP: seg(t, 32.0, 33.6),
    top: seg(t, 33.6, 33.8) * m,
    stripLabels: seg(t, 33.2, 33.8) * m,
    mag,
    magAlpha: seg(t, 34.0, 34.4) * m,
    inner: seg(t, 34.6, 35.6),
    // The enlargement note rides the ring, so the magnified slice never shows without it.
    enlarged: seg(t, 34.0, 34.4) * m,
    topLabel: seg(t, 35.2, 35.6) * m,
    sparsity: seg(t, 35.2, 35.6) * m,
  };
}
