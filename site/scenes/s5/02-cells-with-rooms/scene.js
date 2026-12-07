import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q = F.qwen3_4b;
const FN = F.qwen38_flash_next;
const TOKENS = ['The', 'cat', 'sat', 'on', 'the', 'mat', '.'];

// Deterministic illustrative slot pick for a given token index & layer (16 drawn slots).
function pickIllustrativeSlots(tokIdx, layerIdx, count) {
  const picked = new Set();
  for (let i = 0; i < count; i += 1) {
    picked.add(((tokIdx * 5 + layerIdx * 3 + i * 7) % 16 + 16) % 16);
  }
  return picked;
}

export const interactive = {
  modelBadge: `${FN.name} (2026) · Mixture of Experts`,
  inspectorTitle: 'Sparse MLP routing vs. total loaded parameters',
  inspectorNote: 'F10.2, F10.7, F10.8, F10.16 · illustrative 16 slots = 512 experts',
  controls: [
    {
      id: 'tokIdx',
      type: 'range',
      label: 'Inspect token',
      min: 0,
      max: 6,
      step: 1,
      defaultValue: 3,
      format: (v) => `"${TOKENS[v]}"`,
    },
    {
      id: 'layerIdx',
      type: 'range',
      label: 'Layer row',
      min: 1,
      max: 9,
      step: 1,
      defaultValue: 6,
      format: (v) => `L${v}`,
    },
  ],
  beats: [
    {
      shortTitle: 'Back to the neurons',
      stat: `${Q.name}: all ${Q.mlpNeuronsPerLayer.toLocaleString()} MLP neurons / layer`,
      rig: {
        camPos: [5.5, 0.2, 22], camTarget: [2.2, 0, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.1, focusCol: 5, streamPulse: 0.55,
      },
    },
    {
      shortTitle: 'Split into experts',
      stat: 'illustrative: real ratio 10 of 512',
      rig: {
        camPos: [2.2, 0.5, 15.5], camTarget: [1.5, 0.4, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.35, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 0.2, moeActiveCount: 2,
      },
    },
    {
      shortTitle: 'A router picks',
      stat: 'illustrative: real ratio 10 of 512',
      rig: {
        camPos: [1.2, 1.4, 16.5], camTarget: [1.5, 0.6, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.35, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 1, moeRouter: 1, moeActiveCount: 2,
      },
    },
    {
      shortTitle: 'Different rooms',
      stat: 'illustrative: real ratio 10 of 512 · illustrative routing',
      rig: {
        camPos: [-3, 1.0, 25], camTarget: [0, 0.4, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.15,
        moeSplit: 1, moeActive: 1, moeRouter: 0, moeActiveCount: 2,
      },
    },
    {
      shortTitle: 'Fewer neurons / word',
      stat: 'illustrative: real ratio 10 of 512 · 2.1% active',
      rig: {
        camPos: [-1, 0.6, 22], camTarget: [0.5, 1.0, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.45,
        moeSplit: 1, moeActive: 0.85, moeActiveCount: 2,
      },
    },
    {
      shortTitle: 'All stays loaded',
      stat: 'illustrative: real ratio 10 of 512 · 125B stored, ~6B active',
      rig: {
        camPos: [0, 1.0, 26], camTarget: [0, 0.4, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.2, focusCol: 3,
        moeSplit: 1, moeActive: 0.9, moeMemoryGhost: 1, moeActiveCount: 2,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx >= 1) {
      return { focusCol: values.tokIdx, focusRow: values.layerIdx };
    }
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    host.append(kpiRow([
      { label: 'Experts / layer', value: `${FN.numExperts} + ${FN.sharedExperts}`, sub: `${FN.expertIntermediate} neurons each + 1 shared`, tone: 'attn' },
      { label: 'Active per token', value: `${FN.routedExpertsPerTok} + ${FN.sharedExperts}`, sub: `${FN.activeNeuronsPerLayer.toLocaleString()} of ${FN.expertNeuronsPerLayer.toLocaleString()} (~2.1%)`, tone: 'accent' },
      { label: 'Stored parameters', value: `${FN.paramsB} B`, sub: 'all experts stay in memory', tone: '' },
      { label: 'Active parameters', value: `~${FN.activeParamsB} B`, sub: 'paper figure per token', tone: 'accent' },
    ]));

    // Illustrative 16-slot cell diagram + shared slot
    const picked = pickIllustrativeSlots(values.tokIdx, values.layerIdx, 2);
    const svg = svgEl('svg', { viewBox: '0 0 560 76', class: 'insp-svg', role: 'img', 'aria-label': 'Illustrative 16 expert slots plus one always-active shared expert' });
    svg.append(svgEl('text', { x: 0, y: 11, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
      `TOKEN "${TOKENS[values.tokIdx]}" AT LAYER ${values.layerIdx} · ILLUSTRATIVE: REAL RATIO 10 OF 512`));
    const slotW = 31;
    for (let s = 0; s < 16; s += 1) {
      const lit = beatIndex >= 2 && picked.has(s);
      const x = s * (slotW + 4);
      svg.append(svgEl('rect', {
        x, y: 18, width: slotW, height: 32, rx: 3,
        fill: lit ? 'var(--flow)' : 'var(--bg)',
        'fill-opacity': lit ? 0.9 : (beatIndex === 5 ? 0.65 : 1),
        stroke: lit ? 'var(--flow)' : (beatIndex === 5 ? 'var(--ink2)' : 'var(--line)'),
        'stroke-dasharray': beatIndex === 5 && !lit ? '2 2' : null,
      }));
      svg.append(svgEl('text', {
        x: x + slotW / 2, y: 38, 'text-anchor': 'middle',
        fill: lit ? 'var(--bg)' : 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)',
      }, String(s + 1)));
    }
    svg.append(svgEl('rect', {
      x: 0, y: 55, width: 556, height: 17, rx: 3,
      fill: 'var(--attn)', 'fill-opacity': beatIndex >= 1 ? 0.85 : 0.25,
    }));
    svg.append(svgEl('text', {
      x: 278, y: 67, 'text-anchor': 'middle',
      fill: 'var(--bg)', 'font-size': 10, 'font-family': 'var(--mono)',
    }, 'SHARED EXPERT (ALWAYS RUNS · 640 NEURONS)'));
    host.append(svg);

    // To-scale bar chart from zero (beat 05 numbers)
    host.append(barChart({
      title: 'MLP NEURONS PER LAYER — TO SCALE FROM ZERO (F10.16, F1.2)',
      maxValue: FN.expertNeuronsPerLayer,
      bars: [
        { label: 'Flash-Next available', value: FN.expertNeuronsPerLayer, valueText: '328,320', color: 'var(--dim)', outline: true },
        { label: 'Flash-Next used / token', value: FN.activeNeuronsPerLayer, valueText: '7,040 (~2.1%)', color: 'var(--flow)' },
        { label: 'Qwen3-4B dense used', value: Q.mlpNeuronsPerLayer, valueText: '9,728 (100%)', color: 'var(--ink2)' },
      ],
    }));

    host.append(noteText('Illustrative: 16 slots stand in for 512 experts (real ratio 10 of 512). Experts are unlabeled weight blocks, not human topic specialists.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
