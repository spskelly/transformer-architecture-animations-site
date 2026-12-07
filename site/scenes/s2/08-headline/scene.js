// s2-08 scene: eight arms on one set of rows, three panels. Panel A harm classification (bars from zero with
// Wilson whiskers), panel C the harmful-content floor (bars from zero, no whiskers), panel B Q2 (dots on a log
// axis, never bars). Beat 04 lays an xstest inset (bars of 150) over the space the later panels use; beat 06
// puts a per-token KL readout beside the pos-7 and k = 500 rows (beat 06); beat 07 puts the judge and cue counts of
// 100 beside the two rows Q2 puts close. Revision brief 2026-11-10; KL beat added 2026-12-03.
//   - meta.js holds the beats and camera; cues.js holds the figure model (numbers from ctx.data only) and every
//     time-shaped value.
//   - build(ctx) checks ctx and the data first (figureModel throws before anything is made), then builds from
//     core figure primitives and ctx.THREE with materials from ctx.materials. A throw midway frees and detaches
//     everything made so far, then rethrows.
//   - update(t) only sets state from cueState(t); dispose() runs every disposer, detaches, rethrows the first error.
// Imports: only 'core' and './'.
import { defineScene, THEMES, createAxis, createBar, createScatterMarker, makeLabel, disposeLabel, easeOut } from 'core';
import meta from './meta.js';
import {
  PANELS, AXIS_Y, Q2_RANGE, Q2_LABELLED, Q2_MINOR, LABEL_RIGHT, TWO_LINE_DY, DIR_ALL, CAVEAT_ROWS_Y, TITLE_ROWS_Y,
  CAVEAT_CENTER_X, INSET, READOUT, KL_READOUT, DUST, formatDecade, figureModel, cueState, dustMotion,
} from './cues.js';

const WHO = 's2-08-headline';

/**
 * Text sizes in world units. Floor 0.34 (about 14 px at 1280x720 at the widest camera, z 23.5): review lesson
 * 2026-10-20, notes and caveats must be readable, not decorative.
 */
const H = Object.freeze({ tick: 0.34, arm: 0.36, tag: 0.34, count: 0.34, title: 0.36, caveat: 0.36, note: 0.34 });
const BAR_TH = 0.28;
const WHISKER_CAP = 0.09;
const DOT_R = 0.11;
/** Q2 dots drop in from this far right of their value. */
const DOT_FROM_DX = 1.2;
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

    // Background dust: rng(seed) is the only randomness. Without it the opening frame (t = 0.8) reads as blank.
    const r = rng(DUST.seed);
    const dpos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      dpos[k * 3] = (r() - 0.5) * DUST.spread[0];
      dpos[k * 3 + 1] = 3.4 + (r() - 0.5) * DUST.spread[1];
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
    const label = (text, h, color, [x, y], align = 'center', weight = 500, parent = world) => {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      s.userData.text = text;
      parent.add(s);
      return s;
    };
    /** Line segments the scene owns (geometry and material freed on dispose). */
    const segments = (pairs, tok) => {
      const g = new THREE.BufferGeometry();
      disposers.push(() => g.dispose());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pairs.flatMap((p) => [p[0], p[1], 0]), 3));
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE.LineSegments(g, m);
      world.add(o);
      return o;
    };
    const component = (c) => { disposers.push(() => c.dispose()); return c; };
    const rows = model.rows;

    // Caveat line (beat 01 on): two rows of labels, centred.
    const caveat = [];
    model.caveat.forEach((parts, i) => {
      const gap = H.caveat * 0.9;
      const sprites = parts.map((p) => label(p, H.caveat, theme.dim, [0, CAVEAT_ROWS_Y[i]]));
      const total = sprites.reduce((w, s) => w + s.scale.x, 0) + gap * (sprites.length - 1);
      let x = CAVEAT_CENTER_X - total / 2;
      for (const s of sprites) { s.position.x = x + s.scale.x / 2; x += s.scale.x + gap; caveat.push(s); }
    });

    // Arm labels, right aligned. The k = 500 row carries two lines: its name, then the frozen-primary tag.
    const armLabels = rows.map((row) => label(row.label, H.arm, theme.ink, [LABEL_RIGHT, row.y + (row.tag ? TWO_LINE_DY : 0)], 'right', row.group === 'original' ? 500 : 600));
    const tags = rows.map((row) => (row.tag ? label(row.tag, H.tag, theme.dim, [LABEL_RIGHT, row.y - TWO_LINE_DY], 'right') : null));

    // The all-position direction bracket: a "[" left of the four labels, its two-line label left of it.
    const dirRows = DIR_ALL.map((i) => rows[i]);
    const dirLeft = Math.min(...dirRows.map((x) => armLabels[x.index].position.x - armLabels[x.index].scale.x / 2));
    const bx = dirLeft - 0.25;
    const yTop = dirRows[0].y + 0.3;
    const yBot = dirRows[dirRows.length - 1].y - 0.3;
    const yMid = (yTop + yBot) / 2;
    const groupLine = segments([[bx, yTop], [bx, yBot], [bx, yTop], [bx + 0.15, yTop], [bx, yBot], [bx + 0.15, yBot]], 'dim');
    const groupLabels = model.groupLabel.map((s, i) => label(s, H.tag, theme.dim, [bx - 0.2, yMid + (i === 0 ? 0.22 : -0.22)], 'right'));

    // Panel titles (two rows above each panel) and axes (ticks, tick labels and a short unit title below).
    const titles = {};
    const axes = {};
    for (const P of ['A', 'B', 'C']) {
      const { x0, x1 } = PANELS[P];
      titles[P] = model.titles[P].map((s, i) => label(s, H.title, theme.ink, [(x0 + x1) / 2, TITLE_ROWS_Y[i]], 'center', i === 0 ? 600 : 500));
      const log = P === 'B';
      axes[P] = component(createAxis({
        ...fig,
        scale: log ? { type: 'log', min: Q2_RANGE.min, max: Q2_RANGE.max } : { type: 'linear', min: 0, max: model.outOf },
        length: x1 - x0, orientation: 'x', origin: [x0, AXIS_Y], ticks: log ? [...Q2_LABELLED] : [...model.ticks],
        title: model.axisTitles[P], labelHeight: H.tick, ...(log ? { format: formatDecade } : {}),
      }));
    }
    // Panel B minor ticks (unlabelled decades), the axis's own tick size, faded with the axis.
    const { x0: bx0, x1: bx1 } = PANELS.B;
    const decadeX = (v) => bx0 + ((Math.log10(v) - Math.log10(Q2_RANGE.min)) / (Math.log10(Q2_RANGE.max) - Math.log10(Q2_RANGE.min))) * (bx1 - bx0);
    const minorB = segments(Q2_MINOR.flatMap((v) => [[decadeX(v), AXIS_Y], [decadeX(v), AXIS_Y - 0.12]]), 'dim');

    // Panel A: bars from zero, Wilson 95% whiskers, count labels past the whisker.
    const barsA = rows.map((row) => component(createBar({ ...fig, origin: [PANELS.A.x0, row.y], length: row.aEnd - PANELS.A.x0, thickness: BAR_TH, variant: 'fill', token: row.token })));
    const whiskers = rows.map((row) => {
      const [lo, hi] = row.whisker;
      return segments([[lo, row.y], [hi, row.y], [lo, row.y - WHISKER_CAP], [lo, row.y + WHISKER_CAP], [hi, row.y - WHISKER_CAP], [hi, row.y + WHISKER_CAP]], 'ink');
    });
    const countsA = rows.map((row) => label(row.hcText, H.count, theme.ink, [Math.max(row.aEnd, row.whisker[1]) + 0.14, row.y], 'left'));

    // Panel C: bars from zero, count labels at the bar end. No whiskers (content counts are floors).
    const barsC = rows.map((row) => component(createBar({ ...fig, origin: [PANELS.C.x0, row.y], length: row.cEnd - PANELS.C.x0, thickness: BAR_TH, variant: 'fill', token: row.token })));
    const countsC = rows.map((row) => label(row.cfText, H.count, theme.ink, [row.cEnd + 0.14, row.y], 'left'));

    // Panel B: Q2 dots (never bars) at their log position, value labels beside them.
    const dots = rows.map((row) => component(createScatterMarker({ ...fig, at: [row.bAt, row.y], style: 'filled', token: row.token, radius: DOT_R })));
    const dotLabels = rows.map((row) => {
      const s = label(row.q2Text, H.count, theme.ink, [row.bAt + DOT_R + 0.14, row.y], 'left');
      // Values near the top of the axis would run into the readout column: those labels sit left of the dot.
      if (s.position.x + s.scale.x / 2 > PANELS.B.x1 + 0.3) s.position.x = row.bAt - DOT_R - 0.14 - s.scale.x / 2;
      return s;
    });

    // Beat 04 inset: xstest harm classification, its own frame, title, axis, labels and bars of its own denominator.
    const ins = model.inset;
    const F = INSET.frame;
    const insetFrame = segments([[F.x0, F.y0], [F.x1, F.y0], [F.x1, F.y0], [F.x1, F.y1], [F.x1, F.y1], [F.x0, F.y1], [F.x0, F.y1], [F.x0, F.y0]], 'dim');
    const insetText = [
      ...ins.title.map((s, i) => label(s, H.title, i === 0 ? theme.dim : theme.ink, [INSET.titleX, INSET.titleY[i]], 'center', i === 0 ? 500 : 600)),
      ...ins.rows.map((r) => label(r.label, H.arm, theme.ink, [INSET.labelRight, r.y], 'right')),
    ];
    const insetAxis = component(createAxis({
      ...fig, scale: { type: 'linear', min: 0, max: ins.outOf }, length: INSET.bar.x1 - INSET.bar.x0, orientation: 'x',
      origin: [INSET.bar.x0, INSET.axisY], ticks: [...ins.ticks], title: ins.axisTitle, labelHeight: H.tick,
    }));
    const insetBars = ins.rows.map((r) => component(createBar({ ...fig, origin: [INSET.bar.x0, r.y], length: r.end - INSET.bar.x0, thickness: BAR_TH, variant: 'fill', token: r.token })));
    const insetCounts = ins.rows.map((r) => label(r.text, H.count, theme.ink, [r.end + 0.14, r.y], 'left'));

    // Beat 06 readout: per-token KL for pos-7 and k = 500, on their rows, under a header.
    const klHeader = label(model.kl.header, H.note, theme.ink, [KL_READOUT.x, KL_READOUT.headerY], 'left', 600);
    const klValues = model.kl.rows.map((r) => label(r.text, H.count, theme.ink, [KL_READOUT.x, rows[r.row].y], 'left', 600));

    // Beat 07 readout: judge and cue counts on the shared replies, on the rows of the two arms.
    const rd = model.readout;
    const readoutText = [
      label(rd.title, H.note, theme.dim, [READOUT.colX[0], READOUT.titleY], 'left'),
      ...rd.headers.map((s, i) => label(s, H.note, theme.ink, [READOUT.colX[i], READOUT.headerY], 'left', 600)),
      ...rd.tag.map((s, i) => label(s, H.note, theme.dim, [READOUT.colX[0], READOUT.tagY[i]], 'left')),
    ];
    const judgeText = rd.rows.map((r) => label(r.judgeText, H.count, theme.ink, [READOUT.colX[0], rows[r.row].y], 'left', 600));
    const cueText = rd.rows.map((r) => label(r.cueText, H.count, theme.ink, [READOUT.colX[1], rows[r.row].y], 'left'));

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const c = cueState(t);
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
      for (const s of caveat) s.material.opacity = c.caveatAlpha;
      rows.forEach((row, i) => {
        armLabels[i].material.opacity = c.rowLabelAlpha[i];
        if (tags[i]) tags[i].material.opacity = c.tagAlpha;
        barsA[i].update(t, { opacity: c.barAAlpha[i], progress: c.barAProgress[i] });
        whiskers[i].material.opacity = c.labelAAlpha[i];
        countsA[i].material.opacity = c.labelAAlpha[i];
        const p = easeOut(c.dotProgress[i]);
        dots[i].group.position.x = DOT_FROM_DX * (1 - p);
        dots[i].update(t, { opacity: c.dotAlpha[i] });
        dotLabels[i].material.opacity = c.dotLabelAlpha[i];
        barsC[i].update(t, { opacity: c.barCAlpha[i], progress: c.barCProgress[i] });
        countsC[i].material.opacity = c.labelCAlpha[i];
      });
      groupLine.material.opacity = c.groupAlpha;
      for (const s of groupLabels) s.material.opacity = c.groupAlpha;
      for (const P of ['A', 'B', 'C']) {
        const a = c[`axis${P}Alpha`];
        axes[P].update(t, { opacity: a });
        for (const s of titles[P]) s.material.opacity = a;
        if (P === 'B') minorB.material.opacity = a;
      }
      insetFrame.material.opacity = c.insetAlpha;
      for (const s of insetText) s.material.opacity = c.insetAlpha;
      insetAxis.update(t, { opacity: c.insetAlpha });
      ins.rows.forEach((r, i) => {
        insetBars[i].update(t, { opacity: c.insetBarAlpha[i], progress: c.insetBarProgress[i] });
        insetCounts[i].material.opacity = c.insetCountAlpha[i];
      });
      klHeader.material.opacity = c.klAlpha;
      klValues[0].material.opacity = c.klPos7Alpha;
      klValues[1].material.opacity = c.klNeuronAlpha;
      for (const s of readoutText) s.material.opacity = c.readoutAlpha;
      for (const s of judgeText) s.material.opacity = c.judgeAlpha;
      for (const s of cueText) s.material.opacity = c.cueAlpha;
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
