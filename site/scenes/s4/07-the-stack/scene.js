import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const K = F.kimi_k3;
const Q4 = F.qwen3_4b;
const FL = F.qwen38_flash_next;
const Q27 = F.qwen38_27b;

export const interactive = {
  modelBadge: `${K.proName} (${K.year}) · Full Series 4 Stack`,
  inspectorTitle: 'Late-2026 Frontier Stack Comparison',
  inspectorNote: 'F11.1–F11.2, F11.8, F11.11–F11.12, F11.20 · F10.2, F10.14 · F17.1–F17.2',
  controls: [
    {
      id: 'modelPick',
      type: 'pills',
      label: 'Compare stack',
      defaultValue: 'kimi',
      options: [
        { label: 'Kimi K3.1 Pro (93L)', value: 'kimi' },
        { label: 'Qwen3.8-Flash-Next (48L)', value: 'flash' },
        { label: 'Qwen3.8-27B (64L)', value: 'q27' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'All of it at once',
      stat: `${K.proName} (${K.year}): ${K.kdaLayers} KDA + ${K.attentionLayers} attention (${K.layers} layers)`,
      rig: {
        camPos: [-8, -1.5, 29], camTarget: [0, -0.5, 0], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 1, gridDim: 0.16, stateBars: 0.95, attentionRow: 8, attentionOpacity: 0.7, attentionMode: 'sparse', focusQueryCol: 6,
      },
    },
    {
      shortTitle: 'MLA + sparse on attention rows',
      stat: '24 attention layers combine MLA compressed cache + 2,048-key DSA',
      rig: {
        camPos: [-2, 3.2, 21], camTarget: [0, 1.2, 0], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.3, focusRow: 8, attentionRow: 8, attentionOpacity: 1,
        attentionMode: 'sparse', focusQueryCol: 6, indexerFan: 0.75, cacheVisible: 0.7, cacheScale: 0.28, stateBars: 0.35,
      },
    },
    {
      shortTitle: 'What it keeps (33.0 KB/tok)',
      stat: `${K.mlaKbPerTokServed.toFixed(1)} KB MLA + ${K.dsaIndexerKbPerTokBf16.toFixed(1)} KB indexer = ${K.proTotalKbPerTokBf16.toFixed(1)} KB (bf16)`,
      rig: {
        camPos: [7, 2.4, 24], camTarget: [0, -0.4, -2.5], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.85, gridDim: 0.24, cacheVisible: 1, cacheScale: 0.28, indexerCacheStrip: 1, stateBars: 0.85,
      },
    },
    {
      shortTitle: 'Against Qwen3-4B (144 KB)',
      stat: `${K.proTotalKbPerTokBf16.toFixed(1)} KB/tok vs ${Q4.kvKbPerTok} KB/tok · K3: ${K.paramsT}T params (model card)`,
      rig: {
        camPos: [5, 1.4, 24], camTarget: [0, 0, -2], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.78, gridDim: 0.3, cacheVisible: 1, cacheScale: 0.28, indexerCacheStrip: 0.9, stateBars: 0.7,
      },
    },
    {
      shortTitle: 'Three labs, 3:1 mix',
      stat: 'Qwen, Moonshot, SenseNova: 3:1 hybrids · Qwen & Moonshot sparse (2,048)',
      rig: {
        camPos: [-1, 0.8, 25], camTarget: [0, 0.3, 0], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.2, stateBars: 0.95, attentionRow: 8, attentionOpacity: 0.95,
        attentionMode: 'sparse', focusQueryCol: 6,
      },
    },
    {
      shortTitle: 'Smaller example: Flash-Next',
      stat: `${FL.name}: ${FL.linearLayers} memory + ${FL.attentionLayers} QSA · ${FL.kvKbPerTok} KB/tok + indexer keys`,
      rig: {
        camPos: [-1, 0.8, 24], camTarget: [0, 0.3, 0], rowSet: '48', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.2, stateBars: 0.95, attentionRow: 8, attentionOpacity: 0.95,
        attentionMode: 'sparse-blocks', focusQueryCol: 6, indexerBlocks: 1, cacheVisible: 0.75, cacheScale: 0.55,
      },
    },
    {
      shortTitle: 'Rows changed, columns stayed',
      stat: 'Plain Series 1 grid restored · next: Series 5 (up)',
      rig: {
        camPos: [-9, -2.6, 30], camTarget: [0, -0.6, 0], rowSet: '36', rowPattern: 'uniform',
        gridOpacity: 1, gridDim: 0, attentionOpacity: 0.35, attentionRow: 7, attentionMode: 'dense',
        cacheVisible: 0, stateBars: 0, streamPulse: 0.95, focusCol: 4,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx === 6) return {};
    if (values.modelPick === 'flash') return { rowSet: '48', attentionMode: 'sparse-blocks', indexerBlocks: 0.9 };
    if (values.modelPick === 'q27') return { rowSet: '64', attentionMode: 'dense', indexerBlocks: 0, indexerFan: 0 };
    return {};
  },
  renderInspector(host, { values }) {
    host.append(kpiRow([
      { label: `${K.proName} (bf16)`, value: `${K.proTotalKbPerTokBf16.toFixed(1)} KB/tok`, sub: '27.0 MLA + 6.0 indexer (vLLM FP8: ~30.1 KB)', tone: 'attn' },
      { label: `${FL.name}`, value: `${FL.kvKbPerTok} KB/tok`, sub: '+ indexer keys · 36 memory + 12 QSA', tone: 'accent' },
      { label: `${Q27.name}`, value: `${Q27.kvKbPerTok} KB/tok`, sub: '48 DeltaNet + 16 gated attention', tone: '' },
      { label: `${Q4.name} (Series 1)`, value: `${Q4.kvKbPerTok} KB/tok`, sub: '36 dense GQA layers (baseline)', tone: '' },
    ]));

    host.append(barChart({
      title: 'KV CACHE PER TOKEN AT BF16 (TO SCALE FROM ZERO, KB / TOKEN)',
      maxValue: Q4.kvKbPerTok,
      bars: [
        { label: 'Qwen3-4B (Series 1, ~4B)', value: Q4.kvKbPerTok, valueText: '144 KB', color: 'var(--dim)' },
        { label: 'Qwen3.8-27B (27B, 3:1 dense)', value: Q27.kvKbPerTok, valueText: '64 KB', color: 'var(--flow)' },
        { label: 'Kimi K3.1 Pro (MLA + DSA)', value: K.proTotalKbPerTokBf16, valueText: '33.0 KB (27+6)', color: 'var(--attn)' },
        { label: 'Qwen3.8-Flash-Next (main KV)', value: FL.kvKbPerTok, valueText: '24 KB + idx', color: 'var(--flow)' },
      ],
    }));

    const pick = values.modelPick;
    const totalL = pick === 'flash' ? FL.layers : (pick === 'q27' ? Q27.layers : K.layers);
    const ticks = Array.from({ length: totalL }, (_, i) => {
      const n = i + 1;
      const isAttn = pick === 'kimi' ? (n % 4 === 0 || n === 93) : (n % 4 === 0);
      return {
        color: isAttn ? 'var(--attn)' : 'var(--flow)',
        opacity: isAttn ? 0.96 : 0.42,
        title: `Layer ${n}: ${isAttn ? 'Attention' : 'Running memory'}`,
      };
    });
    const cap = pick === 'flash'
      ? 'QWEN3.8-FLASH-NEXT (48 LAYERS): 36 GATED DELTANET · 12 SPARSE ATTENTION (QSA)'
      : pick === 'q27'
        ? 'QWEN3.8-27B (64 LAYERS): 48 GATED DELTANET · 16 GATED ATTENTION'
        : 'KIMI K3.1 PRO (93 LAYERS): 69 KDA · 24 SPARSE MLA (LAYERS 92 & 93 BOTH ATTENTION)';
    host.append(layerStrip({ ticks, caption: cap }));
    host.append(noteText('Kimi K3: 2.8T params by model card (F11.1). vLLM stores K3.1 Pro indexer keys in FP8 + scale (~30.1 KB total).'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
