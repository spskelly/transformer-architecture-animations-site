// s2-11 scene: where the 500 selected neurons sit on a zero-based, true-scale depth axis (layers 0 to 35).
// Band brackets on the axis, one count bar per non-empty band (constant thickness), a readout table (band, count,
// per-layer average), the 252 bracket over the top three rows, and the C12 importance tags.
// Shape follows scenes/_template: check ctx (and ctx.data) first, build from core figures and ctx.THREE with
// ctx.materials only, roll back on a failure midway, update(t) sets state from cues.js only.
import { defineScene, THEMES, isSeries2View, createBar, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import { AXIS, BRACKET, BAR, TABLE, CUM, TAG, HATCH, SCALE_NOTE, MIN_LABEL_H, slotLo, slotMid, figureData, cueState } from './cues.js';

const WHO = 's2-11-where-they-sit';
const H = Object.freeze({ small: MIN_LABEL_H, count: 0.5, title: 0.5 });
// Opacity of the warn hatch on the empty layers (both themes; "vanishes or dominates" check in the shot loop).
// Light is ink on paper: the attention line at 0.3 nearly vanished on the warm paper (shot 2026-10-20, light-16.4).
// Dark 0.3 -> 0.5 (review fix round 1, 2026-10-20): at 0.3 the dark hatch striped orange/grey (moire under bloom).
const HATCH_ALPHA = Object.freeze({ dark: 0.5, light: 0.6 });
// Late bars dim to 60% in beat 04 (storyboard); cueState.lateDim goes 1 -> 0.6.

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

/** A bracket "]" facing left: bottom tick, shaft drawn up to progress u, top tick when it arrives (6 points). */
function bracketPts(x, y0, y1, tick, u) {
  const y = y0 + (y1 - y0) * u;
  const top = u >= 1 ? [[x, y1], [x - tick, y1]] : [[x, y0], [x, y0]];
  return [[x - tick, y0], [x, y0], [x, y0], [x, y], ...top];
}

/** Axis spine to progress u with a tick on every slot edge it has reached (2 + 2 x (layers + 1) points). */
function spinePts(layers, u) {
  const top = AXIS.y0 + AXIS.length * u;
  const pts = [[AXIS.x, AXIS.y0], [AXIS.x, top]];
  for (let L = 0; L <= layers; L++) {
    const y = slotLo(L, layers);
    pts.push(...(y <= top + 1e-9 ? [[AXIS.x - AXIS.tick, y], [AXIS.x, y]] : [[AXIS.x, AXIS.y0], [AXIS.x, AXIS.y0]]));
  }
  return pts;
}

/** Diagonal hatch lines clipped to [x0, x1] x [y0, y1]. */
function hatchPts(x0, x1, y0, y1, step) {
  const pts = [];
  for (let c = x0 - y1; c <= x1 - y0; c += step) {
    const ya = Math.max(y0, x0 - c);
    const yb = Math.min(y1, x1 - c);
    if (yb - ya > 1e-6) pts.push([ya + c, ya], [yb + c, yb]);
  }
  return pts;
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
    const labels = [];                     // { sprite, alpha(s) }
    function label(parent, text, { h = H.small, color, weight = 500, alpha, x, y, anchor = 'center', name }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${name || text}`;
      s.userData.text = text;
      const dx = anchor === 'left' ? s.scale.x / 2 : anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      parent.add(s);
      labels.push({ sprite: s, alpha });
      return s;
    }
    const lines = [];                      // { line, alpha(s), pts?(s) }
    function lineSet(parent, pts, token, alpha, name, { loop = false, ptsAt = null } = {}) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = loop ? new THREE.LineLoop(geo, mat) : new THREE.LineSegments(geo, mat);
      l.name = name;
      parent.add(l);
      lines.push({ line: l, alpha, ptsAt });
      return l;
    }
    const prims = [];                      // { p, state(s) }
    const prim = (p, state) => { disposers.push(() => p.dispose()); prims.push({ p, state }); return p; };
    const k = { THREE, materials, theme };
    const { layers, gate } = fig;
    const lo = (L) => slotLo(L, layers);

    // Depth axis: spine and a tick on every slot edge (all 36 layers, no elision), drawn bottom to top; zero-based
    // labels at slot centres, each appearing as the spine reaches it; 18 turns from muted to ink in beat 02.
    const axisG = group('depth-axis');
    lineSet(axisG, spinePts(layers, 0), 'dim', (s) => s.axisAlpha, 'axis-spine', { ptsAt: (s) => spinePts(layers, s.axis) });
    const reach = (s, y) => Math.min(1, Math.max(0, (AXIS.y0 + AXIS.length * s.axis - y) / 0.3 + 1));
    for (const L of fig.axisLabels) {
      const y = slotMid(L, layers);
      const cue = L === gate ? (s) => s.axisGateDim * reach(s, y) : (s) => s.axisAlpha * reach(s, y);
      label(axisG, String(L), { color: theme.dim, alpha: cue, x: AXIS.x - AXIS.tick - 0.1, y, anchor: 'right', name: `axis:${L}` });
    }
    label(axisG, fig.axisTitle, { h: H.title, color: theme.ink, alpha: (s) => s.title, x: AXIS.x, y: AXIS.titleY, name: 'axis-title' });

    const gateG = group('gate-tick');
    lineSet(gateG, [[AXIS.x - AXIS.tick - 0.04, lo(gate)], [AXIS.x + 0.16, lo(gate)]], 'ink', (s) => s.gate, 'gate-tick');
    if (fig.axisLabels.includes(gate)) {
      label(gateG, String(gate), { color: theme.ink, weight: 700, alpha: (s) => s.gate, x: AXIS.x - AXIS.tick - 0.1, y: slotMid(gate, layers), anchor: 'right', name: 'gate-number' });
    }

    // Warn hatch over the empty layers (attention token: no warn figure token yet, NEEDS-CORE.md item 1).
    const hatchG = group('hatch');
    if (gate > 0) lineSet(hatchG, hatchPts(HATCH.x0, HATCH.x1, lo(0), lo(gate), HATCH.step), 'attention', (s) => s.hatch * HATCH_ALPHA[theme.name], 'hatch-lines');

    // Band brackets on the axis, one per band.
    const bracketG = group('band-brackets');
    for (const b of fig.bands) {
      const y0 = b.y0 + BRACKET.inset, y1 = b.y1 - BRACKET.inset;
      const [u, a] = b.below ? ['lowBracket', 'lowBracketAlpha'] : ['upBracket', 'upBracketAlpha'];
      lineSet(bracketG, bracketPts(BRACKET.x, y0, y1, BRACKET.tick, 0), 'ink', (s) => s[a], `bracket:${b.label}`,
        { ptsAt: (s) => bracketPts(BRACKET.x, y0, y1, BRACKET.tick, s[u]) });
    }

    // Count bars (non-empty bands only; the empty band never has a bar), leaders, and the readout table rows.
    const barsG = group('bars');
    const leadG = group('leaders');
    const tableG = group('table');
    for (const b of fig.bands) {
      const rowA = b.hasBar ? (s) => s.rows[b.bar] : b.below ? (s) => s.zero : (s) => s.upZero;
      if (b.hasBar) {
        const bar = createBar({ ...k, parent: barsG, origin: [BAR.x0, b.mid], length: b.length, thickness: BAR.thickness, variant: 'fill', token: 'flow' });
        bar.group.name = `bar:${b.label}`;
        prim(bar, (s) => ({ opacity: s.bars[b.bar] * (b.late ? s.lateDim : 1), progress: s.grow[b.bar] }));
        lineSet(leadG, [[BAR.x0 + b.length + 0.1, b.mid], [TABLE.nameX - 0.15, b.rowY]], 'dim', rowA, `leader:${b.label}`);
      }
      label(tableG, b.name, { color: theme.dim, alpha: rowA, x: TABLE.nameX, y: b.rowY, anchor: 'left', name: `name:${b.label}` });
      label(tableG, b.countText, { h: H.count, color: theme.ink, weight: 700, alpha: rowA, x: TABLE.countX, y: b.rowY, anchor: 'right', name: `count:${b.label}` });
      if (b.avgText) label(tableG, b.avgText, { color: theme.dim, alpha: rowA, x: TABLE.avgX, y: b.rowY, anchor: 'left', name: `avg:${b.label}` });
    }

    // Scale note (rides on the bars; ink copy takes over in beat 05).
    const noteG = group('scale-note');
    fig.scaleNote.forEach((line, i) => {
      const y = SCALE_NOTE.y - i * SCALE_NOTE.lineGap;
      label(noteG, line, { color: theme.dim, alpha: (s) => s.scaleDim, x: SCALE_NOTE.x, y, anchor: 'left', name: `scale-note:${i}` });
      label(noteG, line, { color: theme.ink, alpha: (s) => s.scaleInk, x: SCALE_NOTE.x, y, anchor: 'left', name: `scale-note-ink:${i}` });
    });

    // Beat 03: bracket over the rows of layers 31 to 35, label 252.
    const cumG = group('cum-bracket');
    const { cum } = fig;
    lineSet(cumG, bracketPts(CUM.x, cum.y0, cum.y1, CUM.tick, 0), 'ink', (s) => s.cumAlpha, 'cum-line',
      { ptsAt: (s) => bracketPts(CUM.x, cum.y0, cum.y1, CUM.tick, s.cum) });
    label(cumG, cum.text, { h: H.count, color: theme.ink, weight: 700, alpha: (s) => s.cumLabel, x: CUM.x + 0.15, y: (cum.y0 + cum.y1) / 2, anchor: 'left', name: 'cum-label' });

    // Beat 04: importance tags, on to the end. Warn-outlined tag beside the late rows, muted tag beside the early.
    const tagG = group('tags');
    const tagMid = (cum.y0 + cum.y1) / 2;
    const tagSprites = fig.lateTag.map((line, i) => label(tagG, line, { color: theme.ink, alpha: (s) => s.tagLate, x: TAG.x,
      y: tagMid + ((fig.lateTag.length - 1) / 2 - i) * TAG.lineGap, anchor: 'left', name: `tag-late:${i}` }));
    const bx1 = Math.max(...tagSprites.map((sp) => sp.position.x + sp.scale.x / 2)) + TAG.pad;
    const by1 = tagSprites[0].position.y + MIN_LABEL_H / 2 + TAG.pad * 0.5;
    const by0 = tagSprites.at(-1).position.y - MIN_LABEL_H / 2 - TAG.pad * 0.5;
    const bx0 = TAG.x - TAG.pad;
    lineSet(tagG, [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]], 'attention', (s) => s.tagLate, 'tag-outline', { loop: true });
    const earlyRows = fig.bands.filter((b) => b.early);
    if (earlyRows.length) {
      const y = earlyRows.reduce((a, b) => a + b.rowY, 0) / earlyRows.length;
      label(tagG, fig.earlyTag, { color: theme.dim, alpha: (s) => s.tagEarly, x: TAG.x, y, anchor: 'left', name: 'tag-early' });
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t, fig.barCount);
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, alpha } of labels) sprite.material.opacity = alpha(s);
      for (const { line, alpha, ptsAt } of lines) {
        line.material.opacity = alpha(s);
        if (ptsAt) {
          const pos = line.geometry.getAttribute('position');
          ptsAt(s).forEach((q, i) => pos.setXYZ(i, q[0], q[1], 0));
          pos.needsUpdate = true;
        }
      }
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
