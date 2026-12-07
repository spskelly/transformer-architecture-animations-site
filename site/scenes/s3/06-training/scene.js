// s3-06 scene: training, and two ways to score. beats 01 and 02: two small byte-strip diagrams, teacher forced
// (given the true bytes) beside greedy (given its own guesses, one error spoiling the rest). beats 03 to 05: the
// validation curve of the pilot run, greedy dots (the reported score) and teacher-forced dots (an upper bound)
// against training step, the gap between them, and the 3-epoch pilot's kept checkpoint. dots only, never a line.
// every number drawn comes from core/series3-data.js through cues.js (figureData); ctx.data is null in series 3.
// shape follows scenes/_template: check ctx first, build from core figures and ctx.THREE with ctx.materials only,
// roll back on a failure midway, update(t) sets state from cues.js only.
import { defineScene, THEMES, createAxis, createDotPlot, createScatterMarker, createBracket, makeLabel, disposeLabel } from 'core';
import { createTapeStrip } from 'core/tape.js';
import meta from './meta.js';
import { PLOT, Y_TICKS, DIAGRAM, intText, figureData, diagramBytes, diagramState, cueState } from './cues.js';

const WHO = 's3-06-training';

// label heights (world units); nothing below `small`, which is about 13 px at 1280x720 in this scene's frame.
const H = Object.freeze({ small: 0.37, note: 0.4, value: 0.44, title: 0.62 });
const RADIUS = Object.freeze({ greedy: 0.085, teacher: 0.06, ring: 0.2 });

/** refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || ['figureLine', 'figureFill', 'stroke', 'cellBack'].some((k) => typeof materials[k] !== 'function')) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

/** run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  checkCtx(ctx);
  const fig = figureData();                // throws before anything is made if the data cannot be drawn honestly
  const { THREE, root, theme, materials, rng } = ctx;
  const bytes = diagramBytes(rng);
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
    const labels = [];                     // { sprite, cue }: opacity = state[cue]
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

    // ---------- beats 01 and 02: two diagrams ----------

    const half = DIAGRAM.cell / 2;
    const diagrams = ['left', 'right'].map((side) => {
      const cx = side === 'left' ? DIAGRAM.leftX : DIAGRAM.rightX;
      const g = group(`diagram-${side}`);
      const strip = (y) => {
        const s = createTapeStrip({ THREE, parent: g, materials, theme, bytes, cell: DIAGRAM.cell, gap: DIAGRAM.gap, origin: [cx, y, 0] });
        disposers.push(() => s.dispose());
        return s;
      };
      const given = strip(DIAGRAM.givenY);
      given.group.name = `given-${side}`;
      const pred = strip(DIAGRAM.predY);
      pred.group.name = `pred-${side}`;
      const x0 = given.cellX(0) - half;
      label(g, side === 'left' ? 'teacher forced' : 'greedy', { h: H.title, color: theme.ink, weight: 600, cue: side, x: x0, y: 7.65, anchor: 'left', name: `title-${side}` });
      label(g, side === 'left' ? 'in training' : 'in use, and the score here', { h: H.note, color: theme.dim, cue: side, x: x0, y: 6.95, anchor: 'left', name: `sub-${side}` });
      label(g, side === 'left' ? 'given: the true bytes' : 'given: its own guesses', { h: H.small, color: theme.ink, cue: side, x: x0, y: DIAGRAM.givenY + half + 0.38, anchor: 'left', name: `given-label-${side}` });
      label(g, 'predicts the next byte', { h: H.small, color: theme.ink, cue: side, x: x0, y: DIAGRAM.predY - half - 0.38, anchor: 'left', name: `pred-label-${side}` });
      // the feed mark: a brace under the given cells before the current one, and an arrow to the cell predicted now.
      const arrow = lineSet(g, Array.from({ length: 12 }, () => [cx, DIAGRAM.givenY]), 'ink', `${side}Arrow`, `arrow-${side}`);
      return { side, given, pred, arrow };
    });
    /** the 12 vertices of the feed mark for the cell `cur` being predicted (cur >= 1). */
    function arrowPts(d, cur) {
      const by = DIAGRAM.givenY - half - 0.18;
      const bx0 = d.given.cellX(0) - half;
      const bx1 = d.given.cellX(cur - 1) + half;
      const tip = [d.pred.cellX(cur), DIAGRAM.predY + half + 0.12];
      const dx = tip[0] - bx1;
      const dy = tip[1] - by;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      const hs = 0.2;
      const headL = [tip[0] - hs * ux - hs * 0.6 * uy, tip[1] - hs * uy + hs * 0.6 * ux];
      const headR = [tip[0] - hs * ux + hs * 0.6 * uy, tip[1] - hs * uy - hs * 0.6 * ux];
      return [[bx0, by], [bx1, by], [bx0, by], [bx0, by + 0.12], [bx1, by], [bx1, by + 0.12], [bx1, by], tip, headL, tip, tip, headR];
    }

    // wrong guesses carry a cross as well as the warn colour, so they read in the light theme too (flow and
    // danger are both reds there). one cross per wrong cell of the greedy prediction row.
    const right = diagrams[1];
    const notesG = group('diagram-notes');
    const crosses = [];
    for (let i = DIAGRAM.errAt; i < DIAGRAM.cells; i += 1) {
      const s = label(notesG, 'x', { h: 0.66, color: theme.bg, weight: 700, cue: null, x: right.pred.cellX(i), y: DIAGRAM.predY, name: `cross-${i}` });
      crosses.push({ sprite: s, i });
    }
    const errX = right.pred.cellX(DIAGRAM.errAt) - half;
    label(notesG, 'one wrong guess', { h: H.small, color: theme.danger, weight: 600, cue: 'wrongNote', x: errX, y: DIAGRAM.predY - half - 0.95, anchor: 'left', name: 'wrong-note' });
    label(notesG, 'spoils the rest', { h: H.small, color: theme.danger, weight: 600, cue: 'restNote', x: errX, y: DIAGRAM.predY - half - 1.42, anchor: 'left', name: 'rest-note' });
    label(notesG, 'illustrative bytes', { h: H.small, color: theme.dim, cue: 'illustrative', x: (DIAGRAM.leftX + DIAGRAM.rightX) / 2, y: 0.75, name: 'illustrative' });

    // ---------- beats 03 to 05: the chart ----------

    const axesG = group('axes');
    prim(createAxis({
      ...k, parent: axesG, scale: { type: 'linear', min: 0, max: fig.totalSteps }, length: PLOT.x1 - PLOT.x0, orientation: 'x',
      origin: [PLOT.x0, PLOT.y0], ticks: [...fig.xTicks], format: intText, title: 'training step', labelHeight: H.small,
    }), (s) => ({ opacity: s.chart }));
    prim(createAxis({
      ...k, parent: axesG, scale: { type: 'linear', min: 0, max: 1 }, length: PLOT.y1 - PLOT.y0, orientation: 'y',
      origin: [PLOT.x0, PLOT.y0], ticks: [...Y_TICKS], format: (v) => `${v * 100}%`, title: 'written-byte accuracy', labelHeight: H.small,
    }), (s) => ({ opacity: s.chart }));
    label(axesG, 'validation set · pilot run, one seed', { h: H.small, color: theme.dim, cue: 'chart', x: PLOT.x1, y: PLOT.y1 + 0.5, anchor: 'right', name: 'caveat' });

    // greedy: the reported score, accent dots. teacher forced: smaller attention dots above. no joining line.
    const greedyG = group('greedy-dots');
    prim(createDotPlot({ ...k, parent: greedyG, points: fig.greedy.map((p) => [...p]), token: 'flow', radius: RADIUS.greedy }),
      (s) => ({ opacity: s.chart, reveal: s.greedyReveal }));
    const teacherG = group('teacher-dots');
    prim(createDotPlot({ ...k, parent: teacherG, points: fig.teacher.map((p) => [...p]), token: 'attention', radius: RADIUS.teacher }),
      (s) => ({ opacity: s.teacher, reveal: s.teacherReveal }));

    const namesG = group('series-names');
    label(namesG, 'greedy: the reported score', { h: H.note, color: theme.flow, weight: 600, cue: 'greedyName', x: 0.3, y: 4.6, anchor: 'left', name: 'greedy-name' });
    label(namesG, 'teacher forced: an upper bound', { h: H.note, color: theme.attention, weight: 600, cue: 'teacherName', x: 0.3, y: 3.9, anchor: 'left', name: 'teacher-name' });

    // step 0, the untrained model: an ink ring and its value.
    const startG = group('start-marker');
    prim(createScatterMarker({ ...k, parent: startG, at: [fig.start.x, fig.start.y], style: 'hollow', token: 'ink', radius: RADIUS.ring * 0.85 }), (s) => ({ opacity: s.start }));
    label(startG, fig.start.text, { h: H.note, color: theme.ink, cue: 'start', x: fig.start.x + 0.35, y: fig.start.y + 0.52, anchor: 'left', name: 'start-value' });

    // the checkpoint kept: an ink ring on its greedy dot, the value under it.
    const sel = fig.selected;
    const selG = group('selected-marker');
    prim(createScatterMarker({ ...k, parent: selG, at: [sel.x, sel.y], style: 'hollow', token: 'ink', radius: RADIUS.ring }), (s) => ({ opacity: s.selected }));
    lineSet(selG, [[sel.x, sel.y - RADIUS.ring - 0.04], [sel.x, sel.y - 0.62]], 'ink', 'selected', 'selected-leader');
    label(selG, sel.text, { h: H.value, color: theme.ink, weight: 600, cue: 'selected', x: sel.x, y: sel.y - 0.9, name: 'selected-value' });
    label(selG, sel.stepText, { h: H.small, color: theme.dim, cue: 'selected', x: sel.x, y: sel.y - 1.36, name: 'selected-step' });
    label(selG, sel.teacherText, { h: H.small, color: theme.attention, weight: 600, cue: 'teacherValue', x: sel.x, y: sel.teacherY + 0.36, name: 'teacher-value' });

    // the gap at the last checkpoint, from greedy up to teacher forced.
    const gapG = group('gap-bracket');
    prim(createBracket({ ...k, parent: gapG, from: [...fig.bracket.from], to: [...fig.bracket.to], heads: 'double', token: 'ink' }),
      (s) => ({ opacity: s.bracketAlpha, progress: s.bracket }));
    label(gapG, 'compounding errors', { h: H.note, color: theme.ink, weight: 600, cue: 'bracketLabel', x: fig.bracket.from[0] + 0.22, y: (fig.bracket.from[1] + fig.bracket.to[1]) / 2, anchor: 'left', name: 'gap-label' });

    // the 3-epoch pilot's kept checkpoint: a dim hollow ring on its dot (beat 05), with its value and step beneath.
    const eG = group('earlier-marker');
    const ear = fig.earlier;
    prim(createScatterMarker({ ...k, parent: eG, at: [ear.x, ear.y], style: 'hollow', token: 'dim', radius: RADIUS.ring }), (s) => ({ opacity: s.earlier }));
    lineSet(eG, [[ear.x, ear.y - RADIUS.ring - 0.04], [ear.x, ear.y - 0.62]], 'dim', 'earlier', 'earlier-leader');
    label(eG, ear.text, { h: H.note, color: theme.dim, weight: 600, cue: 'earlier', x: ear.x, y: ear.y - 0.9, name: 'earlier-value' });
    label(eG, ear.stepText, { h: H.small, color: theme.dim, cue: 'earlier', x: ear.x, y: ear.y - 1.36, name: 'earlier-step' });

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t);
      for (const d of diagrams) {
        const ds = diagramState(t, d.side);
        d.given.update(t, { opacity: ds.opacity, level: (i) => ds.given[i], tone: (i) => (ds.wrong[i] ? 'danger' : 'flow') });
        d.pred.update(t, { opacity: ds.opacity, level: (i) => ds.pred[i], tone: (i) => (ds.wrong[i] ? 'danger' : 'flow') });
        // always written (cell 1 while hidden), so the geometry never keeps an earlier frame's shape
        const pos = d.arrow.geometry.getAttribute('position');
        arrowPts(d, Math.max(1, ds.cur)).forEach((q, i) => pos.setXYZ(i, q[0], q[1], 0));
        pos.needsUpdate = true;
        d.arrow.visible = ds.cur >= 1 && ds.arrow > 0;
        if (d.side === 'right') for (const c of crosses) c.sprite.material.opacity = ds.opacity * ds.pred[c.i];
      }
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, cue } of labels) if (cue !== null) sprite.material.opacity = s[cue];
      for (const { line, cue } of lines) line.material.opacity = s[cue];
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
