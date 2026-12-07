import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const K3 = F.kimi_k3;

export const interactive = {
  modelBadge: `${K3.name} (2026) · Attention Residuals`,
  inspectorTitle: 'Attention over depth: plain sum vs. Block AttnRes',
  inspectorNote: 'F11.6, F11.16, F11.17, F12.1–F12.7 · rows drawn are a few of 93 layers',
  controls: [
    {
      id: 'sublayer',
      type: 'pills',
      label: 'Inspect step',
      defaultValue: 'attn',
      options: [
        { value: 'attn', label: 'Attention sublayer query' },
        { value: 'mlp', label: 'Neuron (MLP) sublayer query' },
      ],
    },
    {
      id: 'blockIdx',
      type: 'range',
      label: 'Current depth (layer)',
      min: 13,
      max: 93,
      step: 12,
      defaultValue: 85,
      format: (v) => `L${v} of ${K3.layers}`,
    },
  ],
  beats: [
    {
      shortTitle: 'The plain sum',
      stat: 'rows drawn are a few of 93 layers · equal weight 1 per earlier output',
      rig: {
        camPos: [-5, 0, 22], camTarget: [-2.0, 0, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.35, focusCol: 3, streamPulse: 1,
        depthArcs: 0, depthBlocks: 0,
      },
    },
    {
      shortTitle: 'A mix, not a sum',
      stat: 'illustrative: weights are learned; up to 9 sources',
      rig: {
        camPos: [-4, 0, 17.5], camTarget: [-1.8, 0.2, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3, streamPulse: 0.2,
        depthArcs: 1, depthBlocks: 0,
      },
    },
    {
      shortTitle: 'Attention, turned down',
      stat: 'illustrative: weights are learned; up to 9 sources · across → down',
      rig: {
        camPos: [-4, 0.3, 18], camTarget: [-1.6, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.42, focusCol: 3, attentionRow: 8,
        attentionOpacity: 0.35, attentionMode: 'dense', focusQueryCol: 3,
        depthArcs: 1, depthBlocks: 0.2,
      },
    },
    {
      shortTitle: 'Not every layer',
      stat: 'illustrative: weights are learned; up to 9 sources · 12-layer blocks',
      rig: {
        camPos: [-3.2, 0.6, 19], camTarget: [-1.8, 0.2, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3,
        depthArcs: 1, depthBlocks: 1,
      },
    },
    {
      shortTitle: 'A question per step',
      stat: 'illustrative: weights are learned; up to 9 sources · 187 queries',
      rig: {
        camPos: [-4, 2.2, 15.5], camTarget: [-1.8, 2.0, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.48, focusCol: 3, focusRow: 9,
        depthArcs: 1, depthBlocks: 1,
      },
    },
    {
      shortTitle: 'The reported cost',
      stat: 'illustrative: weights are learned; up to 9 sources · paper: <4% train, <2% infer',
      rig: {
        camPos: [-3.2, 0.2, 20], camTarget: [-1.8, 0.2, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.4, focusCol: 3,
        depthArcs: 1, depthBlocks: 1,
      },
    },
  ],
  renderInspector(host, { beatIndex, values }) {
    const completedBlocks = Math.floor((values.blockIdx - 1) / K3.attnResBlockSize);
    const activeSources = Math.min(K3.attnResMaxSources, 1 + completedBlocks + 1); // emb + earlier 12-layer blocks + current running sum
    const isPlain = beatIndex === 0;

    host.append(kpiRow([
      { label: 'Max mixed sources', value: `≤ ${K3.attnResMaxSources}`, sub: 'emb + 12-layer blocks + current', tone: 'attn' },
      { label: `Sources at L${values.blockIdx}`, value: `${activeSources}`, sub: `${completedBlocks} completed 12-layer blocks`, tone: 'accent' },
      { label: 'Learned queries', value: `${K3.attnResQueries}`, sub: '93 × 2 sublayers + 1 output', tone: '' },
      { label: 'Paper-reported cost', value: `<${K3.attnResTrainOverheadMaxPct}% / <${K3.attnResInferLatencyMaxPct}%`, sub: 'train overhead / infer latency', tone: '' },
    ]));

    // 2D source mix diagram: Plain equal weights (1, 1, 1, ...) vs Block AttnRes (learned uneven weights across <= 9 sources)
    const svg = svgEl('svg', { viewBox: '0 0 560 118', class: 'insp-svg', role: 'img', 'aria-label': 'Plain residual sum vs Block Attention Residuals over up to 9 sources' });
    svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
      isPlain
        ? 'STANDARD RESIDUAL STREAM: EQUAL WEIGHT 1 ON EVERY EARLIER LAYER'
        : `BLOCK ATTNRES (${values.sublayer === 'attn' ? 'ATTENTION' : 'NEURON'} SUBLAYER) · ILLUSTRATIVE: WEIGHTS ARE LEARNED; UP TO 9 SOURCES`));

    const labels = ['emb', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'cur'];
    const attnWeights = [0.22, 0.08, 0.14, 0.05, 0.11, 0.06, 0.18, 0.04, 0.12];
    const mlpWeights = [0.09, 0.19, 0.06, 0.15, 0.07, 0.16, 0.05, 0.11, 0.12];
    const weights = values.sublayer === 'attn' ? attnWeights : mlpWeights;
    const barW = 50;

    for (let i = 0; i < 9; i += 1) {
      const x = 10 + i * (barW + 11);
      const present = i === 0 || i <= completedBlocks || i === 8;
      const h = isPlain ? 48 : (present ? Math.max(8, weights[i] * 210) : 0);
      svg.append(svgEl('rect', {
        x, y: 22, width: barW, height: 64, rx: 3,
        fill: 'var(--bg)', stroke: 'var(--line)', 'stroke-dasharray': present ? null : '2 2',
      }));
      if (present) {
        svg.append(svgEl('rect', {
          x: x + 3, y: 84 - h, width: barW - 6, height: h, rx: 2,
          fill: isPlain ? 'var(--flow)' : 'var(--attn)', 'fill-opacity': isPlain ? 0.72 : 0.85,
        }));
      }
      svg.append(svgEl('text', {
        x: x + barW / 2, y: 100, 'text-anchor': 'middle',
        fill: present ? 'var(--ink)' : 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)',
      }, labels[i]));
      if (isPlain) {
        svg.append(svgEl('text', {
          x: x + barW / 2, y: 112, 'text-anchor': 'middle',
          fill: 'var(--dim)', 'font-size': 9, 'font-family': 'var(--mono)',
        }, 'w = 1'));
      }
    }
    if (!isPlain) {
      svg.append(svgEl('text', { x: 10, y: 113, fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)' },
        'Each B1..B7 is a 12-layer block sum (never 12 sublayers). Heights illustrative; no raw weight numbers claimed.'));
    }
    host.append(svg);

    host.append(noteText('Paper reports (F12.4, F12.6): queries initialize at zero; <4% end-to-end training overhead with pipeline parallelism and <2% inference latency on typical workloads.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
