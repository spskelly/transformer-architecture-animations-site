// S4-01: The cost of looking back (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-01-two-costs-across.md cue-for-cue:
//   - Beat 01: Series 1 grid builds swiftly; one vertical pulse + one row-7 attention bundle recall the two flows.
//   - Beat 02: s1-09 KV cache stack (K + V slivers on layers 1..36, never emb) slides behind grid; memory meter appears.
//   - Beat 03: 6 compressed columns extend right one-by-one; each adds a slab + equal linear step on the memory bar;
//              one slab highlights ("2,048 numbers per layer"); extension fades back out.
//   - Beat 04: row 7 isolates; columns 0..6 fire progressive bundles (with self-loops) left-to-right while the
//              quadratic arc counter steps 1, 3, 6, 10, 15, 21, 28 in sync ("grows with length squared").
//   - Beat 05: wide hold with grid, dimmed cache stack, and both linear + quadratic meters side by side.

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, FOCUS_ROW, PULSE_COL, INTRO_ATTN,
  STACK, EXTRA_COLS, EXTRA, HIGHLIGHT_SLAB, ARC_COUNTS, METERS, DUST,
  colX, rowY, extraColX,
  masterFade, cellBuild, rowDim, tokenOpacity, rowLabelOpacity, beat1Pulse, cellGlow,
  beat1Attention, cacheState, extraColState, slabCalloutOpacity, meterX,
  memoryMeterState, computeArcStep, computeMeterState, dustMotion,
} from './cues.js';

const WHO = 's4-01-two-costs-across';

function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}"`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.stroke !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

/** Soft radial glow or crisp dot texture matching theme.strokes.packet ('glow' | 'dot'). */
function packetPixels(style) {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  const mid = (n - 1) / 2;
  const isDot = style === 'dot';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const d = Math.hypot((x - mid) / mid, (y - mid) / mid);
      const a = isDot
        ? (d < 0.55 ? 1 : Math.max(0, 1 - (d - 0.55) / 0.25))
        : Math.max(0, 1 - d) ** 2.4;
      const idx = (y * n + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  return data;
}

/** Self-attention loop curve above column c at row y (matches s1-05 visual grammar). */
function selfLoopPoints(THREE, x, y, samples = 24) {
  const pts = [];
  const rx = 0.42;
  const ry = 0.56;
  const cy = y + CELL.h * 0.45 + ry * 0.55;
  for (let i = 0; i <= samples; i += 1) {
    const ang = -Math.PI * 0.68 + (i / samples) * (Math.PI * 2.36);
    pts.push(new THREE.Vector3(x + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, 0.22));
  }
  return pts;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];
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
    let now = 0;

    const top = (o) => { root.add(o); made.push(o); return o; };
    const geo = (g) => { disposers.push(() => g.dispose()); return g; };
    const mat = (m) => { disposers.push(() => m.dispose()); return m; };
    const tinted = (m, color) => { m.color.set(color); return m; };
    const label = (parent, text, { height, color, weight = 500, role = 'label' }) => {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.userData.role = role;
      parent.add(s);
      if (parent === root) made.push(s);
      return s;
    };
    const leftAlign = (sprite, xLeft, y, z = 0) => {
      sprite.position.set(xLeft + sprite.scale.x / 2, y, z);
    };

    // ---------- 1. Standard Series 1 Grid ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect cell materials for Beat 04 per-row dim (matching s1-05)
    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cellRecords.push({
        col,
        row,
        parts: parts.map((c) => ({ mat: c.material, baseOpacity: c.material.opacity })),
      });
    });

    // Beat 01: vertical pulse sprite & spine on PULSE_COL
    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    const pulseMat = mat(materials.packet(pulseTex));
    const pulseSprite = new THREE.Sprite(pulseMat);
    pulseSprite.scale.set(1.25, 1.25, 1);
    pulseSprite.position.set(colX(PULSE_COL), 0, 0.28);
    world.add(pulseSprite);

    const spineGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(colX(PULSE_COL), 0, 0.18),
      new THREE.Vector3(colX(PULSE_COL), NY - 1, 0.18),
    ]));
    const spineMat = mat(materials.line('flow'));
    const spineLine = new THREE.Line(spineGeo, spineMat);
    world.add(spineLine);

    // Beat 01: single intro attention bundle at row 7 (with travelling packets + arrival glow!)
    const introBundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: INTRO_ATTN.layer, src: INTRO_ATTN.src, targets: [...INTRO_ATTN.targets],
      t0: 5.8, dur: 0.95, stagger: 0.12, alpha: (t) => beat1Attention(t).opacity,
    });
    disposers.push(() => introBundle.dispose());
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));

    // ---------- 2. KV Cache Stack behind grid (s1-09 visual grammar) ----------
    const cacheGroup = new THREE.Group();
    world.add(cacheGroup);

    const sliverGeo = geo(new THREE.PlaneGeometry(STACK.w, STACK.h));
    const kMat = mat(materials.stroke('attention'));
    const vMat = mat(materials.stroke('attention'));
    const hiMat = mat(materials.stroke('attention'));

    const baseSlivers = [];
    for (let i = 0; i < NX; i += 1) {
      for (let j = 1; j < NY; j += 1) { // layers 1..36 only: NEVER emb row 0
        const isHi = i === HIGHLIGHT_SLAB.col && j === HIGHLIGHT_SLAB.row;
        for (const kind of ['K', 'V']) {
          const m = new THREE.Mesh(sliverGeo, isHi ? hiMat : (kind === 'K' ? kMat : vMat));
          m.position.set(colX(i), rowY(j) + (kind === 'K' ? STACK.dy : -STACK.dy), 0);
          m.userData = { role: 'sliver', col: i, row: j, kind, isHi };
          cacheGroup.add(m);
          baseSlivers.push(m);
        }
      }
    }

    // Subtle attention border around base KV stack
    const fLeft = colX(0) - STACK.w * 0.56;
    const fRight = colX(NX - 1) + STACK.w * 0.56;
    const fBot = rowY(1) - 0.42;
    const fTop = rowY(NY - 1) + 0.42;
    const stackFrameGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(fLeft, fBot, 0), new THREE.Vector3(fRight, fBot, 0),
      new THREE.Vector3(fRight, fBot, 0), new THREE.Vector3(fRight, fTop, 0),
      new THREE.Vector3(fRight, fTop, 0), new THREE.Vector3(fLeft, fTop, 0),
      new THREE.Vector3(fLeft, fTop, 0), new THREE.Vector3(fLeft, fBot, 0),
    ]));
    const stackFrameMat = mat(materials.line('attention'));
    const stackFrame = new THREE.LineSegments(stackFrameGeo, stackFrameMat);
    cacheGroup.add(stackFrame);

    const cacheTitle = label(cacheGroup, 'KV cache', { height: 0.52, color: theme.attention, weight: 600, role: 'cacheLabel' });
    leftAlign(cacheTitle, fLeft, fTop + 0.42, 0);
    const kLabel = label(cacheGroup, 'K', { height: 0.42, color: theme.attention, weight: 600, role: 'cacheLabel' });
    const vLabel = label(cacheGroup, 'V', { height: 0.42, color: theme.attention, weight: 500, role: 'cacheLabel' });
    kLabel.position.set(fLeft - 0.42, rowY(NY - 1) + STACK.dy + 0.04, 0);
    vLabel.position.set(fLeft - 0.42, rowY(NY - 1) - STACK.dy - 0.04, 0);

    // Beat 03: single-slab highlight box + "2,048 numbers per layer" note
    const hiBoxGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(STACK.w + 0.16, STACK.dy * 2 + STACK.h + 0.16, 0.08)));
    const hiBoxMat = tinted(mat(materials.line('attention')), theme.ink);
    const hiBox = new THREE.LineSegments(hiBoxGeo, hiBoxMat);
    hiBox.position.set(colX(HIGHLIGHT_SLAB.col), rowY(HIGHLIGHT_SLAB.row), 0.12);
    cacheGroup.add(hiBox);

    const slabCallout = label(cacheGroup, '2,048 numbers per layer', { height: 0.48, color: theme.ink, weight: 600, role: 'slabNote' });
    slabCallout.position.set(colX(HIGHLIGHT_SLAB.col), rowY(HIGHLIGHT_SLAB.row) + 0.82, 0.85);
    const slabBgGeo = geo(new THREE.PlaneGeometry(slabCallout.scale.x + 0.45, slabCallout.scale.y + 0.22));
    const slabBgMat = tinted(mat(materials.stroke('flow')), theme.bg);
    const slabBg = new THREE.Mesh(slabBgGeo, slabBgMat);
    slabBg.position.set(slabCallout.position.x, slabCallout.position.y, 0.78);
    cacheGroup.add(slabBg);

    // ---------- 3. Beat 03: 6 Extra Compressed Columns + Matching Slabs ----------
    const extraCols = [];
    const extCellEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(EXTRA.w, EXTRA.h)));
    const extCellFillGeo = geo(new THREE.PlaneGeometry(EXTRA.w * 0.88, EXTRA.h * 0.84));
    const extSliverGeo = geo(new THREE.PlaneGeometry(EXTRA.w * 0.92, STACK.h));

    for (let k = 0; k < EXTRA_COLS; k += 1) {
      const colEdgeMat = mat(materials.line('flow'));
      const colFillMat = mat(materials.stroke('flow'));
      const slabKMat = mat(materials.stroke('attention'));
      const slabVMat = mat(materials.stroke('attention'));
      const x = extraColX(k);

      const cellGrp = new THREE.Group();
      world.add(cellGrp);
      const slabGrp = new THREE.Group();
      cacheGroup.add(slabGrp);

      for (let j = 0; j < NY; j += 1) {
        const edge = new THREE.LineSegments(extCellEdgeGeo, colEdgeMat);
        edge.position.set(x, rowY(j), 0);
        const fill = new THREE.Mesh(extCellFillGeo, colFillMat);
        fill.position.set(x, rowY(j), -0.02);
        cellGrp.add(edge, fill);

        if (j >= 1) { // layers 1..36 only: NEVER emb row 0
          const ks = new THREE.Mesh(extSliverGeo, slabKMat);
          ks.position.set(x, rowY(j) + STACK.dy, 0);
          const vs = new THREE.Mesh(extSliverGeo, slabVMat);
          vs.position.set(x, rowY(j) - STACK.dy, 0);
          slabGrp.add(ks, vs);
        }
      }
      extraCols.push({ k, cellGrp, slabGrp, colEdgeMat, colFillMat, slabKMat, slabVMat });
    }

    // ---------- 4. Beat 04: Progressive Row-7 Arcs (n(n+1)/2 = 1..28, self included) ----------
    const computeArcsGroup = new THREE.Group();
    world.add(computeArcsGroup);
    const computeBundles = [];
    for (let c = 0; c < NX; c += 1) {
      const arcMat = mat(materials.line('attention'));
      const lines = [];
      // Arcs to all earlier columns 0..c-1
      for (let src = 0; src < c; src += 1) {
        const y0 = rowY(FOCUS_ROW) + ARC_Y;
        const pts = arcPoints([colX(c), y0, ARC_Z], [colX(src), y0, ARC_Z], { n: 28 })
          .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
        const l = new THREE.Line(g, arcMat);
        computeArcsGroup.add(l);
        lines.push({ line: l, totalVerts: pts.length });
      }
      // Self-attention loop on column c
      const selfPts = selfLoopPoints(THREE, colX(c), rowY(FOCUS_ROW), 24);
      const sg = geo(new THREE.BufferGeometry().setFromPoints(selfPts));
      const sl = new THREE.Line(sg, arcMat);
      computeArcsGroup.add(sl);
      lines.push({ line: sl, totalVerts: selfPts.length });
      computeBundles.push({ c, arcMat, lines });
    }

    // ---------- 5. Two Right-Side Cost Meters ("memory" linear + "looking back" quadratic) ----------
    const metersRoot = top(new THREE.Group());

    // 5a. Memory meter (top right, y = 2.5)
    const memGrp = new THREE.Group();
    memGrp.position.set(0, METERS.memY, 0.2);
    metersRoot.add(memGrp);

    const memTitle = label(memGrp, 'memory', { height: 0.42, color: theme.dim, weight: 600, role: 'meterLabel' });
    leftAlign(memTitle, 0, 1.15);

    const memTrackGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(METERS.barMaxW, METERS.barH)));
    const memTrackMat = tinted(mat(materials.line('flow')), theme.dim);
    const memTrack = new THREE.LineSegments(memTrackGeo, memTrackMat);
    memTrack.position.set(METERS.barMaxW / 2, 0.55, 0);
    memGrp.add(memTrack);

    const memFillGeo = geo(new THREE.PlaneGeometry(1, METERS.barH * 0.84));
    const memFillMat = mat(materials.stroke('attention'));
    const memFill = new THREE.Mesh(memFillGeo, memFillMat);
    memFill.position.set(0, 0.55, 0.02);
    memGrp.add(memFill);

    // Equal step ticks along the linear memory bar (visual proof of linear growth)
    const tickPts = [];
    for (let s = 1; s < METERS.totalSteps; s += 1) {
      const tx = (s / METERS.totalSteps) * METERS.barMaxW;
      tickPts.push(new THREE.Vector3(tx, 0.55 - METERS.barH * 0.5, 0.03), new THREE.Vector3(tx, 0.55 + METERS.barH * 0.5, 0.03));
    }
    const tickGeo = geo(new THREE.BufferGeometry().setFromPoints(tickPts));
    const tickMat = tinted(mat(materials.line('flow')), theme.bg);
    const memTicks = new THREE.LineSegments(tickGeo, tickMat);
    memGrp.add(memTicks);

    const memRead1 = label(memGrp, '144 KB per token', { height: 0.48, color: theme.ink, weight: 600, role: 'meterReadout' });
    leftAlign(memRead1, 0, -0.05);
    const memRead2 = label(memGrp, '14.7 GB at 100,000 tokens', { height: 0.34, color: theme.dim, weight: 500, role: 'meterNote' });
    leftAlign(memRead2, 0, -0.58);

    // 5b. Looking back (compute) meter (below memory, y = -0.35)
    const compGrp = new THREE.Group();
    compGrp.position.set(0, METERS.compY, 0.2);
    metersRoot.add(compGrp);

    const compTitle = label(compGrp, 'looking back', { height: 0.42, color: theme.dim, weight: 600, role: 'meterLabel' });
    leftAlign(compTitle, 0, 1.15);

    const compTrackGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(METERS.barMaxW, METERS.barH)));
    const compTrackMat = tinted(mat(materials.line('flow')), theme.dim);
    const compTrack = new THREE.LineSegments(compTrackGeo, compTrackMat);
    compTrack.position.set(METERS.barMaxW / 2, 0.55, 0);
    compGrp.add(compTrack);

    const compFillGeo = geo(new THREE.PlaneGeometry(1, METERS.barH * 0.84));
    const compFillMat = mat(materials.stroke('attention'));
    const compFill = new THREE.Mesh(compFillGeo, compFillMat);
    compFill.position.set(0, 0.55, 0.02);
    compGrp.add(compFill);

    // Quadratic step notches at 1, 3, 6, 10, 15, 21 out of 28 (visibly widening gaps vs memory's equal steps!)
    const qTickPts = [];
    for (let s = 0; s < ARC_COUNTS.length - 1; s += 1) {
      const tx = (ARC_COUNTS[s] / 28) * METERS.barMaxW;
      qTickPts.push(new THREE.Vector3(tx, 0.55 - METERS.barH * 0.5, 0.03), new THREE.Vector3(tx, 0.55 + METERS.barH * 0.5, 0.03));
    }
    const qTickGeo = geo(new THREE.BufferGeometry().setFromPoints(qTickPts));
    const qTickMat = tinted(mat(materials.line('flow')), theme.bg);
    const compTicks = new THREE.LineSegments(qTickGeo, qTickMat);
    compGrp.add(compTicks);

    // Pre-built crisp ink count sprites for 1, 3, 6, 10, 15, 21, 28 (zero per-frame canvas allocs!)
    const countLabels = ARC_COUNTS.map((n) => {
      const sp = label(compGrp, `${n} ${n === 1 ? 'arc' : 'arcs'}`, { height: 0.52, color: theme.ink, weight: 600, role: 'arcCount' });
      leftAlign(sp, 0, -0.05);
      return sp;
    });
    const compSub = label(compGrp, 'arcs at one row, one head', { height: 0.32, color: theme.dim, weight: 500, role: 'meterNote' });
    leftAlign(compSub, 0, -0.58);
    const compQuadNote = label(compGrp, 'grows with length squared', { height: 0.34, color: theme.attention, weight: 500, role: 'meterNote' });
    leftAlign(compQuadNote, 0, -1.04);

    // ---------- 6. Background Dust ----------
    const r = rng(DUST.seed);
    const dustPos = new Float32Array(DUST.count * 3);
    for (let i = 0; i < DUST.count; i += 1) {
      dustPos[i * 3] = (r() - 0.5) * DUST.spread[0] + DUST.x0;
      dustPos[i * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      dustPos[i * 3 + 2] = (r() - 0.5) * DUST.spread[2] + DUST.z0;
    }
    const dustGeo = geo(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = mat(materials.points());
    const dust = top(new THREE.Points(dustGeo, dustMat));

    // ---------- Update (pure function of t) ----------
    const gridState = {
      build: (i, j) => cellBuild(now, i, j) * masterFade(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, cellGlow(now, i, j) + amb[i][j]),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: (j) => rowLabelOpacity(now, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);
      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      introBundle.update(t, amb);

      // 1. Grid + Beat 04 per-row dim
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        const d = rowDim(t, rec.row) * mf;
        for (const p of rec.parts) {
          p.mat.opacity *= d;
        }
      }

      // Beat 01 vertical pulse
      const p1 = beat1Pulse(t);
      pulseSprite.visible = p1.active;
      pulseSprite.position.y = p1.y;
      pulseMat.opacity = p1.opacity;
      spineLine.visible = p1.opacity > 0.01;
      spineMat.opacity = p1.opacity * 0.45;

      // 2. KV cache stack behind grid
      const cs = cacheState(t);
      cacheGroup.position.z = cs.z;
      cacheGroup.visible = cs.opacity > 0.005;
      kMat.opacity = STACK.kOpacity * cs.opacity;
      vMat.opacity = STACK.vOpacity * cs.opacity;
      const scOp = slabCalloutOpacity(t);
      hiMat.opacity = Math.min(1, STACK.kOpacity * cs.opacity + scOp * 0.5);
      stackFrameMat.opacity = 0.42 * cs.opacity;
      cacheTitle.material.opacity = cs.labelOpacity;
      kLabel.material.opacity = cs.labelOpacity;
      vLabel.material.opacity = cs.labelOpacity;

      hiBox.visible = scOp > 0.01;
      hiBoxMat.opacity = scOp;
      slabCallout.visible = scOp > 0.01;
      slabCallout.material.opacity = scOp;
      slabBg.visible = scOp > 0.01;
      slabBgMat.opacity = 0.86 * scOp;

      // 3. Beat 03: 6 extra compressed columns + matching slabs
      for (const ec of extraCols) {
        const st = extraColState(t, ec.k);
        const vis = st.opacity > 0.005;
        ec.cellGrp.visible = vis;
        ec.slabGrp.visible = vis && cs.opacity > 0.005;
        ec.colEdgeMat.opacity = (0.52 + 0.45 * st.flash) * st.opacity;
        ec.colFillMat.opacity = (0.12 + 0.35 * st.flash) * st.opacity;
        ec.slabKMat.opacity = (STACK.kOpacity + 0.08 * st.flash) * st.opacity * cs.opacity;
        ec.slabVMat.opacity = STACK.vOpacity * st.opacity * cs.opacity;
      }

      // 4. Beat 04: progressive row-7 arcs (1, 3, 6, 10, 15, 21, 28)
      for (const b of computeBundles) {
        const st = computeArcStep(t, b.c);
        const vis = st.opacity > 0.005;
        b.arcMat.opacity = st.opacity;
        for (const item of b.lines) {
          item.line.visible = vis;
          const count = Math.max(2, Math.round(item.totalVerts * st.progress));
          item.line.geometry.setDrawRange(0, count);
        }
      }

      // 5. Right-side cost meters
      metersRoot.position.x = meterX(t);

      // 5a. Memory meter (linear)
      const ms = memoryMeterState(t);
      memGrp.visible = ms.opacity > 0.005;
      memTitle.material.opacity = ms.opacity;
      memTrackMat.opacity = 0.55 * ms.opacity;
      const mw = Math.max(1e-4, METERS.barMaxW * ms.barFrac);
      memFill.scale.x = mw;
      memFill.position.x = mw / 2;
      memFill.visible = ms.barFrac > 0.002;
      memFillMat.opacity = 0.88 * ms.opacity;
      tickMat.opacity = 0.75 * ms.opacity;
      memRead1.material.opacity = ms.readout1Opacity;
      memRead2.material.opacity = ms.readout2Opacity;

      // 5b. Compute meter (quadratic)
      const cmp = computeMeterState(t);
      compGrp.visible = cmp.opacity > 0.005;
      compTitle.material.opacity = cmp.opacity;
      compTrackMat.opacity = 0.55 * cmp.opacity;
      const cw = Math.max(1e-4, METERS.barMaxW * cmp.barFrac);
      compFill.scale.x = cw;
      compFill.position.x = cw / 2;
      compFill.visible = cmp.barFrac > 0.002;
      compFillMat.opacity = 0.88 * cmp.opacity;
      qTickMat.opacity = 0.75 * cmp.opacity;
      countLabels.forEach((sp, i) => {
        sp.visible = i === cmp.stepIdx && cmp.opacity > 0.01;
        sp.material.opacity = cmp.opacity;
      });
      compSub.material.opacity = cmp.opacity;
      compQuadNote.material.opacity = cmp.noteOpacity;

      // 6. Dust
      const dm = dustMotion(t);
      dust.rotation.y = dm.rotY;
      dust.position.y = dm.offsetY;
      dustMat.opacity = theme.dust.opacity * mf;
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
