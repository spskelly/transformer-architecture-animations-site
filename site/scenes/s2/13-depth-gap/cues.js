// s2-13 cues: layout, the data-derived figure content, and every time-shaped value, as pure functions.
// Numbers drawn come from the Series 2 view (ctx.data, core/data.js); nothing here types a data value.
import { seg, easeOut, isSeries2View, depthGap } from 'core';
import meta from './meta.js';

// the fade-out ends on the last frame; read from meta so a re-timed scene cannot leave it behind.
export const DURATION = meta.duration;
export const FADE = 0.5;

// ---------- the owner's depth gap, read from the file ----------
//
// Owner answers 2026-10-20 item 2 (binding): "Harm is linearly decodable in the input to block 1; the shallowest
// selected neuron is in block 18; seventeen decoder blocks sit between them." That statement is the file's
// `layer_indexing` section (since the 10:54 viz-data); core depthGap(view).statement gives { blocks,
// firstDecodableBlock, shallowestSelectedBlock } read from it. The file's probe sample has no key 1, so the
// block-1 anchor comes only from the statement. Until 10:54 the section was missing and this file typed 1 and 17.

/** The statement's first decodable block; throws when the file has no layer_indexing to read it from. */
function statementOf(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-13: a view from loadSeries2 is required');
  const { statement } = depthGap(view);
  if (!statement) throw new Error('s2-13: the file has no layer_indexing statement; the gap and its block-1 anchor are read from it');
  return statement;
}

/** The gap in blocks: the data anchor minus the statement's anchor (18 - 1), refused unless it equals the stated gap. */
export function gapBlocks(view) {
  const st = statementOf(view);
  const { minSelectedLayer } = depthGap(view);
  if (!Number.isInteger(minSelectedLayer)) throw new Error('s2-13 gapBlocks: the file has no selected neuron layer');
  const gap = minSelectedLayer - st.firstDecodableBlock;
  if (gap !== st.blocks) {
    throw new Error(`s2-13 gapBlocks: data gives ${minSelectedLayer} - ${st.firstDecodableBlock} = ${gap}, but layer_indexing states ${st.blocks}; recheck before drawing`);
  }
  return gap;
}

// ---------- layout (world units; storyboard "Layout") ----------

// labelHeight 0.42 (was 0.32, about 9 px at 1280x720; fix round 1). At that size a label two slots from the gate
// touches the gate label, so labels within GATE_CLEAR blocks of the gate are dropped (20 today).
export const AXIS = Object.freeze({ x: 0, y0: 0.8, length: 7, tick: 0.1, labelHeight: 0.42, labelEvery: 5 });
export const GATE_CLEAR = 2;
// Smallest label height in the scene (world units): about 13 px at 1280x720 at the widest key (z 24). Fix round 1.
export const MIN_LABEL_H = 0.34;
export const PROBE = Object.freeze({ x0: -6.5, length: 5.5, min: 0.5, max: 1, tickY: 0.45, ticks: Object.freeze([0.5, 0.75, 1]) });
// Storyboard puts the column at x 1.0 to 6.0; moved 0.8 right so the "17 blocks" label (h 0.36, fix round 1) fits
// between the spine and the column with a clear gap.
export const NEURONS = Object.freeze({ x0: 1.8, x1: 6.8 });
// beat 05 words over the two panels (revision 2026-11-10): what each panel measures. never "gate", and never
// "recognition" as a place: readable does not mean used.
export const WORDS = Object.freeze({ probe: 'harm readable (probe)', neurons: 'selected neurons' });

/** Lower edge of slot L (L = layers gives the top edge). Probe values sit here; neurons sit inside the slot. */
export function slotLo(L, layers) {
  if (!Number.isInteger(layers) || layers < 1) throw new RangeError(`s2-13 slotLo: layers must be a positive integer, got ${String(layers)}`);
  if (!Number.isInteger(L) || L < 0 || L > layers) throw new RangeError(`s2-13 slotLo: L must be an integer 0..${layers}, got ${String(L)}`);
  return AXIS.y0 + (L * AXIS.length) / layers;
}

/** Probe accuracy to x: chance (0.5) at -6.5, 1.0 at -1.0. Off-scale values throw instead of clamping. */
export function probeX(acc) {
  if (typeof acc !== 'number' || !Number.isFinite(acc) || acc < PROBE.min || acc > PROBE.max) {
    throw new RangeError(`s2-13 probeX: accuracy must be within [${PROBE.min}, ${PROBE.max}], got ${String(acc)}`);
  }
  return PROBE.x0 + ((acc - PROBE.min) / (PROBE.max - PROBE.min)) * PROBE.length;
}

/** Three decimals, as stored; refuses a value the file stores more finely (the scene never re-rounds). */
export function accuracyText(acc) {
  const s = acc.toFixed(3);
  if (Number(s) !== acc) throw new RangeError(`s2-13 accuracyText: ${acc} has more than three decimals; show it as stored`);
  return s;
}

/** Integer with thousands commas, locale independent: 350208 -> "350,208". */
export function intText(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s2-13 intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Everything the figure draws, read from the view. Refuses a view it cannot draw honestly. */
export function figureData(view) {
  const gap = gapBlocks(view);
  const anchor = statementOf(view).firstDecodableBlock;
  const { model, probe, depth } = view;
  const layers = model.layers;
  const gate = depth.minSelectedLayer;
  const earlyMax = Math.max(-1, ...probe.cvSample.filter((p) => p.lexical).map((p) => p.layer));
  const points = probe.cvSample.map((p) => Object.freeze({
    layer: p.layer,
    accuracy: p.accuracy,
    x: probeX(p.accuracy),
    y: slotLo(p.layer, layers),
    text: p.layer === 0 ? `${accuracyText(p.accuracy)} embedding output` : accuracyText(p.accuracy),
    early: p.layer <= earlyMax,
    lexical: p.lexical === true,
  }));
  const below = depth.bands.filter((b) => b.hi < gate).reduce((a, b) => a + b.count, 0);
  const atOrAbove = depth.cumulativeAtOrAbove.find((c) => c.layer === gate);
  if (!atOrAbove) throw new Error(`s2-13 figureData: no cumulative_at_or_above entry for block ${gate}`);
  const sel = model.selectedSetSize;
  return Object.freeze({
    layers,
    gate,
    gap,
    anchor,
    points: Object.freeze(points),
    ringAnchor: !probe.cvSample.some((p) => p.layer === anchor),
    axisTitle: `block (layers numbered 0 to ${layers - 1})`,
    sampleNote: `${points.length} sampled ${points.length === 1 ? 'block' : 'blocks'}; others not shown`,
    belowText: `${below} of ${sel}`,
    aboveText: `${atOrAbove.count} of ${sel}`,
    sparsityText: `${sel} of ${intText(model.mlpNeuronsTotal)} neurons: about 1 in ${Math.round(model.mlpNeuronsTotal / sel)}`,
    sparsityLines: Object.freeze([`${sel} of ${intText(model.mlpNeuronsTotal)} neurons:`, `about 1 in ${Math.round(model.mlpNeuronsTotal / sel)}`]),
    gapText: `${gap} blocks`,
    gateText: String(gate),
    axisLabels: Object.freeze(Array.from({ length: layers }, (_, L) => L).filter((L) => (L % AXIS.labelEvery === 0 || L === layers - 1) && Math.abs(L - gate) > GATE_CLEAR)),
  });
}

// ---------- timing (real seconds; storyboard "Visible per beat") ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-13 cues: t must be a finite number, got ${String(t)}`);
}

export const PROBE_T0 = 10.0;
export const PROBE_LAST = 13.5;
export const DOT_FADE = 0.3;

/** When probe dot i of n appears: 0.5 s apart from 10.0 s, compressed so the last never starts after 13.5 s. */
export function dotStart(i, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-13 dotStart: n must be a positive integer, got ${String(n)}`);
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`s2-13 dotStart: i must be an integer 0..${n - 1}, got ${String(i)}`);
  const step = n === 1 ? 0 : Math.min(0.5, (PROBE_LAST - PROBE_T0) / (n - 1));
  return PROBE_T0 + i * step;
}

/** Global fade: in over 0 to 0.5 s, out over the last 0.5 s (45.5 to 46 s). */
export function master(t) {
  needT(t);
  return seg(t, 0, FADE) * (1 - seg(t, DURATION - FADE, DURATION));
}

/**
 * Every cue at t for a figure with n probe dots, `lexical` listing the dot indices the loader flags as lexical.
 * All values 0..1. The caveats ride on the values (fix round 1, 2026-10-20: the 0.990 at block 2 showed from
 * 10.5 s with no caveat until 17.6 s): `caveat` (the optimistic tag) is the largest dot alpha, `lexical` the
 * largest lexical-dot alpha, so neither can ever be fainter than a value it qualifies.
 */
export function cueState(t, n, lexical = []) {
  needT(t);
  if (!Array.isArray(lexical) || lexical.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) {
    throw new RangeError(`s2-13 cueState: lexical must list dot indices 0..${n - 1}, got ${JSON.stringify(lexical)}`);
  }
  const m = master(t);
  const dots = [];
  for (let i = 0; i < n; i++) { const a = dotStart(i, n); dots.push(m * seg(t, a, a + DOT_FADE)); }
  const panels = m * seg(t, 0.5, 2.0);
  const emptyIn = seg(t, 26.0, 26.8);
  const empty = m * emptyIn;
  const aboveIn = seg(t, 27.0, 27.2);
  const bracketAlpha = m * aboveIn;
  return {
    // Storyboard: axis 1.0 to 3.4 s, panels 3.4 to 5.0 s. Pulled earlier (axis 0.2 to 1.6, panels 0.5 to 2.0) so
    // the beat-01 start (0.8 s) passes the contract's blank check; the order (axis first) is kept.
    axis: m * easeOut(seg(t, 0.2, 1.6)),
    panels,
    // Slot-line stretches under "0 of 500" / "500 of 500" fade out as each label fades in (review minor).
    slotUnderBelow: panels * (1 - emptyIn),
    slotUnderAbove: panels * (1 - aboveIn),
    scale: m * seg(t, 9.0, 9.8),
    dots,
    ring: m * seg(t, 14.0, 14.4),
    caveat: Math.max(0, ...dots),
    lexical: Math.max(0, ...lexical.map((i) => dots[i])),
    emph: m * seg(t, 17.6, 18.8),       // beat 03: muted rings on the early dots (the tags are already up)
    empty,
    bracket: seg(t, 27.0, 29.0),
    bracketAlpha,
    gate: m * seg(t, 29.0, 29.4),
    axisGateDim: m * easeOut(seg(t, 0.2, 1.6)) * (1 - seg(t, 29.0, 29.4)),
    sparsity: m * seg(t, 29.4, 30.4),
    gap: seg(t, 34.4, 36.2),
    gapAlpha: m * seg(t, 34.4, 34.6),
    gapLabel: m * seg(t, 36.4, 36.8),
    words: m * seg(t, 37.0, 38.0),
  };
}
