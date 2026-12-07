// S1-03: many tokens, the grid. The reference scene: later scenes copy its shape.
//   - meta.js holds the beats and camera (validated by defineScene before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE; if anything
//     throws midway, what was already made is disposed and detached before the error propagates.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// Ported from the approved spike (reference/spike-scene3.html), times doubled.
import { defineScene, THEMES, createGrid, createAttentionBundle, createBlockedArc } from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, BUNDLES, BLOCKED,
  cellBuild, columnDim, cellGlow, tokenOpacity, rowLabelOpacity, blockedAlpha,
  bundleOptions, dustMotion,
} from './cues.js';

const WHO = 's1-03-grid';
// Colour, opacity, size and blending of the dust come from the theme (materials.points).
const DUST = { count: 420, seed: 7, spread: [34, 22, 14], z0: -10 };

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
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
  const cleanup = () => runAll([...disposers, ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    let now = 0;                           // the t of the frame being drawn; state callbacks read it

    const world = new THREE.Group();
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());
    const { colX, rowY } = grid.layout;

    const bundles = [];
    for (const b of BUNDLES) {
      const bundle = createAttentionBundle({
        THREE, parent: world, materials, columnX: colX, rowY,
        layer: b.layer, src: b.src, targets: [...b.targets], ...bundleOptions(b),
      });
      bundles.push(bundle);
      disposers.push(() => bundle.dispose());
    }

    const blocked = createBlockedArc({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: BLOCKED.layer, src: BLOCKED.src, t0: BLOCKED.t0, dur: BLOCKED.dur,
    });
    disposers.push(() => blocked.dispose());

    // Background dust: the theme's points material (dark: the spike's cyan specks; light: grey ink
    // specks, so the opening frame is not blank paper). The scene releases it on dispose.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = (r() - 0.5) * DUST.spread[0];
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

    // Attention tint per cell, rebuilt from zero every frame (bundles merge into it with max).
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      amb,
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      for (const col of amb) col.fill(0);
      for (const b of bundles) b.update(t, amb);
      blocked.update(t, blockedAlpha(t));
      grid.update(t, state);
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
