// s2-15 scene: what is still unknown (teaching). The shared Series 2 grid (core createSeries2Grid) with faint accent
// edges on the band rows, then three equal story cards above it (none highlighted), a leftward-only attention bundle
// at band row 18 to 25 with "?" marks on its targets, rank and effect chips beside the C12 bands (order from the data,
// no numbers), and a checklist of things not done, every item in the pending role with an empty box.
//   - meta.js holds beats and camera; cues.js every time-shaped value and the layout; unknowns.js every
//     data-derived string, read from ctx.data and refused before anything is created if it cannot be read.
//   - build(ctx) checks ctx (data included) first; on a failure midway it frees and detaches what it made.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
// Local stand-ins for primitives core lacks (NEEDS-CORE.md): band row edge outline, card, status chip, checklist.
import { defineScene, THEMES, makeLabel, disposeLabel, createSeries2Grid, createAttentionBundle, ARC_Y, SERIES2_GRID } from 'core';
import meta from './meta.js';
import { sceneText } from './unknowns.js';
import {
  TOKENS, NX, ROW_KEYS, BAND_KEYS, LAYOUT, BUNDLE, TEXT,
  fade, labelAlpha, cellBuild, bandEdge, gridDim, labelDim, cueCaveatAlpha, cardAlpha, bundleAlpha, markAlpha, chipAlpha, itemAlpha, listHeaderAlpha, bundleOptions,
} from './cues.js';

const WHO = 's2-15-unknowns';
const NEED_THREE = ['Group', 'Sprite', 'SpriteMaterial', 'CanvasTexture', 'BufferGeometry', 'Float32BufferAttribute', 'Line', 'LineLoop'];

/** Refuse a malformed ctx before anything is created. Returns the text spec from ctx.data. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of NEED_THREE) if (typeof THREE[k] !== 'function') throw new TypeError(`${WHO}: ctx.THREE lacks ${k}`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.cellBack !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!('data' in ctx)) throw new TypeError(`${WHO}: ctx.data is required (the Series 2 view)`);
  return sceneText(ctx.data);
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
  const txt = checkCtx(ctx);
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
    let now = 0;
    figure = new THREE.Group();
    figure.name = WHO;
    root.add(figure);
    const H = LAYOUT.h;

    function label(text, { h, color = theme.ink, weight = 500, x, y, z = 0.3, align = 'left', role }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, z);
      s.userData.role = role;
      figure.add(s);
      return s;
    }
    function line(points, tok, kind = 'Line', role) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], p[2] ?? 0.3]), 3));
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE[kind](geo, m);
      o.userData.role = role;
      figure.add(o);
      return o;
    }
    const rect = (x0, y0, x1, y1, tok, role, z) => line([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], tok, 'LineLoop', role);

    // The grid frees its own cells, labels and materials on dispose.
    const grid = createSeries2Grid({
      THREE, root: figure, theme, materials, columns: NX,
      origin: [...LAYOUT.grid.origin], scale: LAYOUT.grid.scale, seed: LAYOUT.grid.seed,
    });
    disposers.push(() => grid.dispose());
    const L = grid.layout;
    const cw = L.cellSize.w / 2;
    const chh = L.cellSize.h / 2;
    const left = L.colX(0) - cw;
    const right = L.colX(NX - 1) + cw;
    const rowIdx = new Map(ROW_KEYS.map((k, j) => [k, j]));

    // Band row edges: faint accent outlines (core has no row edge stroke; NEEDS-CORE 1).
    const p = LAYOUT.edgePad;
    const edges = BAND_KEYS.map((k) => rect(left - p, L.rowY(k) - chh - p, right + p, L.rowY(k) + chh + p, 'flow', 'bandEdge', 0.2));

    // The scene's one statement of the numbering, under the row label column's top, and the illustrative tag.
    const note = label(TEXT.note, { h: H.note, color: theme.dim, x: L.rowLabelX, y: L.rowY('35') + LAYOUT.noteDY, align: 'right', role: 'note' });
    // Token labels drawn here, not by the grid: the grid takes one token per column and "chat suffix" spans two.
    const tokens = TOKENS.map((k) => label(k.text, {
      h: SERIES2_GRID.labelH, x: k.cols.reduce((s, c) => s + L.colX(c), 0) / k.cols.length, y: L.tokenY, z: 0.2, align: 'center', role: 'token',
    }));
    const illus = label(TEXT.illustrative, { h: H.note, color: theme.dim, x: L.rowLabelX, y: L.tokenY, align: 'right', role: 'illustrative' });

    // Beat 02: three equal muted cards (same frame, same ink, same opacity: none is the answer).
    const C = LAYOUT.cards;
    const cards = TEXT.cards.map((lines, k) => {
      const x = C.x[k];
      const top = C.y + (C.lineGap * (lines.length - 1)) / 2 + H.card / 2 + C.padY;
      const bottom = C.y - (C.lineGap * (lines.length - 1)) / 2 - H.card / 2 - C.padY;
      const frame = rect(x - C.w / 2, bottom, x + C.w / 2, top, 'dim', 'cardFrame', 0.3);
      const texts = lines.map((s, i) => label(s, { h: H.card, x, y: C.y + (C.lineGap * (lines.length - 1)) / 2 - i * C.lineGap, align: 'center', role: 'card' }));
      return { frame, texts };
    });

    // Beat 03: attention bundle, last column to earlier columns only (core refuses a target >= src).
    const layer = rowIdx.get(BUNDLE.rowKey);
    const bundle = createAttentionBundle({
      THREE, parent: figure, materials, columnX: (i) => L.colX(i), rowY: (j) => L.rowY(ROW_KEYS[j]) - ARC_Y,   // the bundle lifts by ARC_Y (unscaled); start at the row centre
      layer, src: BUNDLE.src, targets: [...BUNDLE.targets], ...bundleOptions(),
    });
    disposers.push(() => bundle.dispose());
    const marks = BUNDLE.targets.map((tg) => label(TEXT.mark, {
      h: H.mark, color: theme.ink, weight: 700, x: L.colX(tg), y: L.rowY(BUNDLE.rowKey), z: 0.7, align: 'center', role: 'mark',
    }));

    // Beat 04: per C12 band, a tick spanning its rows, its name, an effect chip (accent frame) and a rank chip (ink).
    const K = LAYOUT.chips;
    const chips = txt.chips.map((c) => {
      const ys = c.keys.map((k) => L.rowY(k));
      const lo = Math.min(...ys) - chh;
      const hi = Math.max(...ys) + chh;
      const y = (lo + hi) / 2;
      const tick = line([[K.tickX, lo, 0.3], [K.tickX, hi, 0.3]], 'dim', 'Line', 'chipTick');
      const name = label(c.name, { h: H.chipName, color: theme.dim, x: K.nameX, y, role: 'chipName' });
      let x = K.nameX + name.scale.x + K.gap + K.padX;
      const parts = [];
      for (const [text, tok] of [[c.effectText, 'flow'], [c.rankText, 'ink']]) {
        const s = label(text, { h: H.chip, x, y, role: 'chip' });
        const fh = H.chip * 0.66;
        const frame = rect(x - K.padX, y - fh, x + s.scale.x + K.padX, y + fh, tok, 'chipFrame', 0.3);
        parts.push(s, frame);
        x += s.scale.x + 2 * K.padX + K.gap;
      }
      return { tick, name, parts };
    });

    // Beat 05: checklist, every item pending: an empty box (never a check) and the pending colour.
    const Li = LAYOUT.list;
    const header = label(TEXT.listHeader, { h: H.header, color: theme.dim, weight: 600, x: Li.boxX, y: Li.headerY, role: 'listHeader' });
    if (txt.checklist.length > Li.itemY.length) throw new Error(`${WHO}: ${txt.checklist.length} checklist items, the layout holds ${Li.itemY.length}`);
    const items = txt.checklist.map((s, k) => {
      const y = Li.itemY[k];
      const b = Li.box / 2;
      const box = rect(Li.boxX, y - b, Li.boxX + Li.box, y + b, 'dim', 'checkBox', 0.3);
      const text = label(s, { h: H.item, color: theme.pending, x: Li.textX, y, role: 'item' });
      return { box, text };
    });

    // Beat 04: the cue caveat under the token row, with the chips.
    const cueCaveat = label(TEXT.cueCaveat, { h: H.note, color: theme.dim, x: 0, y: L.tokenY - LAYOUT.cueCaveatDY, align: 'center', role: 'cueCaveat' });

    const light = theme.name === 'light';
    const amb = Array.from({ length: NX }, () => new Float32Array(ROW_KEYS.length));
    const bandSet = new Set(BAND_KEYS);
    const state = {
      build: (i, key) => cellBuild(now, i, rowIdx.get(key)),
      dim: () => gridDim(now) * fade(now),
      glow: (_i, key) => (bandSet.has(key) ? 0.16 * bandEdge(now) : 0),
      rowLabelOpacity: () => 0.9 * labelAlpha(now) * labelDim(now, light) * fade(now),
      countLabelOpacity: () => 0.9 * labelAlpha(now) * labelDim(now, light) * fade(now),
      amb,
    };
    const op = (o, a) => { o.material.opacity = a; };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      const f = fade(t);
      const g = gridDim(t) * f;
      for (const col of amb) col.fill(0);
      bundle.update(t, amb);
      grid.update(t, state);
      const e = bandEdge(t) * 0.55 * g;
      for (const o of edges) op(o, e);
      const lg = labelDim(t, light) * f;
      op(note, 0.9 * labelAlpha(t) * lg);
      op(illus, 0.9 * cellBuild(t, 0, 0) * lg);
      TOKENS.forEach((k, q) => op(tokens[q], lg * cellBuild(t, k.cols[0], 0)));
      op(cueCaveat, cueCaveatAlpha(t) * f);
      cards.forEach((c, k) => {
        const a = cardAlpha(t, k) * f;
        op(c.frame, 0.85 * a);
        for (const s of c.texts) op(s, a);
      });
      const m = markAlpha(t) * f;
      for (const s of marks) op(s, m);
      chips.forEach((c, k) => {
        const a = chipAlpha(t, k) * f;
        op(c.tick, 0.8 * a);
        op(c.name, a);
        for (const o of c.parts) op(o, a);
      });
      op(header, listHeaderAlpha(t) * f);
      items.forEach((it, k) => {
        const a = itemAlpha(t, k) * f;
        op(it.box, a);
        op(it.text, a);
      });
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
