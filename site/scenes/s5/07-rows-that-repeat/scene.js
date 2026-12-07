// S5-07: Rows that repeat (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-07-rows-that-repeat.md cue-for-cue.
import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL, clamp, lerp, hermitePath,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, FOCUS_COL, WORLD_X, WORLD_Y, WORLD_SCALE, GRID_SEED,
  S1_ROW_LABELS, LOOP_ROW_LABELS, BAND_BOT, BAND_TOP, SPLIT_ROW,
  CACHE_BASE_SLOTS, CACHE_TOTAL_SLOTS, DUST,
  colWorldX, rowWorldY,
  masterFade, cellBuild, colDim, otherColOpacity, tokenOpacity, s1RowLabelOpacity, loopRowLabelOpacity,
  persistentTagOpacity, beat1State, bandState, beat3State, beat4State, beat5State, beat6State,
  cellGlow, dustMotion,
} from './cues.js';

const WHO = 's5-07-rows-that-repeat';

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
        ? (d < 0.52 ? 1 : Math.max(0, 1 - (d - 0.52) / 0.22))
        : Math.max(0, 1 - d) ** 2.3;
      const idx = (y * n + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  return data;
}

/** Cubic Bezier points for the clean return loop from top of band (row 28) back to bottom of band (row 5). */
function returnCurvePoints(THREE, xAnchor, yTop, yBot, xOuter, samples = 48) {
  const p0 = new THREE.Vector3(xAnchor, yTop, 0.24);
  const p1 = new THREE.Vector3(xOuter, yTop + 0.55, 0.24);
  const p2 = new THREE.Vector3(xOuter, yBot - 0.55, 0.24);
  const p3 = new THREE.Vector3(xAnchor - 0.10, yBot, 0.24);
  const pts = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    const m = 1 - u;
    const x = m ** 3 * p0.x + 3 * m ** 2 * u * p1.x + 3 * m * u ** 2 * p2.x + u ** 3 * p3.x;
    const y = m ** 3 * p0.y + 3 * m ** 2 * u * p1.y + 3 * m * u ** 2 * p2.y + u ** 3 * p3.y;
    pts.push(new THREE.Vector3(x, y, 0.24));
  }
  return pts;
}

function samplePolyline(pts, u) {
  const f = clamp(u, 0, 1) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const r = f - i;
  return {
    x: lerp(pts[i].x, pts[i + 1].x, r),
    y: lerp(pts[i].y, pts[i + 1].y, r),
    z: lerp(pts[i].z, pts[i + 1].z, r),
  };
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
    const leftAlign = (sprite, xLeft, y, z = 0.28) => {
      sprite.position.set(xLeft + sprite.scale.x / 2, y, z);
    };
    const rightAlign = (sprite, xRight, y, z = 0.28) => {
      sprite.position.set(xRight - sprite.scale.x / 2, y, z);
    };

    const col3X = colWorldX(FOCUS_COL); // exact -2.2
    const bandBotY = rowWorldY(BAND_BOT);
    const bandTopY = rowWorldY(BAND_TOP);
    const bandMidY = (bandBotY + bandTopY) / 2;
    const cellW = CELL.w * WORLD_SCALE;
    const cellH = CELL.h * WORLD_SCALE;

    // ---------- 1. Series 1 Grid (column 3 "on" at x = -2.2) ----------
    const world = top(new THREE.Group());
    world.position.set(WORLD_X, WORLD_Y, 0);
    world.scale.setScalar(WORLD_SCALE);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...S1_ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect Column 3 cells (for Beat 06) and non-focus column cells (for crisp light-theme dimming!)
    const col3Records = [];
    const otherColRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const parts = o.children.filter((c) => c.material).map((c) => ({ mat: c.material }));
      if (o.userData.gridCell.col === FOCUS_COL) {
        col3Records.push({ row: o.userData.gridCell.row, parts });
      } else {
        otherColRecords.push({ parts });
      }
    });

    // SenseNova-Loop-9B per-row labels directly beside Column 3 (Beats 02..06)
    const loopLabelsGroup = top(new THREE.Group());
    const loopRowSprites = [];
    for (const [k, text] of Object.entries(LOOP_ROW_LABELS)) {
      const j = Number(k);
      const isElision = text === '…';
      const sp = label(loopLabelsGroup, text, {
        height: isElision ? 0.56 : 0.31,
        color: j >= BAND_BOT && j <= BAND_TOP ? theme.ink : theme.dim,
        weight: j === BAND_BOT || j === BAND_TOP ? 600 : 400,
        role: 'loopRowLabel',
      });
      rightAlign(sp, col3X - cellW * 0.5 - 0.16, rowWorldY(j) + (isElision ? 0.12 : 0), 0.25);
      loopRowSprites.push({ row: j, sp });
    }

    // Persistent illustrative tag (Beats 02..06, whole SenseNova section)
    const persistTag = label(root, 'illustrative: 32 stored layers, drawn as a few rows', {
      height: 0.34, color: theme.dim, weight: 500, role: 'illustrativeTag',
    });
    const persistBaseSX = persistTag.scale.x;
    const persistBaseSY = persistTag.scale.y;
    const camPosPath = hermitePath(meta.camera.map((k) => ({ t: k.t, v: k.pos })));
    const camTargetPath = hermitePath(meta.camera.map((k) => ({ t: k.t, v: k.target })));

    // ---------- 2. Vertical Pulse Sprite & Beat 01 Counter ----------
    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    const pulseMat = tinted(mat(materials.packet(pulseTex)), theme.flow);
    const pulseSprite = top(new THREE.Sprite(pulseMat));
    pulseSprite.scale.set(1.05, 1.05, 1);

    const b1Counter = label(root, '36 executions', {
      height: 0.52, color: theme.ink, weight: 600, role: 'beat1Counter',
    });
    leftAlign(b1Counter, col3X + cellW * 0.5 + 0.85, rowWorldY(NY - 1) - 0.2, 0.3);

    // ---------- 3. Loop Band (N10): Bracket on rows 5..28 ONLY + Return Arrow + "x2" + "once" ----------
    const bandGroup = top(new THREE.Group());
    const armRightX = col3X - cellW * 0.5 - 0.68;
    const bracketX = col3X - cellW * 0.5 - 1.02;
    const bTopY = bandTopY + cellH * 0.48;
    const bBotY = bandBotY - cellH * 0.48;
    const bracketPts = [
      new THREE.Vector3(armRightX, bBotY, 0.22),
      new THREE.Vector3(bracketX, bBotY, 0.22),
      new THREE.Vector3(bracketX, bTopY, 0.22),
      new THREE.Vector3(armRightX, bTopY, 0.22),
    ];
    // Resample bracket into 36 points for smooth drawRange reveal
    const bracketSamples = [];
    const segLens = [
      bracketPts[0].distanceTo(bracketPts[1]),
      bracketPts[1].distanceTo(bracketPts[2]),
      bracketPts[2].distanceTo(bracketPts[3]),
    ];
    const totalBLen = segLens[0] + segLens[1] + segLens[2];
    const BRACKET_N = 40;
    for (let i = 0; i <= BRACKET_N; i += 1) {
      let d = (i / BRACKET_N) * totalBLen;
      let p;
      if (d <= segLens[0]) {
        p = bracketPts[0].clone().lerp(bracketPts[1], d / segLens[0]);
      } else if (d <= segLens[0] + segLens[1]) {
        p = bracketPts[1].clone().lerp(bracketPts[2], (d - segLens[0]) / segLens[1]);
      } else {
        p = bracketPts[2].clone().lerp(bracketPts[3], Math.min(1, (d - segLens[0] - segLens[1]) / segLens[2]));
      }
      bracketSamples.push(p);
    }
    const bracketGeo = geo(new THREE.BufferGeometry().setFromPoints(bracketSamples));
    const bracketMat = mat(materials.line('flow'));
    const bracketLine = new THREE.Line(bracketGeo, bracketMat);
    bandGroup.add(bracketLine);

    // Subtle glowing accent ribbon highlight along the bracket in light mode for crisp readability
    const x2Tag = label(bandGroup, 'x2', {
      height: 0.52, color: theme.flow, weight: 700, role: 'x2Tag',
    });
    rightAlign(x2Tag, bracketX - 0.18, bandMidY, 0.28);

    // Return arrow arcing outside the bracket from row 28 back to row 5 (never overlapping row numbers!)
    const retPts = returnCurvePoints(THREE, armRightX, bandTopY, bandBotY, bracketX - 1.85, 48);
    const retGeo = geo(new THREE.BufferGeometry().setFromPoints(retPts));
    const retMat = mat(materials.line('flow'));
    const retLine = new THREE.Line(retGeo, retMat);
    bandGroup.add(retLine);

    // Crisp filled arrowhead at the entry point (pointing RIGHT into row 5)
    const tip = retPts[retPts.length - 1];
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0.20, 0);
    arrowShape.lineTo(-0.18, 0.14);
    arrowShape.lineTo(-0.12, 0);
    arrowShape.lineTo(-0.18, -0.14);
    arrowShape.closePath();
    const arrowHeadGeo = geo(new THREE.ShapeGeometry(arrowShape));
    const arrowHeadMat = mat(materials.stroke('flow'));
    const arrowHead = new THREE.Mesh(arrowHeadGeo, arrowHeadMat);
    arrowHead.position.set(tip.x, tip.y, 0.25);
    bandGroup.add(arrowHead);

    // "once" labels on rows 1..4 and 29..32 (right side of Column 3, clean separation)
    const onceLow = label(bandGroup, 'once', { height: 0.30, color: theme.dim, weight: 500, role: 'onceLabel' });
    leftAlign(onceLow, col3X + cellW * 0.5 + 0.22, rowWorldY(1.5), 0.25);
    const onceHigh = label(bandGroup, 'once', { height: 0.30, color: theme.dim, weight: 500, role: 'onceLabel' });
    leftAlign(onceHigh, col3X + cellW * 0.5 + 0.22, rowWorldY(10.0), 0.25);

    // ---------- 4. Beat 03 Readout & Attributed Model-Card Label ----------
    const b3Group = top(new THREE.Group());
    const b3X = col3X + cellW * 0.5 + 1.55;
    const b3FormulaTexts = [
      '4 executions',
      '4 + 24 = 28 executions',
      '4 + 24 x 2 = 52 executions',
      '4 + 24 x 2 + 4 = 56 executions',
    ];
    const b3Readouts = b3FormulaTexts.map((txt) => {
      const sp = label(b3Group, txt, { height: 0.46, color: theme.ink, weight: 600, role: 'execReadout' });
      leftAlign(sp, b3X, bandMidY + 0.85, 0.28);
      return sp;
    });
    const b3Sub = label(b3Group, 'rows 5 to 28 run twice', {
      height: 0.32, color: theme.flow, weight: 500, role: 'execSub',
    });
    leftAlign(b3Sub, b3X, bandMidY + 0.22, 0.28);

    // Attributed model-card figures (split into two lines so each is <= 64 chars for makeLabel)
    const mcLine1 = label(b3Group, 'model card: about 9 billion stored,', {
      height: 0.31, color: theme.dim, weight: 500, role: 'modelCard',
    });
    leftAlign(mcLine1, b3X, bandMidY - 0.65, 0.28);
    const mcLine2 = label(b3Group, '14.6 billion inference-equivalent', {
      height: 0.31, color: theme.dim, weight: 500, role: 'modelCard',
    });
    leftAlign(mcLine2, b3X, bandMidY - 1.10, 0.28);

    // ---------- 5. Beat 04 Label: "nothing else enters" ----------
    const b4Group = top(new THREE.Group());
    const b4Label = label(b4Group, 'nothing else enters', {
      height: 0.42, color: theme.dim, weight: 500, role: 'nothingElse',
    });
    leftAlign(b4Label, col3X + cellW * 0.5 + 0.55, bandBotY, 0.28);

    // Crisp accent highlight ring at the band entry row in Beat 04
    const joinBoxGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cellW + 0.24, cellH + 0.20)));
    const joinBoxMat = mat(materials.line('flow'));
    const joinBox = new THREE.LineSegments(joinBoxGeo, joinBoxMat);
    joinBox.position.set(col3X, bandBotY, 0.24);
    b4Group.add(joinBox);

    // ---------- 6. Beat 05: Doubled Cache Strip (8 muted slots vs 14 slots with 6 attention extra) ----------
    const b5Group = top(new THREE.Group());
    const stripW = 2.65;
    const slotH = 0.24;
    const slotStep = 0.33;
    const stripBotY = -0.75;
    const strip8X = 3.5;
    const strip14X = 8.4;

    const slotFillGeo = geo(new THREE.PlaneGeometry(stripW, slotH));
    const slotEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(stripW, slotH)));

    const strip8Slots = [];
    for (let s = 0; s < CACHE_BASE_SLOTS; s += 1) {
      const fMat = tinted(mat(materials.figureFill('dim')), theme.dim);
      const eMat = tinted(mat(materials.figureLine('dim')), theme.dim);
      const fill = new THREE.Mesh(slotFillGeo, fMat);
      const edge = new THREE.LineSegments(slotEdgeGeo, eMat);
      const y = stripBotY + s * slotStep;
      fill.position.set(strip8X, y, 0.10);
      edge.position.set(strip8X, y, 0.12);
      b5Group.add(fill, edge);
      strip8Slots.push({ s, fill, edge, fMat, eMat });
    }

    const strip14Slots = [];
    for (let s = 0; s < CACHE_TOTAL_SLOTS; s += 1) {
      const isExtra = s >= CACHE_BASE_SLOTS;
      const fMat = isExtra
        ? mat(materials.stroke('attention'))
        : tinted(mat(materials.figureFill('dim')), theme.dim);
      const eMat = isExtra
        ? mat(materials.line('attention'))
        : tinted(mat(materials.figureLine('dim')), theme.dim);
      const fill = new THREE.Mesh(slotFillGeo, fMat);
      const edge = new THREE.LineSegments(slotEdgeGeo, eMat);
      const y = stripBotY + s * slotStep;
      fill.position.set(strip14X, y, 0.10);
      edge.position.set(strip14X, y, 0.12);
      b5Group.add(fill, edge);
      strip14Slots.push({ s, isExtra, fill, edge, fMat, eMat });
    }

    const s8Head = label(b5Group, '8 attention cache slots', {
      height: 0.32, color: theme.dim, weight: 600, role: 'cacheHead',
    });
    s8Head.position.set(strip8X, stripBotY + CACHE_BASE_SLOTS * slotStep + 0.34, 0.25);

    const s8Read = label(b5Group, '32 KB per token if shared', {
      height: 0.34, color: theme.dim, weight: 500, role: 'cacheReadout',
    });
    s8Read.position.set(strip8X, stripBotY - 0.65, 0.25);

    const s14Head = label(b5Group, '+6 extra attention slots', {
      height: 0.32, color: theme.attention, weight: 600, role: 'cacheHead',
    });
    s14Head.position.set(strip14X, stripBotY + CACHE_TOTAL_SLOTS * slotStep + 0.34, 0.25);

    const s14Read = label(b5Group, '56 KB per token', {
      height: 0.44, color: theme.ink, weight: 600, role: 'cacheReadout',
    });
    s14Read.position.set(strip14X, stripBotY - 0.65, 0.25);

    const s14Tag = label(b5Group, 'illustrative: 14 slots against 8', {
      height: 0.31, color: theme.dim, weight: 500, role: 'cacheTag',
    });
    s14Tag.position.set((strip8X + strip14X) / 2, stripBotY - 1.30, 0.25);

    // ---------- 7. Beat 06: One Band Row -> Two Ghost Copies Sharing One Muted Weight Block ----------
    const b6Group = top(new THREE.Group());
    const splitX = col3X + 4.4;
    const splitOriginY = rowWorldY(SPLIT_ROW);
    const ghostLowY = splitOriginY - 1.75;
    const ghostHighY = splitOriginY + 1.75;
    const ghostW = cellW * 1.45;
    const ghostH = cellH * 1.15;

    const ghostFillGeo = geo(new THREE.PlaneGeometry(ghostW, ghostH));
    const ghostEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(ghostW, ghostH, 0.28)));

    const ghostLowFillMat = mat(materials.stroke('flow'));
    const ghostLowEdgeMat = mat(materials.line('flow'));
    const ghostLow = new THREE.Group();
    ghostLow.add(new THREE.Mesh(ghostFillGeo, ghostLowFillMat), new THREE.LineSegments(ghostEdgeGeo, ghostLowEdgeMat));
    b6Group.add(ghostLow);

    const ghostHighFillMat = mat(materials.stroke('flow'));
    const ghostHighEdgeMat = mat(materials.line('flow'));
    const ghostHigh = new THREE.Group();
    ghostHigh.add(new THREE.Mesh(ghostFillGeo, ghostHighFillMat), new THREE.LineSegments(ghostEdgeGeo, ghostHighEdgeMat));
    b6Group.add(ghostHigh);

    // One shared muted weight block sitting right between the two ghost copies
    const wBlockW = ghostW * 1.05;
    const wBlockH = 0.78;
    const wFillGeo = geo(new THREE.PlaneGeometry(wBlockW, wBlockH));
    const wEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(wBlockW, wBlockH, 0.24)));
    const wFillMat = tinted(mat(materials.figureFill('dim')), theme.dim);
    const wEdgeMat = tinted(mat(materials.figureLine('ink')), theme.dim);
    const weightBlock = new THREE.Group();
    weightBlock.position.set(splitX, splitOriginY, 0.14);
    weightBlock.add(new THREE.Mesh(wFillGeo, wFillMat), new THREE.LineSegments(wEdgeGeo, wEdgeMat));
    // Internal grid lines inside shared weight block so it visually reads as a weight matrix
    const wGridPts = [];
    for (let k = -2; k <= 2; k += 1) {
      const gx = (k / 3) * (wBlockW * 0.45);
      wGridPts.push(new THREE.Vector3(gx, -wBlockH * 0.42, 0.14), new THREE.Vector3(gx, wBlockH * 0.42, 0.14));
    }
    wGridPts.push(new THREE.Vector3(-wBlockW * 0.46, 0, 0.14), new THREE.Vector3(wBlockW * 0.46, 0, 0.14));
    const wGridGeo = geo(new THREE.BufferGeometry().setFromPoints(wGridPts));
    const wGridMat = tinted(mat(materials.figureLine('dim')), theme.bg);
    weightBlock.add(new THREE.LineSegments(wGridGeo, wGridMat));
    b6Group.add(weightBlock);

    // Connecting lines from source row -> shared weight block -> both ghost copies
    const connPts = [
      // Source band row to shared block
      new THREE.Vector3(col3X + cellW * 0.54, splitOriginY, 0.16),
      new THREE.Vector3(splitX - wBlockW * 0.54, splitOriginY, 0.16),
      // Shared block up to upper ghost
      new THREE.Vector3(splitX, splitOriginY + wBlockH * 0.52, 0.16),
      new THREE.Vector3(splitX, ghostHighY - ghostH * 0.54, 0.16),
      // Shared block down to lower ghost
      new THREE.Vector3(splitX, splitOriginY - wBlockH * 0.52, 0.16),
      new THREE.Vector3(splitX, ghostLowY + ghostH * 0.54, 0.16),
    ];
    const connGeo = geo(new THREE.BufferGeometry().setFromPoints(connPts));
    const connMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const connLines = new THREE.LineSegments(connGeo, connMat);
    b6Group.add(connLines);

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

    // ---------- Update (pure deterministic function of t) ----------
    const gridState = {
      build: (i, j) => cellBuild(now, i, j) * masterFade(now),
      dim: (i) => colDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: (j) => s1RowLabelOpacity(now, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid + true light/dark non-focus column dimming + Beat 06 non-split row dim
      grid.update(t, gridState);
      const otherVis = otherColOpacity(t);
      const isLight = theme.name === 'light';
      if (isLight) {
        for (const rec of otherColRecords) {
          for (const p of rec.parts) p.mat.opacity *= otherVis;
        }
      } else if (otherVis < 0.005) {
        for (const rec of otherColRecords) {
          for (const p of rec.parts) p.mat.opacity = 0;
        }
      }
      const b6 = beat6State(t);
      if (b6.split > 0.005) {
        for (const rec of col3Records) {
          if (rec.row !== SPLIT_ROW) {
            const mult = 1 - 0.55 * b6.split;
            for (const p of rec.parts) p.mat.opacity *= mult;
          }
        }
      }

      // SenseNova row labels next to Column 3
      for (const item of loopRowSprites) {
        const op = loopRowLabelOpacity(t, item.row);
        item.sp.visible = op > 0.005;
        item.sp.material.opacity = op;
      }

      // Persistent illustrative tag pinned cleanly in top-right BELOW "ROWS THAT REPEAT"
      const ptOp = persistentTagOpacity(t);
      persistTag.visible = ptOp > 0.005;
      persistTag.material.opacity = ptOp;
      if (ptOp > 0.005) {
        const cPos = camPosPath(t);
        const cTgt = camTargetPath(t);
        const d = Math.max(12, cPos[2]);
        const fullH = 0.6887 * d;
        const fullW = 1.2243 * d;
        const sc = d / 24;
        const w = persistBaseSX * sc;
        const h = persistBaseSY * sc;
        persistTag.scale.set(w, h, 1);
        persistTag.position.set(
          cTgt[0] + 0.46 * fullW - w / 2,
          cTgt[1] + 0.295 * fullH,
          0.35,
        );
      }

      // 2. Pulses (Beat 01, Beat 03, Beat 04)
      const b1 = beat1State(t);
      const b3 = beat3State(t);
      const b4 = beat4State(t);
      b1Counter.visible = b1.counterOpacity > 0.005;
      b1Counter.material.opacity = b1.counterOpacity;

      if (b1.pulseActive) {
        pulseSprite.visible = true;
        pulseSprite.position.set(col3X, rowWorldY(b1.pulseRow), 0.32);
        pulseMat.opacity = b1.pulseOpacity;
      } else if (b3.active) {
        pulseSprite.visible = true;
        if (b3.onReturn) {
          const p = samplePolyline(retPts, b3.returnU);
          pulseSprite.position.set(p.x, p.y, 0.32);
        } else {
          pulseSprite.position.set(col3X, rowWorldY(b3.rowPos), 0.32);
        }
        pulseMat.opacity = b3.pulseOpacity;
      } else if (b4.pulseActive) {
        pulseSprite.visible = true;
        const p = samplePolyline(retPts, b4.returnU);
        pulseSprite.position.set(p.x, p.y, 0.32);
        pulseMat.opacity = b4.pulseOpacity;
      } else {
        pulseSprite.visible = false;
        pulseMat.opacity = 0;
      }

      // 3. Loop Band (bracket, return arrow, "x2", "once")
      const bs = bandState(t);
      bracketLine.visible = bs.bracketOpacity > 0.005;
      bracketGeo.setDrawRange(0, Math.max(2, Math.round((BRACKET_N + 1) * bs.bracketProg)));
      bracketMat.opacity = 0.92 * bs.bracketOpacity;

      retLine.visible = bs.arrowOpacity > 0.005;
      retGeo.setDrawRange(0, Math.max(2, Math.round(retPts.length * bs.arrowProg)));
      retMat.opacity = (b4.inBeat > 0.1 ? 0.98 : 0.85) * bs.arrowOpacity;

      const headVis = bs.arrowProg > 0.88 && bs.arrowOpacity > 0.005;
      arrowHead.visible = headVis;
      arrowHeadMat.opacity = headVis ? clamp((bs.arrowProg - 0.88) / 0.12, 0, 1) * bs.arrowOpacity : 0;

      x2Tag.visible = bs.x2Opacity > 0.005;
      x2Tag.material.opacity = bs.x2Opacity;
      onceLow.visible = bs.onceOpacity > 0.005;
      onceLow.material.opacity = bs.onceOpacity;
      onceHigh.visible = bs.onceOpacity > 0.005;
      onceHigh.material.opacity = bs.onceOpacity;

      // 4. Beat 03 Readout & Model-card Attribution
      b3Group.visible = b3.readoutOpacity > 0.005;
      b3Readouts.forEach((sp, idx) => {
        sp.visible = idx === b3.stageIdx && b3.readoutOpacity > 0.005;
        sp.material.opacity = b3.readoutOpacity;
      });
      b3Sub.visible = b3.readoutOpacity > 0.005;
      b3Sub.material.opacity = b3.readoutOpacity * 0.9;
      mcLine1.visible = b3.modelCardOpacity > 0.005;
      mcLine1.material.opacity = b3.modelCardOpacity;
      mcLine2.visible = b3.modelCardOpacity > 0.005;
      mcLine2.material.opacity = b3.modelCardOpacity;

      // 5. Beat 04 "nothing else enters"
      b4Label.visible = b4.labelOpacity > 0.005;
      b4Label.material.opacity = b4.labelOpacity;
      joinBox.visible = b4.inBeat * mf > 0.01;
      joinBoxMat.opacity = 0.72 * b4.inBeat * mf;

      // 6. Beat 05 Doubled Cache Strip
      const b5 = beat5State(t);
      b5Group.visible = b5.visible;
      if (b5.visible) {
        for (const sl of strip8Slots) {
          const threshold = sl.s / CACHE_BASE_SLOTS;
          const u = clamp((b5.strip8Grow - threshold) / (1 / CACHE_BASE_SLOTS), 0, 1);
          const vis = u > 0.01;
          sl.fill.visible = vis;
          sl.edge.visible = vis;
          sl.fill.scale.x = Math.max(0.01, u);
          sl.edge.scale.x = Math.max(0.01, u);
          sl.fMat.opacity = 0.34 * u * b5.leave;
          sl.eMat.opacity = 0.78 * u * b5.leave;
        }
        for (const sl of strip14Slots) {
          let u;
          if (!sl.isExtra) {
            const thr = sl.s / CACHE_BASE_SLOTS;
            u = clamp((b5.strip14BaseGrow - thr) / (1 / CACHE_BASE_SLOTS), 0, 1);
          } else {
            const k = sl.s - CACHE_BASE_SLOTS;
            const thr = k / 6;
            u = clamp((b5.strip14ExtraGrow - thr) / (1 / 6), 0, 1);
          }
          const vis = u > 0.01;
          sl.fill.visible = vis;
          sl.edge.visible = vis;
          sl.fill.scale.x = Math.max(0.01, u);
          sl.edge.scale.x = Math.max(0.01, u);
          sl.fMat.opacity = (sl.isExtra ? 0.72 : 0.34) * u * b5.leave;
          sl.eMat.opacity = (sl.isExtra ? 0.96 : 0.78) * u * b5.leave;
        }
        s8Head.material.opacity = b5.read8Opacity;
        s8Read.material.opacity = b5.read8Opacity;
        s14Head.material.opacity = b5.read14Opacity;
        s14Read.material.opacity = b5.read14Opacity;
        s14Tag.material.opacity = b5.illusTagOpacity;
      }

      // 7. Beat 06 Split Row -> Two Ghost Copies + Shared Weight Block
      b6Group.visible = b6.visible;
      if (b6.visible) {
        const sx = lerp(col3X, splitX, b6.split);
        ghostLow.position.set(sx, lerp(splitOriginY, ghostLowY, b6.split), 0.16);
        ghostHigh.position.set(sx, lerp(splitOriginY, ghostHighY, b6.split), 0.16);
        ghostLowFillMat.opacity = 0.24 * b6.opacity;
        ghostLowEdgeMat.opacity = 0.88 * b6.opacity;
        ghostHighFillMat.opacity = 0.24 * b6.opacity;
        ghostHighEdgeMat.opacity = 0.88 * b6.opacity;

        weightBlock.visible = b6.weightOpacity > 0.005;
        wFillMat.opacity = 0.36 * b6.weightOpacity;
        wEdgeMat.opacity = 0.88 * b6.weightOpacity;
        wGridMat.opacity = 0.75 * b6.weightOpacity;

        connLines.visible = b6.linesOpacity > 0.005;
        connMat.opacity = 0.68 * b6.linesOpacity;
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
