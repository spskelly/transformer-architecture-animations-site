// S1-09: what is stored. The grid is computed and thrown away; what persists is the KV cache, and
// sharing 8 key/value heads across 32 query heads makes it four times smaller. Storyboard: storyboard.md.
// The shape is the reference scene's (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera (defineScene validates them before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t.
//   - build(ctx) checks ctx first, then makes objects only from core factories and ctx.THREE, with
//     materials from ctx.materials. If anything throws midway, what was already made is disposed and
//     detached before the error propagates.
//   - update(t) only sets state from cues, so the same t always gives the same frame. Dynamic geometry
//     (embers, links, the stack frame, the bracket) is rewritten in full from t every frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// Local stand-ins for missing core parts (compressed columns, the K/V stack, the head diagram, bars) are
// listed in NEEDS-CORE.md.
import { defineScene, THEMES, createGrid, makeLabel, CELL, disposeLabel } from 'core';
import meta from './meta.js';
import {
  TOKENS, NX, NY, ROW_LABELS, WORLD_Y, GRID_SEED, colX, READOUT, COMPRESSED, STACK, HEADS, HEAD_READOUTS, BARS,
  compressedColumn, bandStrength, cellBuild, columnDim, cellGlow, tokenOpacity, rowLabelOpacity, gridSlide,
  scanLine, emberLife, keptFill, compressedReveal, compressedEdge, compressedLabelOpacity, readoutOpacity,
  readoutRise, sliver, cacheAlpha, cacheSlide, stackTop, stackFrameAlpha, cacheLabelOpacity, diagramAlpha,
  queryX, kvX, kvOf, queryAppear, kvAppear, linkDraw, groupPulse, titleOpacity, headRowLabelOpacity,
  headReadoutOpacity, barLength, barGrow, barLabelOpacity, barValueOpacity, bracketDraw, bracketTick,
  fourXOpacity, dustMotion,
} from './cues.js';

const WHO = 's1-09-what-is-stored';
// Colour, opacity, size and blending of the dust come from the theme (materials.points).
const DUST = { count: 420, seed: 7, spread: [44, 24, 14], z0: -10, x0: 4 };
const EMBERS = { perCell: 2, seed: 11 };
const PARK = -1e4;                         // where an ember with no life left waits, far below the frame
const ROW_TOP = NY - 1;                    // top row index, in the grid's local rows

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.stroke !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];                         // objects added to root, removed on dispose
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
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it

    // ---------- ownership helpers ----------
    const top = (o) => { root.add(o); made.push(o); return o; };
    const geo = (g) => { disposers.push(() => g.dispose()); return g; };
    const mat = (m) => { disposers.push(() => m.dispose()); return m; };
    /** A registry material recoloured to a theme role (muted parts use theme.dim). */
    const tinted = (m, color) => { m.color.set(color); return m; };
    const label = (parent, text, { height, color, role }) => {
      const s = makeLabel(THREE, text, { height, color, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.userData.role = role;
      parent.add(s);
      if (parent === root) made.push(s);
      return s;
    };
    /** A LineSegments whose positions are rewritten each frame. */
    const dynamicLines = (parent, nVerts, material, role) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nVerts * 3), 3));
      const l = new THREE.LineSegments(g, material);
      l.frustumCulled = false;
      l.userData.role = role;
      l.userData.dynamic = true;
      parent.add(l);
      return l;
    };
    const additive = theme.blending === 'additive';

    // ---------- the grid (beats 01 to 03) ----------
    const world = top(new THREE.Group());
    world.position.y = WORLD_Y;
    // Flood mode: a cell is an outline (backing + edges) and its face shows only while it glows, so
    // "computed, then gone" is build = 1 with a short glow pulse.
    const grid = createGrid({
      THREE, parent: world, materials, theme, columns: NX, rows: NY,
      tokens: [...TOKENS], rowLabels: { ...ROW_LABELS }, cellMode: 'flood', seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());
    const gridW = colX(NX - 1) - colX(0) + CELL.w;

    // Wave front: a thin bright line climbing with the computation.
    const scanMat = mat(materials.stroke('flow'));
    const scan = new THREE.Mesh(geo(new THREE.PlaneGeometry(gridW + 1.6, 0.045)), scanMat);
    scan.position.z = CELL.d / 2 + 0.06;
    world.add(scan);

    // Embers: specks shed by each cell as it fades, drifting off and gone (what is thrown away).
    const nEmb = NX * NY * EMBERS.perCell;
    const er = rng(EMBERS.seed);
    const embOff = new Float32Array(nEmb * 6);       // start offset (3) and drift (3) per speck
    for (let k = 0; k < nEmb; k++) {
      embOff[k * 6] = (er() - 0.5) * CELL.w * 0.9;
      embOff[k * 6 + 1] = (er() - 0.5) * CELL.h * 0.8;
      embOff[k * 6 + 2] = CELL.d / 2;
      embOff[k * 6 + 3] = (er() - 0.5) * 1.2;
      embOff[k * 6 + 4] = 0.35 + er() * 0.8;
      embOff[k * 6 + 5] = 0.2 + er() * 0.9;
    }
    const embGeo = geo(new THREE.BufferGeometry());
    embGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nEmb * 3), 3));
    const embers = new THREE.Points(embGeo, mat(materials.points({ size: theme.dust.size * 1.5 })));
    embers.frustumCulled = false;
    embers.userData.role = 'embers';
    embers.userData.dynamic = true;
    world.add(embers);

    // ---------- beat 02: the compressed extension, the readout ----------
    // One column strip (12 cells) at unit width, shared by every compressed column; one fill and one
    // edge material per depth band so the far columns fade.
    const strip = { pos: [], idx: [], edge: [] };
    for (let j = 0; j < NY; j++) {
      const y0 = j - CELL.h / 2, y1 = j + CELL.h / 2, b = strip.pos.length / 3;
      strip.pos.push(-0.5, y0, 0, 0.5, y0, 0, 0.5, y1, 0, -0.5, y1, 0);
      strip.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      strip.edge.push(-0.5, y0, 0, 0.5, y0, 0, 0.5, y0, 0, 0.5, y1, 0, 0.5, y1, 0, -0.5, y1, 0, -0.5, y1, 0, -0.5, y0, 0);
    }
    const fillGeo = geo(new THREE.BufferGeometry());
    fillGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(strip.pos), 3));
    fillGeo.setIndex(strip.idx);
    const edgeGeo = geo(new THREE.BufferGeometry());
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(strip.edge), 3));
    const bandFill = [], bandEdge = [];
    for (let b = 0; b < COMPRESSED.bands; b++) {
      bandFill.push(mat(materials.stroke('flow')));
      bandEdge.push(mat(materials.edge()));
    }
    const columns = [];
    for (let k = 0; k < COMPRESSED.count; k++) {
      const c = compressedColumn(k);
      const g = new THREE.Group();
      g.position.set(c.x, 0, -k * 0.12);
      g.scale.x = c.w;
      g.userData.role = 'compressed';
      g.add(new THREE.Mesh(fillGeo, bandFill[c.band]), new THREE.LineSegments(edgeGeo, bandEdge[c.band]));
      world.add(g);
      columns.push(g);
    }
    const compLabel = label(root, COMPRESSED.label, { height: 0.6, color: theme.dim, role: 'compressedLabel' });
    compLabel.position.set(19, WORLD_Y - 1.5, -2.4);
    const readout = READOUT.lines.map((text) => label(root, text, { height: READOUT.height, color: theme.ink, role: 'readout' }));

    // ---------- beat 03: the KV cache stack ----------
    const cache = top(new THREE.Group());
    cache.position.y = WORLD_Y;
    const sliverGeo = geo(new THREE.PlaneGeometry(STACK.w, STACK.h));
    const kMat = mat(materials.stroke('attention'));
    const vMat = mat(materials.stroke('attention'));
    const slivers = [];
    for (let i = 0; i < NX; i++) {
      for (let j = 1; j < NY; j++) {               // layers only: the embedding row makes no keys or values
        for (const kind of ['K', 'V']) {
          const m = new THREE.Mesh(sliverGeo, kind === 'K' ? kMat : vMat);
          m.userData = { role: 'sliver', col: i, row: j, kind };
          cache.add(m);
          slivers.push(m);
        }
      }
    }
    const frameMat = mat(materials.line('attention'));
    const frame = dynamicLines(cache, 8, frameMat, 'stackFrame');
    const kLabel = label(cache, 'K', { height: 0.5, color: theme.attention, role: 'cacheLabel' });
    const vLabel = label(cache, 'V', { height: 0.5, color: theme.attention, role: 'cacheLabel' });
    const cacheTitle = label(cache, 'KV cache', { height: 0.62, color: theme.attention, role: 'cacheLabel' });
    kLabel.position.set(colX(NX - 1) + 1.6, ROW_TOP + STACK.dy + 0.12, STACK.z);
    vLabel.position.set(colX(NX - 1) + 1.6, ROW_TOP - STACK.dy - 0.12, STACK.z);
    cacheTitle.position.set(colX(0) + 0.6, ROW_TOP + 1.1, STACK.z);

    // ---------- beat 04: the head grouping ----------
    const diagram = top(new THREE.Group());
    const qGeo = geo(new THREE.PlaneGeometry(HEADS.glyph, HEADS.glyph));
    const stripGeo = geo(new THREE.PlaneGeometry(HEADS.glyph, HEADS.strip));
    const side = {
      true: { q: mat(materials.stroke('attention')), k: mat(materials.stroke('attention')), v: mat(materials.stroke('attention')) },
      false: { q: tinted(mat(materials.stroke('flow')), theme.dim), k: tinted(mat(materials.stroke('flow')), theme.dim), v: tinted(mat(materials.stroke('flow')), theme.dim) },
    };
    const qGlyphs = [], kvGlyphs = [];
    for (const shared of [true, false]) {
      for (let k = 0; k < HEADS.query; k++) {
        const m = new THREE.Mesh(qGeo, side[shared].q);
        m.position.set(queryX(k, shared), HEADS.qY, 0);
        m.userData = { role: 'queryGlyph', k, shared };
        diagram.add(m);
        qGlyphs.push(m);
      }
      for (let g = 0; g < (shared ? HEADS.kvShared : HEADS.query); g++) {
        const grp = new THREE.Group();
        grp.position.set(kvX(g, shared), HEADS.kvY, 0);
        grp.userData = { role: 'kvGlyph', g, shared };
        const kq = new THREE.Mesh(stripGeo, side[shared].k);
        const vq = new THREE.Mesh(stripGeo, side[shared].v);
        kq.position.y = HEADS.strip * 0.7;
        vq.position.y = -HEADS.strip * 0.7;
        grp.add(kq, vq);
        diagram.add(grp);
        kvGlyphs.push(grp);
      }
    }
    const linkMats = [];
    const links = [];
    for (let g = 0; g < HEADS.kvShared; g++) {
      const m = mat(materials.line('attention'));
      linkMats.push(m);
      const l = dynamicLines(diagram, HEADS.perKv * 2, m, 'links');
      l.userData.shared = true;
      l.userData.group = g;
      links.push({ l, shared: true, qs: Array.from({ length: HEADS.perKv }, (_, d) => g * HEADS.perKv + d) });
    }
    const uLinkMat = tinted(mat(materials.line('flow')), theme.dim);
    const uLinks = dynamicLines(diagram, HEADS.query * 2, uLinkMat, 'links');
    uLinks.userData.shared = false;
    links.push({ l: uLinks, shared: false, qs: Array.from({ length: HEADS.query }, (_, k) => k) });

    const sharedTitle = label(diagram, 'with sharing', { height: 0.46, color: theme.ink, role: 'headTitle' });
    const unsharedTitle = label(diagram, 'without sharing', { height: 0.46, color: theme.dim, role: 'headTitle' });
    sharedTitle.position.set(HEADS.sharedX, HEADS.titleY, 0);
    unsharedTitle.position.set(HEADS.unsharedX, HEADS.titleY, 0);
    const rowQ = label(diagram, 'query', { height: 0.34, color: theme.dim, role: 'headRow' });
    const rowKV = label(diagram, 'KV', { height: 0.34, color: theme.dim, role: 'headRow' });
    const rightEdge = queryX(0, false) - 0.45;
    rowQ.position.set(rightEdge - rowQ.scale.x / 2, HEADS.qY, 0);
    rowKV.position.set(rightEdge - rowKV.scale.x / 2, HEADS.kvY, 0);
    const sharedRead = label(diagram, HEAD_READOUTS.shared, { height: 0.5, color: theme.ink, role: 'headReadout' });
    const unsharedRead = label(diagram, HEAD_READOUTS.unshared, { height: 0.5, color: theme.ink, role: 'headReadout' });
    sharedRead.position.set(HEADS.sharedX, HEADS.readoutY, 0);
    unsharedRead.position.set(HEADS.unsharedX, HEADS.readoutY, 0);

    // ---------- beat 05: the bars ----------
    const bars = top(new THREE.Group());
    const barGeo = geo(new THREE.PlaneGeometry(1, BARS.h));
    const sBar = new THREE.Mesh(barGeo, mat(materials.stroke('attention')));
    const uBar = new THREE.Mesh(barGeo, tinted(mat(materials.stroke('flow')), theme.dim));
    sBar.userData = { role: 'bar', which: 'shared' };
    uBar.userData = { role: 'bar', which: 'unshared' };
    sBar.position.y = BARS.shared.y;
    uBar.position.y = BARS.unshared.y;
    bars.add(sBar, uBar);
    const axisMat = tinted(mat(materials.line('flow')), theme.ink);
    const axisGeo = geo(new THREE.BufferGeometry());
    axisGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      BARS.x0, BARS.unshared.y - BARS.h, 0, BARS.x0, BARS.shared.y + BARS.h, 0,
    ]), 3));
    const axis = new THREE.LineSegments(axisGeo, axisMat);
    axis.userData.role = 'axis';
    bars.add(axis);
    const bracketMat = tinted(mat(materials.line('flow')), theme.dim);
    const bracket = dynamicLines(bars, 2 + (BARS.ratio + 1) * 2, bracketMat, 'bracket');
    const leftAt = (s, xr, y) => s.position.set(xr - s.scale.x / 2, y, 0);
    const rightOf = (s, xl, y) => s.position.set(xl + s.scale.x / 2, y, 0);
    const catS = label(bars, BARS.shared.label, { height: 0.5, color: theme.ink, role: 'barLabel' });
    const catU = label(bars, BARS.unshared.label, { height: 0.5, color: theme.ink, role: 'barLabel' });
    leftAt(catS, BARS.x0 - 0.35, BARS.shared.y);
    leftAt(catU, BARS.x0 - 0.35, BARS.unshared.y);
    const zero = label(bars, '0', { height: 0.4, color: theme.dim, role: 'barLabel' });
    zero.position.set(BARS.x0, BARS.unshared.y - BARS.h - 0.35, 0);
    const valS = label(bars, BARS.shared.text, { height: 0.5, color: theme.ink, role: 'barValue' });
    const valU = label(bars, BARS.unshared.text, { height: 0.5, color: theme.ink, role: 'barValue' });
    rightOf(valS, BARS.x0 + barLength(BARS.shared.value) + 0.35, BARS.shared.y);
    rightOf(valU, BARS.x0 + barLength(BARS.unshared.value) + 0.35, BARS.unshared.y);
    const fourX = label(bars, '4x', { height: 0.5, color: theme.dim, role: 'barValue' });
    rightOf(fourX, BARS.x0 + barLength(BARS.unshared.value) + 0.35, BARS.bracketY);

    // ---------- background dust ----------
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = DUST.x0 + (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    disposers.push(() => dustGeo.dispose());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = top(new THREE.Points(dustGeo, mat(materials.points())));
    dust.userData.role = 'dust';

    // ---------- per-frame state ----------
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      tokenOpacity: (i) => tokenOpacity(now, i),
      rowLabelOpacity: () => rowLabelOpacity(now),
    };
    const fillK = additive ? 1.0 : 0.85;
    const edgeK = theme.cell.edge[0] * (additive ? 1.2 : 0.7);
    const shown = (o, s) => { o.visible = s > 0.001; o.scale.setScalar(Math.max(s, 1e-4)); };
    const setLine = (arr, n, a, b) => { arr.set(a, n * 6); arr.set(b, n * 6 + 3); };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;

      // Grid, wave front, embers.
      const gs = gridSlide(t);
      world.position.x = gs.x;
      world.position.z = gs.z;
      grid.update(t, state);
      const sc = scanLine(t);
      scan.position.y = sc.y;
      scanMat.opacity = 0.85 * sc.alpha;
      scan.visible = sc.alpha > 0;
      const ep = embGeo.getAttribute('position');
      for (let i = 0; i < NX; i++) {
        for (let j = 0; j < NY; j++) {
          const life = emberLife(t, i, j);
          for (let s = 0; s < EMBERS.perCell; s++) {
            const k = (i * NY + j) * EMBERS.perCell + s;
            if (life < 0) { ep.setXYZ(k, 0, PARK, 0); continue; }
            const u = 1 - (1 - life) ** 2;
            ep.setXYZ(k,
              colX(i) + embOff[k * 6] + embOff[k * 6 + 3] * u,
              j + embOff[k * 6 + 1] + embOff[k * 6 + 4] * u,
              embOff[k * 6 + 2] + embOff[k * 6 + 5] * u);
          }
        }
      }
      ep.needsUpdate = true;

      // Beat 02.
      const fill = keptFill(t), edgeA = compressedEdge(t);
      for (let b = 0; b < COMPRESSED.bands; b++) {
        bandFill[b].opacity = Math.min(1, fill * fillK * bandStrength(b));
        bandEdge[b].opacity = Math.min(1, edgeA * edgeK * bandStrength(b));
      }
      columns.forEach((g, k) => {
        const rv = compressedReveal(t, k);
        g.visible = rv > 0.001;
        g.scale.y = Math.max(rv, 1e-4);
      });
      compLabel.material.opacity = compressedLabelOpacity(t);
      readout.forEach((s, n) => {
        s.material.opacity = readoutOpacity(t, n);
        s.position.set(READOUT.x, READOUT.y[n] - readoutRise(t, n), 0);
      });

      // Beat 03.
      const ca = cacheAlpha(t);
      const cs = cacheSlide(t);
      cache.position.x = cs.x;
      cache.position.z = cs.z;
      kMat.opacity = STACK.kOpacity * ca;
      vMat.opacity = STACK.vOpacity * ca;
      for (const m of slivers) {
        const { col, row, kind } = m.userData;
        const sv = sliver(t, col, row);
        const sign = kind === 'K' ? 1 : -1;
        m.visible = sv.appear > 0.001 && ca > 0;
        m.position.set(colX(col), row + sign * STACK.dy * (0.3 + 0.7 * sv.p), -CELL.d / 2 - 0.02 + (STACK.z + CELL.d / 2 + 0.02) * sv.p);
        m.rotation.x = sign * 0.6 * (1 - sv.p) * sv.appear;
        m.scale.set(0.3 + 0.7 * sv.appear, 1, 1);
      }
      const fa = stackFrameAlpha(t);
      frameMat.opacity = (additive ? 0.45 : 0.6) * fa;
      frame.visible = fa > 0;
      const fp = frame.geometry.getAttribute('position');
      const x0 = colX(0) - 1.05, x1 = colX(NX - 1) + 1.05, y0 = 0.5, y1 = stackTop(t), z = STACK.z - 0.02;
      setLine(fp.array, 0, [x0, y0, z], [x1, y0, z]);
      setLine(fp.array, 1, [x1, y0, z], [x1, y1, z]);
      setLine(fp.array, 2, [x1, y1, z], [x0, y1, z]);
      setLine(fp.array, 3, [x0, y1, z], [x0, y0, z]);
      fp.needsUpdate = true;
      const cl = cacheLabelOpacity(t);
      kLabel.material.opacity = cl;
      vLabel.material.opacity = 0.6 * cl;
      cacheTitle.material.opacity = cl;

      // Beat 04.
      const da = diagramAlpha(t);
      for (const s of [true, false]) {
        side[s].q.opacity = (s ? 0.95 : 0.8) * da;
        side[s].k.opacity = (s ? 0.95 : 0.75) * da;
        side[s].v.opacity = (s ? 0.5 : 0.4) * da;
      }
      for (const m of qGlyphs) shown(m, queryAppear(t, m.userData.k, m.userData.shared));
      for (const g of kvGlyphs) {
        const { g: n, shared } = g.userData;
        const a = kvAppear(t, n, shared);
        shown(g, a * (shared ? 1 + 0.35 * groupPulse(t, n) : 1));
        if (a <= 0.001) g.visible = false;
      }
      for (const { l, shared, qs } of links) {
        const lp = l.geometry.getAttribute('position');
        let any = 0;
        qs.forEach((k, n) => {
          const d = linkDraw(t, k, shared);
          any = Math.max(any, d);
          const ax = queryX(k, shared), ay = HEADS.qY - HEADS.glyph / 2 - 0.04;
          const bx = kvX(kvOf(k, shared), shared), by = HEADS.kvY + HEADS.strip * 1.3 + 0.04;
          setLine(lp.array, n, [ax, ay, 0], [ax + (bx - ax) * d, ay + (by - ay) * d, 0]);
        });
        lp.needsUpdate = true;
        l.visible = any > 0 && da > 0;
      }
      // Light lines are 1 px on paper, so they need more opacity than dark's additive glow to read.
      linkMats.forEach((m, g) => { m.opacity = (additive ? theme.strokes.arc * (0.55 + 0.45 * groupPulse(t, g)) : 0.75 + 0.25 * groupPulse(t, g)) * da; });
      uLinkMat.opacity = (additive ? theme.strokes.arc * 0.55 : 0.7) * da;
      sharedTitle.material.opacity = titleOpacity(t, true);
      unsharedTitle.material.opacity = titleOpacity(t, false);
      rowQ.material.opacity = rowKV.material.opacity = headRowLabelOpacity(t);
      sharedRead.material.opacity = unsharedRead.material.opacity = headReadoutOpacity(t);

      // Beat 05.
      const gr = barGrow(t);
      for (const [b, v] of [[sBar, BARS.shared.value], [uBar, BARS.unshared.value]]) {
        const len = barLength(v) * gr;
        b.visible = len > 1e-4;
        b.scale.x = Math.max(len, 1e-4);
        b.position.x = BARS.x0 + b.scale.x / 2;
      }
      sBar.material.opacity = additive ? 0.6 : 0.9;
      uBar.material.opacity = additive ? 0.4 : 0.55;
      const bl = barLabelOpacity(t);
      axisMat.opacity = 0.7 * bl;
      catS.material.opacity = catU.material.opacity = zero.material.opacity = bl;
      valS.material.opacity = valU.material.opacity = barValueOpacity(t);
      const bd = bracketDraw(t);
      const bp = bracket.geometry.getAttribute('position');
      const step = barLength(BARS.shared.value);
      const by = BARS.bracketY;
      setLine(bp.array, 0, [BARS.x0, by, 0], [BARS.x0 + step * BARS.ratio * bd, by, 0]);
      for (let m = 0; m <= BARS.ratio; m++) {
        const h = 0.2 * bracketTick(t, m);
        setLine(bp.array, m + 1, [BARS.x0 + step * m, by - h, 0], [BARS.x0 + step * m, by + h, 0]);
      }
      bp.needsUpdate = true;
      bracketMat.opacity = 0.95 * Math.max(bd, bracketTick(t, 0));
      bracket.visible = bracketMat.opacity > 0;
      fourX.material.opacity = fourXOpacity(t);

      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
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
