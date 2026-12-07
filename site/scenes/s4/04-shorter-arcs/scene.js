import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const G = F.gemma4_31b;

export const interactive = {
  modelBadge: `${G.name} (${G.year}) · 5:1 Sliding-Window Hybrid`,
  inspectorTitle: 'Sliding Window Cap & Relay Reach',
  inspectorNote: 'F15.1, F15.8, F15.10 (Gemma 4 31B) · F3.4 (relay reach)',
  controls: [
    {
      id: 'winCols',
      type: 'range',
      label: 'Illustrative window (cols)',
      min: 1,
      max: 5,
      step: 1,
      defaultValue: 2,
      format: (v) => `${v} cols`,
    },
    {
      id: 'relayL',
      type: 'range',
      label: 'Stacked layers (L)',
      min: 1,
      max: 12,
      step: 1,
      defaultValue: 6,
      format: (v) => `${v} layers`,
    },
  ],
  beats: [
    {
      shortTitle: 'Look only nearby',
      stat: 'Illustrative window = 2 cols · real window = 1,024 tokens',
      rig: {
        camPos: [-6, 0.5, 25], camTarget: [0, 0, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 1, gridDim: 0.25, focusRow: 3, attentionRow: 3, attentionOpacity: 1,
        attentionMode: 'sliding', windowSize: 2, focusQueryCol: 5,
      },
    },
    {
      shortTitle: 'Five sliding, one full',
      stat: `${G.layers} layers: ${G.slidingLayers} sliding (${G.windowTokens.toLocaleString()} tok) + ${G.fullLayers} full`,
      rig: {
        camPos: [-3, 1, 26], camTarget: [0, 0, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 1, gridDim: 0.15, focusRow: 6, attentionRow: 6, attentionOpacity: 0.95,
        attentionMode: 'dense',
      },
    },
    {
      shortTitle: 'A capped strip',
      stat: 'Sliding cache caps at 1,024 tokens · full layers keep growing',
      rig: {
        camPos: [7, 2.5, 25], camTarget: [0, -0.5, -2.5], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.92, gridDim: 0.18, cacheVisible: 1, cacheScale: 1, cacheCapped: 1,
      },
    },
    {
      shortTitle: 'What still grows',
      stat: `Past window: ${G.fullLayers} full layers add ${G.fullKvKbPerTok} KB / tok (bf16)`,
      rig: {
        camPos: [7, 2.2, 24], camTarget: [0, -0.3, -2], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.85, gridDim: 0.28, focusRow: 6, cacheVisible: 1, cacheScale: 1, cacheCapped: 1,
      },
    },
    {
      shortTitle: 'Passed along (relay)',
      stat: 'Upper bound: L layers × 1,024 tokens (general reasoning)',
      rig: {
        camPos: [-2, 1.5, 23], camTarget: [0, 0.4, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.9, gridDim: 0.35, relayPath: 1, attentionOpacity: 0,
      },
    },
    {
      shortTitle: 'What it gives up',
      stat: 'Sliding layers cannot attend straight past 1,024 tokens',
      rig: {
        camPos: [0, 0.5, 26], camTarget: [0, 0.4, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.95, gridDim: 0.25, relayPath: 0.85, focusRow: 6, attentionRow: 3,
        attentionOpacity: 0.85, attentionMode: 'sliding', windowSize: 2, focusQueryCol: 5,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx === 0 || beatIdx === 5) return { windowSize: values.winCols };
    return {};
  },
  renderInspector(host, { values }) {
    const reachTok = (values.relayL * G.windowTokens).toLocaleString();
    host.append(kpiRow([
      { label: 'Layer mix (Gemma 4 31B)', value: `${G.slidingLayers} : ${G.fullLayers}`, sub: '5 sliding per 1 full (60 total)', tone: 'attn' },
      { label: 'Window cap', value: `${G.windowTokens.toLocaleString()} tok`, sub: 'sliding cache stops growing here', tone: '' },
      { label: 'Growth past window', value: `${G.fullKvKbPerTok} KB/tok`, sub: `${G.fullLayers} full layers only (bf16)`, tone: 'accent' },
      { label: `Relay reach (${values.relayL} layers)`, value: `${reachTok} tok`, sub: 'L × 1,024 upper bound (F3.4)', tone: '' },
    ]));

    const ticks = Array.from({ length: G.layers }, (_, i) => {
      const isFull = (i + 1) % 6 === 0;
      return {
        color: isFull ? 'var(--flow)' : 'var(--attn)',
        opacity: isFull ? 0.98 : 0.48,
        title: `Layer ${i + 1}: ${isFull ? 'Full attention (grows with length)' : 'Sliding window (capped at 1,024 tokens)'}`,
      };
    });
    host.append(layerStrip({
      ticks,
      caption: 'GEMMA 4 31B (60 LAYERS): 50 SLIDING (AMBER, CAPPED) · 10 FULL (CYAN, GROWS AT 80 KB/TOK)',
    }));
    host.append(noteText('Illustrative 3D window uses column counts; real Gemma 4 31B window is 1,024 tokens. Sliding layers are capped and excluded from past-window growth.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
