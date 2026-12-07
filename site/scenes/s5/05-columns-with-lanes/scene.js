import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const V4 = F.deepseek_v4;
const FN = F.qwen38_flash_next;

// Deterministic illustrative positive 4x4 matrix run through k Sinkhorn iterations (ending on column norm, per F7.2).
function sinkhornMatrix(iters) {
  const base = [
    [1.8, 0.35, 0.2, 0.15],
    [0.25, 1.5, 0.45, 0.3],
    [0.3, 0.2, 1.7, 0.4],
    [0.15, 0.5, 0.25, 1.4],
  ];
  const m = base.map((r) => [...r]);
  for (let k = 0; k < iters; k += 1) {
    // Row normalize
    for (let r = 0; r < 4; r += 1) {
      const s = m[r][0] + m[r][1] + m[r][2] + m[r][3];
      for (let c = 0; c < 4; c += 1) m[r][c] /= s;
    }
    // Column normalize (last step matches F7.2 code note)
    for (let c = 0; c < 4; c += 1) {
      const s = m[0][c] + m[1][c] + m[2][c] + m[3][c];
      for (let r = 0; r < 4; r += 1) m[r][c] /= s;
    }
  }
  return m;
}

export const interactive = {
  modelBadge: 'DeepSeek-V4 mHC · Flash-Next Gated Residual',
  inspectorTitle: '4-lane residual streams: mHC vs. Gated Residual',
  inspectorNote: 'F7.1–F7.4, F10.9, F10.23 · illustrative weights',
  controls: [
    {
      id: 'design',
      type: 'pills',
      label: 'Design',
      defaultValue: 'auto',
      options: [
        { value: 'auto', label: 'By beat' },
        { value: 'mhc', label: 'mHC (DeepSeek-V4)' },
        { value: 'gated', label: 'Gated Residual (Flash-Next)' },
      ],
    },
    {
      id: 'sinkhorn',
      type: 'range',
      label: 'Sinkhorn iterations',
      min: 0,
      max: 20,
      step: 1,
      defaultValue: 20,
      format: (v) => `${v} iters`,
    },
  ],
  beats: [
    {
      shortTitle: 'One stream',
      stat: 'Qwen3-4B: 1 residual stream (2,560 wide)',
      rig: {
        camPos: [-3, 0, 21], camTarget: [0, 0, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.2, focusCol: 3, streamPulse: 1,
      },
    },
    {
      shortTitle: 'Four lanes, blended',
      stat: 'DeepSeek-V4 (2026) · 4 lanes · illustrative weights',
      rig: {
        camPos: [1, 0.5, 14.5], camTarget: [0, 0, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.42, focusCol: 3, laneSplit: 1, laneMix: 0.25,
      },
    },
    {
      shortTitle: 'Written back, mixed',
      stat: 'DeepSeek-V4 mHC · 4×4 mixing matrix · illustrative weights',
      rig: {
        camPos: [3, 1.4, 12.5], camTarget: [0, -0.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.48, focusCol: 3, laneSplit: 1, laneMix: 1,
      },
    },
    {
      shortTitle: 'Close to balanced',
      stat: '20 Sinkhorn iters · row & col sums ≈ 1 · illustrative weights',
      rig: {
        camPos: [3, 1.4, 12.5], camTarget: [0, -0.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.48, focusCol: 3, laneSplit: 1, laneMix: 1,
      },
    },
    {
      shortTitle: 'No mixing matrix',
      stat: 'Qwen3.8-Flash-Next (2026) · Gated Residual · no matrix',
      rig: {
        camPos: [-1, 1.0, 13.5], camTarget: [0, -0.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3, laneSplit: 1, laneMix: 0, laneGated: 0.7,
      },
    },
    {
      shortTitle: 'Written with one dial',
      stat: '4 write dials (0 to 2) · old lanes added unchanged',
      rig: {
        camPos: [-1, 1.0, 13.5], camTarget: [0, -0.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.45, focusCol: 3, laneSplit: 1, laneMix: 0, laneGated: 1,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    if (values.design === 'mhc') return { laneSplit: 1, laneMix: 1, laneGated: 0, streamPulse: 0 };
    if (values.design === 'gated') return { laneSplit: 1, laneMix: 0, laneGated: 1, streamPulse: 0 };
    return {};
  },
  renderInspector(host, { beatIndex, values }) {
    const mode = values.design === 'auto' ? (beatIndex >= 4 ? 'gated' : 'mhc') : values.design;
    const isMhc = mode === 'mhc';

    host.append(kpiRow(isMhc ? [
      { label: 'Model', value: 'DeepSeek-V4', sub: 'mHC (2026)', tone: 'attn' },
      { label: 'Residual lanes', value: `${V4.hcStreams}`, sub: 'all equal full-size vectors', tone: 'accent' },
      { label: 'Mixing step', value: '4 × 4 matrix', sub: `${V4.hcSinkhornIters} Sinkhorn iterations`, tone: '' },
      { label: 'Row / col sums', value: 'about 1', sub: 'approximate doubly stochastic', tone: 'accent' },
    ] : [
      { label: 'Model', value: 'Flash-Next', sub: 'Gated Residual (2026)', tone: 'attn' },
      { label: 'Residual lanes', value: `${FN.hcStreams}`, sub: 'all equal full-size vectors', tone: 'accent' },
      { label: 'Mixing matrix', value: 'None', sub: 'old lanes added unchanged', tone: '' },
      { label: 'Read / Write', value: 'Avg / 0..2', sub: 'gated mean · 1 scalar dial / lane', tone: 'accent' },
    ]));

    const svg = svgEl('svg', { viewBox: '0 0 600 138', class: 'insp-svg', role: 'img', 'aria-label': isMhc ? 'mHC 4 by 4 Sinkhorn mixing matrix' : 'Gated Residual read average and 0 to 2 write dials' });
    if (isMhc) {
      const mat = sinkhornMatrix(values.sinkhorn);
      svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
        `mHC 4×4 MIXING MATRIX AFTER ${values.sinkhorn} SINKHORN ITERATIONS (ILLUSTRATIVE WEIGHTS)`));

      const cell = 24;
      const ox = 8;
      const oy = 32;
      svg.append(svgEl('text', { x: ox + 4 * (cell + 4) + 6, y: oy - 6, fill: 'var(--dim)', 'font-size': 9, 'font-family': 'var(--mono)' }, 'row sum (~1)'));
      for (let r = 0; r < 4; r += 1) {
        let rSum = 0;
        for (let c = 0; c < 4; c += 1) {
          const w = mat[r][c];
          rSum += w;
          svg.append(svgEl('rect', {
            x: ox + c * (cell + 4), y: oy + r * (cell + 2), width: cell, height: cell - 2, rx: 3,
            fill: 'var(--flow)', 'fill-opacity': Math.min(0.92, 0.12 + w * 0.9), stroke: 'var(--line)',
          }));
          svg.append(svgEl('text', {
            x: ox + c * (cell + 4) + cell / 2, y: oy + r * (cell + 2) + 14.5, 'text-anchor': 'middle',
            fill: w > 0.42 ? 'var(--bg)' : 'var(--ink)', 'font-size': 9, 'font-family': 'var(--mono)',
          }, w.toFixed(2)));
        }
        svg.append(svgEl('text', {
          x: ox + 4 * (cell + 4) + 8, y: oy + r * (cell + 2) + 14.5,
          fill: 'var(--ink)', 'font-size': 9.5, 'font-family': 'var(--mono)',
        }, `≈ ${rSum.toFixed(2)}`));
      }

      // Right summary panel
      svg.append(svgEl('rect', { x: 224, y: 24, width: 372, height: 108, rx: 5, fill: 'var(--bg)', stroke: 'var(--line)' }));
      svg.append(svgEl('text', { x: 238, y: 44, fill: 'var(--ink)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, 'WHY CONSTRAIN THE 4×4 MATRIX?'));
      svg.append(svgEl('text', { x: 238, y: 64, fill: 'var(--ink2)', 'font-size': 10.5 }, 'Unconstrained mixing can amplify or shrink lanes'));
      svg.append(svgEl('text', { x: 238, y: 81, fill: 'var(--ink2)', 'font-size': 10.5 }, 'over dozens of layers. 20 Sinkhorn steps push'));
      svg.append(svgEl('text', { x: 238, y: 98, fill: 'var(--ink2)', 'font-size': 10.5 }, 'rows & columns toward about 1 to keep'));
      svg.append(svgEl('text', { x: 238, y: 115, fill: 'var(--ink2)', 'font-size': 10.5 }, 'identity-like stability in very deep stacks.'));
    } else {
      svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
        'GATED RESIDUAL (FLASH-NEXT) · NO MIXING MATRIX · ILLUSTRATIVE WEIGHTS'));
      const dials = [0.42, 1.38, 0.85, 1.72];
      for (let l = 0; l < 4; l += 1) {
        const y = 24 + l * 25;
        svg.append(svgEl('text', { x: 0, y: y + 14, fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `Lane ${l + 1}`));
        // Straight unchanged lane arrow
        svg.append(svgEl('line', { x1: 52, y1: y + 10, x2: 265, y2: y + 10, stroke: 'var(--flow)', 'stroke-width': 2 }));
        svg.append(svgEl('text', { x: 158, y: y + 7, 'text-anchor': 'middle', fill: 'var(--dim)', 'font-size': 8.5, 'font-family': 'var(--mono)' }, 'old lane added unchanged'));

        // Write dial meter (0 to 2)
        svg.append(svgEl('rect', { x: 286, y: y + 2, width: 164, height: 15, rx: 3, fill: 'var(--bg)', stroke: 'var(--line)' }));
        svg.append(svgEl('rect', { x: 286, y: y + 2, width: (dials[l] / 2) * 164, height: 15, rx: 3, fill: 'var(--attn)', 'fill-opacity': 0.85 }));
        svg.append(svgEl('text', { x: 458, y: y + 13.5, fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `dial ${dials[l].toFixed(2)} (0..2)`));
      }
      svg.append(svgEl('text', { x: 286, y: 132, fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)' }, 'Read: per-element sigmoid gates, then average (mean of 4, not sum).'));
    }
    host.append(svg);

    host.append(noteText('Illustrative weights. All 4 lanes have equal full vector width. Neither design is claimed to save memory or beat the other.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
