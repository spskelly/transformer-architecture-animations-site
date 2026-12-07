// s2-02 scene: scoring the neurons. Beat 01, a slab of every MLP neuron (first and last layers drawn, the
// middle elided honestly) with a counter that ends at the file's total. Beats 02 and 03, one neuron (an
// illustrative choice) and its two factor bars and their product, lengths tagged illustrative. Beat 04, gate x
// value with sign chips, and the double-negative case crossed out. Beat 05, the rank strip with the top 500 at
// their true share of its length and a magnifier that enlarges them by a stated factor.
// Shape follows scenes/_template: check ctx (and ctx.data) first, build from core figures and ctx.THREE with
// ctx.materials only, roll back on a failure midway, update(t) sets state from cues.js only.
import { defineScene, THEMES, isSeries2View, createScatterMarker, createBar, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  SLAB, COUNTER, NEURON, BARS, CHIPS, STRIP, MAG, MIN_LABEL_H,
  figureData, barLengths, slabRowY, bandDrawn, counterValue, cueState,
} from './cues.js';

const WHO = 's2-02-scoring';

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.points !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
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
  const dark = theme.name === 'dark';
  const LIGHT_DIM_MIX = 0.45;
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

    const group = (name, parent = world) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };
    const labels = [];                     // { sprite, cue, k }: opacity = state[cue] x k
    function label(parent, text, { h, color, weight = 500, cue, x, y, anchor = 'center', name, k = 1 }) {
      if (h < MIN_LABEL_H) throw new RangeError(`${WHO}: label "${text}" is ${h} high, below ${MIN_LABEL_H}`);
      // Light theme contrast floor (review round 1, 2026-10-20): thin dim glyphs on the cream ground read faint,
      // so dim text is drawn in a solid colour LIGHT_DIM_MIX of the way from ink to dim (no extra alpha, which
      // would lighten it again). The unit test holds it at 7:1 or better against the background.
      const isDim = color === theme.dim;
      if (!dark && isDim) color = '#' + new THREE.Color(theme.ink).lerp(new THREE.Color(theme.dim), LIGHT_DIM_MIX).getHexString();
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${name || text}`;
      s.userData.text = text;
      s.userData.color = color;
      s.userData.k = k;
      s.userData.dim = isDim;
      const dx = anchor === 'left' ? s.scale.x / 2 : anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      parent.add(s);
      if (cue) labels.push({ sprite: s, cue, k });
      return s;
    }
    const lines = [];                      // { line, cue, k }
    function lineSet(parent, pts, token, cue, name, k = 1) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = new THREE.LineSegments(geo, mat);
      l.name = name;
      parent.add(l);
      if (cue) lines.push({ line: l, cue, k });
      return l;
    }
    const rect = (cx, cy, w, h) => {
      const a = [cx - w / 2, cy - h / 2], b = [cx + w / 2, cy - h / 2], c = [cx + w / 2, cy + h / 2], d = [cx - w / 2, cy + h / 2];
      return [a, b, b, c, c, d, d, a];
    };
    const prims = [];                      // { p, state(s) }
    const prim = (p, state) => { disposers.push(() => p.dispose()); prims.push({ p, state }); return p; };
    const kk = { THREE, materials, theme };

    // ---- beat 01: the slab (local, NEEDS-CORE.md item 1) ----
    const slabG = group('slab');
    const { steps } = fig;
    const n = steps.length;
    const left = SLAB.x - SLAB.width / 2;
    const bandMat = materials.points({ size: SLAB.pointSize });
    disposers.push(() => bandMat.dispose());
    bandMat.color.set(theme.flow);
    const bands = [];
    steps.forEach((st, s) => {
      const y = slabRowY(s);
      label(slabG, st.label, { h: SLAB.labelH, color: theme.dim, cue: `row${s}`, x: left - SLAB.labelGap, y, anchor: 'right', name: `row:${st.label}` });
      if (st.elided) {
        lineSet(slabG, rect(SLAB.x, y, SLAB.width, SLAB.bandH), 'dim', `row${s}`, 'elided-outline', 0.7);
        label(slabG, st.note, { h: SLAB.labelH, color: theme.dim, cue: `row${s}`, x: SLAB.x, y, name: 'elided-note' });
        return;
      }
      // Column-major, so a partly drawn band fills left to right. One point per neuron of the layer.
      const p = new Float32Array(st.count * 3);
      for (let i = 0; i < st.count; i++) {
        const c = Math.floor(i / SLAB.rowsPerBand), r = i % SLAB.rowsPerBand;
        p[i * 3] = left + (c + 0.5) * (SLAB.width / SLAB.cols);
        p[i * 3 + 1] = y + (r - (SLAB.rowsPerBand - 1) / 2) * (SLAB.bandH / SLAB.rowsPerBand);
        p[i * 3 + 2] = 0;
      }
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      geo.setDrawRange(0, 0);
      const b = new THREE.Points(geo, bandMat);
      b.name = `band:${st.label}`;
      b.frustumCulled = false;
      slabG.add(b);
      bands.push({ b, s });
    });
    // The scene's one statement of the numbering, under the counter (above the slab it left the frame at 7.2 s).
    label(slabG, fig.layerNote, { h: COUNTER.unitH, color: theme.dim, cue: 'layerNote', x: COUNTER.x + COUNTER.pitch / 2, y: COUNTER.y + COUNTER.unitY[2], anchor: 'right', name: 'layer-note' });

    // Counter: one sprite per digit value per position and the commas, right-aligned (text is fixed at build).
    const counterG = group('counter');
    const len = fig.totalText.length;
    const posX = (i) => COUNTER.x - (len - 1 - i) * COUNTER.pitch;
    const digitSprites = [];               // [position][digit] or null for comma positions
    const commaSprites = [];
    for (let i = 0; i < len; i++) {
      if (fig.totalText[i] === ',') {
        commaSprites[i] = label(counterG, ',', { h: COUNTER.h, color: theme.ink, weight: 600, x: posX(i), y: COUNTER.y, name: `counter:${i}:,` });
        digitSprites[i] = null;
      } else {
        digitSprites[i] = Array.from({ length: 10 }, (_, d) => label(counterG, String(d), { h: COUNTER.h, color: theme.ink, weight: 600, x: posX(i), y: COUNTER.y, name: `counter:${i}:${d}` }));
      }
    }
    const right = COUNTER.x + COUNTER.pitch / 2;
    label(counterG, fig.unitText, { h: COUNTER.unitH, color: theme.dim, cue: 'counter', x: right, y: COUNTER.y + COUNTER.unitY[0], anchor: 'right', name: 'counter-unit' });
    label(counterG, fig.perLayerText, { h: COUNTER.unitH, color: theme.dim, cue: 'counter', x: right, y: COUNTER.y + COUNTER.unitY[1], anchor: 'right', name: 'counter-per-layer' });

    // ---- beats 02 and 03: one neuron and its factor bars (illustrative lengths) ----
    const neuronG = group('neuron');
    const lastDrawn = steps.map((st, s) => (st.elided ? -1 : s)).filter((s) => s >= 0).at(-2) ?? 0;
    const from = [left + NEURON.fromCol * SLAB.width, slabRowY(lastDrawn)];
    prim(createScatterMarker({ ...kk, parent: neuronG, at: [NEURON.x, NEURON.y], from, style: 'filled', token: 'flow', radius: NEURON.radius }),
      (s) => ({ opacity: s.neuron * (1 - s.lifted), progress: s.lift }));
    prim(createScatterMarker({ ...kk, parent: neuronG, at: [NEURON.x, NEURON.y], style: 'filled', token: 'flow', radius: NEURON.radius }),
      (s) => ({ opacity: s.neuron * s.lifted }));
    label(neuronG, 'one neuron', { h: NEURON.labelH, color: theme.ink, cue: 'neuronLabel', x: NEURON.x, y: NEURON.y + NEURON.labelY, name: 'neuron-label' });
    label(neuronG, 'illustrative choice', { h: NEURON.noteH, color: theme.dim, cue: 'neuronLabel', x: NEURON.x, y: NEURON.y + NEURON.noteY, name: 'neuron-illustrative' });

    const barsG = group('bars');
    const L = barLengths();
    const bar = (name, y, length, token, text, cue, pcue) => {
      const g = group(name, barsG);
      return prim(createBar({ ...kk, parent: g, origin: [BARS.x0, y], length, thickness: BARS.thickness, variant: 'fill', token, label: text, labelHeight: BARS.labelH }),
        (s) => ({ opacity: s[cue], progress: s[pcue] }));
    };
    bar('bar-fires', BARS.fires.y, L.fires, 'flow', 'fires: harmful minus harmless', 'fires', 'firesP');
    bar('bar-writes', BARS.writes.y, L.writes, 'attention', 'writes along the direction', 'writes', 'writesP');
    bar('bar-score', BARS.score.y, L.score, 'ink', 'score', 'score', 'scoreP');
    label(barsG, 'x', { h: BARS.glyphH, color: theme.ink, weight: 600, cue: 'times', x: BARS.glyphX, y: (BARS.fires.y + BARS.writes.y) / 2, name: 'glyph-times' });
    label(barsG, '=', { h: BARS.glyphH, color: theme.ink, weight: 600, cue: 'equals', x: BARS.glyphX, y: (BARS.writes.y + BARS.score.y) / 2, name: 'glyph-equals' });
    label(barsG, 'illustrative: bar lengths are not measured values', { h: 0.36, color: theme.dim, cue: 'tag', x: BARS.x0, y: BARS.tagY, anchor: 'left', name: 'tag-illustrative' });

    // ---- beat 04: gate x value, sign chips, the double-negative case crossed out (local chips, item 3) ----
    const chipsG = group('chips');
    lineSet(chipsG, [[NEURON.x + 0.3, NEURON.y + 0.25], [CHIPS.gateX - CHIPS.w / 2, CHIPS.y - CHIPS.h / 2]], 'dim', 'opens', 'opens-line');
    lineSet(chipsG, rect(CHIPS.gateX, CHIPS.y, CHIPS.w, CHIPS.h), 'ink', 'gate', 'chip-gate');
    label(chipsG, 'gate', { h: CHIPS.textH, color: theme.ink, weight: 600, cue: 'gate', x: CHIPS.gateX, y: CHIPS.y, name: 'chip-gate-text' });
    label(chipsG, 'x', { h: BARS.glyphH, color: theme.ink, weight: 600, cue: 'chipTimes', x: CHIPS.timesX, y: CHIPS.y, name: 'chip-times' });
    lineSet(chipsG, rect(CHIPS.valueX, CHIPS.y, CHIPS.w, CHIPS.h), 'ink', 'value', 'chip-value');
    label(chipsG, 'value', { h: CHIPS.textH, color: theme.ink, weight: 600, cue: 'value', x: CHIPS.valueX, y: CHIPS.y, name: 'chip-value-text' });
    for (const [nm, x] of [['gate', CHIPS.gateX], ['value', CHIPS.valueX]]) {
      lineSet(chipsG, rect(x, CHIPS.signY, CHIPS.signW, CHIPS.signH), 'dim', 'signs', `sign-${nm}`);
      label(chipsG, '+ or -', { h: CHIPS.signTextH, color: theme.ink, cue: 'signs', x, y: CHIPS.signY, name: `sign-${nm}-text` });
    }
    const caseLabel = label(chipsG, 'minus x minus = plus', { h: CHIPS.caseH, color: theme.ink, cue: 'case', x: CHIPS.caseX, y: CHIPS.caseY, name: 'case' });
    // The X mark sits right of the case text, clear of it (review round 1, 2026-10-20).
    const crossX = CHIPS.caseX + caseLabel.scale.x / 2 + CHIPS.crossGap;
    const crossG = group('cross', chipsG);
    const crossMat = materials.stroke('blocked');
    disposers.push(() => crossMat.dispose());
    const crossGeo = new THREE.PlaneGeometry(1, CHIPS.crossT);
    disposers.push(() => crossGeo.dispose());
    const arms = [Math.PI / 4, -Math.PI / 4].map((rot, i) => {
      const a = new THREE.Mesh(crossGeo, crossMat);
      a.name = `cross-arm-${i}`;
      a.position.set(crossX, CHIPS.caseY, 0.03);
      a.rotation.z = rot;
      crossG.add(a);
      return a;
    });
    label(chipsG, 'dropped by the filter', { h: CHIPS.dropH, color: theme.danger, weight: 600, cue: 'dropped', x: CHIPS.caseX, y: CHIPS.dropY, name: 'dropped' });

    // ---- beat 05: the rank strip and the magnifier on its top end (local, item 2) ----
    const stripG = group('strip');
    prim(createBar({ ...kk, parent: stripG, origin: [STRIP.x0, STRIP.y], length: STRIP.length, thickness: STRIP.thickness, variant: 'fill', token: 'dim' }),
      (s) => ({ opacity: s.strip * (dark ? 0.55 : 0.45), progress: s.stripP }));
    const topG = group('strip-top', stripG);
    topG.position.z = 0.01;
    prim(createBar({ ...kk, parent: topG, origin: [STRIP.x0, STRIP.y], length: fig.topWidth, thickness: STRIP.thickness, variant: 'fill', token: 'flow' }),
      (s) => ({ opacity: s.top, progress: 1 }));
    label(stripG, fig.stripText, { h: STRIP.labelH, color: theme.dim, cue: 'stripLabels', x: 0, y: STRIP.y + 0.5, name: 'strip-text' });
    label(stripG, fig.rankFirst, { h: STRIP.labelH, color: theme.dim, cue: 'stripLabels', x: STRIP.x0, y: STRIP.y - 0.52, anchor: 'left', name: 'rank-first' });
    label(stripG, fig.rankLast, { h: STRIP.labelH, color: theme.dim, cue: 'stripLabels', x: STRIP.x0 + STRIP.length, y: STRIP.y - 0.52, anchor: 'right', name: 'rank-last' });

    const magG = group('magnifier');
    const ringGeo = new THREE.RingGeometry(MAG.r - 0.05, MAG.r, 96);
    disposers.push(() => ringGeo.dispose());
    const ringMat = materials.figureFill('ink');
    disposers.push(() => ringMat.dispose());
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.name = 'mag-ring';
    ring.position.set(MAG.cx, MAG.cy, 0);
    magG.add(ring);
    // Leaders from the strip's top end (the magnified window's two edges) to the ring.
    const winA = [STRIP.x0, STRIP.y + STRIP.thickness / 2], winB = [STRIP.x0 + fig.windowWidth, STRIP.y + STRIP.thickness / 2];
    const ang = (deg) => [MAG.cx + MAG.r * Math.cos(deg * Math.PI / 180), MAG.cy + MAG.r * Math.sin(deg * Math.PI / 180)];
    const tipA = ang(215), tipB = ang(265);
    const leaderPts = (u) => [winA, [winA[0] + (tipA[0] - winA[0]) * u, winA[1] + (tipA[1] - winA[1]) * u], winB, [winB[0] + (tipB[0] - winB[0]) * u, winB[1] + (tipB[1] - winB[1]) * u]];
    const leaders = lineSet(magG, leaderPts(0), 'dim', 'magAlpha', 'mag-leaders');
    const ix0 = MAG.cx - fig.innerWidth / 2;
    prim(createBar({ ...kk, parent: group('mag-top', magG), origin: [ix0, MAG.cy], length: fig.innerTopWidth, thickness: MAG.barH, variant: 'fill', token: 'flow' }),
      (s) => ({ opacity: s.magAlpha, progress: s.inner }));
    prim(createBar({ ...kk, parent: group('mag-rest', magG), origin: [ix0 + fig.innerTopWidth, MAG.cy], length: fig.innerWidth - fig.innerTopWidth, thickness: MAG.barH, variant: 'fill', token: 'dim' }),
      (s) => ({ opacity: s.magAlpha * (dark ? 0.55 : 0.45), progress: s.inner }));
    label(magG, fig.topText, { h: MAG.labelH, color: theme.flow, weight: 700, cue: 'topLabel', x: ix0 + fig.innerTopWidth / 2, y: MAG.cy + 0.62, name: 'top-label' });
    label(magG, fig.restText, { h: MAG.noteH, color: theme.dim, cue: 'topLabel', x: MAG.cx, y: MAG.cy - 0.62, name: 'rest-label' });
    label(magG, fig.enlargedText, { h: MAG.noteH, color: theme.dim, cue: 'enlarged', x: MAG.cx, y: MAG.cy - 1.2, name: 'enlarged' });
    label(magG, fig.sparsityLines[0], { h: MAG.labelH, color: theme.ink, cue: 'sparsity', x: MAG.cx + MAG.r + 0.4, y: MAG.cy + 0.32, anchor: 'left', name: 'sparsity' });
    label(magG, fig.sparsityLines[1], { h: MAG.labelH, color: theme.ink, cue: 'sparsity', x: MAG.cx + MAG.r + 0.4, y: MAG.cy - 0.32, anchor: 'left', name: 'sparsity-2' });

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t, n);
      s.lifted = t >= 9.4 ? 1 : 0;
      s.steps.forEach((q, i) => { s[`row${i}`] = q.label; });
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, cue, k } of labels) sprite.material.opacity = s[cue] * k;
      for (const { line, cue, k } of lines) line.material.opacity = s[cue] * k;

      bandMat.opacity = s.slab * (dark ? 0.09 : 0.95);
      for (const { b, s: i } of bands) {
        const drawn = bandDrawn(t, steps, i);
        b.geometry.setDrawRange(0, drawn);
        b.visible = drawn > 0 && s.slab > 0;
      }

      const str = fig.totalText.length > 0 ? counterValueText(counterValue(t, steps)) : '';
      for (let i = 0; i < len; i++) {
        const ch = str[i];
        if (digitSprites[i]) digitSprites[i].forEach((sp, d) => { sp.material.opacity = ch === String(d) ? s.counter : 0; });
        else commaSprites[i].material.opacity = ch === ',' ? s.counter : 0;
      }

      for (const a of arms) {
        a.scale.x = Math.max(CHIPS.crossW * s.cross, 1e-6);
        a.visible = s.cross > 0;
      }
      crossMat.opacity = s.crossAlpha * 0.85;

      ring.scale.setScalar(Math.max(s.mag, 1e-6));
      ring.visible = s.mag > 0;
      ringMat.opacity = s.magAlpha * 0.85;
      const pos = leaders.geometry.getAttribute('position');
      leaderPts(s.mag).forEach((q, i) => pos.setXYZ(i, q[0], q[1], 0));
      pos.needsUpdate = true;
    }

    /** The counter's text right-aligned to the final width (commas fall on the same positions). */
    function counterValueText(v) {
      const raw = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return raw.padStart(len, ' ');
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
