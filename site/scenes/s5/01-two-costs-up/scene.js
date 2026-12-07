import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q = F.qwen3_4b;

export const interactive = {
  modelBadge: `${Q.name} · Series 1 dense baseline`,
  inspectorTitle: 'Dense baseline: every neuron, once, one stream',
  inspectorNote: 'F1.1, F1.2 · Qwen3-4B (Series 1)',
  controls: [
    {
      id: 'colIdx',
      type: 'range',
      label: 'Inspect token column',
      min: 1,
      max: 7,
      step: 1,
      defaultValue: 5,
      format: (v) => `col ${v}`,
    },
  ],
  beats: [
    {
      shortTitle: 'The grid, again',
      stat: `${Q.name} · ${Q.layers} layers · ${Q.hiddenSize.toLocaleString()} numbers / cell`,
      rig: {
        camPos: [-9, -2.6, 30], camTarget: [0, -0.6, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0, attentionOpacity: 0, streamPulse: 0,
      },
    },
    {
      shortTitle: 'Every neuron',
      stat: `illustrative: real count ${Q.mlpNeuronsPerLayer.toLocaleString()} per layer`,
      rig: {
        camPos: [-1, 0.8, 19], camTarget: [1, 1.0, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.25, focusRow: 5, focusCol: 4,
        streamPulse: 0.2,
      },
    },
    {
      shortTitle: 'Once',
      stat: `${Q.layers} layers, once each · ${Q.mlpNeuronsTotal.toLocaleString()} neurons`,
      rig: {
        camPos: [-9, -2.4, 30], camTarget: [0, -0.5, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.12, focusCol: 4, streamPulse: 0.95,
      },
    },
    {
      shortTitle: 'One stream',
      stat: 'One residual stream per column',
      rig: {
        camPos: [-3, -0.6, 23], camTarget: [-1.2, 0.2, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.2, focusCol: 4, streamPulse: 1,
      },
    },
    {
      shortTitle: 'Three things',
      stat: 'Every neuron · Once · One stream',
      rig: {
        camPos: [-9, -2.4, 30], camTarget: [0, -0.5, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.08, focusCol: 4, streamPulse: 0.75,
      },
    },
    {
      shortTitle: 'The question',
      stat: 'Next: s5-02 · what if a word did not use every neuron?',
      rig: {
        camPos: [-9, -2.4, 30], camTarget: [0, -0.5, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.05, focusCol: 4, streamPulse: 0.65,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx >= 1) return { focusCol: values.colIdx - 1 };
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    host.append(kpiRow([
      { label: 'MLP neurons / layer', value: Q.mlpNeuronsPerLayer.toLocaleString(), sub: '100% run for every token', tone: 'accent' },
      { label: 'Layers run / token', value: `${Q.layers} × 1`, sub: 'each layer runs once', tone: 'attn' },
      { label: 'Total neurons / token', value: Q.mlpNeuronsTotal.toLocaleString(), sub: '36 × 9,728 (F1.2)', tone: '' },
      { label: 'Streams per column', value: '1', sub: `${Q.hiddenSize.toLocaleString()} numbers wide`, tone: '' },
    ]));

    // Dense cell neuron field (every dot lit) + three pillars changed in Series 5
    const svg = svgEl('svg', { viewBox: '0 0 560 112', class: 'insp-svg', role: 'img', 'aria-label': 'Dense neuron grid and three Series 5 axes' });
    svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' }, `ONE MLP CELL (COL ${values.colIdx}) · ILLUSTRATIVE: REAL COUNT 9,728 PER LAYER`));
    svg.append(svgEl('rect', { x: 0, y: 20, width: 176, height: 84, rx: 5, fill: 'var(--bg)', stroke: 'var(--line)' }));
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 14; c += 1) {
        svg.append(svgEl('circle', {
          cx: 12 + c * 11.7,
          cy: 30 + r * 12.5,
          r: 3.1,
          fill: 'var(--flow)',
          'fill-opacity': beatIndex === 1 ? 0.96 : 0.72,
        }));
      }
    }

    const pillars = [
      { idx: 1, title: '1 · EVERY NEURON', desc: 'All 9,728 run per token', next: 's5-02 to s5-04: experts & tables' },
      { idx: 2, title: '2 · ONCE', desc: '36 layers climbed once', next: 's5-07 & s5-08: loops & multi-token' },
      { idx: 3, title: '3 · ONE STREAM', desc: '1 residual vector per column', next: 's5-05 & s5-06: lanes & depth arcs' },
    ];
    pillars.forEach((p, i) => {
      const y = 20 + i * 29;
      const active = beatIndex === p.idx || beatIndex >= 4;
      svg.append(svgEl('rect', {
        x: 192, y, width: 368, height: 24, rx: 4,
        fill: 'var(--bg)',
        stroke: active ? 'var(--flow)' : 'var(--line)',
        'stroke-width': active ? 1.4 : 1,
      }));
      svg.append(svgEl('text', { x: 202, y: y + 15.5, fill: active ? 'var(--ink)' : 'var(--dim)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, p.title));
      svg.append(svgEl('text', { x: 332, y: y + 15.5, fill: 'var(--ink2)', 'font-size': 10.5 }, beatIndex >= 4 ? p.next : p.desc));
    });
    host.append(svg);

    host.append(noteText('Dense Qwen3-4B baseline only (no newer model is introduced yet). Every neuron dot is lit because dense MLPs run all 9,728 neurons for every token.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
