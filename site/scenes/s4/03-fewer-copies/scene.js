// S4-03: Fewer copies (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s4-03-fewer-copies.md beat-for-beat:
//   - Beat 01: 12 illustrative rows (for 42 Gemma 4 E4B layers: 5 sliding + 1 full repeating) with left kind tags;
//              each row grows its own KV cache strip behind it at z = -4.
//   - Beat 02: Strips of upper rows 8..12 (0-based 7..11) fade out top-down; right brackets group "make cache"
//              (rows 1..7) and "no keys or values" (rows 8..12); illustrative tag shown under the stack.
//   - Beat 03: Attention-colored pointers run down on the left from sliding rows 8..11 -> row 7's strip and from
//              full row 12 -> row 6's strip (same kind only!), pulsing each target strip; E4B count notes appear.
//   - Beat 04: Focus on borrowing row 9 (0-based 8): empty K/V slot outline with danger cross mark, while its own
//              query arcs play across columns with a visible window cut-off tick.
//   - Beat 05: Stack fades to outlines; DeepSeek-V4 single shared strip ("one list: key and value") feeds two arrows
//              to a "key" glyph and a "value" glyph (never two strips, never labeled Gemma).
//   - Beat 06: Stack returns to rest; at row 3 (0-based 2), col 5 ("mat"), earliest arcs dim while only the last two
//              stay lit, previewing S4-04.

import {
  defineScene, THEMES, createGrid, createAttentionBundle, arcPoints,
  ARC_Y, ARC_Z, makeLabel, disposeLabel, CELL, lerp,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, WORLD_SCALE, WORLD_Y, GRID_SEED, ROW_KINDS,
  PRODUCER_COUNT, FULL_PRODUCER, SLID_PRODUCER, BORROW_FOCUS_ROW, PREVIEW_ROW, PREVIEW_SRC,
  STRIP, POINTERS, V4, DUST, colX, rowY,
  masterFade, cellBuild, rowFocusDim, stackFaceMult, tokenOpacity, kindTagOpacity,
  gemmaTitleOpacity, illustrativeTagOpacity, stripState, beat2BracketsOpacity,
  pointerState, beat3NotesOpacity, beat4State, beat5State, beat6PreviewState, dustMotion,
} from './cues.js';

const WHO = 's4-03-fewer-copies';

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

/** Sample a polyline at normalized arc-length u in [0, 1]. */
function samplePolyline(pts, u) {
  if (pts.length < 2) return pts[0] || [0, 0, 0];
  const lens = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    lens.push(total);
  }
  const target = u * total;
  for (let i = 1; i < pts.length; i += 1) {
    if (lens[i] >= target || i === pts.length - 1) {
      const span = Math.max(lens[i] - lens[i - 1], 1e-6);
      const f = (target - lens[i - 1]) / span;
      return [
        lerp(pts[i - 1][0], pts[i][0], f),
        lerp(pts[i - 1][1], pts[i][1], f),
        lerp(pts[i - 1][2], pts[i][2], f),
      ];
    }
  }
  return pts[pts.length - 1];
}

/** Build a smooth routed 3D polyline from consumer row left of kind-tags down to producer cache strip left edge. */
function buildPointerPolyline(p, samples = 36) {
  const tagClearLeft = colX(0) - CELL.w * 0.5 - 2.35;
  const stripLeft = -STRIP.w / 2 - 0.05;
  // Separate lanes cleanly to the left of the "sliding" / "full" kind tags so text and lines never cross
  const laneX = p.kind === 'full' ? (tagClearLeft - 2.05) : (tagClearLeft - 0.45 - p.lane * 0.36);
  const laneZ = p.kind === 'full' ? -2.2 : (-1.4 - p.lane * 0.25);
  const yFrom = rowY(p.from);
  const yTo = rowY(p.to);

  const waypoints = [
    [tagClearLeft, yFrom, 0.1],
    [laneX, yFrom, laneZ],
    [laneX, yTo, laneZ],
    [stripLeft, yTo, STRIP.z],
  ];
  const out = [];
  for (let i = 0; i < samples; i += 1) {
    out.push(samplePolyline(waypoints, i / (samples - 1)));
  }
  return out;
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

    const pktTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pktTex.dispose());
    pktTex.magFilter = THREE.LinearFilter;
    pktTex.minFilter = THREE.LinearFilter;
    pktTex.needsUpdate = true;

    // =========================================================================
    // 1. 12-Row Gemma 4 E4B Illustrative Grid + Left Kind Tags
    // =========================================================================
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;
    world.scale.setScalar(WORLD_SCALE);

    // Storyboard: row labels are hidden; each row carries a muted kind tag ("sliding" or "full") at the left
    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], cellMode: 'barcode', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    const cellRecords = [];
    world.traverse((o) => {
      if (!o.userData.gridCell) return;
      const { row } = o.userData.gridCell;
      const back = o.children.find((c) => c.userData.role === 'back');
      const face = o.children.find((c) => c.userData.role === 'face');
      const edges = o.children.find((c) => c.userData.role === 'edges');
      cellRecords.push({ row, back, face, edges });
    });

    // Left muted kind tags ("sliding" or "full")
    const kindTags = [];
    const tagRightX = colX(0) - CELL.w * 0.5 - 0.35;
    for (let j = 0; j < NY; j += 1) {
      const isFull = ROW_KINDS[j] === 'full';
      const s = label(world, ROW_KINDS[j], {
        height: 0.40,
        color: isFull ? theme.ink : theme.dim,
        weight: isFull ? 600 : 500,
        role: 'kindTag',
      });
      rightAlign(s, tagRightX, rowY(j), 0.18);
      kindTags.push({ row: j, sprite: s });
    }

    // Gemma 4 E4B model header above the stack (in root space for crisp readability)
    const gemmaTitle = label(root, 'Gemma 4 E4B (2026)', { height: 0.42, color: theme.dim, weight: 600, role: 'modelLabel' });
    gemmaTitle.position.set(0, WORLD_Y + (NY - 1) * WORLD_SCALE + 0.62, 0.1);

    // Illustrative tag cleanly under the stack (2 lines <= 64 chars each; stays above glossary chips and captions!)
    const illusTag1 = label(root, 'illustrative: 12 rows drawn for 42 layers;', { height: 0.28, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    const illusTag2 = label(root, '7 make cache here, in E4B 24 of 42 do', { height: 0.28, color: theme.dim, weight: 500, role: 'illustrativeTag' });
    illusTag1.position.set(0, WORLD_Y - 1.02, 0.25);
    illusTag2.position.set(0, WORLD_Y - 1.34, 0.25);

    // =========================================================================
    // 2. Per-Row Cache Strips Behind the Grid (z = -4 in local world space)
    // =========================================================================
    const stripsGroup = new THREE.Group();
    stripsGroup.position.z = STRIP.z;
    world.add(stripsGroup);

    const stripBandGeo = geo(new THREE.PlaneGeometry(1, STRIP.h));
    const stripEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, STRIP.dy * 2 + STRIP.h + 0.08)));

    const rowStrips = [];
    for (let j = 0; j < NY; j += 1) {
      const grp = new THREE.Group();
      grp.position.set(0, rowY(j), 0);
      const kMat = mat(materials.stroke('attention'));
      const vMat = mat(materials.stroke('attention'));
      const eMat = mat(materials.line('attention'));
      const km = new THREE.Mesh(stripBandGeo, kMat);
      km.position.y = STRIP.dy;
      const vm = new THREE.Mesh(stripBandGeo, vMat);
      vm.position.y = -STRIP.dy;
      const edge = new THREE.LineSegments(stripEdgeGeo, eMat);
      grp.add(km, vm, edge);
      stripsGroup.add(grp);
      rowStrips.push({ row: j, grp, km, vm, edge, kMat, vMat, eMat });
    }

    // =========================================================================
    // 3. Beat 02: Right-Side Muted Brackets ("make cache" / "no keys or values")
    // =========================================================================
    const b2Brackets = new THREE.Group();
    world.add(b2Brackets);
    const brX = colX(NX - 1) + CELL.w * 0.5 + 0.55;
    const brTick = 0.32;
    const brMat = mat(materials.figureLine('dim'));

    const addRightBracket = (y0, y1, textStr, color) => {
      const g = geo(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(brX, y0, 0.1), new THREE.Vector3(brX + brTick, y0, 0.1),
        new THREE.Vector3(brX + brTick, y0, 0.1), new THREE.Vector3(brX + brTick, y1, 0.1),
        new THREE.Vector3(brX + brTick, y1, 0.1), new THREE.Vector3(brX, y1, 0.1),
      ]));
      b2Brackets.add(new THREE.LineSegments(g, brMat));
      const lbl = label(b2Brackets, textStr, { height: 0.46, color, weight: 600, role: 'bracketLabel' });
      leftAlign(lbl, brX + brTick + 0.30, (y0 + y1) / 2, 0.1);
      return lbl;
    };

    const brMakeLbl = addRightBracket(rowY(0) - 0.30, rowY(PRODUCER_COUNT - 1) + 0.30, 'make cache (7 of 12)', theme.attention);
    const brNoneLbl = addRightBracket(rowY(PRODUCER_COUNT) - 0.30, rowY(NY - 1) + 0.30, 'no keys or values', theme.dim);

    // =========================================================================
    // 4. Beat 03: Shared-Strip Pointers (Same-Kind Only!) + E4B Count Notes
    // =========================================================================
    const pointersGroup = new THREE.Group();
    world.add(pointersGroup);

    const arrowGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.32, 0.18, 0), new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.32, -0.18, 0), new THREE.Vector3(0, 0, 0),
    ]));

    const pointerObjs = POINTERS.map((p, idx) => {
      const pts = buildPointerPolyline(p, 40);
      const vecs = pts.map((v) => new THREE.Vector3(v[0], v[1], v[2]));
      const lineGeo = geo(new THREE.BufferGeometry().setFromPoints(vecs));
      const lineMat = mat(materials.line('attention'));
      const line = new THREE.Line(lineGeo, lineMat);
      pointersGroup.add(line);

      // Arrowhead landing on target strip's left edge
      const endPt = pts[pts.length - 1];
      const headMat = mat(materials.line('attention'));
      const head = new THREE.LineSegments(arrowGeo, headMat);
      head.position.set(endPt[0], endPt[1], endPt[2]);
      pointersGroup.add(head);

      // Travelling packet along pointer
      const pktMat = mat(materials.packet(pktTex));
      const pkt = new THREE.Sprite(pktMat);
      pkt.scale.set(0.75, 0.75, 1);
      pointersGroup.add(pkt);

      return { idx, p, pts, totalVerts: vecs.length, line, lineMat, head, headMat, pkt, pktMat };
    });

    // Right-side E4B count notes aligned with row 7 (sliding producer) and row 6 (full producer)
    const noteX = colX(NX - 1) + CELL.w * 0.5 + 0.55;
    const slidNote = label(world, 'E4B: 15 later sliding layers', { height: 0.44, color: theme.dim, weight: 600, role: 'countNote' });
    leftAlign(slidNote, noteX, rowY(SLID_PRODUCER) + 0.18, 0.1);
    const fullNote = label(world, 'E4B: full layers 30, 36, 42', { height: 0.44, color: theme.dim, weight: 600, role: 'countNote' });
    leftAlign(fullNote, noteX, rowY(FULL_PRODUCER) - 0.18, 0.1);

    // =========================================================================
    // 5. Beat 04: Borrowing Row 9 (0-based 8) — Empty K/V Slots + Cross + Own Queries + Window
    // =========================================================================
    const beat4Group = new THREE.Group();
    world.add(beat4Group);

    // Empty K & V slot outlines with a danger cross mark to the right of row 9 (zero overlap with query arcs!)
    const slotX = colX(NX - 1) + CELL.w * 0.5 + 1.65;
    const slotY = rowY(BORROW_FOCUS_ROW);
    const slotBoxGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.7, 0.34)));
    const slotMat = mat(materials.figureLine('dim'));
    const kSlot = new THREE.LineSegments(slotBoxGeo, slotMat);
    kSlot.position.set(slotX, slotY + 0.24, 0.15);
    const vSlot = new THREE.LineSegments(slotBoxGeo, slotMat);
    vSlot.position.set(slotX, slotY - 0.24, 0.15);
    beat4Group.add(kSlot, vSlot);

    const kSlotLbl = label(beat4Group, 'K', { height: 0.32, color: theme.dim, weight: 500, role: 'slotLabel' });
    const vSlotLbl = label(beat4Group, 'V', { height: 0.32, color: theme.dim, weight: 500, role: 'slotLabel' });
    kSlotLbl.position.set(slotX - 1.12, slotY + 0.24, 0.18);
    vSlotLbl.position.set(slotX - 1.12, slotY - 0.24, 0.18);

    const noKvLbl = label(beat4Group, 'no own K / V', { height: 0.38, color: theme.danger, weight: 600, role: 'slotLabel' });
    noKvLbl.position.set(slotX, slotY - 0.80, 0.18);

    // Crisp warn/danger cross mark (X) over the empty K & V outlines
    const crossGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(slotX - 0.95, slotY - 0.48, 0.22), new THREE.Vector3(slotX + 0.95, slotY + 0.48, 0.22),
      new THREE.Vector3(slotX - 0.95, slotY + 0.48, 0.22), new THREE.Vector3(slotX + 0.95, slotY - 0.48, 0.22),
    ]));
    const crossMat = tinted(mat(materials.figureLine('ink')), theme.danger);
    const crossMark = new THREE.LineSegments(crossGeo, crossMat);
    beat4Group.add(crossMark);

    // Borrowing row 9's OWN query arcs (from col 5 "mat" to window cols 3, 4 + col 4 to 2, 3)
    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const borrowBundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: BORROW_FOCUS_ROW, src: 5, targets: [3, 4],
      t0: 26.2, dur: 1.0, stagger: 0.28, alpha: (t) => beat4State(t).arcOp,
    });
    disposers.push(() => borrowBundle.dispose());

    const borrowBundle2 = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: BORROW_FOCUS_ROW, src: 6, targets: [4, 5],
      t0: 27.6, dur: 1.0, stagger: 0.28, alpha: (t) => beat4State(t).arcOp,
    });
    disposers.push(() => borrowBundle2.dispose());

    // Window cut-off tick on row 9 between col 2 ("sat") and col 3 ("on")
    const winX = (colX(2) + colX(3)) / 2;
    const winTickGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(winX, slotY - 0.55, 0.5), new THREE.Vector3(winX, slotY + 1.05, 0.5),
    ]));
    const winTickMat = mat(materials.line('attention'));
    const winTick = new THREE.LineSegments(winTickGeo, winTickMat);
    beat4Group.add(winTick);

    const winLbl = label(beat4Group, 'window cut-off', { height: 0.36, color: theme.dim, weight: 600, role: 'windowLabel' });
    winLbl.position.set(winX, slotY + 1.42, 0.55);
    const ownQLbl = label(beat4Group, 'own queries', { height: 0.40, color: theme.attention, weight: 600, role: 'queryLabel' });
    ownQLbl.position.set(colX(5), slotY + 1.42, 0.55);

    // =========================================================================
    // 6. Beat 05: DeepSeek-V4 Single Shared Strip -> Key & Value Glyphs
    // =========================================================================
    const beat5Group = top(new THREE.Group());
    beat5Group.position.z = 0.9;

    const v4Title = label(beat5Group, 'DeepSeek-V4 (2026)', { height: 0.46, color: theme.ink, weight: 600, role: 'modelLabel' });
    v4Title.position.set(0, 3.85, 0);
    const v4Sub = label(beat5Group, 'one shared key-value head of 512 numbers', { height: 0.36, color: theme.dim, weight: 500, role: 'modelSub' });
    v4Sub.position.set(0, 3.30, 0);

    // ONE SINGLE UNIFIED STRIP (never two separate K/V strips!)
    const v4StripGeo = geo(new THREE.PlaneGeometry(V4.stripW, V4.stripH));
    const v4StripEdgeGeo = geo(new THREE.EdgesGeometry(v4StripGeo));
    const v4StripMat = mat(materials.figureFill('attention'));
    const v4StripEdgeMat = mat(materials.figureLine('ink'));
    const v4Strip = new THREE.Mesh(v4StripGeo, v4StripMat);
    v4Strip.position.set(0, V4.stripY, 0);
    const v4StripEdge = new THREE.LineSegments(v4StripEdgeGeo, v4StripEdgeMat);
    v4StripEdge.position.set(0, V4.stripY, 0.02);
    beat5Group.add(v4Strip, v4StripEdge);

    const v4StripLbl = label(beat5Group, 'one list: key and value', { height: 0.40, color: theme.ink, weight: 600, role: 'v4StripLabel' });
    v4StripLbl.position.set(0, V4.stripY - 0.72, 0.04);

    // Two arrows leaving the single strip: left -> "key" glyph, right -> "value" glyph
    const buildCurvePts = (xStart, xEnd, samples = 28) => {
      const y0 = V4.stripY + V4.stripH / 2 + 0.04;
      const y1 = V4.glyphY - V4.glyphH / 2 - 0.06;
      const pts = [];
      for (let i = 0; i < samples; i += 1) {
        const u = i / (samples - 1);
        const cx = lerp(xStart, xEnd, u);
        const cy = lerp(y0, y1, u);
        const bend = Math.sin(u * Math.PI) * (xEnd < 0 ? -0.35 : 0.35);
        pts.push([cx + bend, cy, 0.02]);
      }
      return pts;
    };
    const keyArrowPts = buildCurvePts(-0.6, V4.keyX);
    const valArrowPts = buildCurvePts(0.6, V4.valX);

    const keyArrowGeo = geo(new THREE.BufferGeometry().setFromPoints(keyArrowPts.map((p) => new THREE.Vector3(...p))));
    const valArrowGeo = geo(new THREE.BufferGeometry().setFromPoints(valArrowPts.map((p) => new THREE.Vector3(...p))));
    const v4ArrowMat = mat(materials.line('attention'));
    const keyArrowLine = new THREE.Line(keyArrowGeo, v4ArrowMat);
    const valArrowLine = new THREE.Line(valArrowGeo, v4ArrowMat);
    beat5Group.add(keyArrowLine, valArrowLine);

    // Arrowheads at top of both arrows
    const upHeadGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.16, -0.24, 0), new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.16, -0.24, 0), new THREE.Vector3(0, 0, 0),
    ]));
    const keyHead = new THREE.LineSegments(upHeadGeo, v4ArrowMat);
    keyHead.position.set(...keyArrowPts[keyArrowPts.length - 1]);
    const valHead = new THREE.LineSegments(upHeadGeo, v4ArrowMat);
    valHead.position.set(...valArrowPts[valArrowPts.length - 1]);
    beat5Group.add(keyHead, valHead);

    // Packets travelling up both arrows from the single shared strip
    const keyPktMat = mat(materials.packet(pktTex));
    const valPktMat = mat(materials.packet(pktTex));
    const keyPkt = new THREE.Sprite(keyPktMat);
    const valPkt = new THREE.Sprite(valPktMat);
    keyPkt.scale.set(0.65, 0.65, 1);
    valPkt.scale.set(0.65, 0.65, 1);
    beat5Group.add(keyPkt, valPkt);

    // "key" and "value" glyphs
    const glyphBoxGeo = geo(new THREE.PlaneGeometry(V4.glyphW, V4.glyphH));
    const glyphEdgeGeo = geo(new THREE.EdgesGeometry(glyphBoxGeo));
    const v4GlyphFillMat = mat(materials.figureFill('attention'));
    const v4GlyphEdgeMat = mat(materials.figureLine('attention'));

    const makeGlyph = (x, textStr) => {
      const g = new THREE.Group();
      g.position.set(x, V4.glyphY, 0.02);
      g.add(new THREE.Mesh(glyphBoxGeo, v4GlyphFillMat), new THREE.LineSegments(glyphEdgeGeo, v4GlyphEdgeMat));
      const lbl = label(g, textStr, { height: 0.42, color: theme.ink, weight: 600, role: 'v4Glyph' });
      lbl.position.set(0, 0, 0.04);
      beat5Group.add(g);
      return { g, lbl };
    };
    const keyGlyph = makeGlyph(V4.keyX, 'key');
    const valGlyph = makeGlyph(V4.valX, 'value');

    // =========================================================================
    // 7. Beat 06: Window Preview at Row 3 (0-based 2), Col 5 ("mat")
    // =========================================================================
    const previewGroup = new THREE.Group();
    world.add(previewGroup);
    const prevY = rowY(PREVIEW_ROW) + ARC_Y;
    const prevSrcX = colX(PREVIEW_SRC);

    // Earlier arcs (cols 0, 1, 2) start lit then dim way down; recent 2 arcs (cols 3, 4) use a full bundle and stay bright!
    const earlyArcMat = mat(materials.line('attention'));
    for (let tg = 0; tg < PREVIEW_SRC - 2; tg += 1) {
      const pts = arcPoints([prevSrcX, prevY, ARC_Z], [colX(tg), prevY, ARC_Z], { n: 36 })
        .map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const g = geo(new THREE.BufferGeometry().setFromPoints(pts));
      previewGroup.add(new THREE.Line(g, earlyArcMat));
    }
    const previewLitBundle = createAttentionBundle({
      THREE, parent: world, materials, columnX: colX, rowY,
      layer: PREVIEW_ROW, src: PREVIEW_SRC, targets: [PREVIEW_SRC - 2, PREVIEW_SRC - 1],
      t0: 42.4, dur: 0.9, stagger: 0.22, alpha: (t) => beat6PreviewState(t).litOp,
    });
    disposers.push(() => previewLitBundle.dispose());

    const prevTickX = (colX(PREVIEW_SRC - 3) + colX(PREVIEW_SRC - 2)) / 2;
    const prevTickGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(prevTickX, rowY(PREVIEW_ROW) - 0.55, 0.55),
      new THREE.Vector3(prevTickX, rowY(PREVIEW_ROW) + 1.05, 0.55),
    ]));
    const prevTickMat = mat(materials.line('attention'));
    const prevTick = new THREE.LineSegments(prevTickGeo, prevTickMat);
    previewGroup.add(prevTick);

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
    const gridState = {
      build: (i, j) => cellBuild(now, i, j) * masterFade(now),
      dim: () => 1,
      glow: (i, j) => Math.min(1, amb[i][j]),
      tokenOpacity: (i) => tokenOpacity(now, i),
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // Update Beat 04 & Beat 06 query bundles first so amb glow feeds into grid
      for (let i = 0; i < NX; i += 1) amb[i].fill(0);
      borrowBundle.update(t, amb);
      borrowBundle2.update(t, amb);
      previewLitBundle.update(t, amb);

      // 1. Grid + per-row dimming + Beat 05 outline fade
      grid.update(t, gridState);
      const faceMult = stackFaceMult(t);
      for (const rec of cellRecords) {
        const rd = rowFocusDim(t, rec.row) * mf;
        if (rec.back) rec.back.material.opacity *= rd * faceMult;
        if (rec.face) rec.face.material.opacity *= rd * faceMult;
        if (rec.edges) rec.edges.material.opacity *= rd;
      }

      for (const kt of kindTags) {
        kt.sprite.material.opacity = kindTagOpacity(t, kt.row);
      }
      gemmaTitle.material.opacity = gemmaTitleOpacity(t);
      const illusOp = illustrativeTagOpacity(t);
      illusTag1.material.opacity = illusOp;
      illusTag2.material.opacity = illusOp;

      // 2. Per-row cache strips
      for (const rs of rowStrips) {
        const st = stripState(t, rs.row);
        rs.grp.visible = st.opacity > 0.005;
        const w = Math.max(STRIP.w * st.grow, 1e-4);
        rs.km.scale.x = w;
        rs.vm.scale.x = w;
        rs.edge.scale.x = w;
        const boost = 0.35 * st.pulse;
        rs.kMat.opacity = Math.min(1, (STRIP.kOpacity + boost) * st.opacity);
        rs.vMat.opacity = Math.min(1, (STRIP.vOpacity + boost * 0.6) * st.opacity);
        rs.eMat.opacity = Math.min(1, (0.55 + boost) * st.opacity);
      }

      // 3. Beat 02 brackets
      const b2Op = beat2BracketsOpacity(t);
      b2Brackets.visible = b2Op > 0.005;
      brMat.opacity = 0.72 * b2Op;
      brMakeLbl.material.opacity = b2Op;
      brNoneLbl.material.opacity = b2Op;

      // 4. Beat 03 shared-strip pointers + E4B count notes
      for (const po of pointerObjs) {
        const ps = pointerState(t, po.idx);
        const vis = ps.opacity > 0.005;
        po.line.visible = vis;
        po.lineMat.opacity = (additive ? 0.85 : 0.92) * ps.opacity;
        po.line.geometry.setDrawRange(0, Math.max(2, Math.round(po.totalVerts * ps.draw)));
        po.head.visible = vis && ps.draw > 0.94;
        po.headMat.opacity = po.lineMat.opacity;

        po.pkt.visible = ps.pulseOp > 0.01;
        if (po.pkt.visible) {
          const pt = samplePolyline(po.pts, ps.pulseU);
          po.pkt.position.set(pt[0], pt[1], pt[2]);
          po.pktMat.opacity = ps.pulseOp;
        }
      }
      const b3Notes = beat3NotesOpacity(t);
      slidNote.material.opacity = b3Notes;
      fullNote.material.opacity = b3Notes;

      // 5. Beat 04 borrowing row empty K/V slots + danger cross + window cut-off
      const b4 = beat4State(t);
      beat4Group.visible = b4.slotOp > 0.005 || b4.windowOp > 0.005;
      slotMat.opacity = 0.85 * b4.slotOp;
      kSlotLbl.material.opacity = b4.slotOp;
      vSlotLbl.material.opacity = b4.slotOp;
      noKvLbl.material.opacity = b4.crossOp;
      crossMark.visible = b4.crossOp > 0.01;
      crossMat.opacity = 0.95 * b4.crossOp;
      winTick.visible = b4.windowOp > 0.01;
      winTickMat.opacity = 0.85 * b4.windowOp;
      winLbl.material.opacity = b4.windowOp;
      ownQLbl.material.opacity = b4.arcOp;

      // 6. Beat 05 DeepSeek-V4 single shared strip -> key & value
      const b5 = beat5State(t);
      beat5Group.visible = b5.stripOp > 0.005;
      v4Title.material.opacity = b5.titleOp;
      v4Sub.material.opacity = b5.titleOp;
      v4StripMat.opacity = (additive ? 0.85 : 0.90) * b5.stripOp;
      v4StripEdgeMat.opacity = 0.90 * b5.stripOp;
      v4StripLbl.material.opacity = b5.stripOp;

      const arrowVis = b5.arrowOp > 0.005 && b5.arrowProg > 0.01;
      keyArrowLine.visible = arrowVis;
      valArrowLine.visible = arrowVis;
      v4ArrowMat.opacity = (additive ? 0.85 : 0.95) * b5.arrowOp;
      keyArrowGeo.setDrawRange(0, Math.max(2, Math.round(keyArrowPts.length * b5.arrowProg)));
      valArrowGeo.setDrawRange(0, Math.max(2, Math.round(valArrowPts.length * b5.arrowProg)));
      keyHead.visible = arrowVis && b5.arrowProg > 0.94;
      valHead.visible = arrowVis && b5.arrowProg > 0.94;

      keyPkt.visible = b5.pktOp > 0.01;
      valPkt.visible = b5.pktOp > 0.01;
      if (b5.pktOp > 0.01) {
        const kp = samplePolyline(keyArrowPts, b5.pktU);
        const vp = samplePolyline(valArrowPts, b5.pktU);
        keyPkt.position.set(kp[0], kp[1], kp[2] + 0.04);
        valPkt.position.set(vp[0], vp[1], vp[2] + 0.04);
        keyPktMat.opacity = b5.pktOp;
        valPktMat.opacity = b5.pktOp;
      }

      keyGlyph.g.visible = b5.glyphOp > 0.005;
      valGlyph.g.visible = b5.glyphOp > 0.005;
      v4GlyphFillMat.opacity = (additive ? 0.24 : 0.18) * b5.glyphOp;
      v4GlyphEdgeMat.opacity = 0.92 * b5.glyphOp;
      keyGlyph.lbl.material.opacity = b5.glyphOp;
      valGlyph.lbl.material.opacity = b5.glyphOp;

      // 7. Beat 06 window preview at row 3 (0-based 2), col 5 ("mat")
      const b6 = beat6PreviewState(t);
      previewGroup.visible = b6.litOp > 0.005;
      earlyArcMat.opacity = (additive ? 0.72 : 0.82) * b6.earlyOp;
      prevTick.visible = b6.tickOp > 0.01;
      prevTickMat.opacity = 0.85 * b6.tickOp;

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
