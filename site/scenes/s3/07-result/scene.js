// s3-07 scene: written bytes, against the baselines (littlepond M11, test split). Two panels of horizontal
// bars on chart frame F. Left: written-byte accuracy for copy the input (a bar of zero length, drawn at zero),
// the nearest training example and the model, on one 0 to 100% axis. Right (from beat 04): the share of
// interactions with all bytes right (model, copy the input) and the share of unchanged bytes kept (model),
// on one 0 to 100% scale of their own, each group under its own title.
//   - meta.js holds beats and camera; cues.js every time-shaped value and the layout; figure.js every number,
//     built from core/series3-data.js (ctx.data is null for series 3) and refused before anything is created
//     if it cannot be drawn honestly. No result number is typed in this file.
//   - build(ctx) checks ctx first; on a failure midway it frees and detaches what it made, then rethrows.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createBar, createAxis, createReadoutCard } from 'core';
import meta from './meta.js';
import { figureData } from './figure.js';
import {
  LAYOUT, fade, headerAlpha, axisAlpha, cardAlpha, rowAlpha, barProgress, valueAlpha, tagAlpha, groupAlpha, noteAlpha,
} from './cues.js';

const WHO = 's3-07-result';
const BAR_OPACITY = 0.92;

/** Refuse a malformed ctx before anything is created. Returns the figure spec. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of ['BufferGeometry', 'Float32BufferAttribute', 'Line', 'Mesh', 'PlaneGeometry']) {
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
    const kit = { THREE, parent: figure, materials, theme };
    const roleColor = (role) => (role === 'model' ? theme.flow : theme.dim);
    const roleToken = (role) => (role === 'model' ? 'flow' : 'dim');

    function label(text, { h, color = theme.ink, weight = 500, x, y }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.position.set(x + s.scale.x / 2, y, 0);          // left aligned at x
      figure.add(s);
      return s;
    }
    function line(points, tok) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], 0]), 3));
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE.Line(geo, m);
      figure.add(o);
      return o;
    }
    function zeroCap(x, y) {
      const geo = new THREE.PlaneGeometry(LAYOUT.zeroCapWidth, LAYOUT.barThickness * 1.5);
      disposers.push(() => geo.dispose());
      const m = materials.figureFill('ink');
      disposers.push(() => m.dispose());
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, 0.01);
      figure.add(o);
      return o;
    }
    function axisFor(panel, title) {
      const a = createAxis({
        ...kit, scale: { type: 'linear', min: 0, max: 100 }, length: panel.full, orientation: 'x', origin: [panel.x0, panel.axisY],
        ticks: [...panel.ticks], format: (v) => `${v}%`, title, labelHeight: H.tick,
      });
      disposers.push(() => a.dispose());
      return a;
    }
    /** One row: name above, bar from the panel's zero on the panel's scale, value at the bar's tip. */
    function row(spec, panel, axis, panelName) {
      const y = panel.rowY[spec.key];
      if (typeof y !== 'number') throw new Error(`${WHO}: the layout has no row for ${spec.key}`);
      const length = axis.pos(spec.value * 100) - panel.x0;   // the same scale as the ticks
      const name = label(spec.name, { h: H.name, color: spec.role === 'model' ? theme.ink : theme.dim, x: panel.x0, y: y + LAYOUT.labelDY });
      const bar = createBar({ ...kit, origin: [panel.x0, y], length, thickness: LAYOUT.barThickness, variant: 'fill', token: roleToken(spec.role) });
      disposers.push(() => bar.dispose());
      bar.group.children[0].userData.bar = { key: spec.key, panel: panelName, role: spec.role };
      // a bar of zero length has no body, so its end cap is drawn: a short ink stroke at zero (never left out).
      // it straddles the zero line (centred on it), a fixed few pixels wide whatever the scale: a marker, not a length.
      const cap = length === 0 ? zeroCap(panel.x0, y) : null;
      if (cap) cap.userData.zeroCap = spec.key;
      const value = label(spec.text, { h: H.value, color: roleColor(spec.role), weight: 600, x: panel.x0 + length + LAYOUT.endGap, y });
      const tag = spec.tag === undefined ? null : label(spec.tag, { h: H.tag, color: theme.dim, x: panel.x0 + length + LAYOUT.endGap + value.scale.x + 0.15, y });
      return { key: spec.key, name, bar, cap, value, tag };
    }

    // header: the caveat lines (muted) and the count readout.
    if (fig.caveat.length > LAYOUT.caveatY.length) throw new Error(`${WHO}: the caveat has ${fig.caveat.length} lines, the layout holds ${LAYOUT.caveatY.length}`);
    const header = fig.caveat.map((s, i) => label(s, { h: H.caveat, color: theme.dim, x: LAYOUT.caveatX, y: LAYOUT.caveatY[i] }));
    const card = createReadoutCard({ ...kit, lines: [...fig.readout], origin: [...LAYOUT.card.origin], width: LAYOUT.card.width, labelHeight: H.card });
    disposers.push(() => card.dispose());

    // left panel: written-byte accuracy.
    const L = LAYOUT.left;
    header.push(label(fig.title, { h: H.title, weight: 600, x: L.x0, y: L.titleY }));
    const leftAxis = axisFor(L, fig.writtenAxisTitle);
    const leftZero = line([[L.x0, L.axisY], [L.x0, L.rowY.copy + 1.0]], 'dim');
    const rows = fig.written.map((s) => row(s, L, leftAxis, 'left'));

    // right panel: exact match, then unchanged bytes kept; one scale, two titles.
    const R = LAYOUT.right;
    const rightAxis = axisFor(R, fig.rightAxisTitle);
    const rightZero = line([[R.x0, R.axisY], [R.x0, R.rowY.exactModel + 0.75]], 'dim');
    const exactTitle = label(fig.exactTitle, { h: H.title, weight: 600, x: R.x0, y: R.exactTitleY });
    const keptTitle = label(fig.keptTitle, { h: H.title, weight: 600, x: R.x0, y: R.keptTitleY });
    for (const s of [...fig.exact, ...fig.kept]) rows.push(row(s, R, rightAxis, 'right'));
    const note = label(fig.keptNote, { h: H.tag, color: theme.dim, x: R.x0, y: R.noteY });

    const op = (o, a) => { o.material.opacity = a; };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const f = fade(t);
      const ha = headerAlpha(t) * f;
      for (const s of header) op(s, ha);
      card.update(t, { opacity: cardAlpha(t) * f });
      const la = axisAlpha(t, 'left') * f;
      const ra = axisAlpha(t, 'right') * f;
      leftAxis.update(t, { opacity: la });
      rightAxis.update(t, { opacity: ra });
      op(leftZero, la);
      op(rightZero, ra);
      op(exactTitle, groupAlpha(t, 'exact') * f);
      op(keptTitle, groupAlpha(t, 'kept') * f);
      for (const r of rows) {
        const progress = barProgress(t, r.key);
        op(r.name, rowAlpha(t, r.key) * f);
        r.bar.update(t, { progress, opacity: BAR_OPACITY * f });
        if (r.cap) op(r.cap, progress * f);
        op(r.value, valueAlpha(t, r.key) * f);
        if (r.tag) op(r.tag, tagAlpha(t) * f);
      }
      op(note, noteAlpha(t) * f);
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
