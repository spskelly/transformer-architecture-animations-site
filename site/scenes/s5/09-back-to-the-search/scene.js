import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q = F.qwen3_4b;

const QUESTIONS = [
  {
    beat: 3,
    model: 'Qwen3.8-Flash-Next (2026)',
    title: 'A neuron that may not run',
    fact: '10 routed experts of 512 + 1 shared',
    question: 'Which neurons count as active when most experts never run on a token?',
  },
  {
    beat: 4,
    model: 'Qwen3.8-27B (2026)',
    title: 'A row with no arcs',
    fact: '48 of 64 layers keep a running state',
    question: 'Where would a search look when a layer has no attention pattern to inspect?',
  },
  {
    beat: 5,
    model: 'SenseNova-Loop-9B (2026)',
    title: 'One layer, two depths',
    fact: '24 layers run twice (56 executions)',
    question: 'Which activation does "neuron i in layer L" name across two passes?',
  },
  {
    beat: 6,
    model: 'Kimi K3 (2026)',
    title: 'A mix, not a stream',
    fact: 'Up to 9 learned mixed sources',
    question: 'What is "the residual stream" at a layer when inputs are softmax-mixed?',
  },
];

export const interactive = {
  modelBadge: 'Series 4 & 5 recap → Series 2 handoff',
  inspectorTitle: 'Across & Up recap, open questions, and the plain grid',
  inspectorNote: 'F17.1–F17.3 · no experiments claimed on newer models',
  beats: [
    {
      shortTitle: 'Across (Series 4)',
      stat: 'Series 4: thinner & shared caches, windows, chosen keys, running state',
      rig: {
        camPos: [0, 0.6, 29], camTarget: [0, 0.3, 0], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 1, gridDim: 0.15, cacheVisible: 0.75, cacheScale: 0.45,
        stateBars: 0.85, attentionOpacity: 0.75, attentionMode: 'sparse', attentionRow: 8,
      },
    },
    {
      shortTitle: 'Up (Series 5)',
      stat: 'Series 5: experts, tables, lanes, depth arcs, looped rows',
      rig: {
        camPos: [0, 0.6, 29], camTarget: [0, 0.3, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.15, moeSplit: 0.9, moeActive: 0.9,
        lookupTable: 0.65, depthArcs: 0.8,
      },
    },
    {
      shortTitle: 'Questions, not findings',
      stat: 'questions, not tested',
      rig: {
        camPos: [0, 0.5, 30], camTarget: [0, 0.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.55,
      },
    },
    {
      shortTitle: 'Neuron may not run',
      stat: 'questions, not tested · illustrative: ten of 512',
      rig: {
        camPos: [-3.5, 1.2, 20], camTarget: [-1.5, 0.8, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.42, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 0.9, moeMemoryGhost: 0.8, moeActiveCount: 2,
      },
    },
    {
      shortTitle: 'Row with no arcs',
      stat: 'questions, not tested · 48 of 64 state rows',
      rig: {
        camPos: [2.5, 1.0, 21], camTarget: [0.5, 0.6, 0], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 1, gridDim: 0.4, focusRow: 6,
        stateBars: 1, attentionOpacity: 0,
      },
    },
    {
      shortTitle: 'One layer, two depths',
      stat: 'questions, not tested · looped rows 5–28',
      rig: {
        camPos: [-4.5, 0, 22], camTarget: [-1.8, 0, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.42, focusCol: 3, loopBand: 1,
      },
    },
    {
      shortTitle: 'A mix, not a stream',
      stat: 'questions, not tested · up to 9 depth sources',
      rig: {
        camPos: [-3.5, 0.2, 19], camTarget: [-1.8, 0.2, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3, depthArcs: 1, depthBlocks: 1,
      },
    },
    {
      shortTitle: 'The plain grid',
      stat: `${Q.name} · dense baseline where Series 2 searched`,
      rig: {
        camPos: [-9, -2.6, 30], camTarget: [0, -0.6, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0, focusCol: 4,
        attentionRow: 7, attentionOpacity: 0.7, attentionMode: 'dense',
        streamPulse: 0.9,
      },
    },
  ],
  renderInspector(host, { beatIndex }) {
    const inQuestions = beatIndex >= 2 && beatIndex <= 6;

    if (beatIndex <= 1) {
      // Recap of Across (Series 4) and Up (Series 5)
      const svg = svgEl('svg', { viewBox: '0 0 560 116', class: 'insp-svg', role: 'img', 'aria-label': 'Series 4 Across and Series 5 Up design recap' });
      const drawCol = (x0, heading, items, highlight) => {
        svg.append(svgEl('rect', {
          x: x0, y: 4, width: 272, height: 108, rx: 5,
          fill: 'var(--bg)', stroke: highlight ? 'var(--flow)' : 'var(--line)', 'stroke-width': highlight ? 1.5 : 1,
        }));
        svg.append(svgEl('text', { x: x0 + 12, y: 22, fill: highlight ? 'var(--flow)' : 'var(--dim)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, heading));
        items.forEach((txt, i) => {
          svg.append(svgEl('text', { x: x0 + 12, y: 42 + i * 15, fill: 'var(--ink2)', 'font-size': 10.5 }, `• ${txt}`));
        });
      };
      drawCol(0, 'SERIES 4 · ACROSS (ROWS)', [
        'Thinner caches (MLA)',
        'Shared caches across layers',
        'Sliding windows + full rows',
        'Chosen keys (sparse attention)',
        'Linear layers with running state',
      ], beatIndex === 0);
      drawCol(288, 'SERIES 5 · UP (CELLS & COLUMNS)', [
        'Routed experts & LatentMoE',
        'External lookup tables',
        'Multi-lane columns (mHC / Gated)',
        'Attention over depth (AttnRes)',
        'Looped rows & multi-token prediction',
      ], beatIndex === 1);
      host.append(svg);
    } else if (inQuestions) {
      // Open interpretability questions (strictly marked untested)
      const svg = svgEl('svg', { viewBox: '0 0 560 132', class: 'insp-svg', role: 'img', 'aria-label': 'Four untested interpretability questions' });
      svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--attn)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, 'QUESTIONS, NOT TESTED — NO EXPERIMENTS CLAIMED ON THESE MODELS'));
      QUESTIONS.forEach((q, i) => {
        const active = beatIndex === q.beat;
        const y = 22 + i * 27;
        svg.append(svgEl('rect', {
          x: 0, y, width: 560, height: 23, rx: 4,
          fill: 'var(--bg)', stroke: active ? 'var(--attn)' : 'var(--line)', 'stroke-width': active ? 1.5 : 1,
        }));
        svg.append(svgEl('text', { x: 10, y: y + 15, fill: active ? 'var(--attn)' : 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' }, `? ${q.title.toUpperCase()}`));
        svg.append(svgEl('text', { x: 186, y: y + 15, fill: active ? 'var(--ink)' : 'var(--ink2)', 'font-size': 10 }, `${q.model} · ${q.fact}`));
      });
      host.append(svg);

      const curQ = QUESTIONS.find((q) => q.beat === beatIndex);
      if (curQ) {
        host.append(kpiRow([
          { label: 'Model', value: curQ.model, sub: curQ.fact, tone: 'attn' },
          { label: 'Status', value: 'Untested', sub: 'open question only', tone: '' },
        ]));
      }
    } else {
      // Beat 08: Back to dense Qwen3-4B baseline (Series 2 handoff)
      host.append(kpiRow([
        { label: 'Series 2 subject', value: Q.name, sub: 'plain dense grid', tone: 'accent' },
        { label: 'Layers', value: `${Q.layers}`, sub: 'each run once per token', tone: '' },
        { label: 'MLP neurons / layer', value: Q.mlpNeuronsPerLayer.toLocaleString(), sub: '100% run for every word', tone: 'attn' },
        { label: 'Residual stream', value: '1 stream', sub: `${Q.hiddenSize.toLocaleString()} numbers wide`, tone: '' },
      ]));
    }

    host.append(noteText(
      inQuestions
        ? 'Questions only (not findings): none of these questions has been tested on the newer models. Next beat returns to the plain Qwen3-4B grid.'
        : 'Series 2 investigates the dense Qwen3-4B grid, where every neuron runs on every token and every layer has attention arcs.',
    ));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
