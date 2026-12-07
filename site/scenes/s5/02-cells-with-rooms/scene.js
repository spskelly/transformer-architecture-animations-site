// S5-02: Cells with rooms (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-02-cells-with-rooms.md cue-for-cue:
//   - Beat 01: column 6 flashes its full dense neuron field, then every column flashes; row 11 switches 36 -> 48.
//   - Beat 02: focus cell (4, 6) splits into 16 thin vertical routed slots + 1 full-width shared slot;
//              then every grid cell splits the same way. "illustrative: real ratio 10 of 512" visible whenever slots exist.
//   - Beat 03: router funnel + 16 score ticks over focus cell; 2 routed slots + shared slot light; pulse runs only through them.
//   - Beat 04: wide grid computes left-to-right, bottom-to-top; 1–2 seeded routed slots (different per col/row) + shared slot light.
//   - Beat 05: to-scale horizontal bars from zero (328,320 outline vs 7,040 accent vs 9,728 muted fill; "about 2.1%").
//   - Beat 06: wide grid with every idle slot clearly visible ("all in memory"), ink readout card
//              ("125 billion parameters stored, about 6 billion active per token"), one column computes once more.

import {
  defineScene, THEMES, createGrid, createAxis, createBar, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, BASE_ROW_LABELS, WORLD_Y, GRID_SEED, FOCUS_CELL, NUM_SLOTS,
  HERO, HERO_SCORES, HERO_WINNERS, BARS, DUST,
  colX, rowY, routedSlotsFor,
  masterFade, topRowLabelState, beat1Flash, gridColDim, heroState, gridSlotsState,
  cellExpertActive, illustrativeTagState, barsState, memoryCardState, dustMotion,
} from './cues.js';

const WHO = 's5-02-cells-with-rooms';

function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}"`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.figureFill !== 'function') {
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
        ? (d < 0.56 ? 1 : Math.max(0, 1 - (d - 0.56) / 0.24))
        : Math.max(0, 1 - d) ** 2.2;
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
    const isLight = theme.blending === 'normal';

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

    // ---------- 1. Standard 7-Column Grid (rows emb, 1..9, …, 36 -> 48) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...BASE_ROW_LABELS }, cellMode: 'outline', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect cell materials so light-theme edges dim cleanly behind hero cell & Beat 05 bars
    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { col, row } = o.userData.gridCell;
      const parts = o.children.filter((c) => c.material);
      cellRecords.push({
        col,
        row,
        parts: parts.map((c) => ({ mat: c.material })),
      });
    });

    // Row 11 label smoothly crossfades from "36" (Qwen3-4B) to "48" (Qwen3.8-Flash-Next) at 7.6 s
    const row11_36 = label(world, '36', { height: 0.42, color: theme.dim, weight: 400, role: 'rowLabel' });
    const row11_48 = label(world, '48', { height: 0.42, color: theme.dim, weight: 400, role: 'rowLabel' });
    row11_36.position.set(colX(0) - 1.95, rowY(NY - 1), 0.2);
    row11_48.position.set(colX(0) - 1.95, rowY(NY - 1), 0.2);

    // Beat 01 dense neuron-field fill planes inside every MLP cell (rows 1..11)
    const denseFillGeo = geo(new THREE.PlaneGeometry(CELL.w * 0.88, CELL.h * 0.72));
    const denseFills = [];
    for (let i = 0; i < NX; i += 1) {
      for (let j = 1; j < NY; j += 1) {
        const m = mat(materials.figureFill('flow'));
        const mesh = new THREE.Mesh(denseFillGeo, m);
        mesh.position.set(colX(i), rowY(j), CELL.d / 2 + 0.015);
        world.add(mesh);
        denseFills.push({ col: i, row: j, mesh, mat: m });
      }
    }

    // ---------- 2. Grid-Wide Expert Cells (16 routed slots + 1 full-width shared slot on every cell j=1..11) ----------
    const gridSlotsGroup = new THREE.Group();
    world.add(gridSlotsGroup);

    const innerW = CELL.w * 0.90;
    const innerH = CELL.h * 0.80;
    const routedH = innerH * 0.68;
    const sharedH = innerH * 0.22;
    const slotPitch = innerW / NUM_SLOTS;
    const slotW = slotPitch * 0.68;

    const totalGridRouted = NX * (NY - 1) * NUM_SLOTS;
    const gridRoutedGeo = geo(new THREE.PlaneGeometry(slotW, routedH));
    const gridRoutedMat = mat(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide,
    }));
    const gridRoutedMesh = new THREE.InstancedMesh(gridRoutedGeo, gridRoutedMat, totalGridRouted);
    gridSlotsGroup.add(gridRoutedMesh);

    const totalGridShared = NX * (NY - 1);
    const gridSharedGeo = geo(new THREE.PlaneGeometry(innerW, sharedH));
    const gridSharedMat = mat(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide,
    }));
    const gridSharedMesh = new THREE.InstancedMesh(gridSharedGeo, gridSharedMat, totalGridShared);
    gridSlotsGroup.add(gridSharedMesh);

    const dummy = new THREE.Object3D();
    const routedMeta = [];
    const sharedMeta = [];
    let rIdx = 0;
    let sIdx = 0;
    for (let i = 0; i < NX; i += 1) {
      for (let j = 1; j < NY; j += 1) {
        const cx = colX(i);
        const cy = rowY(j);
        const winners = new Set(routedSlotsFor(i, j));
        for (let k = 0; k < NUM_SLOTS; k += 1) {
          const sx = cx - innerW / 2 + (k + 0.5) * slotPitch;
          const sy = cy + innerH * 0.15;
          dummy.position.set(sx, sy, CELL.d / 2 + 0.025);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          gridRoutedMesh.setMatrixAt(rIdx, dummy.matrix);
          routedMeta.push({ idx: rIdx, col: i, row: j, slot: k, isWinner: winners.has(k) });
          rIdx += 1;
        }
        dummy.position.set(cx, cy - innerH * 0.36, CELL.d / 2 + 0.025);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        gridSharedMesh.setMatrixAt(sIdx, dummy.matrix);
        sharedMeta.push({ idx: sIdx, col: i, row: j });
        sIdx += 1;
      }
    }
    gridRoutedMesh.instanceMatrix.needsUpdate = true;
    gridSharedMesh.instanceMatrix.needsUpdate = true;

    const colDimHue = new THREE.Color(theme.dim);
    const colFlowHue = new THREE.Color(theme.flow);
    const colAttHue = new THREE.Color(theme.attention);
    const colBgHue = new THREE.Color(theme.bg);
    const tmpColor = new THREE.Color();

    // ---------- 3. Beats 02 & 03: Hero Focus Expert Cell + Router Funnel + 16 Score Ticks ----------
    const heroGroup = top(new THREE.Group());

    const hx = HERO.cx;
    const hy = HERO.cy;
    const hz = HERO.z;
    const hw = HERO.w;
    const hh = HERO.h;

    const heroBackGeo = geo(new THREE.PlaneGeometry(hw + 2.75, hh + 2.35));
    const heroBackMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const heroBack = new THREE.Mesh(heroBackGeo, heroBackMat);
    heroBack.position.set(hx + 0.95, hy + 0.35, hz - 0.08);
    heroBack.renderOrder = 5;
    heroGroup.add(heroBack);

    const heroBorderGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(hw + 0.16, hh + 0.14)));
    const heroBorderMat = mat(materials.figureLine('dim'));
    const heroBorder = new THREE.LineSegments(heroBorderGeo, heroBorderMat);
    heroBorder.position.set(hx, hy, hz - 0.02);
    heroBorder.renderOrder = 6;
    heroGroup.add(heroBorder);

    const heroSharedH = hh * HERO.sharedFrac;
    const heroRoutedH = hh - heroSharedH - HERO.gapY;
    const heroRoutedY = hy + (heroSharedH + HERO.gapY) / 2;
    const heroSharedY = hy - (heroRoutedH + HERO.gapY) / 2;

    const heroPitch = hw / NUM_SLOTS;
    const heroSlotFullW = heroPitch;
    const heroSlotSplitW = heroPitch * 0.72;
    const heroSlotGeo = geo(new THREE.PlaneGeometry(1, heroRoutedH));
    const heroSlotEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, heroRoutedH)));

    const heroSlots = [];
    const winnerSet = new Set(HERO_WINNERS);
    for (let k = 0; k < NUM_SLOTS; k += 1) {
      const isWin = winnerSet.has(k);
      const fillMat = mat(materials.figureFill('flow'));
      const edgeMat = mat(materials.figureLine('flow'));
      const fill = new THREE.Mesh(heroSlotGeo, fillMat);
      const edge = new THREE.LineSegments(heroSlotEdgeGeo, edgeMat);
      const sx = hx - hw / 2 + (k + 0.5) * heroPitch;
      fill.position.set(sx, heroRoutedY, hz + 0.01);
      edge.position.set(sx, heroRoutedY, hz + 0.02);
      fill.renderOrder = 6;
      edge.renderOrder = 7;
      heroGroup.add(fill, edge);
      heroSlots.push({ k, sx, isWin, fill, edge, fillMat, edgeMat });
    }

    // Full-width shared slot along the bottom of the hero cell
    const heroSharedFillGeo = geo(new THREE.PlaneGeometry(hw, heroSharedH));
    const heroSharedFillMat = mat(materials.figureFill('attention'));
    const heroSharedFill = new THREE.Mesh(heroSharedFillGeo, heroSharedFillMat);
    heroSharedFill.position.set(hx, heroSharedY, hz + 0.01);
    heroSharedFill.renderOrder = 6;
    const heroSharedEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(hw, heroSharedH)));
    const heroSharedEdgeMat = mat(materials.figureLine('attention'));
    const heroSharedEdge = new THREE.LineSegments(heroSharedEdgeGeo, heroSharedEdgeMat);
    heroSharedEdge.position.set(hx, heroSharedY, hz + 0.02);
    heroSharedEdge.renderOrder = 7;
    heroGroup.add(heroSharedFill, heroSharedEdge);

    // Structural labels beside hero cell (NEVER topic labels!)
    const routedNote = label(heroGroup, '16 routed slots', { height: 0.28, color: theme.dim, weight: 500, role: 'heroNote' });
    leftAlign(routedNote, hx + hw / 2 + 0.26, heroRoutedY, hz + 0.04);
    routedNote.renderOrder = 8;
    const sharedNote = label(heroGroup, 'shared expert', { height: 0.28, color: theme.attention, weight: 600, role: 'heroNote' });
    leftAlign(sharedNote, hx + hw / 2 + 0.26, heroSharedY, hz + 0.04);
    sharedNote.renderOrder = 8;

    // Beat 03: Router funnel above hero cell + 16 score ticks
    const routerGroup = new THREE.Group();
    heroGroup.add(routerGroup);

    const rBotY = hy + hh / 2 + 0.72;
    const rTopY = rBotY + 0.62;
    const rTopHalf = 1.15;
    const rBotHalf = 0.42;
    const funnelPts = [
      new THREE.Vector3(hx - rTopHalf, rTopY, hz + 0.02),
      new THREE.Vector3(hx + rTopHalf, rTopY, hz + 0.02),
      new THREE.Vector3(hx + rBotHalf, rBotY, hz + 0.02),
      new THREE.Vector3(hx - rBotHalf, rBotY, hz + 0.02),
      new THREE.Vector3(hx - rTopHalf, rTopY, hz + 0.02),
    ];
    const funnelGeo = geo(new THREE.BufferGeometry().setFromPoints(funnelPts));
    const funnelMat = mat(materials.figureLine('ink'));
    const funnelLine = new THREE.Line(funnelGeo, funnelMat);
    funnelLine.renderOrder = 7;
    routerGroup.add(funnelLine);

    const routerLabel = label(routerGroup, 'router', { height: 0.34, color: theme.ink, weight: 600, role: 'routerLabel' });
    routerLabel.position.set(hx, (rTopY + rBotY) / 2, hz + 0.04);
    routerLabel.renderOrder = 8;

    // Horizontal distribution rail below funnel feeding the 16 score ticks
    const railY = hy + hh / 2 + 0.56;
    const railGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(hx, rBotY, hz + 0.01),
      new THREE.Vector3(hx, railY, hz + 0.01),
      new THREE.Vector3(hx - hw / 2 + heroPitch * 0.5, railY, hz + 0.01),
      new THREE.Vector3(hx + hw / 2 - heroPitch * 0.5, railY, hz + 0.01),
    ]));
    const railMat = mat(materials.figureLine('dim'));
    const routerRail = new THREE.LineSegments(railGeo, railMat);
    routerRail.renderOrder = 6;
    routerGroup.add(routerRail);

    // 16 score ticks sitting above the 16 slots
    const tickBaseY = hy + hh / 2 + 0.14;
    const tickMaxH = 0.38;
    const tickBarGeo = geo(new THREE.PlaneGeometry(heroPitch * 0.42, 1));
    const scoreTicks = [];
    for (let k = 0; k < NUM_SLOTS; k += 1) {
      const isWin = winnerSet.has(k);
      const tMat = mat(materials.figureFill(isWin ? 'flow' : 'ink'));
      const bar = new THREE.Mesh(tickBarGeo, tMat);
      const sx = hx - hw / 2 + (k + 0.5) * heroPitch;
      bar.position.set(sx, tickBaseY, hz + 0.03);
      bar.renderOrder = 7;
      routerGroup.add(bar);
      scoreTicks.push({ k, sx, score: HERO_SCORES[k], isWin, bar, mat: tMat });
    }

    // Pulse packets passing ONLY through the 2 winning routed slots + full-width shared slot in Beat 03
    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    const winnerPulses = HERO_WINNERS.map((slotIdx) => {
      const pm = tinted(mat(materials.packet(pulseTex)), theme.flow);
      const sp = new THREE.Sprite(pm);
      sp.scale.set(0.62, 0.62, 1);
      sp.position.set(hx - hw / 2 + (slotIdx + 0.5) * heroPitch, heroRoutedY, hz + 0.09);
      sp.renderOrder = 9;
      heroGroup.add(sp);
      return { slotIdx, sp, mat: pm };
    });
    const sharedPulseMat = tinted(mat(materials.packet(pulseTex)), theme.attention);
    const sharedPulse = new THREE.Sprite(sharedPulseMat);
    sharedPulse.scale.set(0.68, 0.68, 1);
    sharedPulse.position.set(hx, heroSharedY, hz + 0.09);
    sharedPulse.renderOrder = 9;
    heroGroup.add(sharedPulse);

    // ---------- 4. Owner Rule Tag: "illustrative: real ratio 10 of 512" (+ Beat 04 "illustrative routing") ----------
    const tagGroup = top(new THREE.Group());
    const illusTag = label(tagGroup, 'illustrative: real ratio 10 of 512', { height: 0.34, color: theme.dim, weight: 500, role: 'illusTag' });
    illusTag.renderOrder = 9;
    const illusBgGeo = geo(new THREE.PlaneGeometry(illusTag.scale.x + 0.36, illusTag.scale.y + 0.16));
    const illusBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const illusBg = new THREE.Mesh(illusBgGeo, illusBgMat);
    illusBg.position.set(0, 0, -0.02);
    illusBg.renderOrder = 8;
    tagGroup.add(illusBg);

    const routingTag = label(top(new THREE.Group()), 'illustrative routing', { height: 0.34, color: theme.dim, weight: 500, role: 'routingTag' });
    leftAlign(routingTag, colX(NX - 1) + 1.55, 4.95, 0.45);
    routingTag.renderOrder = 9;

    // ---------- 5. Beat 05: To-Scale Horizontal Bars From Zero ----------
    const barsGroup = top(new THREE.Group());
    barsGroup.position.z = BARS.z;

    const barsBgGeo = geo(new THREE.PlaneGeometry(14.0, 5.8));
    const barsBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const barsBg = new THREE.Mesh(barsBgGeo, barsBgMat);
    barsBg.position.set(BARS.originX + BARS.length / 2 + 0.6, 2.75, -0.08);
    barsBg.renderOrder = 5;
    barsGroup.add(barsBg);

    const axis = createAxis({
      THREE, parent: barsGroup, materials, theme,
      scale: { type: 'linear', min: 0, max: BARS.axisMax },
      length: BARS.length,
      orientation: 'x',
      origin: [BARS.originX, BARS.axisY],
      ticks: [0, 100000, 200000, 300000],
      format: (v) => (v === 0 ? '0' : `${v / 1000}k`),
      title: 'neurons per layer',
      labelHeight: 0.27,
    });
    axis.group.traverse((o) => { o.renderOrder = 7; });
    disposers.push(() => axis.dispose());

    const barAvail = createBar({
      THREE, parent: barsGroup, materials, theme,
      origin: [BARS.originX, BARS.yAvail],
      length: BARS.length * (BARS.available / BARS.axisMax),
      thickness: BARS.thickness,
      variant: 'outline',
      token: 'dim',
    });
    const barFlash = createBar({
      THREE, parent: barsGroup, materials, theme,
      origin: [BARS.originX, BARS.yFlash],
      length: BARS.length * (BARS.flashUsed / BARS.axisMax),
      thickness: BARS.thickness,
      variant: 'fill',
      token: 'flow',
    });
    const barQwen = createBar({
      THREE, parent: barsGroup, materials, theme,
      origin: [BARS.originX, BARS.yQwen],
      length: BARS.length * (BARS.qwen4bUsed / BARS.axisMax),
      thickness: BARS.thickness,
      variant: 'fill',
      token: 'dim',
    });
    for (const b of [barAvail, barFlash, barQwen]) {
      b.group.traverse((o) => { o.renderOrder = 7; });
    }
    disposers.push(() => barAvail.dispose(), () => barFlash.dispose(), () => barQwen.dispose());

    const lblAvail = label(barsGroup, 'Flash-Next, available: 328,320', { height: 0.34, color: theme.dim, weight: 500, role: 'barLabel' });
    leftAlign(lblAvail, BARS.originX, BARS.yAvail + 0.46, 0.04);
    lblAvail.renderOrder = 8;

    const flashTipX = BARS.originX + BARS.length * (BARS.flashUsed / BARS.axisMax);
    const lblFlash = label(barsGroup, 'used per word: 7,040', { height: 0.36, color: theme.ink, weight: 600, role: 'barLabel' });
    leftAlign(lblFlash, flashTipX + 0.32, BARS.yFlash + 0.02, 0.04);
    lblFlash.renderOrder = 8;

    const lblPct = label(barsGroup, 'about 2.1%', { height: 0.42, color: theme.flow, weight: 600, role: 'barReadout' });
    leftAlign(lblPct, flashTipX + 0.32 + lblFlash.scale.x + 0.45, BARS.yFlash + 0.02, 0.04);
    lblPct.renderOrder = 8;

    const qwenTipX = BARS.originX + BARS.length * (BARS.qwen4bUsed / BARS.axisMax);
    const lblQwen = label(barsGroup, 'Qwen3-4B, used per word: 9,728', { height: 0.34, color: theme.dim, weight: 500, role: 'barLabel' });
    leftAlign(lblQwen, qwenTipX + 0.32, BARS.yQwen + 0.02, 0.04);
    lblQwen.renderOrder = 8;

    // ---------- 6. Beat 06: "all in memory" + Ink Readout Card ----------
    const memGroup = top(new THREE.Group());
    const cardX = colX(NX - 1) + 1.55; // right of grid (+8.15), cleanly inside Beat 06 frame!
    const cardY = 2.65; // world y, cleanly below illustrative tag (+5.75) and well above caption zone!

    const memLabel = label(memGroup, 'all in memory', { height: 0.44, color: theme.dim, weight: 500, role: 'memLabel' });
    leftAlign(memLabel, cardX, cardY + 1.50, 0.35);
    memLabel.renderOrder = 8;

    // Crisp ink readout card (2 clean lines: exact storyboard text)
    const cardW = 6.9;
    const cardH = 1.95;
    const cardBgGeo = geo(new THREE.PlaneGeometry(cardW, cardH));
    const cardBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const cardBg = new THREE.Mesh(cardBgGeo, cardBgMat);
    cardBg.position.set(cardX + cardW / 2, cardY, 0.30);
    cardBg.renderOrder = 5;
    memGroup.add(cardBg);

    const cardFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cardW, cardH)));
    const cardFrameMat = mat(materials.figureLine('dim'));
    const cardFrame = new THREE.LineSegments(cardFrameGeo, cardFrameMat);
    cardFrame.position.set(cardX + cardW / 2, cardY, 0.33);
    cardFrame.renderOrder = 6;
    memGroup.add(cardFrame);

    const cardLine1 = label(memGroup, '125 billion parameters stored,', { height: 0.35, color: theme.ink, weight: 600, role: 'cardLine' });
    const cardLine2 = label(memGroup, 'about 6 billion active per token', { height: 0.35, color: theme.ink, weight: 600, role: 'cardLine' });
    leftAlign(cardLine1, cardX + 0.35, cardY + 0.34, 0.36);
    leftAlign(cardLine2, cardX + 0.35, cardY - 0.34, 0.36);
    cardLine1.renderOrder = 8;
    cardLine2.renderOrder = 8;

    // ---------- 7. Background Dust ----------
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
      build: () => masterFade(now),
      dim: (i) => gridColDim(now, i),
      glow: (i, j) => beat1Flash(now, i, j),
      tokenOpacity: (i) => gridColDim(now, i) * masterFade(now),
      rowLabelOpacity: () => {
        const barDim = 1 - 0.85 * (barsState(now).opacity);
        return barDim * masterFade(now);
      },
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid + Row 11 (36 -> 48) + Beat 01 dense neuron flashes
      grid.update(t, gridState);
      const hs = heroState(t);
      const bs = barsState(t);
      if (isLight && (hs.opacity > 0.01 || bs.opacity > 0.01)) {
        const bgDim = Math.min(1 - 0.80 * hs.opacity, 1 - 0.86 * bs.opacity);
        for (const rec of cellRecords) {
          for (const p of rec.parts) p.mat.opacity *= bgDim;
        }
      }
      const r11 = topRowLabelState(t);
      row11_36.material.opacity = r11.op36;
      row11_48.material.opacity = r11.op48;

      for (const df of denseFills) {
        const fl = beat1Flash(t, df.col, df.row);
        df.mesh.visible = fl > 0.01;
        df.mat.opacity = fl * (isLight ? 0.72 : 0.78) * mf;
      }

      // 2. Grid-wide expert cells (16 routed + 1 full-width shared per cell)
      const gs = gridSlotsState(t);
      gridSlotsGroup.visible = gs.opacity > 0.01;
      if (gridSlotsGroup.visible) {
        // Compute per-instance colors so idle slots ALWAYS stay unmistakably present (especially Beat 06!)
        const idleStrength = isLight ? 0.42 : 0.42;
        const heroFade = 1 - 0.55 * gs.inHero;
        gridRoutedMat.opacity = gs.opacity * heroFade;
        gridSharedMat.opacity = gs.opacity * heroFade;

        for (let idx = 0; idx < routedMeta.length; idx += 1) {
          const rm = routedMeta[idx];
          const act = cellExpertActive(t, rm.col, rm.row);
          if (rm.isWinner && act.lit > 0.01) {
            tmpColor.copy(colDimHue).lerp(colFlowHue, act.lit);
            if (!isLight && act.flash > 0.01) tmpColor.multiplyScalar(1 + 0.55 * act.flash);
          } else {
            // Clearly present idle slot: mix slightly toward bg so it reads as muted structure, never invisible!
            tmpColor.copy(colBgHue).lerp(colDimHue, idleStrength + (gs.inB6 > 0.1 ? 0.16 : 0));
          }
          gridRoutedMesh.setColorAt(rm.idx, tmpColor);
        }
        gridRoutedMesh.instanceColor.needsUpdate = true;

        for (let idx = 0; idx < sharedMeta.length; idx += 1) {
          const sm = sharedMeta[idx];
          const act = cellExpertActive(t, sm.col, sm.row);
          if (act.lit > 0.01) {
            tmpColor.copy(colDimHue).lerp(colAttHue, act.lit);
          } else {
            tmpColor.copy(colBgHue).lerp(colDimHue, idleStrength + 0.08 + (gs.inB6 > 0.1 ? 0.14 : 0));
          }
          gridSharedMesh.setColorAt(sm.idx, tmpColor);
        }
        gridSharedMesh.instanceColor.needsUpdate = true;
      }

      // 3. Beats 02 & 03: Hero focus expert cell + Router funnel
      heroGroup.visible = hs.opacity > 0.005;
      if (heroGroup.visible) {
        heroBackMat.opacity = (isLight ? 0.96 : 0.94) * hs.opacity;
        heroBorderMat.opacity = 0.65 * hs.opacity;
        const curW = heroSlotFullW + (heroSlotSplitW - heroSlotFullW) * hs.split;
        for (const sl of heroSlots) {
          sl.fill.scale.x = curW;
          sl.edge.scale.x = curW;
          const litAmt = sl.isWin ? hs.winLight : 0;
          // Beat 02: ALL 16 slots identical low-strength accent; Beat 03: winners brighten, non-winners shift to dim!
          if (sl.isWin) {
            sl.fillMat.color.copy(colFlowHue);
            sl.edgeMat.color.copy(colFlowHue);
          } else {
            sl.fillMat.color.copy(colFlowHue).lerp(colDimHue, hs.winLight);
            sl.edgeMat.color.copy(colFlowHue).lerp(colDimHue, hs.winLight);
          }
          const baseOp = sl.isWin
            ? (0.26 + 0.64 * litAmt)
            : (0.26 * (1 - 0.45 * hs.winLight) + 0.08);
          sl.fillMat.opacity = baseOp * hs.opacity;
          sl.edgeMat.opacity = (0.48 + 0.48 * litAmt) * hs.opacity;
        }
        heroSharedFillMat.opacity = (0.30 + 0.60 * hs.winLight) * hs.opacity;
        heroSharedEdgeMat.opacity = (0.55 + 0.42 * hs.winLight) * hs.opacity;

        routedNote.material.opacity = hs.split * hs.opacity;
        sharedNote.material.opacity = hs.split * hs.opacity;

        // Beat 03 Router
        routerGroup.visible = hs.routerOp > 0.005;
        if (routerGroup.visible) {
          funnelMat.opacity = 0.92 * hs.routerOp;
          routerLabel.material.opacity = hs.routerOp;
          railMat.opacity = 0.55 * hs.routerOp;
          for (const tk of scoreTicks) {
            const h = Math.max(0.02, tickMaxH * tk.score * hs.ticksRise);
            tk.bar.scale.y = h;
            tk.bar.position.y = tickBaseY + h / 2;
            tk.bar.visible = hs.ticksRise > 0.01;
            const winBoost = tk.isWin ? (0.45 + 0.55 * hs.winLight) : (0.55 - 0.25 * hs.winLight);
            tk.mat.opacity = winBoost * hs.routerOp;
          }
        }

        // Beat 03 Pulses through winning slots + shared slot ONLY
        const pYTop = heroRoutedY + heroRoutedH * 0.48;
        const pYBot = heroRoutedY - heroRoutedH * 0.48;
        for (const wp of winnerPulses) {
          wp.sp.visible = hs.pulseOp > 0.01;
          wp.sp.position.y = pYTop + (pYBot - pYTop) * hs.pulseU;
          wp.mat.opacity = hs.pulseOp;
        }
        sharedPulse.visible = hs.pulseOp > 0.01;
        sharedPulse.position.x = hx - hw * 0.45 + hw * 0.90 * hs.pulseU;
        sharedPulseMat.opacity = hs.pulseOp;
      }

      // 4. Illustrative Tag ("illustrative: real ratio 10 of 512") — ALWAYS on screen when slots exist
      const it = illustrativeTagState(t);
      tagGroup.visible = it.opacity > 0.005;
      if (tagGroup.visible) {
        // Close-up (Beats 02–03): cleanly under hero cell & above chips; Wide (Beats 04 & 06): cleanly upper-right of grid!
        const wideX = colX(NX - 1) + 1.55 + illusTag.scale.x / 2;
        const wideY = 5.65;
        const tx = HERO.cx * (1 - it.isWide) + wideX * it.isWide;
        const ty = (HERO.cy - HERO.h / 2 - 0.42) * (1 - it.isWide) + wideY * it.isWide;
        const tz = (HERO.z + 0.08) * (1 - it.isWide) + 0.45 * it.isWide;
        tagGroup.position.set(tx, ty, tz);
        illusTag.material.opacity = it.opacity;
        illusBgMat.opacity = 0.88 * it.opacity;
      }
      routingTag.visible = it.routingNoteOp > 0.005;
      routingTag.material.opacity = it.routingNoteOp;

      // 5. Beat 05: To-scale horizontal bars from zero
      barsGroup.visible = bs.opacity > 0.005;
      if (barsGroup.visible) {
        barsBgMat.opacity = (isLight ? 0.95 : 0.92) * bs.opacity;
        axis.update(t, { opacity: bs.opacity });
        barAvail.update(t, { progress: bs.availProg, opacity: bs.opacity });
        barFlash.update(t, { progress: bs.flashProg, opacity: bs.opacity });
        barQwen.update(t, { progress: bs.qwenProg, opacity: bs.opacity });
        lblAvail.material.opacity = bs.opacity * Math.min(1, bs.availProg * 2.5);
        lblFlash.material.opacity = bs.opacity * Math.min(1, bs.flashProg * 2.5);
        lblQwen.material.opacity = bs.opacity * Math.min(1, bs.qwenProg * 2.5);
        lblPct.material.opacity = bs.pctOp;
      }

      // 6. Beat 06: "all in memory" + Ink Readout Card
      const mc = memoryCardState(t);
      memGroup.visible = mc.memLabelOp > 0.005 || mc.cardOp > 0.005;
      if (memGroup.visible) {
        memLabel.material.opacity = mc.memLabelOp;
        cardBg.visible = mc.cardOp > 0.005;
        cardFrame.visible = mc.cardOp > 0.005;
        cardLine1.visible = mc.cardOp > 0.005;
        cardLine2.visible = mc.cardOp > 0.005;
        cardBgMat.opacity = (isLight ? 0.94 : 0.92) * mc.cardOp;
        cardFrameMat.opacity = 0.72 * mc.cardOp;
        cardLine1.material.opacity = mc.cardOp;
        cardLine2.material.opacity = mc.cardOp;
      }

      // 7. Dust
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
