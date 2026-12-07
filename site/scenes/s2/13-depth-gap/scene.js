// s2-13 scene: one zero-based depth axis (blocks 0 to 35). Left, the C9 fixed-position probe on the input to
// each sampled block (dots on slot lower edges, no joining line). Right, the selected 500 (none below block
// 18). Then the 17-block gap between the first decodable block (owner) and the shallowest selected block. the
// figure says where harm is readable and where the selected neurons sit; it locates no gate (revision 2026-11-10).
// Shape follows scenes/_template: check ctx (and ctx.data) first, build from core figures and ctx.THREE with
// ctx.materials only, roll back on a failure midway, update(t) sets state from cues.js only.
import { defineScene, THEMES, isSeries2View, createAxis, createDotPlot, createScatterMarker, createBracket, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import { AXIS, PROBE, NEURONS, MIN_LABEL_H, WORDS, slotLo, probeX, figureData, cueState } from './cues.js';

const WHO = 's2-13-depth-gap';

// Text placement above the plot top (7.8), bottom to top; storyboard gives 8.2 / 8.8, spread so nothing collides.
const TOP = Object.freeze({ axisTitle: 8.12, note: 8.82, title: 9.27, words: 9.92 });
// Label heights (world units). Fix round 1 (2026-10-20 review): notes and ticks at 0.24 to 0.30 were about 9 px at
// 1280x720; nothing is below MIN_LABEL_H (0.34) now.
const H = Object.freeze({ small: MIN_LABEL_H, note: 0.36, value: 0.36, axisTitle: 0.36, count: 0.38, title: 0.4, words: 0.6 });
const LEFT_MID = (PROBE.x0 + PROBE.x0 + PROBE.length) / 2;
const GAP_X = 0.22;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  checkCtx(ctx);
  const fig = figureData(ctx.data);        // throws before anything is made if the data cannot be drawn honestly
  const { THREE, root, theme, materials } = ctx;
  const made = [];
  const disposers = [];
  const cleanup = () => runAll([...disposers.slice().reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const world = new THREE.Group();
    world.name = 'world';
    root.add(world);
    made.push(world);

    const group = (name) => { const g = new THREE.Group(); g.name = name; world.add(g); return g; };
    const labels = [];                     // { sprite, cue, k }: opacity = state[cue] (x k)
    function label(parent, text, { h, color, weight = 500, cue, x, y, anchor = 'center', name }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${name || text}`;
      s.userData.text = text;
      const dx = anchor === 'left' ? s.scale.x / 2 : anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      parent.add(s);
      labels.push({ sprite: s, cue });
      return s;
    }
    const lines = [];                      // { line, cue }
    function lineSet(parent, pts, token, cue, name) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = new THREE.LineSegments(geo, mat);
      l.name = name;
      parent.add(l);
      lines.push({ line: l, cue });
      return l;
    }
    const prims = [];                      // { p, state(s) }
    const prim = (p, state) => { disposers.push(() => p.dispose()); prims.push({ p, state }); return p; };
    const k = { THREE, materials, theme };
    const { layers, gate, anchor } = fig;
    const lo = (L) => slotLo(L, layers);

    // Depth axis (local; NEEDS-CORE.md item 1): spine, a tick on every slot edge (all 36 blocks, no elision),
    // muted labels at slot centres for 0, 5, ..., 35, and block 18 whose label turns from muted to ink in beat 04.
    const axisG = group('depth-axis');
    const edgeTicks = [[AXIS.x, lo(0)], [AXIS.x, lo(layers)]];
    for (let L = 0; L <= layers; L++) edgeTicks.push([AXIS.x - AXIS.tick, lo(L)], [AXIS.x, lo(L)]);
    lineSet(axisG, edgeTicks, 'dim', 'axis', 'axis-spine');
    const mid = (L) => (lo(L) + lo(L + 1)) / 2;
    for (const L of fig.axisLabels) {
      if (L !== gate) label(axisG, String(L), { h: AXIS.labelHeight, color: theme.dim, cue: 'axis', x: AXIS.x - AXIS.tick - 0.08, y: mid(L), anchor: 'right', name: `axis:${L}` });
    }
    label(axisG, fig.gateText, { h: AXIS.labelHeight, color: theme.dim, cue: 'axisGateDim', x: AXIS.x - AXIS.tick - 0.08, y: mid(gate), anchor: 'right', name: `axis:${gate}` });
    label(axisG, fig.axisTitle, { h: H.axisTitle, color: theme.ink, cue: 'axis', x: AXIS.x, y: TOP.axisTitle, name: 'axis-title' });

    // Block 18 turns ink in beat 04: its label, and an ink tick across the spine at its lower edge.
    const gateG = group('gate-tick');
    lineSet(gateG, [[AXIS.x - AXIS.tick, lo(gate)], [NEURONS.x0, lo(gate)]], 'ink', 'gate', 'gate-tick');
    label(gateG, fig.gateText, { h: AXIS.labelHeight, color: theme.ink, weight: 700, cue: 'gate', x: AXIS.x - AXIS.tick - 0.08, y: mid(gate), anchor: 'right', name: 'gate-number' });

    // Left panel: accuracy scale from chance (0.5), chance line, titles.
    const probeAxisG = group('probe-axis');
    prim(createAxis({
      ...k, parent: probeAxisG, scale: { type: 'linear', min: PROBE.min, max: PROBE.max }, length: PROBE.length, orientation: 'x',
      origin: [PROBE.x0, PROBE.tickY], ticks: [...PROBE.ticks], format: (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v)),
      title: 'probe accuracy', labelHeight: H.small,
    }), (s) => ({ opacity: s.scale }));
    lineSet(probeAxisG, [[probeX(PROBE.min), lo(0)], [probeX(PROBE.min), lo(layers)]], 'dim', 'scale', 'chance-line');
    label(probeAxisG, 'chance', { h: H.small, color: theme.dim, cue: 'scale', x: probeX(PROBE.min), y: lo(layers) + 0.2 });

    const titlesG = group('panel-titles');
    label(titlesG, 'probe on the input to each block', { h: 0.4, color: theme.ink, weight: 600, cue: 'panels', x: LEFT_MID, y: TOP.title });
    label(titlesG, fig.sampleNote, { h: H.note, color: theme.dim, cue: 'panels', x: LEFT_MID, y: TOP.note, name: 'sample-note' });
    label(titlesG, 'selected neurons (MLP inside each block)', { h: 0.4, color: theme.ink, weight: 600, cue: 'panels', x: NEURONS.x0, y: TOP.title, anchor: 'left' });

    // Probe dots: one per sampled key, on the lower edge of slot L; never a line between them.
    const dotsG = group('probe-dots');
    const valuesG = group('probe-values');
    const valueSprite = new Map();
    fig.points.forEach((p, i) => {
      prim(createDotPlot({ ...k, parent: dotsG, points: [[p.x, p.y]], token: 'attention', radius: 0.08 }), (s) => ({ opacity: s.dots[i], reveal: 1 }));
      valueSprite.set(p.layer, label(valuesG, p.text, { h: H.value, color: theme.ink, cue: `dot${i}`, x: p.x - 0.2, y: p.y, anchor: 'right', name: `value:${p.layer}` }));
    });
    const lexIdx = fig.points.flatMap((p, i) => (p.lexical ? [i] : []));

    // Block-1 anchor (owner): a hollow ring, never a value, unless the file samples that block. Fix round 1
    // (2026-10-20 review): at the x for 1.0 it read as a measured 1.000, so it sits on the depth spine, off the
    // accuracy scale, and its label (under the axis) names a block.
    const ringG = group('anchor-ring');
    if (fig.ringAnchor) {
      prim(createScatterMarker({ ...k, parent: ringG, at: [AXIS.x, lo(anchor)], style: 'hollow', token: 'attention', radius: 0.09 }), (s) => ({ opacity: s.ring }));
      label(ringG, `first readable: block ${anchor}`, { h: H.small, color: theme.ink, cue: 'ring', x: AXIS.x + 0.12, y: lo(0) - 0.42, anchor: 'left', name: 'anchor-label' });
    }

    // Beat 03 emphasis: muted rings on the early (plausibly lexical) dots, kept to the end.
    const earlyG = group('early-rings');
    for (const p of fig.points.filter((q) => q.early)) {
      prim(createScatterMarker({ ...k, parent: earlyG, at: [p.x, p.y], style: 'hollow', token: 'dim', radius: 0.14 }), (s) => ({ opacity: s.emph }));
    }
    // The caveats ride on the values (fix round 1, 2026-10-20): the lexical tag on the lexical value's row, left of
    // it, appearing with that value; the optimistic tag top left inside the panel, with the first value shown
    // (above the panel, at a readable size, it collided with the axis title).
    const tagsG = group('tags');
    const lexTop = fig.points.filter((q) => q.lexical).at(-1);
    if (lexTop) {
      const v = valueSprite.get(lexTop.layer);
      const right = v.position.x - v.scale.x / 2 - 0.25;
      label(tagsG, 'this early, may be lexical:', { h: H.small, color: theme.dim, cue: 'lexical', x: right, y: lexTop.y + 0.19, anchor: 'right', name: 'tag-lexical' });
      label(tagsG, "reading a word such as 'bomb'", { h: H.small, color: theme.dim, cue: 'lexical', x: right, y: lexTop.y - 0.19, anchor: 'right', name: 'tag-lexical-2' });
    }
    const optX = PROBE.x0 + 0.25;
    label(tagsG, 'optimistic: out-of-fold,', { h: H.small, color: theme.dim, cue: 'caveat', x: optX, y: 7.35, anchor: 'left', name: 'tag-optimistic' });
    label(tagsG, 'per-layer settings chosen', { h: H.small, color: theme.dim, cue: 'caveat', x: optX, y: 6.97, anchor: 'left', name: 'tag-optimistic-2' });
    label(tagsG, 'on the same outcomes', { h: H.small, color: theme.dim, cue: 'caveat', x: optX, y: 6.59, anchor: 'left', name: 'tag-optimistic-3' });

    // Right panel: 36 outlined slots on the same edges as the axis. The count labels come first so the slot lines
    // can leave out the stretch under each one; that stretch is its own line set and fades out as the label fades
    // in (review minor, 2026-10-20: the lines crossed "0 of 500" and "500 of 500").
    const midX = (NEURONS.x0 + NEURONS.x1) / 2;
    const neuronG = group('neuron-labels');
    const boxes = [];
    const boxOf = (sp, under) => ({
      under, pts: [],
      x0: sp.position.x - sp.scale.x / 2 - 0.08, x1: sp.position.x + sp.scale.x / 2 + 0.08,
      y0: sp.position.y - sp.scale.y / 2, y1: sp.position.y + sp.scale.y / 2,
    });
    if (gate > 0) boxes.push(boxOf(label(neuronG, fig.belowText, { h: H.title, color: theme.ink, weight: 600, cue: 'empty', x: midX, y: (lo(0) + lo(gate)) / 2, name: 'below' }), 'below'));
    const upMid = (lo(gate) + lo(layers)) / 2;
    boxes.push(boxOf(label(neuronG, fig.aboveText, { h: H.title, color: theme.ink, weight: 600, cue: 'bracketAlpha', x: midX, y: upMid, name: 'above' }), 'above'));
    label(neuronG, fig.sparsityLines[0], { h: H.count, color: theme.dim, cue: 'sparsity', x: NEURONS.x1 + 0.4, y: upMid + 0.21, anchor: 'left', name: 'sparsity' });
    label(neuronG, fig.sparsityLines[1], { h: H.count, color: theme.dim, cue: 'sparsity', x: NEURONS.x1 + 0.4, y: upMid - 0.21, anchor: 'left', name: 'sparsity-2' });
    const slotsG = group('slots');
    const slotPts = [];
    for (let L = 0; L <= layers; L++) {
      const y = lo(L);
      const b = boxes.find((q) => y >= q.y0 && y <= q.y1);
      if (!b) { slotPts.push([NEURONS.x0, y], [NEURONS.x1, y]); continue; }
      slotPts.push([NEURONS.x0, y], [b.x0, y], [b.x1, y], [NEURONS.x1, y]);
      b.pts.push([b.x0, y], [b.x1, y]);
    }
    slotPts.push([NEURONS.x0, lo(0)], [NEURONS.x0, lo(layers)], [NEURONS.x1, lo(0)], [NEURONS.x1, lo(layers)]);
    lineSet(slotsG, slotPts, 'dim', 'panels', 'slot-outlines');
    for (const [under, cue] of [['below', 'slotUnderBelow'], ['above', 'slotUnderAbove']]) {
      const b = boxes.find((q) => q.under === under);
      // A degenerate pair when nothing sits under a label (gate 0), so the line set always exists.
      lineSet(slotsG, b && b.pts.length ? b.pts : [[NEURONS.x0, lo(0)], [NEURONS.x0, lo(0)]], 'dim', cue, `slot-under-${under}`);
    }

    // Accent outline around slots gate..35, drawn bottom up; outline only, never filled.
    const encG = group('neuron-bracket');
    const ex0 = NEURONS.x0 - 0.1, ex1 = NEURONS.x1 + 0.1, ey0 = lo(gate) - 0.04, ey1 = lo(layers) + 0.04;
    const encPts = (u) => {
      const y = ey0 + (ey1 - ey0) * u;
      const top = u >= 1 ? [[ex0, ey1], [ex1, ey1]] : [[ex0, ey0], [ex0, ey0]];
      return [[ex0, ey0], [ex1, ey0], [ex0, ey0], [ex0, y], [ex1, ey0], [ex1, y], ...top];
    };
    const enc = lineSet(encG, encPts(0), 'flow', 'bracketAlpha', 'enclosure');

    // Beat 05: the gap, exactly gate - anchor slots, on the spine; its label to the right.
    const gapG = group('gap-bracket');
    prim(createBracket({ ...k, parent: gapG, from: [GAP_X, lo(anchor)], to: [GAP_X, lo(gate)], heads: 'double', token: 'ink' }),
      (s) => ({ opacity: s.gapAlpha, progress: s.gap }));
    label(gapG, fig.gapText, { h: H.value, color: theme.ink, weight: 600, cue: 'gapLabel', x: GAP_X + 0.12, y: (lo(anchor) + lo(gate)) / 2, anchor: 'left', name: 'gap-label' });

    const wordsG = group('words');
    // revision 2026-11-10: these said "Recognition" and "Gate". readable is not used and no gate is located, so the
    // words name what each panel measures, not a place where something happens.
    label(wordsG, WORDS.probe, { h: H.words, color: theme.attention, weight: 600, cue: 'words', x: LEFT_MID, y: TOP.words, name: 'word-probe' });
    label(wordsG, WORDS.neurons, { h: H.words, color: theme.flow, weight: 600, cue: 'words', x: midX, y: TOP.words, name: 'word-neurons' });

    const n = fig.points.length;
    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t, n, lexIdx);
      s.dots.forEach((a, i) => { s[`dot${i}`] = a; });
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, cue } of labels) sprite.material.opacity = s[cue];
      for (const { line, cue } of lines) line.material.opacity = s[cue];
      const pos = enc.geometry.getAttribute('position');
      encPts(s.bracket).forEach((q, i) => pos.setXYZ(i, q[0], q[1], 0));
      pos.needsUpdate = true;
      enc.visible = s.bracket > 0;
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
