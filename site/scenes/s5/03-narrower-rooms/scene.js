// S5-03: Narrower rooms, more of them (classic Series 1-3 bespoke Three.js scene).
// Follows docs/storyboards/s5-03-narrower-rooms.md cue-for-cue:
//   - Beat 01: focus expert cell (col 4, row 6) at full width 7,168 with 16 slots + full-width shared slot;
//              "illustrative: real ratio 16 of 896" on screen continuously whenever slots are drawn.
//   - Beat 02: cell pinches symmetrically to exact 1/2 waist (7,168 -> 3,584) with "down" glyph + "3,584" label.
//   - Beat 03: routed slots light inside waist, pulse travels through, lower half widens back to full 7,168 with "up" glyph.
//   - Beat 04: full-width router funnel + full-width bypass lines + full-width shared slot sit strictly OUTSIDE the waist.
//   - Beat 05: waist expands from 16 to 24 slots, 3 light brightly; ink readout "896 experts, 16 chosen, 1 in 56".
//   - Beat 06: glyphs named "down-projection" and "up-projection", pulse once as one token passes;
//              muted Nemotron 3 Super inset panel ("4,096 to 1,024") with exact 1/4 waist.

import {
  defineScene, THEMES, createGrid, makeLabel, disposeLabel,
} from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, CELL_GEO, LIT_16, LIT_24, NEMOTRON, DUST,
  masterFade, gridDim, heroAppear, illusTagOpacity, widthLabelState, pinchState,
  beat3PassState, fullPartsState, moreRoomsState, costState, dustMotion,
} from './cues.js';

const WHO = 's5-03-narrower-rooms';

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

/** Update a BufferGeometry's xyz positions from flat [x, y, z] triples. */
function writeLinePts(line, pts) {
  const attr = line.geometry.getAttribute('position');
  for (let i = 0; i < pts.length; i += 1) {
    attr.setXYZ(i, pts[i][0], pts[i][1], pts[i][2]);
  }
  attr.needsUpdate = true;
}

/** Update a 2-triangle quad mesh (4 vertices in order: TL, TR, BR, BL) in XY plane. */
function writeQuad(mesh, tl, tr, br, bl, z) {
  const attr = mesh.geometry.getAttribute('position');
  attr.setXYZ(0, tl[0], tl[1], z);
  attr.setXYZ(1, tr[0], tr[1], z);
  attr.setXYZ(2, br[0], br[1], z);
  attr.setXYZ(3, tl[0], tl[1], z);
  attr.setXYZ(4, br[0], br[1], z);
  attr.setXYZ(5, bl[0], bl[1], z);
  attr.needsUpdate = true;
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

    const makeDynamicQuad = (parent, fillMat) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3));
      const m = new THREE.Mesh(g, fillMat);
      parent.add(m);
      return m;
    };
    const makeDynamicLine = (parent, lineMat, count) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const l = new THREE.Line(g, lineMat);
      parent.add(l);
      return l;
    };

    // ---------- 1. Background Dimmed 7-Column Grid ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;

    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'outline', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());

    // Collect cell materials so light-theme edges dim cleanly behind the hero schematic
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

    const colDimHue = new THREE.Color(theme.dim);
    const colFlowHue = new THREE.Color(theme.flow);

    // ---------- 2. Hero LatentMoE Focus Cell (exact 1/2 waist: 6.0 -> 3.0 -> 6.0) ----------
    const heroGroup = top(new THREE.Group());
    const cx = CELL_GEO.cx;
    const hz = CELL_GEO.z;
    const fullHalf = CELL_GEO.fullW / 2; // 3.0
    const waistH = CELL_GEO.waistTopY - CELL_GEO.waistBotY;
    const waistMidY = (CELL_GEO.waistTopY + CELL_GEO.waistBotY) / 2;

    // Clean backdrop behind the entire LatentMoE schematic (explicit renderOrder = 5 so NEVER occludes slots/labels!)
    const heroBgGeo = geo(new THREE.PlaneGeometry(CELL_GEO.fullW + 1.25, 4.90));
    const heroBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const heroBg = new THREE.Mesh(heroBgGeo, heroBgMat);
    heroBg.position.set(cx, 1.62, hz - 0.10);
    heroBg.renderOrder = 5;
    heroGroup.add(heroBg);

    // Dynamic hourglass outline (8 points forming the pinched/widened body)
    const bodyOutlineMat = mat(materials.figureLine('flow'));
    const bodyOutline = makeDynamicLine(heroGroup, bodyOutlineMat, 9);
    bodyOutline.renderOrder = 7;

    // Upper trapezoid (down-projection) fill + lower trapezoid (up-projection) fill
    const downTrapMat = mat(materials.figureFill('flow'));
    const downTrap = makeDynamicQuad(heroGroup, downTrapMat);
    downTrap.renderOrder = 6;
    const upTrapMat = mat(materials.figureFill('flow'));
    const upTrap = makeDynamicQuad(heroGroup, upTrapMat);
    upTrap.renderOrder = 6;

    // Top full-width input bar (7,168)
    const topBarGeo = geo(new THREE.PlaneGeometry(CELL_GEO.fullW, CELL_GEO.topBarH));
    const topBarMat = mat(materials.figureFill('dim'));
    const topBar = new THREE.Mesh(topBarGeo, topBarMat);
    topBar.position.set(cx, CELL_GEO.topBarY, hz + 0.01);
    topBar.renderOrder = 6;
    const topBarEdgeGeo = geo(new THREE.EdgesGeometry(topBarGeo));
    const topBarEdgeMat = mat(materials.figureLine('ink'));
    const topBarEdge = new THREE.LineSegments(topBarEdgeGeo, topBarEdgeMat);
    topBarEdge.position.set(cx, CELL_GEO.topBarY, hz + 0.02);
    topBarEdge.renderOrder = 7;
    heroGroup.add(topBar, topBarEdge);

    // Bottom output bar (widens back to full 7,168 in Beat 03)
    const botBarGeo = geo(new THREE.PlaneGeometry(1, CELL_GEO.botBarH));
    const botBarMat = mat(materials.figureFill('dim'));
    const botBar = new THREE.Mesh(botBarGeo, botBarMat);
    botBar.position.set(cx, CELL_GEO.botBarY, hz + 0.01);
    botBar.renderOrder = 6;
    const botBarEdgeGeo = geo(new THREE.EdgesGeometry(botBarGeo));
    const botBarEdgeMat = mat(materials.figureLine('ink'));
    const botBarEdge = new THREE.LineSegments(botBarEdgeGeo, botBarEdgeMat);
    botBarEdge.position.set(cx, CELL_GEO.botBarY, hz + 0.02);
    botBarEdge.renderOrder = 7;
    heroGroup.add(botBar, botBarEdge);

    // Waist routed slots: 16-slot set (Beats 01–04) and 24-slot set (Beats 05–06)
    const slotH = waistH * 0.84;
    const slotGeo = geo(new THREE.PlaneGeometry(1, slotH));
    const slotEdgeGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, slotH)));

    const buildSlotBank = (count, litList) => {
      const litSet = new Set(litList);
      const grp = new THREE.Group();
      heroGroup.add(grp);
      const items = [];
      for (let k = 0; k < count; k += 1) {
        const isLit = litSet.has(k);
        const fMat = mat(materials.figureFill('dim'));
        const eMat = mat(materials.figureLine('dim'));
        const fill = new THREE.Mesh(slotGeo, fMat);
        const edge = new THREE.LineSegments(slotEdgeGeo, eMat);
        fill.position.set(cx, waistMidY, hz + 0.02);
        edge.position.set(cx, waistMidY, hz + 0.03);
        fill.renderOrder = 6;
        edge.renderOrder = 7;
        grp.add(fill, edge);
        items.push({ k, isLit, fill, edge, fMat, eMat });
      }
      return { grp, count, items };
    };

    const bank16 = buildSlotBank(CELL_GEO.slotsBase, LIT_16);
    const bank24 = buildSlotBank(CELL_GEO.slotsMore, LIT_24);

    // Down-projection chevron glyph (converging arrows > v < at top of waist)
    const downGlyphGroup = new THREE.Group();
    downGlyphGroup.position.set(cx, (CELL_GEO.pinchTopY + CELL_GEO.pinchBotY) / 2, hz + 0.05);
    heroGroup.add(downGlyphGroup);
    const downGlyphPts = [
      // Downward arrow shaft + chevron
      new THREE.Vector3(0, 0.20, 0), new THREE.Vector3(0, -0.18, 0),
      new THREE.Vector3(-0.18, -0.02, 0), new THREE.Vector3(0, -0.18, 0),
      new THREE.Vector3(0.18, -0.02, 0), new THREE.Vector3(0, -0.18, 0),
      // Inward squeeze chevrons on left and right
      new THREE.Vector3(-0.72, 0.10, 0), new THREE.Vector3(-0.52, 0.0, 0),
      new THREE.Vector3(-0.72, -0.10, 0), new THREE.Vector3(-0.52, 0.0, 0),
      new THREE.Vector3(0.72, 0.10, 0), new THREE.Vector3(0.52, 0.0, 0),
      new THREE.Vector3(0.72, -0.10, 0), new THREE.Vector3(0.52, 0.0, 0),
    ];
    const downGlyphGeo = geo(new THREE.BufferGeometry().setFromPoints(downGlyphPts));
    const downGlyphMat = mat(materials.figureLine('ink'));
    const downGlyph = new THREE.LineSegments(downGlyphGeo, downGlyphMat);
    downGlyph.renderOrder = 8;
    downGlyphGroup.add(downGlyph);

    // Up-projection chevron glyph (diverging arrows < v > at bottom of waist)
    const upGlyphGroup = new THREE.Group();
    upGlyphGroup.position.set(cx, (CELL_GEO.widenTopY + CELL_GEO.widenBotY) / 2, hz + 0.05);
    heroGroup.add(upGlyphGroup);
    const upGlyphPts = [
      // Downward flow shaft + arrow into widened output
      new THREE.Vector3(0, 0.20, 0), new THREE.Vector3(0, -0.18, 0),
      new THREE.Vector3(-0.18, -0.02, 0), new THREE.Vector3(0, -0.18, 0),
      new THREE.Vector3(0.18, -0.02, 0), new THREE.Vector3(0, -0.18, 0),
      // Outward widen chevrons on left and right
      new THREE.Vector3(-0.52, 0.10, 0), new THREE.Vector3(-0.72, 0.0, 0),
      new THREE.Vector3(-0.52, -0.10, 0), new THREE.Vector3(-0.72, 0.0, 0),
      new THREE.Vector3(0.52, 0.10, 0), new THREE.Vector3(0.72, 0.0, 0),
      new THREE.Vector3(0.52, -0.10, 0), new THREE.Vector3(0.72, 0.0, 0),
    ];
    const upGlyphGeo = geo(new THREE.BufferGeometry().setFromPoints(upGlyphPts));
    const upGlyphMat = mat(materials.figureLine('ink'));
    const upGlyph = new THREE.LineSegments(upGlyphGeo, upGlyphMat);
    upGlyph.renderOrder = 8;
    upGlyphGroup.add(upGlyph);

    // ---------- 3. Full-Width Parts OUTSIDE the Waist (Shared Slot + Router Funnel) ----------
    // Full-width shared slot at bottom (ALWAYS width = 6.0, NEVER pinched!)
    const sharedFillGeo = geo(new THREE.PlaneGeometry(CELL_GEO.fullW, CELL_GEO.sharedH));
    const sharedFillMat = mat(materials.figureFill('attention'));
    const sharedFill = new THREE.Mesh(sharedFillGeo, sharedFillMat);
    sharedFill.position.set(cx, CELL_GEO.sharedY, hz + 0.02);
    sharedFill.renderOrder = 6;
    const sharedEdgeGeo = geo(new THREE.EdgesGeometry(sharedFillGeo));
    const sharedEdgeMat = mat(materials.figureLine('attention'));
    const sharedEdge = new THREE.LineSegments(sharedEdgeGeo, sharedEdgeMat);
    sharedEdge.position.set(cx, CELL_GEO.sharedY, hz + 0.03);
    sharedEdge.renderOrder = 7;
    heroGroup.add(sharedFill, sharedEdge);

    // Outer bypass rails showing the full-width 7,168 input feeding the full-width shared slot OUTSIDE the waist!
    const bypassXOff = fullHalf + 0.24;
    const bypassLeftGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx - fullHalf, CELL_GEO.topBarY, hz + 0.02),
      new THREE.Vector3(cx - bypassXOff, CELL_GEO.topBarY, hz + 0.02),
      new THREE.Vector3(cx - bypassXOff, CELL_GEO.sharedY, hz + 0.02),
      new THREE.Vector3(cx - fullHalf, CELL_GEO.sharedY, hz + 0.02),
    ]));
    const bypassRightGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx + fullHalf, CELL_GEO.topBarY, hz + 0.02),
      new THREE.Vector3(cx + bypassXOff, CELL_GEO.topBarY, hz + 0.02),
      new THREE.Vector3(cx + bypassXOff, CELL_GEO.sharedY, hz + 0.02),
      new THREE.Vector3(cx + fullHalf, CELL_GEO.sharedY, hz + 0.02),
    ]));
    const bypassMat = mat(materials.figureLine('attention'));
    const bypassLeft = new THREE.Line(bypassLeftGeo, bypassMat);
    const bypassRight = new THREE.Line(bypassRightGeo, bypassMat);
    bypassLeft.renderOrder = 7;
    bypassRight.renderOrder = 7;
    heroGroup.add(bypassLeft, bypassRight);

    // Full-width Router Funnel sitting ABOVE the top input (strictly OUTSIDE the waist, width = 6.0!)
    const routerGroup = new THREE.Group();
    heroGroup.add(routerGroup);
    const rTopY = CELL_GEO.routerTopY;
    const rBotY = CELL_GEO.routerBotY;
    const routerOutlineGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx - fullHalf, rTopY, hz + 0.03),
      new THREE.Vector3(cx + fullHalf, rTopY, hz + 0.03),
      new THREE.Vector3(cx + 1.15, rBotY, hz + 0.03),
      new THREE.Vector3(cx - 1.15, rBotY, hz + 0.03),
      new THREE.Vector3(cx - fullHalf, rTopY, hz + 0.03),
    ]));
    const routerOutlineMat = mat(materials.figureLine('ink'));
    const routerOutline = new THREE.Line(routerOutlineGeo, routerOutlineMat);
    routerOutline.renderOrder = 7;
    // Thin input tap line from full-width 7,168 input bar up into the full-width router
    const routerTapGeo = geo(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx - fullHalf, CELL_GEO.topBarY + CELL_GEO.topBarH / 2, hz + 0.02),
      new THREE.Vector3(cx - fullHalf, rTopY, hz + 0.02),
      new THREE.Vector3(cx + fullHalf, CELL_GEO.topBarY + CELL_GEO.topBarH / 2, hz + 0.02),
      new THREE.Vector3(cx + fullHalf, rTopY, hz + 0.02),
      new THREE.Vector3(cx, rBotY, hz + 0.02),
      new THREE.Vector3(cx, CELL_GEO.topBarY + CELL_GEO.topBarH / 2, hz + 0.02),
    ]));
    const routerTapMat = mat(materials.figureLine('dim'));
    const routerTap = new THREE.LineSegments(routerTapGeo, routerTapMat);
    routerTap.renderOrder = 7;
    const routerLbl = label(routerGroup, 'router (full 7,168)', { height: 0.28, color: theme.ink, weight: 600, role: 'routerLabel' });
    routerLbl.position.set(cx, (rTopY + rBotY) / 2, hz + 0.04);
    routerLbl.renderOrder = 8;
    routerGroup.add(routerOutline, routerTap);

    // ---------- 4. Labels & Readouts (Cleanly Positioned, Zero Overlap, Explicit renderOrder) ----------
    const makePill = (sprite) => {
      sprite.renderOrder = 8;
      const bgGeo = geo(new THREE.PlaneGeometry(sprite.scale.x + 0.30, sprite.scale.y + 0.14));
      const bgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
      const bg = new THREE.Mesh(bgGeo, bgMat);
      bg.position.set(sprite.position.x, sprite.position.y, sprite.position.z - 0.02);
      bg.renderOrder = 6;
      heroGroup.add(bg);
      return { bg, bgMat };
    };

    // Owner rule: "illustrative: real ratio 16 of 896" ALWAYS on screen when slots exist
    const illusTag = label(heroGroup, 'illustrative: real ratio 16 of 896', { height: 0.30, color: theme.dim, weight: 500, role: 'illusTag' });
    illusTag.position.set(cx, 3.82, hz + 0.06);
    const illusPill = makePill(illusTag);

    // Width label "7,168 wide" (Beat 01–03 above top bar)
    const width7168 = label(heroGroup, '7,168 wide', { height: 0.36, color: theme.ink, weight: 600, role: 'widthLabel' });
    width7168.position.set(cx, CELL_GEO.topBarY + 0.42, hz + 0.05);
    width7168.renderOrder = 8;

    // Waist width label "3,584" (Beat 02–06 right beside narrow waist)
    const waist3584 = label(heroGroup, '3,584', { height: 0.36, color: theme.ink, weight: 600, role: 'waistLabel' });
    leftAlign(waist3584, cx + CELL_GEO.waistW / 2 + 0.26, waistMidY, hz + 0.06);
    waist3584.renderOrder = 8;

    // Widened output width label "7,168" (Beat 03–06 right beside bottom bar)
    const out7168 = label(heroGroup, '7,168', { height: 0.34, color: theme.ink, weight: 600, role: 'outLabel' });
    leftAlign(out7168, cx + fullHalf + 0.65, CELL_GEO.botBarY, hz + 0.06);
    const outPill = makePill(out7168);

    // Shared slot label (Beat 04–06 right beside shared bar)
    const sharedLbl = label(heroGroup, '2 shared (full 7,168)', { height: 0.28, color: theme.attention, weight: 600, role: 'sharedLabel' });
    leftAlign(sharedLbl, cx + fullHalf + 0.65, CELL_GEO.sharedY, hz + 0.06);
    const sharedPill = makePill(sharedLbl);

    // Beat 05 ink readout "896 experts, 16 chosen, 1 in 56" (centered neatly below shared bar, cleanly above caption zone)
    const moreReadout = label(heroGroup, '896 experts, 16 chosen, 1 in 56', { height: 0.36, color: theme.ink, weight: 600, role: 'moreReadout' });
    moreReadout.position.set(cx, -0.94, hz + 0.06);
    const morePill = makePill(moreReadout);

    // Beat 06 projection names next to down/up glyphs (clearly right of cell with clean vertical breathing room)
    const downNote = label(heroGroup, 'down-projection', { height: 0.32, color: theme.ink, weight: 500, role: 'projNote' });
    leftAlign(downNote, cx + fullHalf + 0.65, (CELL_GEO.pinchTopY + CELL_GEO.pinchBotY) / 2 + 0.08, hz + 0.06);
    const downPill = makePill(downNote);

    const upNote = label(heroGroup, 'up-projection', { height: 0.32, color: theme.ink, weight: 500, role: 'projNote' });
    leftAlign(upNote, cx + fullHalf + 0.65, (CELL_GEO.widenTopY + CELL_GEO.widenBotY) / 2 + 0.12, hz + 0.06);
    const upPill = makePill(upNote);

    // Pulse sprites for Beat 03 pass and Beat 06 projection-cost pass
    const pulseTex = new THREE.DataTexture(packetPixels(materials.look.packet), 64, 64, THREE.RGBAFormat);
    disposers.push(() => pulseTex.dispose());
    pulseTex.magFilter = THREE.LinearFilter;
    pulseTex.minFilter = THREE.LinearFilter;
    pulseTex.needsUpdate = true;

    const passPulses = LIT_16.map(() => {
      const pm = tinted(mat(materials.packet(pulseTex)), theme.flow);
      const sp = new THREE.Sprite(pm);
      sp.scale.set(0.56, 0.56, 1);
      sp.renderOrder = 9;
      heroGroup.add(sp);
      return { sp, mat: pm };
    });

    const costPulseMat = tinted(mat(materials.packet(pulseTex)), theme.ink);
    const costPulse = new THREE.Sprite(costPulseMat);
    costPulse.scale.set(0.70, 0.70, 1);
    costPulse.position.set(cx, CELL_GEO.topBarY, hz + 0.10);
    costPulse.renderOrder = 9;
    heroGroup.add(costPulse);

    // ---------- 5. Beat 06: Muted Nemotron 3 Super Inset Panel (EXACT 1/4 waist: 4,096 to 1,024) ----------
    const nemGroup = top(new THREE.Group());
    const ncx = NEMOTRON.cx;
    const ncy = NEMOTRON.cy;
    const nz = NEMOTRON.z;
    const nFullH = NEMOTRON.fullW / 2;   // 1.6
    const nWaistH = NEMOTRON.waistW / 2; // 0.4 (EXACTLY 1/4 of 1.6!)

    const nemBgGeo = geo(new THREE.PlaneGeometry(NEMOTRON.fullW + 1.0, 3.65));
    const nemBgMat = tinted(mat(materials.figureFill('ink')), theme.bg);
    const nemBg = new THREE.Mesh(nemBgGeo, nemBgMat);
    nemBg.position.set(ncx, ncy, nz - 0.08);
    nemBg.renderOrder = 5;
    nemGroup.add(nemBg);

    const nemFrameGeo = geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(NEMOTRON.fullW + 0.85, 3.50)));
    const nemFrameMat = mat(materials.figureLine('dim'));
    const nemFrame = new THREE.LineSegments(nemFrameGeo, nemFrameMat);
    nemFrame.position.set(ncx, ncy, nz - 0.02);
    nemFrame.renderOrder = 6;
    nemGroup.add(nemFrame);

    // Exact 1/4 hourglass outline for Nemotron 3 Super
    const nTopY = ncy + 0.92;
    const nPinchY = ncy + 0.42;
    const nWidenY = ncy - 0.42;
    const nBotY = ncy - 0.92;
    const nemShapePts = [
      new THREE.Vector3(ncx - nFullH, nTopY, nz + 0.02),
      new THREE.Vector3(ncx + nFullH, nTopY, nz + 0.02),
      new THREE.Vector3(ncx + nWaistH, nPinchY, nz + 0.02),
      new THREE.Vector3(ncx + nWaistH, nWidenY, nz + 0.02),
      new THREE.Vector3(ncx + nFullH, nBotY, nz + 0.02),
      new THREE.Vector3(ncx - nFullH, nBotY, nz + 0.02),
      new THREE.Vector3(ncx - nWaistH, nWidenY, nz + 0.02),
      new THREE.Vector3(ncx - nWaistH, nPinchY, nz + 0.02),
      new THREE.Vector3(ncx - nFullH, nTopY, nz + 0.02),
    ];
    const nemShapeGeo = geo(new THREE.BufferGeometry().setFromPoints(nemShapePts));
    const nemShapeMat = mat(materials.figureLine('dim'));
    const nemShape = new THREE.Line(nemShapeGeo, nemShapeMat);
    nemShape.renderOrder = 7;
    nemGroup.add(nemShape);

    const nemWaistFillGeo = geo(new THREE.PlaneGeometry(NEMOTRON.waistW, nPinchY - nWidenY));
    const nemWaistFillMat = mat(materials.figureFill('dim'));
    const nemWaistFill = new THREE.Mesh(nemWaistFillGeo, nemWaistFillMat);
    nemWaistFill.position.set(ncx, ncy, nz + 0.01);
    nemWaistFill.renderOrder = 6;
    nemGroup.add(nemWaistFill);

    const nemTitle = label(nemGroup, 'Nemotron 3 Super', { height: 0.28, color: theme.dim, weight: 600, role: 'nemLabel' });
    nemTitle.position.set(ncx, ncy + 1.38, nz + 0.04);
    nemTitle.renderOrder = 8;
    const nemSub = label(nemGroup, '4,096 to 1,024', { height: 0.28, color: theme.dim, weight: 500, role: 'nemLabel' });
    nemSub.position.set(ncx, ncy - 1.32, nz + 0.04);
    nemSub.renderOrder = 8;
    const nemQuarter = label(nemGroup, '1/4 width', { height: 0.24, color: theme.dim, weight: 500, role: 'nemLabel' });
    leftAlign(nemQuarter, ncx + nWaistH + 0.14, ncy, nz + 0.04);
    nemQuarter.renderOrder = 8;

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
      build: () => masterFade(now),
      dim: (i) => gridDim(now, i),
      glow: () => 0,
      tokenOpacity: (i) => gridDim(now, i) * masterFade(now),
      rowLabelOpacity: () => gridDim(now, 0) * masterFade(now),
    };

    const layoutBank = (bank, width, opacity, litStrength) => {
      bank.grp.visible = opacity > 0.005;
      if (!bank.grp.visible) return;
      const pitch = width / bank.count;
      const w = pitch * 0.68;
      for (let i = 0; i < bank.items.length; i += 1) {
        const it = bank.items[i];
        const sx = cx - width / 2 + (it.k + 0.5) * pitch;
        it.fill.position.x = sx;
        it.edge.position.x = sx;
        it.fill.scale.x = w;
        it.edge.scale.x = w;
        const lit = it.isLit ? litStrength : 0;
        it.fMat.color.copy(colDimHue).lerp(colFlowHue, lit);
        it.eMat.color.copy(colDimHue).lerp(colFlowHue, lit);
        const baseFill = 0.22 + 0.72 * lit;
        it.fMat.opacity = baseFill * opacity;
        it.eMat.opacity = (0.48 + 0.50 * lit) * opacity;
      }
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update called after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be finite`);
      now = t;
      const mf = masterFade(t);

      // 1. Background dimmed grid (dim edges cleanly in light theme too!)
      grid.update(t, gridState);
      const ha = heroAppear(t);
      if (isLight && ha.opacity > 0.01) {
        const bgMult = 1 - 0.80 * ha.opacity;
        for (const rec of cellRecords) {
          for (const p of rec.parts) p.mat.opacity *= bgMult;
        }
      }

      // 2. Hero LatentMoE cell
      const ps = pinchState(t);
      const b3 = beat3PassState(t);
      const fp = fullPartsState(t);
      const mr = moreRoomsState(t);
      const cs = costState(t);

      heroGroup.visible = ha.opacity > 0.005;
      if (heroGroup.visible) {
        heroBgMat.opacity = (isLight ? 0.96 : 0.94) * ha.opacity;

        const wHalf = ps.waistW / 2;
        const bHalf = ps.bottomW / 2;

        // Dynamic pinched / widened outline
        writeLinePts(bodyOutline, [
          [cx - fullHalf, CELL_GEO.pinchTopY, hz + 0.03],
          [cx + fullHalf, CELL_GEO.pinchTopY, hz + 0.03],
          [cx + wHalf, CELL_GEO.waistTopY, hz + 0.03],
          [cx + wHalf, CELL_GEO.waistBotY, hz + 0.03],
          [cx + bHalf, CELL_GEO.widenBotY, hz + 0.03],
          [cx - bHalf, CELL_GEO.widenBotY, hz + 0.03],
          [cx - wHalf, CELL_GEO.waistBotY, hz + 0.03],
          [cx - wHalf, CELL_GEO.waistTopY, hz + 0.03],
          [cx - fullHalf, CELL_GEO.pinchTopY, hz + 0.03],
        ]);
        bodyOutlineMat.opacity = 0.85 * ha.opacity;

        // Upper down-projection trapezoid + lower up-projection trapezoid fills
        writeQuad(
          downTrap,
          [cx - fullHalf, CELL_GEO.pinchTopY],
          [cx + fullHalf, CELL_GEO.pinchTopY],
          [cx + wHalf, CELL_GEO.waistTopY],
          [cx - wHalf, CELL_GEO.waistTopY],
          hz + 0.005,
        );
        downTrapMat.opacity = (0.10 + 0.16 * ps.pinch + 0.42 * cs.downPulse) * ha.opacity;

        writeQuad(
          upTrap,
          [cx - wHalf, CELL_GEO.waistBotY],
          [cx + wHalf, CELL_GEO.waistBotY],
          [cx + bHalf, CELL_GEO.widenBotY],
          [cx - bHalf, CELL_GEO.widenBotY],
          hz + 0.005,
        );
        upTrapMat.opacity = (0.10 + 0.16 * ps.widenBack + 0.42 * cs.upPulse) * ha.opacity;

        // Top input bar (always full width 6.0) & bottom output bar (widens back to 6.0 in Beat 03)
        topBarMat.opacity = 0.34 * ha.opacity;
        topBarEdgeMat.opacity = 0.72 * ha.opacity;
        botBar.scale.x = ps.bottomW;
        botBarEdge.scale.x = ps.bottomW;
        botBarMat.opacity = 0.34 * ha.opacity;
        botBarEdgeMat.opacity = 0.72 * ha.opacity;

        // Slot banks inside the waist: 16 slots -> 24 slots in Beat 05
        const op16 = ha.opacity * ha.slotsIn * (1 - mr.morph24);
        const op24 = ha.opacity * mr.morph24;
        layoutBank(bank16, ps.waistW, op16, b3.lit16);
        layoutBank(bank24, ps.waistW, op24, mr.lit24);

        // Down & Up projection glyphs
        downGlyphGroup.visible = ps.downGlyphOp > 0.005;
        downGlyphMat.opacity = ps.downGlyphOp;
        downGlyphGroup.scale.setScalar(1 + 0.25 * cs.downPulse);

        upGlyphGroup.visible = ps.upGlyphOp > 0.005;
        upGlyphMat.opacity = ps.upGlyphOp;
        upGlyphGroup.scale.setScalar(1 + 0.25 * cs.upPulse);

        // Full-width shared slot OUTSIDE the waist (always width 6.0!)
        sharedFillMat.opacity = (0.26 + 0.62 * fp.sharedLit) * ha.opacity * ha.slotsIn;
        sharedEdgeMat.opacity = (0.55 + 0.42 * fp.sharedLit) * ha.opacity * ha.slotsIn;

        // Outer bypass rails from full-width 7,168 input to full-width shared slot
        const showBypass = fp.bypassDraw > 0.01 && fp.routerOp > 0.01;
        bypassLeft.visible = showBypass;
        bypassRight.visible = showBypass;
        bypassMat.opacity = (0.45 + 0.45 * fp.sharedLit) * fp.bypassDraw * mf;

        // Full-width Router Funnel OUTSIDE the waist
        routerGroup.visible = fp.routerOp > 0.005;
        if (routerGroup.visible) {
          routerOutlineMat.opacity = 0.88 * fp.routerOp;
          routerTapMat.opacity = 0.55 * fp.routerOp;
          routerLbl.material.opacity = fp.routerOp;
        }

        // Beat 03 pulses passing through the 2 lit slots inside the waist
        const pitch16 = ps.waistW / CELL_GEO.slotsBase;
        for (let i = 0; i < passPulses.length; i += 1) {
          const pp = passPulses[i];
          pp.sp.visible = b3.pulseOp > 0.01;
          const sx = cx - ps.waistW / 2 + (LIT_16[i] + 0.5) * pitch16;
          const sy = CELL_GEO.waistTopY + (CELL_GEO.waistBotY - CELL_GEO.waistTopY) * b3.pulseU;
          pp.sp.position.set(sx, sy, hz + 0.09);
          pp.mat.opacity = b3.pulseOp;
        }

        // Beat 06 single-token pass through down-projection -> waist -> up-projection
        costPulse.visible = cs.passOp > 0.01;
        costPulse.position.y = CELL_GEO.topBarY + (CELL_GEO.botBarY - CELL_GEO.topBarY) * cs.passU;
        costPulseMat.opacity = cs.passOp;

        // Labels & Readouts
        const setPill = (sprite, pill, op) => {
          const vis = op > 0.005;
          sprite.visible = vis;
          sprite.material.opacity = op;
          pill.bg.visible = vis;
          pill.bgMat.opacity = (isLight ? 0.94 : 0.90) * op;
        };

        setPill(illusTag, illusPill, illusTagOpacity(t));
        width7168.material.opacity = widthLabelState(t).opacity;
        waist3584.material.opacity = ps.waistLabelOp;
        setPill(out7168, outPill, ps.outLabelOp);
        setPill(sharedLbl, sharedPill, fp.sharedLabelOp);
        setPill(moreReadout, morePill, mr.readoutOp);
        setPill(downNote, downPill, cs.downNoteOp);
        setPill(upNote, upPill, cs.upNoteOp);
      }

      // 3. Beat 06: Muted Nemotron 3 Super Inset Panel (exact 1/4 waist)
      nemGroup.visible = cs.nemotronOp > 0.005;
      if (nemGroup.visible) {
        nemBgMat.opacity = (isLight ? 0.92 : 0.90) * cs.nemotronOp;
        nemFrameMat.opacity = 0.58 * cs.nemotronOp;
        nemShapeMat.opacity = 0.85 * cs.nemotronOp;
        nemWaistFillMat.opacity = 0.28 * cs.nemotronOp;
        nemTitle.material.opacity = cs.nemotronOp;
        nemSub.material.opacity = cs.nemotronOp;
        nemQuarter.material.opacity = cs.nemotronOp;
      }

      // 4. Dust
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
