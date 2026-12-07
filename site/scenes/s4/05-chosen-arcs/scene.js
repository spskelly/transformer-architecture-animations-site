// S4-05: Chosen arcs (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-05-chosen-arcs.md cue-for-cue:
//   - Beat 01: Focus row 7; thin muted indexer fan from col 6 (".") to ALL earlier columns and itself (0..6);
//              illustrative score ticks rise above each column; "origin: DeepSeek-V3.2 (2025)".
//   - Beat 02: Top 3 score ticks (cols 1, 2, 6) brighten, rest dim; unchosen cols (0, 3, 4, 5) show muted key-tab dashes;
//              full attention arcs with packets draw ONLY to cols 1, 2, 6; "Kimi K3.1 Pro (2026), 24 attention layers" + tag.
//   - Beat 03: Row 7 extends right with 60 compressed columns; far-right query sweeps muted indexer fan across the whole run;
//              1 in 50 target lights as chosen (<= 1/50); readout "about 2%" / "drawn: 1 in 50, about 2%".
//   - Beat 04: Back to 7 columns; KV cache strip (ALL 7 slabs kept, NEVER evicted) + thinner muted "indexer keys" strip
//              appear behind row 7 at z = -4; chosen slabs flash when read, unchosen stay solid; illustrative thickness tag.
//   - Beat 05: Cache strips stay unchanged behind row 7; two queries (col 4 -> {0,3,4}, col 6 -> {1,2,6}) run distinct
//              indexer fans + chosen arcs; "chosen by content" + "reads: 3 of 7 slabs" beside each query.
//   - Beat 06: Columns bracket into 4-token blocks (0..3 and partial 4..6); block-level indexer scores + full attention arcs
//              land on WHOLE BLOCKS (never single columns inside a block); "Qwen3.8-Flash-Next" + illustrative budget tag.

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, SPACING_X, FOCUS_ROW, WORLD_Y, GRID_SEED,
  Q_COL, SCORES, CHOSEN_Q6, UNCHOSEN_Q6,
  EXT_COUNT, EXT_W, EXT_H, EXT_QUERY, EXT_CHOSEN,
  CACHE, DUAL_Q_A, DUAL_CHOSEN_A, DUAL_Q_B, DUAL_CHOSEN_B,
  BLOCKS, DUST,
  colX, rowY, extColX,
  masterFade, cellBuild, rowDim, gridTokenOpacity, focusTokenOpacity,
  beat1IndexerFan, scoreTickState, beat1LabelOpacity, beat2State,
  beat3State, beat4CacheState, beat5DualState, beat6BlockState,
  cellGlow, dustMotion,
} from './cues.js';

const WHO = 's4-05-chosen-arcs';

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

/** Flat ribbon geometry along a 3D polyline [ [x,y,z], ... ], facing the camera (x/y normal). */
function buildRibbonGeo(THREE, pts, width) {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const h = width / 2;
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const len = Math.hypot(tx, ty);
    const nx = len > 0 ? -ty / len : 0;
    const ny = len > 0 ? tx / len : 1;
    const p = pts[i];
    pos.set([p[0] + nx * h, p[1] + ny * h, p[2], p[0] - nx * h, p[1] - ny * h, p[2]], i * 6);
  }
  const index = [];
  for (let k = 0; k < n - 1; k += 1) {
    const v = 2 * k;
    index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  return { geo, segCount: n - 1 };
}

/** Self-attention loop points above column x at row y. */
function selfLoopPts(x, y, z = ARC_Z, rx = 0.38, ry = 0.44, samples = 28) {
  const pts = [];
  const cy = y + CELL.h * 0.45 + ry * 0.56;
  for (let i = 0; i <= samples; i += 1) {
    const ang = -Math.PI * 0.68 + (i / samples) * (Math.PI * 2.36);
    pts.push([x + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, z]);
  }
  return pts;
}

/** Create a thin muted 1px fan line geometry from srcX to tgtX along a gentle arc. */
function thinFanLine(THREE, geoFn, mat, from, to, lift, zLift, n = 26) {
  const pts = arcPoints(from, to, { n, lift, zLift }).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const g = geoFn(new THREE.BufferGeometry().setFromPoints(pts));
  const line = new THREE.Line(g, mat);
  return { line, totalVerts: pts.length };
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
    const isLight = theme.blending === 'normal';
    const arcW = isLight ? 0.085 : 0.055;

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
    const addBacking = (parent, sprite, padX = 0.36, padY = 0.16, opacityScale = 0.86) => {
      const bg = new THREE.Mesh(
        geo(new THREE.PlaneGeometry(sprite.scale.x + padX, sprite.scale.y + padY)),
        tinted(mat(materials.figureFill('ink')), theme.bg),
      );
      bg.position.set(sprite.position.x, sprite.position.y, sprite.position.z - 0.04);
      bg.renderOrder = 2;
      sprite.renderOrder = 3;
      parent.add(bg);
      return { bg, opacityScale };
    };

    const makeRibbon = (parent, pts, kind, width = arcW) => {
      const { geo: g, segCount } = buildRibbonGeo(THREE, pts, width);
      geo(g);
      const m = mat(materials.stroke(kind));
      const mesh = new THREE.Mesh(g, m);
      parent.add(mesh);
      return { mesh, geo: g, mat: m, segCount };
    };

    // ---------- 1. Standard 7x12 Grid (no layer indices on screen per storyboard!) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cellRecords.push({ col, row, parts });
    });

    const amb = Array.from({ length: NX }, () => new Float32Array(NY));

    // Crisp token labels right under focus row 7 (always cleanly above bottom 28% caption zone!)
    const focusTokenLabels = TOKENS.map((tok, i) => {
      const sp = label(world, tok, { height: 0.44, color: theme.ink, weight: 500, role: 'focusToken' });
      sp.position.set(colX(i), rowY(FOCUS_ROW) - 0.68, 0.35);
      return sp;
    });

    // ---------- 2. Beat 01 & 02: Thin Muted Indexer Fan (all 0..6) + Score Ticks ----------
    const yFocus = rowY(FOCUS_ROW);
    const fanMat = mat(materials.figureLine('dim'));
    const b1FanLines = [];
    const fanGroup = new THREE.Group();
    world.add(fanGroup);

    // Every earlier column 0..5 gets a thin muted line from query col 6; col 6 gets a thin self loop
    for (let c = 0; c < Q_COL; c += 1) {
      const dist = Math.abs(colX(Q_COL) - colX(c));
      const item = thinFanLine(
        THREE, geo, fanMat,
        [colX(Q_COL), yFocus + ARC_Y, ARC_Z - 0.08],
        [colX(c), yFocus + ARC_Y, ARC_Z - 0.08],
        0.22 + 0.045 * dist,
        0.18,
      );
      fanGroup.add(item.line);
      b1FanLines.push(item);
    }
    const fanSelfPts = selfLoopPts(colX(Q_COL), yFocus, ARC_Z - 0.08, 0.30, 0.34, 24)
      .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const fanSelfGeo = geo(new THREE.BufferGeometry().setFromPoints(fanSelfPts));
    const fanSelfLine = new THREE.Line(fanSelfGeo, fanMat);
    fanGroup.add(fanSelfLine);
    b1FanLines.push({ line: fanSelfLine, totalVerts: fanSelfPts.length });

    // Key tabs + score ticks above each cell 0..6
    const keyTabGeo = geo(new THREE.PlaneGeometry(0.46, 0.08));
    const tickBarGeo = geo(new THREE.PlaneGeometry(0.14, 1));
    const tickMaxH = 1.25;
    const scoreTicks = [];
    const inkColor = new THREE.Color(theme.ink);
    const attnColor = new THREE.Color(theme.attention);

    for (let c = 0; c < NX; c += 1) {
      const tabMat = mat(materials.figureFill('dim'));
      const tab = new THREE.Mesh(keyTabGeo, tabMat);
      tab.position.set(colX(c), yFocus + CELL.h * 0.5 + 0.08, ARC_Z - 0.06);
      world.add(tab);

      const barMat = mat(materials.figureFill('ink'));
      const bar = new THREE.Mesh(tickBarGeo, barMat);
      bar.position.set(colX(c), yFocus + CELL.h * 0.5 + 0.16, ARC_Z + 0.04);
      world.add(bar);

      scoreTicks.push({ col: c, score: SCORES[c], tab, tabMat, bar, barMat });
    }

    // Beat 01 labels (with crisp theme.bg backing pills so they read cleanly over dimmed rows)
    const originLbl = label(world, 'origin: DeepSeek-V3.2 (2025)', { height: 0.42, color: theme.ink, weight: 500, role: 'originLabel' });
    leftAlign(originLbl, colX(0) - 0.8, yFocus + 3.45, 0.35);
    const originBg = addBacking(world, originLbl, 0.36, 0.16, 0.82);
    const scoresTag = label(world, 'illustrative scores', { height: 0.38, color: theme.dim, weight: 500, role: 'scoresTag' });
    scoresTag.position.set(colX(1) + 1.1, yFocus + 2.35, 0.35);
    const scoresBg = addBacking(world, scoresTag, 0.34, 0.14, 0.82);

    // ---------- 3. Beat 02: Chosen Full Attention Arcs (cols 1, 2, 6) + Unchosen Dashes + Model Label ----------
    const b2Bundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: FOCUS_ROW, src: Q_COL, targets: [1, 2],
      t0: 11.8, dur: 1.25, stagger: 0.24, alpha: (t) => beat2State(t).arcAlpha,
    });
    disposers.push(() => b2Bundle.dispose());

    // Bold ribbon reinforcements + self-loop on col 6 so chosen arcs unmistakably dominate the thin muted indexer fan
    const b2ChosenArcs = [1, 2].map((tg) => {
      const pts = arcPoints([colX(Q_COL), yFocus + ARC_Y, ARC_Z + 0.04], [colX(tg), yFocus + ARC_Y, ARC_Z + 0.04], { n: 48 });
      return makeRibbon(world, pts, 'attention', arcW);
    });
    const b2SelfLoop = makeRibbon(world, selfLoopPts(colX(Q_COL), yFocus, ARC_Z + 0.05), 'attention', arcW);

    // Muted dashes on unchosen columns' key tabs (cols 0, 3, 4, 5)
    const dashGeo = geo(new THREE.PlaneGeometry(0.56, 0.09));
    const unchosenDashes = UNCHOSEN_Q6.map((c) => {
      const m = mat(materials.figureFill('dim'));
      const mesh = new THREE.Mesh(dashGeo, m);
      mesh.position.set(colX(c), yFocus + CELL.h * 0.5 + 0.14, ARC_Z + 0.06);
      world.add(mesh);
      return { col: c, mesh, mat: m };
    });

    // Beat 02 labels (with crisp backing pills inside tight Beat 02 camera pos:[2,4,18] target:[1,1.4,0])
    const kimiLbl = label(world, 'Kimi K3.1 Pro (2026), 24 attention layers', {
      height: 0.44, color: theme.ink, weight: 600, role: 'modelLabel',
    });
    kimiLbl.position.set(0.6, yFocus + 3.65, 0.45);
    const kimiBg = addBacking(world, kimiLbl, 0.42, 0.18, 0.86);
    const budgetTag = label(world, 'illustrative: drawn 3 of 7; real budget 2,048 keys', {
      height: 0.36, color: theme.dim, weight: 500, role: 'illustrativeTag',
    });
    budgetTag.position.set(0.6, yFocus + 3.00, 0.45);
    const budgetBg = addBacking(world, budgetTag, 0.40, 0.16, 0.86);

    // ---------- 4. Beat 03: 60 Compressed Columns Extending Right + Far Query Fan + 1-in-50 Chosen ----------
    const extGroup = new THREE.Group();
    world.add(extGroup);

    const extCellGeo = geo(new THREE.PlaneGeometry(EXT_W, EXT_H));
    const extEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(EXT_W, EXT_H)));
    const extCells = [];
    const extFanMat = mat(materials.figureLine('dim'));
    const extFanLines = [];
    const qExtX = extColX(EXT_QUERY);

    // 60 compressed columns
    for (let k = 0; k < EXT_COUNT; k += 1) {
      const x = extColX(k);
      const isChosen = EXT_CHOSEN.includes(k);
      const isQuery = k === EXT_QUERY;
      const fm = mat(materials.figureFill(isChosen || isQuery ? 'attention' : 'flow'));
      const em = mat(materials.figureLine(isChosen || isQuery ? 'attention' : 'dim'));
      const fill = new THREE.Mesh(extCellGeo, fm);
      fill.position.set(x, yFocus, -0.02);
      const edge = new THREE.LineSegments(extEdgeGeo, em);
      edge.position.set(x, yFocus, 0);
      extGroup.add(fill, edge);
      extCells.push({ k, fill, edge, fm, em, isChosen, isQuery });

      // Thin muted indexer fan line from far-right query to EVERY earlier compressed column
      if (k < EXT_QUERY) {
        const dist = Math.abs(qExtX - x);
        const item = thinFanLine(
          THREE, geo, extFanMat,
          [qExtX, yFocus + ARC_Y, ARC_Z - 0.1],
          [x, yFocus + ARC_Y, ARC_Z - 0.1],
          0.30 + 0.085 * dist,
          0.22,
          20,
        );
        extGroup.add(item.line);
        extFanLines.push({ k, ...item });
      }
    }
    // Also draw thin muted indexer fan lines from far-right query all the way back to the 7 base columns!
    for (let c = 0; c < NX; c += 1) {
      const x = colX(c);
      const dist = Math.abs(qExtX - x);
      const item = thinFanLine(
        THREE, geo, extFanMat,
        [qExtX, yFocus + ARC_Y, ARC_Z - 0.1],
        [x, yFocus + ARC_Y, ARC_Z - 0.1],
        0.30 + 0.085 * dist,
        0.22,
        24,
      );
      extGroup.add(item.line);
      extFanLines.push({ k: -NX + c, ...item });
    }

    // Bold attention arc ONLY to the 1 chosen target (1 in 50 <= 2%)!
    const extChosenArcs = EXT_CHOSEN.map((k) => {
      const x = extColX(k);
      const dist = Math.abs(qExtX - x);
      const pts = arcPoints(
        [qExtX, yFocus + ARC_Y, ARC_Z + 0.08],
        [x, yFocus + ARC_Y, ARC_Z + 0.08],
        { n: 56, lift: 0.45 + 0.11 * dist, zLift: 0.55 },
      );
      return makeRibbon(extGroup, pts, 'attention', isLight ? 0.13 : 0.095);
    });

    // Beat 03 readout ("about 2%" + "drawn: 1 in 50, about 2%")
    const readout2Pct = label(extGroup, 'about 2%', { height: 0.96, color: theme.ink, weight: 600, role: 'readoutMain' });
    readout2Pct.position.set(13.6, yFocus + 4.35, 0.6);
    const readout1in50 = label(extGroup, 'drawn: 1 in 50, about 2%', { height: 0.48, color: theme.dim, weight: 500, role: 'readoutNote' });
    readout1in50.position.set(13.6, yFocus + 3.40, 0.6);

    // ---------- 5. Beats 04 & 05: KV Cache Strip (ALL 7 kept) + Thinner Indexer-Key Strip at z = -4 ----------
    const cacheGroup = new THREE.Group();
    cacheGroup.position.z = CACHE.z;
    world.add(cacheGroup);

    const kvSliverGeo = geo(new THREE.PlaneGeometry(CACHE.slabW, CACHE.kvK));
    const idxSliverGeo = geo(new THREE.PlaneGeometry(CACHE.slabW, CACHE.idxH));
    const kvBorderGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(CACHE.slabW + 0.08, CACHE.kvH + 0.08)));

    const kvSlabs = [];
    const idxSlabs = [];
    const yKv = yFocus + CACHE.kvYOffset;
    const yIdx = yFocus + CACHE.idxYOffset;
    for (let i = 0; i < NX; i += 1) {
      const x = colX(i);
      const isChosen = CHOSEN_Q6.includes(i);
      const km = mat(materials.stroke('attention'));
      const vm = mat(materials.stroke('attention'));
      const bm = mat(materials.figureLine(isChosen ? 'attention' : 'dim'));
      const kMesh = new THREE.Mesh(kvSliverGeo, km);
      const vMesh = new THREE.Mesh(kvSliverGeo, vm);
      const border = new THREE.LineSegments(kvBorderGeo, bm);
      kMesh.position.set(x, yKv + CACHE.kvDy, 0);
      vMesh.position.set(x, yKv - CACHE.kvDy, 0);
      border.position.set(x, yKv, 0.02);
      cacheGroup.add(kMesh, vMesh, border);
      kvSlabs.push({ col: i, isChosen, kMesh, vMesh, border, km, vm, bm });

      // Thinner indexer-key strip clearly visible below row 7 (stays steadily lit across ALL 7 columns!)
      const im = mat(materials.figureFill('dim'));
      const iMesh = new THREE.Mesh(idxSliverGeo, im);
      iMesh.position.set(x, yIdx, 0);
      cacheGroup.add(iMesh);
      idxSlabs.push({ col: i, mesh: iMesh, mat: im });
    }

    // Subtle read connectors from chosen cache slabs forward to query col 6 in Beat 04
    const readLineMat = mat(materials.figureLine('attention'));
    const readLines = CHOSEN_Q6.map((c) => {
      const g = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(colX(c), yKv, CACHE.z + 0.1),
        new THREE.Vector3(colX(Q_COL), yFocus, 0.05),
      ]));
      const line = new THREE.Line(g, readLineMat);
      world.add(line);
      return line;
    });

    // Beat 04 strip labels (placed in unobstructed space with crisp backing pills!)
    const cacheStripLbl = label(cacheGroup, 'KV cache (all 7 kept)', { height: 0.46, color: theme.attention, weight: 600, role: 'cacheLabel' });
    leftAlign(cacheStripLbl, colX(0) - 0.8, yKv + 0.65, 0.25);
    const cacheStripBg = addBacking(cacheGroup, cacheStripLbl, 0.38, 0.16, 0.84);

    const idxStripLbl = label(cacheGroup, 'indexer keys', { height: 0.40, color: theme.ink, weight: 600, role: 'indexerLabel' });
    leftAlign(idxStripLbl, colX(0) - 0.8, yIdx - 0.52, 0.25);
    const idxStripBg = addBacking(cacheGroup, idxStripLbl, 0.34, 0.14, 0.86);

    const idxThick1 = label(cacheGroup, 'illustrative thickness: real indexer key', { height: 0.35, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    leftAlign(idxThick1, colX(2) - 0.35, yIdx - 0.52, 0.25);
    const idxThick1Bg = addBacking(cacheGroup, idxThick1, 0.34, 0.14, 0.86);

    const idxThick2 = label(cacheGroup, 'is 128 numbers per token', { height: 0.35, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    leftAlign(idxThick2, colX(2) - 0.35, yIdx - 0.96, 0.25);
    const idxThick2Bg = addBacking(cacheGroup, idxThick2, 0.34, 0.14, 0.86);

    // ---------- 6. Beat 05: Dual Queries (col 4 -> {0,3,4} & col 6 -> {1,2,6}) ----------
    const dualGroup = new THREE.Group();
    world.add(dualGroup);

    const dualFanMat = mat(materials.figureLine('dim'));
    const dualFans = [];
    // Query A (col 4) thin muted fan to 0..3 + self
    for (let c = 0; c < DUAL_Q_A; c += 1) {
      const dist = Math.abs(colX(DUAL_Q_A) - colX(c));
      const item = thinFanLine(
        THREE, geo, dualFanMat,
        [colX(DUAL_Q_A), yFocus + ARC_Y, ARC_Z - 0.1],
        [colX(c), yFocus + ARC_Y, ARC_Z - 0.1],
        0.18 + 0.04 * dist,
        0.14,
      );
      dualGroup.add(item.line);
      dualFans.push(item);
    }
    // Query B (col 6) thin muted fan to 0..5 + self
    for (let c = 0; c < DUAL_Q_B; c += 1) {
      const dist = Math.abs(colX(DUAL_Q_B) - colX(c));
      const item = thinFanLine(
        THREE, geo, dualFanMat,
        [colX(DUAL_Q_B), yFocus + ARC_Y, ARC_Z - 0.1],
        [colX(c), yFocus + ARC_Y, ARC_Z - 0.1],
        0.26 + 0.05 * dist,
        0.22,
      );
      dualGroup.add(item.line);
      dualFans.push(item);
    }

    // Query A (col 4) chosen arcs -> {0, 3, 4} in theme.flow (visibly distinct from Query B!)
    const dualArcsA = [];
    for (const tg of DUAL_CHOSEN_A) {
      if (tg === DUAL_Q_A) {
        dualArcsA.push(makeRibbon(dualGroup, selfLoopPts(colX(DUAL_Q_A), yFocus, ARC_Z + 0.02, 0.34, 0.38), 'flow', arcW));
      } else {
        const dist = Math.abs(colX(DUAL_Q_A) - colX(tg));
        const pts = arcPoints(
          [colX(DUAL_Q_A), yFocus + ARC_Y, ARC_Z + 0.02],
          [colX(tg), yFocus + ARC_Y, ARC_Z + 0.02],
          { n: 44, lift: 0.45 + 0.09 * dist, zLift: 0.35 },
        );
        dualArcsA.push(makeRibbon(dualGroup, pts, 'flow', arcW));
      }
    }

    // Query B (col 6) chosen arcs -> {1, 2, 6} in theme.attention (arched slightly higher so both sets read cleanly!)
    const dualArcsB = [];
    for (const tg of DUAL_CHOSEN_B) {
      if (tg === DUAL_Q_B) {
        dualArcsB.push(makeRibbon(dualGroup, selfLoopPts(colX(DUAL_Q_B), yFocus, ARC_Z + 0.08, 0.38, 0.44), 'attention', arcW));
      } else {
        const dist = Math.abs(colX(DUAL_Q_B) - colX(tg));
        const pts = arcPoints(
          [colX(DUAL_Q_B), yFocus + ARC_Y, ARC_Z + 0.08],
          [colX(tg), yFocus + ARC_Y, ARC_Z + 0.08],
          { n: 48, lift: 0.92 + 0.11 * dist, zLift: 0.56 },
        );
        dualArcsB.push(makeRibbon(dualGroup, pts, 'attention', arcW));
      }
    }

    const chosenByContentLbl = label(dualGroup, 'chosen by content', { height: 0.46, color: theme.ink, weight: 600, role: 'dualLabel' });
    chosenByContentLbl.position.set(0, yFocus + 3.55, 0.45);
    const chosenByContentBg = addBacking(dualGroup, chosenByContentLbl, 0.40, 0.16, 0.84);
    const dualIllustLbl = label(dualGroup, 'illustrative: each query picks its own set', { height: 0.36, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    dualIllustLbl.position.set(0, yFocus + 2.95, 0.45);
    const dualIllustBg = addBacking(dualGroup, dualIllustLbl, 0.38, 0.14, 0.84);

    const readsALbl = label(dualGroup, 'reads: 3 of 7 slabs', { height: 0.36, color: theme.flow, weight: 600, role: 'readsCounter' });
    readsALbl.position.set(colX(DUAL_Q_A) - 0.55, yFocus - 1.42, 0.45);
    const readsABg = addBacking(dualGroup, readsALbl, 0.34, 0.14, 0.84);
    const readsBLbl = label(dualGroup, 'reads: 3 of 7 slabs', { height: 0.36, color: theme.attention, weight: 600, role: 'readsCounter' });
    readsBLbl.position.set(colX(DUAL_Q_B) - 0.15, yFocus - 1.98, 0.45);
    const readsBBg = addBacking(dualGroup, readsBLbl, 0.34, 0.14, 0.84);

    // ---------- 7. Beat 06: 4-Token Blocks (QSA) — Arcs Land on WHOLE BLOCKS! ----------
    const blockGroup = new THREE.Group();
    world.add(blockGroup);

    const blockItems = BLOCKS.map((blk) => {
      const cMin = blk.cols[0];
      const cMax = blk.cols[blk.cols.length - 1];
      const xL = colX(cMin) - CELL.w * 0.56;
      const xR = colX(cMax) + CELL.w * 0.56;
      const xMid = (xL + xR) / 2;
      const yBot = yFocus - CELL.h * 0.72;
      const yTop = yFocus + CELL.h * 0.78;
      const z = ARC_Z - 0.04;

      // Full enclosing block bracket frame + top-center landing bus handle
      const frameGeo = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xL, yBot, z), new THREE.Vector3(xR, yBot, z),
        new THREE.Vector3(xR, yBot, z), new THREE.Vector3(xR, yTop, z),
        new THREE.Vector3(xR, yTop, z), new THREE.Vector3(xL, yTop, z),
        new THREE.Vector3(xL, yTop, z), new THREE.Vector3(xL, yBot, z),
        // Landing tick at exact block center (between columns in Block 0!)
        new THREE.Vector3(xMid, yTop, z), new THREE.Vector3(xMid, yTop + 0.24, z),
      ]));
      const frameMat = mat(materials.figureLine('dim'));
      const frame = new THREE.LineSegments(frameGeo, frameMat);
      blockGroup.add(frame);

      // Subtle translucent highlight wash spanning the whole block when chosen
      const washGeo = geo(new THREE.PlaneGeometry(xR - xL, yTop - yBot));
      const washMat = mat(materials.stroke('attention'));
      const wash = new THREE.Mesh(washGeo, washMat);
      wash.position.set(xMid, (yBot + yTop) / 2, z - 0.06);
      blockGroup.add(wash);

      // Block-level score bar at block center
      const scoreGeo = geo(new THREE.PlaneGeometry(0.18, 1));
      const scoreMat = mat(materials.figureFill('attention'));
      const scoreBar = new THREE.Mesh(scoreGeo, scoreMat);
      scoreBar.position.set(xMid, yTop + 0.28, ARC_Z + 0.05);
      blockGroup.add(scoreBar);

      const blkLbl = label(blockGroup, blk.label, { height: 0.36, color: theme.ink, weight: 500, role: 'blockLabel' });
      blkLbl.position.set(xMid, yBot - 0.92, 0.45);
      const blkLblBg = addBacking(blockGroup, blkLbl, 0.34, 0.14, 0.86);

      return { blk, xMid, yTop, frame, frameMat, wash, washMat, scoreBar, scoreMat, blkLbl, blkLblBg };
    });

    // Block-level muted indexer lines from col 6 to each block's CENTER handle
    const blkIdxMat = mat(materials.figureLine('dim'));
    const blkIdxLines = blockItems.map((bi) => {
      const dist = Math.abs(colX(Q_COL) - bi.xMid);
      const item = thinFanLine(
        THREE, geo, blkIdxMat,
        [colX(Q_COL), yFocus + ARC_Y, ARC_Z - 0.06],
        [bi.xMid, bi.yTop + 0.24, ARC_Z - 0.06],
        0.42 + 0.07 * dist,
        0.20,
      );
      blockGroup.add(item.line);
      return item;
    });

    // Bold attention arc from query col 6 landing squarely on Block 0's top-center handle (x = -3.3, between col 1 & col 2!)
    const blk0 = blockItems[0];
    const blk1 = blockItems[1];
    const blkArc0Pts = arcPoints(
      [colX(Q_COL), yFocus + ARC_Y, ARC_Z + 0.06],
      [blk0.xMid, blk0.yTop + 0.24, ARC_Z + 0.06],
      { n: 56, lift: 1.55, zLift: 0.55 },
    );
    const blkArc0 = makeRibbon(blockGroup, blkArc0Pts, 'attention', isLight ? 0.11 : 0.075);

    const blkArc1Pts = arcPoints(
      [colX(Q_COL), yFocus + ARC_Y, ARC_Z + 0.06],
      [blk1.xMid, blk1.yTop + 0.24, ARC_Z + 0.06],
      { n: 36, lift: 0.72, zLift: 0.35 },
    );
    const blkArc1 = makeRibbon(blockGroup, blkArc1Pts, 'attention', isLight ? 0.095 : 0.065);

    // Beat 06 labels (with crisp backing pills!)
    const qwenLbl = label(blockGroup, 'Qwen3.8-Flash-Next', { height: 0.46, color: theme.ink, weight: 600, role: 'modelLabel' });
    qwenLbl.position.set(0, yFocus + 3.65, 0.45);
    const qwenBg = addBacking(blockGroup, qwenLbl, 0.40, 0.16, 0.86);
    const qsaTag = label(blockGroup, 'illustrative: real budget 2,048 tokens, up to 512 blocks', {
      height: 0.36, color: theme.dim, weight: 500, role: 'illustrativeTag',
    });
    qsaTag.position.set(0, yFocus + 3.00, 0.45);
    const qsaBg = addBacking(blockGroup, qsaTag, 0.40, 0.16, 0.86);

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

    // ---------- Update (pure function of t) ----------
    const gridState = {
      build: () => cellBuild(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, cellGlow(now, i, j) + amb[i][j]),
      tokenOpacity: () => gridTokenOpacity(),
    };
    const tmpColor = new THREE.Color();
    const dimColor = new THREE.Color(theme.dim);

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      b2Bundle.update(t, amb);

      // 1. Grid + per-row dim + row-7 token labels
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        const d = rowDim(t, rec.row) * mf;
        for (const p of rec.parts) p.material.opacity *= d;
      }
      const ftOp = focusTokenOpacity(t);
      for (const sp of focusTokenLabels) {
        sp.visible = ftOp > 0.005;
        sp.material.opacity = ftOp;
      }

      // 2. Beat 01 & 02: thin muted indexer fan + score ticks + Beat 01 labels
      const fan = beat1IndexerFan(t);
      fanGroup.visible = fan.opacity > 0.005;
      fanMat.opacity = fan.opacity * (isLight ? 0.55 : 0.45);
      if (fanGroup.visible) {
        for (const item of b1FanLines) {
          const cnt = Math.max(2, Math.round(item.totalVerts * fan.progress));
          item.line.geometry.setDrawRange(0, cnt);
        }
      }

      for (const st of scoreTicks) {
        const s = scoreTickState(t, st.col);
        st.tab.visible = fan.opacity > 0.005;
        st.tabMat.opacity = fan.opacity * 0.65;
        st.bar.visible = s.opacity > 0.005 && s.heightFrac > 0.01;
        const h = Math.max(0.01, st.score * tickMaxH * s.heightFrac);
        st.bar.scale.y = h;
        st.bar.position.y = yFocus + CELL.h * 0.5 + 0.16 + h / 2;
        tmpColor.copy(inkColor).lerp(attnColor, s.highlight);
        st.barMat.color.copy(tmpColor);
        st.barMat.opacity = s.opacity * 0.92;
      }

      const b1Lbl = beat1LabelOpacity(t);
      originLbl.visible = b1Lbl.origin > 0.005;
      originLbl.material.opacity = b1Lbl.origin;
      originBg.bg.visible = originLbl.visible;
      originBg.bg.material.opacity = b1Lbl.origin * originBg.opacityScale;
      scoresTag.visible = b1Lbl.scoreTag > 0.005;
      scoresTag.material.opacity = b1Lbl.scoreTag;
      scoresBg.bg.visible = scoresTag.visible;
      scoresBg.bg.material.opacity = b1Lbl.scoreTag * scoresBg.opacityScale;

      // 3. Beat 02: chosen full attention ribbons + self-loop + unchosen dashes + Kimi K3.1 Pro label
      const b2 = beat2State(t);
      const b2ArcProg = Math.min(1, Math.max(0, (t - 11.8) / 1.4));
      for (const curve of b2ChosenArcs) {
        curve.mesh.visible = b2.arcAlpha > 0.005 && b2ArcProg > 0.01;
        curve.mat.opacity = b2.arcAlpha * (isLight ? 0.92 : 0.78);
        curve.geo.setDrawRange(0, Math.round(curve.segCount * b2ArcProg) * 6);
      }
      b2SelfLoop.mesh.visible = b2.arcAlpha > 0.005 && b2.selfProg > 0.01;
      b2SelfLoop.mat.opacity = b2.arcAlpha * (isLight ? 0.92 : 0.80);
      b2SelfLoop.geo.setDrawRange(0, Math.round(b2SelfLoop.segCount * b2.selfProg) * 6);

      for (const ud of unchosenDashes) {
        ud.mesh.visible = b2.dashOpacity > 0.005;
        ud.mat.opacity = b2.dashOpacity * 0.88;
      }
      kimiLbl.visible = b2.modelOpacity > 0.005;
      kimiLbl.material.opacity = b2.modelOpacity;
      kimiBg.bg.visible = kimiLbl.visible;
      kimiBg.bg.material.opacity = b2.modelOpacity * kimiBg.opacityScale;
      budgetTag.visible = b2.tagOpacity > 0.005;
      budgetTag.material.opacity = b2.tagOpacity;
      budgetBg.bg.visible = budgetTag.visible;
      budgetBg.bg.material.opacity = b2.tagOpacity * budgetBg.opacityScale;

      // 4. Beat 03: 60 compressed columns + far-right fan + 1-in-50 chosen + "about 2%"
      const b3 = beat3State(t);
      extGroup.visible = b3.vis > 0.005;
      if (extGroup.visible) {
        const shown = b3.buildProg * EXT_COUNT;
        for (const ec of extCells) {
          const a = Math.min(1, Math.max(0, shown - ec.k));
          const vis = a > 0.01;
          ec.fill.visible = vis;
          ec.edge.visible = vis;
          if (!vis) continue;
          const lit = ec.isChosen ? b3.chosenProg : (ec.isQuery ? 1 : 0);
          ec.fm.opacity = (ec.isChosen ? (0.15 + 0.80 * lit) : (ec.isQuery ? 0.78 : 0.14)) * a * b3.vis;
          ec.em.opacity = (ec.isChosen ? (0.45 + 0.55 * lit) : (ec.isQuery ? 0.90 : 0.34)) * a * b3.vis;
        }
        extFanMat.opacity = (0.34 - 0.10 * b3.chosenProg) * b3.vis;
        for (const fl of extFanLines) {
          fl.line.visible = b3.fanProg > 0.005;
          const cnt = Math.max(2, Math.round(fl.totalVerts * b3.fanProg));
          fl.line.geometry.setDrawRange(0, cnt);
        }
        for (const ca of extChosenArcs) {
          ca.mesh.visible = b3.chosenProg > 0.01;
          ca.mat.opacity = b3.chosenProg * (isLight ? 0.96 : 0.92) * b3.vis;
          ca.geo.setDrawRange(0, Math.round(ca.segCount * b3.chosenProg) * 6);
        }
        readout2Pct.visible = b3.readoutOpacity > 0.005;
        readout2Pct.material.opacity = b3.readoutOpacity;
        readout1in50.visible = b3.readoutOpacity > 0.005;
        readout1in50.material.opacity = b3.readoutOpacity;
      }

      // 5. Beats 04 & 05: KV cache strip (ALL 7 kept!) + thinner indexer-key strip
      const b4 = beat4CacheState(t);
      cacheGroup.visible = b4.vis > 0.005;
      if (cacheGroup.visible) {
        for (const sl of kvSlabs) {
          const boost = sl.isChosen ? (0.72 + 0.28 * b4.chosenFlash) : 0.62;
          sl.km.opacity = boost * b4.stripStrength;
          sl.vm.opacity = boost * 0.54 * b4.stripStrength;
          sl.bm.opacity = (sl.isChosen ? (0.55 + 0.45 * b4.chosenFlash) : 0.42) * b4.stripStrength;
        }
        // Indexer-key strip stays evenly lit across ALL 7 columns throughout!
        for (const is of idxSlabs) {
          is.mat.opacity = 0.82 * b4.stripStrength;
        }
        cacheStripLbl.visible = b4.labelB4 > 0.005;
        cacheStripLbl.material.opacity = b4.labelB4;
        cacheStripBg.bg.visible = cacheStripLbl.visible;
        cacheStripBg.bg.material.opacity = b4.labelB4 * cacheStripBg.opacityScale;
        idxStripLbl.visible = b4.labelB4 > 0.005;
        idxStripLbl.material.opacity = b4.labelB4;
        idxStripBg.bg.visible = idxStripLbl.visible;
        idxStripBg.bg.material.opacity = b4.labelB4 * idxStripBg.opacityScale;
        idxThick1.visible = b4.labelB4 > 0.005;
        idxThick1.material.opacity = b4.labelB4;
        idxThick1Bg.bg.visible = idxThick1.visible;
        idxThick1Bg.bg.material.opacity = b4.labelB4 * idxThick1Bg.opacityScale;
        idxThick2.visible = b4.labelB4 > 0.005;
        idxThick2.material.opacity = b4.labelB4;
        idxThick2Bg.bg.visible = idxThick2.visible;
        idxThick2Bg.bg.material.opacity = b4.labelB4 * idxThick2Bg.opacityScale;
      }
      readLineMat.opacity = 0.55 * b4.readLineOpacity;
      for (const rl of readLines) rl.visible = b4.readLineOpacity > 0.005;

      // 6. Beat 05: Dual queries (col 4 -> {0,3,4}, col 6 -> {1,2,6})
      const b5 = beat5DualState(t);
      dualGroup.visible = b5.fanOpacity > 0.005 || b5.arcOpacity > 0.005;
      if (dualGroup.visible) {
        dualFanMat.opacity = (0.38 - 0.10 * b5.arcProg) * b5.fanOpacity;
        for (const df of dualFans) {
          const cnt = Math.max(2, Math.round(df.totalVerts * b5.fanProg));
          df.line.geometry.setDrawRange(0, cnt);
        }
        for (const ca of dualArcsA) {
          ca.mesh.visible = b5.arcOpacity > 0.005 && b5.arcProg > 0.01;
          ca.mat.opacity = b5.arcOpacity * (isLight ? 0.92 : 0.85);
          ca.geo.setDrawRange(0, Math.round(ca.segCount * b5.arcProg) * 6);
        }
        for (const cb of dualArcsB) {
          cb.mesh.visible = b5.arcOpacity > 0.005 && b5.arcProg > 0.01;
          cb.mat.opacity = b5.arcOpacity * (isLight ? 0.94 : 0.88);
          cb.geo.setDrawRange(0, Math.round(cb.segCount * b5.arcProg) * 6);
        }
        chosenByContentLbl.visible = b5.labelOpacity > 0.005;
        chosenByContentLbl.material.opacity = b5.labelOpacity;
        chosenByContentBg.bg.visible = chosenByContentLbl.visible;
        chosenByContentBg.bg.material.opacity = b5.labelOpacity * chosenByContentBg.opacityScale;
        dualIllustLbl.visible = b5.labelOpacity > 0.005;
        dualIllustLbl.material.opacity = b5.labelOpacity;
        dualIllustBg.bg.visible = dualIllustLbl.visible;
        dualIllustBg.bg.material.opacity = b5.labelOpacity * dualIllustBg.opacityScale;
        readsALbl.visible = b5.labelOpacity > 0.005;
        readsALbl.material.opacity = b5.labelOpacity;
        readsABg.bg.visible = readsALbl.visible;
        readsABg.bg.material.opacity = b5.labelOpacity * readsABg.opacityScale;
        readsBLbl.visible = b5.labelOpacity > 0.005;
        readsBLbl.material.opacity = b5.labelOpacity;
        readsBBg.bg.visible = readsBLbl.visible;
        readsBBg.bg.material.opacity = b5.labelOpacity * readsBBg.opacityScale;
      }

      // 7. Beat 06: 4-token blocks (QSA) + block-level indexer + whole-block attention arcs
      const b6 = beat6BlockState(t);
      blockGroup.visible = b6.bracketOpacity > 0.005;
      if (blockGroup.visible) {
        for (const bi of blockItems) {
          tmpColor.copy(dimColor).lerp(attnColor, b6.arcProg);
          bi.frameMat.color.copy(tmpColor);
          bi.frameMat.opacity = (0.68 + 0.30 * b6.arcProg) * b6.bracketOpacity;
          bi.washMat.opacity = (isLight ? 0.14 : 0.12) * b6.arcProg * b6.arcOpacity;
          const bh = Math.max(0.01, bi.blk.score * 0.72 * b6.indexerProg);
          bi.scoreBar.visible = b6.indexerOpacity > 0.005 && b6.indexerProg > 0.01;
          bi.scoreBar.scale.y = bh;
          bi.scoreBar.position.y = bi.yTop + 0.28 + bh / 2;
          bi.scoreMat.opacity = b6.indexerOpacity * 0.88;
          bi.blkLbl.material.opacity = b6.bracketOpacity * 0.95;
          bi.blkLblBg.bg.visible = b6.bracketOpacity > 0.005;
          bi.blkLblBg.bg.material.opacity = b6.bracketOpacity * bi.blkLblBg.opacityScale;
        }
        blkIdxMat.opacity = 0.45 * b6.indexerOpacity;
        for (const il of blkIdxLines) {
          il.line.visible = b6.indexerOpacity > 0.005;
          const cnt = Math.max(2, Math.round(il.totalVerts * b6.indexerProg));
          il.line.geometry.setDrawRange(0, cnt);
        }
        blkArc0.mesh.visible = b6.arcOpacity > 0.005 && b6.arcProg > 0.01;
        blkArc0.mat.opacity = b6.arcOpacity * (isLight ? 0.95 : 0.90);
        blkArc0.geo.setDrawRange(0, Math.round(blkArc0.segCount * b6.arcProg) * 6);
        blkArc1.mesh.visible = b6.arcOpacity > 0.005 && b6.arcProg > 0.01;
        blkArc1.mat.opacity = b6.arcOpacity * (isLight ? 0.90 : 0.82);
        blkArc1.geo.setDrawRange(0, Math.round(blkArc1.segCount * b6.arcProg) * 6);

        qwenLbl.visible = b6.labelOpacity > 0.005;
        qwenLbl.material.opacity = b6.labelOpacity;
        qwenBg.bg.visible = qwenLbl.visible;
        qwenBg.bg.material.opacity = b6.labelOpacity * qwenBg.opacityScale;
        qsaTag.visible = b6.labelOpacity > 0.005;
        qsaTag.material.opacity = b6.labelOpacity;
        qsaBg.bg.visible = qsaTag.visible;
        qsaBg.bg.material.opacity = b6.labelOpacity * qsaBg.opacityScale;
      }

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
