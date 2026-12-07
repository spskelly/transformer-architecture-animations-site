import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, layerStrip, noteText } from 'core/inspector-kit.js';
import meta from './meta.js';

const G = F.gemma4_e4b;
const V4 = F.deepseek_v4;

export const interactive = {
  modelBadge: `${G.name} (${G.year}) · Cross-Layer KV Sharing`,
  inspectorTitle: 'Cache Producers vs. Borrowing Layers',
  inspectorNote: 'F15.1–F15.3, F15.8 (Gemma 4 E4B) · F4.9 (DeepSeek-V4)',
  controls: [
    {
      id: 'viewKind',
      type: 'pills',
      label: 'Highlight stream',
      defaultValue: 'both',
      options: [
        { label: 'Both kinds', value: 'both' },
        { label: 'Sliding (L23 → 15)', value: 'sliding' },
        { label: 'Full (L24 → 3)', value: 'full' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'One cache per layer',
      stat: `${G.layers} layers · 5 sliding then 1 full repeating`,
      rig: {
        camPos: [7, 2.5, 26], camTarget: [0, 0, -2], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 1, gridDim: 0.1, cacheVisible: 1, cacheScale: 1, cacheShared: 0,
      },
    },
    {
      shortTitle: 'Layers that make none',
      stat: `${G.cacheProducingLayers} produce cache · last ${G.kvSharedLayers} have no K/V projections`,
      rig: {
        camPos: [5, 1.5, 24], camTarget: [0, 0.5, -1], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.9, gridDim: 0.18, cacheVisible: 1, cacheScale: 1, cacheShared: 0.65,
      },
    },
    {
      shortTitle: 'Reading an earlier strip',
      stat: `L${G.slidingProducerLayer} → ${G.slidingConsumerCount} sliding · L${G.fullProducerLayer} → full ${G.fullConsumerLayers.join(', ')}`,
      rig: {
        camPos: [-5, 1.5, 24], camTarget: [0, 0.5, -1], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 0.85, gridDim: 0.25, cacheVisible: 1, cacheScale: 1, cacheShared: 1, focusRow: 7,
      },
    },
    {
      shortTitle: 'The cost',
      stat: 'Own queries, mask & window · no own K/V weights',
      rig: {
        camPos: [0, 1.2, 22], camTarget: [0, 0.8, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 1, gridDim: 0.35, focusRow: 9, attentionRow: 9, attentionOpacity: 0.95,
        attentionMode: 'sliding', windowSize: 2, cacheVisible: 0.65, cacheShared: 1,
      },
    },
    {
      shortTitle: 'One list for both (V4)',
      stat: `${V4.name} (${V4.year}): ${V4.sharedKvHeads} shared KV head of ${V4.sharedKvDim} numbers`,
      rig: {
        camPos: [0, 1.2, 18], camTarget: [0, 0.8, 0], rowSet: 'hidden', rowPattern: 'uniform',
        gridOpacity: 0.22, gridDim: 0.72, cacheVisible: 0.2, cachePull: 1, cacheScale: 0.42, kvSingleList: 1, focusRow: 5,
      },
    },
    {
      shortTitle: 'Or look at fewer words',
      stat: 'Next: s4-04 · sliding window attention',
      rig: {
        camPos: [0, 0.6, 25], camTarget: [0, 0.3, 0], rowSet: 'hidden', rowPattern: 'gemma-5-1',
        gridOpacity: 1, gridDim: 0.2, attentionRow: 3, attentionOpacity: 0.95, attentionMode: 'sliding', windowSize: 2, focusQueryCol: 5,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx <= 3 && values.viewKind === 'full') return { focusRow: 6 };
    if (beatIdx <= 3 && values.viewKind === 'sliding') return { focusRow: 7 };
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    host.append(kpiRow([
      { label: `${G.name} cache makers`, value: `${G.cacheProducingLayers} / ${G.layers}`, sub: 'layers 1–24 build own K/V', tone: 'attn' },
      { label: 'Borrowing layers', value: `${G.kvSharedLayers}`, sub: `${G.slidingConsumerCount} sliding + ${G.fullConsumerLayers.length} full`, tone: 'accent' },
      { label: `${V4.name} shared KV`, value: `${V4.sharedKvDim} nums`, sub: '1 head read as both K and V', tone: '' },
    ]));

    // Exact 42-layer Gemma 4 E4B strip showing producers (1..24) vs consumers (25..42)
    const ticks = Array.from({ length: G.layers }, (_, i) => {
      const layerNum = i + 1;
      const isFull = layerNum % 6 === 0;
      const isProducer = layerNum <= G.cacheProducingLayers;
      const dimByFilter = (values.viewKind === 'sliding' && isFull) || (values.viewKind === 'full' && !isFull);
      let color = isFull ? 'var(--flow)' : 'var(--attn)';
      if (!isProducer) color = isFull ? 'var(--flow)' : 'var(--attn)';
      return {
        color,
        opacity: dimByFilter ? 0.14 : (isProducer ? 0.95 : 0.35),
        title: `Layer ${layerNum}: ${isFull ? 'full' : 'sliding'} (${isProducer ? 'makes cache' : `borrows from L${isFull ? 24 : 23}`})`,
      };
    });
    host.append(layerStrip({
      ticks,
      caption: 'GEMMA 4 E4B (42 LAYERS): SOLID = MAKES CACHE (1–24) · FADED = BORROWS (25–42)',
    }));
    host.append(noteText(
      beatIndex === 4
        ? 'DeepSeek-V4 stores one 512-number tensor read as both key and value (not MLA). Gemma 4 31B stores normalized K and V separately.'
        : 'Illustrative 3D stack draws 12 rows (7 making cache) for E4B\'s 42 layers (24 making cache). No E4B KB/GB size is stated.',
    ));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
