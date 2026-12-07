import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const K = F.kimi_k3;
const FL = F.qwen38_flash_next;

export const interactive = {
  modelBadge: `${K.proName} (${K.year}) · Indexer Sparse Attention`,
  inspectorTitle: 'Indexer Selection & Cache Trade-off',
  inspectorNote: 'F4.1–F4.5, F4.7 (V3.2) · F11.8–F11.9, F11.20 (K3.1 Pro) · F10.5 (Flash-Next)',
  controls: [
    {
      id: 'ctxK',
      type: 'range',
      label: 'Context length',
      min: 8,
      max: 200,
      step: 8,
      defaultValue: 100,
      format: (v) => `${v}k tokens`,
    },
    {
      id: 'granularity',
      type: 'pills',
      label: 'Selection unit',
      defaultValue: 'token',
      options: [
        { label: 'Single tokens (DSA · 2,048)', value: 'token' },
        { label: '4-token blocks (QSA · 512×4)', value: 'block' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'Look everywhere, cheaply',
      stat: 'Origin: DeepSeek-V3.2 (2025) · indexer scans every earlier token',
      rig: {
        camPos: [-2, 3.4, 21], camTarget: [0, 1.3, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.35, focusRow: 7, attentionRow: 7,
        attentionOpacity: 0.12, indexerFan: 1, focusQueryCol: 6,
      },
    },
    {
      shortTitle: 'Only the top scores',
      stat: `${K.proName} (${K.year}): 24 attention layers · top ${K.dsaTopK.toLocaleString()} keys / query`,
      rig: {
        camPos: [2, 3.8, 19], camTarget: [0.5, 1.3, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.35, focusRow: 7, attentionRow: 7,
        attentionOpacity: 1, attentionMode: 'sparse', focusQueryCol: 6, indexerFan: 0.85,
      },
    },
    {
      shortTitle: 'Two percent at 100k',
      stat: '2,048 of 100,000 tokens ≈ 2% · chosen by content',
      rig: {
        camPos: [-6, 2.2, 26], camTarget: [0, 1.0, 0], rowSet: '36',
        gridOpacity: 0.95, gridDim: 0.35, focusRow: 7, attentionRow: 7,
        attentionOpacity: 1, attentionMode: 'sparse', focusQueryCol: 6, indexerFan: 0.65,
      },
    },
    {
      shortTitle: 'The cache stays',
      stat: `Nothing evicted · +${K.dsaIndexerKeyDim}-num indexer key / token / layer`,
      rig: {
        camPos: [7, 2.5, 25], camTarget: [0, -0.3, -2.5], rowSet: '36',
        gridOpacity: 0.9, gridDim: 0.25, focusRow: 7, cacheVisible: 1, cacheScale: 1,
        indexerCacheStrip: 1, attentionOpacity: 0.35, attentionMode: 'sparse', focusQueryCol: 6,
      },
    },
    {
      shortTitle: 'What shrinks (reads & compute)',
      stat: 'Different queries pick different subsets · cache stays full',
      rig: {
        camPos: [-2, 3.0, 22], camTarget: [0, 1.2, 0], rowSet: '36',
        gridOpacity: 0.95, gridDim: 0.32, focusRow: 7, attentionRow: 7,
        attentionOpacity: 1, dualQuery: 1, cacheVisible: 0.55, indexerCacheStrip: 0.85,
      },
    },
    {
      shortTitle: 'Choosing 4-token blocks (QSA)',
      stat: `${FL.name}: up to ${FL.qsaBlockTopK} blocks × ${FL.qsaBlockSize} tokens = ${FL.qsaTokenBudget.toLocaleString()}`,
      rig: {
        camPos: [-2, 3.4, 21], camTarget: [0, 1.2, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.32, focusRow: 7, attentionRow: 7,
        attentionOpacity: 1, attentionMode: 'sparse-blocks', focusQueryCol: 6, indexerFan: 0.6, indexerBlocks: 1,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx >= 1 && beatIdx !== 4 && values.granularity === 'block') {
      return { attentionMode: 'sparse-blocks', indexerBlocks: 1 };
    }
    return {};
  },
  renderInspector(host, { values }) {
    const totalTok = values.ctxK * 1000;
    const budget = K.dsaTopK;
    const pctAttended = Math.min(100, (budget / totalTok) * 100);
    const isBlock = values.granularity === 'block';

    host.append(kpiRow([
      { label: `Tokens attended @ ${values.ctxK}k`, value: `${pctAttended.toFixed(1)}%`, sub: `${budget.toLocaleString()} of ${totalTok.toLocaleString()}`, tone: 'attn' },
      { label: 'Cache retained', value: '100%', sub: 'nothing evicted; any token may be picked later', tone: 'accent' },
      { label: 'Indexer key overhead', value: `${K.dsaIndexerKeyDim} nums`, sub: 'per token per sparse layer (vLLM: 132 B FP8)', tone: '' },
      { label: isBlock ? 'QSA blocks' : 'DSA keys', value: isBlock ? `${FL.qsaBlockTopK} × ${FL.qsaBlockSize}` : `${K.dsaTopK.toLocaleString()}`, sub: isBlock ? FL.name : K.proName, tone: '' },
    ]));

    host.append(barChart({
      title: `WORK VS. MEMORY AT ${values.ctxK},000 TOKENS (SPARSE DOES NOT SHRINK CACHE)`,
      maxValue: 100,
      bars: [
        { label: 'KV cache kept in memory', value: 100, valueText: '100% + indexer keys', color: 'var(--flow)' },
        { label: 'Tokens scored by full attention', value: pctAttended, valueText: `${pctAttended.toFixed(1)}% (${budget.toLocaleString()})`, color: 'var(--attn)' },
      ],
    }));
    host.append(noteText('Illustrative 3D grid picks 3 of 7 tokens; real budget is 2,048 tokens (or 512 × 4-token blocks in QSA). Savings belong to sparse kernels.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
