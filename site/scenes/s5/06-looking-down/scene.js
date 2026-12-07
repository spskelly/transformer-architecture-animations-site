// S5-06: Looking back down the column (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-06-looking-down.md cue-for-cue:
//   - Standard 7x12 grid (emb, 1..3, …, 93), dimmed except column 3 ("on").
//   - Persistent muted tag "rows drawn are a few of 93 layers" (Beats 01–06).
//   - Beat 01: Column 3 builds upward; equal-slice plain sum bar thickens by strictly equal slices + "1 1 1 1" marks.
//   - Beat 02: Downward depth arcs (N9) of visibly varying thickness inside column 3 + persistent
//              "illustrative: weights are learned; up to 9 sources" (held Beats 02–06).
//   - Beat 03: Faint sideways attention bundle ("across words") rotates 90 degrees into vertical depth arcs ("down the column").
//   - Beat 04: "12 layers" brackets (NEVER "12 sublayers") with block-sum nodes; depth arcs re-aim strictly to embedding,
//              block-sum nodes, and current running sum + "up to 9 sources" counter.
//   - Beat 05: Close on upper row 8; two query marks ("attention step", "neuron step") fire their own depth arcs in turn +
//              "187 queries in the model".
//   - Beat 06: Whole column + attributed paper readouts "paper: under 4 percent, training" and
//              "paper: under 2 percent, inference latency".

import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_SCALE, WORLD_Y, GRID_SEED, FOCUS_COL, HERO_ROW, PIVOT_ROW,
  SUM_SLICES, SUM_SLICE_W, SUM_SLICE_GAP, FULL_DEPTH_ARCS, BLOCK_ARC_SOURCES, BLOCK_BRACKETS,
  ATTN_QUERY_ARCS, MLP_QUERY_ARCS, DUST,
  colX, rowY, worldX, worldY,
  masterFade, cellBuild, colDim, tokenOpacity, rowLabelOpacity,
  plainSumState, persistentTagsState, fullDepthArcsState, rotateBeat3State,
  blockModeState, beat5QueriesState, beat6CostState, dustMotion,
} from './cues.js';

const WHO = 's5-06-looking-down';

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

function packetPixels(style) {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  const mid = (n - 1) / 2;
  const isDot = style === 'dot';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const d = Math.hypot((x - mid) / mid, (y - mid) / mid);
      const a = isDot
        ? (d < 0.5 ? 1 : Math.max(0, 1 - (d - 0.5) / 0.22))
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

/** Quadratic depth arc bowing leftward (-x) and forward (+z) from (x0, y0) down to (x1, y1). */
function depthArcPts(THREE, from, to, bowX, zLift = 0.42, samples = 32) {
  const pts = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    const w = 4 * u * (1 - u);
    pts.push(new THREE.Vector3(
      from[0] * (1 - u) + to[0] * u - w * bowX,
      from[1] * (1 - u) + to[1] * u,
      from[2] * (1 - u) + to[2] * u + w * zLift,
    ));
  }
  return pts;
}

/** Flat ribbon geometry along polyline points with explicit per-arc thickness. */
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

function samplePts(pts, u) {
  const f = Math.max(0, Math.min(1, u)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const r = f - i;
  return new pts[0].constructor(
    pts[i].x + (pts[i + 1].x - pts[i].x) * r,
    pts[i].y + (pts[i + 1].y - pts[i].y) * r,
    pts[i].z + (pts[i + 1].z - pts[i].z) * r,
  );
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
    const leftAlign = (sp, xLeft, y, z = 0) => { sp.position.set(xLeft + sp.scale.x / 2, y, z); };

    const isLight = theme.name === 'light';
    const col3X = worldX(colX(FOCUS_COL)); // 0
    const col3HalfW = (CELL.w * WORLD_SCALE) / 2; // 0.648
    const heroY = worldY(HERO_ROW);
    const pivotY = worldY(PIVOT_ROW);

    // Helper: framed ink card with crisp bg backing
    function makeCard(parent, text, { x, y, z = 1.2, height = 0.30, color = theme.ink, padX = 0.28, padY = 0.16, align = 'left' }) {
      const grp = new THREE.Group();
      parent.add(grp);
      const sp = label(grp, text, { height, color, weight: 600, role: 'cardText' });
      const w = sp.scale.x + padX * 2;
      const h = sp.scale.y + padY * 2;
      grp.position.set(align === 'left' ? x + w / 2 : x, y, z);
      sp.position.set(0, 0, 0.04);
      sp.renderOrder = 22;
      const bgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const bg = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, h)), bgMat);
      bg.renderOrder = 20;
      const borderMat = mat(materials.figureLine('dim'));
      const border = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h))), borderMat);
      border.position.z = 0.02;
      border.renderOrder = 21;
      grp.add(bg, border);
      return {
        grp,
        setOpacity(a) {
          grp.visible = a > 0.005;
          bgMat.opacity = (isLight ? 0.95 : 0.88) * a;
          borderMat.opacity = 0.72 * a;
          sp.material.opacity = a;
        },
      };
    }

    // ---------- 1. Standard 7x12 Grid (uniformly scaled 0.72 so emb..93 fits cleanly above bottom 35%) ----------
    const gridWorld = top(new THREE.Group());
    gridWorld.position.y = WORLD_Y;
    gridWorld.scale.setScalar(WORLD_SCALE);

    const grid = createGrid({
      THREE, parent: gridWorld, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    // ---------- 2. Persistent Top-Left Muted Tags (Beats 01–06 & Beats 02–06) ----------
    const tagsGrp = top(new THREE.Group());
    const rowsTag = label(tagsGrp, 'rows drawn are a few of 93 layers', { height: 0.26, color: theme.dim, weight: 500, role: 'rowsTag' });
    const illusTag = label(tagsGrp, 'illustrative: weights are learned; up to 9 sources', { height: 0.25, color: theme.dim, weight: 500, role: 'illusTag' });
    leftAlign(rowsTag, -7.85, 3.84, 0.88);
    leftAlign(illusTag, -7.85, 3.44, 0.88);
    rowsTag.renderOrder = 22;
    illusTag.renderOrder = 22;

    const tagBgW = Math.max(rowsTag.scale.x, illusTag.scale.x) + 0.34;
    const tagBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const tagBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(tagBgW, 0.86)), tagBgMat);
    tagBg.position.set(-7.85 + tagBgW / 2 - 0.14, 3.64, 0.82);
    tagBg.renderOrder = 20;
    tagsGrp.add(tagBg);

    // ---------- 3. Beat 01: Plain Sum Equal-Slice Bar + "1 1 1 1" Marks ----------
    const sumGrp = top(new THREE.Group());
    const sumBaseX = col3X + col3HalfW + 0.42;
    const sumBotY = worldY(0) + 0.24;
    const sumTopY = worldY(HERO_ROW) + 0.14;
    const sumBarH = sumTopY - sumBotY;
    const sliceGeo = geo(new THREE.PlaneGeometry(SUM_SLICE_W, 1));
    const sliceEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(SUM_SLICE_W, sumBarH)));

    const sumSlices = [];
    const oneMarks = [];
    for (let s = 0; s < SUM_SLICES; s += 1) {
      const sx = sumBaseX + s * (SUM_SLICE_W + SUM_SLICE_GAP) + SUM_SLICE_W / 2;
      const fMat = mat(materials.stroke('flow'));
      const mesh = new THREE.Mesh(sliceGeo, fMat);
      mesh.position.set(sx, sumBotY, 0.40);
      const eMat = mat(materials.figureLine('flow'));
      const edge = new THREE.LineSegments(sliceEdgeGeo, eMat);
      edge.position.set(sx, sumBotY + sumBarH / 2, 0.42);
      sumGrp.add(mesh, edge);
      sumSlices.push({ mesh, fMat, edge, eMat });

      const mSp = label(sumGrp, '1', { height: 0.29, color: theme.ink, weight: 600, role: 'weightMark' });
      mSp.position.set(sx, sumBotY - 0.30, 0.48);
      mSp.renderOrder = 22;
      oneMarks.push(mSp);
    }

    const sumTitle = label(sumGrp, 'plain sum', { height: 0.27, color: theme.dim, weight: 600, role: 'sumLabel' });
    sumTitle.position.set(sumBaseX + (SUM_SLICES * (SUM_SLICE_W + SUM_SLICE_GAP)) / 2 - 0.02, sumTopY + 0.34, 0.45);

    // ---------- 4. Beat 02: Varying-Thickness Downward Depth Arcs inside Column 3 ----------
    const fullDepthArcs = FULL_DEPTH_ARCS.map((cfg) => {
      const pts = depthArcPts(THREE,
        [col3X - col3HalfW * 0.52, heroY, 0.56],
        [col3X - col3HalfW * 0.52, worldY(cfg.targetRow), 0.56],
        cfg.bow, 0.44, 34,
      );
      const rib = buildRibbon(THREE, pts, cfg.width);
      geo(rib.geo);
      const m = mat(materials.stroke('attention'));
      const mesh = top(new THREE.Mesh(rib.geo, m));
      const pMat = mat(materials.packet(pktTex));
      const pkt = top(new THREE.Sprite(pMat));
      pkt.scale.set(0.42 + cfg.width * 1.6, 0.42 + cfg.width * 1.6, 1);
      return { cfg, pts, rib, mesh, mat: m, pkt, pMat };
    });

    // ---------- 5. Beat 03: Faint Sideways Attention Bundle Rotating 90 Degrees into Vertical Depth Arcs ----------
    const sideSpecs = [
      { dist: 1.584, width: 0.068, lift: 0.62 },
      { dist: 3.168, width: 0.125, lift: 1.05 },
      { dist: 4.752, width: 0.095, lift: 1.48 },
    ];
    const sideGhostGrp = top(new THREE.Group());
    sideGhostGrp.position.set(col3X, pivotY, 0.62);
    const sideRotGrp = top(new THREE.Group());
    sideRotGrp.position.set(col3X, pivotY, 0.66);

    const sideGhostArcs = [];
    const sideRotArcs = [];
    for (const sp of sideSpecs) {
      // Horizontal arc leftward from (0, 0) to (-dist, 0), bowing UP (+y)
      // When rotated +PI/2 around Z, (-dist, 0) maps to (0, -dist) DOWN the column, and (+y) bow maps to (-x) LEFT bow!
      const pts = [];
      const n = 32;
      for (let i = 0; i <= n; i += 1) {
        const u = i / n;
        const w = 4 * u * (1 - u);
        pts.push(new THREE.Vector3(-sp.dist * u, w * sp.lift, w * 0.36));
      }
      const gRib = buildRibbon(THREE, pts, sp.width * 0.85);
      geo(gRib.geo);
      const gMat = mat(materials.stroke('attention'));
      const gMesh = new THREE.Mesh(gRib.geo, gMat);
      sideGhostGrp.add(gMesh);
      sideGhostArcs.push({ rib: gRib, mesh: gMesh, mat: gMat });

      const rRib = buildRibbon(THREE, pts, sp.width);
      geo(rRib.geo);
      const rMat = mat(materials.stroke('attention'));
      const rMesh = new THREE.Mesh(rRib.geo, rMat);
      sideRotGrp.add(rMesh);
      sideRotArcs.push({ rib: rRib, mesh: rMesh, mat: rMat });
    }

    const acrossLbl = label(root, 'across words', { height: 0.28, color: theme.ink, weight: 600, role: 'rotLabel' });
    acrossLbl.position.set(-2.35, pivotY + 1.18, 1.05);
    acrossLbl.renderOrder = 22;
    const acrossBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const acrossBg = top(new THREE.Mesh(geo(new THREE.PlaneGeometry(acrossLbl.scale.x + 0.30, acrossLbl.scale.y + 0.14)), acrossBgMat));
    acrossBg.position.set(acrossLbl.position.x, acrossLbl.position.y, 1.00);
    acrossBg.renderOrder = 20;

    const downLbl = label(root, 'down the column', { height: 0.30, color: theme.ink, weight: 600, role: 'rotLabel' });
    downLbl.position.set(-3.1, pivotY - 2.35, 1.05);
    downLbl.renderOrder = 22;
    const downBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const downBg = top(new THREE.Mesh(geo(new THREE.PlaneGeometry(downLbl.scale.x + 0.30, downLbl.scale.y + 0.14)), downBgMat));
    downBg.position.set(downLbl.position.x, downLbl.position.y, 1.00);
    downBg.renderOrder = 20;

    // ---------- 6. Beat 04–06: "12 layers" Brackets, Block-Sum Nodes, Re-aimed Block Arcs, "up to 9 sources" ----------
    const bracketX = col3X + col3HalfW + 0.24;
    const brackets = BLOCK_BRACKETS.map((b) => {
      const y0 = worldY(b.fromRow) - 0.16;
      const y1 = worldY(b.toRow) + 0.16;
      const pts = [
        new THREE.Vector3(bracketX, y0, 0.55),
        new THREE.Vector3(bracketX + 0.24, y0, 0.55),
        new THREE.Vector3(bracketX + 0.24, y1, 0.55),
        new THREE.Vector3(bracketX, y1, 0.55),
      ];
      const lineGeo = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const lineMat = mat(materials.figureLine('dim'));
      const line = top(new THREE.Line(lineGeo, lineMat));
      line.renderOrder = 19;
      const lbl = label(root, b.label, { height: 0.25, color: theme.ink, weight: 600, role: 'bracketLabel' });
      leftAlign(lbl, bracketX + 0.42, (y0 + y1) / 2, 0.68);
      lbl.renderOrder = 22;
      const lblBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const lblBg = top(new THREE.Mesh(geo(new THREE.PlaneGeometry(lbl.scale.x + 0.22, lbl.scale.y + 0.12)), lblBgMat));
      lblBg.position.set(lbl.position.x, lbl.position.y, 0.64);
      lblBg.renderOrder = 20;
      return { line, lineMat, lbl, lblBg, lblBgMat };
    });

    // Landing source nodes (emb row 0, block-1 sum row 3, block-2 sum row 6, current running sum row 7)
    const nodeOuterGeo = geo(new THREE.RingGeometry(0.11, 0.17, 24));
    const nodeInnerGeo = geo(new THREE.CircleGeometry(0.11, 24));
    const sourceNodes = BLOCK_ARC_SOURCES.map((src) => {
      const g = top(new THREE.Group());
      g.position.set(col3X - col3HalfW * 0.52, worldY(src.targetRow), 0.72);
      const inMat = mat(materials.figureFill(src.kind === 'emb' ? 'ink' : 'flow'));
      const outMat = mat(materials.figureFill('attention'));
      g.add(new THREE.Mesh(nodeInnerGeo, inMat), new THREE.Mesh(nodeOuterGeo, outMat));
      return { src, grp: g, inMat, outMat };
    });

    // Re-aimed Beat 04 depth arcs landing STRICTLY on the 4 source nodes (never on individual rows 1, 2, 4, 5!)
    const blockArcs = BLOCK_ARC_SOURCES.map((src) => {
      const pts = depthArcPts(THREE,
        [col3X - col3HalfW * 0.52, heroY, 0.60],
        [col3X - col3HalfW * 0.52, worldY(src.targetRow), 0.60],
        src.bow, 0.46, 34,
      );
      const rib = buildRibbon(THREE, pts, src.width);
      geo(rib.geo);
      const m = mat(materials.stroke('attention'));
      const mesh = top(new THREE.Mesh(rib.geo, m));
      const pMat = mat(materials.packet(pktTex));
      const pkt = top(new THREE.Sprite(pMat));
      pkt.scale.set(0.45 + src.width * 1.6, 0.45 + src.width * 1.6, 1);
      return { src, pts, rib, mesh, mat: m, pkt, pMat };
    });

    const sourcesCounter = makeCard(root, 'up to 9 sources', {
      x: col3X + col3HalfW + 0.52, y: worldY(HERO_ROW) - 0.10, z: 1.15, height: 0.30,
    });

    // ---------- 7. Beat 05: Two Query Marks on HERO_ROW ("attention step", "neuron step") + "187 queries in the model" ----------
    const qBadgeBgGeo = geo(new THREE.CircleGeometry(0.21, 24));
    const qBadgeRingGeo = geo(new THREE.RingGeometry(0.18, 0.23, 24));

    function makeQueryMark(xPos, stepText, labelOffset) {
      const grp = top(new THREE.Group());
      grp.position.set(xPos, heroY, 0.85);
      const bgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const ringMat = mat(materials.figureFill('attention'));
      const qTxt = label(grp, '?', { height: 0.24, color: theme.attention, weight: 700, role: 'queryMark' });
      qTxt.position.set(0, 0, 0.04);
      qTxt.renderOrder = 24;
      const bg = new THREE.Mesh(qBadgeBgGeo, bgMat);
      bg.renderOrder = 22;
      const ring = new THREE.Mesh(qBadgeRingGeo, ringMat);
      ring.position.z = 0.02;
      ring.renderOrder = 23;
      grp.add(bg, ring);

      const stepLbl = label(root, stepText, { height: 0.27, color: theme.ink, weight: 600, role: 'stepLabel' });
      stepLbl.position.set(xPos + labelOffset[0], heroY + labelOffset[1], 1.05);
      stepLbl.renderOrder = 22;
      const stepBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const stepBg = top(new THREE.Mesh(geo(new THREE.PlaneGeometry(stepLbl.scale.x + 0.24, stepLbl.scale.y + 0.12)), stepBgMat));
      stepBg.position.set(stepLbl.position.x, stepLbl.position.y, 1.00);
      stepBg.renderOrder = 20;
      return { grp, bgMat, ringMat, qTxt, stepLbl, stepBg, stepBgMat };
    }

    const q1 = makeQueryMark(col3X - 0.34, 'attention step', [-1.25, 0.56]);
    const q2 = makeQueryMark(col3X + 0.34, 'neuron step', [+1.20, 0.56]);

    const q1Arcs = ATTN_QUERY_ARCS.map((cfg) => {
      const pts = depthArcPts(THREE,
        [col3X - 0.34, heroY, 0.68],
        [col3X - col3HalfW * 0.52, worldY(cfg.targetRow), 0.64],
        cfg.bow, 0.44, 32,
      );
      const rib = buildRibbon(THREE, pts, cfg.width);
      geo(rib.geo);
      const m = mat(materials.stroke('attention'));
      const mesh = top(new THREE.Mesh(rib.geo, m));
      return { rib, mesh, mat: m };
    });

    const q2Arcs = MLP_QUERY_ARCS.map((cfg) => {
      const pts = depthArcPts(THREE,
        [col3X + 0.34, heroY, 0.70],
        [col3X - col3HalfW * 0.52, worldY(cfg.targetRow), 0.66],
        cfg.bow, 0.50, 32,
      );
      const rib = buildRibbon(THREE, pts, cfg.width);
      geo(rib.geo);
      const m = mat(materials.stroke('flow'));
      const mesh = top(new THREE.Mesh(rib.geo, m));
      return { rib, mesh, mat: m };
    });

    const queriesCard = makeCard(root, '187 queries in the model', {
      x: col3X + col3HalfW + 0.48, y: heroY + 1.38, z: 1.2, height: 0.29,
    });

    // ---------- 8. Beat 06: Attributed Paper Cost Readouts ----------
    const costTrainCard = makeCard(root, 'paper: under 4 percent, training', {
      x: col3X + col3HalfW + 0.52, y: worldY(HERO_ROW) - 0.15, z: 1.2, height: 0.28,
    });
    const costInferCard = makeCard(root, 'paper: under 2 percent, inference latency', {
      x: col3X + col3HalfW + 0.52, y: worldY(HERO_ROW) - 1.15, z: 1.2, height: 0.28,
    });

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
      dim: (i) => colDim(now, i),
      glow: (i, j) => (i === FOCUS_COL && j === HERO_ROW && now >= 10.2 ? 0.48 * masterFade(now) : 0),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: (j) => rowLabelOpacity(now, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid
      grid.update(t, gridState);

      // 2. Persistent tags
      const pt = persistentTagsState(t);
      tagsGrp.position.y = pt.yOffset;
      rowsTag.material.opacity = pt.rowsTagOpacity;
      illusTag.material.opacity = pt.illusTagOpacity;
      const anyTag = Math.max(pt.rowsTagOpacity, pt.illusTagOpacity);
      tagBg.visible = anyTag > 0.01;
      tagBgMat.opacity = (isLight ? 0.88 : 0.80) * anyTag;

      // 3. Beat 01 plain sum equal-slice bar + "1 1 1 1"
      const ps = plainSumState(t);
      const sumVis = ps.outlineOpacity > 0.005 || ps.marksOpacity > 0.005;
      sumGrp.visible = sumVis;
      sumSlices.forEach((sl, idx) => {
        const p = ps.slices[idx];
        const h = Math.max(0.01, sumBarH * p);
        sl.mesh.visible = p > 0.005 && ps.fillOpacity > 0.005;
        sl.mesh.scale.y = h;
        sl.mesh.position.y = sumBotY + h / 2;
        sl.fMat.opacity = (isLight ? 0.56 : 0.46) * ps.fillOpacity;
        sl.edge.visible = p > 0.05 && ps.outlineOpacity > 0.005;
        sl.eMat.opacity = 0.78 * ps.outlineOpacity;
      });
      oneMarks.forEach((sp) => { sp.material.opacity = ps.marksOpacity; });
      sumTitle.material.opacity = Math.max(ps.fillOpacity, ps.outlineOpacity * 0.6);

      // 4. Beat 02 varying-thickness downward depth arcs
      fullDepthArcs.forEach((a, idx) => {
        const st = fullDepthArcsState(t, idx);
        const vis = st.opacity > 0.005 && st.progress > 0.005;
        a.mesh.visible = vis;
        a.mat.opacity = (isLight ? 0.88 : 0.76) * st.opacity;
        a.rib.geo.setDrawRange(0, Math.floor(st.progress * a.rib.segs) * 6);
        const ptPos = samplePts(a.pts, st.progress);
        a.pkt.position.copy(ptPos);
        a.pkt.visible = vis && st.progress > 0.02 && st.progress < 0.98;
        a.pMat.opacity = st.opacity;
      });

      // 5. Beat 03 sideways attention bundle rotating 90 degrees into vertical depth arcs
      const r3 = rotateBeat3State(t);
      sideGhostGrp.visible = r3.sideGhostOp > 0.005 && r3.sideDraw > 0.005;
      for (const ga of sideGhostArcs) {
        ga.rib.geo.setDrawRange(0, Math.floor(r3.sideDraw * ga.rib.segs) * 6);
        ga.mat.opacity = (isLight ? 0.34 : 0.28) * r3.sideGhostOp;
      }
      sideRotGrp.visible = r3.rotOp > 0.005;
      sideRotGrp.rotation.z = r3.angle;
      for (const ra of sideRotArcs) {
        ra.rib.geo.setDrawRange(0, Math.floor(r3.sideDraw * ra.rib.segs) * 6);
        ra.mat.opacity = (isLight ? 0.90 : 0.82) * r3.rotOp;
      }
      acrossLbl.material.opacity = r3.acrossLblOp;
      acrossBg.visible = r3.acrossLblOp > 0.01;
      acrossBgMat.opacity = 0.88 * r3.acrossLblOp;
      downLbl.material.opacity = r3.downLblOp;
      downBg.visible = r3.downLblOp > 0.01;
      downBgMat.opacity = 0.88 * r3.downLblOp;

      // 6. Beat 04–06 block brackets ("12 layers"), block-sum nodes, re-aimed arcs, "up to 9 sources"
      const bm = blockModeState(t);
      for (const br of brackets) {
        br.line.visible = bm.bracketOp > 0.005 && bm.bracketProg > 0.01;
        br.lineMat.opacity = 0.80 * bm.bracketOp;
        const lop = bm.bracketOp * bm.bracketProg;
        br.lbl.material.opacity = lop;
        br.lblBg.visible = lop > 0.01;
        br.lblBgMat.opacity = (isLight ? 0.90 : 0.82) * lop;
      }
      for (const sn of sourceNodes) {
        sn.grp.visible = bm.nodeOp > 0.005;
        sn.inMat.opacity = bm.nodeOp;
        sn.outMat.opacity = bm.nodeOp;
      }
      blockArcs.forEach((ba, idx) => {
        const prog = bm.arcDraw(idx);
        const op = bm.arcOp(idx);
        const vis = op > 0.005 && prog > 0.005;
        ba.mesh.visible = vis;
        ba.mat.opacity = (isLight ? 0.90 : 0.80) * op;
        ba.rib.geo.setDrawRange(0, Math.floor(prog * ba.rib.segs) * 6);
        const pos = samplePts(ba.pts, prog);
        ba.pkt.position.copy(pos);
        ba.pkt.visible = vis && prog > 0.02 && prog < 0.98;
        ba.pMat.opacity = op;
      });
      sourcesCounter.setOpacity(bm.counterOp);

      // 7. Beat 05: two query marks ("attention step", "neuron step") + "187 queries in the model"
      const b5 = beat5QueriesState(t);
      q1.grp.visible = b5.q1Op > 0.005;
      q1.bgMat.opacity = 0.95 * b5.q1Op;
      q1.ringMat.opacity = b5.q1Op;
      q1.qTxt.material.opacity = b5.q1Op;
      q1.stepLbl.material.opacity = b5.q1Op;
      q1.stepBg.visible = b5.q1Op > 0.01;
      q1.stepBgMat.opacity = 0.90 * b5.q1Op;

      q2.grp.visible = b5.q2Op > 0.005;
      q2.bgMat.opacity = 0.95 * b5.q2Op;
      q2.ringMat.opacity = b5.q2Op;
      q2.qTxt.material.opacity = b5.q2Op;
      q2.stepLbl.material.opacity = b5.q2Op;
      q2.stepBg.visible = b5.q2Op > 0.01;
      q2.stepBgMat.opacity = 0.90 * b5.q2Op;

      for (const a of q1Arcs) {
        a.mesh.visible = b5.q1ArcOp > 0.005 && b5.q1ArcProg > 0.005;
        a.mat.opacity = (isLight ? 0.90 : 0.82) * b5.q1ArcOp;
        a.rib.geo.setDrawRange(0, Math.floor(b5.q1ArcProg * a.rib.segs) * 6);
      }
      for (const a of q2Arcs) {
        a.mesh.visible = b5.q2ArcOp > 0.005 && b5.q2ArcProg > 0.005;
        a.mat.opacity = (isLight ? 0.90 : 0.82) * b5.q2ArcOp;
        a.rib.geo.setDrawRange(0, Math.floor(b5.q2ArcProg * a.rib.segs) * 6);
      }
      queriesCard.setOpacity(b5.countOp);

      // 8. Beat 06 attributed cost readouts
      const b6 = beat6CostState(t);
      costTrainCard.setOpacity(b6.trainOp);
      costInferCard.setOpacity(b6.inferOp);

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
