// S5-09: Back to the search (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-09-back-to-the-search.md cue-for-cue.
import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  makeLabel, disposeLabel, clamp, lerp, hermitePath,
} from 'core';
import meta from './meta.js';
import {
  MINI_TOKENS, FULL_TOKENS, FULL_NX, FULL_NY, FULL_ROW_LABELS, FULL_WORLD_Y,
  FULL_COL_X, FULL_ROW_Y, FULL_ATTN, FULL_PULSE_COL,
  RECAP_TILES, Q_CENTERS, Q4_LIT_COLS, DUST,
  masterFade, recapState, recapTileState, questionsTagState,
  beat4State, beat5State, beat6State, beat7State, beat8State, dustMotion,
} from './cues.js';

const WHO = 's5-09-back-to-the-search';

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

/** Build explicit dashed rectangle line segments (works crisply in both dark & light themes). */
function dashedRectPoints(THREE, cx, cy, w, h, dash = 0.22, gap = 0.14, z = 0.20) {
  const pts = [];
  const step = dash + gap;
  const addEdge = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (let d = 0; d < len; d += step) {
      const u0 = d / len;
      const u1 = Math.min(1, (d + dash) / len);
      pts.push(
        new THREE.Vector3(lerp(x0, x1, u0), lerp(y0, y1, u0), z),
        new THREE.Vector3(lerp(x0, x1, u1), lerp(y0, y1, u1), z),
      );
    }
  };
  const xL = cx - w / 2;
  const xR = cx + w / 2;
  const yB = cy - h / 2;
  const yT = cy + h / 2;
  addEdge(xL, yB, xR, yB);
  addEdge(xR, yB, xR, yT);
  addEdge(xR, yT, xL, yT);
  addEdge(xL, yT, xL, yB);
  return pts;
}

/** Quadratic vertical depth arc curving left/right between two rows in a column. */
function verticalArcPoints(THREE, x0, y0, y1, bulgeX, z = 0.22, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const u = i / n;
    const w = 4 * u * (1 - u);
    pts.push(new THREE.Vector3(x0 + bulgeX * w, lerp(y0, y1, u), z + 0.18 * w));
  }
  return pts;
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

    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    // ---------- 1. Beats 01..03: Central Dense Series 1 Mini-Grid + 10 Signature Recap Tiles ----------
    const recapGroup = top(new THREE.Group());

    const miniWorld = new THREE.Group();
    miniWorld.position.set(0, 0.55, 0);
    miniWorld.scale.setScalar(0.45);
    recapGroup.add(miniWorld);

    const miniGrid = createGrid({
      THREE, parent: miniWorld, materials, theme, columns: 5, rows: 6,
      tokens: [...MINI_TOKENS], cellMode: 'barcode', seed: 5091,
    });
    disposers.push(() => miniGrid.dispose());

    const miniLbl = label(recapGroup, 'Series 2 works here', {
      height: 0.44, color: theme.dim, weight: 500, role: 'series2Here',
    });
    miniLbl.position.set(0, 3.65, 0.25);

    const acrossHead = label(recapGroup, 'across · Series 4', {
      height: 0.46, color: theme.attention, weight: 600, role: 'groupHead',
    });
    acrossHead.position.set(-9.1, 6.85, 0.25);

    const upHead = label(recapGroup, 'up · Series 5', {
      height: 0.46, color: theme.flow, weight: 600, role: 'groupHead',
    });
    upHead.position.set(9.1, 6.85, 0.25);

    // Build all 10 miniature signature tiles
    const TILE_W = 3.95;
    const TILE_H = 2.25;
    const tileFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(TILE_W, TILE_H)));
    const tileBackGeo = geo(new THREE.PlaneGeometry(TILE_W, TILE_H));
    const miniDotGeo = geo(new THREE.CircleGeometry(0.11, 16));
    const miniBoxGeo = geo(new THREE.PlaneGeometry(0.46, 0.26));

    const recapTileObjs = RECAP_TILES.map((def, idx) => {
      const grp = new THREE.Group();
      grp.position.set(def.x, def.y, 0.05);
      recapGroup.add(grp);

      const isAcross = def.group === 'across';
      const backMat = tinted(mat(materials.figureFill('dim')), theme.cellFill);
      const frameMat = mat(materials.line(isAcross ? 'attention' : 'flow'));
      grp.add(new THREE.Mesh(tileBackGeo, backMat), new THREE.LineSegments(tileFrameGeo, frameMat));

      const title = label(grp, def.title, { height: 0.30, color: theme.dim, weight: 600, role: 'tileTitle' });
      title.position.set(0, -TILE_H / 2 + 0.32, 0.16);

      // Unique miniature glyph per tile driven by phase (0..1)
      const glyphMat = mat(materials.stroke(isAcross ? 'attention' : 'flow'));
      const lineMat = mat(materials.line(isAcross ? 'attention' : 'flow'));
      const dimLineMat = tinted(mat(materials.figureLine('dim')), theme.dim);
      const movers = [];

      if (def.id === 'thin-cache') {
        // Wide faint box compressing into a thin bright latent strip
        const wide = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.4, 0.82))), dimLineMat);
        wide.position.set(-0.65, 0.24, 0.10);
        const thin = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.28, 0.82)), glyphMat);
        thin.position.set(0.85, 0.24, 0.12);
        const arr = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0.15, 0.24, 0.12), new THREE.Vector3(0.60, 0.24, 0.12),
        ])), lineMat);
        grp.add(wide, thin, arr);
        movers.push((ph) => { thin.scale.y = 0.72 + 0.28 * Math.sin(ph * Math.PI * 2); });
      } else if (def.id === 'shared-cache') {
        // Two upper rows pointing down to one shared strip
        const strip = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.9, 0.20)), glyphMat);
        strip.position.set(0, -0.05, 0.12);
        const r1 = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.9, 0.24))), dimLineMat);
        r1.position.set(0, 0.56, 0.10);
        const links = new THREE.LineSegments(geo(new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-0.5, 0.42, 0.12), new THREE.Vector3(-0.5, 0.08, 0.12),
          new THREE.Vector3(0.5, 0.42, 0.12), new THREE.Vector3(0.5, 0.08, 0.12),
        ])), lineMat);
        grp.add(strip, r1, links);
        movers.push((ph) => { strip.scale.x = 0.88 + 0.12 * Math.sin(ph * Math.PI * 2); });
      } else if (def.id === 'window-rows') {
        // 5 mini cells + short sliding window bracket & local arcs
        for (let c = 0; c < 5; c += 1) {
          const b = new THREE.LineSegments(geo(new THREE.EdgesGeometry(miniBoxGeo)), dimLineMat);
          b.position.set((c - 2) * 0.62, 0.06, 0.10);
          grp.add(b);
        }
        const win = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.42, 0.46))), lineMat);
        win.position.set(0.62, 0.06, 0.14);
        const arc = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          arcPoints([0.62, 0.22, 0.14], [0, 0.22, 0.14], { lift: 0.42, zLift: 0.05, n: 18 })
            .map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        )), lineMat);
        grp.add(win, arc);
        movers.push((ph) => { win.position.x = lerp(-0.62, 0.62, 0.5 + 0.5 * Math.sin(ph * Math.PI * 2)); });
      } else if (def.id === 'chosen-arcs') {
        // 5 mini cells, only 2 chosen attention arcs
        for (let c = 0; c < 5; c += 1) {
          const b = new THREE.LineSegments(geo(new THREE.EdgesGeometry(miniBoxGeo)), dimLineMat);
          b.position.set((c - 2) * 0.62, 0.02, 0.10);
          grp.add(b);
        }
        const a1 = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          arcPoints([1.24, 0.18, 0.14], [-1.24, 0.18, 0.14], { lift: 0.65, zLift: 0.05, n: 20 })
            .map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        )), lineMat);
        const a2 = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          arcPoints([1.24, 0.18, 0.14], [0, 0.18, 0.14], { lift: 0.45, zLift: 0.05, n: 20 })
            .map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        )), lineMat);
        grp.add(a1, a2);
        movers.push((ph) => {
          a1.geometry.setDrawRange(0, Math.max(2, Math.round(20 * clamp(ph * 1.4, 0, 1))));
          a2.geometry.setDrawRange(0, Math.max(2, Math.round(20 * clamp(ph * 1.4 - 0.2, 0, 1))));
        });
      } else if (def.id === 'state-bar') {
        // Running fixed state bar gliding across 5 cells (no arcs!)
        for (let c = 0; c < 5; c += 1) {
          const b = new THREE.LineSegments(geo(new THREE.EdgesGeometry(miniBoxGeo)), dimLineMat);
          b.position.set((c - 2) * 0.62, 0.18, 0.10);
          grp.add(b);
        }
        const bar = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.95, 0.14)), glyphMat);
        bar.position.set(0, 0.56, 0.14);
        grp.add(bar);
        movers.push((ph) => { bar.position.x = lerp(-1.1, 1.1, ph); });
      } else if (def.id === 'expert-slots') {
        // 6 mini expert slots, 2 lighting up
        const slots = [];
        for (let k = 0; k < 6; k += 1) {
          const sx = (k - 2.5) * 0.50;
          const m = mat(materials.stroke('flow'));
          const sq = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.36, 0.52)), m);
          sq.position.set(sx, 0.25, 0.12);
          const ed = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.36, 0.52))), dimLineMat);
          ed.position.set(sx, 0.25, 0.14);
          grp.add(sq, ed);
          slots.push({ k, m });
        }
        movers.push((ph, op) => {
          const a = Math.floor(ph * 3) % 6;
          const b = (a + 3) % 6;
          for (const s of slots) s.m.opacity = (s.k === a || s.k === b ? 0.85 : 0.10) * op;
        });
      } else if (def.id === 'lookup-block') {
        // N-gram table block on left pointing into cell on right
        const tbl = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.15, 0.78))), dimLineMat);
        tbl.position.set(-0.75, 0.25, 0.10);
        const hi = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.05, 0.16)), glyphMat);
        hi.position.set(-0.75, 0.25, 0.12);
        const target = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.65, 0.45))), lineMat);
        target.position.set(0.95, 0.25, 0.12);
        const arr = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-0.12, 0.25, 0.12), new THREE.Vector3(0.58, 0.25, 0.12),
        ])), lineMat);
        grp.add(tbl, hi, target, arr);
        movers.push((ph) => { hi.position.y = lerp(-0.02, 0.52, Math.floor(ph * 4) / 3); });
      } else if (def.id === 'lane-column') {
        // 4 parallel vertical lanes climbing with a pulse dot
        const dots = [];
        for (let k = 0; k < 4; k += 1) {
          const lx = (k - 1.5) * 0.46;
          const ln = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(lx, -0.22, 0.10), new THREE.Vector3(lx, 0.74, 0.10),
          ])), lineMat);
          const d = new THREE.Mesh(miniDotGeo, glyphMat);
          d.scale.setScalar(0.65);
          d.position.set(lx, 0.2, 0.14);
          grp.add(ln, d);
          dots.push(d);
        }
        movers.push((ph) => {
          dots.forEach((d, k) => { d.position.y = lerp(-0.20, 0.72, (ph + k * 0.12) % 1); });
        });
      } else if (def.id === 'depth-arcs') {
        // Vertical stack + attention arcs curving upward over depth
        for (let r = 0; r < 4; r += 1) {
          const b = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.55, 0.16))), dimLineMat);
          b.position.set(-0.45, -0.18 + r * 0.28, 0.10);
          grp.add(b);
        }
        const a1 = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          verticalArcPoints(THREE, -0.15, -0.18, 0.66, 0.95, 0.14, 20),
        )), mat(materials.line('attention')));
        const a2 = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          verticalArcPoints(THREE, -0.15, 0.10, 0.66, 0.62, 0.14, 20),
        )), mat(materials.line('attention')));
        grp.add(a1, a2);
        movers.push((ph, op) => {
          a1.material.opacity = 0.85 * op;
          a2.material.opacity = 0.85 * op;
          a1.geometry.setDrawRange(0, Math.max(2, Math.round(21 * clamp(ph * 1.4, 0, 1))));
          a2.geometry.setDrawRange(0, Math.max(2, Math.round(21 * clamp(ph * 1.4 - 0.15, 0, 1))));
        });
      } else if (def.id === 'loop-band') {
        // Mini column + bracket + return arc
        for (let r = 0; r < 4; r += 1) {
          const b = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.62, 0.16))), dimLineMat);
          b.position.set(0.25, -0.18 + r * 0.28, 0.10);
          grp.add(b);
        }
        const loop = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(
          verticalArcPoints(THREE, -0.10, 0.38, 0.10, -0.82, 0.14, 20),
        )), lineMat);
        const dot = new THREE.Mesh(miniDotGeo, glyphMat);
        dot.scale.setScalar(0.7);
        grp.add(loop, dot);
        movers.push((ph) => { dot.position.set(0.25, lerp(-0.18, 0.66, ph), 0.16); });
      }

      return { idx, grp, backMat, frameMat, title, glyphMat, lineMat, dimLineMat, movers };
    });

    // ---------- 2. Persistent Top-Right Tag: "questions, not tested" (Beats 03..07 ONLY!) ----------
    const qTag = label(root, 'questions, not tested', {
      height: 0.56, color: theme.dim, weight: 600, role: 'questionsNotTested',
    });
    const qTagBaseSX = qTag.scale.x;
    const qTagBaseSY = qTag.scale.y;
    const camPosPath = hermitePath(meta.camera.map((k) => ({ t: k.t, v: k.pos })));
    const camTargetPath = hermitePath(meta.camera.map((k) => ({ t: k.t, v: k.target })));

    // ---------- 3. Beat 04 Question Stage: Experts Tile at [-6, 3] ----------
    const q4Grp = top(new THREE.Group());
    q4Grp.position.set(Q_CENTERS.q4[0], Q_CENTERS.q4[1], 0);
    const q4FrameMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    q4Grp.add(new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(8.6, 4.9))), q4FrameMat));

    const q4Illus = label(q4Grp, 'illustrative: ten of 512', {
      height: 0.30, color: theme.dim, weight: 500, role: 'q4Tag',
    });
    q4Illus.position.set(0, -2.02, 0.20);

    const q4Mark = label(q4Grp, '?', { height: 0.92, color: theme.dim, weight: 700, role: 'qMark' });
    q4Mark.position.set(3.45, 1.55, 0.24);

    // 5 columns, each showing 10 mini expert slots with 1 marked slot containing 1 neuron dot!
    const q4Cols = [];
    const slotGeo = geo(new THREE.PlaneGeometry(0.92, 0.18));
    const slotEdGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.92, 0.18)));
    const neuronDotGeo = geo(new THREE.CircleGeometry(0.11, 20));
    const MARKED_SLOT = 5;

    for (let c = 0; c < 5; c += 1) {
      const cx = (c - 2) * 1.48;
      const tok = label(q4Grp, MINI_TOKENS[c], { height: 0.32, color: theme.ink, weight: 500, role: 'q4Tok' });
      tok.position.set(cx, -1.48, 0.20);

      const slotMats = [];
      for (let s = 0; s < 10; s += 1) {
        const sy = -1.02 + s * 0.25;
        const isMarked = s === MARKED_SLOT;
        const fMat = isMarked ? mat(materials.stroke('flow')) : tinted(mat(materials.figureFill('dim')), theme.dim);
        const eMat = isMarked ? mat(materials.line('flow')) : tinted(mat(materials.figureLine('dim')), theme.dim);
        const f = new THREE.Mesh(slotGeo, fMat);
        f.position.set(cx, sy, 0.10);
        const e = new THREE.LineSegments(slotEdGeo, eMat);
        e.position.set(cx, sy, 0.12);
        q4Grp.add(f, e);
        slotMats.push({ isMarked, fMat, eMat });
      }
      // Single marked neuron dot inside slot MARKED_SLOT
      const isLitCol = Q4_LIT_COLS.includes(c);
      const dotMat = isLitCol
        ? mat(materials.stroke('flow'))
        : tinted(mat(materials.figureFill('dim')), theme.dim);
      const dot = new THREE.Mesh(neuronDotGeo, dotMat);
      dot.position.set(cx, -1.02 + MARKED_SLOT * 0.25, 0.18);
      q4Grp.add(dot);
      q4Cols.push({ c, tok, slotMats, dot, dotMat, isLitCol });
    }

    // ---------- 4. Beat 05 Question Stage: No-Arcs State Bar + Drifting Probe Ring at [6, 3] ----------
    const q5Grp = top(new THREE.Group());
    q5Grp.position.set(Q_CENTERS.q5[0], Q_CENTERS.q5[1], 0);
    const q5FrameMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    q5Grp.add(new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(8.6, 4.9))), q5FrameMat));

    const q5Cells = [];
    const q5CellGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.15, 0.56)));
    for (let c = 0; c < 5; c += 1) {
      const cx = (c - 2) * 1.48;
      const eMat = tinted(mat(materials.figureLine('dim')), theme.dim);
      const box = new THREE.LineSegments(q5CellGeo, eMat);
      box.position.set(cx, -1.10, 0.12);
      const tok = label(q5Grp, MINI_TOKENS[c], { height: 0.30, color: theme.ink, weight: 500, role: 'q5Tok' });
      tok.position.set(cx, -1.72, 0.20);
      q5Grp.add(box, tok);
      q5Cells.push({ eMat, tok });
    }

    // Running state bar across the row (NO attention arcs!)
    const stateBarW = 6.9;
    const stateBarFill = new THREE.Mesh(geo(new THREE.PlaneGeometry(stateBarW, 0.22)), mat(materials.stroke('attention')));
    stateBarFill.position.set(0, -0.45, 0.14);
    const stateBarEdge = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(stateBarW, 0.22))), mat(materials.line('attention')));
    stateBarEdge.position.set(0, -0.45, 0.16);
    q5Grp.add(stateBarFill, stateBarEdge);

    const stateBarLbl = label(q5Grp, 'running state · no arcs', { height: 0.28, color: theme.attention, weight: 500, role: 'q5Lbl' });
    stateBarLbl.position.set(0, -0.10, 0.20);

    // Drifting unsettled probe ring + "?" over the empty arc space above the row
    const probeGrp = new THREE.Group();
    const ringPts = [];
    for (let i = 0; i <= 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.22));
    }
    const probeRingMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    probeGrp.add(new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(ringPts)), probeRingMat));
    const crossHairPts = [
      new THREE.Vector3(-0.85, 0, 0.22), new THREE.Vector3(-0.46, 0, 0.22),
      new THREE.Vector3(0.46, 0, 0.22), new THREE.Vector3(0.85, 0, 0.22),
      new THREE.Vector3(0, -0.85, 0.22), new THREE.Vector3(0, -0.46, 0.22),
      new THREE.Vector3(0, 0.46, 0.22), new THREE.Vector3(0, 0.85, 0.22),
    ];
    probeGrp.add(new THREE.LineSegments(geo(new THREE.BufferGeometry().setFromPoints(crossHairPts)), probeRingMat));
    const q5Mark = label(probeGrp, '?', { height: 0.66, color: theme.dim, weight: 700, role: 'qMark' });
    q5Mark.position.set(0, 0, 0.26);
    q5Grp.add(probeGrp);

    // ---------- 5. Beat 06 Question Stage: Looped Row + 2 Ghost Copies + Flickering Lead Lines at [-6, -3] ----------
    const q6Grp = top(new THREE.Group());
    q6Grp.position.set(Q_CENTERS.q6[0], Q_CENTERS.q6[1], 0);
    const q6FrameMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    q6Grp.add(new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(8.6, 4.9))), q6FrameMat));

    const gBoxW = 3.2;
    const gBoxH = 0.72;
    const gFillGeo = geo(new THREE.PlaneGeometry(gBoxW, gBoxH));
    const gEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(gBoxW, gBoxH, 0.22)));

    const q6LowFillMat = mat(materials.stroke('flow'));
    const q6LowEdgeMat = mat(materials.line('flow'));
    const q6Low = new THREE.Group();
    q6Low.position.set(-0.55, -1.45, 0.14);
    q6Low.add(new THREE.Mesh(gFillGeo, q6LowFillMat), new THREE.LineSegments(gEdgeGeo, q6LowEdgeMat));
    q6Grp.add(q6Low);

    const q6HighFillMat = mat(materials.stroke('flow'));
    const q6HighEdgeMat = mat(materials.line('flow'));
    const q6High = new THREE.Group();
    q6High.position.set(-0.55, 1.45, 0.14);
    q6High.add(new THREE.Mesh(gFillGeo, q6HighFillMat), new THREE.LineSegments(gEdgeGeo, q6HighEdgeMat));
    q6Grp.add(q6High);

    const q6LowLbl = label(q6Grp, 'pass 1 depth', { height: 0.30, color: theme.dim, weight: 500, role: 'q6Pass' });
    q6LowLbl.position.set(2.35, -1.45, 0.22);
    const q6HighLbl = label(q6Grp, 'pass 2 depth', { height: 0.30, color: theme.dim, weight: 500, role: 'q6Pass' });
    q6HighLbl.position.set(2.35, 1.45, 0.22);

    // One shared muted weight block between them with a single neuron dot
    const q6BlockFillMat = tinted(mat(materials.figureFill('dim')), theme.dim);
    const q6BlockEdgeMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const q6Block = new THREE.Group();
    q6Block.position.set(-0.55, 0, 0.14);
    q6Block.add(
      new THREE.Mesh(geo(new THREE.PlaneGeometry(2.6, 0.78)), q6BlockFillMat),
      new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.6, 0.78, 0.20))), q6BlockEdgeMat),
    );
    const q6DotMat = mat(materials.stroke('flow'));
    const q6Dot = new THREE.Mesh(geo(new THREE.CircleGeometry(0.18, 22)), q6DotMat);
    q6Dot.position.set(0, 0, 0.16);
    q6Block.add(q6Dot);
    q6Grp.add(q6Block);

    // Two lead lines from the single neuron dot to the two ghost copies (flickering back and forth!)
    const q6LowLineMat = mat(materials.line('flow'));
    const q6LowLine = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.55, -0.22, 0.22),
      new THREE.Vector3(-0.55, -1.06, 0.22),
    ])), q6LowLineMat);
    const q6HighLineMat = mat(materials.line('flow'));
    const q6HighLine = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.55, 0.22, 0.22),
      new THREE.Vector3(-0.55, 1.06, 0.22),
    ])), q6HighLineMat);
    q6Grp.add(q6LowLine, q6HighLine);

    const q6Mark = label(q6Grp, '?', { height: 0.92, color: theme.dim, weight: 700, role: 'qMark' });
    q6Mark.position.set(1.85, 0, 0.24);

    // ---------- 6. Beat 07 Question Stage: Depth Arcs beside Dashed Plain-Sum Outline at [6, -3] ----------
    const q7Grp = top(new THREE.Group());
    q7Grp.position.set(Q_CENTERS.q7[0], Q_CENTERS.q7[1], 0);
    const q7FrameMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    q7Grp.add(new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(8.6, 4.9))), q7FrameMat));

    // Left mini-column (6 rows) with depth arcs curving up to top row
    const colX7 = -2.05;
    const q7RowYs = [-1.55, -0.92, -0.29, 0.34, 0.97, 1.60];
    const q7CellEdgeMat = mat(materials.line('flow'));
    const q7CellFillMat = mat(materials.stroke('flow'));
    const q7CellGeo = geo(new THREE.PlaneGeometry(1.35, 0.40));
    const q7CellEdGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.35, 0.40)));
    for (const y of q7RowYs) {
      const f = new THREE.Mesh(q7CellGeo, q7CellFillMat);
      f.position.set(colX7, y, 0.10);
      const e = new THREE.LineSegments(q7CellEdGeo, q7CellEdgeMat);
      e.position.set(colX7, y, 0.12);
      q7Grp.add(f, e);
    }

    const depthArcObjs = [];
    for (let k = 0; k < 5; k += 1) {
      const pts = verticalArcPoints(THREE, colX7 + 0.72, q7RowYs[k], q7RowYs[5], 0.65 + (4 - k) * 0.32, 0.18, 28);
      const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
      const m = mat(materials.line('attention'));
      const ln = new THREE.Line(g, m);
      q7Grp.add(ln);

      const pm = mat(materials.packet(pulseTex));
      const sp = new THREE.Sprite(pm);
      sp.scale.set(0.46, 0.46, 1);
      q7Grp.add(sp);
      depthArcObjs.push({ k, pts, g, m, ln, pm, sp });
    }

    // Right side: Plain residual sum bar drawn ONLY as a DASHED muted outline (NEVER solid!) + "?"
    const dashBarX = 2.05;
    const dashBarPts = dashedRectPoints(THREE, dashBarX, 0.02, 1.25, 3.55, 0.20, 0.16, 0.20);
    const dashBarMat = tinted(mat(materials.figureLine('dim')), theme.dim);
    const dashBar = new THREE.LineSegments(geo(new THREE.BufferGeometry().setFromPoints(dashBarPts)), dashBarMat);
    q7Grp.add(dashBar);

    const q7Mark = label(q7Grp, '?', { height: 0.92, color: theme.dim, weight: 700, role: 'qMark' });
    q7Mark.position.set(dashBarX, 0.02, 0.24);
    const q7Sub = label(q7Grp, 'plain sum', { height: 0.28, color: theme.dim, weight: 500, role: 'q7Sub' });
    q7Sub.position.set(dashBarX, -2.05, 0.20);

    // ---------- 7. Beat 08: Converging Ghost Tiles + Full Series 1 Plain Qwen3-4B Grid ----------
    const mergeGrp = top(new THREE.Group());
    const mergeSpecs = [
      [-10, 5], [-6, 3], [6, 3], [10, 5], [-6, -3], [6, -3],
    ];
    const mergeMats = [];
    const mergeMeshes = mergeSpecs.map(([sx, sy]) => {
      const m = mat(materials.line('flow'));
      const box = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.6, 1.6))), m);
      box.position.set(sx, sy, 0.10);
      mergeGrp.add(box);
      mergeMats.push(m);
      return { sx, sy, box, m };
    });

    const fullWorld = top(new THREE.Group());
    fullWorld.position.set(0, FULL_WORLD_Y, 0);

    const fullGrid = createGrid({
      THREE, parent: fullWorld, materials, theme, columns: FULL_NX, rows: FULL_NY,
      tokens: [...FULL_TOKENS], rowLabels: { ...FULL_ROW_LABELS }, cellMode: 'barcode', seed: 0,
    });
    disposers.push(() => fullGrid.dispose());

    const fullAmb = Array.from({ length: FULL_NX }, () => new Float32Array(FULL_NY));
    const fullBundle = createAttentionBundle({
      THREE, parent: fullWorld, materials, columnX: FULL_COL_X, rowY: FULL_ROW_Y,
      layer: FULL_ATTN.layer, src: FULL_ATTN.src, targets: [...FULL_ATTN.targets],
      t0: 60.2, dur: 1.0, stagger: 0.14, alpha: (t) => beat8State(t).attnAlpha,
    });
    disposers.push(() => fullBundle.dispose());

    const fullPulseMat = tinted(mat(materials.packet(pulseTex)), theme.flow);
    const fullPulse = new THREE.Sprite(fullPulseMat);
    fullPulse.scale.set(1.25, 1.25, 1);
    fullPulse.position.set(FULL_COL_X(FULL_PULSE_COL), 0, 0.30);
    fullWorld.add(fullPulse);

    const qwenLbl = label(fullWorld, 'Qwen3-4B', {
      height: 0.56, color: theme.dim, weight: 600, role: 'qwenBaseline',
    });
    qwenLbl.position.set(FULL_COL_X(0) + 0.65, FULL_ROW_Y(FULL_NY - 1) + 0.92, 0.28);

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
    const miniGridState = {
      build: () => recapState(now).miniBuild,
      dim: () => recapState(now).dimInB3,
      glow: () => 0,
      tokenOpacity: () => recapState(now).miniBuild * recapState(now).dimInB3,
    };
    const fullGridState = {
      build: (i, j) => beat8State(now).fullBuild(i, j),
      dim: () => 1,
      glow: (i, j) => {
        const b8 = beat8State(now);
        let g = fullAmb[i][j];
        if (b8.pulseActive && i === FULL_PULSE_COL) {
          const d = Math.abs(b8.pulseRow - j);
          if (d < 1.3) g = Math.max(g, (1 - d / 1.3) * b8.pulseOpacity);
        }
        return clamp(g, 0, 1);
      },
      tokenOpacity: (i) => beat8State(now).tokenOp(i),
      rowLabelOpacity: (j) => beat8State(now).rowOp(j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      const cPos = camPosPath(t);
      const cTgt = camTargetPath(t);
      const camD = Math.max(12, cPos[2]);
      const fullH = 0.6887 * camD;
      const fullW = 1.2243 * camD;

      // 1. Beats 01..03 Recap view (keeps all 10 tiles cleanly framed even as camera starts gliding in Beat 03!)
      const rs = recapState(t);
      recapGroup.visible = rs.visible;
      if (rs.visible) {
        const recapSc = camD / 30;
        recapGroup.position.set(cTgt[0], cTgt[1] - 0.5 * recapSc, 0);
        recapGroup.scale.setScalar(recapSc);
        miniGrid.update(t, miniGridState);
        miniLbl.material.opacity = rs.miniLabelOp;
        acrossHead.material.opacity = rs.acrossHeadOp;
        upHead.material.opacity = rs.upHeadOp;

        for (const tile of recapTileObjs) {
          const st = recapTileState(t, tile.idx);
          tile.grp.visible = st.visible;
          if (!st.visible) continue;
          tile.backMat.opacity = (0.28 + 0.14 * st.highlight) * st.opacity;
          tile.frameMat.opacity = (0.42 + 0.55 * st.highlight) * st.opacity;
          tile.title.material.opacity = (0.72 + 0.28 * st.highlight) * st.opacity;
          tile.glyphMat.opacity = (0.55 + 0.42 * st.highlight) * st.opacity;
          tile.lineMat.opacity = (0.55 + 0.42 * st.highlight) * st.opacity;
          tile.dimLineMat.opacity = 0.52 * st.opacity;
          for (const mv of tile.movers) mv(st.phase, st.opacity);
        }
      }

      // 2. Persistent "questions, not tested" tag (Beats 03..07 ONLY — pinned top-right BELOW scene title, GONE in Beat 08!)
      const qt = questionsTagState(t);
      qTag.visible = qt.visible;
      qTag.material.opacity = qt.opacity;
      if (qt.visible) {
        const qSc = camD / 36;
        const qw = qTagBaseSX * qSc;
        const qh = qTagBaseSY * qSc;
        qTag.scale.set(qw, qh, 1);
        qTag.position.set(
          cTgt[0] + 0.46 * fullW - qw / 2,
          cTgt[1] + 0.295 * fullH,
          0.35,
        );
      }

      // Camera-framed scale & center for the 4 focused question stages (so continuous hermite glide never clips them!)
      const qStageSc = camD / 16;
      const qStageX = cTgt[0];
      const qStageY = cTgt[1] + 0.08 * fullH;

      // 3. Beat 04 Experts Question Stage
      const b4 = beat4State(t);
      q4Grp.visible = b4.visible;
      if (b4.visible) {
        q4Grp.position.set(qStageX, qStageY, 0);
        q4Grp.scale.setScalar(qStageSc);
        q4FrameMat.opacity = 0.45 * b4.opacity;
        q4Illus.material.opacity = 0.90 * b4.opacity;
        q4Mark.material.opacity = b4.qMarkOpacity;
        for (const col of q4Cols) {
          const cs = b4.colScan(col.c);
          col.tok.material.opacity = 0.90 * b4.opacity;
          for (const sm of col.slotMats) {
            if (sm.isMarked) {
              sm.fMat.opacity = (0.14 + 0.42 * cs.lit + 0.25 * cs.scanFlash) * b4.opacity;
              sm.eMat.opacity = (0.45 + 0.50 * cs.lit + 0.20 * cs.scanFlash) * b4.opacity;
            } else {
              sm.fMat.opacity = 0.10 * b4.opacity;
              sm.eMat.opacity = 0.28 * b4.opacity;
            }
          }
          // Marked neuron dot: BRIGHT in 2 of 5 cols, DARK/muted in the other 3!
          col.dotMat.opacity = (col.isLitCol ? (0.25 + 0.75 * cs.lit) : 0.22) * b4.opacity;
          col.dot.scale.setScalar(col.isLitCol ? (1.0 + 0.45 * cs.lit) : 0.85);
        }
      }

      // 4. Beat 05 No-Arcs Stage (unsettled drifting probe ring!)
      const b5 = beat5State(t);
      q5Grp.visible = b5.visible;
      if (b5.visible) {
        q5Grp.position.set(qStageX, qStageY, 0);
        q5Grp.scale.setScalar(qStageSc);
        q5FrameMat.opacity = 0.45 * b5.opacity;
        for (const c of q5Cells) {
          c.eMat.opacity = 0.58 * b5.opacity;
          c.tok.material.opacity = 0.90 * b5.opacity;
        }
        stateBarFill.scale.x = Math.max(0.01, b5.stateProg);
        stateBarFill.position.x = -stateBarW * 0.5 * (1 - b5.stateProg);
        stateBarFill.material.opacity = 0.65 * b5.opacity;
        stateBarEdge.material.opacity = 0.90 * b5.opacity;
        stateBarLbl.material.opacity = 0.92 * b5.opacity;

        probeGrp.visible = b5.probeOpacity > 0.005;
        probeGrp.position.set(b5.probeDx, 1.05 + b5.probeDy, 0);
        probeRingMat.opacity = 0.82 * b5.probeOpacity;
        q5Mark.material.opacity = 0.90 * b5.probeOpacity;
      }

      // 5. Beat 06 Looped Row Stage (2 ghost copies + shared block + flickering lead lines)
      const b6 = beat6State(t);
      q6Grp.visible = b6.visible;
      if (b6.visible) {
        q6Grp.position.set(qStageX, qStageY, 0);
        q6Grp.scale.setScalar(qStageSc);
        q6FrameMat.opacity = 0.45 * b6.opacity;
        q6LowFillMat.opacity = (0.16 + 0.55 * b6.lowGlow) * b6.opacity;
        q6LowEdgeMat.opacity = (0.55 + 0.45 * b6.lowGlow) * b6.opacity;
        q6HighFillMat.opacity = (0.16 + 0.55 * b6.highGlow) * b6.opacity;
        q6HighEdgeMat.opacity = (0.55 + 0.45 * b6.highGlow) * b6.opacity;
        q6LowLbl.material.opacity = (0.65 + 0.35 * b6.lowGlow) * b6.opacity;
        q6HighLbl.material.opacity = (0.65 + 0.35 * b6.highGlow) * b6.opacity;
        q6BlockFillMat.opacity = 0.34 * b6.opacity;
        q6BlockEdgeMat.opacity = 0.85 * b6.opacity;
        q6DotMat.opacity = (0.45 + 0.55 * b6.dotGlow) * b6.opacity;
        q6Dot.scale.setScalar(1.0 + 0.28 * b6.dotGlow);
        q6LowLineMat.opacity = b6.lowLineOp;
        q6HighLineMat.opacity = b6.highLineOp;
        q6Mark.material.opacity = b6.qMarkOpacity;
      }

      // 6. Beat 07 Depth-Mix Stage (depth arcs beside pulsing dashed plain-sum outline + "?")
      const b7 = beat7State(t);
      q7Grp.visible = b7.visible;
      if (b7.visible) {
        q7Grp.position.set(qStageX, qStageY, 0);
        q7Grp.scale.setScalar(qStageSc);
        q7FrameMat.opacity = 0.45 * b7.opacity;
        q7CellFillMat.opacity = 0.22 * b7.opacity;
        q7CellEdgeMat.opacity = 0.78 * b7.opacity;
        for (const a of depthArcObjs) {
          const prog = clamp(b7.arcsProg * 1.4 - a.k * 0.08, 0, 1);
          a.g.setDrawRange(0, Math.max(2, Math.round(a.pts.length * prog)));
          a.m.opacity = 0.84 * prog * b7.opacity;
          const pu = (b7.packetPhase + a.k * 0.18) % 1;
          const idxF = pu * (a.pts.length - 1);
          const i0 = Math.min(a.pts.length - 2, Math.floor(idxF));
          const rF = idxF - i0;
          a.sp.position.set(
            lerp(a.pts[i0].x, a.pts[i0 + 1].x, rF),
            lerp(a.pts[i0].y, a.pts[i0 + 1].y, rF),
            lerp(a.pts[i0].z, a.pts[i0 + 1].z, rF),
          );
          a.sp.visible = prog > 0.85;
          a.pm.opacity = Math.sin(pu * Math.PI) * 0.90 * b7.opacity;
        }
        dashBarMat.opacity = b7.dashPulse * b7.opacity;
        q7Mark.material.opacity = b7.qMarkOpacity;
        q7Sub.material.opacity = 0.82 * b7.opacity;
      }

      // 7. Beat 08: Merge into Full Series 1 Plain Qwen3-4B Grid
      const b8 = beat8State(t);
      mergeGrp.visible = b8.mergeOpacity > 0.005;
      if (mergeGrp.visible) {
        for (const mm of mergeMeshes) {
          mm.box.position.set(lerp(mm.sx, 0, b8.mergeProg), lerp(mm.sy, 0, b8.mergeProg), 0.10);
          mm.box.scale.setScalar(1 - 0.65 * b8.mergeProg);
          mm.m.opacity = 0.65 * b8.mergeOpacity;
        }
      }

      fullWorld.visible = b8.fullVisible;
      if (b8.fullVisible) {
        for (let i = 0; i < FULL_NX; i += 1) fullAmb[i].fill(0);
        fullBundle.update(t, fullAmb);
        fullGrid.update(t, fullGridState);

        fullPulse.visible = b8.pulseActive;
        fullPulse.position.y = b8.pulseRow;
        fullPulseMat.opacity = b8.pulseOpacity;

        qwenLbl.visible = b8.qwenLabelOpacity > 0.005;
        qwenLbl.material.opacity = b8.qwenLabelOpacity;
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
