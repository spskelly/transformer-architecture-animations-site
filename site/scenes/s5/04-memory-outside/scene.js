// S5-04: Memory outside the grid (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-04-memory-outside.md cue-for-cue:
//   - Beat 01: Standard 7x12 grid (emb, 1..9, …, 48); sparse neurons light once (1.2..3.0 s) then fade to outlines;
//              ONE large muted n-gram lookup table appears left of the grid (3.4..6.4 s).
//   - Beat 02: Bigram ("2 words") and trigram ("3 words") hash flows from column 4 then all columns into the ONE table.
//              Never a unigram lookup; never two tables for Flash-Next.
//   - Beat 03: Table grows to full size; "about 51 billion numbers" + "off the accelerator, in host memory" draw;
//              7 rows prefetch and light in accent.
//   - Beat 04: Thin lookup arrows route from each lit row into row 2 (counting from 1) FROM THE SIDE (never from above,
//              lighting NO neurons and drawing NO attention arcs), with gate glyph and plus mark at the side junction.
//   - Beat 05: Grid dims; ink card "125 billion in the grid, plus 51 billion in the table"; arrows flash once at junction only.
//   - Beat 06: Flash-Next table dims; smaller muted "Gemma 4 E4B tables" block beside grid ("a different mechanism",
//              NO arrows into rows) + ink card "2.8 billion in tables; 4.5 billion effective of 8 billion".

import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel, CELL,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_SCALE, WORLD_Y, GRID_SEED, TARGET_ROW, FOCUS_COL,
  TABLE, LIT_TABLE_ROWS, GEMMA, DIVIDER_X, DUST,
  colX, rowY, tableRowLocalY,
  masterFade, cellBuild, beat1NeuronGlow, gridDim, tokenOpacity, rowLabelOpacity,
  tableState, hashFlowState, litTableRowOpacity, lookupArrowState, gateJunctionState, gateNoteOpacity,
  beat5CardOpacity, gemmaState, dustMotion,
} from './cues.js';

const WHO = 's5-04-memory-outside';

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

/** Sample a smooth polyline with slight rounded corners for orthogonal routing. */
function roundedPolyline(THREE, waypoints, segsPerCorner = 6, radius = 0.24) {
  if (waypoints.length <= 2) return waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const out = [new THREE.Vector3(waypoints[0][0], waypoints[0][1], waypoints[0][2])];
  for (let i = 1; i < waypoints.length - 1; i += 1) {
    const prev = new THREE.Vector3(...waypoints[i - 1]);
    const curr = new THREE.Vector3(...waypoints[i]);
    const next = new THREE.Vector3(...waypoints[i + 1]);
    const d1 = prev.clone().sub(curr);
    const d2 = next.clone().sub(curr);
    const l1 = d1.length();
    const l2 = d2.length();
    const r = Math.min(radius, l1 * 0.42, l2 * 0.42);
    const pIn = curr.clone().add(d1.normalize().multiplyScalar(r));
    const pOut = curr.clone().add(d2.normalize().multiplyScalar(r));
    for (let s = 0; s <= segsPerCorner; s += 1) {
      const u = s / segsPerCorner;
      const a = 1 - u;
      out.push(new THREE.Vector3(
        a * a * pIn.x + 2 * a * u * curr.x + u * u * pOut.x,
        a * a * pIn.y + 2 * a * u * curr.y + u * u * pOut.y,
        a * a * pIn.z + 2 * a * u * curr.z + u * u * pOut.z,
      ));
    }
  }
  const last = waypoints[waypoints.length - 1];
  out.push(new THREE.Vector3(last[0], last[1], last[2]));
  return out;
}

/** Sample a flat ribbon mesh along a polyline so lines stay crisp in both dark and light themes. */
function buildRibbonGeo(THREE, pts, width) {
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
  const indices = [];
  for (let k = 0; k < n - 1; k += 1) {
    const v = k * 2;
    indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(indices);
  return { geo: g, segCount: n - 1 };
}

function samplePolyline(pts, u) {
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

    const isLight = theme.name === 'light';
    const strokeW = isLight ? 0.062 : 0.044;

    // Helper: crisp framed card with subtle bg backing so it reads over the grid in both themes
    function makeCard(parent, lines, { x, y, z = 1.4, height = 0.42, padX = 0.42, padY = 0.24 }) {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      parent.add(grp);
      const sprites = lines.map((item, i) => {
        const text = typeof item === 'string' ? item : item.text;
        const color = typeof item === 'string' ? theme.ink : item.color;
        const h = typeof item === 'string' ? height : (item.height ?? height);
        const weight = typeof item === 'string' ? (i === 0 ? 600 : 500) : (item.weight ?? 500);
        return label(grp, text, { height: h, color, weight, role: 'cardText' });
      });
      const maxW = Math.max(...sprites.map((s) => s.scale.x));
      const pitch = height * 1.48;
      const totalH = padY * 2 + pitch * sprites.length;
      const totalW = maxW + padX * 2;
      sprites.forEach((s, i) => {
        s.position.set(0, totalH / 2 - padY - (i + 0.5) * pitch, 0.04);
        s.renderOrder = 22;
      });
      const bgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const bg = new THREE.Mesh(geo(new THREE.PlaneGeometry(totalW, totalH)), bgMat);
      bg.position.set(0, 0, 0);
      bg.renderOrder = 20;
      const borderMat = mat(materials.figureLine('dim'));
      const border = new THREE.LineSegments(geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(totalW, totalH))), borderMat);
      border.position.set(0, 0, 0.02);
      border.renderOrder = 21;
      grp.add(bg, border);
      return {
        grp,
        setOpacity(a) {
          grp.visible = a > 0.005;
          bgMat.opacity = (isLight ? 0.94 : 0.88) * a;
          borderMat.opacity = 0.72 * a;
          for (const s of sprites) s.material.opacity = a;
        },
      };
    }

    // ---------- 1. Standard 7x12 Grid (outline mode after Beat 01) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;
    world.scale.setScalar(WORLD_SCALE);

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'outline', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Beat 01 ONLY: sparse neuron dots inside cells (layers 1..48), light once then vanish forever
    const nrng = rng(5401);
    const neuronDotGeo = geo(new THREE.PlaneGeometry(0.11, 0.11));
    const neuronDots = [];
    for (let i = 0; i < NX; i += 1) {
      for (let j = 1; j < NY; j += 1) {
        const m = mat(materials.stroke('attention'));
        const g = new THREE.Group();
        g.position.set(colX(i), rowY(j), CELL.d / 2 + 0.03);
        const count = 4 + Math.floor(nrng() * 3);
        for (let k = 0; k < count; k += 1) {
          const dot = new THREE.Mesh(neuronDotGeo, m);
          dot.position.set((nrng() - 0.5) * (CELL.w * 0.74), (nrng() - 0.5) * (CELL.h * 0.58), 0);
          g.add(dot);
        }
        world.add(g);
        neuronDots.push({ col: i, row: j, grp: g, mat: m });
      }
    }

    // ---------- 2. ONE Huge Flash-Next Lookup Table (left of grid, host memory) ----------
    const tableGrp = new THREE.Group();
    tableGrp.position.set(TABLE.x, TABLE.y, 0);
    world.add(tableGrp);

    const tableBoxGeo = geo(new THREE.BoxGeometry(TABLE.w, TABLE.h, TABLE.d));
    const tableFillMat = tinted(mat(materials.figureFill('dim')), isLight ? theme.cellFill : theme.cellFill);
    const tableBox = new THREE.Mesh(tableBoxGeo, tableFillMat);
    tableGrp.add(tableBox);

    const tableEdgeGeo = geo(new THREE.EdgesGeometry(tableBoxGeo));
    const tableEdgeMat = mat(materials.figureLine('dim'));
    const tableEdge = new THREE.LineSegments(tableEdgeGeo, tableEdgeMat);
    tableGrp.add(tableEdge);

    // Muted horizontal table row dividers inside the ONE block
    const rowRulePts = [];
    for (let r = 1; r < TABLE.rows; r += 1) {
      const y = (r / TABLE.rows - 0.5) * TABLE.h;
      rowRulePts.push(
        new THREE.Vector3(-TABLE.w * 0.46, y, TABLE.d / 2 + 0.01),
        new THREE.Vector3(TABLE.w * 0.46, y, TABLE.d / 2 + 0.01),
      );
    }
    const rowRuleGeo = geo(new THREE.BufferGeometry().setFromPoints(rowRulePts));
    const rowRuleMat = mat(materials.figureLine('dim'));
    const rowRules = new THREE.LineSegments(rowRuleGeo, rowRuleMat);
    tableGrp.add(rowRules);

    // 7 prefetched lit rows inside the ONE table (one per column)
    const litRowGeo = geo(new THREE.PlaneGeometry(TABLE.w * 0.90, (TABLE.h / TABLE.rows) * 0.72));
    const litRows = LIT_TABLE_ROWS.map((rowIdx, col) => {
      const m = mat(materials.stroke('attention'));
      const mesh = new THREE.Mesh(litRowGeo, m);
      const localY = ((rowIdx + 0.5) / TABLE.rows - 0.5) * TABLE.h;
      mesh.position.set(0, localY, TABLE.d / 2 + 0.03);
      tableGrp.add(mesh);
      return { col, rowIdx, mesh, mat: m };
    });

    // Table labels (placed cleanly in world space relative to table, never squashed by scale!)
    const tableTitle = label(world, 'n-gram table', { height: 0.48, color: theme.ink, weight: 600, role: 'tableLabel' });
    const tableSizeLabel = label(world, 'about 51 billion numbers', { height: 0.42, color: theme.ink, weight: 600, role: 'tableLabel' });
    const hostNote = label(world, 'off the accelerator, in host memory', { height: 0.34, color: theme.dim, weight: 500, role: 'tableNote' });
    const illusTag = label(world, 'illustrative: block not to scale', { height: 0.31, color: theme.dim, weight: 500, role: 'tableNote' });

    // Subtle vertical dashed divider between host memory (left) and accelerator grid (right)
    const divPts = [];
    for (let s = 0; s < 16; s += 1) {
      const y0 = 0.2 + s * 0.68;
      divPts.push(new THREE.Vector3(DIVIDER_X, y0, 0), new THREE.Vector3(DIVIDER_X, y0 + 0.36, 0));
    }
    const divMat = mat(materials.figureLine('dim'));
    const divider = new THREE.LineSegments(geo(new THREE.BufferGeometry().setFromPoints(divPts)), divMat);
    world.add(divider);

    // ---------- 3. Beat 02: Bigram ("2 words") & Trigram ("3 words") Hash Flows (NO unigram!) ----------
    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    const hashFlows = [];
    for (let c = 0; c < NX; c += 1) {
      const targetY = tableRowLocalY(LIT_TABLE_ROWS[c], 0.68);
      const tableRightX = TABLE.x + (TABLE.w * 0.84) / 2;
      // Bigram curve ("2 words"): from (c-1..c) midpoint above row 0/1 to the ONE table
      const biStartX = c > 0 ? (colX(c - 1) + colX(c)) / 2 : colX(c) - 0.35;
      const biPts = [];
      const triPts = [];
      const triStartX = c > 1 ? colX(c - 1) : colX(c) - 0.55;
      const samples = 36;
      const biCtrlY = 3.6 + c * 0.28;
      const triCtrlY = 4.9 + c * 0.30;
      for (let s = 0; s <= samples; s += 1) {
        const u = s / samples;
        const a = 1 - u;
        // Quadratic Bezier cleanly above row 1 (well above Beat 02 glossary chips!)
        const bx = a * a * biStartX + 2 * a * u * ((biStartX + tableRightX) * 0.5) + u * u * tableRightX;
        const by = a * a * 1.45 + 2 * a * u * biCtrlY + u * u * (targetY - 0.08);
        const bz = 0.45 + 4 * u * (1 - u) * 0.45;
        biPts.push(new THREE.Vector3(bx, by, bz));

        const tx = a * a * triStartX + 2 * a * u * ((triStartX + tableRightX) * 0.5) + u * u * tableRightX;
        const ty = a * a * 1.45 + 2 * a * u * triCtrlY + u * u * (targetY + 0.08);
        const tz = 0.52 + 4 * u * (1 - u) * 0.55;
        triPts.push(new THREE.Vector3(tx, ty, tz));
      }
      const biRib = buildRibbonGeo(THREE, biPts, strokeW * 0.9);
      const triRib = buildRibbonGeo(THREE, triPts, strokeW * 0.9);
      geo(biRib.geo);
      geo(triRib.geo);
      const biMat = mat(materials.stroke('flow'));
      const triMat = mat(materials.stroke('flow'));
      const biMesh = new THREE.Mesh(biRib.geo, biMat);
      const triMesh = new THREE.Mesh(triRib.geo, triMat);
      world.add(biMesh, triMesh);

      const biPktMat = tinted(mat(materials.packet(pktTex)), theme.flow);
      const triPktMat = tinted(mat(materials.packet(pktTex)), theme.flow);
      const biPkt = new THREE.Sprite(biPktMat);
      const triPkt = new THREE.Sprite(triPktMat);
      biPkt.scale.set(0.65, 0.65, 1);
      triPkt.scale.set(0.65, 0.65, 1);
      world.add(biPkt, triPkt);

      hashFlows.push({
        col: c, biPts, triPts, biRib, triRib, biMesh, triMesh, biMat, triMat,
        biPkt, triPkt, biPktMat, triPktMat,
      });
    }

    // Beat 02 hero brackets & tags on Column 4 ("2 words" and "3 words" — NEVER "1 word"!)
    const biSpanGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(colX(FOCUS_COL - 1) - 0.85, 1.22, 0.55),
      new THREE.Vector3(colX(FOCUS_COL - 1) - 0.85, 1.42, 0.55),
      new THREE.Vector3(colX(FOCUS_COL) + 0.85, 1.42, 0.55),
      new THREE.Vector3(colX(FOCUS_COL) + 0.85, 1.22, 0.55),
    ]));
    const biSpanMat = mat(materials.figureLine('flow'));
    const biSpan = new THREE.Line(biSpanGeo, biSpanMat);
    world.add(biSpan);

    const triSpanGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(colX(FOCUS_COL - 2) - 0.85, 1.54, 0.55),
      new THREE.Vector3(colX(FOCUS_COL - 2) - 0.85, 1.74, 0.55),
      new THREE.Vector3(colX(FOCUS_COL) + 0.85, 1.74, 0.55),
      new THREE.Vector3(colX(FOCUS_COL) + 0.85, 1.54, 0.55),
    ]));
    const triSpanMat = mat(materials.figureLine('flow'));
    const triSpan = new THREE.Line(triSpanGeo, triSpanMat);
    world.add(triSpan);

    const tag2Words = label(world, '2 words', { height: 0.36, color: theme.ink, weight: 600, role: 'hashTag' });
    const tag3Words = label(world, '3 words', { height: 0.36, color: theme.ink, weight: 600, role: 'hashTag' });
    tag2Words.renderOrder = 22;
    tag3Words.renderOrder = 22;
    const tag2Bg = new THREE.Mesh(geo(new THREE.PlaneGeometry(tag2Words.scale.x + 0.28, tag2Words.scale.y + 0.16)), tinted(mat(materials.figureFill('ink')), theme.bg));
    const tag3Bg = new THREE.Mesh(geo(new THREE.PlaneGeometry(tag3Words.scale.x + 0.28, tag3Words.scale.y + 0.16)), tinted(mat(materials.figureFill('ink')), theme.bg));
    tag2Bg.renderOrder = 20;
    tag3Bg.renderOrder = 20;
    world.add(tag2Bg, tag3Bg);

    // ---------- 4. Beat 04 & 05: Side-Entry Lookup Arrows into Row 2 + Gate Glyph & Plus Mark ----------
    const arrowHeadGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.22, 0.11, 0),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.22, -0.11, 0),
    ]));
    const gateRingGeo = geo(new THREE.RingGeometry(0.11, 0.16, 20));
    const gateBarGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.12, -0.07, 0.01),
      new THREE.Vector3(0.12, 0.07, 0.01),
    ]));
    const plusGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.10, 0, 0), new THREE.Vector3(0.10, 0, 0),
      new THREE.Vector3(0, -0.10, 0), new THREE.Vector3(0, 0.10, 0),
    ]));
    const junctionGlowGeo = geo(new THREE.PlaneGeometry(0.12, CELL.h * 0.84));

    const lookupArrows = [];
    const tableFullRightX = TABLE.x + TABLE.w / 2;
    for (let c = 0; c < NX; c += 1) {
      const startY = tableRowLocalY(LIT_TABLE_ROWS[c], 1.0);
      // Route out of table right edge -> host-memory drop lane -> inter-row channel between row 1 & row 2 ->
      // step up in column's left gutter -> enter row 2 cell STRICTLY FROM THE LEFT SIDE (+x)!
      const dropX = -10.8 + c * 0.18;
      const busY = 1.46 + (c - 3) * 0.025; // clean gap between row 1 (top 1.31) and row 2 (bottom 1.69)!
      const cellLeftX = colX(c) - CELL.w / 2;
      const entryX = cellLeftX - 0.02;
      const gutterX = cellLeftX - 0.24;
      const entryY = rowY(TARGET_ROW);
      const zBus = 0.44 + c * 0.01;

      const pts = roundedPolyline(THREE, [
        [tableFullRightX, startY, zBus],
        [dropX, startY, zBus],
        [dropX, busY, zBus],
        [gutterX, busY, zBus],
        [gutterX, entryY, zBus],
        [entryX, entryY, zBus],
      ], 5, 0.14);

      const rib = buildRibbonGeo(THREE, pts, strokeW);
      geo(rib.geo);
      const lineMat = mat(materials.stroke('attention'));
      const lineMesh = new THREE.Mesh(rib.geo, lineMat);
      world.add(lineMesh);

      const headMat = mat(materials.line('attention'));
      const head = new THREE.Line(arrowHeadGeo, headMat);
      head.position.set(entryX, entryY, zBus + 0.02);
      world.add(head);

      const pktMat = mat(materials.packet(pktTex));
      const pkt = new THREE.Sprite(pktMat);
      pkt.scale.set(0.55, 0.55, 1);
      world.add(pkt);

      // Gate glyph + plus mark right at the side entry of row 2
      const gateGrp = new THREE.Group();
      gateGrp.position.set(cellLeftX + 0.16, entryY, CELL.d / 2 + 0.14);
      const gateMat = mat(materials.figureFill('ink'));
      const gateRing = new THREE.Mesh(gateRingGeo, gateMat);
      const gateBarMat = mat(materials.figureLine('ink'));
      const gateBar = new THREE.Line(gateBarGeo, gateBarMat);
      gateGrp.add(gateRing, gateBar);
      world.add(gateGrp);

      const plusMat = mat(materials.figureLine('ink'));
      const plus = new THREE.LineSegments(plusGeo, plusMat);
      plus.position.set(cellLeftX + 0.48, entryY, CELL.d / 2 + 0.14);
      world.add(plus);

      // Side-edge junction flash ONLY (never lights cell interior / neurons!)
      const juncMat = mat(materials.stroke('attention'));
      const junc = new THREE.Mesh(junctionGlowGeo, juncMat);
      junc.position.set(cellLeftX, entryY, CELL.d / 2 + 0.08);
      world.add(junc);

      lookupArrows.push({
        col: c, pts, rib, lineMesh, lineMat, head, headMat, pkt, pktMat,
        gateGrp, gateMat, gateBarMat, plus, plusMat, junc, juncMat,
      });
    }

    // Subtle Beat 04 label beside row 2 explaining the gate + plus side junction
    const gateNote = label(world, 'gate + add at layer 2', { height: 0.36, color: theme.ink, weight: 600, role: 'gateNote' });
    gateNote.position.set(colX(1) + 0.6, rowY(TARGET_ROW) + 0.72, 0.85);
    gateNote.renderOrder = 22;
    const gateNoteBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const gateNoteBg = new THREE.Mesh(geo(new THREE.PlaneGeometry(gateNote.scale.x + 0.32, gateNote.scale.y + 0.16)), gateNoteBgMat);
    gateNoteBg.position.set(gateNote.position.x, gateNote.position.y, 0.80);
    gateNoteBg.renderOrder = 20;
    world.add(gateNoteBg);

    // ---------- 5. Beat 05 Readout Card ----------
    const card5 = makeCard(root, [
      { text: '125 billion in the grid, plus 51 billion in the table', color: theme.ink, height: 0.40, weight: 600 },
    ], { x: -1.6, y: 4.1, z: 1.4, height: 0.40, padX: 0.42, padY: 0.24 });
    card5.grp.rotation.y = -0.14;

    // ---------- 6. Beat 06: Smaller Muted Gemma 4 E4B Tables Block (NO arrows into rows!) + Card ----------
    const gemmaGrp = new THREE.Group();
    gemmaGrp.position.set(GEMMA.x, GEMMA.y, 0.2);
    world.add(gemmaGrp);

    const gemmaBoxGeo = geo(new THREE.BoxGeometry(GEMMA.w, GEMMA.h, GEMMA.d));
    const gemmaFillMat = tinted(mat(materials.figureFill('dim')), theme.cellFill);
    const gemmaBox = new THREE.Mesh(gemmaBoxGeo, gemmaFillMat);
    const gemmaEdgeMat = mat(materials.figureLine('dim'));
    const gemmaEdge = new THREE.LineSegments(geo(new THREE.EdgesGeometry(gemmaBoxGeo)), gemmaEdgeMat);
    gemmaGrp.add(gemmaBox, gemmaEdge);

    const gemmaRulePts = [];
    for (let r = 1; r < GEMMA.rows; r += 1) {
      const y = (r / GEMMA.rows - 0.5) * GEMMA.h;
      gemmaRulePts.push(
        new THREE.Vector3(-GEMMA.w * 0.44, y, GEMMA.d / 2 + 0.01),
        new THREE.Vector3(GEMMA.w * 0.44, y, GEMMA.d / 2 + 0.01),
      );
    }
    const gemmaRuleMat = mat(materials.figureLine('dim'));
    gemmaGrp.add(new THREE.LineSegments(geo(new THREE.BufferGeometry().setFromPoints(gemmaRulePts)), gemmaRuleMat));

    const gemmaTitle = label(world, 'Gemma 4 E4B tables', { height: 0.38, color: theme.ink, weight: 600, role: 'gemmaLabel' });
    gemmaTitle.position.set(GEMMA.x, GEMMA.y + GEMMA.h / 2 + 0.48, 0.5);
    const gemmaNote = label(world, 'a different mechanism', { height: 0.32, color: theme.dim, weight: 500, role: 'gemmaNote' });
    gemmaNote.position.set(GEMMA.x, GEMMA.y - GEMMA.h / 2 - 0.42, 0.5);

    const card6 = makeCard(root, [
      { text: '2.8 billion in tables; 4.5 billion effective of 8 billion', color: theme.ink, height: 0.38, weight: 600 },
    ], { x: -1.6, y: 4.1, z: 1.4, height: 0.38, padX: 0.42, padY: 0.24 });
    card6.grp.rotation.y = -0.12;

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
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => gridDim(now, i),
      glow: (i, j) => beat1NeuronGlow(now, i, j) * 0.85,
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: (j) => rowLabelOpacity(now, j),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Grid + Beat 01 sparse neurons (zero neurons light after Beat 01!)
      grid.update(t, gridState);
      for (const nd of neuronDots) {
        const g = beat1NeuronGlow(t, nd.col, nd.row);
        nd.grp.visible = g > 0.005;
        nd.mat.opacity = 0.85 * g;
      }

      // 2. ONE Flash-Next Lookup Table
      const ts = tableState(t);
      tableGrp.visible = ts.opacity > 0.005;
      tableGrp.scale.set(ts.scaleX, ts.scaleY, 1);
      tableFillMat.opacity = (isLight ? 0.55 : 0.42) * ts.opacity;
      tableEdgeMat.opacity = 0.82 * ts.opacity;
      rowRuleMat.opacity = 0.34 * ts.opacity;

      const topEdge = TABLE.y + (TABLE.h * ts.scaleY) / 2;
      const botEdge = TABLE.y - (TABLE.h * ts.scaleY) / 2;
      tableTitle.position.set(TABLE.x, topEdge + 0.42, 0.4);
      tableTitle.material.opacity = ts.titleOpacity;
      tableSizeLabel.position.set(TABLE.x - 0.15, botEdge - 0.42, 0.4);
      tableSizeLabel.material.opacity = ts.sizeLabelOpacity;
      hostNote.position.set(TABLE.x - 0.18, botEdge - 0.90, 0.4);
      hostNote.material.opacity = ts.hostNoteOpacity;
      illusTag.position.set(TABLE.x - 0.18, botEdge - 1.32, 0.4);
      illusTag.material.opacity = ts.illusTagOpacity;

      divider.visible = ts.dividerOpacity > 0.005;
      divMat.opacity = 0.45 * ts.dividerOpacity;

      for (const lr of litRows) {
        const op = litTableRowOpacity(t, lr.col);
        lr.mesh.visible = op > 0.005;
        lr.mat.opacity = (isLight ? 0.88 : 0.78) * op;
      }

      // 3. Beat 02 bigram & trigram hash flows into the ONE table
      for (const hf of hashFlows) {
        const st = hashFlowState(t, hf.col);
        hf.biMesh.visible = st.bigramOpacity > 0.005 && st.bigramProgress > 0.005;
        hf.biMat.opacity = (isLight ? 0.85 : 0.70) * st.bigramOpacity;
        hf.biRib.geo.setDrawRange(0, Math.floor(st.bigramProgress * hf.biRib.segCount) * 6);

        hf.triMesh.visible = st.trigramOpacity > 0.005 && st.trigramProgress > 0.005;
        hf.triMat.opacity = (isLight ? 0.75 : 0.58) * st.trigramOpacity;
        hf.triRib.geo.setDrawRange(0, Math.floor(st.trigramProgress * hf.triRib.segCount) * 6);

        const bp = samplePolyline(hf.biPts, st.bigramProgress);
        hf.biPkt.position.copy(bp);
        hf.biPkt.visible = st.bigramProgress > 0.02 && st.bigramProgress < 0.98 && st.bigramOpacity > 0.02;
        hf.biPktMat.opacity = st.bigramOpacity;

        const tp = samplePolyline(hf.triPts, st.trigramProgress);
        hf.triPkt.position.copy(tp);
        hf.triPkt.visible = st.trigramProgress > 0.02 && st.trigramProgress < 0.98 && st.trigramOpacity > 0.02;
        hf.triPktMat.opacity = st.trigramOpacity;

        if (hf.col === FOCUS_COL) {
          const hop = st.heroTagOpacity;
          biSpan.visible = hop > 0.005;
          biSpanMat.opacity = 0.85 * hop;
          triSpan.visible = hop > 0.005;
          triSpanMat.opacity = 0.85 * hop;
          const p2 = samplePolyline(hf.biPts, Math.min(0.52, Math.max(0.18, st.bigramProgress)));
          const p3 = samplePolyline(hf.triPts, Math.min(0.56, Math.max(0.18, st.trigramProgress)));
          tag2Words.position.set(p2.x, p2.y - 0.42, 0.95);
          tag3Words.position.set(p3.x, p3.y + 0.45, 0.95);
          tag2Words.material.opacity = hop;
          tag3Words.material.opacity = hop;
          tag2Bg.visible = hop > 0.01;
          tag2Bg.position.set(tag2Words.position.x, tag2Words.position.y, 0.90);
          tag2Bg.material.opacity = 0.86 * hop;
          tag3Bg.visible = hop > 0.01;
          tag3Bg.position.set(tag3Words.position.x, tag3Words.position.y, 0.90);
          tag3Bg.material.opacity = 0.86 * hop;
        }
      }

      // 4. Beat 04 & 05 side-entry lookup arrows into row 2 + gate glyph + plus mark
      for (const la of lookupArrows) {
        const st = lookupArrowState(t, la.col);
        const vis = st.opacity > 0.005 && st.progress > 0.005;
        la.lineMesh.visible = vis;
        la.lineMat.opacity = (isLight ? 0.92 : 0.78 + 0.22 * st.flash) * st.opacity;
        la.rib.geo.setDrawRange(0, Math.floor(st.progress * la.rib.segCount) * 6);

        la.head.visible = vis && st.progress > 0.94;
        la.headMat.opacity = st.opacity;

        const lp = samplePolyline(la.pts, st.progress);
        la.pkt.position.copy(lp);
        la.pkt.visible = st.progress > 0.02 && st.progress < 0.98 && st.opacity > 0.02;
        la.pktMat.opacity = st.opacity;

        const gj = gateJunctionState(t, la.col);
        la.gateGrp.visible = gj.gateOpacity > 0.005;
        la.gateMat.opacity = gj.gateOpacity;
        la.gateBarMat.opacity = gj.gateOpacity;
        la.plus.visible = gj.plusOpacity > 0.005;
        la.plusMat.opacity = gj.plusOpacity;
        la.junc.visible = gj.junctionFlash > 0.005;
        la.juncMat.opacity = 0.92 * gj.junctionFlash;
      }

      const gnOp = gateNoteOpacity(t);
      gateNote.visible = gnOp > 0.01;
      gateNote.material.opacity = gnOp;
      gateNoteBg.visible = gnOp > 0.01;
      gateNoteBgMat.opacity = 0.88 * gnOp;

      // 5. Beat 05 readout card
      card5.setOpacity(beat5CardOpacity(t));

      // 6. Beat 06 Gemma 4 E4B smaller muted block + card (NO arrows!)
      const gs = gemmaState(t);
      gemmaGrp.visible = gs.blockOpacity > 0.005;
      gemmaGrp.scale.setScalar(gs.blockScale);
      gemmaFillMat.opacity = (isLight ? 0.58 : 0.45) * gs.blockOpacity;
      gemmaEdgeMat.opacity = 0.82 * gs.blockOpacity;
      gemmaRuleMat.opacity = 0.36 * gs.blockOpacity;
      gemmaTitle.material.opacity = gs.blockOpacity;
      gemmaNote.material.opacity = gs.noteOpacity;
      card6.setOpacity(gs.cardOpacity);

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
