import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const G4D = F.gemma4_drafter;

export const interactive = {
  modelBadge: 'MTP (Qwen3.8-27B / DeepSeek-V3) · Gemma 4 drafter',
  inspectorTitle: 'Multi-token prediction & speculative verification',
  inspectorNote: 'F8.1–F8.3, F15.7, F16.2 · drafted tokens illustrative',
  controls: [
    {
      id: 'draftOutcome',
      type: 'pills',
      label: 'Verification check',
      defaultValue: 'accept',
      options: [
        { value: 'accept', label: 'Draft accepted (2 tokens kept)' },
        { value: 'reject', label: 'Draft rejected (main token replaces)' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'One word at a time',
      stat: 'Standard decoding: 1 forward pass → 1 token',
      rig: {
        camPos: [5.8, 2.0, 22], camTarget: [3.8, 1.8, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.25, focusCol: 5, streamPulse: 0.85,
      },
    },
    {
      shortTitle: 'An extra layer',
      stat: 'Qwen3.8-27B: 1 MTP layer · DeepSeek-V3: 1 MTP layer',
      rig: {
        camPos: [5.8, 3.8, 19.5], camTarget: [3.8, 3.4, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.35, focusCol: 5, mtpLayer: 1,
      },
    },
    {
      shortTitle: 'In training (DeepSeek-V3)',
      stat: 'training · 2 targets per position (DeepSeek-V3 report)',
      rig: {
        camPos: [0, 3.0, 24], camTarget: [0, 2.8, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.32, mtpLayer: 1, mtpTraining: 1,
      },
    },
    {
      shortTitle: 'Dropped or drafted',
      stat: 'writing · illustrative: a draft can also be rejected',
      rig: {
        camPos: [6.8, 3.4, 19.8], camTarget: [4.8, 3.2, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.35, focusCol: 5, mtpLayer: 1, mtpTraining: 0,
      },
    },
    {
      shortTitle: 'A separate drafter',
      stat: `Gemma 4: separate ${G4D.layers}-layer drafter (${G4D.minParamsM}M–${G4D.maxParamsM}M params) reads cache`,
      rig: {
        camPos: [8.6, 3.0, 22.5], camTarget: [5.8, 2.6, 0], rowSet: 'hidden',
        gridOpacity: 1, gridDim: 0.38, cacheVisible: 0.85, cacheScale: 0.85,
        mtpLayer: 0, mtpDrafter: 1,
      },
    },
  ],
  renderInspector(host, { beatIndex, values }) {
    const accepted = values.draftOutcome === 'accept';
    const isDrafter = beatIndex === 4;

    host.append(kpiRow(isDrafter ? [
      { label: 'Gemma 4 drafter', value: `${G4D.layers} layers`, sub: '3 local + 1 global attention', tone: 'attn' },
      { label: 'Drafter size', value: `${G4D.minParamsM}–${G4D.maxParamsM}M`, sub: 'by model size (E2B to 31B)', tone: 'accent' },
      { label: 'Cache direction', value: 'Read-only', sub: 'cross-attends to main cache', tone: '' },
      { label: 'Architecture', value: 'Separate', sub: 'outside the main model stack', tone: '' },
    ] : [
      { label: 'MTP layers (config)', value: '1', sub: 'Qwen3.8-27B & DeepSeek-V3', tone: 'accent' },
      { label: 'Training role', value: '+1 token', sub: 'DeepSeek-V3 report: improve main', tone: 'attn' },
      { label: 'Inference options', value: 'Drop / Draft', sub: 'per DeepSeek-V3 report', tone: '' },
      { label: 'Draft verification', value: accepted ? 'Accepted' : 'Rejected', sub: 'main model checks every draft', tone: accepted ? 'accent' : '' },
    ]));

    // 2D token stream & verification schematic
    const svg = svgEl('svg', { viewBox: '0 0 560 112', class: 'insp-svg', role: 'img', 'aria-label': 'Multi-token prediction and speculative draft verification' });
    if (!isDrafter) {
      const modeTag = beatIndex === 2
        ? 'TRAINING (DEEPSEEK-V3 REPORT): GHOST MTP MODULE ON EVERY COLUMN'
        : 'WRITING / SPECULATIVE CHECK · ILLUSTRATIVE: A DRAFT CAN ALSO BE REJECTED';
      svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' }, modeTag));

      const prefix = ['The', 'cat', 'sat', 'on', 'the'];
      prefix.forEach((tok, i) => {
        svg.append(svgEl('rect', { x: i * 54, y: 34, width: 48, height: 28, rx: 4, fill: 'var(--bg)', stroke: 'var(--line)' }));
        svg.append(svgEl('text', { x: i * 54 + 24, y: 52, 'text-anchor': 'middle', fill: 'var(--ink2)', 'font-size': 11, 'font-family': 'var(--mono)' }, tok));
      });

      // Main model emitted token ("mat")
      svg.append(svgEl('rect', { x: 274, y: 34, width: 66, height: 28, rx: 4, fill: 'var(--flow)', 'fill-opacity': 0.85 }));
      svg.append(svgEl('text', { x: 307, y: 52, 'text-anchor': 'middle', fill: 'var(--bg)', 'font-size': 11.5, 'font-family': 'var(--mono)' }, 'mat'));
      svg.append(svgEl('text', { x: 307, y: 76, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 9.5, 'font-family': 'var(--mono)' }, 'main output'));

      if (beatIndex >= 1) {
        // Dimmer drafted token (".")
        const draftStroke = accepted ? 'var(--attn)' : 'var(--warn, #e06c75)';
        svg.append(svgEl('rect', {
          x: 350, y: 34, width: 84, height: 28, rx: 4,
          fill: 'var(--bg)', stroke: draftStroke, 'stroke-width': 1.5,
          'stroke-dasharray': accepted ? '3 2' : '2 2',
        }));
        svg.append(svgEl('text', {
          x: 392, y: 52, 'text-anchor': 'middle',
          fill: draftStroke, 'font-size': 11.5, 'font-family': 'var(--mono)',
          'text-decoration': accepted ? null : 'line-through',
        }, accepted ? 'draft: "."' : 'draft: "!"'));
        svg.append(svgEl('text', { x: 392, y: 76, 'text-anchor': 'middle', fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)' },
          accepted ? '✓ verified' : '✗ rejected'));

        // Result box
        svg.append(svgEl('rect', { x: 446, y: 30, width: 112, height: 36, rx: 4, fill: 'var(--bg)', stroke: 'var(--line)' }));
        svg.append(svgEl('text', { x: 502, y: 46, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' },
          accepted ? 'KEEP BOTH' : 'KEEP MAIN ONLY'));
        svg.append(svgEl('text', { x: 502, y: 59, 'text-anchor': 'middle', fill: 'var(--ink2)', 'font-size': 9.5 },
          accepted ? '"mat" + "."' : 'replace with "."'));
      }
      svg.append(svgEl('text', { x: 0, y: 102, fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)' },
        'Drafted word and acceptance are illustrative. No inference claim is made for how Qwen3.8-27B uses its MTP layer.'));
    } else {
      svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
        'GEMMA 4 (2026) · SEPARATE 4-LAYER DRAFTER READING MAIN MODEL KV CACHE'));
      svg.append(svgEl('rect', { x: 0, y: 24, width: 180, height: 64, rx: 5, fill: 'var(--bg)', stroke: 'var(--flow)' }));
      svg.append(svgEl('text', { x: 90, y: 48, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 11, 'font-family': 'var(--mono)' }, 'MAIN MODEL'));
      svg.append(svgEl('text', { x: 90, y: 66, 'text-anchor': 'middle', fill: 'var(--ink2)', 'font-size': 10 }, 'Produces KV cache'));

      svg.append(svgEl('rect', { x: 204, y: 28, width: 112, height: 56, rx: 5, fill: 'var(--bg)', stroke: 'var(--attn)' }));
      svg.append(svgEl('text', { x: 260, y: 52, 'text-anchor': 'middle', fill: 'var(--attn)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, 'KV CACHE'));
      svg.append(svgEl('text', { x: 260, y: 68, 'text-anchor': 'middle', fill: 'var(--dim)', 'font-size': 9.5 }, 'read by drafter'));

      // Arrow INTO drafter from cache (reads, does not write)
      svg.append(svgEl('path', { d: 'M318,56 L362,56', stroke: 'var(--attn)', 'stroke-width': 2, fill: 'none' }));
      svg.append(svgEl('polygon', { points: '362,52 370,56 362,60', fill: 'var(--attn)' }));

      svg.append(svgEl('rect', { x: 372, y: 24, width: 186, height: 64, rx: 5, fill: 'var(--bg)', stroke: 'var(--attn)', 'stroke-width': 1.5 }));
      svg.append(svgEl('text', { x: 465, y: 46, 'text-anchor': 'middle', fill: 'var(--attn)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, '4-LAYER DRAFTER'));
      svg.append(svgEl('text', { x: 465, y: 62, 'text-anchor': 'middle', fill: 'var(--ink2)', 'font-size': 10 }, '3 local + 1 global · 76M–500M'));
      svg.append(svgEl('text', { x: 465, y: 76, 'text-anchor': 'middle', fill: 'var(--dim)', 'font-size': 9.5 }, 'Cross-attends to main cache'));
    }
    host.append(svg);

    host.append(noteText('Attribution (F8.2): training purpose, dropping at inference, and speculative decoding are from the DeepSeek-V3 report. No acceptance rate is stated.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
