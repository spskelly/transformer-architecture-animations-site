// S1-08: reading the output. The prediction is read from the top cell of the last column; lm_head turns
// its 2,560 numbers into about 152,000 scores; the scores become probabilities and one token is chosen,
// which becomes the next column. Shape of the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera; cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx, then makes objects only from core factories, ./quads.js and ctx.THREE, with
//     materials from ctx.materials. If anything throws midway, what was made is disposed and detached.
//   - update(t) validates t, then only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
import { defineScene, THEMES, createGrid, makeLabel, disposeLabel, barcodePixels, CELL, BARCODE_W, BARCODE_H } from 'core';
import meta from './meta.js';
import { createQuadField, createRectLines, createSegments } from './quads.js';
import {
  TOKENS, NX, NY, TOP, LAST, ROW_LABELS, GRID_X, WORLD_Y, GRID_SEED, SLAB, STRIP, STANDOUT_SLOTS, BREAKS,
  CAND, CAND_SLOTS, FAN, READ_HERE, TEXT, TEXT_H, DUST,
  colX, rowY, barX, stripHeights, candX, cellBuild, columnDim, cellGlow, tokenOpacity, rowLabelOpacity,
  pulseState, readHereAlpha, liftState, slabState, fanLine, fanAlpha, packet, stripAlpha, baseline,
  stripLabelAlpha, barHeight, tallGlow, candBar, inkAlpha, candAlpha, chosenAlpha, chosenGlow,
  candLabelAlpha, candFrameAlpha, stackSeg, restSeg, chipState, dustMotion,
} from './cues.js';

const WHO = 's1-08-reading-output';

// Look constants: opacities multiplied into theme materials (colours and blending stay the theme's), keyed
// by theme.blending. Light is ink on paper, so its strokes sit darker and its glows far quieter.
const LOOK = {
  additive: { pulse: 0.95, pulseHalo: 0.35, slabBack: 0.85, slabEdge: 0.75, slabLit: 0.5, fan: 0.22, packet: 0.9, bar: 0.9, halo: 0.26, cand: 0.92, stack: 0.62, rest: 0.5, lift: 0.95, note: 1 },
  normal: { pulse: 0.9, pulseHalo: 0.14, slabBack: 0.9, slabEdge: 0.85, slabLit: 0.4, fan: 0.3, packet: 0.75, bar: 0.85, halo: 0.08, cand: 0.88, stack: 0.7, rest: 0.45, lift: 0.9, note: 1 },
};
// Muted claim labels (lm_head, the strip label, read here, illustrative, shared total, all other tokens) use
// theme.dim on dark; on paper theme.dim washed out (review 2026-10-20), so light uses theme.ink (full look.note; 0.82 still read grey in the serif, 2026-10-20).
const CHIP_LOOK = { w: 1.5, h: 0.62, back: 0.92, edge: 0.9 };
const HALO = { pad: 0.08, top: 0.16 };
/** Matrix ticks inside the slab: one thin line every SLAB_TICK world units (the weights, drawn schematically). */
const SLAB_TICK = 0.4;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || ['points', 'stroke', 'figureFill', 'figureLine', 'cellBack', 'cellBars', 'edge', 'line'].some((k) => typeof materials[k] !== 'function')) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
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
    const look = LOOK[theme.blending];
    const note = theme.blending === 'normal' ? theme.ink : theme.dim;   // muted claim-label colour (see CHIP_LOOK note)
    const noteWeight = theme.blending === 'normal' ? 600 : 500;        // the light serif at 500 still read grey at 13 px

    const gridGroup = new THREE.Group();   // grid-local coordinates, shifted so column LAST stands at x = 0
    gridGroup.position.set(GRID_X, WORLD_Y, 0);
    root.add(gridGroup);
    made.push(gridGroup);
    const front = new THREE.Group();       // world coordinates: everything else
    root.add(front);
    made.push(front);

    // A label the scene owns: text kept in userData (tests read it), freed on dispose.
    const label = (text, height, color, weight = 500) => {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => { front.remove(s); disposeLabel(s); });
      s.userData.text = text;
      s.userData.baseHeight = height;
      front.add(s);
      return s;
    };
    // A quad field, rect-line set or segment set the scene owns; it frees its geometry and the material it is handed.
    const field = (make, material, capacity) => {
      let f;
      try {
        f = make({ THREE, parent: front, material, capacity });
      } catch (e) {
        material.dispose();
        throw e;
      }
      disposers.push(() => f.dispose());
      return f;
    };
    const fade = (f, v) => { f.object.material.opacity = v; };

    // The grid frees its own geometries, textures, labels and cell materials on dispose.
    const grid = createGrid({
      THREE, parent: gridGroup, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Beat 1: the read pulse climbing column LAST, and the "read here" bracket.
    const pulseHalo = field(createQuadField, materials.stroke('flow'), 1);
    const pulse = field(createQuadField, materials.stroke('flow'), 1);
    const bracket = field(createSegments, materials.figureLine('dim'), 3);
    {
      const x = READ_HERE.x, a = READ_HERE.arm, h = READ_HERE.half, y = rowY(TOP), z = 0.3;
      bracket.set(0, x - a, y + h, z, x, y + h, z);
      bracket.set(1, x, y + h, z, x, y - h, z);
      bracket.set(2, x, y - h, z, x - a, y - h, z);
    }
    const readHere = label(TEXT.readHere, TEXT_H.readHere, note, noteWeight);
    readHere.position.set(READ_HERE.labelX + readHere.scale.x / 2, rowY(TOP), 0.3);

    // Beat 2: a copy of the top cell's barcode (the same seed the grid gives that cell) lifts into the slab.
    const liftTex = new THREE.DataTexture(
      barcodePixels((Math.imul(GRID_SEED | 0, 100003) + LAST * NY + TOP) | 0, { alphaFloor: theme.cell.barAlpha }),
      BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType,
    );
    disposers.push(() => liftTex.dispose());
    liftTex.colorSpace = THREE.SRGBColorSpace;
    liftTex.magFilter = THREE.LinearFilter;
    liftTex.minFilter = THREE.LinearFilter;
    liftTex.generateMipmaps = false;
    liftTex.needsUpdate = true;
    const liftGeo = new THREE.PlaneGeometry(CELL.w * 0.92, CELL.h * 0.7);
    disposers.push(() => liftGeo.dispose());
    const liftMat = materials.cellBars(liftTex);
    disposers.push(() => liftMat.dispose());
    const lift = new THREE.Mesh(liftGeo, liftMat);
    lift.userData.role = 'lift';
    front.add(lift);
    disposers.push(() => front.remove(lift));

    const slabBack = field(createQuadField, materials.cellBack(), 1);
    slabBack.set(0, SLAB.x, SLAB.y, -0.02, SLAB.w, SLAB.h);
    const slabLit = field(createQuadField, materials.stroke('flow'), 1);
    const slabEdge = field(createRectLines, materials.edge(), 1);
    slabEdge.set(0, SLAB.x, SLAB.y, 0.01, SLAB.w, SLAB.h);
    const nTicks = Math.floor(SLAB.w / SLAB_TICK) - 1;
    const slabTicks = field(createSegments, materials.figureLine('dim'), nTicks);
    for (let k = 0; k < nTicks; k++) {
      const x = SLAB.x - SLAB.w / 2 + (k + 1) * SLAB_TICK;
      slabTicks.set(k, x, SLAB.y - SLAB.h / 2 + 0.04, 0.02, x, SLAB.y + SLAB.h / 2 - 0.04, 0.02);
    }
    const slabLabel = label(TEXT.slab, TEXT_H.slab, note, noteWeight);
    slabLabel.position.set(STRIP.x0 + 1.5 + slabLabel.scale.x / 2, SLAB.y - SLAB.h / 2 - 0.36, 0.3);

    const fan = field(createSegments, materials.line('flow'), FAN.n);
    const packets = field(createQuadField, materials.stroke('flow'), FAN.n);

    // Beat 3: the score strip (ordinary bars and standouts in one mesh, the five candidates in ink).
    const heights = stripHeights(rng);
    const strip = field(createQuadField, materials.stroke('flow'), STRIP.n);
    const ink = field(createQuadField, materials.figureFill('ink'), CAND.tokens.length);
    const halos = field(createQuadField, materials.stroke('flow'), CAND.tokens.length + STANDOUT_SLOTS.length + 1);
    const base = field(createSegments, materials.figureLine('dim'), 1 + 2 * BREAKS.length);
    const stripLabel = label(TEXT.strip, TEXT_H.strip, note, noteWeight);
    stripLabel.position.set(STRIP.x0 + 1.1 + stripLabel.scale.x / 2, STRIP.y + 1.1, 0);   // just above the low left end (was + 2.45, which left the frame at the beat-3 hold)

    // Beat 4: candidate bars, the shared-total stack, labels, the chosen chip.
    const cand = field(createQuadField, materials.stroke('flow'), CAND.tokens.length);
    const chosen = field(createQuadField, materials.stroke('flow'), 1);
    const candBase = field(createSegments, materials.figureLine('dim'), 1);
    candBase.set(0, candX(0) - CAND.pitch / 2, CAND.y, CAND.z, CAND.stackX + CAND.stackW, CAND.y, CAND.z);
    const stackFrame = field(createRectLines, materials.figureLine('dim'), 1);
    stackFrame.set(0, CAND.stackX, CAND.y + CAND.hTot / 2, CAND.z - 0.02, CAND.stackW + 0.08, CAND.hTot);
    const stack = field(createQuadField, materials.stroke('flow'), CAND.tokens.length);
    const rest = field(createQuadField, materials.figureFill('dim'), 1);
    const candLabels = CAND.tokens.map((s, k) => {
      const l = label(s, TEXT_H.cand, theme.ink, 600);
      l.position.set(candX(k), CAND.y - 0.42, CAND.z);
      return l;
    });
    const tag = label(TEXT.illustrative, TEXT_H.tag, note, noteWeight);
    tag.position.set(candX(2), CAND.y - 1.16, CAND.z);
    const total = label(TEXT.total, TEXT_H.total, note, noteWeight);
    total.position.set(CAND.stackX, CAND.y + CAND.hTot + 0.4, CAND.z);
    const restLabel = label(TEXT.rest, TEXT_H.rest, note, noteWeight);
    {
      const r = restSeg(1e3);
      restLabel.position.set(CAND.stackX + CAND.stackW / 2 + 0.25 + restLabel.scale.x / 2, r.y, CAND.z);
    }
    const chipBack = field(createQuadField, materials.cellBack(), 1);
    const chipEdge = field(createRectLines, materials.edge(), 1);
    const chipText = label(CAND.tokens[0], TEXT_H.chip, theme.ink, 600);
    const chipW = chipText.scale.x, chipH = chipText.scale.y;

    // Background dust last: rng(seed) is the only randomness. The scene made the material, so it frees it.
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = DUST.x0 + (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = DUST.y0 + (r() - 0.5) * DUST.spread[1];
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

    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };

    function updateBeat1(t) {
      const p = pulseState(t);
      const z = CELL.d / 2 + 0.05;
      pulse.set(0, colX(LAST), p.y, z, CELL.w * 1.06, 0.07);
      pulseHalo.set(0, colX(LAST), p.y, z - 0.01, CELL.w * 1.2, 0.42);
      fade(pulse, look.pulse * p.opacity);
      fade(pulseHalo, look.pulseHalo * p.opacity);
      const a = readHereAlpha(t);
      fade(bracket, 0.8 * a);
      readHere.material.opacity = 0.9 * a * look.note;
    }

    function updateBeat2(t) {
      const l = liftState(t);
      lift.position.set(l.x, l.y, l.z);
      lift.scale.set(l.sx, l.sy, 1);
      lift.visible = l.opacity > 0;
      liftMat.opacity = look.lift * l.opacity;
      const s = slabState(t);
      fade(slabBack, look.slabBack * s.frame);
      fade(slabEdge, look.slabEdge * s.frame);
      fade(slabTicks, 0.45 * s.frame);
      slabLit.set(0, SLAB.x, SLAB.y, 0, s.width, SLAB.h * 0.8);
      fade(slabLit, look.slabLit * s.glow);
      slabLabel.material.opacity = 0.9 * s.label * look.note;
      for (let k = 0; k < FAN.n; k++) {
        const f = fanLine(t, k);
        fan.set(k, f.x0, f.y0, 0, f.x1, f.y1, 0);
        const q = packet(t, k);
        const sz = 0.09 * q.size;
        packets.set(k, q.x, q.y, 0.02, sz, sz * 1.6);
      }
      const fa = fanAlpha(t);
      fade(fan, look.fan * fa);
      fade(packets, look.packet * fa);
    }

    function updateStrip(t) {
      for (let k = 0; k < STRIP.n; k++) {
        const c = CAND_SLOTS.indexOf(k);
        const h = barHeight(t, k, heights[k]);
        if (c >= 0) {
          const b = candBar(t, c, h);
          ink.set(c, b.x, b.y + b.h / 2, b.z, b.w, b.h);
          cand.set(c, b.x, b.y + b.h / 2, b.z, b.w, b.h);
          if (c === 0) chosen.set(0, b.x, b.y + b.h / 2, b.z + 0.01, b.w, b.h);
          strip.set(k, 0, 0, 0, 0, 0);
          const g = tallGlow(t);
          halos.set(c, b.x, b.y + b.h / 2, b.z - 0.05, g > 0 ? b.w + 2 * HALO.pad : 0, g > 0 ? b.h + HALO.top : 0);
          continue;
        }
        strip.set(k, barX(k), STRIP.y + h / 2, 0, STRIP.barW, h);
        const sIdx = STANDOUT_SLOTS.indexOf(k);
        if (sIdx >= 0) {
          const g = tallGlow(t);
          halos.set(CAND.tokens.length + sIdx, barX(k), STRIP.y + h / 2, -0.05, g > 0 ? STRIP.barW + 2 * HALO.pad : 0, g > 0 ? h + HALO.top : 0);
        }
      }
      const cg = chosenGlow(t);
      const b0 = candBar(t, 0, heights[CAND_SLOTS[0]]);
      halos.set(halos.capacity - 1, b0.x, b0.y + b0.h / 2, b0.z - 0.05, cg > 0 ? b0.w + 2 * HALO.pad : 0, cg > 0 ? b0.h + HALO.top : 0);
      fade(halos, look.halo * Math.max(tallGlow(t), cg));
      fade(strip, look.bar * stripAlpha(t));
      fade(ink, inkAlpha(t));
      fade(cand, look.cand * candAlpha(t));
      fade(chosen, look.cand * chosenAlpha(t));
      const bl = baseline(t);
      base.set(0, -bl.half, STRIP.y, 0, bl.half, STRIP.y, 0);
      BREAKS.forEach((x, q) => {
        const on = Math.abs(x) <= bl.half ? 1 : 0;
        for (const dx of [-0.05, 0.05]) {
          const s = q * 2 + (dx < 0 ? 1 : 2);
          base.set(s, x + dx - 0.06 * on, STRIP.y - 0.12 * on, 0, x + dx + 0.06 * on, STRIP.y + 0.12 * on, 0);
        }
      });
      fade(base, 0.7 * bl.alpha);
      stripLabel.material.opacity = stripLabelAlpha(t) * look.note;
    }

    function updateBeat4(t) {
      const fa = candFrameAlpha(t);
      fade(candBase, fa.baseline);
      fade(stackFrame, fa.stack);
      tag.material.opacity = fa.tag * look.note;
      total.material.opacity = fa.total * look.note;
      restLabel.material.opacity = fa.rest * look.note;
      candLabels.forEach((l, k) => { l.material.opacity = candLabelAlpha(t, k); });
      for (let k = 0; k < CAND.tokens.length; k++) {
        const s = stackSeg(t, k);
        stack.set(k, s.x, s.y, s.z, s.u > 0 ? s.w : 0, s.u > 0 ? Math.max(0, s.h - CAND.gap) : 0);
      }
      fade(stack, look.stack * (stackSeg(t, 0).u > 0 ? 1 : 0));
      const rs = restSeg(t);
      rest.set(0, rs.x, rs.y, rs.z, rs.h > CAND.gap ? rs.w : 0, Math.max(0, rs.h - CAND.gap));
      fade(rest, look.rest);
      const c = chipState(t);
      const w = CHIP_LOOK.w * c.scale, h = CHIP_LOOK.h * c.scale;
      chipBack.set(0, c.x, c.y, c.z, w, h);
      chipEdge.set(0, c.x, c.y, c.z + 0.01, w, h);
      fade(chipBack, CHIP_LOOK.back * c.opacity);
      fade(chipEdge, CHIP_LOOK.edge * c.opacity);
      chipText.position.set(c.x, c.y, c.z + 0.02);
      chipText.scale.set(chipW * c.scale, chipH * c.scale, 1);
      chipText.material.opacity = c.opacity;
    }

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      grid.update(t, state);
      updateBeat1(t);
      updateBeat2(t);
      updateStrip(t);
      updateBeat4(t);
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
