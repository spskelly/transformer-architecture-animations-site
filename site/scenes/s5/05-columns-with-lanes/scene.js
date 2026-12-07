// S5-05: Columns with lanes (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-05-columns-with-lanes.md cue-for-cue:
//   - Standard 7x12 grid, row labels HIDDEN, attention arcs hidden.
//   - Beat 01: Column 3 ("on") shows one continuous accent residual band rising through all rows.
//   - Beat 02: Column 3 splits into 4 EQUAL-WIDTH lanes (0.38 wide, 0.08 gap), then every column splits;
//              row-5 block reads a weighted blend ("DeepSeek-V4 (2026)", "illustrative weights").
//   - Beat 03: Block writes back to each lane at its own weight; mixing ribbons draw between rows 3..6.
//   - Beat 04: 4x4 shaded balance grid prints "about 1" (NEVER "1.0"!) at row & column edges;
//              upward wave keeps all 4 lanes at steady, similar brightness.
//   - Beat 05: Ribbons & matrix vanish completely (ZERO ribbons between lanes!); model swaps to
//              "Qwen3.8-Flash-Next (2026)"; 4 read lines pass through gate glyphs into an AVERAGE ("avg") node.
//   - Beat 06: 4 write lines spread back through dials in [0, 2] ("0 to 2"); old lanes pass straight up unchanged;
//              wide pull-out to opening shot.

import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, WORLD_Y, GRID_SEED, FOCUS_COL, BLOCK_ROW,
  LANE_COUNT, LANE_W, laneOffsetX, BLOCK,
  MHC_MATRIX, MHC_READ_W, MHC_WRITE_W, GATED_WRITE_SCALARS, MIX_PAIRS, DUST,
  colX, rowY,
  masterFade, cellBuild, gridColDim, tokenOpacity, singleStreamState, beat1RowAdd,
  laneSplit, laneOpacity, steadyDepthWave, blockState, modeLabelsState,
  mhcFlowState, balanceMatrixState, gatedResState, dustMotion,
} from './cues.js';

const WHO = 's5-05-columns-with-lanes';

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

/** Sample a cubic Bezier curve into Vector3 points. */
function cubicPts(THREE, p0, p1, p2, p3, samples = 24) {
  const pts = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    const a = 1 - u;
    pts.push(new THREE.Vector3(
      a * a * a * p0[0] + 3 * a * a * u * p1[0] + 3 * a * u * u * p2[0] + u * u * u * p3[0],
      a * a * a * p0[1] + 3 * a * a * u * p1[1] + 3 * a * u * u * p2[1] + u * u * u * p3[1],
      a * a * a * p0[2] + 3 * a * a * u * p1[2] + 3 * a * u * u * p2[2] + u * u * u * p3[2],
    ));
  }
  return pts;
}

/** Build flat ribbon mesh along polyline points so curves read crisply in both dark and light themes. */
function buildRibbon(THREE, pts, width) {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const h = width / 2;
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const p = pts[i];
    pos.set([
      p.x + nx * h, p.y + ny * h, p.z,
      p.x - nx * h, p.y - ny * h, p.z,
    ], i * 6);
  }
  const idx = [];
  for (let k = 0; k < n - 1; k += 1) {
    const v = k * 2;
    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return { geo: g, segs: n - 1 };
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

    const isLight = theme.name === 'light';
    const baseRibbonW = isLight ? 0.052 : 0.036;

    // ---------- 1. Standard 7x12 Grid (NO row labels per storyboard!) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], cellMode: 'outline', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // ---------- 2. Beat 01: Single Continuous Residual Stream Band on Column 3 ----------
    const streamH = NY - 1 + CELL.h;
    const streamGeo = geo(new THREE.PlaneGeometry(1.72, 1));
    const streamMat = mat(materials.stroke('flow'));
    const streamMesh = new THREE.Mesh(streamGeo, streamMat);
    streamMesh.position.set(colX(FOCUS_COL), 0, CELL.d / 2 + 0.03);
    world.add(streamMesh);

    // Small horizontal addition ticks on each row of column 3 in Beat 01
    const addTickGeo = geo(new THREE.PlaneGeometry(1.78, 0.08));
    const addTicks = [];
    for (let j = 0; j < NY; j += 1) {
      const m = mat(materials.stroke('attention'));
      const mesh = new THREE.Mesh(addTickGeo, m);
      mesh.position.set(colX(FOCUS_COL), rowY(j), CELL.d / 2 + 0.06);
      world.add(mesh);
      addTicks.push({ row: j, mesh, mat: m });
    }

    // ---------- 3. Four Equal-Width Lanes in Every Cell (N6: 0.38 wide, 0.08 gap) ----------
    const laneBoxGeo = geo(new THREE.PlaneGeometry(LANE_W, CELL.h * 0.86));
    const laneEdgeGeo = geo(new THREE.EdgesGeometry(laneBoxGeo));
    const colLanes = [];
    for (let c = 0; c < NX; c += 1) {
      const cx = colX(c);
      const isFocus = c === FOCUS_COL;
      const fillMat = mat(materials.stroke('flow'));
      const edgeMat = mat(materials.figureLine('flow'));
      const rowRecords = [];
      for (let j = 0; j < NY; j += 1) {
        // Focus column gets per-row material so Beat 04 steady wave can highlight all 4 lanes equally!
        const rFillMat = isFocus ? mat(materials.stroke('flow')) : fillMat;
        const rEdgeMat = isFocus ? mat(materials.figureLine('flow')) : edgeMat;
        const meshes = [];
        for (let l = 0; l < LANE_COUNT; l += 1) {
          const g = new THREE.Group();
          g.position.set(cx, rowY(j), CELL.d / 2 + 0.04);
          const fill = new THREE.Mesh(laneBoxGeo, rFillMat);
          const edge = new THREE.LineSegments(laneEdgeGeo, rEdgeMat);
          edge.position.z = 0.01;
          g.add(fill, edge);
          world.add(g);
          meshes.push({ lane: l, grp: g, targetX: cx + laneOffsetX(l) });
        }
        rowRecords.push({ row: j, fillMat: rFillMat, edgeMat: rEdgeMat, meshes });
      }
      colLanes.push({ col: c, isFocus, fillMat, edgeMat, rowRecords });
    }

    // ---------- 4. Row-5 Block Right of Column 3 ----------
    const blockGrp = new THREE.Group();
    blockGrp.position.set(BLOCK.x, BLOCK.y, 0.36);
    world.add(blockGrp);
    const blockBgGeo = geo(new THREE.PlaneGeometry(BLOCK.w, BLOCK.h));
    const blockBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const blockBg = new THREE.Mesh(blockBgGeo, blockBgMat);
    blockBg.renderOrder = 15;
    const blockEdgeMat = mat(materials.figureLine('ink'));
    const blockEdge = new THREE.LineSegments(geo(new THREE.EdgesGeometry(blockBgGeo)), blockEdgeMat);
    blockEdge.position.z = 0.02;
    blockEdge.renderOrder = 16;
    const blockLabel = label(blockGrp, 'block', { height: 0.28, color: theme.ink, weight: 600, role: 'blockLabel' });
    blockLabel.position.set(0, 0, 0.05);
    blockLabel.renderOrder = 17;
    blockGrp.add(blockBg, blockEdge);

    // ---------- 5. Mode Labels (upper-left beside column 3, clear of column 3 & right diagrams) ----------
    const lblMhc = label(world, 'DeepSeek-V4 (2026)', { height: 0.34, color: theme.ink, weight: 600, role: 'modeLabel' });
    const lblGated = label(world, 'Qwen3.8-Flash-Next (2026)', { height: 0.32, color: theme.ink, weight: 600, role: 'modeLabel' });
    const lblIllus = label(world, 'illustrative weights', { height: 0.26, color: theme.dim, weight: 500, role: 'illusTag' });
    lblMhc.position.set(-2.9, BLOCK_ROW + 1.85, 0.6);
    lblGated.position.set(-3.1, BLOCK_ROW + 1.85, 0.6);
    lblIllus.position.set(-2.9, BLOCK_ROW + 1.38, 0.6);
    lblMhc.renderOrder = 16;
    lblGated.renderOrder = 16;
    lblIllus.renderOrder = 16;

    // Subtle bg pill behind mode labels so dimmed columns 1-2 never interfere
    const modeBgW = Math.max(lblMhc.scale.x, lblGated.scale.x) + 0.42;
    const modeBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const modeBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(modeBgW, 1.05)), modeBgMat);
    modeBg.position.set(-3.0, BLOCK_ROW + 1.62, 0.54);
    modeBg.renderOrder = 15;
    world.add(modeBg);

    // ---------- 6. mHC Mode (Beats 02–04): Read Blend, Write Back, and 4x4 Mixing Ribbons ----------
    const mhcReadRibs = [];
    const mhcWriteRibs = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      const lx = colX(FOCUS_COL) + laneOffsetX(l);
      // Inbound read ribbon: lane l below row 5 -> left edge of row-5 block
      const rPts = cubicPts(THREE,
        [lx, BLOCK_ROW - 0.56, 0.34],
        [lx + 0.35, BLOCK_ROW - 0.52, 0.40],
        [BLOCK.x - BLOCK.w / 2 - 0.55, BLOCK_ROW - 0.24 + l * 0.14, 0.40],
        [BLOCK.x - BLOCK.w / 2, BLOCK_ROW - 0.20 + l * 0.12, 0.38],
        24,
      );
      const rRib = buildRibbon(THREE, rPts, baseRibbonW * (0.65 + 0.9 * MHC_READ_W[l]));
      geo(rRib.geo);
      const rMat = mat(materials.stroke('attention'));
      const rMesh = new THREE.Mesh(rRib.geo, rMat);
      world.add(rMesh);
      mhcReadRibs.push({ lane: l, weight: MHC_READ_W[l], rib: rRib, mesh: rMesh, mat: rMat });

      // Outbound write ribbon: top/left edge of row-5 block -> lane l above row 5
      const wPts = cubicPts(THREE,
        [BLOCK.x - BLOCK.w / 2, BLOCK_ROW + 0.20 - (3 - l) * 0.08, 0.38],
        [BLOCK.x - BLOCK.w / 2 - 0.55, BLOCK_ROW + 0.45 + l * 0.06, 0.42],
        [lx + 0.32, BLOCK_ROW + 0.54, 0.42],
        [lx, BLOCK_ROW + 0.58, 0.34],
        24,
      );
      const wRib = buildRibbon(THREE, wPts, baseRibbonW * (0.65 + 0.9 * MHC_WRITE_W[l]));
      geo(wRib.geo);
      const wMat = mat(materials.stroke('flow'));
      const wMesh = new THREE.Mesh(wRib.geo, wMat);
      world.add(wMesh);
      mhcWriteRibs.push({ lane: l, weight: MHC_WRITE_W[l], rib: wRib, mesh: wMesh, mat: wMat });
    }

    // Inter-row 4x4 mixing ribbons between rows 3->4, 4->5, 5->6 inside column 3
    const mixRibbons = [];
    for (const r0 of MIX_PAIRS) {
      const yBot = rowY(r0) + CELL.h * 0.42;
      const yTop = rowY(r0 + 1) - CELL.h * 0.42;
      const yMid = (yBot + yTop) / 2;
      for (let from = 0; from < LANE_COUNT; from += 1) {
        for (let to = 0; to < LANE_COUNT; to += 1) {
          const w = MHC_MATRIX[to][from];
          const x0 = colX(FOCUS_COL) + laneOffsetX(from);
          const x1 = colX(FOCUS_COL) + laneOffsetX(to);
          const z = 0.30 + (from === to ? 0.05 : 0.02);
          const pts = cubicPts(THREE,
            [x0, yBot, z],
            [x0, yMid + 0.04, z + 0.02],
            [x1, yMid - 0.04, z + 0.02],
            [x1, yTop, z],
            18,
          );
          const rib = buildRibbon(THREE, pts, baseRibbonW * (0.45 + 1.55 * w));
          geo(rib.geo);
          const m = mat(materials.stroke(from === to ? 'flow' : 'attention'));
          const mesh = new THREE.Mesh(rib.geo, m);
          world.add(mesh);
          mixRibbons.push({ r0, from, to, weight: w, rib, mesh, mat: m });
        }
      }
    }

    // ---------- 7. Beat 04: 4x4 Shaded Balance Readout (prints "about 1", NEVER "1.0"!) ----------
    const balGrp = new THREE.Group();
    balGrp.position.set(5.05, BLOCK_ROW + 0.05, 0.52);
    world.add(balGrp);

    const cellSz = 0.36;
    const pitchX = 0.64; // wide enough that four "about 1" col-sum labels fit cleanly with zero overlap!
    const pitchY = 0.46;
    const gridW = (LANE_COUNT - 1) * pitchX + cellSz;
    const gridH = (LANE_COUNT - 1) * pitchY + cellSz;
    const matLeft = -gridW / 2 - 0.25;
    const matTop = gridH / 2 + 0.10;

    const balCardW = gridW + 1.55;
    const balCardH = gridH + 1.25;
    const balBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const balBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(balCardW, balCardH)), balBgMat);
    balBg.position.set(0.22, -0.05, -0.04);
    balBg.renderOrder = 20;
    const balEdgeMat = mat(materials.figureLine('dim'));
    const balEdge = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(balCardW, balCardH))), balEdgeMat);
    balEdge.position.set(0.22, -0.05, -0.02);
    balEdge.renderOrder = 21;
    balGrp.add(balBg, balEdge);

    const balTitle = label(balGrp, '4 × 4 mixing weights', { height: 0.22, color: theme.dim, weight: 600, role: 'balTitle' });
    balTitle.position.set(0.22, balCardH / 2 - 0.26, 0.04);
    balTitle.renderOrder = 24;

    const balSquareGeo = geo(new THREE.PlaneGeometry(cellSz, cellSz));
    const balBorderGeo = geo(new THREE.EdgesGeometry(balSquareGeo));
    const balCells = [];
    for (let r = 0; r < LANE_COUNT; r += 1) {
      for (let c = 0; c < LANE_COUNT; c += 1) {
        const w = MHC_MATRIX[r][c];
        const cx = matLeft + cellSz / 2 + c * pitchX;
        const cy = matTop - cellSz / 2 - r * pitchY;
        const fillM = mat(materials.figureFill('attention'));
        const fill = new THREE.Mesh(balSquareGeo, fillM);
        fill.position.set(cx, cy, 0.01);
        fill.renderOrder = 22;
        const brdM = mat(materials.figureLine('dim'));
        const brd = new THREE.LineSegments(balBorderGeo, brdM);
        brd.position.set(cx, cy, 0.02);
        brd.renderOrder = 23;
        balGrp.add(fill, brd);
        balCells.push({ r, c, w, fillM, brdM });
      }
    }

    // Row sums ("about 1" right of each row — NEVER "1.0"!)
    const rowSumLabels = [];
    for (let r = 0; r < LANE_COUNT; r += 1) {
      const cy = matTop - cellSz / 2 - r * pitchY;
      const sp = label(balGrp, 'about 1', { height: 0.17, color: theme.ink, weight: 600, role: 'balSum' });
      sp.position.set(matLeft + gridW + 0.56, cy, 0.04);
      sp.renderOrder = 24;
      rowSumLabels.push(sp);
    }
    // Column sums ("about 1" under each column — NEVER "1.0"!)
    const colSumLabels = [];
    for (let c = 0; c < LANE_COUNT; c += 1) {
      const cx = matLeft + cellSz / 2 + c * pitchX;
      const sp = label(balGrp, 'about 1', { height: 0.16, color: theme.ink, weight: 600, role: 'balSum' });
      sp.position.set(cx, matTop - gridH - 0.24, 0.04);
      sp.renderOrder = 24;
      colSumLabels.push(sp);
    }

    // ---------- 8. Beats 05–06: Gated Residual (NO mixing ribbons! Read gates -> avg, Write dials "0 to 2", straight old lanes!) ----------
    // Straight vertical pass-through rails on the 4 lanes of column 3 (visually proving NO mixing!)
    const railGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 2.2, 0.34),
      new THREE.Vector3(0, 7.8, 0.34),
    ]));
    const straightRails = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      const m = mat(materials.figureLine('flow'));
      const line = new THREE.Line(railGeo, m);
      line.position.x = colX(FOCUS_COL) + laneOffsetX(l);
      world.add(line);
      straightRails.push({ lane: l, line, mat: m });
    }

    // Beat 05: 4 thin read lines -> 4 gate glyphs -> explicit AVERAGE node ("avg") -> row-5 block
    const gateRingGeo = geo(new THREE.RingGeometry(0.08, 0.115, 18));
    const gateSlashGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.075, -0.055, 0.01),
      new THREE.Vector3(0.075, 0.055, 0.01),
    ]));
    const avgNodePos = [BLOCK.x - BLOCK.w / 2 - 0.34, BLOCK_ROW - 0.18, 0.42];
    const avgCircleGeo = geo(new THREE.RingGeometry(0.19, 0.23, 24));
    const avgBgGeo = geo(new THREE.CircleGeometry(0.21, 24));
    const avgBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const avgBg = new THREE.Mesh(avgBgGeo, avgBgMat);
    avgBg.position.set(avgNodePos[0], avgNodePos[1], avgNodePos[2] - 0.01);
    avgBg.renderOrder = 18;
    const avgRingMat = mat(materials.figureFill('ink'));
    const avgRing = new THREE.Mesh(avgCircleGeo, avgRingMat);
    avgRing.position.set(avgNodePos[0], avgNodePos[1], avgNodePos[2] + 0.01);
    avgRing.renderOrder = 19;
    const avgLabel = label(world, 'avg', { height: 0.17, color: theme.ink, weight: 600, role: 'avgLabel' });
    avgLabel.position.set(avgNodePos[0], avgNodePos[1], avgNodePos[2] + 0.03);
    avgLabel.renderOrder = 20;
    world.add(avgBg, avgRing);

    const avgToBlockPts = [
      new THREE.Vector3(avgNodePos[0] + 0.21, avgNodePos[1], avgNodePos[2]),
      new THREE.Vector3(BLOCK.x - BLOCK.w / 2, avgNodePos[1], avgNodePos[2]),
    ];
    const avgToBlockMat = mat(materials.figureLine('ink'));
    const avgToBlockLine = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(avgToBlockPts)), avgToBlockMat);
    world.add(avgToBlockLine);

    const gatedReads = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      const lx = colX(FOCUS_COL) + laneOffsetX(l);
      const yOff = BLOCK_ROW - 0.72 + l * 0.22;
      const gx = 1.02;
      const pts = [
        new THREE.Vector3(lx, yOff, 0.38),
        new THREE.Vector3(gx, yOff, 0.40),
        new THREE.Vector3(avgNodePos[0] - 0.20, avgNodePos[1], 0.41),
      ];
      const rib = buildRibbon(THREE, pts, baseRibbonW * 0.72);
      geo(rib.geo);
      const lineMat = mat(materials.stroke('attention'));
      const lineMesh = new THREE.Mesh(rib.geo, lineMat);
      world.add(lineMesh);

      const gGrp = new THREE.Group();
      gGrp.position.set(gx, yOff, 0.44);
      const gBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const gBg = new THREE.Mesh(geo(new THREE.CircleGeometry(0.11, 16)), gBgMat);
      gBg.renderOrder = 18;
      const gRingMat = mat(materials.figureFill('ink'));
      const gRing = new THREE.Mesh(gateRingGeo, gRingMat);
      gRing.position.z = 0.01;
      gRing.renderOrder = 19;
      const gSlashMat = mat(materials.figureLine('ink'));
      const gSlash = new THREE.Line(gateSlashGeo, gSlashMat);
      gSlash.position.z = 0.02;
      gSlash.renderOrder = 20;
      gGrp.add(gBg, gRing, gSlash);
      world.add(gGrp);

      gatedReads.push({ lane: l, rib, lineMesh, lineMat, gGrp, gBgMat, gRingMat, gSlashMat });
    }

    // Beat 06: 4 write lines from block back to 4 lanes, each with a scalar dial in [0, 2] ("0 to 2")
    const dialArcPts = [];
    for (let s = 0; s <= 18; s += 1) {
      // Semicircle gauge from left (0) over top (1) to right (2): angle PI -> 0
      const ang = Math.PI - (s / 18) * Math.PI;
      dialArcPts.push(new THREE.Vector3(Math.cos(ang) * 0.14, Math.sin(ang) * 0.14 - 0.04, 0.01));
    }
    const dialArcGeo = geo(new THREE.BufferGeometry().setFromPoints(dialArcPts));
    const addPlusGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.07, 0, 0), new THREE.Vector3(0.07, 0, 0),
      new THREE.Vector3(0, -0.07, 0), new THREE.Vector3(0, 0.07, 0),
    ]));

    const gatedWrites = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      const lx = colX(FOCUS_COL) + laneOffsetX(l);
      const yOff = BLOCK_ROW + 0.44 + l * 0.26;
      const dx = 1.24;
      const pts = [
        new THREE.Vector3(BLOCK.x - BLOCK.w / 2, BLOCK_ROW + 0.18, 0.40),
        new THREE.Vector3(dx, yOff, 0.42),
        new THREE.Vector3(lx, yOff, 0.40),
      ];
      const rib = buildRibbon(THREE, pts, baseRibbonW * 0.78);
      geo(rib.geo);
      const lineMat = mat(materials.stroke('flow'));
      const lineMesh = new THREE.Mesh(rib.geo, lineMat);
      world.add(lineMesh);

      // Write dial gauge (angle maps scalar 0..2 cleanly onto PI..0)
      const val = GATED_WRITE_SCALARS[l];
      const ang = Math.PI - (val / 2) * Math.PI;
      const dGrp = new THREE.Group();
      dGrp.position.set(dx, yOff, 0.46);
      const dBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const dBg = new THREE.Mesh(geo(new THREE.CircleGeometry(0.19, 18)), dBgMat);
      dBg.renderOrder = 18;
      const dArcMat = mat(materials.figureLine('ink'));
      const dArc = new THREE.Line(dialArcGeo, dArcMat);
      dArc.renderOrder = 19;
      const needleGeo = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.04, 0.02),
        new THREE.Vector3(Math.cos(ang) * 0.135, Math.sin(ang) * 0.135 - 0.04, 0.02),
      ]));
      const dNeedleMat = mat(materials.figureLine('attention'));
      const dNeedle = new THREE.Line(needleGeo, dNeedleMat);
      dNeedle.renderOrder = 20;
      dGrp.add(dBg, dArc, dNeedle);
      world.add(dGrp);

      // Small '+' junction where dialed write adds back to unchanged lane
      const pMat = mat(materials.figureLine('ink'));
      const plus = new THREE.LineSegments(addPlusGeo, pMat);
      plus.position.set(lx, yOff, 0.44);
      world.add(plus);

      gatedWrites.push({ lane: l, rib, lineMesh, lineMat, dGrp, dBgMat, dArcMat, dNeedleMat, plus, pMat });
    }

    // Clear ink label "0 to 2" right beside the write dials + subtle "old lanes unchanged" note
    const dialRangeLbl = label(world, '0 to 2', { height: 0.29, color: theme.ink, weight: 600, role: 'dialLabel' });
    dialRangeLbl.position.set(2.35, BLOCK_ROW + 1.25, 0.56);
    dialRangeLbl.renderOrder = 22;
    const dialRangeBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const dialRangeBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(dialRangeLbl.scale.x + 0.30, dialRangeLbl.scale.y + 0.16)), dialRangeBgMat);
    dialRangeBg.position.set(dialRangeLbl.position.x, dialRangeLbl.position.y, 0.52);
    dialRangeBg.renderOrder = 20;
    world.add(dialRangeBg);

    const unchangedLbl = label(world, 'old lanes unchanged', { height: 0.26, color: theme.ink, weight: 500, role: 'unchangedNote' });
    unchangedLbl.position.set(-2.9, BLOCK_ROW - 0.65, 0.56);
    unchangedLbl.renderOrder = 22;
    const unchangedBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const unchangedBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(unchangedLbl.scale.x + 0.30, unchangedLbl.scale.y + 0.16)), unchangedBgMat);
    unchangedBg.position.set(unchangedLbl.position.x, unchangedLbl.position.y, 0.52);
    unchangedBg.renderOrder = 20;
    world.add(unchangedBg);

    // Beat 06 straight-up unchanged lane pulses
    const passBarGeo = geo(new THREE.PlaneGeometry(LANE_W * 0.78, 0.52));
    const passBars = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      const m = mat(materials.stroke('attention'));
      const mesh = new THREE.Mesh(passBarGeo, m);
      mesh.position.set(colX(FOCUS_COL) + laneOffsetX(l), BLOCK_ROW, 0.40);
      world.add(mesh);
      passBars.push({ mesh, mat: m });
    }

    // ---------- 9. Background Dust ----------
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
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => gridColDim(now, i),
      glow: (i, j) => (i === FOCUS_COL ? beat1RowAdd(now, j) * 0.45 : 0),
      tokenOpacity: (i) => tokenOpacity(now, i),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid
      grid.update(t, gridState);

      // 2. Beat 01 single continuous stream band
      const ss = singleStreamState(t);
      const h = Math.max(0.01, streamH * ss.rise);
      streamMesh.visible = ss.opacity > 0.005 && ss.rise > 0.005;
      streamMesh.scale.y = h;
      streamMesh.position.y = -CELL.h / 2 + h / 2;
      streamMat.opacity = (isLight ? 0.52 : 0.44) * ss.opacity;

      for (const tk of addTicks) {
        const a = beat1RowAdd(t, tk.row);
        tk.mesh.visible = a > 0.01;
        tk.mat.opacity = 0.85 * a;
      }

      // 3. 4 Equal-Width Lanes across all columns
      for (const cl of colLanes) {
        const sp = laneSplit(t, cl.col);
        const op = laneOpacity(t, cl.col);
        const cx = colX(cl.col);
        const vis = op > 0.005;
        if (!cl.isFocus) {
          cl.fillMat.opacity = (isLight ? 0.34 : 0.28) * op;
          cl.edgeMat.opacity = 0.72 * op;
        }
        for (const rr of cl.rowRecords) {
          if (cl.isFocus) {
            const wave = steadyDepthWave(t, rr.row);
            cl.fillMat.opacity = 0; // unused for focus
            rr.fillMat.opacity = Math.min(1, ((isLight ? 0.42 : 0.34) + 0.48 * wave) * op);
            rr.edgeMat.opacity = Math.min(1, (0.85 + 0.15 * wave) * op);
          }
          for (const m of rr.meshes) {
            m.grp.visible = vis;
            m.grp.position.x = cx + (m.targetX - cx) * sp;
          }
        }
      }

      // 4. Row-5 block
      const bs = blockState(t);
      blockGrp.visible = bs.opacity > 0.005;
      blockBgMat.opacity = (isLight ? 0.94 : 0.88) * bs.opacity;
      blockEdgeMat.opacity = 0.92 * bs.opacity;
      blockLabel.material.opacity = bs.opacity;

      // 5. Mode labels
      const ml = modeLabelsState(t);
      lblMhc.material.opacity = ml.mhcOpacity;
      lblGated.material.opacity = ml.gatedOpacity;
      lblIllus.material.opacity = ml.illusOpacity;
      const modeAny = Math.max(ml.mhcOpacity, ml.gatedOpacity, ml.illusOpacity);
      modeBg.visible = modeAny > 0.01;
      modeBgMat.opacity = (isLight ? 0.90 : 0.84) * modeAny;

      // 6. mHC read, write, and mixing ribbons (ZERO in Beats 05–06!)
      const mhc = mhcFlowState(t);
      for (const rItem of mhcReadRibs) {
        const vis = mhc.readOpacity > 0.005 && mhc.readProgress > 0.005;
        rItem.mesh.visible = vis;
        rItem.rib.geo.setDrawRange(0, Math.floor(mhc.readProgress * rItem.rib.segs) * 6);
        rItem.mat.opacity = (0.28 + 0.68 * rItem.weight) * mhc.readOpacity;
      }
      for (const wItem of mhcWriteRibs) {
        const vis = mhc.writeOpacity > 0.005 && mhc.writeProgress > 0.005;
        wItem.mesh.visible = vis;
        wItem.rib.geo.setDrawRange(0, Math.floor(mhc.writeProgress * wItem.rib.segs) * 6);
        wItem.mat.opacity = (0.28 + 0.68 * wItem.weight) * mhc.writeOpacity;
      }
      for (const mr of mixRibbons) {
        const vis = mhc.mixOpacity > 0.005 && mhc.mixProgress > 0.005;
        mr.mesh.visible = vis;
        mr.rib.geo.setDrawRange(0, Math.floor(mhc.mixProgress * mr.rib.segs) * 6);
        mr.mat.opacity = (0.14 + 0.82 * mr.weight) * mhc.mixOpacity;
      }

      // 7. Beat 04: 4x4 balance readout ("about 1")
      const bm = balanceMatrixState(t);
      balGrp.visible = bm.cardOpacity > 0.005;
      balBgMat.opacity = (isLight ? 0.95 : 0.90) * bm.cardOpacity;
      balEdgeMat.opacity = 0.72 * bm.cardOpacity;
      balTitle.material.opacity = bm.cardOpacity;
      for (const bc of balCells) {
        bc.fillM.opacity = (0.15 + 0.85 * (bc.w / 0.6)) * bm.cardOpacity;
        bc.brdM.opacity = 0.48 * bm.cardOpacity;
      }
      rowSumLabels.forEach((sp, idx) => { sp.material.opacity = bm.rowSumOpacity(idx); });
      colSumLabels.forEach((sp, idx) => { sp.material.opacity = bm.colSumOpacity(idx); });

      // 8. Beats 05–06: Gated Residual (NO ribbons between lanes!)
      const gr = gatedResState(t);
      for (const sr of straightRails) {
        sr.line.visible = gr.straightOpacity > 0.005;
        sr.mat.opacity = 0.55 * gr.straightOpacity;
      }
      for (const rd of gatedReads) {
        const vis = gr.readOpacity > 0.005 && gr.readProgress > 0.005;
        rd.lineMesh.visible = vis;
        rd.rib.geo.setDrawRange(0, Math.floor(gr.readProgress * rd.rib.segs) * 6);
        rd.lineMat.opacity = (isLight ? 0.88 : 0.76) * gr.readOpacity;
        rd.gGrp.visible = gr.gateOpacity > 0.005;
        rd.gBgMat.opacity = 0.94 * gr.gateOpacity;
        rd.gRingMat.opacity = gr.gateOpacity;
        rd.gSlashMat.opacity = gr.gateOpacity;
      }
      avgBg.visible = gr.avgOpacity > 0.005;
      avgBgMat.opacity = 0.95 * gr.avgOpacity;
      avgRing.visible = gr.avgOpacity > 0.005;
      avgRingMat.opacity = gr.avgOpacity;
      avgLabel.material.opacity = gr.avgOpacity;
      avgToBlockLine.visible = gr.avgOpacity > 0.005;
      avgToBlockMat.opacity = gr.avgOpacity;

      for (const wr of gatedWrites) {
        const vis = gr.writeOpacity > 0.005 && gr.writeProgress > 0.005;
        wr.lineMesh.visible = vis;
        wr.rib.geo.setDrawRange(0, Math.floor(gr.writeProgress * wr.rib.segs) * 6);
        wr.lineMat.opacity = (isLight ? 0.90 : 0.78) * gr.writeOpacity;
        wr.dGrp.visible = gr.dialOpacity > 0.005;
        wr.dBgMat.opacity = 0.95 * gr.dialOpacity;
        wr.dArcMat.opacity = gr.dialOpacity;
        wr.dNeedleMat.opacity = gr.dialOpacity;
        wr.plus.visible = gr.writeProgress > 0.92 && gr.writeOpacity > 0.01;
        wr.pMat.opacity = gr.writeOpacity;
      }

      dialRangeLbl.material.opacity = gr.dialLabelOpacity;
      dialRangeBg.visible = gr.dialLabelOpacity > 0.01;
      dialRangeBgMat.opacity = 0.90 * gr.dialLabelOpacity;

      unchangedLbl.material.opacity = gr.unchangedNoteOpacity;
      unchangedBg.visible = gr.unchangedNoteOpacity > 0.01;
      unchangedBgMat.opacity = 0.90 * gr.unchangedNoteOpacity;

      for (const pb of passBars) {
        pb.mesh.visible = gr.passActive && gr.passOpacity > 0.005;
        pb.mesh.position.y = gr.passY;
        pb.mat.opacity = 0.78 * gr.passOpacity;
      }

      // 9. Dust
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
