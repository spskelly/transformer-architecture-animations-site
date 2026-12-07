import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const Q = F.qwen3_4b;

export const interactive = {
  modelBadge: `${Q.name} · Series 1 baseline`,
  inspectorTitle: 'Memory (linear) vs. Compute (quadratic)',
  inspectorNote: 'F1.1, F1.3–F1.6 · Qwen3-4B baseline',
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
    {
      id: 'gridCols',
      type: 'range',
      label: 'Drawn tokens (n)',
      min: 1,
      max: 7,
      step: 1,
      defaultValue: 7,
      format: (v) => `${v} cols`,
    },
  ],
  beats: [
    {
      shortTitle: 'The same grid',
      stat: `${Q.layers} layers · ${Q.hiddenSize.toLocaleString()} numbers / cell`,
      rig: {
        camPos: [-9, -2.4, 29], camTarget: [0, -0.5, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0, attentionOpacity: 0.3, attentionRow: 7,
        cacheVisible: 0, streamPulse: 0.75, focusCol: 5,
      },
    },
    {
      shortTitle: 'Cost one: memory',
      stat: `${Q.kvKbPerTok} KB / token · ${Q.kvGbAt100k} GB at 100k`,
      rig: {
        camPos: [-11, 0.4, 31], camTarget: [2, 0, -2], rowSet: '36',
        gridOpacity: 1, gridDim: 0.12, attentionOpacity: 0.15,
        cacheVisible: 0.95, cacheScale: 1, focusRow: 5,
      },
    },
    {
      shortTitle: 'Grows with every word',
      stat: `${Q.kvNumbersPerLayerPerTok.toLocaleString()} nums / layer (unshared: ${Q.kvNumbersUnsharedPerLayerPerTok.toLocaleString()})`,
      rig: {
        camPos: [-9, 0.6, 28], camTarget: [1.5, 0, -1.5], rowSet: '36',
        gridOpacity: 1, gridDim: 0.15, cacheVisible: 1, cacheScale: 1,
        cachePull: 0.45, cacheGhost: 0.45, focusRow: 5,
      },
    },
    {
      shortTitle: 'Cost two: compute',
      stat: '5B ops / head / layer at 100k · grows as n²',
      rig: {
        camPos: [-2, 3.2, 21], camTarget: [0, 1.2, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.35, focusRow: 7, attentionRow: 7,
        attentionOpacity: 1, attentionMode: 'dense', cacheVisible: 0.18,
      },
    },
    {
      shortTitle: 'The question',
      stat: 'Next: s4-02 · keep less per word in the cache',
      rig: {
        camPos: [0, 0.5, 28], camTarget: [0, 0.2, 0], rowSet: '36',
        gridOpacity: 1, gridDim: 0.15, attentionOpacity: 0.45, attentionRow: 7,
        cacheVisible: 0.75, cacheScale: 1,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    const out = {};
    if (beatIdx === 1 || beatIdx === 2) {
      out.cacheScale = 0.45 + (values.ctxK / 100) * 0.75;
    }
    if (beatIdx === 3) {
      out.focusQueryCol = Math.max(1, values.gridCols - 1);
    }
    return out;
  },
  renderInspector(host, { beatIndex, values }) {
    const ctxK = values.ctxK;
    const n = values.gridCols;
    const kvGb = ((Q.kvKbPerTok * 1024 * ctxK * 1000) / 1e9).toFixed(1);
    const kvUnsharedGb = ((Q.kvKbUnsharedPerTok * 1024 * ctxK * 1000) / 1e9).toFixed(1);
    const opsB = (5.0 * (ctxK / 100) * (ctxK / 100)).toFixed(2);
    const arcs = (n * (n + 1)) / 2;

    host.append(kpiRow([
      { label: `KV cache @ ${ctxK}k (GQA)`, value: `${kvGb} GB`, sub: `${Q.kvKbPerTok} KB / tok · linear in n`, tone: 'attn' },
      { label: `Without head sharing`, value: `${kvUnsharedGb} GB`, sub: `${Q.kvKbUnsharedPerTok} KB / tok`, tone: '' },
      { label: `Attention ops / head @ ${ctxK}k`, value: `${opsB} B`, sub: 'scales with length squared (n²)', tone: 'accent' },
      { label: `Arcs at row 7 (${n} cols)`, value: `${arcs}`, sub: 'n(n+1)/2 illustrative grid count', tone: '' },
    ]));

    // Side-by-side linear vs quadratic scaling curves
    const svg = svgEl('svg', { viewBox: '0 0 560 96', class: 'insp-svg', role: 'img', 'aria-label': 'Linear cache growth vs quadratic compute growth' });
    const drawCurve = (x0, label, color, fn) => {
      svg.append(svgEl('text', { x: x0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' }, label));
      svg.append(svgEl('rect', { x: x0, y: 18, width: 256, height: 64, rx: 4, fill: 'var(--bg)', stroke: 'var(--line)' }));
      let d = '';
      for (let i = 0; i <= 20; i += 1) {
        const u = i / 20;
        const px = x0 + 8 + u * 240;
        const py = 76 - fn(u) * 52;
        d += `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      }
      svg.append(svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.2 }));
      const curU = ctxK / 100;
      svg.append(svgEl('circle', { cx: x0 + 8 + curU * 240, cy: 76 - fn(curU) * 52, r: 4, fill: color }));
    };
    drawCurve(0, 'MEMORY: KV CACHE (LINEAR IN LENGTH)', 'var(--attn)', (u) => u);
    drawCurve(296, 'COMPUTE: ATTENTION SCORES (LENGTH SQUARED)', 'var(--flow)', (u) => u * u);
    host.append(svg);

    if (beatIndex === 2) {
      host.append(barChart({
        title: 'NUMBERS CACHED PER LAYER PER TOKEN (F1.5)',
        maxValue: Q.kvNumbersUnsharedPerLayerPerTok,
        bars: [
          { label: 'Without head sharing (32 KV)', value: Q.kvNumbersUnsharedPerLayerPerTok, valueText: '8,192', color: 'var(--dim)', outline: true },
          { label: 'Qwen3-4B GQA (8 KV heads)', value: Q.kvNumbersPerLayerPerTok, valueText: '2,048', color: 'var(--attn)' },
        ],
      }));
    }
    host.append(noteText('Illustrative arc count is exact for the 7-column drawn grid; cache & ops figures are Qwen3-4B (bf16).'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
