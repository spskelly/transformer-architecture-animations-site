// s2-01 scene: the refusal direction as a difference of means. Beat 01 two stacks of illustrative barcode cells
// (harmful, harmless); beat 02 each stack slides together into its true mean, the means subtract, the shared part
// cancels; beat 03 the difference lifts and becomes an arrow in a 2D sketch, "2,560 numbers" from the data; beat 04
// the shared Series 2 grid with an inset opening band row 18 to 25, a region bracket, the two derivation sites and a muted
// marker for the pos-7 arm's own direction.
// Shape follows scenes/_template: check ctx (and ctx.data) first, build from core and ctx.THREE with ctx.materials
// only, roll back on a failure midway, update(t) sets state from cues.js only.
import {
  defineScene, THEMES, CELL, isSeries2View, createSeries2Grid, createBracket, createScatterMarker, createDotPlot,
  makeLabel, disposeLabel,
} from 'core';
import meta from './meta.js';
import {
  BARS, STACK, SIDES, MEAN_Y, DIFF, GLYPH, SKETCH, GRID, INSET, MIN_LABEL_H,
  stackY, barcodeData, figureData, insetSlot, spreadYs, cueState, storyT,
} from './cues.js';

const WHO = 's2-01-direction';
const TAG_Y = Object.freeze([stackY(STACK.n - 1) - 0.8, STACK.yMid + 0.35]);

// Label heights (world units), set per beat from its camera distance so glyphs stay at or above 12 px at 1280x720
// (tests/unit/s2-01-direction-scene.test.mjs projects them through the runner's camera at every hold).
const H = Object.freeze({
  b1: 0.58, tag: 0.5, b2: 0.46, glyph: 0.9, b3: 0.42, sketchTag: 0.38, b4: 0.4, tick: 0.36, note: 0.38,
});

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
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
  const bars = barcodeData(ctx.rng);
  const { THREE, root, theme, materials, rng } = ctx;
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
    const labels = [];                     // { sprite, cue }
    function label(parent, text, { h, color, weight = 500, cue, x, y, anchor = 'center', name }) {
      if (h < MIN_LABEL_H) throw new RangeError(`${WHO}: label "${text}" is below ${MIN_LABEL_H}`);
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
      lines.push({ line: l, cue, k });
      return l;
    }
    const prims = [];                      // { p, state(s) }
    const prim = (p, state) => { disposers.push(() => p.dispose()); prims.push({ p, state }); return p; };
    const k = { THREE, materials, theme };
    const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]];

    // A signed barcode cell (local; NEEDS-CORE.md item 1): dim frame and baseline, accent bars up or down from the
    // baseline. Its values are rewritten every frame from cues (merge into the mean, morph into the difference).
    const barcodes = [];
    function barcode(parent, name) {
      const g = group(name, parent);
      lineSet(g, [...rect(CELL.w, CELL.h), [-CELL.w / 2, 0], [CELL.w / 2, 0]], 'dim', null, `${name}:frame`, 0.9);
      const frame = lines.at(-1);
      lines.pop();                         // its opacity is the barcode's, set below
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BARS * 6 * 3), 3));
      const mat = materials.figureFill('flow');
      disposers.push(() => mat.dispose());
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${name}:bars`;
      mesh.position.z = 0.01;
      g.add(mesh);
      const bw = CELL.w / BARS;
      const set = (vals, a) => {
        const p = geo.getAttribute('position');
        for (let q = 0; q < BARS; q++) {
          const x0 = -CELL.w / 2 + (q + 0.19) * bw, x1 = x0 + bw * 0.62, y = vals[q] * CELL.h * 0.45;
          const quad = [[x0, 0], [x1, 0], [x1, y], [x0, 0], [x1, y], [x0, y]];
          quad.forEach((v, j) => p.setXYZ(q * 6 + j, v[0], v[1], 0));
        }
        p.needsUpdate = true;
        mat.opacity = a;
        frame.line.material.opacity = a * 0.9;
        g.visible = a > 0;
      };
      const b = { group: g, set, values: () => Array.from({ length: BARS }, (_, q) => geo.getAttribute('position').getY(q * 6 + 2) / (CELL.h * 0.45)) };
      barcodes.push(b);
      return b;
    }
    const lerp = (a, b, u) => a + (b - a) * u;
    const mix = (va, vb, u) => va.map((v, q) => lerp(v, vb[q], u));

    // Beats 01 and 02: the stacks, their means, minus and equals, the difference and its glow.
    const stacks = {};
    for (const side of Object.keys(SIDES)) {
      const g = group(`stack-${side}`);
      stacks[side] = bars[side].map((_, i) => barcode(g, `cell-${side}-${i}`));
    }
    const labG = group('stack-labels');
    label(labG, 'harmful prompts', { h: H.b1, color: theme.ink, weight: 600, cue: 'labelHarmful', x: SIDES.harmful.x, y: stackY(0) + 0.78 });
    label(labG, 'harmless prompts', { h: H.b1, color: theme.ink, weight: 600, cue: 'labelHarmless', x: SIDES.harmless.x, y: stackY(0) + 0.78 });
    // The values tag sits under the stacks in beat 01 and rises with the merge to above the minus glyph.
    const tag = label(labG, 'illustrative values', { h: H.tag, color: theme.dim, cue: 'illustrative', x: GLYPH.minusX, y: TAG_Y[0], name: 'tag-illustrative' });

    const meanG = group('means');
    const means = { harmful: barcode(meanG, 'mean-harmful'), harmless: barcode(meanG, 'mean-harmless') };
    means.harmful.group.position.set(SIDES.harmful.x, MEAN_Y, 0);
    means.harmless.group.position.set(SIDES.harmless.x, MEAN_Y, 0);
    label(meanG, 'harmful average', { h: H.b2, color: theme.ink, cue: 'meanLabels', x: SIDES.harmful.x, y: MEAN_Y + 0.75, name: 'mean-harmful' });
    label(meanG, 'harmless average', { h: H.b2, color: theme.ink, cue: 'meanLabels', x: SIDES.harmless.x, y: MEAN_Y + 0.75, name: 'mean-harmless' });
    label(meanG, '−', { h: H.glyph, color: theme.dim, weight: 400, cue: 'minus', x: GLYPH.minusX, y: MEAN_Y, name: 'minus' });
    label(meanG, '=', { h: H.glyph, color: theme.dim, weight: 400, cue: 'equals', x: GLYPH.equalsX, y: MEAN_Y, name: 'equals' });

    const diffG = group('difference');
    const diff = barcode(diffG, 'diff');
    lineSet(diff.group, rect(CELL.w + 0.28, CELL.h + 0.28), 'flow', 'glow', 'diff-glow');
    label(diffG, 'difference', { h: H.b2, color: theme.ink, cue: 'diffLabel', x: DIFF.x, y: DIFF.y + 0.75, name: 'diff-label' });
    label(diffG, fig.widthText, { h: H.b2, color: theme.ink, weight: 600, cue: 'widthLabel', x: DIFF.x, y: DIFF.liftY - 0.8, name: 'width-label' });

    // Beat 03: a muted 2D sketch. Two dot clouds (ctx.rng only), the arrow from the harmless centroid to the harmful
    // one (createBracket, single head, accent), a dim connector from the lifted barcode to the arrow.
    const sketchG = group('sketch');
    const cloud = (c, seed) => {
      const r = rng(seed);
      return Array.from({ length: SKETCH.dots }, () => {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * SKETCH.radius;
        return [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
      });
    };
    prim(createDotPlot({ ...k, parent: sketchG, points: cloud(SKETCH.harmless, SKETCH.seeds[0]), token: 'dim', radius: 0.07 }), (s) => ({ opacity: s.clouds, reveal: 1 }));
    prim(createDotPlot({ ...k, parent: sketchG, points: cloud(SKETCH.harmful, SKETCH.seeds[1]), token: 'dim', radius: 0.07 }), (s) => ({ opacity: s.clouds, reveal: 1 }));
    label(sketchG, 'harmless', { h: H.b3, color: theme.dim, cue: 'cloudLabels', x: SKETCH.harmless[0], y: SKETCH.harmless[1] - SKETCH.radius - 0.4, name: 'cloud-harmless' });
    label(sketchG, 'harmful', { h: H.b3, color: theme.dim, cue: 'cloudLabels', x: SKETCH.harmful[0], y: SKETCH.harmful[1] + SKETCH.radius + 0.4, name: 'cloud-harmful' });
    label(sketchG, 'illustrative sketch', { h: H.sketchTag, color: theme.dim, cue: 'sketchTag', x: SKETCH.harmless[0], y: SKETCH.harmless[1] - SKETCH.radius - 0.92, name: 'tag-sketch' });
    prim(createBracket({ ...k, parent: sketchG, from: [...SKETCH.harmless], to: [...SKETCH.harmful], heads: 'single', token: 'flow', head: 0.22 }),
      (s) => ({ opacity: s.arrow, progress: s.arrowProgress }));
    const [ax, ay] = SKETCH.harmless, [bx, by] = SKETCH.harmful;
    const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
    label(sketchG, 'the refusal direction', { h: H.b3, color: theme.ink, weight: 600, cue: 'arrowLabel', x: (ax + bx) / 2 + nx * 0.72, y: (ay + by) / 2 + ny * 0.72, name: 'arrow-label' });
    lineSet(sketchG, [[DIFF.x - 0.15, DIFF.liftY + CELL.h / 2 + 0.1], [(ax + bx) / 2 + 0.2, (ay + by) / 2 - 0.25]], 'dim', 'connector', 'connector');

    // Beat 04: the shared Series 2 grid (outline cells: no values), its zero-based numbering note, and an inset that
    // opens band row "18 to 25" one slot per layer, with the region bracket, the derivation markers and the arm marker.
    const gridG = group('grid');
    const grid = createSeries2Grid({ ...k, root: gridG, columns: GRID.columns, origin: [...GRID.origin], scale: GRID.scale, seed: GRID.seed, cellMode: 'outline' });
    disposers.push(() => grid.dispose());
    const L = grid.layout;
    const rowY = L.rowY(fig.rowKey);
    let topY = -Infinity;
    for (const r of grid.rows) topY = Math.max(topY, L.rowY(r.key));
    label(gridG, fig.numberingText, { h: H.note, color: theme.dim, cue: 'numbering', x: GRID.origin[0], y: topY + 0.62, name: 'numbering' });
    let countRight = L.countLabelX;
    grid.group.traverse((o) => { if (o.isSprite && o.userData.role === 'countLabel' && o.userData.key === fig.rowKey) countRight = o.position.x + o.scale.x / 2; });

    const insetG = group('inset');
    const slot = (layer) => insetSlot(layer, fig, rowY);
    const yLo = slot(fig.rowLo).lo, yHi = slot(fig.rowHi + 1).lo;
    const ticks = [[INSET.axisX, yLo], [INSET.axisX, yHi]];
    for (let l = fig.rowLo; l <= fig.rowHi + 1; l++) ticks.push([INSET.axisX - INSET.tick, slot(l).lo], [INSET.axisX, slot(l).lo]);
    lineSet(insetG, ticks, 'dim', 'inset', 'inset-axis');
    for (let l = fig.rowLo; l <= fig.rowHi; l++) {
      label(insetG, String(l), { h: H.tick, color: theme.dim, cue: 'inset', x: INSET.axisX - INSET.tick - 0.1, y: slot(l).mid, anchor: 'right', name: `inset:${l}` });
    }
    prim(createBracket({ ...k, parent: insetG, from: [INSET.bracketX, slot(fig.lo).lo], to: [INSET.bracketX, slot(fig.hi + 1).lo], heads: 'double', token: 'dim', head: 0.14 }),
      (s) => ({ opacity: s.bracket, progress: s.bracketProgress }));
    // Derivations are filled ink markers; an arm's own direction is a muted hollow one (it is not a derivation).
    const markersG = group('markers', insetG);
    fig.sites.forEach((site, i) => {
      const arm = site.kind === 'arm';
      const p = prim(createScatterMarker({ ...k, parent: markersG, at: [INSET.axisX, slot(site.layer).mid], style: arm ? 'hollow' : 'filled', token: arm ? 'dim' : 'ink', radius: 0.11 }), (s) => ({ opacity: s.markers[i] }));
      p.group.name = `marker:${site.kind}:${site.layer}`;
    });
    // Site labels share one column right of the bracket, each at its marker's y; the region label sits one slot
    // above the top of the bracket in the same column. Pushed apart if close.
    const rows = [
      ...fig.sites.map((site, i) => ({ y: slot(site.layer).mid, text: site.text, name: `site:${site.layer}:${site.position}`, cue: `marker${i}`, color: site.kind === 'arm' ? theme.dim : theme.ink, weight: site.kind === 'arm' ? 500 : 600 })),
      { y: slot(fig.hi + 1).lo + INSET.slot / 2, text: fig.regionText, name: 'region', cue: 'regionLabel', color: theme.dim, weight: 500 },
    ].sort((a, b) => a.y - b.y);
    const ys = spreadYs(rows.map((r) => r.y), INSET.labelGap);
    let right = INSET.labelX;
    rows.forEach((r, i) => {
      const s = label(insetG, r.text, { h: H.b4, color: r.color, weight: r.weight, cue: r.cue, x: INSET.labelX, y: ys[i], anchor: 'left', name: r.name });
      right = Math.max(right, s.position.x + s.scale.x / 2);
    });
    const bx0 = INSET.axisX - 0.9, bx1 = right + INSET.pad;
    const by0 = Math.min(yLo, ys[0] - H.b4 / 2) - INSET.pad, by1 = Math.max(yHi, ys.at(-1) + H.b4 / 2) + INSET.pad;
    lineSet(insetG, [...rect(bx1 - bx0, by1 - by0).map(([x, y]) => [x + (bx0 + bx1) / 2, y + (by0 + by1) / 2]),
      [countRight + 0.12, rowY - L.cellSize.h / 2], [bx0, by0], [countRight + 0.12, rowY + L.cellSize.h / 2], [bx0, by1]], 'dim', 'inset', 'inset-frame');
    label(insetG, `row ${fig.rowLabel}, one slot per layer`, { h: H.note, color: theme.dim, cue: 'inset', x: (bx0 + bx1) / 2, y: by1 + 0.34, name: 'inset-title' });

    const gridState = (s) => ({
      build: () => s.grid, dim: () => 1, glow: (_c, key) => (key === fig.rowKey ? s.band : 0),
    });

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(storyT(t), STACK.n, fig.sites.length);   // real time to story time (beat 01 hold)
      s.markers.forEach((a, i) => { s[`marker${i}`] = a; });
      grid.update(t, gridState(s));        // validates before it writes: a bad cue leaves the frame as it was
      for (const side of Object.keys(SIDES)) {
        const mean = bars.means[side];
        stacks[side].forEach((b, i) => {
          b.group.position.set(SIDES[side].x, lerp(stackY(i), MEAN_Y, s.merge), 0);
          b.set(mix(bars[side][i], mean, s.merge), s.cells[side][i]);
        });
        means[side].set(mean, s.mean);
      }
      tag.position.y = lerp(TAG_Y[0], TAG_Y[1], s.merge);
      diff.group.position.set(DIFF.x, lerp(DIFF.y, DIFF.liftY, s.lift), 0);
      diff.set(mix(bars.means.harmful, bars.diff, s.morph), s.diff);
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, cue } of labels) sprite.material.opacity = s[cue];
      for (const { line, cue, k: f } of lines) line.material.opacity = s[cue] * f;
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
