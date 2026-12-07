import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q27 = F.qwen38_27b;
const Q4 = F.qwen3_4b;

export const interactive = {
  modelBadge: `${Q27.name} (${Q27.year}) · 3:1 Gated DeltaNet Hybrid`,
  inspectorTitle: 'Hybrid Running-Memory vs. Attention Cache',
  inspectorNote: 'F16.1–F16.5, F16.8 (Qwen3.8-27B) · F5.4, F5.8 · F11.3–F11.4 (Kimi K3)',
  controls: [
    {
      id: 'ctxK',
      type: 'range',
      label: 'Context length',
      min: 4,
      max: 100,
      step: 4,
      defaultValue: 100,
      format: (v) => `${v}k tokens`,
    },
  ],
  beats: [
    {
      shortTitle: 'No looking back (3:1)',
      stat: `${Q27.linearLayers} Gated DeltaNet + ${Q27.attentionLayers} attention layers (${Q27.layers} total)`,
      rig: {
        camPos: [-8, -1.5, 28], camTarget: [0, -0.5, 0], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 1, gridDim: 0.18, attentionRow: 8, attentionOpacity: 0.9, attentionMode: 'dense',
      },
    },
    {
      shortTitle: 'A running memory',
      stat: `${Q27.stateValueHeads} heads × 128×128 = ${Q27.stateNumbersPerLayer.toLocaleString()} nums / layer (fixed)`,
      rig: {
        camPos: [-3, -2.0, 20], camTarget: [0, -2.5, 0], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.25, stateBars: 1, focusRow: 2,
      },
    },
    {
      shortTitle: 'Overwrite, not pile up',
      stat: 'Delta rule overwrites under key · gate decays old memory',
      rig: {
        camPos: [2, -1.5, 16], camTarget: [0, -2.2, 0.5], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.72, gridDim: 0.45, stateBars: 1, stateMatrix: 1, focusRow: 2,
      },
    },
    {
      shortTitle: 'No strip on those rows',
      stat: `${Q27.attentionLayers} attention layers only: ${Q27.kvKbPerTok} KB / tok · ${Q27.kvGbAt100kDisplay} GB at 100k`,
      rig: {
        camPos: [7, 2.5, 25], camTarget: [0, -0.5, -2.5], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.9, gridDim: 0.2, cacheVisible: 1, cacheScale: 1, stateBars: 0.9,
      },
    },
    {
      shortTitle: 'Next to Qwen3-4B',
      stat: `~7× parameters (${Q27.paramsB}B vs ${Q4.paramsB}B), under half the cache (${Q27.kvGbAt100kDisplay} vs ${Q4.kvGbAt100k} GB)`,
      rig: {
        camPos: [5, 1.5, 24], camTarget: [0, -0.2, -2], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.85, gridDim: 0.28, cacheVisible: 1, cacheScale: 1, stateBars: 0.95,
      },
    },
    {
      shortTitle: 'The recall trade-off',
      stat: 'Small-model study: recall rose with attention, leveling off ~3:1',
      rig: {
        camPos: [-1, 0.6, 24], camTarget: [0, 0.4, 0], rowSet: '64', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.22, focusRow: 8, attentionRow: 8, attentionOpacity: 0.95,
        attentionMode: 'dense', focusQueryCol: 6, stateBars: 0.75,
      },
    },
    {
      shortTitle: 'Each channel forgets (KDA)',
      stat: 'Kimi K3 (2026): per-channel decay rates (6 illustrative lanes)',
      rig: {
        camPos: [-2, -2.0, 18], camTarget: [0, -2.8, 0.2], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.75, gridDim: 0.4, focusRow: 2, stateBars: 0.4, kdaLanes: 1,
      },
    },
    {
      shortTitle: 'No position marking (NoPE)',
      stat: 'Kimi K3 MLA layers apply no positional encoding (NoPE)',
      rig: {
        camPos: [-2, 2.6, 21], camTarget: [0, 1.4, 0], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.95, gridDim: 0.28, focusRow: 8, attentionRow: 8, attentionOpacity: 0.95,
        attentionMode: 'dense', nopeTicks: 0.2,
      },
    },
  ],
  renderInspector(host, { beatIndex, values }) {
    const scale = values.ctxK / 100;
    const q27Gb = (Q27.kvGbAt100k * scale).toFixed(2);
    const q4Gb = (Q4.kvGbAt100k * scale).toFixed(1);
    const all64Gb = (Q27.allAttnKvGbAt100k * scale).toFixed(1);

    host.append(kpiRow([
      { label: `${Q27.name} (${Q27.paramsB}B) cache`, value: `${q27Gb} GB`, sub: `${Q27.kvKbPerTok} KB / tok @ ${values.ctxK}k (16 attn)`, tone: 'attn' },
      { label: `${Q4.name} (${Q4.paramsB}B) cache`, value: `${q4Gb} GB`, sub: `${Q4.kvKbPerTok} KB / tok (36 attn)`, tone: '' },
      { label: 'If all 64 were attention', value: `${all64Gb} GB`, sub: `${Q27.allAttnKvKbPerTok} KB / tok`, tone: '' },
      { label: 'Fixed DeltaNet state', value: '37.7M nums', sub: '48 layers · constant at any length', tone: 'accent' },
    ]));

    host.append(barChart({
      title: `KV CACHE AT ${values.ctxK},000 TOKENS (BF16, TO SCALE FROM ZERO)`,
      maxValue: Number(all64Gb),
      bars: [
        { label: 'If all 64 layers were attention', value: Number(all64Gb), valueText: `${all64Gb} GB (256 KB/t)`, color: 'var(--dim)', outline: true },
        { label: `Qwen3-4B (${Q4.paramsB}B, Series 1)`, value: Number(q4Gb), valueText: `${q4Gb} GB (144 KB/t)`, color: 'var(--dim)' },
        { label: `Qwen3.8-27B (${Q27.paramsB}B, 16 attn)`, value: Number(q27Gb), valueText: `${q27Gb} GB (64 KB/t)`, color: 'var(--attn)' },
      ],
    }));

    const ticks = Array.from({ length: Q27.layers }, (_, i) => {
      const isAttn = (i + 1) % 4 === 0;
      return {
        color: isAttn ? 'var(--attn)' : 'var(--flow)',
        opacity: isAttn ? 0.95 : 0.42,
        title: `Layer ${i + 1}: ${isAttn ? 'Gated attention (KV cache)' : 'Gated DeltaNet (fixed state)'}`,
      };
    });
    host.append(layerStrip({
      ticks,
      caption: 'QWEN3.8-27B (64 LAYERS): 48 RUNNING-MEMORY (CYAN) · 16 ATTENTION EVERY 4TH (AMBER)',
    }));
    host.append(noteText(
      beatIndex === 5
        ? 'Study on small models (340M, 1.3B) tested 24:1 down to 3:1; nothing denser than 3:1 was tested (F5.8).'
        : 'Illustrative 6×6 matrix & 6 KDA lanes represent 128×128 heads. Running-memory state stays constant as context grows.',
    ));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
