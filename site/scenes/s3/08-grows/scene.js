// s3-08 scene: simulation grows with training (littlepond M11, 3 and 10 epochs). Two panels of horizontal bars
// on chart frame F, both on the same 0 to 100% scale of written-byte accuracy. Left (test set): the five dataset
// groups, each with its pair count, a bright bar for the 10-epoch model, a thinner muted bar for the 3-epoch
// model and a muted tick at the nearest-neighbour baseline. Right (from beat 04, validation set): the
// no-takeover accuracy at five checkpoints, still rising at the end. Beat 05 adds the reading card.
//   - meta.js holds beats and camera; cues.js every time-shaped value and the layout; figure.js every number,
//     built from core/series3-data.js (ctx.data is null for series 3) and refused before anything is created
//     if it cannot be drawn honestly. No result number is typed in this file.
//   - build(ctx) checks ctx first; on a failure midway it frees and detaches what it made, then rethrows.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createBar, createAxis, createReadoutCard } from 'core';
import meta from './meta.js';
import { figureData } from './figure.js';
import {
  LAYOUT, fade, headerAlpha, leftRowAlpha, leftAxisAlpha, leftBarProgress, leftValueAlpha, nnAlpha,
  rightHeaderAlpha, rightRowAlpha, rightBarProgress, rightValueAlpha, noteAlpha, cardAlpha,
} from './cues.js';

const WHO = 's3-08-grows';
const BAR_OPACITY = 0.92;
const MUTED_OPACITY = 0.8;
const NN_TICK_W = 0.07;

/** Refuse a malformed ctx before anything is created. Returns the figure spec. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of ['BufferGeometry', 'Line', 'PlaneGeometry', 'Sprite']) {
    if (typeof THREE[k] !== 'function') throw new TypeError(`${WHO}: ctx.THREE lacks ${k}`);
  }
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  return figureData();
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
  const fig = checkCtx(ctx);
  const { THREE, root, theme, materials } = ctx;
  const disposers = [];
  let figure = null;
  const cleanup = () => runAll([...disposers.slice().reverse(), () => { if (figure) root.remove(figure); }]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    figure = new THREE.Group();
    root.add(figure);
    const H = LAYOUT.h;
    const L = LAYOUT.left;
    const R = LAYOUT.right;
    const kit = { THREE, parent: figure, materials, theme };

    function label(text, { h, color = theme.ink, weight = 500, x, y }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.position.set(x + s.scale.x / 2, y, 0);          // left aligned at x
      figure.add(s);
      return s;
    }
    function bar(tag, opts) {
      const b = createBar({ ...kit, variant: 'fill', ...opts });
      disposers.push(() => b.dispose());
      b.group.children[0].userData.bar = tag;
      return b;
    }
    function axis(x) {
      const a = createAxis({
        ...kit, scale: { type: 'linear', min: 0, max: LAYOUT.axisMax }, length: LAYOUT.barFull, orientation: 'x',
        origin: [x, LAYOUT.axisY], ticks: [...LAYOUT.axisTicks], format: (v) => `${v}%`, title: fig.axisTitle, labelHeight: H.tick,
      });
      disposers.push(() => a.dispose());
      return a;
    }
    if (fig.groups.length !== LAYOUT.rowY.length || fig.steps.length !== LAYOUT.rowY.length) {
      throw new Error(`${WHO}: the layout holds ${LAYOUT.rowY.length} rows per panel`);
    }

    // Header: the caveat line (which set, which run) and the left panel title.
    const header = [
      label(fig.caveat, { h: H.caveat, color: theme.dim, x: LAYOUT.caveatX, y: LAYOUT.caveatY }),
      label(fig.groupTitle, { h: H.title, weight: 600, x: L.labelX, y: LAYOUT.titleY }),
    ];
    header.push(label(fig.groupLegend, { h: H.legend, color: theme.dim, x: L.labelX, y: LAYOUT.legendY }));
    const nnLegend = label(fig.nnLegend, { h: H.legend, color: theme.dim, x: L.labelX, y: LAYOUT.legend2Y });

    // Left panel. Bar lengths come from the axis scale, so a bar and the axis cannot disagree.
    const leftAxis = axis(L.barX);
    const order = { true: 0, false: 0 };
    const groups = fig.groups.map((g, k) => {
      const y = LAYOUT.rowY[k];
      const length = leftAxis.pos(g.acc * LAYOUT.axisMax) - L.barX;
      const earlyLength = leftAxis.pos(g.earlyAcc * LAYOUT.axisMax) - L.barX;
      const nnX = leftAxis.pos(g.nn * LAYOUT.axisMax);
      const name = label(g.name, { h: H.name, x: L.labelX, y: y + LAYOUT.nameDY });
      const count = label(g.pairsText, { h: H.count, color: theme.dim, x: L.labelX, y: y + LAYOUT.countDY });
      const fill = bar({ panel: 'group', key: g.key, part: 'accuracy' }, {
        origin: [L.barX, y + L.barDY], length, thickness: L.thickness, token: 'flow',
      });
      const early = bar({ panel: 'group', key: g.key, part: 'early' }, {
        origin: [L.barX, y + L.earlyDY], length: earlyLength, thickness: L.earlyThickness, token: 'dim',
      });
      const tick = bar({ panel: 'group', key: g.key, part: 'nn' }, {
        origin: [nnX - NN_TICK_W / 2, y + L.barDY], length: NN_TICK_W, thickness: L.tickHalf * 2, token: 'dim',
      });
      tick.group.position.z = 0.02;                     // in front of the bar it marks
      const value = label(g.accText, { h: H.value, weight: 600, x: L.barX + length + LAYOUT.valueGap, y: y + L.barDY });
      const earlyValue = label(g.earlyText, { h: H.earlyValue, color: theme.dim, x: L.barX + earlyLength + LAYOUT.valueGap, y: y + L.earlyDY });
      return { g, k, name, count, fill, early, tick, value, earlyValue, order: order[g.replicator]++ };
    });

    // Right panel (beat 04).
    const stepTitle = label(fig.stepTitle, { h: H.title, weight: 600, x: R.labelX, y: LAYOUT.titleY });
    const stepLegend = label(fig.stepLegend, { h: H.legend, color: theme.dim, x: R.labelX, y: LAYOUT.legendY });
    const rightAxis = axis(R.barX);
    const steps = fig.steps.map((b, k) => {
      const y = LAYOUT.rowY[k];
      const length = rightAxis.pos(b.acc * LAYOUT.axisMax) - R.barX;
      const name = label(b.name, { h: H.name, x: R.labelX, y: y + LAYOUT.nameDY });
      const count = label(b.note, { h: H.count, color: theme.dim, x: R.labelX, y: y + LAYOUT.countDY });
      const fill = bar({ panel: 'steps', key: String(b.step), part: 'accuracy' }, {
        origin: [R.barX, y + R.barDY], length, thickness: R.thickness, token: 'flow',
      });
      const value = label(b.accText, { h: H.value, weight: 600, x: R.barX + length + LAYOUT.valueGap, y: y + R.barDY });
      return { b, k, name, count, fill, value, endX: R.barX + length + LAYOUT.valueGap + value.scale.x };
    });
    const last = steps[steps.length - 1];
    const note = label(fig.note, { h: H.note, color: theme.dim, x: last.endX + 0.2, y: LAYOUT.rowY[steps.length - 1] + R.barDY });

    // The reading card (beat 05).
    const card = createReadoutCard({ ...kit, lines: [...fig.card], origin: [...LAYOUT.card.origin], width: LAYOUT.card.width, labelHeight: H.card });
    disposers.push(() => card.dispose());

    const op = (o, a) => { o.material.opacity = a; };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const f = fade(t);
      const ha = headerAlpha(t) * f;
      for (const s of header) op(s, ha);
      leftAxis.update(t, { opacity: leftAxisAlpha(t) * f });
      const nn = nnAlpha(t) * f;
      op(nnLegend, nn);
      for (const r of groups) {
        const ra = leftRowAlpha(t, r.k) * f;
        op(r.name, ra); op(r.count, ra);
        r.fill.update(t, { progress: leftBarProgress(t, r.g.replicator, r.order), opacity: BAR_OPACITY * f });
        r.early.update(t, { progress: leftBarProgress(t, r.g.replicator, r.order), opacity: MUTED_OPACITY * f });
        r.tick.update(t, { progress: 1, opacity: nn });
        op(r.value, leftValueAlpha(t, r.g.replicator, r.order) * f);
        op(r.earlyValue, leftValueAlpha(t, r.g.replicator, r.order) * f);
      }
      const rh = rightHeaderAlpha(t) * f;
      op(stepTitle, rh);
      rightAxis.update(t, { opacity: rh });
      op(stepLegend, rh);
      for (const r of steps) {
        const ra = rightRowAlpha(t, r.k) * f;
        op(r.name, ra); op(r.count, ra);
        r.fill.update(t, { progress: rightBarProgress(t, r.k), opacity: BAR_OPACITY * f });
        op(r.value, rightValueAlpha(t, r.k) * f);
      }
      op(note, noteAlpha(t) * f);
      card.update(t, { opacity: cardAlpha(t) * f });
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      disposers.length = 0;
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
