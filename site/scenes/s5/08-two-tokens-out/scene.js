// S5-08: Two tokens out (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-08-two-tokens-out.md cue-for-cue.
import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL, clamp, lerp,
} from 'core';
import meta from './meta.js';
import {
  PREFIX_TOKENS, NX, NY, WORLD_Y, WORLD_SY, GRID_SEED, TOP_ROW_Y, MTP_Y, EMIT_Y,
  TRAIN_PAIRS, DUST, colX, rowY,
  masterFade, gridTransform, cellBuild, colDim, tokenOpacity,
  beat1State, beat2State, beat3State, beat4State, beat5State, cellGlow, dustMotion,
} from './cues.js';

const WHO = 's5-08-two-tokens-out';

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

    const col4X = colX(NX - 1); // +4.4
    const col5X = colX(NX);     // +6.6

    // ---------- 1. 5-Column Prefix Grid (row labels hidden) ----------
    const world = top(new THREE.Group());
    world.position.set(0, WORLD_Y, 0);
    world.scale.set(1, WORLD_SY, 1);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...PREFIX_TOKENS], cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Extra Column 5 ("mat", x = +6.6) built in Beat 01 and Beat 04
    const col5World = top(new THREE.Group());
    col5World.position.set(col5X, WORLD_Y, 0);
    col5World.scale.set(1, WORLD_SY, 1);
    const col5Grid = createGrid({
      THREE, parent: col5World, materials, theme, columns: 1, rows: NY,
      tokens: ['mat'], cellMode: 'barcode', seed: GRID_SEED + 100,
    });
    disposers.push(() => col5Grid.dispose());

    // ---------- 2. Beat 01: Single Output Token ("mat") above Column 4 ----------
    const b1Group = top(new THREE.Group());
    const b1ArrowGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(col4X, TOP_ROW_Y + 0.32, 0.24),
      new THREE.Vector3(col4X, TOP_ROW_Y + 1.05, 0.24),
    ]));
    const b1ArrowMat = mat(materials.line('flow'));
    b1Group.add(new THREE.Line(b1ArrowGeo, b1ArrowMat));
    const b1MatLbl = label(b1Group, 'mat', { height: 0.64, color: theme.ink, weight: 600, role: 'outputToken' });
    b1MatLbl.position.set(col4X, TOP_ROW_Y + 1.48, 0.28);

    // ---------- 3. Slim MTP Block above Column 4 (Beats 02, 03, 04 ONLY) ----------
    const mtpW = CELL.w * 0.96;
    const mtpH = 0.42;
    const mtpFillGeo = geo(new THREE.PlaneGeometry(mtpW, mtpH));
    const mtpEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(mtpW, mtpH, 0.34)));

    const mtpMainGrp = top(new THREE.Group());
    mtpMainGrp.position.set(col4X, MTP_Y, 0.08);
    const mtpMainFillMat = mat(materials.stroke('flow'));
    const mtpMainEdgeMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    mtpMainGrp.add(new THREE.Mesh(mtpFillGeo, mtpMainFillMat), new THREE.LineSegments(mtpEdgeGeo, mtpMainEdgeMat));

    const mtpLbl = label(root, 'MTP layer', { height: 0.36, color: theme.flow, weight: 600, role: 'mtpLabel' });
    leftAlign(mtpLbl, col4X + mtpW * 0.5 + 0.28, MTP_Y, 0.28);

    // Beat 02 tokens: solid "mat" + dimmer draft "." + muted tag "Qwen3.8-27B: 1 MTP layer"
    const b2Group = top(new THREE.Group());
    const b2MatLbl = label(b2Group, 'mat', { height: 0.62, color: theme.ink, weight: 600, role: 'mainToken' });
    const b2DotLbl = label(b2Group, '.', { height: 0.80, color: theme.ink, weight: 600, role: 'draftToken' });
    const draftBoxGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.95, 0.78)));
    const draftBoxMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const b2DraftBox = new THREE.LineSegments(draftBoxGeo, draftBoxMat);
    b2DraftBox.position.set(col5X, EMIT_Y, 0.20);
    b2Group.add(b2DraftBox);

    // Subtle stem from Col 4 top -> "mat" and from MTP block -> draft "."
    const b2StemGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(col4X, MTP_Y + mtpH * 0.55, 0.22),
      new THREE.Vector3(col4X, EMIT_Y - 0.42, 0.22),
      new THREE.Vector3(col4X + mtpW * 0.42, MTP_Y + mtpH * 0.4, 0.22),
      new THREE.Vector3(col5X - 0.35, EMIT_Y - 0.35, 0.22),
    ]));
    const b2StemMat = mat(materials.line('flow'));
    b2Group.add(new THREE.LineSegments(b2StemGeo, b2StemMat));

    const qwenTag = label(b2Group, 'Qwen3.8-27B: 1 MTP layer', {
      height: 0.36, color: theme.dim, weight: 500, role: 'modelTag',
    });
    qwenTag.position.set(10.6, 8.15, 0.3);

    // ---------- 4. Beat 03: Ghost MTP Blocks across every column + "training" label ----------
    const b3Group = top(new THREE.Group());
    const trainLabel = label(b3Group, 'training', { height: 0.46, color: theme.dim, weight: 600, role: 'modeLabel' });
    trainLabel.position.set(0, 8.35, 0.3);

    const ghostMtpCols = [];
    for (let i = 0; i < NX; i += 1) {
      const cx = colX(i);
      const fillMat = mat(materials.stroke('flow'));
      const edgeMat = tinted(mat(materials.figureLine('dim')), theme.dim);
      const grp = new THREE.Group();
      grp.position.set(cx, MTP_Y, 0.08);
      if (i < NX - 1) { // Col 4 uses mtpMainGrp so there is zero double-draw!
        grp.add(new THREE.Mesh(mtpFillGeo, fillMat), new THREE.LineSegments(mtpEdgeGeo, edgeMat));
      }
      b3Group.add(grp);

      const [tok1, tok2] = TRAIN_PAIRS[i];
      const lbl1 = label(b3Group, tok1, { height: 0.46, color: theme.ink, weight: 600, role: 'trainMain' });
      lbl1.position.set(cx - 0.36, EMIT_Y, 0.28);
      const lbl2 = label(b3Group, tok2, { height: tok2 === '.' ? 0.64 : 0.40, color: theme.ink, weight: 500, role: 'trainSecond' });
      lbl2.position.set(cx + 0.56, EMIT_Y, 0.28);

      const pairBox = new THREE.LineSegments(
        geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.76, 0.58))),
        tinted(mat(materials.figureLine('dim')), theme.dim),
      );
      pairBox.position.set(cx + 0.56, EMIT_Y, 0.20);
      b3Group.add(pairBox);

      ghostMtpCols.push({ i, grp, fillMat, edgeMat, lbl1, lbl2, pairBox, pairBoxMat: pairBox.material });
    }

    // ---------- 5. Beat 04: "writing" label + Accepted Tick + Rejected Cross & Replacement ----------
    const b4Group = top(new THREE.Group());
    const writeLabel = label(b4Group, 'writing', { height: 0.46, color: theme.dim, weight: 600, role: 'modeLabel' });
    writeLabel.position.set(5.5, 8.20, 0.3);

    const b4MatLbl = label(b4Group, 'mat', { height: 0.62, color: theme.ink, weight: 600, role: 'mainToken' });
    b4MatLbl.position.set(col4X, EMIT_Y, 0.28);

    const b4DotLbl = label(b4Group, '.', { height: 0.80, color: theme.ink, weight: 600, role: 'draftToken' });
    b4DotLbl.position.set(col5X, EMIT_Y, 0.28);

    const b4DraftBoxMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const b4DraftBox = new THREE.LineSegments(draftBoxGeo, b4DraftBoxMat);
    b4DraftBox.position.set(col5X, EMIT_Y, 0.20);
    b4Group.add(b4DraftBox);

    // Muted acceptance tick (✓) beside draft "."
    const tickPts = [
      new THREE.Vector3(col5X + 0.68, EMIT_Y - 0.02, 0.30),
      new THREE.Vector3(col5X + 0.90, EMIT_Y - 0.24, 0.30),
      new THREE.Vector3(col5X + 1.32, EMIT_Y + 0.28, 0.30),
    ];
    const tickGeo = geo(new THREE.BufferGeometry().setFromPoints(tickPts));
    const tickMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const tickLine = new THREE.Line(tickGeo, tickMat);
    b4Group.add(tickLine);

    // Danger cross (×) over rejected draft "."
    const cr = 0.42;
    const crossPts = [
      new THREE.Vector3(col5X - cr, EMIT_Y - cr, 0.32),
      new THREE.Vector3(col5X + cr, EMIT_Y + cr, 0.32),
      new THREE.Vector3(col5X - cr, EMIT_Y + cr, 0.32),
      new THREE.Vector3(col5X + cr, EMIT_Y - cr, 0.32),
    ];
    const crossGeo = geo(new THREE.BufferGeometry().setFromPoints(crossPts));
    const crossMat = tinted(mat(materials.figureLine('flow')), theme.danger);
    const crossLines = new THREE.LineSegments(crossGeo, crossMat);
    b4Group.add(crossLines);

    // Main model's own replacement token ("and") taking its place beside the crossed-out draft
    const replX = col5X + 1.85;
    const replArrowGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(col5X + 0.25, TOP_ROW_Y + 0.35, 0.24),
      new THREE.Vector3(replX, EMIT_Y - 0.44, 0.24),
    ]));
    const replArrowMat = mat(materials.line('flow'));
    const replArrow = new THREE.Line(replArrowGeo, replArrowMat);
    b4Group.add(replArrow);

    const replLbl = label(b4Group, 'and', { height: 0.58, color: theme.ink, weight: 600, role: 'replacementToken' });
    replLbl.position.set(replX, EMIT_Y, 0.30);

    const b4IllusTag = label(b4Group, 'illustrative: a draft can also be rejected', {
      height: 0.34, color: theme.dim, weight: 500, role: 'illustrativeTag',
    });
    b4IllusTag.position.set(11.9, 4.35, 0.30);

    // ---------- 6. Beat 05: Side KV Cache Stack + Separate 4-Layer Drafter + Read Arrows (Cache -> Drafter) ----------
    const b5Group = top(new THREE.Group());
    const cacheX = 5.4;
    const cacheW = 1.45;
    const sliverH = 0.14;
    const sliverDy = 0.14;
    const sliverGeo = geo(new THREE.PlaneGeometry(cacheW, sliverH));
    const cacheKMat = mat(materials.stroke('attention'));
    const cacheVMat = mat(materials.stroke('attention'));

    for (let j = 0; j < NY; j += 1) {
      const y = rowY(j);
      const ks = new THREE.Mesh(sliverGeo, cacheKMat);
      ks.position.set(cacheX, y + sliverDy, 0.10);
      const vs = new THREE.Mesh(sliverGeo, cacheVMat);
      vs.position.set(cacheX, y - sliverDy, 0.10);
      b5Group.add(ks, vs);
    }
    const cTop = rowY(NY - 1) + 0.42;
    const cBot = rowY(0) - 0.42;
    const cFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cacheW + 0.30, cTop - cBot)));
    const cFrameMat = mat(materials.line('attention'));
    const cFrame = new THREE.LineSegments(cFrameGeo, cFrameMat);
    cFrame.position.set(cacheX, (cTop + cBot) / 2, 0.12);
    b5Group.add(cFrame);

    const cacheLbl = label(b5Group, 'KV cache', { height: 0.40, color: theme.attention, weight: 600, role: 'cacheLabel' });
    cacheLbl.position.set(cacheX, cTop + 0.46, 0.26);

    // Separate 4-layer drafter block right of the cache stack (OUTSIDE the main grid!)
    const drafterX = 11.4;
    const drafterW = 2.20;
    const drafterH = 0.46;
    const drafterYs = [1.90, 2.80, 3.70, 4.60];
    const dFillGeo = geo(new THREE.PlaneGeometry(drafterW, drafterH));
    const dEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(drafterW, drafterH, 0.30)));

    // Arrowhead shape pointing RIGHT (strictly FROM cache INTO drafter!)
    const ahShape = new THREE.Shape();
    ahShape.moveTo(0.22, 0);
    ahShape.lineTo(-0.18, 0.13);
    ahShape.lineTo(-0.11, 0);
    ahShape.lineTo(-0.18, -0.13);
    ahShape.closePath();
    const ahGeo = geo(new THREE.ShapeGeometry(ahShape));

    const packetTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => packetTex.dispose());
    packetTex.magFilter = THREE.LinearFilter;
    packetTex.minFilter = THREE.LinearFilter;
    packetTex.needsUpdate = true;

    const drafterCells = [];
    const arrowX0 = cacheX + cacheW * 0.5 + 0.24; // starts at cache stack right edge
    const arrowX1 = drafterX - drafterW * 0.5 - 0.18; // ends at drafter left edge

    for (let k = 0; k < 4; k += 1) {
      const y = drafterYs[k];
      const fMat = mat(materials.stroke('flow'));
      const eMat = mat(materials.line('flow'));
      const grp = new THREE.Group();
      grp.position.set(drafterX, y, 0.12);
      grp.add(new THREE.Mesh(dFillGeo, fMat), new THREE.LineSegments(dEdgeGeo, eMat));
      b5Group.add(grp);

      // Read line: 24 vertices from cache -> drafter so setDrawRange grows LEFT-TO-RIGHT!
      const pts = [];
      const N_LINE = 24;
      for (let s = 0; s <= N_LINE; s += 1) {
        const u = s / N_LINE;
        pts.push(new THREE.Vector3(lerp(arrowX0, arrowX1, u), y, 0.18));
      }
      const lGeo = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const lMat = mat(materials.line('attention'));
      const line = new THREE.Line(lGeo, lMat);
      b5Group.add(line);

      // Arrowhead on the DRAFTER end pointing RIGHT (into the drafter!)
      const hMat = mat(materials.stroke('attention'));
      const head = new THREE.Mesh(ahGeo, hMat);
      head.position.set(arrowX1, y, 0.20);
      b5Group.add(head);

      // Travelling read packet moving FROM cache INTO drafter
      const pMat = mat(materials.packet(packetTex));
      const pkt = new THREE.Sprite(pMat);
      pkt.scale.set(0.62, 0.62, 1);
      pkt.position.set(arrowX0, y, 0.24);
      b5Group.add(pkt);

      drafterCells.push({ k, y, grp, fMat, eMat, lGeo, lMat, line, hMat, head, pMat, pkt, nVerts: N_LINE + 1 });
    }

    const drafterLbl = label(b5Group, 'drafter, 4 layers', {
      height: 0.44, color: theme.flow, weight: 600, role: 'drafterLabel',
    });
    drafterLbl.position.set(drafterX, cTop + 0.46, 0.26);

    const readsLbl = label(b5Group, 'reads cache', {
      height: 0.33, color: theme.attention, weight: 500, role: 'readsLabel',
    });
    readsLbl.position.set((arrowX0 + arrowX1) / 2, cTop + 0.10, 0.26);

    const gemmaLbl = label(b5Group, 'Gemma 4: 76 to 500 million parameters, by model size', {
      height: 0.36, color: theme.dim, weight: 500, role: 'gemmaLabel',
    });
    gemmaLbl.position.set(9.8, 0.42, 0.28);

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

    // ---------- Update (pure deterministic function of t) ----------
    const gridState = {
      build: (i, j) => cellBuild(now, i, j) * masterFade(now),
      dim: (i) => colDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
    };
    const col5State = {
      build: (_i, j) => {
        const b1 = beat1State(now).col5Build(j);
        const b4 = beat4State(now).col5Build(j);
        return Math.max(b1, b4) * masterFade(now);
      },
      dim: () => 1,
      glow: (_i, j) => (j === NY - 1 && beat4State(now).tickOpacity > 0.05 ? 0.55 : 0),
      tokenOpacity: () => Math.max(beat1State(now).col5TokenOpacity, beat4State(now).col5TokenOpacity),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Main 5-col grid + Beat 05 shift/compression
      const gt = gridTransform(t);
      world.position.set(gt.x, WORLD_Y, 0);
      world.scale.set(gt.scaleX, WORLD_SY, 1);
      grid.update(t, gridState);
      col5Grid.update(t, col5State);

      // 2. Beat 01 single-token output
      const b1 = beat1State(t);
      b1Group.visible = b1.emitOpacity > 0.005;
      b1ArrowMat.opacity = 0.85 * b1.emitOpacity;
      b1MatLbl.material.opacity = b1.emitOpacity;
      b1MatLbl.position.y = lerp(TOP_ROW_Y + 0.95, TOP_ROW_Y + 1.48, b1.emitProg);

      // 3. Slim MTP block on Column 4 + Beat 02 tokens
      const b2 = beat2State(t);
      mtpMainGrp.visible = b2.mtpOpacity > 0.005;
      mtpMainFillMat.opacity = 0.28 * b2.mtpOpacity;
      mtpMainEdgeMat.opacity = 0.88 * b2.mtpOpacity;

      mtpLbl.visible = b2.mtpLabelOpacity > 0.005;
      mtpLbl.material.opacity = b2.mtpLabelOpacity;

      b2Group.visible = b2.matOpacity > 0.005 || b2.qwenTagOpacity > 0.005;
      b2MatLbl.position.set(col4X, lerp(MTP_Y + 0.55, EMIT_Y, b2.matProg), 0.28);
      b2MatLbl.material.opacity = b2.matOpacity;
      b2DotLbl.position.set(col5X, lerp(MTP_Y + 0.55, EMIT_Y, b2.dotProg), 0.28);
      // Draft token visibly dimmer than solid "mat"!
      b2DotLbl.material.opacity = 0.45 * b2.dotOpacity;
      b2DraftBox.visible = b2.dotOpacity > 0.01;
      draftBoxMat.opacity = 0.45 * b2.dotOpacity;
      b2StemMat.opacity = 0.65 * b2.matOpacity;
      qwenTag.visible = b2.qwenTagOpacity > 0.005;
      qwenTag.material.opacity = b2.qwenTagOpacity;

      // 4. Beat 03: Ghost MTP blocks across all columns + "training" label
      const b3 = beat3State(t);
      b3Group.visible = b3.visible;
      trainLabel.material.opacity = b3.trainLabelOpacity;
      if (b3.visible) {
        for (const item of ghostMtpCols) {
          const bop = b3.ghostBlockOpacity(item.i);
          item.grp.visible = bop > 0.005;
          item.fillMat.opacity = 0.22 * bop;
          item.edgeMat.opacity = 0.72 * bop;

          const ps = b3.pairState(item.i);
          item.lbl1.visible = ps.main > 0.005;
          item.lbl1.material.opacity = ps.main;
          item.lbl2.visible = ps.second > 0.005;
          item.lbl2.material.opacity = 0.48 * ps.second;
          item.pairBox.visible = ps.second > 0.005;
          item.pairBoxMat.opacity = 0.42 * ps.second;
        }
      }

      // 5. Beat 04: "writing" label + Accepted Tick + Rejected Cross & Replacement
      const b4 = beat4State(t);
      b4Group.visible = b4.visible;
      if (b4.visible) {
        writeLabel.material.opacity = b4.writingLabelOpacity;
        b4MatLbl.material.opacity = b4.matOpacity;
        b4DotLbl.material.opacity = b4.dotOpacity;
        b4DraftBox.visible = b4.dotFrameOpacity > 0.01;
        b4DraftBoxMat.opacity = 0.45 * b4.dotFrameOpacity;

        tickLine.visible = b4.tickOpacity > 0.005;
        tickMat.opacity = b4.tickOpacity;

        crossLines.visible = b4.crossOpacity > 0.005;
        crossMat.opacity = b4.crossOpacity;

        replArrow.visible = b4.replaceOpacity > 0.005;
        replArrowMat.opacity = 0.85 * b4.replaceOpacity;
        replLbl.visible = b4.replaceOpacity > 0.005;
        replLbl.material.opacity = b4.replaceOpacity;
        replLbl.position.y = lerp(TOP_ROW_Y + 0.9, EMIT_Y, b4.replaceProg);

        b4IllusTag.visible = b4.illusTagOpacity > 0.005;
        b4IllusTag.material.opacity = b4.illusTagOpacity;
      }

      // 6. Beat 05: Side KV Cache + Separate 4-Layer Drafter + Read Arrows (Cache -> Drafter)
      const b5 = beat5State(t);
      b5Group.visible = b5.visible;
      if (b5.visible) {
        cacheKMat.opacity = 0.88 * b5.cacheOpacity;
        cacheVMat.opacity = 0.46 * b5.cacheOpacity;
        cFrameMat.opacity = 0.50 * b5.cacheOpacity;
        cacheLbl.material.opacity = b5.cacheOpacity;

        for (const d of drafterCells) {
          const ci = b5.drafterCellIn(d.k) * b5.mf;
          d.grp.visible = ci > 0.005;
          d.grp.scale.x = 0.75 + 0.25 * ci;
          d.fMat.opacity = 0.24 * ci;
          d.eMat.opacity = 0.88 * ci;

          const ap = b5.arrowProg(d.k);
          d.line.visible = ap > 0.005;
          d.lGeo.setDrawRange(0, Math.max(2, Math.round(d.nVerts * ap)));
          d.lMat.opacity = 0.85 * ap * b5.mf;

          const hv = ap > 0.86;
          d.head.visible = hv;
          d.hMat.opacity = hv ? clamp((ap - 0.86) / 0.14, 0, 1) * b5.mf : 0;

          const pu = b5.packetU(d.k);
          const pv = pu >= 0 && ap > 0.92;
          d.pkt.visible = pv;
          if (pv) {
            d.pkt.position.x = lerp(arrowX0, arrowX1, pu);
            const env = Math.sin(pu * Math.PI);
            d.pMat.opacity = env * 0.95 * b5.mf;
          }
        }

        drafterLbl.material.opacity = b5.drafterLabelOpacity;
        readsLbl.material.opacity = b5.readsLabelOpacity;
        gemmaLbl.material.opacity = b5.gemmaLabelOpacity;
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
