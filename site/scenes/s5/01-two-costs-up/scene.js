// S5-01: Every neuron, once (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-01-two-costs-up.md cue-for-cue:
//   - Beat 01: plain Series 1 grid fades in (no Series 4 objects); muted "Qwen3-4B" label.
//   - Beat 02: cell (4, 5) opens into a dense illustrative dot grid with EVERY dot lit;
//              ink readout "9,728 neurons" and muted tag "illustrative: real count 9,728 per layer".
//   - Beat 03: single vertical pulse climbs column 2 from emb to 36 ONCE, lighting each row once;
//              muted counter "36 layers, once each".
//   - Beat 04: ONE single vertical residual stream line draws beside column 2; each layer adds a bright tick into it;
//              muted label "one stream per column".
//   - Beat 05: three labels appear beside the grid ("every neuron", "once", "one stream") and pulse in order.
//   - Beat 06: calm hold on the plain grid and the three muted labels (no question mark drawn).

import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, FOCUS_CELL, NEURON_PANEL,
  CLIMB_COL, THREE_LABELS, THREE_LABEL_X, DUST,
  colX, rowY,
  masterFade, gridFadeIn, modelLabelOpacity, colDim, tokenOpacity, rowLabelOpacity,
  neuronPanelState, climbState, streamState, streamTickState, cellGlow, summaryLabelState, dustMotion,
} from './cues.js';

const WHO = 's5-01-two-costs-up';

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
        ? (d < 0.56 ? 1 : Math.max(0, 1 - (d - 0.56) / 0.24))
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

    // ---------- 1. Plain Series 1 Grid ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect cell materials so light-theme edges also dim cleanly during Beat 02 neuron panel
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

    // Muted model label "Qwen3-4B" cleanly visible on the left of the grid
    const modelLabel = label(world, 'Qwen3-4B', { height: 0.46, color: theme.dim, weight: 500, role: 'modelLabel' });
    leftAlign(modelLabel, colX(0) - 5.2, rowY(NY - 2) + 0.35, 0.25);

    // ---------- 2. Beat 02: Expanded All-Lit Neuron Dot Grid from Focus Cell (4, 5) ----------
    const neuronGroup = new THREE.Group();
    world.add(neuronGroup);

    const px = NEURON_PANEL.cx;
    const py = NEURON_PANEL.cy;
    const pz = NEURON_PANEL.z;
    const pw = NEURON_PANEL.w;
    const ph = NEURON_PANEL.h;

    // Backing card encloses the dot grid + top readout + bottom illustrative tag with explicit renderOrder
    const cardW = pw + 0.65;
    const cardH = ph + 1.55;
    const panelBackGeo = geo(new THREE.PlaneGeometry(cardW, cardH));
    const panelBackMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const panelBack = new THREE.Mesh(panelBackGeo, panelBackMat);
    panelBack.position.set(px, py + 0.04, pz - 0.06);
    panelBack.renderOrder = 5;
    neuronGroup.add(panelBack);

    const cardEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cardW, cardH)));
    const cardEdgeMat = mat(materials.figureLine('dim'));
    const cardEdge = new THREE.LineSegments(cardEdgeGeo, cardEdgeMat);
    cardEdge.position.set(px, py + 0.04, pz - 0.04);
    cardEdge.renderOrder = 6;
    neuronGroup.add(cardEdge);

    // Crisp inner dot-field frame in accent flow color
    const panelFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(pw, ph)));
    const panelFrameMat = mat(materials.figureLine('flow'));
    const panelFrame = new THREE.LineSegments(panelFrameGeo, panelFrameMat);
    panelFrame.position.set(px, py, pz);
    panelFrame.renderOrder = 6;
    neuronGroup.add(panelFrame);

    // Connector rails from focus cell (4, 5) to bottom corners of the opened card
    const fcx = colX(FOCUS_CELL.col);
    const fcy = rowY(FOCUS_CELL.row);
    const railPts = [
      new THREE.Vector3(fcx - CELL.w * 0.48, fcy + CELL.h * 0.48, 0.28),
      new THREE.Vector3(px - cardW / 2, py + 0.04 - cardH / 2, pz),
      new THREE.Vector3(fcx + CELL.w * 0.48, fcy + CELL.h * 0.48, 0.28),
      new THREE.Vector3(px + cardW / 2, py + 0.04 - cardH / 2, pz),
    ];
    const railGeo = geo(new THREE.BufferGeometry().setFromPoints(railPts));
    const railMat = mat(materials.figureLine('flow'));
    const rails = new THREE.LineSegments(railGeo, railMat);
    rails.renderOrder = 4;
    neuronGroup.add(rails);

    // Dense grid of neuron dots — EVERY SINGLE DOT IS LIT (no dark dots!)
    const dotCount = NEURON_PANEL.cols * NEURON_PANEL.rows;
    const dotGeo = geo(new THREE.CircleGeometry(0.088, 14));
    const dotMat = mat(materials.figureFill('flow'));
    const dotMesh = new THREE.InstancedMesh(dotGeo, dotMat, dotCount);
    dotMesh.renderOrder = 6;
    const dummy = new THREE.Object3D();
    const padX = 0.34;
    const padY = 0.28;
    const stepX = (pw - padX * 2) / (NEURON_PANEL.cols - 1);
    const stepY = (ph - padY * 2) / (NEURON_PANEL.rows - 1);
    const dotPositions = [];
    let dIdx = 0;
    for (let r = 0; r < NEURON_PANEL.rows; r += 1) {
      for (let c = 0; c < NEURON_PANEL.cols; c += 1) {
        const dx = px - pw / 2 + padX + c * stepX;
        const dy = py - ph / 2 + padY + r * stepY;
        dotPositions.push([dx, dy, c / (NEURON_PANEL.cols - 1)]);
        dummy.position.set(dx, dy, pz + 0.03);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        dotMesh.setMatrixAt(dIdx, dummy.matrix);
        dIdx += 1;
      }
    }
    dotMesh.instanceMatrix.needsUpdate = true;
    neuronGroup.add(dotMesh);

    // Ink readout "9,728 neurons" inside top of card + muted illustrative tag inside bottom of card
    const neuronReadout = label(neuronGroup, '9,728 neurons', { height: 0.46, color: theme.ink, weight: 600, role: 'readout' });
    neuronReadout.position.set(px, py + ph / 2 + 0.42, pz + 0.06);
    neuronReadout.renderOrder = 7;

    const neuronTag = label(neuronGroup, 'illustrative: real count 9,728 per layer', { height: 0.30, color: theme.dim, weight: 500, role: 'tag' });
    neuronTag.position.set(px, py - ph / 2 - 0.36, pz + 0.06);
    neuronTag.renderOrder = 7;

    // ---------- 3. Beat 03: Single Monotonic Column Climb (Each Row Lit Once) ----------
    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    const climbX = colX(CLIMB_COL);
    const climbPulseMat = tinted(mat(materials.packet(pulseTex)), theme.flow);
    const climbPulse = new THREE.Sprite(climbPulseMat);
    climbPulse.scale.set(1.25, 1.25, 1);
    climbPulse.position.set(climbX, 0, 0.36);
    world.add(climbPulse);

    // Small visited-once check ticks on the right edge of each row in CLIMB_COL
    const visitedTicks = [];
    const tickGeo = geo(new THREE.PlaneGeometry(0.16, 0.16));
    for (let j = 0; j < NY; j += 1) {
      const tm = mat(materials.figureFill('flow'));
      const m = new THREE.Mesh(tickGeo, tm);
      m.position.set(climbX + CELL.w * 0.5 + 0.24, rowY(j), 0.26);
      world.add(m);
      visitedTicks.push({ row: j, mesh: m, mat: tm });
    }

    // Muted counter "36 layers, once each" beside column 2 (with clean theme-bg backdrop)
    const counterLabel = label(world, '36 layers, once each', { height: 0.44, color: theme.dim, weight: 500, role: 'counter' });
    leftAlign(counterLabel, climbX + CELL.w * 0.5 + 0.72, rowY(8), 0.55);
    counterLabel.renderOrder = 7;
    const counterBgGeo = geo(new THREE.PlaneGeometry(counterLabel.scale.x + 0.42, counterLabel.scale.y + 0.22));
    const counterBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const counterBg = new THREE.Mesh(counterBgGeo, counterBgMat);
    counterBg.position.set(counterLabel.position.x, counterLabel.position.y, 0.50);
    counterBg.renderOrder = 6;
    world.add(counterBg);

    // ---------- 4. Beat 04: Single Vertical Residual Stream + Per-Layer Add Ticks ----------
    const streamGroup = new THREE.Group();
    world.add(streamGroup);
    const streamX = climbX + CELL.w * 0.5 + 0.42;

    // ONE single vertical stream ribbon (never parallel lanes!)
    const streamRibbonGeo = geo(new THREE.PlaneGeometry(0.085, NY - 1));
    const streamRibbonMat = mat(materials.figureFill('flow'));
    const streamRibbon = new THREE.Mesh(streamRibbonGeo, streamRibbonMat);
    streamRibbon.position.set(streamX, (NY - 1) / 2, 0.30);
    streamGroup.add(streamRibbon);

    const streamPulseMat = tinted(mat(materials.packet(pulseTex)), theme.flow);
    const streamPulse = new THREE.Sprite(streamPulseMat);
    streamPulse.scale.set(0.92, 0.92, 1);
    streamPulse.position.set(streamX, 0, 0.38);
    streamGroup.add(streamPulse);

    // Per-layer horizontal tick dropping from each cell (rows 1..11) into the single stream line
    const streamTicks = [];
    const addBarGeo = geo(new THREE.PlaneGeometry(1, 0.055));
    const addNodeGeo = geo(new THREE.CircleGeometry(0.095, 14));
    const xCellEdge = climbX + CELL.w * 0.5;
    const bridgeW = streamX - xCellEdge;
    for (let j = 1; j < NY; j += 1) {
      const barMat = mat(materials.figureFill('flow'));
      const bar = new THREE.Mesh(addBarGeo, barMat);
      bar.position.set(xCellEdge + bridgeW / 2, rowY(j), 0.32);
      const nodeMat = mat(materials.figureFill('ink'));
      const node = new THREE.Mesh(addNodeGeo, nodeMat);
      node.position.set(streamX, rowY(j), 0.35);
      streamGroup.add(bar, node);
      streamTicks.push({ row: j, bar, barMat, node, nodeMat });
    }

    const streamLabel = label(streamGroup, 'one stream per column', { height: 0.44, color: theme.dim, weight: 500, role: 'streamLabel' });
    leftAlign(streamLabel, streamX + 0.48, rowY(6.5), 0.55);
    streamLabel.renderOrder = 7;
    const streamLabelBgGeo = geo(new THREE.PlaneGeometry(streamLabel.scale.x + 0.42, streamLabel.scale.y + 0.22));
    const streamLabelBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const streamLabelBg = new THREE.Mesh(streamLabelBgGeo, streamLabelBgMat);
    streamLabelBg.position.set(streamLabel.position.x, streamLabel.position.y, 0.50);
    streamLabelBg.renderOrder = 6;
    streamGroup.add(streamLabelBg);

    // ---------- 5. Beat 05 & Beat 06: Three Summary Labels ("every neuron", "once", "one stream") ----------
    const summaryGroup = new THREE.Group();
    world.add(summaryGroup);

    const summaryItems = THREE_LABELS.map((spec) => {
      const dimSprite = label(summaryGroup, spec.text, { height: 0.58, color: theme.dim, weight: 500, role: 'summaryDim' });
      const inkSprite = label(summaryGroup, spec.text, { height: 0.58, color: theme.ink, weight: 600, role: 'summaryInk' });
      leftAlign(dimSprite, THREE_LABEL_X, spec.y, 0.30);
      leftAlign(inkSprite, THREE_LABEL_X, spec.y, 0.34);

      const barGeo = geo(new THREE.PlaneGeometry(0.11, 0.62));
      const barMat = mat(materials.figureFill('flow'));
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(THREE_LABEL_X - 0.34, spec.y, 0.30);
      summaryGroup.add(bar);

      return {
        spec,
        dimSprite,
        inkSprite,
        baseScaleX: dimSprite.scale.x,
        baseScaleY: dimSprite.scale.y,
        bar,
        barMat,
      };
    });

    // ---------- 6. Background Dust ----------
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
      build: () => gridFadeIn(now),
      dim: (i) => colDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Plain Series 1 Grid + model label
      grid.update(t, gridState);
      modelLabel.material.opacity = modelLabelOpacity(t);

      // 2. Beat 02: All-lit neuron dot grid
      const ns = neuronPanelState(t);
      if (isLight && ns.opacity > 0.01) {
        for (const rec of cellRecords) {
          const isFocus = rec.col === FOCUS_CELL.col && rec.row === FOCUS_CELL.row;
          const mult = isFocus ? 1 : (1 - 0.72 * ns.opacity);
          for (const p of rec.parts) p.mat.opacity *= mult;
        }
      }
      const showPanel = ns.opacity > 0.005;
      neuronGroup.visible = showPanel;
      if (showPanel) {
        panelBackMat.opacity = (isLight ? 0.97 : 0.95) * ns.opacity;
        cardEdgeMat.opacity = 0.50 * ns.opacity;
        panelFrameMat.opacity = 0.85 * ns.opacity;
        railMat.opacity = 0.55 * ns.opacity;
        dotMat.opacity = (isLight ? 0.94 : 0.95) * ns.opacity;
        // Every dot opens cleanly in a left-to-right ripple, then ALL stay 100% lit together
        for (let k = 0; k < dotPositions.length; k += 1) {
          const [dx, dy, uCol] = dotPositions[k];
          const localAppear = Math.min(1, Math.max(0, (ns.dotWave * 1.45 - uCol * 0.45)));
          const s = 0.15 + 0.85 * localAppear;
          dummy.position.set(dx, dy, pz + 0.03);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          dotMesh.setMatrixAt(k, dummy.matrix);
        }
        dotMesh.instanceMatrix.needsUpdate = true;
        neuronReadout.material.opacity = ns.readoutOpacity;
        neuronTag.material.opacity = ns.tagOpacity;
      }

      // 3. Beat 03: Single climb on CLIMB_COL (each row visited once)
      const cs = climbState(t);
      climbPulse.visible = cs.pulseOpacity > 0.01;
      climbPulse.position.y = cs.y;
      climbPulseMat.opacity = cs.pulseOpacity;

      for (const tk of visitedTicks) {
        const hit = cs.trailOpacity > 0.01 && cs.visitedMaxRow >= tk.row;
        tk.mesh.visible = hit;
        tk.mat.opacity = hit ? 0.85 * cs.trailOpacity : 0;
      }
      counterLabel.visible = cs.counterOpacity > 0.01;
      counterLabel.material.opacity = cs.counterOpacity;
      counterBg.visible = cs.counterOpacity > 0.01;
      counterBgMat.opacity = 0.88 * cs.counterOpacity;

      // 4. Beat 04: Single residual stream line + per-layer add ticks
      const st = streamState(t);
      streamGroup.visible = st.opacity > 0.005;
      if (streamGroup.visible) {
        const len = Math.max(1e-4, (NY - 1) * st.draw);
        streamRibbon.scale.y = len / (NY - 1);
        streamRibbon.position.y = len / 2;
        streamRibbonMat.opacity = (isLight ? 0.90 : 0.88) * st.opacity;

        streamPulse.visible = st.pulseOpacity > 0.01;
        streamPulse.position.y = st.climbY;
        streamPulseMat.opacity = st.pulseOpacity;

        for (const tk of streamTicks) {
          const ts = streamTickState(t, tk.row);
          const vis = ts.opacity > 0.01;
          tk.bar.visible = vis;
          tk.node.visible = vis;
          if (vis) {
            const w = Math.max(1e-4, bridgeW * ts.progress);
            tk.bar.scale.x = w;
            tk.bar.position.x = xCellEdge + w / 2;
            tk.barMat.opacity = (0.55 + 0.45 * ts.flash) * ts.opacity;
            const nscl = 0.8 + 0.45 * ts.flash;
            tk.node.scale.setScalar(nscl);
            tk.nodeMat.opacity = (0.65 + 0.35 * ts.flash) * ts.opacity;
          }
        }
        streamLabel.material.opacity = st.labelOpacity;
        streamLabelBg.visible = st.labelOpacity > 0.01;
        streamLabelBgMat.opacity = 0.88 * st.labelOpacity;
      }

      // 5. Beat 05 & 06: Three summary labels ("every neuron", "once", "one stream")
      for (let i = 0; i < summaryItems.length; i += 1) {
        const item = summaryItems[i];
        const ss = summaryLabelState(t, i);
        const vis = ss.opacity > 0.005;
        item.dimSprite.visible = vis;
        item.inkSprite.visible = vis && ss.pulse > 0.01;
        item.bar.visible = vis;
        if (vis) {
          const scl = 1 + 0.10 * ss.pulse;
          item.dimSprite.scale.set(item.baseScaleX * scl, item.baseScaleY * scl, 1);
          item.inkSprite.scale.set(item.baseScaleX * scl, item.baseScaleY * scl, 1);
          item.dimSprite.position.x = THREE_LABEL_X + (item.baseScaleX * scl) / 2;
          item.inkSprite.position.x = THREE_LABEL_X + (item.baseScaleX * scl) / 2;
          item.dimSprite.material.opacity = ss.opacity * (1 - 0.85 * ss.pulse);
          item.inkSprite.material.opacity = ss.opacity * ss.pulse;
          item.barMat.opacity = ss.opacity * (0.35 + 0.65 * ss.pulse);
        }
      }

      // 6. Dust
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
