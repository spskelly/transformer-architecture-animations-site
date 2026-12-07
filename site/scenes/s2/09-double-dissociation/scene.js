// s2-09 scene: the C2a capability control as a scatter of two counts. Across: GSM8K answers lost (of 100). Up: the
// drop in refusal-cue replies from the original. random 20,000 lands low and right, targeted 500 high and left.
// Shape follows scenes/s1/03-grid/scene.js:
//   - meta.js holds the beats and camera; cues.js holds the figure model (numbers from ctx.data only) and every
//     time-shaped value.
//   - build(ctx) checks ctx and the data first (figureModel throws before anything is made), then builds from
//     core figure primitives and ctx.THREE with materials from ctx.materials. A throw midway frees and detaches
//     everything made so far, then rethrows.
//   - update(t) only sets state from cueState(t); dispose() runs every disposer, detaches, rethrows the first error.
// Imports: only 'core' and './'.
import { defineScene, THEMES, createAxis, createScatterMarker, createReadoutCard, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import { PLOT, X_MAX, X_TICKS, Y_TICKS, DUST, figureModel, cueState, dustMotion } from './cues.js';

const WHO = 's2-09-double-dissociation';

/**
 * Text sizes in world units, set for the camera in meta.js (z 19.5 to 21, about 52 px per unit at 1280x720).
 * Review 2026-10-20: notes, corners and the caveat at 0.27 to 0.3 rendered about 9 px; 0.36 is about 12 px.
 */
const H = Object.freeze({ tick: 0.34, card: 0.3, point: 0.32, note: 0.36, corner: 0.36, caveat: 0.36, bound: 0.36 });
/** Card anchors (top-left), relative to the point they describe. Storyboard: random above its point, targeted to the right of its point. */
const CARD = Object.freeze({ random: Object.freeze([0.6, 4.3]), targeted: Object.freeze([2.4, -0.4]) });
/**
 * Whisker under the targeted marker (revision 2026-11-10): a short bar with a downward head and no cap, in the
 * marker's own token. Its length is layout, not a value: nothing in the data gives a usable size for the
 * undercount, so the whisker only points down and the note under it says "upper bound". No second marker.
 * The cards moved 0.3 and 0.2 to the right to leave the column under the marker for the note.
 */
const WHISKER = Object.freeze({ gap: 0.24, length: 0.62, width: 0.05, head: 0.11 });
/** Null-row note: lower middle of the plot, in the empty space between the arms (the storyboard's (3.5, 1.9) is under the random card). */
const NOTE_AT = Object.freeze([-5.0, 2.65]);
/** Caveat rows, right-aligned at the top right (the y title holds the top left). */
const CAVEAT_ROWS_Y = Object.freeze([8.72, 8.27]);
const CAVEAT_RIGHT = 7.6;
const DASHES = 40;
/**
 * Card dimming on paper: dim text at 40% vanished on the light theme's warm paper (visual loop, 2026-10-20), so
 * light keeps 40% of the storyboard's dimming (40% -> 64%, 50% -> 70%). Dark keeps the storyboard values.
 */
const LIGHT_DIM_KEEP = 0.6;
const LIGHT_DUST_KEEP = 0.33;

function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  return figureModel(ctx.data);
}

function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  const model = checkCtx(ctx);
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
    root.add(world);
    made.push(world);
    const fig = { THREE, parent: world, materials, theme };

    // Background dust: rng(seed) is the only randomness. Without it the opening frame (t = 0.8) reads as blank.
    const r = rng(DUST.seed);
    const dpos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      dpos[k * 3] = (r() - 0.5) * DUST.spread[0];
      dpos[k * 3 + 1] = 3.7 + (r() - 0.5) * DUST.spread[1];
      dpos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    disposers.push(() => dustGeo.dispose());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dustMat = materials.points();
    disposers.push(() => dustMat.dispose());
    // On paper the dust read as print specks across the cards (visual loop, 2026-10-20): light keeps a third of it.
    if (theme.name === 'light') dustMat.opacity *= LIGHT_DUST_KEEP;
    const dust = new THREE.Points(dustGeo, dustMat);
    root.add(dust);
    made.push(dust);

    /** A label the scene owns. align 'left' anchors its left edge at x, 'right' its right edge, else its centre. */
    const label = (text, h, color, [x, y], align = 'center', weight = 500) => {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      world.add(s);
      return s;
    };
    /** A line the scene owns (geometry and material freed on dispose). */
    const line = (points, Kind = THREE.Line) => {
      const g = new THREE.BufferGeometry();
      disposers.push(() => g.dispose());
      g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], 0]), 3));
      const m = materials.figureLine('dim');
      disposers.push(() => m.dispose());
      const o = new Kind(g, m);
      world.add(o);
      return o;
    };
    const component = (c) => { disposers.push(() => c.dispose()); return c; };

    // Beat 01: bare axis lines that draw on from the origin (createAxis has no draw-on; NEEDS-CORE.md item 1).
    const o = [PLOT.x0, PLOT.y0];
    const xLine = line([o, o]);
    const yLine = line([o, o]);

    // Beat 02: full axes (line, ticks, tick labels, title). Linear, both from zero.
    const xAxis = component(createAxis({ ...fig, scale: { type: 'linear', min: 0, max: X_MAX }, length: PLOT.x1 - PLOT.x0,
      orientation: 'x', origin: o, ticks: [...X_TICKS], title: model.xTitle, labelHeight: H.tick }));
    const yAxis = component(createAxis({ ...fig, scale: { type: 'linear', min: 0, max: model.yMax }, length: PLOT.y1 - PLOT.y0,
      orientation: 'y', origin: o, ticks: [...Y_TICKS], title: model.yTitle, labelHeight: H.tick }));

    // Dashed reference line at the original cue count ("all 424 gone"), drawn on left to right.
    const yTop = model.sy(model.yMax);
    const step = (PLOT.x1 - PLOT.x0) / DASHES;
    const dashPts = [];
    for (let k = 0; k < DASHES; k++) dashPts.push([PLOT.x0 + k * step, yTop], [PLOT.x0 + (k + 0.55) * step, yTop]);
    const dashed = line(dashPts, THREE.LineSegments);
    const allGone = label(model.allGone, H.note, theme.dim, [PLOT.x1 + 0.15, yTop], 'left');

    const caveat = [];
    model.caveat.forEach((row, i) => {
      let cx = CAVEAT_RIGHT;
      for (const part of [...row].reverse()) {
        const s = label(part, H.caveat, theme.dim, [cx, CAVEAT_ROWS_Y[i]], 'right');
        caveat.push(s);
        cx -= s.scale.x + H.caveat * 0.6;
      }
    });

    // Points, in the storyboard's draw order (later on top). The original sits still; the arms travel from it.
    const [P0, PR, PT] = model.points;
    const origin = component(createScatterMarker({ ...fig, at: [...P0.at], style: P0.style, token: P0.token, radius: 0.13 }));
    const random = component(createScatterMarker({ ...fig, at: [...PR.at], from: [...P0.at], style: PR.style, token: PR.token, radius: 0.13 }));
    const targeted = component(createScatterMarker({ ...fig, at: [...PT.at], from: [...P0.at], style: PT.style, token: PT.token, radius: 0.13 }));
    const originLabel = label(P0.label, H.point, theme.dim, [P0.at[0] + 0.3, P0.at[1] + 0.32], 'left');
    const randomLabel = label(PR.label, H.point, theme.ink, [PR.at[0] - 0.3, PR.at[1] + 0.3], 'right', 600);
    const targetedLabel = label(PT.label, H.point, theme.ink, [PT.at[0] + 0.24, PT.at[1]], 'left', 600);

    // The whisker: a bar that grows down from the marker, then a head at its lower end. Scene-owned meshes.
    const wTop = PT.at[1] - WHISKER.gap;
    const barGeo = new THREE.PlaneGeometry(WHISKER.width, 1);
    disposers.push(() => barGeo.dispose());
    const barMat = materials.figureFill(PT.token);
    disposers.push(() => barMat.dispose());
    const whiskerBar = new THREE.Mesh(barGeo, barMat);
    whiskerBar.position.set(PT.at[0], wTop, 0.015);
    world.add(whiskerBar);
    const headGeo = new THREE.BufferGeometry();
    disposers.push(() => headGeo.dispose());
    headGeo.setAttribute('position', new THREE.Float32BufferAttribute([-WHISKER.head, 0, 0, WHISKER.head, 0, 0, 0, -WHISKER.head * 1.6, 0], 3));
    const headMat = materials.figureFill(PT.token);
    disposers.push(() => headMat.dispose());
    const whiskerHead = new THREE.Mesh(headGeo, headMat);
    whiskerHead.position.set(PT.at[0], wTop, 0.015);
    world.add(whiskerHead);
    const boundTop = wTop - WHISKER.length - WHISKER.head * 1.6 - 0.2 - H.bound / 2;
    const boundNote = model.boundNote.map((s, i) => label(s, H.bound, theme.ink, [PT.at[0] - WHISKER.head, boundTop - i * H.bound * 1.45], 'left'));

    // Readout cards. The frame width is measured from the lines themselves so long lines never cross it.
    const cardFor = (lines, at) => {
      let w = 0;
      for (const s of lines) {
        const probe = makeLabel(THREE, s, { height: H.card, color: theme.ink, font: theme.fonts.label });
        w = Math.max(w, probe.scale.x);
        disposeLabel(probe);
      }
      return component(createReadoutCard({ ...fig, lines: [...lines], origin: at, width: w + H.card * 1.6, labelHeight: H.card }));
    };
    const randomCard = cardFor(model.cards.random, [PR.at[0] + CARD.random[0], PR.at[1] + CARD.random[1]]);
    const targetedCard = cardFor(model.cards.targeted, [PT.at[0] + CARD.targeted[0], PT.at[1] + CARD.targeted[1]]);

    const noteLines = model.nullNote.map((s, i) => label(s, H.note, theme.dim, [NOTE_AT[0], NOTE_AT[1] - i * H.note * 1.6], 'left'));

    // Beat 05 corner labels; no line is ever drawn between the arms (it would read as a frontier).
    const corners = [
      ...model.corners.ul.map((s, i) => label(s, H.corner, theme.dim, [PLOT.x0 + 0.15, PLOT.y1 - 0.35 - i * 0.5], 'left')),
      ...model.corners.lr.map((s, i) => label(s, H.corner, theme.dim, [PLOT.x1 - 0.1, PLOT.y0 + 0.82 - i * 0.5], 'right')),
    ];

    const setLine = (ln, a, b) => {
      const p = ln.geometry.attributes.position;
      p.setXYZ(0, a[0], a[1], 0);
      p.setXYZ(1, b[0], b[1], 0);
      p.needsUpdate = true;
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const c = cueState(t);
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
      setLine(xLine, o, [PLOT.x0 + c.axisGrow * (PLOT.x1 - PLOT.x0), PLOT.y0]);
      setLine(yLine, o, [PLOT.x0, PLOT.y0 + c.axisGrow * (PLOT.y1 - PLOT.y0)]);
      xLine.material.opacity = c.xLineAlpha;
      yLine.material.opacity = c.yLineAlpha;
      xLine.visible = c.axisGrow > 0;
      yLine.visible = c.axisGrow > 0;
      xAxis.update(t, { opacity: c.xAxisAlpha });
      yAxis.update(t, { opacity: c.yAxisAlpha });
      dashed.geometry.setDrawRange(0, 2 * Math.round(c.allGoneProgress * DASHES));
      dashed.material.opacity = c.allGoneAlpha;
      allGone.material.opacity = c.allGoneAlpha * (c.allGoneProgress >= 1 ? 1 : 0);
      for (const s of caveat) s.material.opacity = c.caveatAlpha;
      origin.update(t, { opacity: c.originAlpha });
      originLabel.material.opacity = c.originAlpha;
      random.update(t, { opacity: c.randomAlpha, progress: c.randomProgress });
      randomLabel.material.opacity = c.randomLabelAlpha;
      targeted.update(t, { opacity: c.targetedAlpha, progress: c.targetedProgress });
      targetedLabel.material.opacity = c.targetedLabelAlpha;
      const wl = c.whiskerProgress * WHISKER.length;
      whiskerBar.scale.y = Math.max(wl, 1e-4);
      whiskerBar.position.y = wTop - wl / 2;
      whiskerBar.material.opacity = c.whiskerAlpha;
      whiskerBar.visible = c.whiskerProgress > 0;
      whiskerHead.position.y = wTop - wl;
      whiskerHead.material.opacity = c.whiskerAlpha;
      whiskerHead.visible = c.whiskerProgress > 0;
      for (const s of boundNote) s.material.opacity = c.boundNoteAlpha;
      const card = (inA, a) => (theme.name === 'light' ? inA - (inA - a) * LIGHT_DIM_KEEP : a);
      randomCard.update(t, { opacity: card(c.randomCardIn, c.randomCardAlpha) });
      targetedCard.update(t, { opacity: card(c.targetedCardIn, c.targetedCardAlpha) });
      for (const s of noteLines) s.material.opacity = c.nullNoteAlpha;
      for (const s of corners) s.material.opacity = c.cornerAlpha;
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    update(0);
    return { update, dispose };
  }
}

export default defineScene(meta, build);
