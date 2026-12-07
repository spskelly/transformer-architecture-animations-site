// S4-07: All of it at once (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-07-the-stack.md cue-for-cue across 7 beats (56 s):
//   - Beat 01: Kimi K3.1 Pro (93 layers, 69 KDA + 24 attention, 3:1 pattern); bottom-up linear pulse then attention pulse.
//   - Beat 02: Attention row 8 combines compressed MLA cache strip + chosen sparse arcs ("MLA" & "sparse attention" chips).
//   - Beat 03: Compressed cache strips behind attention rows; one slab pulls forward & splits to scale: 27.0 KB MLA + 6.0 KB indexer = 33.0 KB bf16 (~30.1 KB vLLM).
//   - Beat 04: Shared from-zero KB/token bar chart: Qwen3-4B (144 KB), DeepSeek-V3 (69 KB), Qwen3.8-27B (64 KB), Kimi K3.1 Pro (33.0 KB), Flash-Next (24 KB + idx); parameter tags as plain text only.
//   - Beat 05: Three side-by-side 4-row lab stacks (Qwen, Moonshot, SenseNova); two sparse stacks light chosen arcs + "2,048 budget".
//   - Beat 06: Enlarged 12-row Qwen3.8-Flash-Next stack ("36 memory rows", "12 sparse attention rows", "24 KB per token + indexer keys").
//   - Beat 07: All Series 4 overlays vanish; plain Series 1 grid (emb, 1..9, …, 36) returns with uniform arcs + one vertical pulse climbing col 4 (handoff to s5-01).

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL, createAxis, createBar, clamp,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, BASE_ROW_LABELS, LINEAR_ROWS, FULL_ROWS, ALL_LAYER_ROWS,
  WORLD_Y, GRID_SEED, STATE_BAR, FOCUS_ATTN_ROW, SPARSE_SRC, SPARSE_CHOSEN, SPARSE_SKIPPED,
  STRIP, CHART, LABS, FLASH_STACK, PULSE_COL, DUST,
  colX, rowY,
  masterFade, mainGridPresence, mainRowVisibility, topRowLabels, beat1State,
  linearBarPulse, stateBarOpacity, beat2State, beat3State, beat4ChartState,
  beat5LabsState, beat6FlashState, beat7PlainState, cellGlow, dustMotion,
} from './cues.js';

const WHO = 's4-07-the-stack';

function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be three.js`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be Object3D`);
  if (!theme || typeof theme !== 'object' || !Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme`);
  if (!materials || typeof materials.points !== 'function' || typeof materials.stroke !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be seeded rng factory`);
}

function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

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
    const rightAlign = (sprite, xRight, y, z = 0) => {
      sprite.position.set(xRight - sprite.scale.x / 2, y, z);
    };

    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    // ---------- 1. Main 7x12 Grid (Kimi K3.1 Pro Beats 01..03, Plain Qwen3-4B Beat 07) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...BASE_ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Row 11 label: '93' for Kimi K3.1 Pro, '36' for restored plain Series 1 grid
    const lbl93 = label(world, '93', { height: 0.42, color: theme.dim, weight: 500, role: 'rowLabel' });
    const lbl36 = label(world, '36', { height: 0.42, color: theme.dim, weight: 400, role: 'rowLabel' });
    lbl93.position.set(colX(0) - 1.95, rowY(11), 0.2);
    lbl36.position.set(colX(0) - 1.95, rowY(11), 0.2);

    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cellRecords.push({ col, row, parts: parts.map((c) => ({ mat: c.material })) });
    });

    // Beat 01 labels
    const kimiModelLbl = label(world, 'Kimi K3.1 Pro (2026)', { height: 0.48, color: theme.dim, weight: 600, role: 'modelLabel' });
    leftAlign(kimiModelLbl, colX(0) - 0.9, rowY(11) + 0.95, 0.25);

    const kimiTag1 = label(world, 'illustrative: 12 rows drawn of 93', { height: 0.36, color: theme.ink, weight: 500, role: 'tag' });
    const kimiTag2 = label(world, 'real: 69 running-memory, 24 attention rows', { height: 0.36, color: theme.dim, weight: 500, role: 'tag' });
    leftAlign(kimiTag1, colX(NX - 1) + 1.25, rowY(10) + 0.26, 0.25);
    leftAlign(kimiTag2, colX(NX - 1) + 1.25, rowY(10) - 0.26, 0.25);

    // Fixed-thickness state bars on LINEAR_ROWS (Beats 01..03 ONLY — 100% gone in Beat 07!)
    const stateBarGeo = geo(new THREE.PlaneGeometry(STATE_BAR.length, STATE_BAR.thickness));
    const stateBarEdgeGeo = geo(new THREE.EdgesGeometry(stateBarGeo));
    const stateBars = [];
    for (const r of LINEAR_ROWS) {
      const grp = new THREE.Group();
      grp.position.set(0, rowY(r), STATE_BAR.z);
      world.add(grp);
      const fillMat = mat(materials.figureFill('attention'));
      const edgeMat = mat(materials.figureLine('attention'));
      const glowMat = mat(materials.stroke('attention'));
      grp.add(new THREE.Mesh(stateBarGeo, fillMat), new THREE.LineSegments(stateBarEdgeGeo, edgeMat));
      const glowMesh = new THREE.Mesh(stateBarGeo, glowMat);
      glowMesh.position.z = 0.03;
      grp.add(glowMesh);
      stateBars.push({ row: r, grp, fillMat, edgeMat, glowMat });
    }

    // Beat 01: attention row pulse bundles (rows 4, 8, 11 at 6.6..7.6 s)
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const b1Bundles = FULL_ROWS.map((layer, idx) => {
      const b = createAttentionBundle({
        THREE, parent: world, materials, columnX: colX, rowY,
        layer, src: 6, targets: [1, 4],
        t0: 6.55 + idx * 0.12, dur: 0.85, stagger: 0.12,
        alpha: (t) => beat1State(t).attnPulseOp,
      });
      disposers.push(() => b.dispose());
      return b;
    });

    // ---------- 2. Beat 02: Row 8 Compressed MLA Strip + Chosen Sparse Arcs + Chips ----------
    const b2Group = new THREE.Group();
    world.add(b2Group);

    // Thin compressed MLA strip behind row 8 (and subtly behind rows 4, 11)
    const thinStripGeo = geo(new THREE.PlaneGeometry(1, STRIP.h * 1.4));
    const thinStripEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(STATE_BAR.length, STRIP.h * 1.4)));
    const b2StripFillMat = mat(materials.figureFill('attention'));
    const b2StripEdgeMat = mat(materials.figureLine('attention'));
    const b2StripMesh = new THREE.Mesh(thinStripGeo, b2StripFillMat);
    b2StripMesh.position.set(STATE_BAR.xMin, rowY(FOCUS_ATTN_ROW), -1.3);
    const b2StripEdge = new THREE.LineSegments(thinStripEdgeGeo, b2StripEdgeMat);
    b2StripEdge.position.set(0, rowY(FOCUS_ATTN_ROW), -1.3);
    b2Group.add(b2StripMesh, b2StripEdge);

    // Chosen sparse arcs (col 6 -> col 1 and col 4)
    const sparseArcMat = mat(materials.line('attention'));
    const sparseArcs = [];
    for (const dst of SPARSE_CHOSEN) {
      const y0 = rowY(FOCUS_ATTN_ROW) + ARC_Y;
      const pts = arcPoints([colX(SPARSE_SRC), y0, ARC_Z], [colX(dst), y0, ARC_Z], { lift: 0.95 + 0.15 * (SPARSE_SRC - dst), zLift: 0.65, n: 40 })
        .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const ln = new THREE.Line(g, sparseArcMat);
      b2Group.add(ln);
      sparseArcs.push({ line: ln, totalVerts: pts.length });
    }
    // Faint skipped arcs (very low opacity so sparsity reads clearly!)
    const skipArcMat = mat(materials.figureLine('dim'));
    const skipArcs = [];
    for (const dst of SPARSE_SKIPPED) {
      const y0 = rowY(FOCUS_ATTN_ROW) + ARC_Y;
      const pts = arcPoints([colX(SPARSE_SRC), y0, ARC_Z - 0.15], [colX(dst), y0, ARC_Z - 0.15], { lift: 0.55, zLift: 0.25, n: 24 })
        .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const ln = new THREE.Line(g, skipArcMat);
      b2Group.add(ln);
      skipArcs.push(ln);
    }

    // Two crisp framed chips on row 8: "MLA" and "sparse attention"
    const makeChip = (parent, text, x, y, z, accentColor) => {
      const cg = new THREE.Group();
      cg.position.set(x, y, z);
      parent.add(cg);
      const sp = label(cg, text, { height: 0.34, color: accentColor, weight: 600, role: 'chip' });
      const padX = 0.42;
      const padY = 0.24;
      const bgGeo = geo(new THREE.PlaneGeometry(sp.scale.x + padX, sp.scale.y + padY));
      const bgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const borderGeo = geo(new THREE.EdgesGeometry(bgGeo));
      const borderMat = tinted(mat(materials.figureLine('attention')), accentColor);
      const bg = new THREE.Mesh(bgGeo, bgMat);
      bg.position.z = -0.02;
      bg.renderOrder = -2;
      const border = new THREE.LineSegments(borderGeo, borderMat);
      border.position.z = 0.01;
      border.renderOrder = 2;
      sp.renderOrder = 3;
      cg.add(bg, border);
      return { cg, sp, bgMat, borderMat };
    };

    const chipMla = makeChip(b2Group, 'MLA (thin cache)', colX(0) - 0.1, rowY(FOCUS_ATTN_ROW) - 0.92, 0.75, theme.attention);
    const chipSparse = makeChip(b2Group, 'sparse attention (up to 2,048 keys)', colX(3) + 0.6, rowY(FOCUS_ATTN_ROW) + 2.35, 0.75, theme.attention);

    // ---------- 3. Beat 03: Compressed Strips Behind FULL_ROWS + Pulled-Forward 27.0 + 6.0 KB Blocks ----------
    const b3StripsGroup = new THREE.Group();
    b3StripsGroup.position.z = STRIP.z;
    world.add(b3StripsGroup);

    const compSliverGeo = geo(new THREE.PlaneGeometry(STRIP.w, STRIP.h));
    const compStripMat = mat(materials.stroke('attention'));
    const compIdxMat = mat(materials.stroke('flow'));
    const idxSliverGeo = geo(new THREE.PlaneGeometry(STRIP.w, STRIP.h * 0.48));
    for (let c = 0; c < NX; c += 1) {
      for (const r of FULL_ROWS) { // STRICTLY full attention rows 4, 8, 93!
        const m = new THREE.Mesh(compSliverGeo, compStripMat);
        m.position.set(colX(c), rowY(r) + 0.05, 0);
        const im = new THREE.Mesh(idxSliverGeo, compIdxMat);
        im.position.set(colX(c), rowY(r) - 0.10, 0);
        b3StripsGroup.add(m, im);
      }
    }

    // Pulled-forward stacked breakdown panel (strictly to scale from 0: 27.0 KB MLA + 6.0 KB indexer = 33.0 KB)
    const b3Panel = top(new THREE.Group());
    b3Panel.position.set(STRIP.panelX, STRIP.panelBaseY, STRIP.panelZ);

    const b3BgGeo = geo(new THREE.PlaneGeometry(9.2, 6.9));
    const b3BgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const b3Bg = new THREE.Mesh(b3BgGeo, b3BgMat);
    b3Bg.position.set(2.1, 1.88, -0.1);
    b3Bg.renderOrder = -10;
    b3Panel.add(b3Bg);

    const mlaH = STRIP.mlaKb * STRIP.scaleY; // 3.375
    const idxH = STRIP.idxKb * STRIP.scaleY; // 0.750
    const totH = mlaH + idxH;                // 4.125

    // Baseline at 0 KB
    const baseLineGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1.3, 0, 0.02), new THREE.Vector3(1.5, 0, 0.02),
    ]));
    const baseLineMat = mat(materials.figureLine('dim'));
    b3Panel.add(new THREE.Line(baseLineGeo, baseLineMat));
    const zeroLbl = label(b3Panel, '0 KB', { height: 0.28, color: theme.dim, weight: 500, role: 'b3Lbl' });
    rightAlign(zeroLbl, -1.45, 0, 0.04);

    // Bottom block: MLA latents 27.0 KB
    const mlaGeo = geo(new THREE.PlaneGeometry(STRIP.barW, 1));
    const mlaFillMat = mat(materials.figureFill('attention'));
    const mlaMesh = new THREE.Mesh(mlaGeo, mlaFillMat);
    const mlaEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(STRIP.barW, mlaH)));
    const mlaEdgeMat = mat(materials.figureLine('attention'));
    const mlaEdge = new THREE.LineSegments(mlaEdgeGeo, mlaEdgeMat);
    mlaEdge.position.set(0, mlaH / 2, 0.03);
    b3Panel.add(mlaMesh, mlaEdge);

    // Top block: indexer keys 6.0 KB
    const idxGeo = geo(new THREE.PlaneGeometry(STRIP.barW, 1));
    const idxFillMat = mat(materials.figureFill('flow'));
    const idxMesh = new THREE.Mesh(idxGeo, idxFillMat);
    const idxEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(STRIP.barW, idxH)));
    const idxEdgeMat = mat(materials.figureLine('flow'));
    const idxEdge = new THREE.LineSegments(idxEdgeGeo, idxEdgeMat);
    idxEdge.position.set(0, mlaH + idxH / 2, 0.03);
    b3Panel.add(idxMesh, idxEdge);

    // Pulled-forward connector from row 8 col 6 strip at z = -4.0 to panel
    const pullConnGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(colX(6) - STRIP.panelX, WORLD_Y + rowY(FOCUS_ATTN_ROW) - STRIP.panelBaseY, STRIP.z - STRIP.panelZ),
      new THREE.Vector3(-STRIP.barW / 2, mlaH / 2, 0),
    ]));
    const pullConnMat = mat(materials.line('attention'));
    b3Panel.add(new THREE.Line(pullConnGeo, pullConnMat));

    // Labels to the right of the stacked blocks
    const mlaLbl = label(b3Panel, 'MLA latents: 27.0 KB', { height: 0.34, color: theme.attention, weight: 600, role: 'b3Lbl' });
    leftAlign(mlaLbl, STRIP.barW / 2 + 0.35, mlaH / 2, 0.05);

    const idxLbl = label(b3Panel, 'indexer keys: 6.0 KB', { height: 0.34, color: theme.flow, weight: 600, role: 'b3Lbl' });
    leftAlign(idxLbl, STRIP.barW / 2 + 0.35, mlaH + idxH / 2 + 0.05, 0.05);

    const totLbl = label(b3Panel, 'total: 33.0 KB, bf16', { height: 0.40, color: theme.ink, weight: 600, role: 'b3Lbl' });
    leftAlign(totLbl, -STRIP.barW / 2, totH + 0.48, 0.05);

    const qual1 = label(b3Panel, 'bf16; vLLM stores indexer keys smaller,', { height: 0.28, color: theme.ink, weight: 500, role: 'b3Qual' });
    const qual2 = label(b3Panel, 'about 30.1 KB in all', { height: 0.28, color: theme.dim, weight: 600, role: 'b3Qual' });
    leftAlign(qual1, -STRIP.barW / 2, -0.56, 0.05);
    leftAlign(qual2, -STRIP.barW / 2, -0.94, 0.05);

    b3Panel.traverse((o) => {
      if (o !== b3Bg) o.renderOrder = 2;
    });

    // ---------- 4. Beat 04: Shared From-Zero KB/Token Bar Chart ----------
    const chartGroup = top(new THREE.Group());
    chartGroup.position.set(0, 0, 1.5);

    const chartBgGeo = geo(new THREE.PlaneGeometry(19.2, 8.6));
    const chartBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const chartBg = new THREE.Mesh(chartBgGeo, chartBgMat);
    chartBg.position.set(1.0, 2.85, -0.1);
    chartBg.renderOrder = -10;
    chartGroup.add(chartBg);

    const chartTitle = label(chartGroup, 'KV cache per token (KB, bf16, to scale from zero)', {
      height: 0.35, color: theme.ink, weight: 600, role: 'chartTitle',
    });
    leftAlign(chartTitle, -7.8, 6.28, 0.05);

    const kbAxis = createAxis({
      THREE, parent: chartGroup, materials, theme,
      scale: { type: 'linear', min: 0, max: CHART.maxKb },
      length: CHART.axisLen, orientation: 'x',
      origin: [CHART.originX, CHART.axisY],
      ticks: [0, 30, 60, 90, 120, 150],
      format: (v) => `${v}`,
      title: 'KB per token (from zero)',
      tickSize: 0.14, labelHeight: 0.24,
    });
    disposers.push(() => kbAxis.dispose());

    const kbToLen = (kb) => (kb / CHART.maxKb) * CHART.axisLen;

    const barQ4 = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yQ4], length: kbToLen(CHART.q4Kb),
      thickness: 0.42, variant: 'fill', token: 'dim',
    });
    const barDs = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yDs], length: kbToLen(CHART.dsKb),
      thickness: 0.24, variant: 'fill', token: 'dim',
    });
    const barQ27 = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yQ27], length: kbToLen(CHART.q27Kb),
      thickness: 0.24, variant: 'fill', token: 'dim',
    });
    const barKimi = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yKimi], length: kbToLen(CHART.kimiKb),
      thickness: 0.42, variant: 'fill', token: 'attention',
    });
    const barFlash = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yFlash], length: kbToLen(CHART.flashKb),
      thickness: 0.24, variant: 'fill', token: 'dim',
    });
    const barFlashCap = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX + kbToLen(CHART.flashKb), CHART.yFlash], length: kbToLen(CHART.flashMaxKb - CHART.flashKb),
      thickness: 0.24, variant: 'outline', token: 'dim',
    });
    disposers.push(
      () => barQ4.dispose(), () => barDs.dispose(), () => barQ27.dispose(),
      () => barKimi.dispose(), () => barFlash.dispose(), () => barFlashCap.dispose(),
    );

    // Subtle divider notch inside Kimi bar at 27.0 KB (MLA | indexer) + tick at 30.1 KB (vLLM)
    const kimiNotchGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(CHART.originX + kbToLen(CHART.kimiMlaKb), CHART.yKimi - 0.21, 0.04),
      new THREE.Vector3(CHART.originX + kbToLen(CHART.kimiMlaKb), CHART.yKimi + 0.21, 0.04),
    ]));
    const kimiNotchMat = tinted(mat(materials.figureLine('ink')), theme.bg);
    chartGroup.add(new THREE.Line(kimiNotchGeo, kimiNotchMat));

    // Left bar labels
    const lQ4 = label(chartGroup, 'Qwen3-4B (Series 1)', { height: 0.30, color: theme.ink, weight: 600, role: 'barLbl' });
    rightAlign(lQ4, CHART.originX - 0.28, CHART.yQ4, 0.05);
    const lDs = label(chartGroup, 'DeepSeek-V3 (MLA)', { height: 0.25, color: theme.dim, weight: 500, role: 'barLbl' });
    rightAlign(lDs, CHART.originX - 0.28, CHART.yDs, 0.05);
    const lQ27 = label(chartGroup, 'Qwen3.8-27B (3:1)', { height: 0.25, color: theme.dim, weight: 500, role: 'barLbl' });
    rightAlign(lQ27, CHART.originX - 0.28, CHART.yQ27, 0.05);
    const lKimi = label(chartGroup, 'Kimi K3.1 Pro', { height: 0.32, color: theme.attention, weight: 600, role: 'barLbl' });
    rightAlign(lKimi, CHART.originX - 0.28, CHART.yKimi, 0.05);
    const lFlash = label(chartGroup, 'Qwen3.8-Flash-Next', { height: 0.25, color: theme.dim, weight: 500, role: 'barLbl' });
    rightAlign(lFlash, CHART.originX - 0.28, CHART.yFlash, 0.05);

    // End values
    const vQ4 = label(chartGroup, '144 KB', { height: 0.32, color: theme.ink, weight: 600, role: 'barVal' });
    leftAlign(vQ4, CHART.originX + kbToLen(CHART.q4Kb) + 0.24, CHART.yQ4, 0.05);
    const vDs = label(chartGroup, '69 KB', { height: 0.25, color: theme.dim, weight: 500, role: 'barVal' });
    leftAlign(vDs, CHART.originX + kbToLen(CHART.dsKb) + 0.24, CHART.yDs, 0.05);
    const vQ27 = label(chartGroup, '64 KB', { height: 0.25, color: theme.dim, weight: 500, role: 'barVal' });
    leftAlign(vQ27, CHART.originX + kbToLen(CHART.q27Kb) + 0.24, CHART.yQ27, 0.05);
    const vKimi = label(chartGroup, '33.0 KB  (vLLM ~30.1 KB)', { height: 0.31, color: theme.attention, weight: 600, role: 'barVal' });
    leftAlign(vKimi, CHART.originX + kbToLen(CHART.kimiKb) + 0.24, CHART.yKimi, 0.05);
    const vFlash = label(chartGroup, '24 KB + indexer keys', { height: 0.25, color: theme.dim, weight: 500, role: 'barVal' });
    leftAlign(vFlash, CHART.originX + kbToLen(CHART.flashMaxKb) + 0.24, CHART.yFlash, 0.05);

    // Parameter tags (plain text only, NEVER drawn as areas or heights!)
    const pQ4 = label(chartGroup, 'about 4 billion parameters', { height: 0.25, color: theme.dim, weight: 500, role: 'paramTag' });
    leftAlign(pQ4, CHART.originX, CHART.yQ4 - 0.50, 0.05);
    const pKimi = label(chartGroup, "2.8 trillion parameters, by Kimi K3's model card", { height: 0.25, color: theme.dim, weight: 500, role: 'paramTag' });
    leftAlign(pKimi, CHART.originX, CHART.yKimi - 0.52, 0.05);

    chartGroup.traverse((o) => {
      if (o !== chartBg) o.renderOrder = 2;
    });

    // ---------- 5. Beat 05: Three Side-by-Side 4-Row Lab Stacks ----------
    const labsGroup = top(new THREE.Group());
    labsGroup.position.set(0, 0.3, 0.2);

    const labsHeader = label(labsGroup, '3 to 1 linear-to-attention hybrids across labs', {
      height: 0.40, color: theme.ink, weight: 600, role: 'labsHeader',
    });
    labsHeader.position.set(0, 5.2, 0.2);

    const miniCellGeo = geo(new THREE.PlaneGeometry(0.86, 0.36));
    const miniCellEdgeGeo = geo(new THREE.EdgesGeometry(miniCellGeo));
    const miniBarGeo = geo(new THREE.PlaneGeometry(5.4, 0.14));
    const labItems = [];

    for (const lab of LABS) {
      const lg = new THREE.Group();
      lg.position.set(lab.x, 1.35, 0);
      labsGroup.add(lg);

      const nameLbl = label(lg, lab.name, { height: 0.44, color: theme.ink, weight: 600, role: 'labName' });
      nameLbl.position.set(0, 2.55, 0.1);
      const subLbl = label(lg, 'drawn 4 rows (3:1)', { height: 0.27, color: theme.dim, weight: 500, role: 'labTag' });
      subLbl.position.set(0, -2.28, 0.1);

      const cellFillMat = mat(materials.figureFill('flow'));
      const cellEdgeMat = mat(materials.figureLine('flow'));
      const attnEdgeMat = mat(materials.figureLine('attention'));
      const barFillMat = mat(materials.figureFill('attention'));

      const rowPitch = 0.78;
      const colStep = 1.06;
      const miniColX = (c) => (c - 2) * colStep;
      const miniRowY = (r) => (r - 1.5) * rowPitch;

      // Rows 0, 1, 2 = linear with slim state bar; Row 3 (top) = attention!
      for (let r = 0; r < 4; r += 1) {
        const y = miniRowY(r);
        if (r < 3) {
          const bar = new THREE.Mesh(miniBarGeo, barFillMat);
          bar.position.set(0, y, -0.15);
          lg.add(bar);
        }
        for (let c = 0; c < 5; c += 1) {
          const m = new THREE.Mesh(miniCellGeo, cellFillMat);
          m.position.set(miniColX(c), y, 0);
          const e = new THREE.LineSegments(miniCellEdgeGeo, r === 3 ? attnEdgeMat : cellEdgeMat);
          e.position.set(miniColX(c), y, 0.01);
          lg.add(m, e);
        }
      }

      // Row 3 attention arcs: sparse (2 chosen arcs + "2,048 budget") for Qwen & Moonshot; dense (all 4) for SenseNova
      const arcMat = mat(materials.line('attention'));
      const arcs = [];
      const targets = lab.sparse ? [0, 3] : [0, 1, 2, 3];
      for (const dst of targets) {
        const y0 = miniRowY(3) + 0.22;
        const pts = arcPoints([miniColX(4), y0, 0.15], [miniColX(dst), y0, 0.15], { lift: 0.45 + 0.12 * (4 - dst), zLift: 0.25, n: 28 })
          .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
        const ln = new THREE.Line(g, arcMat);
        lg.add(ln);
        arcs.push({ line: ln, totalVerts: pts.length });
      }

      const budgetLbl = lab.sparse
        ? label(lg, '2,048 budget (sparse)', { height: 0.29, color: theme.attention, weight: 600, role: 'budgetTag' })
        : label(lg, 'dense attention', { height: 0.28, color: theme.ink, weight: 500, role: 'budgetTag' });
      budgetLbl.position.set(0, -1.78, 0.1);

      labItems.push({ lab, lg, nameLbl, subLbl, cellFillMat, cellEdgeMat, attnEdgeMat, barFillMat, arcMat, arcs, budgetLbl });
    }

    // ---------- 6. Beat 06: Enlarged 12-Row Qwen3.8-Flash-Next Stack ----------
    const flashGroup = top(new THREE.Group());
    flashGroup.position.set(0, 0, 0.25);

    const fCellGeo = geo(new THREE.PlaneGeometry(FLASH_STACK.cellW, FLASH_STACK.cellH));
    const fCellEdgeGeo = geo(new THREE.EdgesGeometry(fCellGeo));
    const fBarGeo = geo(new THREE.PlaneGeometry(FLASH_STACK.cols * FLASH_STACK.spacingX + 0.4, 0.13));

    const fCellFillMat = mat(materials.figureFill('flow'));
    const fCellEdgeMat = mat(materials.figureLine('flow'));
    const fAttnEdgeMat = mat(materials.figureLine('attention'));
    const fBarFillMat = mat(materials.figureFill('attention'));
    const fArcMat = mat(materials.line('attention'));

    const fColX = (c) => FLASH_STACK.x + (c - (FLASH_STACK.cols - 1) / 2) * FLASH_STACK.spacingX;
    const fRowY = (r) => FLASH_STACK.baseY + r * FLASH_STACK.pitchY;

    const flashArcs = [];
    const flashRowLbls = [];
    const flashRowText = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '…', '47', '48'];
    for (let r = 0; r < FLASH_STACK.rows; r += 1) {
      const y = fRowY(r);
      const isAttn = (r + 1) % 4 === 0; // rows 4, 8, 12 (3:1 pattern!)
      if (!isAttn) {
        const bar = new THREE.Mesh(fBarGeo, fBarFillMat);
        bar.position.set(FLASH_STACK.x, y, -0.18);
        flashGroup.add(bar);
      }
      for (let c = 0; c < FLASH_STACK.cols; c += 1) {
        const m = new THREE.Mesh(fCellGeo, fCellFillMat);
        m.position.set(fColX(c), y, 0);
        const e = new THREE.LineSegments(fCellEdgeGeo, isAttn ? fAttnEdgeMat : fCellEdgeMat);
        e.position.set(fColX(c), y, 0.01);
        flashGroup.add(m, e);
      }
      if (isAttn) {
        for (const dst of [1, 3]) {
          const y0 = y + 0.20;
          const pts = arcPoints([fColX(5), y0, 0.18], [fColX(dst), y0, 0.18], { lift: 0.36 + 0.08 * (5 - dst), zLift: 0.25, n: 28 })
            .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
          const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
          const ln = new THREE.Line(g, fArcMat);
          flashGroup.add(ln);
          flashArcs.push({ line: ln, totalVerts: pts.length });
        }
      }
      const rLbl = label(flashGroup, flashRowText[r], {
        height: 0.24, color: isAttn ? theme.attention : theme.dim, weight: isAttn ? 600 : 400, role: 'flashRow',
      });
      rightAlign(rLbl, fColX(0) - FLASH_STACK.cellW / 2 - 0.36, y, 0.1);
      flashRowLbls.push(rLbl);
    }

    // Right-side Flash-Next readouts
    const rx = 2.6;
    const fTitle = label(flashGroup, 'Qwen3.8-Flash-Next (2026)', { height: 0.42, color: theme.ink, weight: 600, role: 'flashLbl' });
    leftAlign(fTitle, rx, 5.15, 0.1);
    const fCountMem = label(flashGroup, '36 memory rows (Gated DeltaNet)', { height: 0.34, color: theme.flow, weight: 600, role: 'flashLbl' });
    leftAlign(fCountMem, rx, 4.15, 0.1);
    const fCountAttn = label(flashGroup, '12 sparse attention rows (QSA)', { height: 0.34, color: theme.attention, weight: 600, role: 'flashLbl' });
    leftAlign(fCountAttn, rx, 3.40, 0.1);
    const fTag = label(flashGroup, 'illustrative: rows drawn at 3 to 1; real 48 layers', { height: 0.29, color: theme.dim, weight: 500, role: 'flashLbl' });
    leftAlign(fTag, rx, 2.45, 0.1);

    // Framed KB readout card for Flash-Next
    const fCardGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(5.5, 1.85)));
    const fCardMat = mat(materials.figureLine('attention'));
    const fCard = new THREE.LineSegments(fCardGeo, fCardMat);
    fCard.position.set(rx + 2.75, 0.65, 0.05);
    flashGroup.add(fCard);

    const fKbMain = label(flashGroup, '24 KB per token', { height: 0.44, color: theme.ink, weight: 600, role: 'flashKb' });
    leftAlign(fKbMain, rx + 0.35, 0.95, 0.1);
    const fKbSub = label(flashGroup, '+ indexer keys', { height: 0.34, color: theme.ink, weight: 500, role: 'flashKb' });
    leftAlign(fKbSub, rx + 0.35, 0.32, 0.1);

    // ---------- 7. Beat 07: Plain Series 1 Grid Arcs + Single Vertical Pulse ----------
    const plainGroup = new THREE.Group();
    world.add(plainGroup);

    const plainArcMat = mat(materials.line('attention'));
    for (const r of ALL_LAYER_ROWS) {
      const y0 = rowY(r) + ARC_Y;
      for (const [src, dst] of [[5, 1], [5, 3], [6, 0], [6, 2], [6, 4]]) {
        const pts = arcPoints([colX(src), y0, ARC_Z], [colX(dst), y0, ARC_Z], { n: 26 })
          .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
        plainGroup.add(new THREE.Line(g, plainArcMat));
      }
    }

    const pulseMat = mat(materials.packet(pktTex));
    const pulseSprite = new THREE.Sprite(pulseMat);
    pulseSprite.scale.set(1.3, 1.3, 1);
    pulseSprite.position.set(colX(PULSE_COL), 0, 0.32);
    plainGroup.add(pulseSprite);

    const spineGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(colX(PULSE_COL), 0, 0.2),
      new THREE.Vector3(colX(PULSE_COL), NY - 1, 0.2),
    ]));
    const spineMat = mat(materials.line('flow'));
    const spineLine = new THREE.Line(spineGeo, spineMat);
    plainGroup.add(spineLine);

    // ---------- 8. Background Dust ----------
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

    // ---------- Update (Pure Function of t) ----------
    const gridState = {
      build: () => mainGridPresence(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, cellGlow(now, i, j) + amb[i][j]),
      tokenOpacity: () => mainRowVisibility(now, 0),
      rowLabelOpacity: (j) => 0.9 * mainRowVisibility(now, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Main grid + row 11 swap (93 -> 36)
      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      for (const b of b1Bundles) b.update(t, amb);
      const gridPres = mainGridPresence(t);
      world.visible = gridPres > 0.004;
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        const d = mainRowVisibility(t, rec.row);
        for (const p of rec.parts) p.mat.opacity *= d;
      }

      const tl = topRowLabels(t);
      lbl93.material.opacity = tl.op93;
      lbl36.material.opacity = tl.op36;

      // Beat 01 labels & linear state bars
      const b1 = beat1State(t);
      kimiModelLbl.material.opacity = b1.modelOp;
      kimiTag1.material.opacity = b1.tagOp;
      kimiTag2.material.opacity = b1.tagOp;

      for (const sb of stateBars) {
        const op = stateBarOpacity(t, sb.row);
        sb.grp.visible = op > 0.005;
        sb.fillMat.opacity = STATE_BAR.baseOpacity * op;
        sb.edgeMat.opacity = 0.72 * op;
        const p = linearBarPulse(t, sb.row);
        sb.glowMat.opacity = 0.85 * p * op;
      }

      // 2. Beat 02: thin MLA strip + chosen sparse arcs + chips on row 8
      const b2 = beat2State(t);
      b2Group.visible = b2.opacity > 0.005;
      const sw = Math.max(1e-4, STATE_BAR.length * b2.stripProg);
      b2StripMesh.scale.x = sw;
      b2StripMesh.position.x = STATE_BAR.xMin + sw / 2;
      b2StripFillMat.opacity = 0.58 * b2.opacity;
      b2StripEdgeMat.opacity = 0.85 * b2.opacity * b2.stripProg;

      sparseArcMat.opacity = 0.94 * b2.opacity;
      for (const a of sparseArcs) {
        a.line.geometry.setDrawRange(0, Math.max(2, Math.round(a.totalVerts * b2.arcProg)));
      }
      skipArcMat.opacity = 0.16 * b2.opacity * b2.arcProg;

      for (const ch of [chipMla, chipSparse]) {
        ch.cg.visible = b2.chipOp > 0.005;
        ch.sp.material.opacity = b2.chipOp;
        ch.bgMat.opacity = 0.90 * b2.chipOp;
        ch.borderMat.opacity = 0.85 * b2.chipOp;
      }

      // 3. Beat 03: compressed cache strips behind FULL_ROWS + 27.0 / 6.0 KB stacked breakdown
      const b3 = beat3State(t);
      b3StripsGroup.visible = b3.stripOp > 0.005;
      compStripMat.opacity = 0.82 * b3.stripOp;
      compIdxMat.opacity = 0.75 * b3.stripOp;

      const panelOp = b3.stripOp * b3.pullProg;
      b3Panel.visible = panelOp > 0.005;
      b3BgMat.opacity = 0.88 * panelOp;
      baseLineMat.opacity = 0.7 * panelOp;
      zeroLbl.material.opacity = panelOp;
      pullConnMat.opacity = 0.55 * panelOp;

      const curMlaH = Math.max(1e-4, mlaH * b3.blocksProg);
      mlaMesh.scale.y = curMlaH;
      mlaMesh.position.set(0, curMlaH / 2, 0.01);
      mlaFillMat.opacity = 0.82 * panelOp;
      mlaEdgeMat.opacity = 0.92 * panelOp * b3.blocksProg;

      const curIdxH = Math.max(1e-4, idxH * b3.blocksProg);
      const splitGap = 0.08 * (1 - b3.blocksProg) + 0.03 * b3.splitProg;
      idxMesh.scale.y = curIdxH;
      idxMesh.position.set(0, curMlaH + splitGap + curIdxH / 2, 0.01);
      idxEdge.position.y = curMlaH + splitGap + idxH / 2;
      idxFillMat.opacity = 0.85 * panelOp;
      idxEdgeMat.opacity = 0.92 * panelOp * b3.blocksProg;

      mlaLbl.material.opacity = panelOp * b3.blocksProg;
      idxLbl.material.opacity = panelOp * b3.blocksProg;
      totLbl.material.opacity = b3.totalOp;
      qual1.material.opacity = b3.qualOp;
      qual2.material.opacity = b3.qualOp;

      // 4. Beat 04: shared from-zero KB/token bar chart
      const b4 = beat4ChartState(t);
      chartGroup.visible = b4.opacity > 0.005;
      chartBgMat.opacity = 0.90 * b4.opacity;
      chartTitle.material.opacity = b4.opacity;
      kbAxis.update(t, { opacity: b4.opacity });

      barQ4.update(t, { progress: b4.q4Prog, opacity: b4.opacity });
      barDs.update(t, { progress: b4.dsProg, opacity: b4.ctxOp * 0.65 });
      barQ27.update(t, { progress: b4.q27Prog, opacity: b4.ctxOp * 0.65 });
      barKimi.update(t, { progress: b4.kimiProg, opacity: b4.kimiOp });
      barFlash.update(t, { progress: b4.flashProg, opacity: b4.flashOp * 0.65 });
      barFlashCap.update(t, { progress: b4.flashProg, opacity: b4.flashOp * 0.65 });
      kimiNotchMat.opacity = b4.kimiOp * b4.kimiProg;

      lQ4.material.opacity = b4.opacity;
      vQ4.material.opacity = b4.opacity * b4.q4Prog;
      lDs.material.opacity = b4.ctxOp * 0.85;
      vDs.material.opacity = b4.ctxOp * b4.dsProg * 0.85;
      lQ27.material.opacity = b4.ctxOp * 0.85;
      vQ27.material.opacity = b4.ctxOp * b4.q27Prog * 0.85;
      lKimi.material.opacity = b4.kimiOp;
      vKimi.material.opacity = b4.kimiOp * b4.kimiProg;
      lFlash.material.opacity = b4.flashOp * 0.85;
      vFlash.material.opacity = b4.flashOp * b4.flashProg * 0.85;
      pQ4.material.opacity = b4.paramTagOp;
      pKimi.material.opacity = b4.paramTagOp;

      // 5. Beat 05: three side-by-side 4-row lab stacks
      const b5 = beat5LabsState(t);
      labsGroup.visible = b5.opacity > 0.005;
      labsHeader.material.opacity = b5.opacity;
      for (const item of labItems) {
        item.lg.scale.setScalar(0.92 + 0.08 * b5.enter);
        item.nameLbl.material.opacity = b5.opacity;
        item.subLbl.material.opacity = b5.opacity * 0.88;
        item.cellFillMat.opacity = 0.14 * b5.opacity;
        item.cellEdgeMat.opacity = 0.68 * b5.opacity;
        item.attnEdgeMat.opacity = 0.92 * b5.opacity;
        item.barFillMat.opacity = 0.48 * b5.opacity;
        item.arcMat.opacity = (item.lab.sparse ? 0.94 : 0.52) * b5.opacity;
        for (const a of item.arcs) {
          a.line.geometry.setDrawRange(0, Math.max(2, Math.round(a.totalVerts * b5.arcProg)));
        }
        item.budgetLbl.material.opacity = b5.budgetTagOp;
      }

      // 6. Beat 06: enlarged 12-row Qwen3.8-Flash-Next stack
      const b6 = beat6FlashState(t);
      flashGroup.visible = b6.opacity > 0.005;
      fCellFillMat.opacity = 0.14 * b6.opacity;
      fCellEdgeMat.opacity = 0.68 * b6.opacity;
      fAttnEdgeMat.opacity = 0.94 * b6.opacity;
      fBarFillMat.opacity = 0.46 * b6.opacity;
      fArcMat.opacity = 0.92 * b6.opacity;
      for (const a of flashArcs) {
        a.line.geometry.setDrawRange(0, Math.max(2, Math.round(a.totalVerts * b6.arcProg)));
      }
      for (const rl of flashRowLbls) rl.material.opacity = b6.opacity * 0.9;
      fTitle.material.opacity = b6.opacity;
      fCountMem.material.opacity = b6.countsOp;
      fCountAttn.material.opacity = b6.countsOp;
      fTag.material.opacity = b6.countsOp * 0.9;
      fCardMat.opacity = 0.82 * b6.kbOp;
      fKbMain.material.opacity = b6.kbOp;
      fKbSub.material.opacity = b6.kbOp;

      // 7. Beat 07: plain Series 1 grid return + single vertical pulse climbing col 4
      const b7 = beat7PlainState(t);
      plainGroup.visible = b7.arcOp > 0.005 || b7.pulseOp > 0.005;
      plainArcMat.opacity = 0.44 * b7.arcOp;
      pulseSprite.visible = b7.pulseActive;
      pulseSprite.position.y = b7.pulseY;
      pulseMat.opacity = b7.pulseOp;
      spineLine.visible = b7.pulseOp > 0.01;
      spineMat.opacity = 0.48 * b7.pulseOp;

      // 8. Dust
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
