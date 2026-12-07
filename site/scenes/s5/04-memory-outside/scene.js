import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const FN = F.qwen38_flash_next;
const G4 = F.gemma4_e4b;
const TOKENS = ['The', 'cat', 'sat', 'on', 'the', 'mat', '.'];

export const interactive = {
  modelBadge: `${FN.name} (2026) · Off-accelerator lookup`,
  inspectorTitle: 'External n-gram table (fetched, not computed)',
  inspectorNote: 'F10.8, F10.10, F10.12, F10.20, F15.4',
  controls: [
    {
      id: 'tokIdx',
      type: 'range',
      label: 'Token position',
      min: 2,
      max: 6,
      step: 1,
      defaultValue: 3,
      format: (v) => `"${TOKENS[v]}" (pos ${v + 1})`,
    },
  ],
  beats: [
    {
      shortTitle: 'Outside the neurons',
      stat: 'illustrative: block not to scale · fetched, not computed',
      rig: {
        camPos: [-8.5, -1.5, 29], camTarget: [-2.2, -0.4, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.35, lookupTable: 0.65,
      },
    },
    {
      shortTitle: 'Last two, last three',
      stat: 'bigrams + trigrams → one hashed table',
      rig: {
        camPos: [-6.5, 0, 24.5], camTarget: [-2.5, 0, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.3, focusCol: 3, lookupTable: 0.9,
      },
    },
    {
      shortTitle: 'One huge table',
      stat: '~51B numbers · off accelerator in host memory',
      rig: {
        camPos: [-10.5, 0, 26], camTarget: [-4.2, 0, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.38, focusCol: 3, lookupTable: 1,
      },
    },
    {
      shortTitle: 'Added at layer 2',
      stat: '2,560-number result · gated & added at layer 2',
      rig: {
        camPos: [-6.5, -2.5, 22.5], camTarget: [-2.5, -3.2, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.25, focusRow: 2, focusCol: 3, lookupTable: 1,
      },
    },
    {
      shortTitle: 'Lookup, not calc',
      stat: '125B in grid + 51B in table · illustrative: not to scale',
      rig: {
        camPos: [-8.5, -0.8, 28], camTarget: [-3, -0.6, 0], rowSet: '48',
        gridOpacity: 1, gridDim: 0.42, focusRow: 2, lookupTable: 1,
      },
    },
    {
      shortTitle: 'Another table',
      stat: 'Gemma 4 E4B: 2.8B tables · 4.5B effective / 8B total',
      rig: {
        camPos: [-7.0, 0, 25], camTarget: [-2.8, -0.4, 0], rowSet: '42',
        gridOpacity: 1, gridDim: 0.38, lookupTable: 0.35, lookupSecondary: 1,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (beatIdx >= 1 && beatIdx <= 4) return { focusCol: values.tokIdx };
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    const idx = values.tokIdx;
    const bigram = `${TOKENS[idx - 1]} ${TOKENS[idx]}`;
    const trigram = `${TOKENS[idx - 2]} ${TOKENS[idx - 1]} ${TOKENS[idx]}`;
    const showGemma = beatIndex === 5;

    host.append(kpiRow(showGemma ? [
      { label: 'Gemma 4 E4B tables', value: '2.8 B', sub: '2,820M per-layer embed params', tone: 'attn' },
      { label: 'Effective size', value: `${G4.effectiveParamsB} B`, sub: 'active compute footprint', tone: 'accent' },
      { label: 'Total parameters', value: `${G4.totalParamsB} B`, sub: 'including embedding tables', tone: '' },
      { label: 'Mechanism', value: 'Distinct', sub: 'different from Flash-Next (F10.12)', tone: '' },
    ] : [
      { label: 'Table size', value: `${FN.ngramParamsB} B`, sub: 'kept in host memory, prefetched', tone: 'attn' },
      { label: 'Main grid params', value: `${FN.paramsB} B`, sub: '+ 51B table outside grid', tone: '' },
      { label: 'Insertion row', value: `Layer ${FN.ngramLayer1Based}`, sub: '1-based, side entry, gated', tone: 'accent' },
      { label: 'Lookup keys', value: '2- & 3-gram', sub: 'no unigrams · 1 shared table', tone: '' },
    ]));

    // 2D lookup flow diagram: bigram + trigram -> hash -> ONE host-memory table -> gated add at layer 2 (never unigram, never two tables)
    const svg = svgEl('svg', { viewBox: '0 0 620 92', class: 'insp-svg', role: 'img', 'aria-label': 'Bigram and trigram hash into one external table entering layer 2' });
    if (!showGemma) {
      svg.append(svgEl('text', { x: 0, y: 11, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
        'FLASH-NEXT N-GRAM LOOKUP (NO UNIGRAMS, ONE TABLE) · ILLUSTRATIVE: BLOCK NOT TO SCALE'));
      // Bigram + Trigram boxes
      svg.append(svgEl('rect', { x: 0, y: 20, width: 164, height: 26, rx: 4, fill: 'var(--bg)', stroke: 'var(--flow)' }));
      svg.append(svgEl('text', { x: 8, y: 37, fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `2-gram: "${bigram}"`));
      svg.append(svgEl('rect', { x: 0, y: 54, width: 164, height: 26, rx: 4, fill: 'var(--bg)', stroke: 'var(--flow)' }));
      svg.append(svgEl('text', { x: 8, y: 71, fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `3-gram: "${trigram}"`));

      // Arrows to ONE table
      svg.append(svgEl('path', { d: 'M166,33 L200,44 M166,67 L200,56', stroke: 'var(--flow)', 'stroke-width': 1.5, fill: 'none' }));
      svg.append(svgEl('rect', { x: 202, y: 20, width: 184, height: 60, rx: 5, fill: 'var(--bg)', stroke: 'var(--attn)', 'stroke-width': 1.5 }));
      svg.append(svgEl('text', { x: 212, y: 38, fill: 'var(--attn)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, 'ONE HOST-MEMORY TABLE'));
      svg.append(svgEl('text', { x: 212, y: 54, fill: 'var(--ink)', 'font-size': 11 }, '~51B numbers (prefetched)'));
      svg.append(svgEl('text', { x: 212, y: 70, fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)' }, '16 hash heads · 2,560 dims'));

      // Side arrow into Layer 2 (counting from 1)
      svg.append(svgEl('path', { d: 'M388,50 L428,50', stroke: 'var(--flow)', 'stroke-width': 2, fill: 'none' }));
      svg.append(svgEl('polygon', { points: '428,46 436,50 428,54', fill: 'var(--flow)' }));
      svg.append(svgEl('rect', { x: 438, y: 20, width: 180, height: 60, rx: 5, fill: 'var(--bg)', stroke: 'var(--flow)' }));
      svg.append(svgEl('text', { x: 448, y: 38, fill: 'var(--flow)', 'font-size': 10, 'font-family': 'var(--mono)' }, 'GRID · LAYER 2 (1-BASED)'));
      svg.append(svgEl('text', { x: 448, y: 55, fill: 'var(--ink2)', 'font-size': 10.5 }, 'Gated + added from side'));
      svg.append(svgEl('text', { x: 448, y: 70, fill: 'var(--dim)', 'font-size': 9.5 }, 'No attention arcs, no MLP'));
    } else {
      svg.append(svgEl('text', { x: 0, y: 11, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
        'GEMMA 4 E4B (2026) · PER-LAYER EMBEDDING TABLES (DIFFERENT MECHANISM)'));
      svg.append(svgEl('rect', { x: 0, y: 22, width: 280, height: 56, rx: 5, fill: 'var(--bg)', stroke: 'var(--attn)', 'stroke-width': 1.4 }));
      svg.append(svgEl('text', { x: 12, y: 42, fill: 'var(--attn)', 'font-size': 11, 'font-family': 'var(--mono)' }, 'PER-LAYER EMBEDDING TABLES'));
      svg.append(svgEl('text', { x: 12, y: 60, fill: 'var(--ink)', 'font-size': 11 }, '~2.8B parameters (F15.4)'));

      svg.append(svgEl('rect', { x: 298, y: 22, width: 320, height: 56, rx: 5, fill: 'var(--bg)', stroke: 'var(--line)' }));
      svg.append(svgEl('text', { x: 310, y: 42, fill: 'var(--ink)', 'font-size': 11, 'font-family': 'var(--mono)' }, '4.5B EFFECTIVE · 8B TOTAL'));
      svg.append(svgEl('text', { x: 310, y: 60, fill: 'var(--ink2)', 'font-size': 10.5 }, 'Different wiring from Flash-Next (no arrows drawn)'));
    }
    host.append(svg);

    host.append(barChart({
      title: 'PARAMETER FOOTPRINT: MAIN MODEL VS. EXTERNAL TABLES (F10.8, F15.4)',
      maxValue: FN.paramsB + FN.ngramParamsB,
      bars: [
        { label: 'Flash-Next main grid', value: FN.paramsB, valueText: '125 B', color: 'var(--flow)' },
        { label: 'Flash-Next n-gram table', value: FN.ngramParamsB, valueText: '+ 51 B', color: 'var(--attn)' },
        { label: 'Gemma 4 E4B total', value: G4.totalParamsB, valueText: '8 B (4.5B eff.)', color: 'var(--ink2)' },
        { label: 'Gemma 4 E4B tables', value: G4.pleParamsM / 1000, valueText: '2.8 B', color: 'var(--attn)' },
      ],
    }));

    host.append(noteText('Illustrative: table blocks are not to scale against the grid. A table row is fetched rather than computed, then gated and added into the stream.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
