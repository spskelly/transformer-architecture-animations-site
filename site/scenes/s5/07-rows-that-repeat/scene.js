import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const SL = F.sensenova_loop;
const Q = F.qwen3_4b;

export const interactive = {
  modelBadge: `${SL.name} (2026) · Looped depth`,
  inspectorTitle: '32 stored layers → 56 executions (rows 5–28 run ×2)',
  inspectorNote: 'F14.1, F14.2, F14.3, F14.7, F14.9 · illustrative: 32 stored layers drawn as a few rows',
  controls: [
    {
      id: 'cachePolicy',
      type: 'pills',
      label: 'KV cache policy',
      defaultValue: 'separate',
      options: [
        { value: 'separate', label: 'Separate per execution (as coded: 14 · 56 KB)' },
        { value: 'shared', label: 'If pass 2 reused pass 1 (8 · 32 KB)' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'Each row once',
      stat: `illustrative: 32 stored layers, drawn as a few rows · ${Q.name}: 36 executions`,
      rig: {
        camPos: [-8.5, -2.2, 29], camTarget: [0, -0.5, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.25, focusCol: 3, streamPulse: 1, loopBand: 0,
      },
    },
    {
      shortTitle: 'Some rows twice',
      stat: 'illustrative: 32 stored layers, drawn as a few rows · rows 5–28 (×2)',
      rig: {
        camPos: [-4.5, 0, 22], camTarget: [-1.8, 0, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.4, focusCol: 3, loopBand: 1,
      },
    },
    {
      shortTitle: 'Fifty-six steps',
      stat: '4 + 24 × 2 + 4 = 56 executions · model card: ~9B stored, 14.6B equiv',
      rig: {
        camPos: [-5.2, 0, 24], camTarget: [-2.0, 0, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.38, focusCol: 3, loopBand: 1,
      },
    },
    {
      shortTitle: 'Nothing added',
      stat: 'pass 2 input = pass 1 output · nothing else enters',
      rig: {
        camPos: [-4.2, 0.5, 18.5], camTarget: [-2.0, 1.2, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3, loopBand: 1,
      },
    },
    {
      shortTitle: 'More memory',
      stat: 'illustrative: 14 slots against 8 · 56 KB vs 32 KB / token',
      rig: {
        camPos: [3.2, 0, 24], camTarget: [1.2, 0, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.35, focusCol: 3, loopBand: 0.85,
        cacheVisible: 1, cacheScale: 1.0,
      },
    },
    {
      shortTitle: 'One layer, two depths',
      stat: 'illustrative: 32 stored layers, drawn as a few rows · 1 weights, 2 activations',
      rig: {
        camPos: [-4.5, 0, 22], camTarget: [-1.8, 0, 0], rowSet: '32',
        gridOpacity: 1, gridDim: 0.4, focusCol: 3, loopBand: 1,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx === 4) {
      return { cacheScale: values.cachePolicy === 'separate' ? 1.15 : 0.68 };
    }
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    const isSep = values.cachePolicy === 'separate';
    host.append(kpiRow([
      { label: 'Stored layers', value: `${SL.physicalLayers}`, sub: 'model card: ~9B stored params', tone: '' },
      { label: 'Layer executions', value: `${SL.executedLayers}`, sub: '4 + 24 × 2 + 4 (rows 5–28 ×2)', tone: 'accent' },
      { label: 'Attention caches', value: isSep ? `${SL.kvExecLayers}` : `${SL.kvSharedLayers}`, sub: isSep ? 'as coded: +6 on pass 2' : 'if pass 2 reused pass 1', tone: 'attn' },
      { label: 'KV cache / token', value: `${isSep ? SL.kvKbPerTokExec : SL.kvKbPerTokShared} KB`, sub: '4 KB × full-attention caches', tone: isSep ? 'attn' : '' },
    ]));

    // 32-layer physical stack showing rows 1..4 (once), rows 5..28 (×2 loop band), rows 29..32 (once)
    const ticks = [];
    for (let i = 1; i <= SL.physicalLayers; i += 1) {
      const looped = i >= 5 && i <= 28;
      ticks.push({
        color: looped ? 'var(--flow)' : 'var(--dim)',
        opacity: looped ? 0.9 : 0.5,
        title: `Layer ${i} (1-based): ${looped ? 'runs twice (×2)' : 'runs once'}`,
      });
    }
    host.append(layerStrip({
      ticks,
      caption: '32 STORED LAYERS (1-BASED): ROWS 1–4 ONCE · ROWS 5–28 REPEAT (×2) · ROWS 29–32 ONCE',
    }));

    // Illustrative 14 vs 8 cache slot strip & KB comparison
    host.append(barChart({
      title: 'ATTENTION KV CACHE PER TOKEN — ILLUSTRATIVE: 14 SLOTS AGAINST 8 (F14.7, F14.9)',
      maxValue: SL.kvKbPerTokExec,
      bars: [
        { label: 'As coded (14 caches)', value: SL.kvKbPerTokExec, valueText: '56 KB / tok', color: 'var(--attn)', outline: !isSep },
        { label: 'If pass 2 shared (8 caches)', value: SL.kvKbPerTokShared, valueText: '32 KB / tok', color: 'var(--dim)', outline: isSep },
      ],
    }));

    host.append(noteText('Model card reports ~9B stored and 14.6B inference-equivalent parameters (F14.2). Separate per-execution caches are a code property of SenseNova-Loop-9B, not every looped design.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
