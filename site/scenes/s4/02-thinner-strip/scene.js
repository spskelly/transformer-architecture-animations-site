import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q = F.qwen3_4b;
const D = F.deepseek_v3;
const K = F.kimi_k3;

export const interactive = {
  modelBadge: `${D.name} (${D.year}) · Multi-head Latent Attention`,
  inspectorTitle: 'MLA Cache Compression Inspector',
  inspectorNote: 'F1.3–F1.5, F2.1–F2.7, F11.2, F11.11 · bf16 as designed / as served',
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
      shortTitle: 'Where the memory goes',
      stat: `${Q.kvNumbersPerLayerPerTok.toLocaleString()} numbers / layer / token`,
      rig: {
        camPos: [6, 2.5, 24], camTarget: [0, -0.5, -2.5], rowSet: '36',
        gridOpacity: 1, gridDim: 0.15, focusRow: 5, cacheVisible: 1, cacheScale: 1, cachePull: 0.35,
      },
    },
    {
      shortTitle: 'Sharing heads (GQA)',
      stat: `${Q.kvNumbersUnsharedPerLayerPerTok.toLocaleString()} → ${Q.kvNumbersPerLayerPerTok.toLocaleString()} (4× thinner)`,
      rig: {
        camPos: [0, 1.4, 21], camTarget: [0, 0.3, 0], rowSet: '36',
        gridOpacity: 0.65, gridDim: 0.4, focusRow: 5, cacheVisible: 0.7, cachePull: 1, cacheScale: 1, cacheGhost: 1,
      },
    },
    {
      shortTitle: 'Multi-head latent attention',
      stat: `${D.kvLoraRank} latent + ${D.qkRopeHeadDim} pos key = ${D.mlaNumbersPerLayerPerTok}`,
      rig: {
        camPos: [0, 0.8, 17.5], camTarget: [0, 0.2, 0], rowSet: '36',
        gridOpacity: 0.25, gridDim: 0.65, focusRow: 5, cacheVisible: 0.35, cachePull: 1, cacheScale: 0.28, mlaSplit: 1, cacheGhost: 0.25,
      },
    },
    {
      shortTitle: 'Rebuilt when needed',
      stat: '8 of 128 heads shown (illustrative) · K/V not stored',
      rig: {
        camPos: [3, 2.2, 17], camTarget: [0, 0.8, 0], rowSet: '36',
        gridOpacity: 0.18, gridDim: 0.75, focusRow: 5, cacheVisible: 0.2, cachePull: 1, cacheScale: 0.28, mlaSplit: 1, headRays: 1,
      },
    },
    {
      shortTitle: '576 vs 40,960 numbers',
      stat: `about ${Math.round(D.mlaCompressionRatio)}× smaller per layer than unshared 128 heads`,
      rig: {
        camPos: [0, 0.8, 19], camTarget: [0, 0.2, 0], rowSet: '36',
        gridOpacity: 0.22, gridDim: 0.7, focusRow: 5, cacheVisible: 0.3, cachePull: 1, cacheScale: 0.24, mlaSplit: 1, cacheGhost: 0.9,
      },
    },
    {
      shortTitle: 'Big model, small cache',
      stat: `${D.name} (${D.paramsB}B): ${D.kvKbPerTokDisplay} KB/tok vs ${Q.name} (${Q.paramsB}B): ${Q.kvKbPerTok} KB/tok`,
      rig: {
        camPos: [-4, 1.2, 23], camTarget: [0, 0, -1], rowSet: '36',
        gridOpacity: 0.55, gridDim: 0.4, focusRow: 5, cacheVisible: 0.95, cacheScale: 0.28, cachePull: 0.4, mlaSplit: 0.8,
      },
    },
    {
      shortTitle: 'Still in use (Kimi K3)',
      stat: `${K.name} (${K.year}): ${K.attentionLayers} of ${K.layers} layers · ${K.mlaKbPerTokServed} KB/tok as served`,
      rig: {
        camPos: [0, 1.0, 23], camTarget: [0, 0.2, -1], rowSet: '93', rowPattern: 'hybrid-3-1',
        gridOpacity: 0.85, gridDim: 0.25, cacheVisible: 0.95, cacheScale: 0.28, stateBars: 0.5,
      },
    },
  ],
  renderInspector(host, { beatIndex, values }) {
    const scale = values.ctxK / 100;
    const qGb = (Q.kvGbAt100k * scale).toFixed(1);
    const dGb = (D.kvGbAt100kDesigned * scale).toFixed(2);
    const kGb = (K.mlaGbAt100kServed * scale).toFixed(2);

    host.append(kpiRow([
      { label: `${Q.name} (${Q.paramsB}B)`, value: `${qGb} GB`, sub: `${Q.kvKbPerTok} KB / tok @ ${values.ctxK}k`, tone: '' },
      { label: `${D.name} (${D.paramsB}B, designed)`, value: `${dGb} GB`, sub: `${D.kvKbPerTokDisplay} KB / tok · ${D.mlaNumbersPerLayerPerTok} nums/layer`, tone: 'attn' },
      { label: `${K.name} (24 MLA, served)`, value: `${kGb} GB`, sub: `${K.mlaKbPerTokServed} KB / tok · vLLM latent`, tone: 'accent' },
    ]));

    if (beatIndex <= 4) {
      host.append(barChart({
        title: 'NUMBERS CACHED PER LAYER PER TOKEN (TO SCALE FROM ZERO)',
        maxValue: D.fullKvNumbersPerLayerPerTok,
        bars: [
          { label: 'Full 128-head K/V (counterfactual)', value: D.fullKvNumbersPerLayerPerTok, valueText: '40,960', color: 'var(--dim)', outline: true },
          { label: 'Qwen3-4B unshared (32 KV heads)', value: Q.kvNumbersUnsharedPerLayerPerTok, valueText: '8,192', color: 'var(--dim)', outline: true },
          { label: 'Qwen3-4B GQA (8 KV heads)', value: Q.kvNumbersPerLayerPerTok, valueText: '2,048', color: 'var(--flow)' },
          { label: 'DeepSeek-V3 MLA (512 + 64)', value: D.mlaNumbersPerLayerPerTok, valueText: '576 (~71×)', color: 'var(--attn)' },
        ],
      }));
    } else if (beatIndex === 5) {
      host.append(barChart({
        title: `KV CACHE AT ${values.ctxK},000 TOKENS (BF16, FROM ZERO)`,
        maxValue: Number(qGb),
        bars: [
          { label: `Qwen3-4B (${Q.paramsB}B, 36 layers)`, value: Number(qGb), valueText: `${qGb} GB (${Q.kvKbPerTok} KB/t)`, color: 'var(--dim)' },
          { label: `DeepSeek-V3 (${D.paramsB}B, as designed)`, value: Number(dGb), valueText: `${dGb} GB (${D.kvKbPerTokDisplay} KB/t)`, color: 'var(--attn)' },
        ],
      }));
    } else {
      const ticks = Array.from({ length: K.layers }, (_, i) => ({
        color: i < K.attentionLayers ? 'var(--attn)' : 'var(--line2)',
        opacity: i < K.attentionLayers ? 0.95 : 0.45,
        title: i < K.attentionLayers ? 'MLA-style layer (24 total)' : 'Fixed-state KDA layer (69 total)',
      }));
      host.append(layerStrip({
        ticks,
        caption: `KIMI K3 (${K.year}): ${K.attentionLayers} MLA-STYLE LAYERS OF ${K.layers} · 27 KB/TOK AS SERVED`,
      }));
      host.append(noteText('Illustrative strip shows the 24 vs 69 counts, not layer positions. MLA saves cache memory, not attention compute.'));
    }
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
