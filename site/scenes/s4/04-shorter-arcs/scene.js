// S4-04: Shorter arcs (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-04-shorter-arcs.md cue-for-cue:
//   - Beat 01: Row 3, col 5 ("mat") plays full bundle (0..4 + self), then 0..3 fade with a cut-off tick,
//              leaving only cols 4 & 5 + "illustrative window: real window 1,024 tokens" tag.
//   - Beat 02: Left row-type tags ("emb", 5x "sliding", "full", 3x "sliding", "…", "full") + Gemma 4 31B label;
//              sliding rows play 2-col windowed bundles, then full rows play full-span bundles.
//   - Beat 03: Camera swings right; cache strips grow behind grid at z = -4. Full strips lengthen to 7 slabs;
//              sliding strips stay strictly capped at 2 slabs as oldest drops off left.
//   - Beat 04: Sliding strips pulse once at their 2-slab cap; full strips stay lit with "10 full layers: 80 KB per token"
//              and muted note "sliding layers: capped by the window, not counted here".
//   - Beat 05: Relay accent ribbon climbs 1 window step per row from (0,1) to (6,7), flashing each windowed arc;
//              then direct full-row arc from col 6 to col 0 draws in one sweep at row 6.
//   - Beat 06: Both paths stay ("direct" & "relayed"); sliding rows dim slightly, full rows stay bright;
//              row 8 sliding cut-off tick pulses with far-left column dimmed beyond the window.

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, SPACING_X, WORLD_SCALE, WORLD_Y, GRID_SEED, ROW_TYPES, ROW_TYPE_LABELS,
  SLIDING_ROWS, FULL_ROWS, WINDOW_SIZE,
  BEAT1_ROW, BEAT1_SRC, BEAT2_SLIDING_SRC, BEAT2_FULL_SRC,
  CACHE, RELAY_STOPS, DIRECT_ROW, DIRECT_SRC, DIRECT_TGT,
  TRADE_ROW, TRADE_SRC, DUST,
  colX, rowY,
  masterFade, cellBuild, rowDim, tradeFarDim, tokenOpacity,
  beat1Arcs, windowTagOpacity, rowTypeTagOpacity, modelNoteOpacity,
  beat2Bundles, cacheState, cacheSlabState, slidingCapWindowX,
  relayState, relayStepArc, directArcState, beat6State, cellGlow, dustMotion,
} from './cues.js';

const WHO = 's4-04-shorter-arcs';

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
        ? (d < 0.52 ? 1 : Math.max(0, 1 - (d - 0.52) / 0.22))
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
function selfLoopPts(x, y, z = ARC_Z, samples = 28) {
  const pts = [];
  const rx = 0.38;
  const ry = 0.44;
  const cy = y + CELL.h * 0.45 + ry * 0.56;
  for (let i = 0; i <= samples; i += 1) {
    const ang = -Math.PI * 0.68 + (i / samples) * (Math.PI * 2.36);
    pts.push([x + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, z]);
  }
  return pts;
}

/** Interpolate a point at fraction u in [0, 1] along pts. */
function samplePolyline(pts, u) {
  const f = Math.min(1, Math.max(0, u)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const r = f - i;
  const a = pts[i];
  const b = pts[i + 1];
  return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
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
    const look = materials.look;
    const isLight = theme.blending === 'normal';
    const arcW = isLight ? 0.08 : 0.045;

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
    // Subtle background pill behind labels sitting over grid lines (keeps dark & light razor-sharp)
    const addBacking = (parent, sprite, padX = 0.34, padY = 0.16, opacityScale = 0.84) => {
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

    const pktTex = new THREE.DataTexture(packetPixels(look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    // Helper: create a ribbon-backed curve (crisp in BOTH dark and light themes)
    const makeCurve = (parent, pts, kind, width = arcW) => {
      const { geo: g, segCount } = buildRibbonGeo(THREE, pts, width);
      geo(g);
      const m = mat(materials.stroke(kind));
      const mesh = new THREE.Mesh(g, m);
      parent.add(mesh);
      return { mesh, geo: g, mat: m, segCount, pts };
    };

    // Helper: create a cut-off vertical tick + small horizontal cap at xCutoff, row y
    const makeCutoffTick = (parent, xCut, y, z = ARC_Z + 0.08) => {
      const grp = new THREE.Group();
      const tickGeo = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xCut, y - 0.16, z),
        new THREE.Vector3(xCut, y + 0.88, z),
        new THREE.Vector3(xCut - 0.16, y + 0.88, z),
        new THREE.Vector3(xCut + 0.16, y + 0.88, z),
        new THREE.Vector3(xCut - 0.16, y - 0.16, z),
        new THREE.Vector3(xCut + 0.16, y - 0.16, z),
      ]));
      const tickMat = mat(materials.figureLine('dim'));
      const lines = new THREE.LineSegments(tickGeo, tickMat);
      grp.add(lines);
      parent.add(grp);
      return { grp, mat: tickMat };
    };

    // ---------- 1. Standard 7x12 Grid (row numbers HIDDEN!) ----------
    const world = top(new THREE.Group());
    world.scale.setScalar(WORLD_SCALE);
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

    // ---------- 2. Left Row-Type Tags (emb, 5x sliding, full, 3x sliding, …, full) ----------
    const rowTagX = colX(0) - 1.25;
    const rowTypeTags = [];
    for (let j = 0; j < NY; j += 1) {
      const type = ROW_TYPES[j];
      const text = ROW_TYPE_LABELS[j];
      const isFull = type === 'full';
      const isElision = type === 'elision';
      const sp = label(world, text, {
        height: isElision ? 0.72 : (isFull ? 0.44 : 0.36),
        color: isFull ? theme.attention : theme.dim,
        weight: isFull ? 600 : 500,
        role: 'rowTypeTag',
      });
      rightAlign(sp, rowTagX, rowY(j) + (isElision ? 0.12 : 0), 0.25);
      rowTypeTags.push({ row: j, sprite: sp, isFull });
    }

    // ---------- 3. Beat 01: Row 3, Col 5 full bundle -> fades 0..3 -> window (4,5) + cutoff tick ----------
    const b1OuterBundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: BEAT1_ROW, src: BEAT1_SRC, targets: [0, 1, 2, 3],
      t0: 1.2, dur: 1.2, stagger: 0.14, alpha: (t) => beat1Arcs(t).outerAlpha,
    });
    disposers.push(() => b1OuterBundle.dispose());

    const b1InnerBundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: BEAT1_ROW, src: BEAT1_SRC, targets: [4],
      t0: 1.8, dur: 1.0, stagger: 0.1, alpha: (t) => beat1Arcs(t).innerAlpha,
    });
    disposers.push(() => b1InnerBundle.dispose());

    const b1Self = makeCurve(world, selfLoopPts(colX(BEAT1_SRC), rowY(BEAT1_ROW)), 'attention', arcW);
    const b1Cutoff = makeCutoffTick(world, (colX(BEAT1_SRC - 2) + colX(BEAT1_SRC - 1)) / 2, rowY(BEAT1_ROW));

    // Subtle window bracket around columns 4..5 on row 3 in Beat 01
    const winLeft = colX(BEAT1_SRC - 1) - CELL.w * 0.54;
    const winRight = colX(BEAT1_SRC) + CELL.w * 0.54;
    const winBot = rowY(BEAT1_ROW) - CELL.h * 0.62;
    const winTop = rowY(BEAT1_ROW) + CELL.h * 0.62;
    const winBoxGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(winLeft, winBot, ARC_Z - 0.1), new THREE.Vector3(winRight, winBot, ARC_Z - 0.1),
      new THREE.Vector3(winRight, winBot, ARC_Z - 0.1), new THREE.Vector3(winRight, winTop, ARC_Z - 0.1),
      new THREE.Vector3(winRight, winTop, ARC_Z - 0.1), new THREE.Vector3(winLeft, winTop, ARC_Z - 0.1),
      new THREE.Vector3(winLeft, winTop, ARC_Z - 0.1), new THREE.Vector3(winLeft, winBot, ARC_Z - 0.1),
    ]));
    const winBoxMat = mat(materials.figureLine('attention'));
    const winBox = new THREE.LineSegments(winBoxGeo, winBoxMat);
    world.add(winBox);

    // Persistent illustrative window tag (cleanly inside right margin whenever windowed arcs are on screen: Beats 01, 02, 05, 06!)
    const windowTagGroup = top(new THREE.Group());
    const rightMarginX = (colX(NX - 1) + 1.45) * WORLD_SCALE;
    const windowTag1 = label(windowTagGroup, 'illustrative window:', {
      height: 0.34, color: theme.ink, weight: 600, role: 'illustrativeTag',
    });
    const windowTag2 = label(windowTagGroup, 'real window 1,024 tokens', {
      height: 0.33, color: theme.dim, weight: 500, role: 'illustrativeTag',
    });
    leftAlign(windowTag1, rightMarginX, 0.72, 0.45);
    leftAlign(windowTag2, rightMarginX, 0.28, 0.45);
    const wtW = Math.max(windowTag1.scale.x, windowTag2.scale.x) + 0.44;
    const wtH = 1.02;
    const wtBg = new THREE.Mesh(
      geo(new THREE.PlaneGeometry(wtW, wtH)),
      tinted(mat(materials.figureFill('ink')), theme.bg),
    );
    wtBg.position.set(rightMarginX + wtW / 2 - 0.22, 0.50, 0.38);
    wtBg.renderOrder = 2;
    const wtFrame = new THREE.LineSegments(
      geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(wtW, wtH))),
      mat(materials.figureLine('dim')),
    );
    wtFrame.position.set(wtBg.position.x, wtBg.position.y, 0.41);
    wtFrame.renderOrder = 2;
    windowTag1.renderOrder = 3;
    windowTag2.renderOrder = 3;
    windowTagGroup.add(wtBg, wtFrame);

    // ---------- 4. Beat 02: Gemma 4 31B label, pattern note, all sliding bundles + full bundles ----------
    const b2SlidingBundles = SLIDING_ROWS.map((r, idx) => {
      const b = createAttentionBundle({
        THREE, parent: world, materials, columnX: colX, rowY,
        layer: r, src: BEAT2_SLIDING_SRC, targets: [BEAT2_SLIDING_SRC - 1],
        t0: 10.7 + idx * 0.06, dur: 0.85, stagger: 0.05, alpha: (t) => beat2Bundles(t).slidingAlpha,
      });
      disposers.push(() => b.dispose());
      const self = makeCurve(world, selfLoopPts(colX(BEAT2_SLIDING_SRC), rowY(r)), 'attention', arcW * 0.85);
      const tick = makeCutoffTick(world, (colX(BEAT2_SLIDING_SRC - 2) + colX(BEAT2_SLIDING_SRC - 1)) / 2, rowY(r));
      return { r, b, self, tick };
    });

    const b2FullBundles = FULL_ROWS.map((r, idx) => {
      const b = createAttentionBundle({
        THREE, parent: world, materials, columnX: colX, rowY,
        layer: r, src: BEAT2_FULL_SRC, targets: [0, 1, 2, 3, 4, 5],
        t0: 12.3 + idx * 0.15, dur: 1.25, stagger: 0.1, alpha: (t) => beat2Bundles(t).fullAlpha,
      });
      disposers.push(() => b.dispose());
      const self = makeCurve(world, selfLoopPts(colX(BEAT2_FULL_SRC), rowY(r)), 'attention', arcW * 0.95);
      return { r, b, self };
    });

    // Right-side Beat 02 model card (cleanly outside scaled grid, well above bottom 28% caption zone)
    const modelGroup = top(new THREE.Group());
    const modelX = rightMarginX;
    const modelTitle = label(modelGroup, 'Gemma 4 31B (2026)', { height: 0.46, color: theme.ink, weight: 600, role: 'modelLabel' });
    leftAlign(modelTitle, modelX, 3.65, 0.25);
    const modelNote1 = label(modelGroup, '5 sliding, 1 full (60 layers:', { height: 0.33, color: theme.dim, weight: 500, role: 'modelNote' });
    leftAlign(modelNote1, modelX, 2.98, 0.25);
    const modelNote2 = label(modelGroup, '50 sliding, 10 full)', { height: 0.33, color: theme.dim, weight: 500, role: 'modelNote' });
    leftAlign(modelNote2, modelX, 2.52, 0.25);
    const modelNote3 = label(modelGroup, 'rows drawn are fewer', { height: 0.31, color: theme.dim, weight: 500, role: 'modelNote' });
    leftAlign(modelNote3, modelX, 2.02, 0.25);

    // ---------- 5. Beats 03 & 04: Per-row Cache Strips at z = -4.0 ----------
    const cacheGroup = new THREE.Group();
    cacheGroup.position.z = CACHE.z;
    world.add(cacheGroup);

    const kGeo = geo(new THREE.PlaneGeometry(CACHE.slabW, CACHE.kH));
    const vGeo = geo(new THREE.PlaneGeometry(CACHE.slabW, CACHE.kH));
    const trackGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry((NX - 1) * SPACING_X + CACHE.slabW + 0.3, CACHE.slabH + 0.22)));

    const cacheSlabs = [];
    const slidingTracks = [];
    const fullTracks = [];

    for (let j = 1; j < NY; j += 1) {
      const type = ROW_TYPES[j];
      if (type !== 'sliding' && type !== 'full') continue;
      const isFull = type === 'full';

      // Subtle row backing outline
      const trMat = mat(materials.figureLine(isFull ? 'attention' : 'dim'));
      const tr = new THREE.LineSegments(trackGeo, trMat);
      tr.position.set(0, rowY(j), -0.05);
      cacheGroup.add(tr);
      if (isFull) fullTracks.push({ row: j, mat: trMat });
      else slidingTracks.push({ row: j, mat: trMat });

      for (let i = 0; i < NX; i += 1) {
        const km = mat(materials.stroke('attention'));
        const vm = mat(materials.stroke('attention'));
        const kMesh = new THREE.Mesh(kGeo, km);
        const vMesh = new THREE.Mesh(vGeo, vm);
        kMesh.position.set(colX(i), rowY(j) + CACHE.dy, 0);
        vMesh.position.set(colX(i), rowY(j) - CACHE.dy, 0);
        cacheGroup.add(kMesh, vMesh);
        cacheSlabs.push({ col: i, row: j, isFull, kMesh, vMesh, km, vm, baseX: colX(i) });
      }
    }

    // Sliding 2-slab cap bracket on each sliding row (moves with the active 2-slab window!)
    const capBoxW = SPACING_X + CACHE.slabW + 0.24;
    const capBoxH = CACHE.slabH + 0.28;
    const capBoxGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(capBoxW, capBoxH)));
    const capBoxes = SLIDING_ROWS.map((r) => {
      const m = mat(materials.figureLine('ink'));
      const line = new THREE.LineSegments(capBoxGeo, m);
      line.position.set(colX(0), rowY(r), 0.12);
      cacheGroup.add(line);
      return { row: r, line, mat: m };
    });

    // Beat 03 muted strip labels ("full: grows", "sliding: capped") placed cleanly right of the strips
    const stripLabelX = colX(NX - 1) + 1.35;
    const lblFullGrows = label(cacheGroup, 'full: grows', { height: 0.42, color: theme.attention, weight: 600, role: 'stripLabel' });
    leftAlign(lblFullGrows, stripLabelX, rowY(6), 0.15);
    const lblSlidingCapped = label(cacheGroup, 'sliding: capped', { height: 0.40, color: theme.dim, weight: 500, role: 'stripLabel' });
    leftAlign(lblSlidingCapped, stripLabelX, rowY(3), 0.15);

    // Beat 04 readout beside the full strips (placed in front of right margin with proper renderOrder!)
    const readoutGroup = new THREE.Group();
    world.add(readoutGroup);
    const rdX = colX(NX - 1) + 1.45;
    const rdY = rowY(6) + 0.55;
    const rdMain = label(readoutGroup, '10 full layers: 80 KB per token', { height: 0.46, color: theme.ink, weight: 600, role: 'readoutMain' });
    leftAlign(rdMain, rdX, rdY, 0.95);
    const rdNote1 = label(readoutGroup, 'sliding layers: capped by the', { height: 0.36, color: theme.dim, weight: 500, role: 'readoutNote' });
    leftAlign(rdNote1, rdX, rdY - 0.62, 0.95);
    const rdNote2 = label(readoutGroup, 'window, not counted here', { height: 0.36, color: theme.dim, weight: 500, role: 'readoutNote' });
    leftAlign(rdNote2, rdX, rdY - 1.08, 0.95);

    const rdW = Math.max(rdMain.scale.x, rdNote1.scale.x) + 0.72;
    const rdH = 2.18;
    const rdBgGeo = geo(new THREE.PlaneGeometry(rdW, rdH));
    const rdBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const rdBg = new THREE.Mesh(rdBgGeo, rdBgMat);
    rdBg.position.set(rdX + rdW / 2 - 0.32, rdY - 0.52, 0.85);
    rdBg.renderOrder = 2;
    const rdFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(rdW, rdH)));
    const rdFrameMat = mat(materials.figureLine('dim'));
    const rdFrame = new THREE.LineSegments(rdFrameGeo, rdFrameMat);
    rdFrame.position.set(rdBg.position.x, rdBg.position.y, 0.88);
    rdFrame.renderOrder = 2;
    rdMain.renderOrder = 3;
    rdNote1.renderOrder = 3;
    rdNote2.renderOrder = 3;
    readoutGroup.add(rdBg, rdFrame);

    // ---------- 6. Beat 05 & 06: Relay Ribbon + Step Arcs + Direct Full-Row Arc ----------
    // Densify relay polyline across the 7 cell stops (0,1)->(1,2)->...->(6,7)
    const relayPts = [];
    const subSteps = 12;
    for (let k = 0; k < RELAY_STOPS.length - 1; k += 1) {
      const [c0, r0] = RELAY_STOPS[k];
      const [c1, r1] = RELAY_STOPS[k + 1];
      for (let s = 0; s < subSteps; s += 1) {
        const u = s / subSteps;
        relayPts.push([
          colX(c0) + (colX(c1) - colX(c0)) * u,
          rowY(r0) + (rowY(r1) - rowY(r0)) * u,
          ARC_Z + 0.16,
        ]);
      }
    }
    const [lastC, lastR] = RELAY_STOPS[RELAY_STOPS.length - 1];
    relayPts.push([colX(lastC), rowY(lastR), ARC_Z + 0.16]);

    const relayRibbon = makeCurve(world, relayPts, 'flow', isLight ? 0.11 : 0.085);

    // Glowing/crisp node markers at each relay stop
    const nodeGeo = geo(new THREE.CircleGeometry(0.16, 20));
    const relayNodes = RELAY_STOPS.map(([c, r], idx) => {
      const m = mat(materials.figureFill('flow'));
      const mesh = new THREE.Mesh(nodeGeo, m);
      mesh.position.set(colX(c), rowY(r), ARC_Z + 0.22);
      world.add(mesh);
      return { idx, mesh, mat: m };
    });

    // Windowed 1-column step arcs flashing at each relay hop k = 1..6 (from col k back to col k-1 at row k+1)
    const relayHopArcs = [];
    for (let k = 1; k < RELAY_STOPS.length; k += 1) {
      const [c, r] = RELAY_STOPS[k];
      const pts = arcPoints([colX(c), rowY(r) + ARC_Y, ARC_Z], [colX(c - 1), rowY(r) + ARC_Y, ARC_Z], { n: 28, lift: 0.44, zLift: 0.32 });
      const curve = makeCurve(world, pts, 'attention', arcW * 0.9);
      relayHopArcs.push({ k, curve });
    }

    // Direct full-row arc at row 6 from column 6 straight to column 0!
    const directPts = arcPoints(
      [colX(DIRECT_SRC), rowY(DIRECT_ROW) + ARC_Y, ARC_Z + 0.04],
      [colX(DIRECT_TGT), rowY(DIRECT_ROW) + ARC_Y, ARC_Z + 0.04],
      { n: 64, lift: 1.45, zLift: 0.65 },
    );
    const directCurve = makeCurve(world, directPts, 'attention', isLight ? 0.11 : 0.075);
    const directPktMat = mat(materials.packet(pktTex));
    const directPkt = new THREE.Sprite(directPktMat);
    directPkt.scale.set(0.85, 0.85, 1);
    world.add(directPkt);

    // Beat 06 labels: "direct" above row 6 arc, "relayed" beside the relay ribbon (with subtle backing pills!)
    const directLbl = label(world, 'direct', { height: 0.48, color: theme.attention, weight: 600, role: 'pathLabel' });
    directLbl.position.set(0, rowY(DIRECT_ROW) + 2.22, ARC_Z + 0.78);
    const directBg = addBacking(world, directLbl, 0.36, 0.18, 0.84);
    const relayedLbl = label(world, 'relayed', { height: 0.48, color: theme.flow, weight: 600, role: 'pathLabel' });
    relayedLbl.position.set(colX(1) + 0.85, rowY(1) + 0.55, ARC_Z + 0.45);
    const relayedBg = addBacking(world, relayedLbl, 0.36, 0.18, 0.84);

    // Beat 06: Row 8 sliding window + pulsing cut-off tick (col 6 attending only to 5 & 6, blocked before col 4)
    const tradeArcPts = arcPoints(
      [colX(TRADE_SRC), rowY(TRADE_ROW) + ARC_Y, ARC_Z],
      [colX(TRADE_SRC - 1), rowY(TRADE_ROW) + ARC_Y, ARC_Z],
      { n: 28, lift: 0.46, zLift: 0.32 },
    );
    const tradeArc = makeCurve(world, tradeArcPts, 'attention', arcW);
    const tradeSelf = makeCurve(world, selfLoopPts(colX(TRADE_SRC), rowY(TRADE_ROW)), 'attention', arcW * 0.9);
    const tradeCutoffX = (colX(TRADE_SRC - 2) + colX(TRADE_SRC - 1)) / 2;
    const tradeCutoff = makeCutoffTick(world, tradeCutoffX, rowY(TRADE_ROW), ARC_Z + 0.14);
    // Bold highlight pulse bar overlaid on the cut-off tick
    const tradePulseGeo = geo(new THREE.PlaneGeometry(0.11, 1.12));
    const tradePulseMat = mat(materials.stroke('attention'));
    const tradePulseBar = new THREE.Mesh(tradePulseGeo, tradePulseMat);
    tradePulseBar.position.set(tradeCutoffX, rowY(TRADE_ROW) + 0.36, ARC_Z + 0.16);
    world.add(tradePulseBar);

    const tradeNote = label(world, 'window stops here', { height: 0.38, color: theme.ink, weight: 500, role: 'cutoffLabel' });
    tradeNote.position.set(tradeCutoffX - 0.15, rowY(TRADE_ROW) + 1.38, ARC_Z + 0.38);
    const tradeNoteBg = addBacking(world, tradeNote, 0.36, 0.16, 0.86);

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
      build: () => cellBuild(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, cellGlow(now, i, j) + amb[i][j]),
      tokenOpacity: () => tokenOpacity(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      b1OuterBundle.update(t, amb);
      b1InnerBundle.update(t, amb);
      for (const item of b2SlidingBundles) item.b.update(t, amb);
      for (const item of b2FullBundles) item.b.update(t, amb);

      // 1. Grid + per-row dim + Beat 06 far-left column dim on TRADE_ROW
      grid.update(t, gridState);
      for (const rec of cellRecords) {
        const d = rowDim(t, rec.row) * tradeFarDim(t, rec.col, rec.row) * mf;
        for (const p of rec.parts) p.material.opacity *= d;
      }

      // 2. Left row-type tags
      for (const rt of rowTypeTags) {
        const op = rowTypeTagOpacity(t, rt.row);
        rt.sprite.visible = op > 0.005;
        rt.sprite.material.opacity = op;
      }

      // 3. Beat 01 self-loop, cutoff tick, window bracket, illustrative window tag
      const b1 = beat1Arcs(t);
      b1Self.mesh.visible = b1.innerAlpha > 0.005;
      b1Self.mat.opacity = b1.innerAlpha * (isLight ? 0.92 : 0.78);
      b1Self.geo.setDrawRange(0, Math.round(b1Self.segCount * b1.selfProgress) * 6);

      b1Cutoff.grp.visible = b1.tickOpacity > 0.005;
      b1Cutoff.mat.opacity = b1.tickOpacity * 0.92;
      winBox.visible = b1.tickOpacity > 0.005;
      winBoxMat.opacity = b1.tickOpacity * 0.55;

      const wtOp = windowTagOpacity(t);
      windowTagGroup.visible = wtOp > 0.005;
      windowTagGroup.position.y = t >= 33.0 ? 2.65 : 0;
      windowTag1.material.opacity = wtOp * 0.95;
      windowTag2.material.opacity = wtOp * 0.95;
      wtBg.material.opacity = wtOp * 0.82;
      wtFrame.material.opacity = wtOp * 0.48;

      // 4. Beat 02 sliding & full self-loops, cutoff ticks, Gemma 4 31B label
      const b2 = beat2Bundles(t);
      for (const item of b2SlidingBundles) {
        item.self.mesh.visible = b2.slidingAlpha > 0.005;
        item.self.mat.opacity = b2.slidingAlpha * (isLight ? 0.88 : 0.72);
        item.self.geo.setDrawRange(0, Math.round(item.self.segCount * b2.slidingSelf) * 6);
        item.tick.grp.visible = b2.slidingTick > 0.005;
        item.tick.mat.opacity = b2.slidingTick * 0.85;
      }
      for (const item of b2FullBundles) {
        item.self.mesh.visible = b2.fullAlpha > 0.005;
        item.self.mat.opacity = b2.fullAlpha * (isLight ? 0.94 : 0.82);
        item.self.geo.setDrawRange(0, Math.round(item.self.segCount * b2.fullSelf) * 6);
      }

      const mnOp = modelNoteOpacity(t);
      modelGroup.visible = mnOp > 0.005;
      modelTitle.material.opacity = mnOp;
      modelNote1.material.opacity = mnOp;
      modelNote2.material.opacity = mnOp;
      modelNote3.material.opacity = mnOp;

      // 5. Beats 03 & 04: Per-row cache strips at z = -4
      const cs = cacheState(t);
      cacheGroup.visible = cs.vis > 0.005;
      if (cacheGroup.visible) {
        for (const tr of fullTracks) tr.mat.opacity = (0.38 + 0.25 * cs.fullBoost) * cs.vis;
        for (const tr of slidingTracks) tr.mat.opacity = 0.22 * cs.vis;

        for (const sl of cacheSlabs) {
          const st = cacheSlabState(t, sl.col, sl.row);
          const total = Math.max(st.opacity, st.dropGhost);
          const vis = total > 0.005;
          sl.kMesh.visible = vis;
          sl.vMesh.visible = vis;
          if (!vis) continue;
          sl.kMesh.position.x = sl.baseX + st.xShift;
          sl.vMesh.position.x = sl.baseX + st.xShift;
          const boost = sl.isFull ? (0.86 + 0.14 * cs.fullBoost) : (0.72 + 0.28 * cs.capPulse);
          sl.km.opacity = total * boost * cs.vis;
          sl.vm.opacity = total * boost * 0.56 * cs.vis;
        }

        const cw = slidingCapWindowX(t);
        const capScaleX = cw.spanCols <= 1 ? 0.52 : 1.0;
        for (const cb of capBoxes) {
          cb.line.visible = cs.vis > 0.01;
          cb.line.position.x = cw.x;
          cb.line.scale.x = capScaleX;
          cb.mat.opacity = (0.42 + 0.55 * cs.capPulse) * cs.vis;
        }

        lblFullGrows.visible = cs.labelB3 > 0.005;
        lblFullGrows.material.opacity = cs.labelB3;
        lblSlidingCapped.visible = cs.labelB3 > 0.005;
        lblSlidingCapped.material.opacity = cs.labelB3;
      }

      // Beat 04 readout (sibling of cacheGroup under world, so fade explicitly on cs.readoutMain)
      readoutGroup.visible = cs.readoutMain > 0.005;
      if (readoutGroup.visible) {
        rdBgMat.opacity = 0.90 * cs.readoutMain;
        rdFrameMat.opacity = 0.58 * cs.readoutMain;
        rdMain.material.opacity = cs.readoutMain;
        rdNote1.material.opacity = cs.readoutNote;
        rdNote2.material.opacity = cs.readoutNote;
      }

      // 6. Beats 05 & 06: Relay ribbon, hop arcs, direct full-row arc
      const rs = relayState(t);
      relayRibbon.mesh.visible = rs.opacity > 0.005 && rs.prog > 0.002;
      relayRibbon.mat.opacity = rs.opacity * (isLight ? 0.94 : 0.90);
      relayRibbon.geo.setDrawRange(0, Math.round(relayRibbon.segCount * rs.prog) * 6);

      for (const nd of relayNodes) {
        const reach = Math.min(1, Math.max(0, rs.prog * rs.numSegs - (nd.idx - 0.15)));
        nd.mesh.visible = rs.opacity > 0.005 && reach > 0.01;
        nd.mat.opacity = rs.opacity * reach;
      }

      for (const hop of relayHopArcs) {
        const st = relayStepArc(t, hop.k);
        hop.curve.mesh.visible = st.opacity > 0.005 && st.progress > 0.01;
        hop.curve.mat.opacity = st.opacity * (isLight ? 0.85 : 0.72);
        hop.curve.geo.setDrawRange(0, Math.round(hop.curve.segCount * st.progress) * 6);
      }

      const da = directArcState(t);
      directCurve.mesh.visible = da.opacity > 0.005 && da.progress > 0.005;
      directCurve.mat.opacity = da.opacity * (isLight ? 0.95 : 0.88);
      directCurve.geo.setDrawRange(0, Math.round(directCurve.segCount * da.progress) * 6);
      const pktVis = da.opacity > 0.01 && da.progress > 0.01 && da.progress < 0.99;
      directPkt.visible = pktVis;
      if (pktVis) {
        const p = samplePolyline(directPts, da.progress);
        directPkt.position.set(p[0], p[1], p[2]);
        directPktMat.opacity = da.opacity;
      }

      // Beat 06 labels & trade-off cutoff pulse on row 8
      const b6 = beat6State(t);
      directLbl.visible = b6.labelOpacity > 0.005;
      directLbl.material.opacity = b6.labelOpacity;
      directBg.bg.visible = directLbl.visible;
      directBg.bg.material.opacity = b6.labelOpacity * directBg.opacityScale;
      relayedLbl.visible = b6.labelOpacity > 0.005;
      relayedLbl.material.opacity = b6.labelOpacity;
      relayedBg.bg.visible = relayedLbl.visible;
      relayedBg.bg.material.opacity = b6.labelOpacity * relayedBg.opacityScale;

      tradeArc.mesh.visible = b6.tradeOpacity > 0.005;
      tradeArc.mat.opacity = b6.tradeOpacity * (isLight ? 0.90 : 0.78);
      tradeSelf.mesh.visible = b6.tradeOpacity > 0.005;
      tradeSelf.mat.opacity = b6.tradeOpacity * (isLight ? 0.86 : 0.72);
      tradeCutoff.grp.visible = b6.tradeOpacity > 0.005;
      tradeCutoff.mat.opacity = b6.tradeOpacity * 0.9;
      tradePulseBar.visible = b6.tradeOpacity > 0.005 && b6.tickPulse > 0.01;
      tradePulseMat.opacity = b6.tradeOpacity * b6.tickPulse * 0.95;
      tradeNote.visible = b6.tradeOpacity > 0.005;
      tradeNote.material.opacity = b6.tradeOpacity * 0.95;
      tradeNoteBg.bg.visible = tradeNote.visible;
      tradeNoteBg.bg.material.opacity = b6.tradeOpacity * tradeNoteBg.opacityScale;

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
