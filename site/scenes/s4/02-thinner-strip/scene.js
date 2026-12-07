// S4-02: A thinner cache (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-02-thinner-strip.md beat-for-beat:
//   - Beat 01: Grid + s1-09 KV cache stack behind it; row 5's slab glows, slides forward and widens to 2,048-number cache slab (4.0 u).
//   - Beat 02: 32-to-8 grouped-query head diagram above the slab; 4x wider unshared ghost (8,192 = 16.0 u) shows 4x savings.
//   - Beat 03: Grid fades to outlines; cache slab compresses to MLA latent (512 = 1.0 u) + separate position key (64 = 0.125 u).
//   - Beat 04: 8 rays rise to 8 illustrative head glyphs (of 128); transient K/V pairs form and dissolve cleanly (nothing cached per head).
//   - Beat 05: Linear rescaled bars from zero: 40,960 (full 128 heads) vs 576 (MLA), ~71x bracket.
//   - Beat 06: Shared KB/token axis from zero: Qwen3-4B (144 KB / 14.7 GB) vs DeepSeek-V3 as designed (69 KB / 7.0 GB).
//   - Beat 07: Kimi K3 93-tick strip (24 contiguous MLA-style + 69 fixed-state, with illustrative tag) + Beat 03 latent bar + 27 KB as served.

import {
  defineScene, THEMES, createGrid, createAxis, createBar, createBracket,
  makeLabel, disposeLabel, lerp,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_SCALE, WORLD_Y, GRID_SEED, FOCUS_ROW,
  STACK, SLAB, HEADS, MLA_HEADS, CMP5, CMP6, KIMI, DUST,
  colX, rowY, queryHeadX, kvHeadX, mlaHeadX, kimiTickX,
  masterFade, gridVisibility, stackState, mainSlabState,
  beat2State, beat2QueryAppear, beat2KvState, beat2LinkDraw,
  beat4State, beat4HeadState, beat5State, beat6State, beat7State, dustMotion,
} from './cues.js';

const WHO = 's4-02-thinner-strip';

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
    const additive = theme.blending === 'additive';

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
    const dynamicLines = (parent, nVerts, material, role) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nVerts * 3), 3));
      const l = new THREE.LineSegments(g, material);
      l.frustumCulled = false;
      l.userData.role = role;
      parent.add(l);
      return l;
    };
    const setSeg = (arr, n, a, b) => {
      arr[n * 6] = a[0]; arr[n * 6 + 1] = a[1]; arr[n * 6 + 2] = a[2];
      arr[n * 6 + 3] = b[0]; arr[n * 6 + 4] = b[1]; arr[n * 6 + 5] = b[2];
    };

    // =========================================================================
    // 1. Standard Series 1 Grid + Background KV Cache Stack (Beats 01-03)
    // =========================================================================
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;
    world.scale.setScalar(WORLD_SCALE);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect cell face & edge materials so Beat 03 can cleanly fade the grid to outlines
    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { row } = o.userData.gridCell;
      const back = o.children.find((c) => c.userData.role === 'back');
      const face = o.children.find((c) => c.userData.role === 'face');
      const edges = o.children.find((c) => c.userData.role === 'edges');
      cellRecords.push({ row, back, face, edges });
    });

    // Background KV cache stack behind the grid (layers 1..36, NEVER emb row 0)
    const stackGroup = new THREE.Group();
    stackGroup.position.z = STACK.z;
    world.add(stackGroup);

    const sliverGeo = geo(new THREE.PlaneGeometry(STACK.w, STACK.h));
    const kMat = mat(materials.stroke('attention'));
    const vMat = mat(materials.stroke('attention'));
    const focusKMat = mat(materials.stroke('attention'));
    const focusVMat = mat(materials.stroke('attention'));

    for (let i = 0; i < NX; i += 1) {
      for (let j = 1; j < NY; j += 1) {
        const isFocus = j === FOCUS_ROW;
        const km = new THREE.Mesh(sliverGeo, isFocus ? focusKMat : kMat);
        km.position.set(colX(i), rowY(j) + STACK.dy, 0);
        const vm = new THREE.Mesh(sliverGeo, isFocus ? focusVMat : vMat);
        vm.position.set(colX(i), rowY(j) - STACK.dy, 0);
        stackGroup.add(km, vm);
      }
    }

    const fL = colX(0) - STACK.w * 0.58;
    const fR = colX(NX - 1) + STACK.w * 0.58;
    const fB = rowY(1) - 0.44;
    const fT = rowY(NY - 1) + 0.44;
    const stackFrameGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(fL, fB, 0), new THREE.Vector3(fR, fB, 0),
      new THREE.Vector3(fR, fB, 0), new THREE.Vector3(fR, fT, 0),
      new THREE.Vector3(fR, fT, 0), new THREE.Vector3(fL, fT, 0),
      new THREE.Vector3(fL, fT, 0), new THREE.Vector3(fL, fB, 0),
    ]));
    const stackFrameMat = mat(materials.line('attention'));
    stackGroup.add(new THREE.LineSegments(stackFrameGeo, stackFrameMat));

    const cacheTitle = label(stackGroup, 'KV cache', { height: 0.58, color: theme.attention, weight: 600, role: 'cacheLabel' });
    leftAlign(cacheTitle, fL, fT + 0.48, 0);
    const kLbl = label(stackGroup, 'K', { height: 0.46, color: theme.attention, weight: 600, role: 'cacheLabel' });
    const vLbl = label(stackGroup, 'V', { height: 0.46, color: theme.attention, weight: 500, role: 'cacheLabel' });
    kLbl.position.set(fL - 0.48, rowY(NY - 1) + STACK.dy + 0.05, 0);
    vLbl.position.set(fL - 0.48, rowY(NY - 1) - STACK.dy - 0.05, 0);

    // =========================================================================
    // 2. Focus Cache Slab -> MLA Latent Bar + Position Key (Beats 01-04)
    // =========================================================================
    const slabStage = top(new THREE.Group());

    // Backing plate behind slab during Beat 01 so slab + readout + model label read crisply over the dimmed grid
    const slabBackdropGeo = geo(new THREE.PlaneGeometry(7.6, 2.75));
    const slabBackdropMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const slabBackdrop = new THREE.Mesh(slabBackdropGeo, slabBackdropMat);
    slabBackdrop.position.set(0, SLAB.y - 0.05, SLAB.z - 0.08);
    slabStage.add(slabBackdrop);

    // Main slab (unit width plane scaled dynamically to w; split into top K band + bottom V band in GQA, unified in MLA)
    const unitPlane = geo(new THREE.PlaneGeometry(1, 1));
    const unitEdge = geo(new THREE.EdgesGeometry(unitPlane));

    const mainSlabGroup = new THREE.Group();
    slabStage.add(mainSlabGroup);

    const slabSolidMat = mat(materials.figureFill('attention'));
    const slabTopMat = mat(materials.figureFill('attention'));
    const slabBotMat = mat(materials.figureFill('attention'));
    const slabEdgeMat = mat(materials.figureLine('attention'));

    const slabSolid = new THREE.Mesh(unitPlane, slabSolidMat);
    const slabTop = new THREE.Mesh(unitPlane, slabTopMat);
    const slabBot = new THREE.Mesh(unitPlane, slabBotMat);
    const slabEdge = new THREE.LineSegments(unitEdge, slabEdgeMat);
    slabEdge.position.z = 0.02;
    mainSlabGroup.add(slabSolid, slabTop, slabBot, slabEdge);

    // Center divider line between K and V inside GQA slab (fades as it compresses into unified MLA latent)
    const kvDivGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, 0, 0.03), new THREE.Vector3(0.5, 0, 0.03),
    ]));
    const kvDivMat = tinted(mat(materials.figureLine('ink')), theme.bg);
    const kvDiv = new THREE.Line(kvDivGeo, kvDivMat);
    mainSlabGroup.add(kvDiv);

    // Separate small Position Key block (64 numbers = 0.125 units)
    const posKeyGroup = new THREE.Group();
    slabStage.add(posKeyGroup);
    const posKeyFillMat = mat(materials.figureFill('attention'));
    const posKeyEdgeMat = mat(materials.figureLine('ink'));
    const posKeyMesh = new THREE.Mesh(unitPlane, posKeyFillMat);
    posKeyMesh.scale.set(SLAB.posKeyW, SLAB.h, 1);
    const posKeyEdge = new THREE.LineSegments(unitEdge, posKeyEdgeMat);
    posKeyEdge.scale.set(SLAB.posKeyW, SLAB.h, 1);
    posKeyEdge.position.z = 0.02;
    posKeyGroup.add(posKeyMesh, posKeyEdge);

    // Beat 03: Faint 4.0-unit GQA outline behind the compressed latent bar so 4x reduction is visually undeniable
    const gqaRefGroup = new THREE.Group();
    gqaRefGroup.position.set(0, SLAB.y, SLAB.z - 0.04);
    slabStage.add(gqaRefGroup);
    const gqaRefEdgeMat = mat(materials.figureLine('dim'));
    const gqaRefEdge = new THREE.LineSegments(unitEdge, gqaRefEdgeMat);
    gqaRefEdge.scale.set(SLAB.gqaW, SLAB.h, 1);
    gqaRefGroup.add(gqaRefEdge);
    const gqaRefLbl = label(gqaRefGroup, 'GQA: 2,048', { height: 0.30, color: theme.dim, weight: 500, role: 'slabNote' });
    rightAlign(gqaRefLbl, SLAB.gqaW / 2, SLAB.h / 2 + 0.28, 0.02);

    // Slab readouts & model labels
    const beat1Readout = label(slabStage, '2,048 numbers per word per layer', { height: 0.44, color: theme.ink, weight: 600, role: 'readout' });
    beat1Readout.position.set(0, SLAB.y - 0.92, SLAB.z + 0.05);

    const qwenModelLbl = label(slabStage, 'Qwen3-4B (Series 1), one layer', { height: 0.36, color: theme.dim, weight: 500, role: 'modelLabel' });
    qwenModelLbl.position.set(0, SLAB.y + 0.85, SLAB.z + 0.05);

    const dsModelLbl = label(slabStage, 'DeepSeek-V3 (2024), one layer', { height: 0.40, color: theme.dim, weight: 600, role: 'modelLabel' });
    dsModelLbl.position.set(0, 4.18, SLAB.z);

    // Beat 03-04 MLA part labels with crisp leader ticks (non-overlapping!)
    const latentLbl = label(slabStage, 'latent (512)', { height: 0.36, color: theme.attention, weight: 600, role: 'mlaLabel' });
    const posKeyLbl = label(slabStage, 'position key (64)', { height: 0.36, color: theme.ink, weight: 600, role: 'mlaLabel' });
    const leaderMat = mat(materials.figureLine('dim'));
    const mlaLeaders = dynamicLines(slabStage, 4, leaderMat, 'mlaLeaders');

    const beat3Readout = label(slabStage, '576 numbers per word per layer', { height: 0.42, color: theme.ink, weight: 600, role: 'readout' });
    beat3Readout.position.set(0, -0.35, SLAB.z + 0.05);

    const beat4BottomNote = label(slabStage, 'only the latent and position key are cached', { height: 0.33, color: theme.dim, weight: 500, role: 'note' });
    beat4BottomNote.position.set(0, -0.78, SLAB.z + 0.05);

    // =========================================================================
    // 3. Beat 02: Head Grouping Diagram (32 -> 8) + 16-Unit Unshared Ghost
    // =========================================================================
    const beat2Group = top(new THREE.Group());
    beat2Group.position.z = SLAB.z;

    const qGeo = geo(new THREE.PlaneGeometry(HEADS.qSize, HEADS.qSize));
    const kvStripGeo = geo(new THREE.PlaneGeometry(HEADS.kvW, HEADS.kvStripH));
    const qGlyphMat = mat(materials.figureFill('attention'));
    const kvKMat = mat(materials.figureFill('attention'));
    const kvVMat = mat(materials.figureFill('attention'));

    const qGlyphs = [];
    for (let k = 0; k < HEADS.query; k += 1) {
      const m = new THREE.Mesh(qGeo, qGlyphMat);
      m.position.set(queryHeadX(k), HEADS.qY, 0);
      beat2Group.add(m);
      qGlyphs.push(m);
    }

    const kvGlyphs = [];
    for (let g = 0; g < HEADS.kv; g += 1) {
      const grp = new THREE.Group();
      grp.position.set(kvHeadX(g), HEADS.kvY, 0);
      const km = new THREE.Mesh(kvStripGeo, kvKMat);
      km.position.y = HEADS.kvStripH * 0.72;
      const vm = new THREE.Mesh(kvStripGeo, kvVMat);
      vm.position.y = -HEADS.kvStripH * 0.72;
      grp.add(km, vm);
      beat2Group.add(grp);
      kvGlyphs.push(grp);
    }

    const gqaLinkMats = [];
    const gqaLinks = [];
    for (let g = 0; g < HEADS.kv; g += 1) {
      const lm = mat(materials.line('attention'));
      gqaLinkMats.push(lm);
      const l = dynamicLines(beat2Group, HEADS.perKv * 2, lm, 'gqaLinks');
      gqaLinks.push({ l, g });
    }

    const headTitle = label(beat2Group, 'Grouped-query attention (32 query to 8 KV heads)', { height: 0.42, color: theme.ink, weight: 600, role: 'headTitle' });
    headTitle.position.set(0, 4.15, 0);
    const qRowLbl = label(beat2Group, '32 queries', { height: 0.30, color: theme.dim, weight: 500, role: 'headRow' });
    const kvRowLbl = label(beat2Group, '8 KV', { height: 0.30, color: theme.dim, weight: 500, role: 'headRow' });
    rightAlign(qRowLbl, queryHeadX(0) - 0.38, HEADS.qY, 0);
    rightAlign(kvRowLbl, queryHeadX(0) - 0.38, HEADS.kvY, 0);

    // 16-unit unshared ghost slab (8,192 numbers = 16.0 units, muted outline + 4 equal quarter ticks)
    const ghostGroup = new THREE.Group();
    ghostGroup.position.set(0, SLAB.y, -0.04);
    beat2Group.add(ghostGroup);

    const ghostFillMat = mat(materials.figureFill('dim'));
    const ghostEdgeMat = mat(materials.figureLine('dim'));
    const ghostFill = new THREE.Mesh(unitPlane, ghostFillMat);
    const ghostEdge = new THREE.LineSegments(unitEdge, ghostEdgeMat);
    ghostGroup.add(ghostFill, ghostEdge);

    // 3 internal quarter dividers at -4, 0, +4 inside the 16-unit ghost ([-8, +8])
    const quarterPts = [];
    for (const qx of [-4, 0, 4]) {
      quarterPts.push(new THREE.Vector3(qx, -SLAB.h / 2, 0.01), new THREE.Vector3(qx, SLAB.h / 2, 0.01));
    }
    const quarterGeo = geo(new THREE.BufferGeometry().setFromPoints(quarterPts));
    const quarterMat = mat(materials.figureLine('dim'));
    const quarterLines = new THREE.LineSegments(quarterGeo, quarterMat);
    ghostGroup.add(quarterLines);

    const unsharedLbl = label(beat2Group, 'without sharing: 8,192 numbers', { height: 0.38, color: theme.dim, weight: 500, role: 'ghostLabel' });
    rightAlign(unsharedLbl, 8.0, SLAB.y - 0.72, 0.02);
    const sharedLbl = label(beat2Group, 'with sharing: 2,048 (4x thinner)', { height: 0.40, color: theme.ink, weight: 600, role: 'ghostLabel' });
    leftAlign(sharedLbl, -8.0, SLAB.y - 0.72, 0.02);

    // =========================================================================
    // 4. Beat 04: 8 Rays + 8 Illustrative Head Glyphs + Transient K/V Pairs
    // =========================================================================
    const beat4Group = top(new THREE.Group());
    beat4Group.position.z = SLAB.z;

    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    const headBoxGeo = geo(new THREE.PlaneGeometry(MLA_HEADS.boxW, MLA_HEADS.boxH));
    const headBoxEdgeGeo = geo(new THREE.EdgesGeometry(headBoxGeo));
    const tmpKvGeo = geo(new THREE.PlaneGeometry(MLA_HEADS.kvW, MLA_HEADS.kvH));

    const mlaHeads = [];
    for (let h = 0; h < MLA_HEADS.count; h += 1) {
      const hx = mlaHeadX(h);
      const rayMat = mat(materials.line('attention'));
      const rayLine = dynamicLines(beat4Group, 2, rayMat, 'mlaRay');

      // Subtle dashed/thin line from position key to head
      const posRayMat = mat(materials.figureLine('dim'));
      const posRayLine = dynamicLines(beat4Group, 2, posRayMat, 'posRay');

      // Head glyph
      const hGrp = new THREE.Group();
      hGrp.position.set(hx, MLA_HEADS.y, 0.02);
      const hFillMat = mat(materials.figureFill('attention'));
      const hEdgeMat = mat(materials.figureLine('attention'));
      hGrp.add(new THREE.Mesh(headBoxGeo, hFillMat), new THREE.LineSegments(headBoxEdgeGeo, hEdgeMat));
      const hTxt = label(hGrp, `h${h + 1}`, { height: 0.26, color: theme.ink, weight: 600, role: 'headId' });
      hTxt.position.set(0, 0, 0.02);
      beat4Group.add(hGrp);

      // Transient K & V pair that forms above the head and dissolves within 0.8 s
      const kvGrp = new THREE.Group();
      kvGrp.position.set(hx, MLA_HEADS.y + 0.56, 0.04);
      const tKMat = mat(materials.figureFill('dim'));
      const tVMat = mat(materials.figureFill('dim'));
      const tK = new THREE.Mesh(tmpKvGeo, tKMat);
      tK.position.y = MLA_HEADS.kvGap;
      const tV = new THREE.Mesh(tmpKvGeo, tVMat);
      tV.position.y = -MLA_HEADS.kvGap;
      const tKLbl = label(kvGrp, 'K', { height: 0.22, color: theme.ink, weight: 600, role: 'tmpKV' });
      const tVLbl = label(kvGrp, 'V', { height: 0.22, color: theme.dim, weight: 500, role: 'tmpKV' });
      tKLbl.position.set(MLA_HEADS.kvW / 2 + 0.16, MLA_HEADS.kvGap, 0.02);
      tVLbl.position.set(MLA_HEADS.kvW / 2 + 0.16, -MLA_HEADS.kvGap, 0.02);
      kvGrp.add(tK, tV);
      beat4Group.add(kvGrp);

      // Ray packet
      const pktMat = mat(materials.packet(pktTex));
      const pkt = new THREE.Sprite(pktMat);
      pkt.scale.set(0.55, 0.55, 1);
      beat4Group.add(pkt);

      mlaHeads.push({
        h, hx, rayLine, rayMat, posRayLine, posRayMat,
        hGrp, hFillMat, hEdgeMat, hTxt,
        kvGrp, tKMat, tVMat, tKLbl, tVLbl, pkt, pktMat,
      });
    }

    const headSubsetLbl = label(beat4Group, '8 of 128 heads shown (illustrative)', { height: 0.35, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    headSubsetLbl.position.set(0, 3.62, 0.02);
    const upProjLbl = label(beat4Group, 'up-projections', { height: 0.32, color: theme.dim, weight: 500, role: 'upProjLabel' });
    upProjLbl.position.set(-4.5, 1.48, 0.02);

    // =========================================================================
    // 5. Beat 05: Width Comparison from Zero (40,960 vs 576 -> ~71x)
    // =========================================================================
    const beat5Group = top(new THREE.Group());

    const b5Header = label(beat5Group, 'DeepSeek-V3 (2024), numbers per layer per token', { height: 0.42, color: theme.dim, weight: 600, role: 'chartTitle' });
    leftAlign(b5Header, CMP5.x0, 5.15, 0);

    const b5Axis = createAxis({
      THREE, parent: beat5Group, materials, theme,
      scale: { type: 'linear', min: 0, max: CMP5.maxVal },
      length: CMP5.length, orientation: 'x',
      origin: [CMP5.x0, CMP5.axisY],
      ticks: [0, 10000, 20000, 30000, 40000],
      format: (v) => (v === 0 ? '0' : `${v / 1000}k`),
      title: 'numbers per layer per token (rescaled axis, from 0)',
      tickSize: 0.16,
      labelHeight: 0.32,
    });
    disposers.push(() => b5Axis.dispose());

    const b5FullBar = createBar({
      THREE, parent: beat5Group, materials, theme,
      origin: [CMP5.x0, CMP5.fullY],
      length: CMP5.fullLen,
      thickness: CMP5.barH,
      variant: 'outline',
      token: 'dim',
    });
    disposers.push(() => b5FullBar.dispose());

    const b5MlaBar = createBar({
      THREE, parent: beat5Group, materials, theme,
      origin: [CMP5.x0, CMP5.mlaY],
      length: CMP5.mlaLen,
      thickness: CMP5.barH,
      variant: 'fill',
      token: 'attention',
    });
    disposers.push(() => b5MlaBar.dispose());

    const b5Bracket = createBracket({
      THREE, parent: beat5Group, materials, theme,
      from: [CMP5.x0 + CMP5.mlaLen, CMP5.bracketY],
      to: [CMP5.x0 + CMP5.fullLen, CMP5.bracketY],
      heads: 'double',
      token: 'dim',
      head: 0.18,
      label: 'about 71x',
      labelHeight: 0.40,
    });
    disposers.push(() => b5Bracket.dispose());

    const b5FullCat = label(beat5Group, 'full keys and values, 128 heads', { height: 0.36, color: theme.dim, weight: 500, role: 'barLabel' });
    leftAlign(b5FullCat, CMP5.x0, CMP5.fullY + 0.58);
    const b5FullVal = label(beat5Group, '40,960', { height: 0.44, color: theme.ink, weight: 600, role: 'barValue' });
    leftAlign(b5FullVal, CMP5.x0 + CMP5.fullLen + 0.32, CMP5.fullY);

    const b5MlaCat = label(beat5Group, 'MLA (512 latent + 64 position key)', { height: 0.36, color: theme.ink, weight: 600, role: 'barLabel' });
    leftAlign(b5MlaCat, CMP5.x0, CMP5.mlaY + 0.58);
    const b5MlaVal = label(beat5Group, '576', { height: 0.46, color: theme.attention, weight: 600, role: 'barValue' });
    leftAlign(b5MlaVal, CMP5.x0 + CMP5.mlaLen + 0.30, CMP5.mlaY);

    // =========================================================================
    // 6. Beat 06: Two-Model KB/token Comparison from Zero (144 KB vs 69 KB)
    // =========================================================================
    const beat6Group = top(new THREE.Group());

    const b6Header = label(beat6Group, 'Cache size per token across models (bf16)', { height: 0.42, color: theme.dim, weight: 600, role: 'chartTitle' });
    leftAlign(b6Header, CMP6.x0, 5.35, 0);

    const b6Axis = createAxis({
      THREE, parent: beat6Group, materials, theme,
      scale: { type: 'linear', min: 0, max: CMP6.maxVal },
      length: CMP6.length, orientation: 'x',
      origin: [CMP6.x0, CMP6.axisY],
      ticks: [0, 50, 100, 150],
      format: (v) => (v === 0 ? '0' : `${v} KB`),
      title: 'KB per token (shared axis, from 0)',
      tickSize: 0.16,
      labelHeight: 0.32,
    });
    disposers.push(() => b6Axis.dispose());

    const b6QwenBar = createBar({
      THREE, parent: beat6Group, materials, theme,
      origin: [CMP6.x0, CMP6.qwenY],
      length: CMP6.qwenLen,
      thickness: CMP6.barH,
      variant: 'fill',
      token: 'dim',
    });
    disposers.push(() => b6QwenBar.dispose());

    const b6DsBar = createBar({
      THREE, parent: beat6Group, materials, theme,
      origin: [CMP6.x0, CMP6.dsY],
      length: CMP6.dsLen,
      thickness: CMP6.barH,
      variant: 'fill',
      token: 'attention',
    });
    disposers.push(() => b6DsBar.dispose());

    const b6QwenCat = label(beat6Group, 'Qwen3-4B, 4 billion parameters', { height: 0.38, color: theme.ink, weight: 500, role: 'barLabel' });
    leftAlign(b6QwenCat, CMP6.x0, CMP6.qwenY + 0.58);
    const b6QwenVal = label(beat6Group, '144 KB', { height: 0.48, color: theme.ink, weight: 600, role: 'barValue' });
    leftAlign(b6QwenVal, CMP6.x0 + CMP6.qwenLen + 0.32, CMP6.qwenY);
    const b6QwenTot = label(beat6Group, '14.7 GB at 100,000 tokens', { height: 0.34, color: theme.dim, weight: 500, role: 'barTotal' });
    leftAlign(b6QwenTot, CMP6.x0, CMP6.qwenY - 0.58);

    const b6DsCat = label(beat6Group, 'DeepSeek-V3, 671 billion parameters (as designed)', { height: 0.38, color: theme.ink, weight: 600, role: 'barLabel' });
    leftAlign(b6DsCat, CMP6.x0, CMP6.dsY + 0.58);
    const b6DsVal = label(beat6Group, '69 KB', { height: 0.48, color: theme.attention, weight: 600, role: 'barValue' });
    leftAlign(b6DsVal, CMP6.x0 + CMP6.dsLen + 0.32, CMP6.dsY);
    const b6DsTot = label(beat6Group, '7.0 GB at 100,000 tokens (as designed)', { height: 0.34, color: theme.dim, weight: 500, role: 'barTotal' });
    leftAlign(b6DsTot, CMP6.x0, CMP6.dsY - 0.58);

    // =========================================================================
    // 7. Beat 07: Kimi K3 (2026) 93-Tick Strip + Latent Bar + 27 KB as served
    // =========================================================================
    const beat7Group = top(new THREE.Group());

    const k3Title = label(beat7Group, 'Kimi K3 (2026): 24 of 93 layers keep an MLA-style cache', { height: 0.44, color: theme.ink, weight: 600, role: 'kimiTitle' });
    k3Title.position.set(0, 3.85, 0);

    const tickGeo = geo(new THREE.PlaneGeometry(KIMI.tickW, KIMI.tickH));
    const k3Ticks = [];
    for (let i = 0; i < KIMI.total; i += 1) {
      const isMla = i < KIMI.mlaCount; // grouped contiguously (24 left, 69 right) so counts never imply positions!
      const m = mat(materials.figureFill(isMla ? 'attention' : 'dim'));
      const mesh = new THREE.Mesh(tickGeo, m);
      mesh.position.set(kimiTickX(i), KIMI.stripY, 0);
      beat7Group.add(mesh);
      k3Ticks.push({ i, isMla, mesh, mat: m });
    }

    // Group brackets & labels under the 24 and 69 contiguous tick blocks
    const mlaX0 = kimiTickX(0) - KIMI.tickW / 2;
    const mlaX1 = kimiTickX(KIMI.mlaCount - 1) + KIMI.tickW / 2;
    const fixX0 = kimiTickX(KIMI.mlaCount) - KIMI.tickW / 2;
    const fixX1 = kimiTickX(KIMI.total - 1) + KIMI.tickW / 2;
    const bY = KIMI.stripY - KIMI.tickH / 2 - 0.24;

    const k3BracketMat = mat(materials.figureLine('attention'));
    const k3FixBracketMat = mat(materials.figureLine('dim'));
    const makeSpanBracket = (xA, xB, y, bMat) => {
      const g = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xA, y + 0.14, 0), new THREE.Vector3(xA, y, 0),
        new THREE.Vector3(xA, y, 0), new THREE.Vector3(xB, y, 0),
        new THREE.Vector3(xB, y, 0), new THREE.Vector3(xB, y + 0.14, 0),
      ]));
      const ls = new THREE.LineSegments(g, bMat);
      beat7Group.add(ls);
      return ls;
    };
    makeSpanBracket(mlaX0, mlaX1, bY, k3BracketMat);
    makeSpanBracket(fixX0, fixX1, bY, k3FixBracketMat);

    const k3MlaCountLbl = label(beat7Group, '24 MLA-style layers', { height: 0.34, color: theme.attention, weight: 600, role: 'kimiCount' });
    k3MlaCountLbl.position.set((mlaX0 + mlaX1) / 2, bY - 0.38, 0);
    const k3FixCountLbl = label(beat7Group, '69 fixed-state layers', { height: 0.34, color: theme.dim, weight: 500, role: 'kimiCount' });
    k3FixCountLbl.position.set((fixX0 + fixX1) / 2, bY - 0.38, 0);

    // Beat 03-scale latent bar beside "27 KB per token as served"
    const k3LatentGrp = new THREE.Group();
    k3LatentGrp.position.set(-4.2, KIMI.latentY, 0);
    beat7Group.add(k3LatentGrp);

    const k3LatFillMat = mat(materials.figureFill('attention'));
    const k3LatEdgeMat = mat(materials.figureLine('ink'));
    const k3LatBar = new THREE.Mesh(unitPlane, k3LatFillMat);
    k3LatBar.scale.set(SLAB.latentW, SLAB.h, 1);
    const k3PosBar = new THREE.Mesh(unitPlane, k3LatFillMat);
    k3PosBar.scale.set(SLAB.posKeyW, SLAB.h, 1);
    k3PosBar.position.x = SLAB.latentW / 2 + SLAB.posGap + SLAB.posKeyW / 2;
    const k3PosEdge = new THREE.LineSegments(unitEdge, k3LatEdgeMat);
    k3PosEdge.scale.set(SLAB.posKeyW, SLAB.h, 1);
    k3PosEdge.position.set(k3PosBar.position.x, 0, 0.02);
    k3LatentGrp.add(k3LatBar, k3PosBar, k3PosEdge);

    const k3LatSub = label(k3LatentGrp, '512 + 64', { height: 0.28, color: theme.dim, weight: 500, role: 'kimiNote' });
    k3LatSub.position.set(0.12, -0.52, 0);

    const k3Readout = label(beat7Group, '27 KB per token as served', { height: 0.50, color: theme.ink, weight: 600, role: 'kimiReadout' });
    leftAlign(k3Readout, -2.6, KIMI.latentY, 0);

    // Verbatim illustrative tag (split cleanly into 2 lines to satisfy 64-char label cap)
    const k3Tag1 = label(beat7Group, 'illustrative: ticks show the 24 and 69 counts,', { height: 0.30, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    const k3Tag2 = label(beat7Group, 'not their positions', { height: 0.30, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    k3Tag1.position.set(0, -2.15, 0);
    k3Tag2.position.set(0, -2.55, 0);

    // =========================================================================
    // 8. Background Dust
    // =========================================================================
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

    // =========================================================================
    // Update (pure function of t)
    // =========================================================================
    const dimColor = new THREE.Color(theme.dim);
    const attColor = new THREE.Color(theme.attention);
    const tmpColor = new THREE.Color();

    const gridState = {
      build: () => (gridVisibility(now).cellDim > 0.004 ? 1 : 0),
      dim: () => gridVisibility(now).cellDim,
      glow: (i, j) => (j === FOCUS_ROW ? stackState(now).focusGlow * 0.9 : 0),
      tokenOpacity: () => gridVisibility(now).tokenOp,
      rowLabelOpacity: () => gridVisibility(now).rowLabelOp,
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid + Background KV Cache Stack
      const gv = gridVisibility(t);
      const ss = stackState(t);
      world.visible = gv.cellDim > 0.004 || ss.opacity > 0.004;
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        if (rec.face) rec.face.material.opacity *= gv.faceMult;
        if (rec.back) rec.back.material.opacity *= gv.faceMult;
        if (rec.edges) rec.edges.material.opacity *= gv.edgeMult;
      }

      stackGroup.visible = ss.opacity > 0.004;
      kMat.opacity = STACK.kOpacity * ss.opacity;
      vMat.opacity = STACK.vOpacity * ss.opacity;
      focusKMat.opacity = Math.min(1, (STACK.kOpacity + ss.focusGlow * 0.45) * ss.opacity);
      focusVMat.opacity = Math.min(1, (STACK.vOpacity + ss.focusGlow * 0.45) * ss.opacity);
      stackFrameMat.opacity = 0.45 * ss.opacity;
      cacheTitle.material.opacity = ss.labelOpacity;
      kLbl.material.opacity = ss.labelOpacity;
      vLbl.material.opacity = ss.labelOpacity;

      // 2. Main Cache Slab -> MLA Latent Bar + Position Key
      const ms = mainSlabState(t);
      slabStage.visible = ms.opacity > 0.004 || ms.dsModelOp > 0.004;

      mainSlabGroup.visible = ms.opacity > 0.004;
      mainSlabGroup.position.set(ms.x, ms.y, ms.z);
      mainSlabGroup.scale.set(Math.max(ms.w, 1e-4), Math.max(ms.h, 1e-4), 1);

      const kvSplit = ms.kvBandSplit;
      slabSolid.visible = kvSplit < 0.99;
      slabSolidMat.opacity = (1 - kvSplit) * 0.92 * ms.opacity;
      slabTop.visible = kvSplit > 0.01;
      slabBot.visible = kvSplit > 0.01;
      slabTop.scale.set(1, 0.48, 1);
      slabTop.position.set(0, 0.25, 0);
      slabBot.scale.set(1, 0.48, 1);
      slabBot.position.set(0, -0.25, 0);
      slabTopMat.opacity = kvSplit * 0.92 * ms.opacity;
      slabBotMat.opacity = kvSplit * 0.56 * ms.opacity;
      slabEdgeMat.opacity = 0.95 * ms.opacity;
      kvDiv.visible = kvSplit > 0.05;
      kvDivMat.opacity = kvSplit * 0.85 * ms.opacity;

      // Subtle backdrop behind Beat 01 slab & readout while grid is visible behind it
      const backdropOp = ms.beat1ReadoutOp * (1 - beat2State(t).diagramOp) * (additive ? 0.72 : 0.82);
      slabBackdrop.visible = backdropOp > 0.01;
      slabBackdropMat.opacity = backdropOp;

      // Position key block
      posKeyGroup.visible = ms.posKeyOpacity > 0.004;
      posKeyGroup.position.set(ms.posKeyX, ms.y, ms.z);
      posKeyFillMat.opacity = 0.92 * ms.posKeyOpacity;
      posKeyEdgeMat.opacity = 0.85 * ms.posKeyOpacity;

      // Beat 03 faint 4.0-unit GQA reference ghost tracks slab Y
      gqaRefGroup.visible = ms.gqaRefOpacity > 0.004;
      gqaRefGroup.position.y = ms.y;
      gqaRefEdgeMat.opacity = 0.45 * ms.gqaRefOpacity;
      gqaRefLbl.material.opacity = 0.75 * ms.gqaRefOpacity;

      // Labels & leaders (tight vertical spacing so Beat 04 clears glossary chips completely!)
      beat1Readout.material.opacity = ms.beat1ReadoutOp;
      qwenModelLbl.material.opacity = ms.qwenModelOp;
      dsModelLbl.material.opacity = ms.dsModelOp;
      beat3Readout.material.opacity = ms.beat3ReadoutOp;
      beat4BottomNote.material.opacity = ms.beat4NoteOp;

      const latLblX = ms.x - 1.75;
      const latLblY = ms.y - 0.72;
      const pkLblX = ms.posKeyX + 2.25;
      const pkLblY = ms.y - 0.72;
      latentLbl.position.set(latLblX, latLblY, ms.z + 0.04);
      posKeyLbl.position.set(pkLblX, pkLblY, ms.z + 0.04);
      latentLbl.material.opacity = ms.mlaLabelOp;
      posKeyLbl.material.opacity = ms.mlaLabelOp;

      mlaLeaders.visible = ms.mlaLabelOp > 0.01;
      leaderMat.opacity = 0.70 * ms.mlaLabelOp;
      if (mlaLeaders.visible) {
        const la = mlaLeaders.geometry.getAttribute('position');
        setSeg(la.array, 0, [ms.x, ms.y - ms.h / 2 - 0.04, ms.z], [latLblX + 0.45, latLblY + 0.22, ms.z]);
        setSeg(la.array, 1, [ms.posKeyX, ms.y - ms.h / 2 - 0.04, ms.z], [pkLblX - 0.55, pkLblY + 0.22, ms.z]);
        la.needsUpdate = true;
      }

      // 3. Beat 02: Head Grouping Diagram + Unshared Ghost
      const b2 = beat2State(t);
      beat2Group.visible = b2.diagramOp > 0.004 || b2.ghostOp > 0.004;
      qGlyphMat.opacity = 0.92 * b2.diagramOp;
      kvKMat.opacity = 0.95 * b2.diagramOp;
      kvVMat.opacity = 0.52 * b2.diagramOp;
      headTitle.material.opacity = b2.titleOp;
      qRowLbl.material.opacity = b2.diagramOp;
      kvRowLbl.material.opacity = b2.diagramOp;

      for (let k = 0; k < HEADS.query; k += 1) {
        const a = beat2QueryAppear(t, k);
        qGlyphs[k].visible = a > 0.01 && b2.diagramOp > 0.004;
        qGlyphs[k].scale.setScalar(Math.max(a, 1e-4));
      }
      for (let g = 0; g < HEADS.kv; g += 1) {
        const ks = beat2KvState(t, g);
        kvGlyphs[g].visible = ks.appear > 0.01 && b2.diagramOp > 0.004;
        kvGlyphs[g].scale.setScalar(Math.max(ks.appear * (1 + 0.26 * ks.pulse), 1e-4));
        gqaLinkMats[g].opacity = (additive ? 0.55 + 0.40 * ks.pulse : 0.72 + 0.25 * ks.pulse) * b2.diagramOp;
      }
      for (const { l, g } of gqaLinks) {
        const lp = l.geometry.getAttribute('position');
        let any = 0;
        const bx = kvHeadX(g);
        const by = HEADS.kvY + HEADS.kvStripH * 1.35 + 0.04;
        for (let d = 0; d < HEADS.perKv; d += 1) {
          const k = g * HEADS.perKv + d;
          const dr = beat2LinkDraw(t, k);
          any = Math.max(any, dr);
          const ax = queryHeadX(k);
          const ay = HEADS.qY - HEADS.qSize / 2 - 0.04;
          setSeg(lp.array, d, [ax, ay, 0], [lerp(ax, bx, dr), lerp(ay, by, dr), 0]);
        }
        lp.needsUpdate = true;
        l.visible = any > 0 && b2.diagramOp > 0.004;
      }

      // 16-unit unshared ghost slab
      ghostGroup.visible = b2.ghostOp > 0.004;
      const gw = Math.max(SLAB.unsharedW * b2.ghostGrow, 1e-4);
      ghostFill.scale.set(gw, SLAB.h, 1);
      ghostFill.position.x = -SLAB.unsharedW / 2 + gw / 2;
      ghostEdge.scale.set(gw, SLAB.h, 1);
      ghostEdge.position.x = ghostFill.position.x;
      ghostFillMat.opacity = (additive ? 0.14 : 0.16) * b2.ghostOp;
      ghostEdgeMat.opacity = 0.78 * b2.ghostOp;
      quarterLines.visible = b2.ghostGrow > 0.92;
      quarterMat.opacity = 0.45 * b2.ghostOp;
      unsharedLbl.material.opacity = b2.ghostOp;
      sharedLbl.material.opacity = b2.sharedHi;

      // 4. Beat 04: 8 Rays + 8 Head Glyphs + Transient K/V Pairs
      const b4 = beat4State(t);
      beat4Group.visible = b4.opacity > 0.004;
      headSubsetLbl.material.opacity = b4.labelOp;
      upProjLbl.material.opacity = b4.labelOp;

      const latTopY = ms.y + ms.h / 2 + 0.03;
      const headBotY = MLA_HEADS.y - MLA_HEADS.boxH / 2 - 0.03;
      for (const mh of mlaHeads) {
        const hs = beat4HeadState(t, mh.h);
        const rx = ms.x + ((mh.h / (MLA_HEADS.count - 1)) - 0.5) * (SLAB.latentW * 0.72);

        mh.rayLine.visible = hs.rayProg > 0.005 && b4.opacity > 0.004;
        mh.rayMat.opacity = (additive ? 0.62 : 0.80) * b4.opacity;
        if (mh.rayLine.visible) {
          const rp = mh.rayLine.geometry.getAttribute('position');
          setSeg(rp.array, 0, [rx, latTopY, 0], [lerp(rx, mh.hx, hs.rayProg), lerp(latTopY, headBotY, hs.rayProg), 0]);
          rp.needsUpdate = true;
        }

        mh.posRayLine.visible = hs.rayProg > 0.3 && b4.opacity > 0.004;
        mh.posRayMat.opacity = 0.32 * b4.opacity * hs.rayProg;
        if (mh.posRayLine.visible) {
          const pp = mh.posRayLine.geometry.getAttribute('position');
          setSeg(pp.array, 0, [ms.posKeyX, latTopY, -0.02], [lerp(ms.posKeyX, mh.hx + 0.16, hs.rayProg), lerp(latTopY, headBotY, hs.rayProg), -0.02]);
          pp.needsUpdate = true;
        }

        mh.hGrp.visible = hs.headAppear > 0.01;
        mh.hGrp.scale.setScalar(Math.max(hs.headAppear, 1e-4));
        mh.hFillMat.opacity = (additive ? 0.22 : 0.20) * hs.headAppear;
        mh.hEdgeMat.opacity = 0.90 * hs.headAppear;
        mh.hTxt.material.opacity = hs.headAppear;

        mh.kvGrp.visible = hs.kvOpacity > 0.01;
        mh.kvGrp.position.y = MLA_HEADS.y + 0.50 + hs.kvRise;
        mh.tKMat.opacity = 0.85 * hs.kvOpacity;
        mh.tVMat.opacity = 0.52 * hs.kvOpacity;
        mh.tKLbl.material.opacity = hs.kvOpacity;
        mh.tVLbl.material.opacity = hs.kvOpacity;

        mh.pkt.visible = hs.pktOpacity > 0.01;
        mh.pkt.position.set(lerp(rx, mh.hx, hs.pktU), lerp(latTopY, headBotY, hs.pktU), 0.06);
        mh.pktMat.opacity = hs.pktOpacity;
      }

      // 5. Beat 05: Width Comparison from Zero (40,960 vs 576)
      const b5 = beat5State(t);
      beat5Group.visible = b5.axisOp > 0.004;
      b5Header.material.opacity = b5.axisOp;
      b5Axis.update(t, { opacity: b5.axisOp });
      b5FullBar.update(t, { progress: b5.fullProg, opacity: b5.fullOp });
      b5MlaBar.update(t, { progress: b5.mlaProg, opacity: b5.mlaOp });
      b5Bracket.update(t, { progress: b5.bracketProg, opacity: b5.bracketOp });
      b5FullCat.material.opacity = b5.fullOp;
      b5FullVal.material.opacity = b5.fullValOp;
      b5MlaCat.material.opacity = b5.mlaOp;
      b5MlaVal.material.opacity = b5.mlaOp;

      // 6. Beat 06: Two-Model KB/token Comparison (144 KB vs 69 KB)
      const b6 = beat6State(t);
      beat6Group.visible = b6.axisOp > 0.004;
      b6Header.material.opacity = b6.axisOp;
      b6Axis.update(t, { opacity: b6.axisOp });
      b6QwenBar.update(t, { progress: b6.qwenProg, opacity: b6.qwenOp * 0.72 });
      b6DsBar.update(t, { progress: b6.dsProg, opacity: b6.dsOp * 0.94 });
      b6QwenCat.material.opacity = b6.qwenOp;
      b6QwenVal.material.opacity = b6.qwenValOp;
      b6QwenTot.material.opacity = b6.totalsOp;
      b6DsCat.material.opacity = b6.dsOp;
      b6DsVal.material.opacity = b6.dsValOp;
      b6DsTot.material.opacity = b6.totalsOp;

      // 7. Beat 07: Kimi K3 93-Tick Strip
      const b7 = beat7State(t);
      beat7Group.visible = b7.titleOp > 0.004;
      k3Title.material.opacity = b7.titleOp;
      const revealed = b7.stripReveal * KIMI.total;
      for (const tk of k3Ticks) {
        const vis = revealed > tk.i;
        tk.mesh.visible = vis && b7.mf > 0.004;
        if (tk.isMla) {
          tmpColor.copy(dimColor).lerp(attColor, b7.mlaLight);
          tk.mat.color.copy(tmpColor);
          tk.mat.opacity = (0.48 + 0.48 * b7.mlaLight) * b7.mf;
        } else {
          tk.mat.opacity = 0.46 * b7.mf;
        }
      }
      k3BracketMat.opacity = 0.85 * b7.countsOp;
      k3FixBracketMat.opacity = 0.60 * b7.countsOp;
      k3MlaCountLbl.material.opacity = b7.countsOp;
      k3FixCountLbl.material.opacity = b7.countsOp;

      k3LatentGrp.visible = b7.latentOp > 0.004;
      k3LatFillMat.opacity = 0.94 * b7.latentOp;
      k3LatEdgeMat.opacity = 0.85 * b7.latentOp;
      k3LatSub.material.opacity = b7.latentOp;
      k3Readout.material.opacity = b7.latentOp;
      k3Tag1.material.opacity = b7.tagOp;
      k3Tag2.material.opacity = b7.tagOp;

      // 8. Background Dust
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
