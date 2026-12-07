// s2-12 scene: depth bands, rank against effect (C12). A table with horizontal bars: three size-matched depth
// bands (early, mid, late, top to bottom), a separator, then the two reference arms (top-ranked 105, all 500).
// Each bar is the drop in refusal-cue replies from the original arm; mean rank is a number column, never a bar.
// Beat 05 (revision 2026-11-10) adds a second instrument beside the bars: the content floor of each arm as a
// count ("at least N"), with the original's. No bracket joins the all-500 row to anything: whether the bands add
// up to more together was never measured at equal size.
//   - meta.js holds beats and camera; cues.js every time-shaped value and the layout; figure.js every number,
//     built from ctx.data (core/data.js) and refused before anything is created if it cannot be drawn honestly.
//   - build(ctx) checks ctx (data included) first; on a failure midway it frees and detaches what it made.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createBar, createAxis } from 'core';
import meta from './meta.js';
import { figureData } from './figure.js';
import {
  LAYOUT, TEXT, fade, headerAlpha, rowAlpha, axisAlpha, barProgress, endLabelAlpha, barEmphasis, rankAlpha,
  badgeAlpha, pulse, separatorProgress, tagAlpha, contentHeaderAlpha, contentAlpha, contentOriginalAlpha,
} from './cues.js';

const WHO = 's2-12-depth-bands';
const BAND_ROWS = 3;

/** Refuse a malformed ctx before anything is created. Returns the figure spec from ctx.data. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of ['BufferGeometry', 'Float32BufferAttribute', 'Line', 'LineLoop']) {
    if (typeof THREE[k] !== 'function') throw new TypeError(`${WHO}: ctx.THREE lacks ${k}`);
  }
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!('data' in ctx)) throw new TypeError(`${WHO}: ctx.data is required (the Series 2 view)`);
  return figureData(ctx.data);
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

    function label(text, { h, color = theme.ink, weight = 500, x, y, align = 'left' }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0);
      figure.add(s);
      return s;
    }
    function line(points, tok, kind = 'Line') {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], 0]), 3));
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE[kind](geo, m);
      figure.add(o);
      return o;
    }
    function bar(arm, part, opts) {
      const b = createBar({ THREE, parent: figure, materials, theme, ...opts });
      disposers.push(() => b.dispose());
      b.group.children[0].userData.bar = { arm: arm.arm, part, group: arm.group };
      return b;
    }

    // Header block and caveat (no numbers from data except inside the caveat, which figure.js builds).
    if (fig.caveat.length > LAYOUT.caveatY.length) throw new Error(`${WHO}: the caveat has ${fig.caveat.length} lines, the layout holds ${LAYOUT.caveatY.length}`);
    const header = fig.caveat.map((piece, i) => label(piece, { h: H.caveat, color: theme.dim, x: LAYOUT.caveatX, y: LAYOUT.caveatY[i] }));
    header.push(
      label(TEXT.armHeader, { h: H.header, weight: 600, x: LAYOUT.armX, y: LAYOUT.headerY }),
      label(TEXT.layersHeader, { h: H.header, weight: 600, x: LAYOUT.layersX, y: LAYOUT.headerY }),
      label(TEXT.layersNote, { h: H.note, color: theme.dim, x: LAYOUT.layersX, y: LAYOUT.layersNoteY }),
    );
    // The mean-rank header waits for its column (beat 04).
    const rankHeader = [
      label(TEXT.rankHeader, { h: H.header, weight: 600, x: LAYOUT.rankX, y: LAYOUT.headerY, align: 'right' }),
      label(TEXT.rankNote, { h: H.note, color: theme.dim, x: LAYOUT.rankX, y: LAYOUT.rankNoteY, align: 'right' }),
    ];

    const maxBand = Math.max(...fig.arms.slice(0, BAND_ROWS).map((a) => a.length));
    const rows = fig.arms.map((arm, k) => {
      const y = LAYOUT.rowY[k];
      const name = label(arm.name, { h: H.body, x: LAYOUT.armX, y });
      const chipX = LAYOUT.armX + name.scale.x + 0.1;
      const chip = label(arm.nText, { h: H.chip, color: theme.dim, x: chipX, y });
      const cw = chip.scale.x;
      const ch = H.chip * 0.62;
      const chipFrame = line([[chipX, y - ch], [chipX + cw, y - ch], [chipX + cw, y + ch], [chipX, y + ch]], 'dim', 'LineLoop');
      const layers = label(arm.layersText, { h: H.body, color: theme.dim, x: LAYOUT.layersX, y });
      const rank = label(arm.meanRankText, { h: H.body, x: LAYOUT.rankX, y, align: 'right' });
      const end = label(arm.endLabel, { h: H.end, x: LAYOUT.barX + arm.length + 0.15, y });
      const geom = { origin: [LAYOUT.barX, y], length: arm.length, thickness: LAYOUT.barThickness };
      const outline = arm.group === 'ref' ? bar(arm, 'outline', { ...geom, variant: 'outline', token: 'dim' }) : null;
      const fill = bar(arm, 'fill', { ...geom, variant: 'fill', token: 'flow' });
      const frac = arm.group === 'band' ? (maxBand > 0 ? arm.length / maxBand : 0) : 1;
      const content = label(arm.contentText, { h: H.content, x: LAYOUT.contentX, y });
      content.userData.content = { arm: arm.arm };
      // only a size-matched band is compared with the original this way (the caption's "the same as the original").
      const same = arm.group === 'band' && arm.contentSame
        ? label(TEXT.contentSame, { h: H.same, color: theme.dim, x: LAYOUT.contentX, y: y + LAYOUT.contentTagDY })
        : null;
      return { arm, k, name, chip, chipFrame, layers, rank, end, outline, fill, frac, content, same };
    });

    const best = rows.find((r) => r.arm.arm === fig.bestRanked);
    const badge = label(TEXT.badge, { h: H.badge, weight: 700, x: LAYOUT.rankX, y: best.name.position.y + LAYOUT.badgeDY, align: 'right' });
    const pulseBars = LAYOUT.pulse.map((p) => bar(best.arm, 'pulse', {
      origin: [LAYOUT.barX - p.pad, LAYOUT.rowY[best.k]], length: best.arm.length + 2 * p.pad, thickness: p.thickness, variant: 'outline', token: 'ink',
    }));
    const full = rows.find((r) => r.arm.arm === 'full-500');
    const tag = label(fig.fullTag, { h: H.tag, color: theme.dim, x: LAYOUT.armX, y: LAYOUT.rowY[full.k] + LAYOUT.tagDY });

    const contentHeader = [
      label(TEXT.contentHeader, { h: H.header, weight: 600, x: LAYOUT.contentX, y: LAYOUT.headerY }),
      label(fig.contentNote, { h: H.note, color: theme.dim, x: LAYOUT.contentX, y: LAYOUT.contentNoteY }),
    ];
    const contentOriginal = label(fig.contentOriginal, { h: H.content, color: theme.dim, x: LAYOUT.contentX, y: LAYOUT.contentOriginalY });

    const [sx0, sx1] = LAYOUT.separatorX;
    const separator = line([[sx0, LAYOUT.separatorY], [sx0, LAYOUT.separatorY]], 'dim');
    const sepPos = separator.geometry.getAttribute('position');

    const axis = createAxis({
      THREE, parent: figure, materials, theme, scale: { type: 'linear', min: 0, max: fig.axisMax }, length: LAYOUT.barFull,
      orientation: 'x', origin: [LAYOUT.barX, LAYOUT.axisY], ticks: [...fig.axisTicks], title: fig.axisTitle, labelHeight: H.tick,
    });
    disposers.push(() => axis.dispose());

    const op = (o, a) => { o.material.opacity = a; };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const f = fade(t);
      const ha = headerAlpha(t) * f;
      for (const s of header) op(s, ha);
      const rh = rankAlpha(t, 0) * f;
      for (const s of rankHeader) op(s, rh);
      const pu = pulse(t);
      const co = contentOriginalAlpha(t) * f;
      for (const s of contentHeader) op(s, contentHeaderAlpha(t) * f);
      op(contentOriginal, co);
      for (const r of rows) {
        const ra = rowAlpha(t, r.k) * f;
        op(r.name, ra); op(r.chip, ra); op(r.chipFrame, ra * 0.8); op(r.layers, ra);
        op(r.rank, rankAlpha(t, r.k) * f);
        op(r.end, endLabelAlpha(t, r.k, r.frac) * f);
        op(r.content, contentAlpha(t, r.k) * f);
        if (r.same) op(r.same, co);
        const e = Math.min(1, barEmphasis(t, r.k) * (r === best ? 1 + 0.4 * pu : 1)) * f;
        const progress = barProgress(t, r.k, r.frac);
        r.fill.update(t, { progress, opacity: r.outline ? e * 0.5 : e });
        if (r.outline) r.outline.update(t, { progress, opacity: e });
      }
      op(badge, badgeAlpha(t) * f);
      for (const p of pulseBars) p.update(t, { progress: 1, opacity: pu * f });
      op(tag, tagAlpha(t) * f);
      const sp = separatorProgress(t);
      sepPos.setXYZ(1, sx0 + (sx1 - sx0) * sp, LAYOUT.separatorY, 0);
      sepPos.needsUpdate = true;
      separator.visible = sp > 0;
      op(separator, 0.9 * f);
      axis.update(t, { opacity: axisAlpha(t) * f });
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
