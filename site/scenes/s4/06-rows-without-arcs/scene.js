// S4-06: Rows without arcs (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-06-rows-without-arcs.md cue-for-cue across 8 beats (66 s):
//   - Beat 01: Full arcs on every row; row 11 swaps 36->64; linear rows drop arcs; rows 4, 8, 64 pulse.
//   - Beat 02: Fixed-thickness state bars slide behind linear rows; cols 0..6 write/read on rows 1..3.
//   - Beat 03: Floating 6x6 illustrative state matrix above row 2; delta-rule overwrites one row, then decays.
//   - Beat 04: Cache strips grow ONLY behind full attention rows (4, 8, 64); 6.6 GB bar begins.
//   - Beat 05: Shared GB axis from zero: Qwen3.8-27B (6.6 GB), Qwen3-4B (14.7 GB), all-64 outline (26.2 GB),
//              true-scale fixed state sliver (37.7M numbers), and "27 billion parameters against 4 billion".
//   - Beat 06: Long attention arc (col 6 -> col 0) vs fading linear write + small-model study note.
//   - Beat 07: Kimi K3 KDA — one linear bar splits into 6 channel lanes fading at 6 distinct speeds.
//   - Beat 08: Kimi K3 NoPE — position ticks fade completely off key tabs while attention arcs stay bright.

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL, createAxis, createBar, clamp,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, BASE_ROW_LABELS, LINEAR_ROWS, FULL_ROWS, ALL_LAYER_ROWS,
  IS_LINEAR, IS_FULL, WORLD_Y, GRID_SEED, STATE_BAR, MATRIX, CACHE, CHART, KDA, NOPE, DUST,
  colX, rowY,
  masterFade, topRowLabels, rowVisibility, beat1ArcAlpha, beat1FullPulseAlpha,
  modelLabels, stateBarState, beat2WritePulse, beat2LabelOpacity, matrixState,
  cacheStripState, beat4Labels, chartState, beat6State, beat7KdaState,
  beat8NopeState, cellGlow, dustMotion,
} from './cues.js';

const WHO = 's4-06-rows-without-arcs';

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

    // ---------- 1. Standard 7x12 Grid ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...BASE_ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Row 11 label pair: swaps cleanly from '36' (Series 1) to '64' (Qwen3.8-27B) at t = 3.0 s
    const lbl36 = label(world, '36', { height: 0.42, color: theme.dim, weight: 400, role: 'rowLabel' });
    const lbl64 = label(world, '64', { height: 0.42, color: theme.dim, weight: 500, role: 'rowLabel' });
    lbl36.position.set(colX(0) - 1.95, rowY(11), 0.2);
    lbl64.position.set(colX(0) - 1.95, rowY(11), 0.2);

    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cellRecords.push({ col, row, parts: parts.map((c) => ({ mat: c.material })) });
    });

    // Model labels, elision note, and left-side row-type key
    const qwenLabel = label(world, 'Qwen3.8-27B (2026)', { height: 0.48, color: theme.dim, weight: 600, role: 'modelLabel' });
    leftAlign(qwenLabel, colX(0) - 0.9, rowY(11) + 0.92, 0.25);

    const kimiLabelB7 = label(world, 'Kimi K3 (2026)', { height: 0.46, color: theme.dim, weight: 600, role: 'modelLabel' });
    leftAlign(kimiLabelB7, colX(0) - 0.9, rowY(5) + 0.45, 0.3);

    const kimiLabelB8 = label(world, 'Kimi K3 (2026)', { height: 0.48, color: theme.dim, weight: 600, role: 'modelLabel' });
    leftAlign(kimiLabelB8, colX(0) - 0.9, rowY(11) + 0.92, 0.25);

    const elisionNote = label(world, '10 to 63: same 3 to 1 pattern', { height: 0.34, color: theme.dim, weight: 500, role: 'note' });
    leftAlign(elisionNote, colX(NX - 1) + 1.25, rowY(10), 0.2);

    // Row-type key to the right of the grid (cleanly visible in Beats 01, 04, 06 without colliding with row numbers!)
    const keyGroup = new THREE.Group();
    keyGroup.position.set(colX(NX - 1) + 1.35, rowY(6), 0.2);
    world.add(keyGroup);

    const keyArcPts = arcPoints([0, 0.45, 0], [1.1, 0.45, 0], { lift: 0.42, zLift: 0.1, n: 24 })
      .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const keyArcGeo = geo(new THREE.BufferGeometry().setFromPoints(keyArcPts));
    const keyArcMat = mat(materials.line('attention'));
    keyGroup.add(new THREE.Line(keyArcGeo, keyArcMat));
    const keyAttnLbl = label(keyGroup, 'attention (1 in 4)', { height: 0.34, color: theme.attention, weight: 600, role: 'key' });
    leftAlign(keyAttnLbl, 1.3, 0.56, 0);

    const keyBarGeo = geo(new THREE.PlaneGeometry(1.1, 0.18));
    const keyBarMat = mat(materials.stroke('attention'));
    const keyBar = new THREE.Mesh(keyBarGeo, keyBarMat);
    keyBar.position.set(0.55, -0.35, 0);
    keyGroup.add(keyBar);
    const keyMemLbl = label(keyGroup, 'running memory (3 in 4)', { height: 0.34, color: theme.dim, weight: 500, role: 'key' });
    leftAlign(keyMemLbl, 1.3, -0.35, 0);

    // ---------- 2. Beat 01: Full-Grid Arcs + Attention Row Pulse Bundles ----------
    const beat1ArcGroups = [];
    for (const r of ALL_LAYER_ROWS) {
      const m = mat(materials.line('attention'));
      const lines = [];
      const y0 = rowY(r) + ARC_Y;
      // Draw 3 clean causal arcs per row (col 5 -> 0, 2, 4; col 6 -> 1, 3) so every row visibly reads as attention at t=1.8
      const pairs = [[5, 1], [5, 3], [6, 0], [6, 2], [6, 4]];
      for (const [src, dst] of pairs) {
        const pts = arcPoints([colX(src), y0, ARC_Z], [colX(dst), y0, ARC_Z], { n: 26 })
          .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
        const ln = new THREE.Line(g, m);
        world.add(ln);
        lines.push(ln);
      }
      beat1ArcGroups.push({ row: r, mat: m, lines });
    }

    const beat1Bundles = FULL_ROWS.map((layer, idx) => {
      const b = createAttentionBundle({
        THREE, parent: world, materials, columnX: colX, rowY,
        layer, src: 6, targets: [0, 2, 4],
        t0: 5.8 + idx * 0.12, dur: 0.9, stagger: 0.1,
        alpha: (t) => beat1FullPulseAlpha(t),
      });
      disposers.push(() => b.dispose());
      return b;
    });
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));

    // ---------- 3. Beat 02–08: Fixed-Thickness State Bars (Linear Rows ONLY) ----------
    const stateBarGeo = geo(new THREE.PlaneGeometry(STATE_BAR.length, STATE_BAR.thickness));
    const stateBarEdgeGeo = geo(new THREE.EdgesGeometry(stateBarGeo));
    const pulseBandGeo = geo(new THREE.PlaneGeometry(1.35, STATE_BAR.thickness * 1.18));
    const writeArrowGeo = geo(new THREE.PlaneGeometry(0.11, 0.36));

    const stateBars = [];
    for (const r of LINEAR_ROWS) {
      const grp = new THREE.Group();
      grp.position.set(0, rowY(r), STATE_BAR.z);
      world.add(grp);

      const fillMat = mat(materials.figureFill('attention'));
      const edgeMat = mat(materials.figureLine('attention'));
      const bar = new THREE.Mesh(stateBarGeo, fillMat);
      const edge = new THREE.LineSegments(stateBarEdgeGeo, edgeMat);
      grp.add(bar, edge);

      // Write/read pulse elements for rows 1..3 (Beat 02)
      const colPulses = [];
      if (r >= 1 && r <= 3) {
        for (let c = 0; c < NX; c += 1) {
          const bandMat = mat(materials.stroke('attention'));
          const band = new THREE.Mesh(pulseBandGeo, bandMat);
          band.position.set(colX(c), 0, 0.04);
          grp.add(band);

          const wMat = mat(materials.stroke('flow'));
          const wMesh = new THREE.Mesh(writeArrowGeo, wMat);
          wMesh.position.set(colX(c) - 0.12, -0.05, 0.2);
          grp.add(wMesh);

          const rMat = mat(materials.stroke('attention'));
          const rMesh = new THREE.Mesh(writeArrowGeo, rMat);
          rMesh.position.set(colX(c) + 0.12, 0.05, 0.2);
          grp.add(rMesh);

          colPulses.push({ col: c, band, bandMat, wMesh, wMat, rMesh, rMat });
        }
      }
      stateBars.push({ row: r, grp, fillMat, edgeMat, colPulses });
    }

    const beat2Note = label(world, 'fixed-size state bar (same thickness at any length)', {
      height: 0.36, color: theme.ink, weight: 500, role: 'note',
    });
    beat2Note.position.set(0, rowY(3) + 0.85, 0.35);

    // ---------- 4. Beat 03: Floating 6x6 Illustrative State Matrix ----------
    const matrixGroup = top(new THREE.Group());
    matrixGroup.position.set(MATRIX.worldX, MATRIX.worldY, MATRIX.worldZ);

    const stepM = MATRIX.cellSize + MATRIX.gap;
    const totalM = MATRIX.n * stepM - MATRIX.gap;
    const mBackGeo = geo(new THREE.PlaneGeometry(totalM + 0.42, totalM + 0.42));
    const mBackMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const mBack = new THREE.Mesh(mBackGeo, mBackMat);
    mBack.position.set(0, 0, -0.06);
    mBack.renderOrder = -5;
    matrixGroup.add(mBack);

    // Clean translucent backing card behind right-side matrix annotations so grid never fights text
    const mInfoBgGeo = geo(new THREE.PlaneGeometry(5.15, 1.55));
    const mInfoBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const mInfoBg = new THREE.Mesh(mInfoBgGeo, mInfoBgMat);
    mInfoBg.position.set(totalM / 2 + 2.95, 0.0, -0.04);
    mInfoBg.renderOrder = -5;
    matrixGroup.add(mInfoBg);
    const mInfoEdgeGeo = geo(new THREE.EdgesGeometry(mInfoBgGeo));
    const mInfoEdgeMat = mat(materials.figureLine('dim'));
    const mInfoEdge = new THREE.LineSegments(mInfoEdgeGeo, mInfoEdgeMat);
    mInfoEdge.position.set(totalM / 2 + 2.95, 0.0, -0.02);
    mInfoEdge.renderOrder = -4;
    matrixGroup.add(mInfoEdge);

    const mFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(totalM + 0.34, totalM + 0.34)));
    const mFrameMat = mat(materials.figureLine('attention'));
    const mFrame = new THREE.LineSegments(mFrameGeo, mFrameMat);
    mFrame.renderOrder = 2;
    matrixGroup.add(mFrame);

    // Connector line from row 2 col 3 state bar up to the 6x6 matrix
    const connGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-MATRIX.worldX + colX(MATRIX.col), WORLD_Y + rowY(MATRIX.row) - MATRIX.worldY, -MATRIX.worldZ + STATE_BAR.z),
      new THREE.Vector3(0, -(totalM + 0.34) / 2, 0),
    ]));
    const connMat = mat(materials.line('attention'));
    matrixGroup.add(new THREE.Line(connGeo, connMat));

    // Deterministic seeded values before and after delta-rule overwrite
    const mRng = rng(603);
    const subGeo = geo(new THREE.PlaneGeometry(MATRIX.cellSize, MATRIX.cellSize));
    const subEdgeGeo = geo(new THREE.EdgesGeometry(subGeo));
    const matrixCells = [];
    for (let r = 0; r < MATRIX.n; r += 1) {
      for (let c = 0; c < MATRIX.n; c += 1) {
        const baseVal = 0.25 + 0.65 * mRng();
        const newVal = 0.30 + 0.68 * mRng();
        const x = (c - (MATRIX.n - 1) / 2) * stepM;
        const y = ((MATRIX.n - 1) / 2 - r) * stepM;
        const fMat = mat(materials.figureFill('attention'));
        const eMat = mat(materials.figureLine('dim'));
        const mesh = new THREE.Mesh(subGeo, fMat);
        mesh.position.set(x, y, 0);
        const edge = new THREE.LineSegments(subEdgeGeo, eMat);
        edge.position.set(x, y, 0.01);
        matrixGroup.add(mesh, edge);
        matrixCells.push({ r, c, baseVal, newVal, fMat, eMat });
      }
    }

    // Highlight frame around the single overwritten row inside the 6x6 matrix
    const owRowY = ((MATRIX.n - 1) / 2 - MATRIX.overwriteRow) * stepM;
    const owBoxGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(totalM + 0.14, MATRIX.cellSize + 0.10)));
    const owBoxMat = mat(materials.figureLine('flow'));
    const owBox = new THREE.LineSegments(owBoxGeo, owBoxMat);
    owBox.position.set(0, owRowY, 0.04);
    matrixGroup.add(owBox);

    // Matrix axis labels + illustrative tag (2 lines <= 64 chars) to the right of the 6x6 glyph
    const mTitle = label(matrixGroup, 'state matrix (6 x 6)', { height: 0.28, color: theme.ink, weight: 600, role: 'matrixLabel' });
    mTitle.position.set(0, totalM / 2 + 0.38, 0.04);
    mTitle.renderOrder = 4;

    const mKeysLbl = label(matrixGroup, 'keys', { height: 0.24, color: theme.ink, weight: 500, role: 'matrixLabel' });
    rightAlign(mKeysLbl, -totalM / 2 - 0.34, 0, 0.04);
    mKeysLbl.renderOrder = 4;

    const mTag1 = label(matrixGroup, "illustrative: 1 head's state drawn 6 x 6", { height: 0.24, color: theme.ink, weight: 500, role: 'matrixTag' });
    const mTag2 = label(matrixGroup, 'real: 128 x 128, 48 heads per layer', { height: 0.24, color: theme.dim, weight: 500, role: 'matrixTag' });
    leftAlign(mTag1, totalM / 2 + 0.56, 0.42, 0.04);
    leftAlign(mTag2, totalM / 2 + 0.56, 0.04, 0.04);
    mTag1.renderOrder = 4;
    mTag2.renderOrder = 4;

    const mNoteOw = label(matrixGroup, 'overwrite under same key (no row added)', { height: 0.25, color: theme.flow, weight: 600, role: 'matrixNote' });
    leftAlign(mNoteOw, totalM / 2 + 0.56, -0.42, 0.04);
    mNoteOw.renderOrder = 4;
    const mNoteDec = label(matrixGroup, 'decay gate fades all stored values', { height: 0.25, color: theme.attention, weight: 600, role: 'matrixNote' });
    leftAlign(mNoteDec, totalM / 2 + 0.56, -0.42, 0.04);
    mNoteDec.renderOrder = 4;

    // ---------- 5. Beat 04: Cache Strips Behind FULL Attention Rows ONLY ----------
    const cacheGroup = new THREE.Group();
    cacheGroup.position.z = CACHE.z;
    world.add(cacheGroup);

    const sliverGeo = geo(new THREE.PlaneGeometry(CACHE.w, CACHE.h));
    const cacheCols = [];
    for (let c = 0; c < NX; c += 1) {
      const kMat = mat(materials.stroke('attention'));
      const vMat = mat(materials.stroke('attention'));
      const grp = new THREE.Group();
      cacheGroup.add(grp);
      for (const r of FULL_ROWS) { // STRICTLY full rows 4, 8, 64 — NEVER linear rows!
        const km = new THREE.Mesh(sliverGeo, kMat);
        km.position.set(colX(c), rowY(r) + CACHE.dy, 0);
        const vm = new THREE.Mesh(sliverGeo, vMat);
        vm.position.set(colX(c), rowY(r) - CACHE.dy, 0);
        grp.add(km, vm);
      }
      cacheCols.push({ col: c, grp, kMat, vMat });
    }

    const cacheRowNote = label(cacheGroup, 'KV cache (16 attention layers)', { height: 0.42, color: theme.attention, weight: 600, role: 'cacheLabel' });
    leftAlign(cacheRowNote, colX(0) - 0.7, rowY(11) + 0.88, 0.15);
    cacheRowNote.renderOrder = 3;

    const noCacheNote = label(world, 'no cache, fixed state', { height: 0.40, color: theme.ink, weight: 600, role: 'cacheLabel' });
    leftAlign(noCacheNote, colX(NX - 1) + 1.25, rowY(6), 0.1);
    noCacheNote.renderOrder = 3;

    // ---------- 6. Beats 04 & 05: Shared GB Axis & To-Scale Bars (From Zero!) ----------
    const chartGroup = top(new THREE.Group());
    chartGroup.position.set(0, 0, 1.65);

    const chartBgGeo = geo(new THREE.PlaneGeometry(18.6, 7.8));
    const chartBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const chartBg = new THREE.Mesh(chartBgGeo, chartBgMat);
    chartBg.position.set(0.9, 2.75, -0.1);
    chartBg.renderOrder = -10;
    chartGroup.add(chartBg);

    const chartTitle = label(chartGroup, 'KV cache at 100,000 tokens (GB, to scale from zero)', {
      height: 0.36, color: theme.ink, weight: 600, role: 'chartTitle',
    });
    leftAlign(chartTitle, -7.8, 5.85, 0.05);

    const gbAxis = createAxis({
      THREE, parent: chartGroup, materials, theme,
      scale: { type: 'linear', min: 0, max: CHART.maxGb },
      length: CHART.axisLen, orientation: 'x',
      origin: [CHART.originX, CHART.axisY],
      ticks: [0, 5, 10, 15, 20, 25],
      format: (v) => `${v}`,
      title: 'GB at 100,000 tokens',
      tickSize: 0.14, labelHeight: 0.25,
    });
    disposers.push(() => gbAxis.dispose());

    const gbToLen = (gb) => (gb / CHART.maxGb) * CHART.axisLen;

    const barAll64 = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yAll64], length: gbToLen(CHART.all64Gb),
      thickness: CHART.barH, variant: 'outline', token: 'dim',
    });
    const barQ4 = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yQ4], length: gbToLen(CHART.q4Gb),
      thickness: CHART.barH, variant: 'fill', token: 'dim',
    });
    const barQ27 = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yQ27], length: gbToLen(CHART.q27Gb),
      thickness: CHART.barH, variant: 'fill', token: 'attention',
    });
    // True-scale fixed state sliver (~0.151 GB at fp32 -> 0.057 units wide)
    const barSliver = createBar({
      THREE, parent: chartGroup, materials, theme,
      origin: [CHART.originX, CHART.yState], length: gbToLen(CHART.stateGb),
      thickness: CHART.barH * 0.9, variant: 'fill', token: 'ink',
    });
    disposers.push(() => barAll64.dispose(), () => barQ4.dispose(), () => barQ27.dispose(), () => barSliver.dispose());

    // Left bar titles
    const lblAll64 = label(chartGroup, 'if all 64 were attention', { height: 0.30, color: theme.dim, weight: 500, role: 'barLabel' });
    rightAlign(lblAll64, CHART.originX - 0.28, CHART.yAll64, 0.05);
    const lblQ4 = label(chartGroup, 'Qwen3-4B (Series 1)', { height: 0.30, color: theme.dim, weight: 600, role: 'barLabel' });
    rightAlign(lblQ4, CHART.originX - 0.28, CHART.yQ4, 0.05);
    const lblQ27 = label(chartGroup, 'Qwen3.8-27B', { height: 0.32, color: theme.attention, weight: 600, role: 'barLabel' });
    rightAlign(lblQ27, CHART.originX - 0.28, CHART.yQ27, 0.05);
    const lblState = label(chartGroup, 'fixed state', { height: 0.28, color: theme.ink, weight: 500, role: 'barLabel' });
    rightAlign(lblState, CHART.originX - 0.28, CHART.yState, 0.05);

    // Bar end readouts (GB + per-token KB)
    const valAll64 = label(chartGroup, '26.2 GB  (256 KB)', { height: 0.29, color: theme.dim, weight: 500, role: 'barVal' });
    leftAlign(valAll64, CHART.originX + gbToLen(CHART.all64Gb) + 0.24, CHART.yAll64, 0.05);
    // Keep right edge comfortably inside frame (originX + 9.96 = 5.86; + 2.8 = 8.66 < 11.5)
    const valQ4 = label(chartGroup, '14.7 GB  (144 KB)', { height: 0.31, color: theme.ink, weight: 600, role: 'barVal' });
    leftAlign(valQ4, CHART.originX + gbToLen(CHART.q4Gb) + 0.24, CHART.yQ4, 0.05);
    const valQ27 = label(chartGroup, '6.6 GB  (64 KB)', { height: 0.32, color: theme.attention, weight: 600, role: 'barVal' });
    leftAlign(valQ27, CHART.originX + gbToLen(CHART.q27Gb) + 0.24, CHART.yQ27, 0.05);
    const valSliver = label(chartGroup, '37.7 million numbers, fixed (to scale: a sliver)', { height: 0.27, color: theme.ink, weight: 500, role: 'barVal' });
    leftAlign(valSliver, CHART.originX + gbToLen(CHART.stateGb) + 0.26, CHART.yState, 0.05);

    const sizeTag = label(chartGroup, '27 billion parameters against 4 billion', {
      height: 0.33, color: theme.dim, weight: 600, role: 'sizeTag',
    });
    leftAlign(sizeTag, CHART.originX, -0.68, 0.05);

    // Ensure every chart mark/tick/label renders cleanly IN FRONT of chartBg at any angle!
    chartGroup.traverse((o) => {
      if (o !== chartBg) o.renderOrder = 2;
    });

    // ---------- 7. Beat 06: The Trade (Long Arc col 6 -> col 0 on row 4 vs Fading Linear Write on row 6) ----------
    const b6Group = new THREE.Group();
    world.add(b6Group);

    const longArcPts = arcPoints(
      [colX(6), rowY(4) + ARC_Y, ARC_Z],
      [colX(0), rowY(4) + ARC_Y, ARC_Z],
      { lift: 1.35, zLift: 0.75, n: 56 },
    ).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const longArcGeo = geo(new THREE.BufferGeometry().setFromPoints(longArcPts));
    const longArcMat = mat(materials.line('attention'));
    const longArcLine = new THREE.Line(longArcGeo, longArcMat);
    b6Group.add(longArcLine);

    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    const longPktMat = mat(materials.packet(pktTex));
    const longPkt = new THREE.Sprite(longPktMat);
    longPkt.scale.set(1.05, 1.05, 1);
    b6Group.add(longPkt);

    const longArcLbl = label(b6Group, 'attention row 4: direct lookup to col 0', {
      height: 0.36, color: theme.attention, weight: 600, role: 'b6Label',
    });
    longArcLbl.position.set(0, rowY(4) + 1.85, 0.9);
    longArcLbl.renderOrder = 4;

    // Fading write inside linear row 6's bar at col 0
    const fadeBandGeo = geo(new THREE.PlaneGeometry(2.4, STATE_BAR.thickness * 1.4));
    const fadeBandMat = mat(materials.stroke('attention'));
    const fadeBand = new THREE.Mesh(fadeBandGeo, fadeBandMat);
    fadeBand.position.set(colX(0), rowY(6), STATE_BAR.z + 0.06);
    b6Group.add(fadeBand);

    const linFadeLbl = label(b6Group, 'running-memory row: old write fades inside bar', {
      height: 0.34, color: theme.ink, weight: 500, role: 'b6Label',
    });
    leftAlign(linFadeLbl, colX(1) - 0.5, rowY(6) + 0.56, 0.45);
    linFadeLbl.renderOrder = 4;

    // Study note cleanly above bottom caption zone with subtle pill backing so cells never clash
    const studyBgGeo = geo(new THREE.PlaneGeometry(11.4, 1.15));
    const studyBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const studyBg = new THREE.Mesh(studyBgGeo, studyBgMat);
    studyBg.position.set(0, rowY(2) + 0.12, 0.42);
    studyBg.renderOrder = 2;
    b6Group.add(studyBg);
    const studyEdgeGeo = geo(new THREE.EdgesGeometry(studyBgGeo));
    const studyEdgeMat = mat(materials.figureLine('dim'));
    const studyEdge = new THREE.LineSegments(studyEdgeGeo, studyEdgeMat);
    studyEdge.position.set(0, rowY(2) + 0.12, 0.43);
    studyEdge.renderOrder = 3;
    b6Group.add(studyEdge);

    const studyNote1 = label(b6Group, 'study on small models; ratios tested 24 to 1 down to 3 to 1', {
      height: 0.32, color: theme.ink, weight: 500, role: 'studyNote',
    });
    const studyNote2 = label(b6Group, 'nothing denser tested', {
      height: 0.32, color: theme.dim, weight: 600, role: 'studyNote',
    });
    studyNote1.position.set(0, rowY(2) + 0.34, 0.48);
    studyNote2.position.set(0, rowY(2) - 0.12, 0.48);
    studyNote1.renderOrder = 4;
    studyNote2.renderOrder = 4;

    // ---------- 8. Beat 07: KDA 6-Lane Per-Channel Forgetting on Linear Row 2 ----------
    const kdaGroup = new THREE.Group();
    kdaGroup.position.set(0, rowY(KDA.row), STATE_BAR.z + 0.15);
    world.add(kdaGroup);

    const segW = STATE_BAR.length / KDA.segments;
    const laneSegGeo = geo(new THREE.PlaneGeometry(segW * 0.94, KDA.laneThickness));
    const kdaLanes = [];
    for (let l = 0; l < KDA.lanes; l += 1) {
      const targetY = ((KDA.lanes - 1) / 2 - l) * KDA.laneSpacing;
      const laneGrp = new THREE.Group();
      kdaGroup.add(laneGrp);
      const segs = [];
      for (let s = 0; s < KDA.segments; s += 1) {
        const x = STATE_BAR.xMin + (s + 0.5) * segW;
        const sm = mat(materials.figureFill('attention'));
        const mesh = new THREE.Mesh(laneSegGeo, sm);
        mesh.position.set(x, 0, 0);
        laneGrp.add(mesh);
        segs.push({ s, x, mat: sm });
      }
      const rateLbl = label(laneGrp, l === 0 ? 'fast fade' : (l === KDA.lanes - 1 ? 'slow fade' : `ch ${l + 1}`), {
        height: l === 0 || l === KDA.lanes - 1 ? 0.26 : 0.22,
        color: l === 0 || l === KDA.lanes - 1 ? theme.ink : theme.dim,
        weight: l === 0 || l === KDA.lanes - 1 ? 600 : 500, role: 'kdaLane',
      });
      leftAlign(rateLbl, STATE_BAR.xMax + 0.28, 0, 0.1);
      kdaLanes.push({ l, targetY, laneGrp, segs, rateLbl });
    }

    const kdaTag = label(kdaGroup, 'illustrative: 6 channels drawn; real heads have 128', {
      height: 0.32, color: theme.ink, weight: 500, role: 'kdaTag',
    });
    kdaTag.position.set(0, 1.52, 0.42);
    kdaTag.renderOrder = 4;
    const kdaTagBgGeo = geo(new THREE.PlaneGeometry(kdaTag.scale.x + 0.5, kdaTag.scale.y + 0.24));
    const kdaTagBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const kdaTagBg = new THREE.Mesh(kdaTagBgGeo, kdaTagBgMat);
    kdaTagBg.position.set(0, 1.52, 0.38);
    kdaTagBg.renderOrder = 2;
    kdaGroup.add(kdaTagBg);

    // ---------- 9. Beat 08: NoPE Attention Row 8 (Arcs Stay While Position Ticks Fade) ----------
    const nopeGroup = new THREE.Group();
    world.add(nopeGroup);

    const nopeArcMat = mat(materials.line('attention'));
    const nopeArcs = [];
    for (const dst of NOPE.targets) {
      const y0 = rowY(NOPE.row) + ARC_Y;
      const pts = arcPoints([colX(NOPE.src), y0, ARC_Z], [colX(dst), y0, ARC_Z], { n: 36 })
        .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const ln = new THREE.Line(g, nopeArcMat);
      nopeGroup.add(ln);
      nopeArcs.push({ line: ln, totalVerts: pts.length });
    }

    // Small key tabs + crisp position ticks under each key column (0..5) on row 8
    const tickMat = mat(materials.figureLine('flow'));
    const tabMat = mat(materials.figureFill('dim'));
    const tabGeo = geo(new THREE.PlaneGeometry(0.95, 0.18));
    const tickPts = [];
    const posLabels = [];
    for (let c = 0; c < NX; c += 1) {
      const x = colX(c);
      const yTab = rowY(NOPE.row) - CELL.h * 0.5 - 0.16;
      const tab = new THREE.Mesh(tabGeo, tabMat);
      tab.position.set(x, yTab, 0.35);
      nopeGroup.add(tab);
      // 3 crisp vertical position ticks on each key tab
      for (const dx of [-0.28, 0, 0.28]) {
        tickPts.push(new THREE.Vector3(x + dx, yTab - 0.15, 0.4), new THREE.Vector3(x + dx, yTab + 0.15, 0.4));
      }
      const pLbl = label(nopeGroup, `pos ${c + 1}`, { height: 0.22, color: theme.flow, weight: 600, role: 'posTick' });
      pLbl.position.set(x, yTab - 0.28, 0.42);
      posLabels.push(pLbl);
    }
    const tickGeo = geo(new THREE.BufferGeometry().setFromPoints(tickPts));
    const tickLines = new THREE.LineSegments(tickGeo, tickMat);
    nopeGroup.add(tickLines);

    const nopeTag = label(nopeGroup, 'illustrative: position marking removed', {
      height: 0.36, color: theme.ink, weight: 500, role: 'nopeTag',
    });
    nopeTag.position.set(0, rowY(NOPE.row) + 2.05, 0.65);
    nopeTag.renderOrder = 4;
    const nopeTagBgGeo = geo(new THREE.PlaneGeometry(nopeTag.scale.x + 0.55, nopeTag.scale.y + 0.24));
    const nopeTagBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const nopeTagBg = new THREE.Mesh(nopeTagBgGeo, nopeTagBgMat);
    nopeTagBg.position.set(0, rowY(NOPE.row) + 2.05, 0.60);
    nopeTagBg.renderOrder = 2;
    nopeGroup.add(nopeTagBg);

    // ---------- 10. Background Dust ----------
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
      build: () => masterFade(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, cellGlow(now, i, j) + amb[i][j]),
      tokenOpacity: () => rowVisibility(now, 0) * masterFade(now),
      rowLabelOpacity: (j) => 0.9 * rowVisibility(now, j) * masterFade(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid + per-row visibility + row 11 36->64 swap
      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      for (const b of beat1Bundles) b.update(t, amb);
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        const d = rowVisibility(t, rec.row) * mf;
        for (const p of rec.parts) p.mat.opacity *= d;
      }

      const tl = topRowLabels(t);
      lbl36.material.opacity = tl.op36;
      lbl64.material.opacity = tl.op64;

      const ml = modelLabels(t);
      qwenLabel.material.opacity = ml.qwenOp;
      kimiLabelB7.material.opacity = ml.kimiB7;
      kimiLabelB8.material.opacity = ml.kimiB8;
      elisionNote.material.opacity = ml.elisionOp * 0.9;
      keyGroup.visible = ml.keyOp > 0.005;
      keyArcMat.opacity = 0.85 * ml.keyOp;
      keyBarMat.opacity = 0.55 * ml.keyOp;
      keyAttnLbl.material.opacity = ml.keyOp;
      keyMemLbl.material.opacity = ml.keyOp;

      // 2. Beat 01 initial arcs (linear rows drop arcs at 3.6..5.4 s)
      for (const g of beat1ArcGroups) {
        const a = beat1ArcAlpha(t, g.row);
        g.mat.opacity = a * 0.55;
        const vis = a > 0.005;
        for (const ln of g.lines) ln.visible = vis;
      }

      // 3. State bars (strictly fixed thickness, linear rows ONLY)
      for (const sb of stateBars) {
        const st = stateBarState(t, sb.row);
        sb.grp.visible = st.opacity > 0.005;
        sb.grp.position.z = STATE_BAR.z - (1 - st.slide) * 1.4;
        sb.fillMat.opacity = STATE_BAR.baseOpacity * st.opacity;
        sb.edgeMat.opacity = 0.72 * st.opacity;
        for (const cp of sb.colPulses) {
          const p = beat2WritePulse(t, sb.row, cp.col);
          cp.band.visible = p.barGlow > 0.01 && st.opacity > 0.01;
          cp.bandMat.opacity = 0.95 * p.barGlow * st.opacity;
          cp.wMesh.visible = p.write > 0.01 && st.opacity > 0.01;
          cp.wMat.opacity = 0.92 * p.write * st.opacity;
          cp.rMesh.visible = p.read > 0.01 && st.opacity > 0.01;
          cp.rMat.opacity = 0.75 * p.read * st.opacity;
        }
      }
      beat2Note.material.opacity = beat2LabelOpacity(t);

      // 4. Beat 03: Floating 6x6 illustrative state matrix
      const ms = matrixState(t);
      matrixGroup.visible = ms.opacity > 0.005;
      matrixGroup.position.y = MATRIX.worldY - (1 - ms.rise) * 1.1;
      mBackMat.opacity = 0.94 * ms.opacity;
      mInfoBgMat.opacity = 0.92 * ms.opacity;
      mInfoEdgeMat.opacity = 0.45 * ms.opacity;
      mFrameMat.opacity = 0.85 * ms.opacity;
      connMat.opacity = 0.6 * ms.opacity;
      owBox.visible = ms.overwriteFlash > 0.01 && ms.opacity > 0.01;
      owBoxMat.opacity = ms.overwriteFlash * ms.opacity;
      for (const cell of matrixCells) {
        let v = cell.baseVal;
        if (cell.r === MATRIX.overwriteRow) {
          v = cell.baseVal * (1 - ms.overwrite) + cell.newVal * ms.overwrite;
          v = Math.min(1, v + ms.overwriteFlash * 0.55);
        }
        // Decay gate dims ALL sub-cells together
        v *= (1 - 0.52 * ms.decay);
        cell.fMat.opacity = clamp(v, 0.08, 1) * ms.opacity;
        cell.eMat.opacity = 0.42 * ms.opacity;
      }
      mTitle.material.opacity = ms.opacity;
      mKeysLbl.material.opacity = ms.opacity * 0.85;
      mTag1.material.opacity = ms.opacity * 0.92;
      mTag2.material.opacity = ms.opacity * 0.92;
      mNoteOw.material.opacity = ms.noteOverwrite;
      mNoteDec.material.opacity = ms.noteDecay;

      // 5. Beat 04: Cache strips behind FULL attention rows ONLY
      let anyCache = false;
      for (const cc of cacheCols) {
        const st = cacheStripState(t, cc.col);
        const vis = st.opacity > 0.005;
        cc.grp.visible = vis;
        if (vis) anyCache = true;
        cc.kMat.opacity = Math.min(1, (CACHE.kOpacity + 0.15 * st.flash) * st.opacity);
        cc.vMat.opacity = CACHE.vOpacity * st.opacity;
      }
      const b4l = beat4Labels(t);
      cacheGroup.visible = anyCache || b4l.op > 0.005;
      cacheRowNote.material.opacity = b4l.op;
      noCacheNote.material.opacity = b4l.op;

      // 6. Beats 04 & 05: Shared GB comparison chart
      const cs = chartState(t);
      chartGroup.visible = cs.opacity > 0.005;
      chartBg.visible = cs.backdropOp > 0.005;
      chartBgMat.opacity = 0.86 * cs.backdropOp;
      chartTitle.material.opacity = cs.opacity;
      gbAxis.update(t, { opacity: cs.opacity });
      barQ27.update(t, { progress: cs.q27Prog, opacity: cs.opacity });
      barQ4.update(t, { progress: cs.q4Prog, opacity: cs.q4Op });
      barAll64.update(t, { progress: cs.all64Prog, opacity: cs.all64Op });
      barSliver.update(t, { progress: 1, opacity: cs.sliverOp });

      lblQ27.material.opacity = cs.q27LabelOp;
      valQ27.material.opacity = cs.q27LabelOp * cs.q27Prog;
      lblQ4.material.opacity = cs.q4Op;
      valQ4.material.opacity = cs.q4Op * cs.q4Prog;
      lblAll64.material.opacity = cs.all64Op;
      valAll64.material.opacity = cs.all64Op * cs.all64Prog;
      lblState.material.opacity = cs.sliverOp;
      valSliver.material.opacity = cs.sliverOp;
      sizeTag.material.opacity = cs.sizeTagOp;

      // 7. Beat 06: Long attention arc vs fading linear write + study note
      const b6 = beat6State(t);
      b6Group.visible = b6.arcOp > 0.005 || b6.linearOp > 0.005 || b6.studyNoteOp > 0.005;
      longArcLine.visible = b6.arcOp > 0.005;
      longArcMat.opacity = 0.92 * b6.arcOp;
      longArcGeo.setDrawRange(0, Math.max(2, Math.round(longArcPts.length * b6.arcProg)));
      const pIdx = Math.min(longArcPts.length - 1, Math.floor(b6.arcProg * (longArcPts.length - 1)));
      longPkt.visible = b6.arcOp > 0.01 && b6.arcProg > 0.02 && b6.arcProg < 0.98;
      longPkt.position.copy(longArcPts[pIdx]);
      longPktMat.opacity = b6.arcOp;
      longArcLbl.material.opacity = b6.arcOp * b6.arcProg;

      fadeBand.visible = b6.linearOp > 0.005;
      fadeBandMat.opacity = b6.linearStrength * b6.linearOp;
      linFadeLbl.material.opacity = b6.linearOp;
      studyBg.visible = b6.studyNoteOp > 0.005;
      studyBgMat.opacity = 0.88 * b6.studyNoteOp;
      studyEdge.visible = b6.studyNoteOp > 0.005;
      studyEdgeMat.opacity = 0.45 * b6.studyNoteOp;
      studyNote1.material.opacity = b6.studyNoteOp;
      studyNote2.material.opacity = b6.studyNoteOp;

      // 8. Beat 07: KDA 6-lane per-channel forgetting
      const b7 = beat7KdaState(t);
      kdaGroup.visible = b7.opacity > 0.005;
      kdaTag.material.opacity = b7.tagOp;
      kdaTagBg.visible = b7.tagOp > 0.005;
      kdaTagBgMat.opacity = 0.86 * b7.tagOp;
      const writeOriginX = colX(1);
      for (const lane of kdaLanes) {
        lane.laneGrp.position.y = lane.targetY * b7.split;
        lane.rateLbl.material.opacity = b7.opacity * 0.9;
        const rateT = KDA.decayRates[lane.l];
        const rateX = KDA.spatialDecay[lane.l];
        const timeDecay = Math.exp(-b7.writeAge * rateT);
        for (const segItem of lane.segs) {
          // Base dim bar + per-channel decaying write trail flowing rightward from col 1
          const dx = segItem.x - writeOriginX;
          let pulse = 0;
          if (dx >= -0.6 && b7.writeActive > 0.01) {
            const dist = Math.max(0, dx / 10.0);
            pulse = b7.writeActive * Math.exp(-dist * rateX) * (0.28 + 0.72 * timeDecay);
          }
          segItem.mat.opacity = clamp(0.14 + 0.84 * pulse, 0.10, 0.98) * b7.opacity;
        }
      }

      // 9. Beat 08: NoPE (position ticks fade out while attention arcs stay bright!)
      const b8 = beat8NopeState(t);
      nopeGroup.visible = b8.arcOp > 0.005 || b8.tickOp > 0.005;
      nopeArcMat.opacity = 0.88 * b8.arcOp;
      for (const a of nopeArcs) {
        a.line.visible = b8.arcOp > 0.005;
        a.line.geometry.setDrawRange(0, Math.max(2, Math.round(a.totalVerts * b8.arcProg)));
      }
      tickLines.visible = b8.tickOp > 0.005;
      tickMat.opacity = 0.95 * b8.tickOp;
      tabMat.opacity = 0.42 * b8.arcOp;
      for (const pl of posLabels) pl.material.opacity = b8.tickOp;
      nopeTag.material.opacity = b8.tagOp;
      nopeTagBg.visible = b8.tagOp > 0.005;
      nopeTagBgMat.opacity = 0.86 * b8.tagOp;

      // 10. Dust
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
