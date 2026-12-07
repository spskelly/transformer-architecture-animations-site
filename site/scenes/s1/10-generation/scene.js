// S1-10: generation. Prefill builds the prompt's columns together and fills the KV cache; decode adds one
// column per token, bottom to top, attending back over the cache; the attention triangle shows the square.
// Shape of the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera; cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx, then makes objects only from core factories, ./quads.js and ctx.THREE, with
//     materials from ctx.materials. If anything throws midway, what was made is disposed and detached.
//   - update(t) validates t, then only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
import { defineScene, THEMES, createGrid, createAttentionBundle, makeLabel, disposeLabel, CELL } from 'core';
import meta from './meta.js';
import { createQuadField, createRectLines } from './quads.js';
import {
  TOKENS, NX, NY, TOP, ROW_LABELS, WORLD_Y, GRID_SEED, CACHE_Z, DECODE, BUNDLES, TRI, DUST, TEXT,
  colX, cellBuild, columnDim, cellGlow, tokenOpacity, rowLabelOpacity, bundleOptions,
  sliver, kvBuild, cacheRead, chipState, tagAlpha, triFrame, triFill, triEmpty,
  readoutAlpha, listAlpha, dustMotion,
} from './cues.js';

const WHO = 's1-10-generation';

// Look constants (opacities are multiplied into theme materials; colours and blending stay the theme's).
// Cache plates are thin K and V slivers stacked per cell, a faint layer behind the grid rather than blocks on it.
const PLATE = { w: 0.62, h: 0.12, dy: 0.09, kOpacity: { additive: 0.38, normal: 0.55 }, vOpacity: { additive: 0.32, normal: 0.5 } };
const SLIVER = { w: 0.62, h: 0.12, opacity: 0.9 };
const CHIP = { w: 1.5, h: 0.62, label: 0.46, back: 0.92, edge: 0.9 };
const TRI_LOOK = { inset: 0.8, fill: { additive: 0.5, normal: 0.9 }, empty: 0.28, frame: 0.5 };
const TAG_Y = 11.75;                        // grid-local (world 6.25): just over the top cells; the "." chip has left by then

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.stroke !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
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
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];                         // objects added to root, removed on dispose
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
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it

    const world = new THREE.Group();       // grid-local coordinates
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);
    const front = new THREE.Group();       // world coordinates: the triangle and its text
    root.add(front);
    made.push(front);

    // A label the scene owns: text kept in userData (tests read it), freed on dispose.
    const label = (parent, text, height, color, weight = 500) => {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => { parent.remove(s); disposeLabel(s); });
      s.userData.text = text;
      parent.add(s);
      return s;
    };
    // A quad field or rect-line set the scene owns; it frees its geometry and the material it is handed.
    const field = (make, parent, material, capacity, opacity) => {
      let f;
      try {
        f = make({ THREE, parent, material, capacity });
      } catch (e) {
        material.dispose();
        throw e;
      }
      disposers.push(() => f.dispose());
      material.opacity = opacity;
      return f;
    };

    // The grid frees its own geometries, textures, labels and cell materials on dispose.
    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());
    const { colX: gx, rowY } = grid.layout;

    const bundles = [];
    for (const b of BUNDLES) {
      const bundle = createAttentionBundle({
        THREE, parent: world, materials, columnX: gx, rowY,
        layer: b.layer, src: b.src, targets: [...b.targets], ...bundleOptions(b),
      });
      bundles.push({ b, bundle });
      disposers.push(() => bundle.dispose());
    }

    // KV cache stack behind the grid: a K sliver over a V sliver per cell, layer rows only (no embedding row).
    const look = theme.blending;            // 'additive' or 'normal' (checkCtx validated the theme)
    const cells = NX * (NY - 1);
    const cacheK = field(createQuadField, world, materials.stroke('attention'), cells, PLATE.kOpacity[look]);
    const cacheV = field(createQuadField, world, materials.stroke('flow'), cells, PLATE.vOpacity[look]);
    const slivK = field(createQuadField, world, materials.stroke('attention'), cells, SLIVER.opacity);
    const slivV = field(createQuadField, world, materials.stroke('flow'), cells, SLIVER.opacity);
    const cacheLabel = label(world, TEXT.cache, 0.4, theme.dim);
    cacheLabel.position.set(colX(0) - 0.6, TOP + 1.25, CACHE_Z);

    // Next-token chips: an ink label on a small card with an outline.
    const chips = DECODE.map((d) => {
      const back = field(createQuadField, world, materials.cellBack(), 1, 0);
      const edge = field(createRectLines, world, materials.edge(), 1, 0);
      const text = label(world, d.token, CHIP.label, theme.ink, 600);
      return { d, back, edge, text, w: text.scale.x, h: text.scale.y };
    });

    // "cached, not recomputed" over columns 0 to 5, with a bracket line under it.
    const tag = label(world, TEXT.tag, 0.44, theme.dim);
    tag.position.set((colX(0) + colX(5)) / 2, TAG_Y + 0.38, 0.3);
    const bracket = field(createRectLines, world, materials.edge(), 1, 0);
    bracket.set(0, (colX(0) + colX(5)) / 2, TAG_Y, 0.3, colX(5) - colX(0) + CELL.w, 0);

    // Attention triangle: filled squares (attention colour), muted empty squares above the diagonal, a frame.
    const n1 = TRI.n1;
    const triFilled = field(createQuadField, front, materials.stroke('attention'), (n1 * (n1 + 1)) / 2, TRI_LOOK.fill[look]);
    const triEmptyL = field(createRectLines, front, materials.edge(), (n1 * (n1 - 1)) / 2, TRI_LOOK.empty);
    const triBox = field(createRectLines, front, materials.edge(), 1, 0);
    const triLabel = label(front, TEXT.triangle, 0.42, theme.dim);
    const readout = label(front, TEXT.readout, 0.5, theme.ink, 600);
    const list = TEXT.list.map((s) => label(front, s, 0.38, theme.dim));
    const cx1 = TRI.x0 + TRI.side1 / 2;
    readout.position.set(cx1, TRI.yTop - TRI.side1 - 0.75, 0);
    list.forEach((s, k) => s.position.set(cx1, TRI.yTop - TRI.side1 - 1.45 - k * 0.55, 0));

    // Background dust last: rng(seed) is the only randomness. The scene made the material, so it frees it.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = DUST.x0 + (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    disposers.push(() => dustGeo.dispose());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dustMat = materials.points();
    disposers.push(() => dustMat.dispose());
    const dust = new THREE.Points(dustGeo, dustMat);
    root.add(dust);
    made.push(dust);

    // Attention tint per cell, rebuilt from zero every frame. Prefill bundles tint the grid; decode bundles
    // write into a scratch copy and only their source column reaches the grid, so held columns stay dark
    // (their keys and values are read from the cache, whose tiles pulse instead).
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const scratch = Array.from({ length: NX }, () => new Float32Array(NY));
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      amb,
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };

    function updateCache(t) {
      let slot = 0;
      for (let i = 0; i < NX; i++) {
        for (let j = 1; j < NY; j++, slot++) {
          const kv = kvBuild(t, i, j);
          const read = cacheRead(t, i, j);
          // a landed plate settles from a little wider and lower; a read swells it briefly
          const sw = kv * (1 + 0.15 * (1 - kv) + 0.7 * read);
          const sh = kv * (1 + 1.2 * read);
          const y = rowY(j) - (1 - kv) * 0.2;
          cacheK.set(slot, gx(i), y + PLATE.dy, CACHE_Z, PLATE.w * sw, PLATE.h * sh);
          cacheV.set(slot, gx(i), y - PLATE.dy, CACHE_Z, PLATE.w * sw, PLATE.h * sh);
          const sv = sliver(t, i, j);
          if (sv.visible) {
            const e = sv.u * sv.u;                                         // accelerates into the stack
            const z = -CELL.d / 2 + (CACHE_Z + CELL.d / 2) * e;
            const lift = 0.3 * Math.sin(Math.PI * sv.u);
            const grow = 1.4 - 0.4 * e;                                    // leaves wide, lands at plate size
            slivK.set(slot, gx(i), rowY(j) + PLATE.dy + lift, z, SLIVER.w * grow, SLIVER.h);
            slivV.set(slot, gx(i), rowY(j) - PLATE.dy - lift, z, SLIVER.w * grow, SLIVER.h);
          } else {
            slivK.set(slot, 0, 0, 0, 0, 0);
            slivV.set(slot, 0, 0, 0, 0, 0);
          }
        }
      }
      cacheLabel.material.opacity = 0.85 * kvBuild(t, 0, 1);
    }

    function updateChips(t) {
      for (const c of chips) {
        const s = chipState(t, c.d);
        const w = CHIP.w * s.scale, h = CHIP.h * s.scale;
        c.back.set(0, s.x, s.y, s.z, w, h);
        c.edge.set(0, s.x, s.y, s.z + 0.01, w, h);
        c.back.object.material.opacity = CHIP.back * s.opacity;
        c.edge.object.material.opacity = CHIP.edge * s.opacity;
        c.text.position.set(s.x, s.y, s.z + 0.02);
        c.text.scale.set(c.w * s.scale, c.h * s.scale, 1);
        c.text.material.opacity = s.opacity;
      }
    }

    function updateTriangle(t) {
      const f = triFrame(t);
      const n = Math.min(n1, Math.ceil(f.nf - 1e-9));
      const cell = f.cell;
      let a = 0, b = 0;
      for (let q = 0; q < n1; q++) {
        for (let k = 0; k <= q; k++, a++) {
          const v = q < n ? triFill(t, q, k) : 0;
          if (v > 0) {
            const pop = q < TRI.n0 ? v + 0.3 * Math.sin(Math.PI * v) : v;
            const sz = cell * TRI_LOOK.inset * pop;
            triFilled.set(a, TRI.x0 + (k + 0.5) * cell, TRI.yTop - (q + 0.5) * cell, 0, sz, sz);
          } else {
            triFilled.set(a, 0, 0, 0, 0, 0);
          }
        }
        for (let k = q + 1; k < n1; k++, b++) {
          const v = q < n && k < n ? triEmpty(t, q, k) : 0;
          if (v > 0) {
            const sz = cell * TRI_LOOK.inset * v;
            triEmptyL.set(b, TRI.x0 + (k + 0.5) * cell, TRI.yTop - (q + 0.5) * cell, 0, sz, sz);
          } else {
            triEmptyL.set(b, 0, 0, 0, 0, 0);
          }
        }
      }
      triEmptyL.object.material.opacity = TRI_LOOK.empty * f.frameAlpha;
      triFilled.object.material.opacity = TRI_LOOK.fill[look] * f.frameAlpha;
      const side = cell * f.nf;
      triBox.set(0, TRI.x0 + side / 2, TRI.yTop - side / 2, -0.01, side * f.frameAlpha, side * f.frameAlpha);
      triBox.object.material.opacity = TRI_LOOK.frame * f.frameAlpha;
      triLabel.position.set(TRI.x0 + side / 2, TRI.yTop + 0.55, 0);
      triLabel.material.opacity = f.labelAlpha;
      readout.material.opacity = readoutAlpha(t);
      list.forEach((s, k) => { s.material.opacity = listAlpha(t, k); });
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      for (const col of amb) col.fill(0);
      for (const { b, bundle } of bundles) {
        if (b.kind === 'prefill') { bundle.update(t, amb); continue; }
        for (const col of scratch) col.fill(0);
        bundle.update(t, scratch);
        const src = amb[b.src];
        src[b.layer] = Math.max(src[b.layer], scratch[b.src][b.layer]);
      }
      grid.update(t, state);
      updateCache(t);
      updateChips(t);
      const ta = tagAlpha(t);
      tag.material.opacity = 0.9 * ta;
      bracket.object.material.opacity = 0.55 * ta;
      updateTriangle(t);
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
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
