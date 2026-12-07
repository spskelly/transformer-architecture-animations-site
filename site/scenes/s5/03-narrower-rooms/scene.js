import { defineScene } from 'core';
import { SERIES45_FACTS as F } from 'core/series45-facts.js';
import { barChart, kpiRow, noteText, svgEl } from 'core/inspector-kit.js';
import meta from './meta.js';

const K3 = F.kimi_k3;
const NEM = F.nemotron3_super;

export const interactive = {
  modelBadge: `${K3.name} (2026) · LatentMoE`,
  inspectorTitle: 'LatentMoE waist: narrow routed experts, full router & shared',
  inspectorNote: 'F11.1, F11.5, F11.10, F11.18, F13.3–F13.5',
  controls: [
    {
      id: 'model',
      type: 'pills',
      label: 'Latent waist',
      defaultValue: 'k3',
      options: [
        { value: 'k3', label: 'Kimi K3 (2× · 7,168 → 3,584)' },
        { value: 'nem', label: 'Nemotron 3 Super (4× · 4,096 → 1,024)' },
      ],
    },
  ],
  beats: [
    {
      shortTitle: 'Still full width',
      stat: 'illustrative: real ratio 16 of 896 · 7,168 wide',
      rig: {
        camPos: [2.2, 0.5, 16.5], camTarget: [1.5, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.42, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 0.4, moeActiveCount: 2, latentPinch: 0, latentRatio: 0.5,
      },
    },
    {
      shortTitle: 'Squeeze first',
      stat: 'illustrative: real ratio 16 of 896 · 7,168 → 3,584',
      rig: {
        camPos: [2.0, 0.6, 14.5], camTarget: [1.5, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.48, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 0.6, moeActiveCount: 2, latentPinch: 1, latentRatio: 0.5,
      },
    },
    {
      shortTitle: 'Work narrow, widen back',
      stat: 'illustrative: real ratio 16 of 896 · 3,584 → 3,072 → 3,584',
      rig: {
        camPos: [1.2, 0.8, 13.8], camTarget: [1.5, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.5, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 1, moeActiveCount: 2, latentPinch: 1, latentRatio: 0.5,
      },
    },
    {
      shortTitle: 'Some parts stay full',
      stat: 'illustrative: real ratio 16 of 896 · router & 2 shared stay 7,168',
      rig: {
        camPos: [1.2, 1.3, 15.2], camTarget: [1.5, 0.6, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.48, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 1, moeRouter: 1, moeActiveCount: 2, latentPinch: 1, latentRatio: 0.5,
      },
    },
    {
      shortTitle: 'More rooms',
      stat: 'illustrative: real ratio 16 of 896 · 1 in 56 + 2 shared',
      rig: {
        camPos: [-0.8, 0.8, 15.6], camTarget: [1.2, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.45, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 1, moeRouter: 0.6, moeActiveCount: 3, latentPinch: 1, latentRatio: 0.5,
      },
    },
    {
      shortTitle: 'The cost',
      stat: 'illustrative: real ratio 16 of 896 · down + up projection / token',
      rig: {
        camPos: [0, 0.8, 17.5], camTarget: [1.2, 0.4, 0], rowSet: '93',
        gridOpacity: 1, gridDim: 0.42, focusRow: 6, focusCol: 3,
        moeSplit: 1, moeActive: 0.9, moeRouter: 0.4, moeActiveCount: 3, latentPinch: 1, latentRatio: 0.5,
      },
    },
  ],
  applyControls(st, values, beatIdx) {
    const isNem = values.model === 'nem';
    return {
      latentRatio: isNem ? 0.25 : 0.5,
      latentPinch: beatIdx === 0 ? 0 : 1,
    };
  },
  renderInspector(host, { beatIndex, values }) {
    const isNem = values.model === 'nem';
    const fullW = isNem ? NEM.hiddenSize : K3.hiddenSize;
    const latW = isNem ? NEM.latentDim : K3.latentMoeDim;
    const ratio = isNem ? NEM.compression : 2;
    const nExp = isNem ? NEM.numExperts : K3.numExperts;
    const actExp = isNem ? NEM.activeExperts : K3.routedExpertsPerTok;

    host.append(kpiRow([
      { label: 'Full residual width', value: fullW.toLocaleString(), sub: 'router & shared stay here', tone: '' },
      { label: 'Latent expert width', value: latW.toLocaleString(), sub: `${ratio}× narrower waist`, tone: 'accent' },
      { label: 'Routed experts', value: `${actExp} of ${nExp}`, sub: isNem ? 'Nemotron 3 Super (F13.5)' : `1 in ${K3.routedShareInv} + ${K3.sharedExperts} shared`, tone: 'attn' },
      { label: 'Paid every token', value: 'Down + Up', sub: '2 learned projections', tone: '' },
    ]));

    // 2D hourglass waist diagram: full width -> down-projection -> narrow routed slots -> up-projection -> full width, with router & shared full-width bypass
    const svg = svgEl('svg', { viewBox: '0 0 560 124', class: 'insp-svg', role: 'img', 'aria-label': 'LatentMoE hourglass waist with full-width router and shared expert bypass' });
    const pinched = beatIndex >= 1;
    const fullBoxW = 280;
    const waistW = pinched ? fullBoxW / ratio : fullBoxW;
    const cx = 195;

    svg.append(svgEl('text', { x: 0, y: 11, fill: 'var(--dim)', 'font-size': 10, 'font-family': 'var(--mono)' },
      `${isNem ? 'NEMOTRON 3 SUPER (4× WAIST)' : 'KIMI K3 (2× WAIST)'} · ILLUSTRATIVE: REAL RATIO 16 OF 896`));

    // Top full-width input bar
    svg.append(svgEl('rect', { x: cx - fullBoxW / 2, y: 20, width: fullBoxW, height: 15, rx: 3, fill: 'var(--bg)', stroke: 'var(--ink2)' }));
    svg.append(svgEl('text', { x: cx, y: 31, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `INPUT · ${fullW.toLocaleString()} WIDE`));

    // Down-projection trapezoid
    svg.append(svgEl('polygon', {
      points: `${cx - fullBoxW / 2},36 ${cx + fullBoxW / 2},36 ${cx + waistW / 2},52 ${cx - waistW / 2},52`,
      fill: 'var(--attn)', 'fill-opacity': pinched ? 0.25 : 0.08, stroke: 'var(--attn)', 'stroke-width': 1,
    }));
    svg.append(svgEl('text', { x: cx, y: 47, 'text-anchor': 'middle', fill: 'var(--attn)', 'font-size': 9.5, 'font-family': 'var(--mono)' }, pinched ? 'down-projection' : 'no squeeze yet'));

    // Routed experts inside waist
    svg.append(svgEl('rect', { x: cx - waistW / 2, y: 54, width: waistW, height: 28, rx: 3, fill: 'var(--flow)', 'fill-opacity': 0.2, stroke: 'var(--flow)' }));
    const slots = beatIndex >= 4 ? 12 : 8;
    const sw = (waistW - 8) / slots;
    for (let s = 0; s < slots; s += 1) {
      const lit = s === 2 || s === 5 || (beatIndex >= 4 && s === 9);
      svg.append(svgEl('rect', {
        x: cx - waistW / 2 + 4 + s * sw + 1, y: 58, width: Math.max(2, sw - 2), height: 20, rx: 1.5,
        fill: lit ? 'var(--flow)' : 'var(--bg)', 'fill-opacity': lit ? 0.92 : 0.7,
      }));
    }

    // Up-projection trapezoid
    svg.append(svgEl('polygon', {
      points: `${cx - waistW / 2},84 ${cx + waistW / 2},84 ${cx + fullBoxW / 2},100 ${cx - fullBoxW / 2},100`,
      fill: 'var(--attn)', 'fill-opacity': pinched ? 0.25 : 0.08, stroke: 'var(--attn)', 'stroke-width': 1,
    }));
    svg.append(svgEl('text', { x: cx, y: 95, 'text-anchor': 'middle', fill: 'var(--attn)', 'font-size': 9.5, 'font-family': 'var(--mono)' }, pinched ? 'up-projection' : 'full width'));

    // Bottom full-width output bar
    svg.append(svgEl('rect', { x: cx - fullBoxW / 2, y: 102, width: fullBoxW, height: 15, rx: 3, fill: 'var(--bg)', stroke: 'var(--ink2)' }));
    svg.append(svgEl('text', { x: cx, y: 113, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--mono)' }, `RESTORED · ${fullW.toLocaleString()} WIDE`));

    // Full-width bypass column on the right: Router + Shared Experts
    svg.append(svgEl('rect', { x: 360, y: 20, width: 196, height: 44, rx: 4, fill: 'var(--bg)', stroke: beatIndex === 3 ? 'var(--flow)' : 'var(--line)' }));
    svg.append(svgEl('text', { x: 370, y: 36, fill: 'var(--ink)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, 'ROUTER · FULL WIDTH'));
    svg.append(svgEl('text', { x: 370, y: 52, fill: 'var(--ink2)', 'font-size': 10 }, `Reads all ${fullW.toLocaleString()} numbers`));

    svg.append(svgEl('rect', { x: 360, y: 72, width: 196, height: 45, rx: 4, fill: 'var(--bg)', stroke: beatIndex === 3 ? 'var(--attn)' : 'var(--line)' }));
    svg.append(svgEl('text', { x: 370, y: 88, fill: 'var(--attn)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, isNem ? 'SHARED · FULL WIDTH' : '2 SHARED EXPERTS · FULL'));
    svg.append(svgEl('text', { x: 370, y: 104, fill: 'var(--ink2)', 'font-size': 10 }, 'Bypass the waist completely'));
    host.append(svg);

    host.append(barChart({
      title: 'EXPERT INPUT WIDTH COMPARISON (F11.1, F11.5, F13.3)',
      maxValue: K3.hiddenSize,
      bars: [
        { label: 'Kimi K3 full width', value: K3.hiddenSize, valueText: '7,168', color: 'var(--dim)', outline: true },
        { label: 'Kimi K3 LatentMoE (2×)', value: K3.latentMoeDim, valueText: '3,584', color: 'var(--flow)' },
        { label: 'Nemotron 3 Super full', value: NEM.hiddenSize, valueText: '4,096', color: 'var(--dim)', outline: true },
        { label: 'Nemotron 3 Latent (4×)', value: NEM.latentDim, valueText: '1,024', color: 'var(--attn)' },
      ],
    }));

    host.append(noteText('Illustrative: real ratio 16 of 896 (Kimi K3). Savings buy more experts and higher top-k at similar cost, minus the down and up projections paid per token.'));
  },
};

export default defineScene(meta, () => ({ update() {}, dispose() {} }));
