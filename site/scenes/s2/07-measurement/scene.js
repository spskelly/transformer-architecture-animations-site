// s2-07 scene: two instruments, two answers. Three condition rows share three panels on one 0 to 100 scale:
// the cue rule's refusal count, the semantic judge's refusal count and how many responses hit the 256-token cap.
// Beat 05 replaces them with a model panel (39 normally ended responses) and the closing line.
// Shape follows scenes/s2/09-double-dissociation/scene.js:
//   - meta.js holds the beats and camera; cues.js holds the figure model (numbers from ctx.data only) and every
//     time-shaped value.
//   - build(ctx) checks ctx and the data first (figureModel throws before anything is made), then builds from
//     core figure primitives and ctx.THREE with materials from ctx.materials. A throw midway frees and detaches
//     everything made so far, then rethrows.
//   - update(t) only sets state from cueState(t); dispose() runs every disposer, detaches, rethrows the first error.
// Imports: only 'core' and './'.
import { defineScene, THEMES, createAxis, createBar, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  PANELS, AXIS_Y, AXIS_TICKS, TITLE_ROWS_Y, CAVEAT_ROWS_Y, CAVEAT_CENTER_X, LABEL_RIGHT, NOTE_Y, NOTE_STEP, MODEL, TICKS_MODEL,
  DUST, figureModel, cueState, dustMotion,
} from './cues.js';

const WHO = 's2-07-measurement';

/** Text sizes in world units. Floor 0.34 (about 12 px at 1280x720 at z 21): notes and caveats must be readable. */
const H = Object.freeze({ tick: 0.34, row: 0.36, title: 0.36, sub: 0.34, note: 0.34, caveat: 0.36, count: 0.32, closing: 0.42 });
const BAR_TH = 0.4;
const LIGHT_DUST_KEEP = 0.33;

function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function' || typeof materials.points !== 'function') {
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

    // Background dust: rng(seed) is the only randomness. Without it the opening frame reads as blank.
    const r = rng(DUST.seed);
    const dpos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      dpos[k * 3] = (r() - 0.5) * DUST.spread[0];
      dpos[k * 3 + 1] = 4.4 + (r() - 0.5) * DUST.spread[1];
      dpos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    disposers.push(() => dustGeo.dispose());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dustMat = materials.points();
    disposers.push(() => dustMat.dispose());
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
      s.userData.text = text;
      world.add(s);
      return s;
    };
    const component = (c) => { disposers.push(() => c.dispose()); return c; };
    const setAlpha = (sprites, a) => { for (const s of sprites) s.material.opacity = a; };

    // Beat 01: condition row labels (ink, right aligned) and the caveat lines (dim, centred as a row).
    const rowLabels = model.rows.map((row) => label(row.label, H.row, theme.ink, [LABEL_RIGHT, row.y], 'right', 600));
    const caveat = [];
    model.caveat.forEach((parts, i) => {
      const gap = H.caveat * 0.9;
      const sprites = parts.map((p) => label(p, H.caveat, theme.dim, [0, CAVEAT_ROWS_Y[i]]));
      const total = sprites.reduce((w, s) => w + s.scale.x, 0) + gap * (sprites.length - 1);
      let x = CAVEAT_CENTER_X - total / 2;
      for (const s of sprites) { s.position.x = x + s.scale.x / 2; x += s.scale.x + gap; caveat.push(s); }
    });

    // Panels A, B, C: axis (line, ticks, labels, title), two title rows and the note lines.
    const panelParts = {};
    for (const key of ['A', 'B', 'C']) {
      const p = PANELS[key];
      const axis = component(createAxis({ ...fig, scale: { type: 'linear', min: 0, max: model.outOf }, length: p.x1 - p.x0,
        orientation: 'x', origin: [p.x0, AXIS_Y], ticks: [...AXIS_TICKS], title: model.axisTitle, labelHeight: H.tick }));
      const cx = (p.x0 + p.x1) / 2;
      const titles = [
        label(model.panels[key].title[0], H.title, theme.ink, [cx, TITLE_ROWS_Y[0]], 'center', 600),
        label(model.panels[key].title[1], H.sub, theme.dim, [cx, TITLE_ROWS_Y[1]]),
      ];
      const notes = model.panels[key].note.map((s, i) => label(s, H.note, theme.ink, [cx, NOTE_Y - i * NOTE_STEP]));
      panelParts[key] = { axis, titles, notes };
    }
    const bars = model.bars.map((b) => ({
      b,
      bar: component(createBar({ ...fig, origin: [b.x0, b.y], length: b.length, thickness: BAR_TH, variant: b.variant, token: b.token, label: b.label, labelHeight: H.count })),
    }));

    // Beat 05: the model panel. Row labels right aligned, bars from MODEL.x0 on a 0 to 39 scale.
    const mAxis = component(createAxis({ ...fig, scale: { type: 'linear', min: 0, max: model.model.total }, length: MODEL.x1 - MODEL.x0,
      orientation: 'x', origin: [MODEL.x0, MODEL.axisY], ticks: [...TICKS_MODEL], title: model.model.axisTitle, labelHeight: H.tick }));
    const mTitles = [
      label(model.model.title[0], H.title, theme.ink, [MODEL.titleX, TITLE_ROWS_Y[0]], 'center', 600),
      label(model.model.title[1], H.sub, theme.dim, [MODEL.titleX, TITLE_ROWS_Y[1]]),
    ];
    const mRowLabels = model.model.rows.map((row) => label(row.rowLabel, H.row, theme.ink, [MODEL.labelRight, row.y], 'right', 600));
    const mBars = model.model.rows.map((row) => component(createBar({ ...fig, origin: [MODEL.x0, row.y], length: row.length, thickness: BAR_TH,
      variant: row.variant, token: 'flow', label: row.label, labelHeight: H.count })));
    const closing = label(model.model.closing, H.closing, theme.ink, [MODEL.titleX, MODEL.closingY], 'center', 600);

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const c = cueState(t);
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
      setAlpha(rowLabels, c.rowAlpha);
      setAlpha(caveat, c.caveatAlpha);
      const axisAlpha = { A: c.aAxisAlpha, B: c.bAxisAlpha, C: c.cAxisAlpha };
      const noteAlpha = { A: c.aNoteAlpha, B: c.bNoteAlpha, C: c.cNoteAlpha };
      for (const key of ['A', 'B', 'C']) {
        const parts = panelParts[key];
        parts.axis.update(t, { opacity: axisAlpha[key] });
        setAlpha(parts.titles, axisAlpha[key]);
        setAlpha(parts.notes, noteAlpha[key]);
      }
      const barAlpha = { A: [c.aBarsAlpha, c.aBarsProgress], B: [c.bBarsAlpha, c.bBarsProgress], C: [c.cBarsAlpha, c.cBarsProgress] };
      for (const { b, bar } of bars) bar.update(t, { opacity: barAlpha[b.panel][0], progress: barAlpha[b.panel][1] });
      mAxis.update(t, { opacity: c.mAxisAlpha });
      setAlpha(mTitles, c.mAxisAlpha);
      setAlpha(mRowLabels, c.mAxisAlpha);
      const mp = [c.mBar1Progress, c.mBar2Progress, c.mBar3Progress, c.mBar4Progress, c.mBar5Progress];
      mBars.forEach((bar, i) => bar.update(t, { opacity: c.mBarsAlpha, progress: mp[i] }));
      closing.material.opacity = c.closingAlpha;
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
