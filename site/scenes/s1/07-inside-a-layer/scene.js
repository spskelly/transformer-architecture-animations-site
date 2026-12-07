// S1-07: inside one layer. Shape copied from the reference scene (scenes/s1/03-grid/scene.js):
//   - meta.js holds the beats and camera (validated by defineScene before anything is built).
//   - cues.js holds every time-shaped value and the layout as pure functions and frozen data.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE, with materials from
//     ctx.materials; if anything throws midway, what was already made is disposed and detached first.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
// The matrix slabs, the travelling pulses, the "+" glyph, the query/key/value marks, the multiply glyph,
// the neuron band and the cell-to-diagram expand are local workarounds (NEEDS-CORE.md).
import { defineScene, THEMES, makeLabel, disposeLabel, barcodePixels, arcPoints, BARCODE_W, BARCODE_H, CELL, lerp, clamp } from 'core';
import meta from './meta.js';
import {
  SLABS, SLAB_NAMES, GHOSTS, BUS, ATTN, MLP, FRAME, GRID, WRITERS, READERS, BAR_W, WIDE_W, PER_LAYER, BAND_H, BAND_Y,
  OUT_Y, OUT_H, MULT, MARK_Y, QUERY_PT, NEURON_K, DUST, BUS_PACKETS, BAR_SEED, LABEL_TEXT,
  bandLocal, activations, pointOnPolyline, outro, ghostGrid, expand, bus, barcodes, blocks, slab, feed, readerPulse, mlpPulse,
  busPacket, marks, ghostLight, arcDraw, arcAlpha, valueFlow, oChip, downChip, plus, ring, widen, narrow, multGlyph, band,
  downOut, neuronHi, labels, dustMotion, labelBoost, WIDE_LABEL_H,
} from './cues.js';

const WHO = 's1-07-inside-a-layer';
const TEXT_H = 0.36;       // body labels; the floor is 0.34 (about 12 px at 1280x720 at the widest camera)
const ARC_N = 40;
const BAND_PT = 0.034;
const HOT_N = 140;
const MATERIAL_FNS = ['points', 'edge', 'line', 'stroke', 'cellBack', 'cellBars', 'packet', 'figureFill'];

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || MATERIAL_FNS.some((f) => typeof materials[f] !== 'function')) {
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

/** Mix two RGBA byte arrays: (1 - w) a + w b. Used for the "shifted slightly" stream barcodes. */
function mixPixels(a, b, w) {
  const out = new Uint8Array(a.length);
  for (let k = 0; k < a.length; k++) out[k] = Math.round(a[k] * (1 - w) + b[k] * w);
  return out;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];                         // objects added to root, removed on dispose
  const disposers = [];
  const cleanup = () => runAll([...disposers.slice().reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const dark = theme.blending === 'additive';
    const ink = theme.ink;

    // ---- helpers: every resource is registered for disposal the moment it exists ----
    const own = (x) => { disposers.push(() => x.dispose()); return x; };
    const addRoot = (o) => { root.add(o); made.push(o); return o; };
    const tint = (mat, hex) => { mat.color.set(hex); return mat; };
    const allLabels = [];
    const label = (text, height, color, role = 'label', font = theme.fonts.label) => {
      const s = makeLabel(THREE, text, { height, color, font });
      disposers.push(() => disposeLabel(s));
      s.userData.role = role;
      s.userData.text = text;
      s.userData.baseH = height;
      s.userData.baseW = s.scale.x;
      s.renderOrder = 20;
      allLabels.push(s);
      return s;
    };
    const geo = (pts) => {
      const g = own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
      return g;
    };
    const setBlock = (o, block) => { o.traverse((c) => { c.userData.block = block; }); return o; };
    const rectSegs = (w, h, z = 0) => {
      const x = w / 2, y = h / 2;
      return [-x, -y, z, x, -y, z, x, -y, z, x, y, z, x, y, z, -x, y, z, -x, y, z, -x, -y, z];
    };
    // Rounded rectangle as line segments, starting at the top-left corner and running clockwise (for draw-on).
    const roundRectSegs = (w, h, r, z = 0) => {
      const pts = [];
      const x = w / 2 - r, y = h / 2 - r, n = 6;
      const corners = [[-x, y, Math.PI], [x, y, Math.PI / 2], [x, -y, 0], [-x, -y, -Math.PI / 2]];
      const path = [];
      for (const [cx, cy, a0] of corners) {
        for (let s = 0; s <= n; s++) {
          const a = a0 - (s / n) * (Math.PI / 2);
          path.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
      }
      path.push(path[0]);
      for (let i = 1; i < path.length; i++) pts.push(path[i - 1][0], path[i - 1][1], z, path[i][0], path[i][1], z);
      return pts;
    };
    const circleSegs = (r, n = 28, z = 0) => {
      const pts = [];
      for (let s = 0; s < n; s++) {
        const a0 = (s / n) * Math.PI * 2, a1 = ((s + 1) / n) * Math.PI * 2;
        pts.push(r * Math.cos(a0), r * Math.sin(a0), z, r * Math.cos(a1), r * Math.sin(a1), z);
      }
      return pts;
    };
    const fade = (o, a) => { o.material.opacity = clamp(a); o.visible = o.material.opacity > 0.001; };

    // Shared geometries.
    const unitPlane = own(new THREE.PlaneGeometry(1, 1));
    const unitRect = geo(rectSegs(1, 1));
    const triUp = geo([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0]);

    // A radial glow (dark) or a crisp dot (light) for travelling packets, computed, no canvas.
    const GS = 32;
    const gpx = new Uint8Array(GS * GS * 4);
    const crisp = theme.strokes.packet === 'dot';
    for (let j = 0; j < GS; j++) {
      for (let i = 0; i < GS; i++) {
        const d = Math.hypot(i - (GS - 1) / 2, j - (GS - 1) / 2) / (GS / 2);
        const a = crisp ? clamp((0.62 - d) / 0.08) : clamp(1 - d) ** 2.2;
        const k = (j * GS + i) * 4;
        gpx[k] = 255; gpx[k + 1] = 255; gpx[k + 2] = 255; gpx[k + 3] = Math.round(a * 255);
      }
    }
    const glowTex = own(new THREE.DataTexture(gpx, GS, GS, THREE.RGBAFormat, THREE.UnsignedByteType));
    glowTex.magFilter = THREE.LinearFilter;
    glowTex.minFilter = THREE.LinearFilter;
    glowTex.needsUpdate = true;
    const packet = (hex, size, role) => {
      const s = new THREE.Sprite(tint(own(materials.packet(glowTex)), hex));
      s.scale.set(size, size, 1);
      s.userData.role = role;
      s.renderOrder = 12;
      return s;
    };

    // ---- background dust (rng is the only randomness) ----
    const r = rng(DUST.seed);
    const dpos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      dpos[k * 3] = (r() - 0.5) * DUST.spread[0];
      dpos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      dpos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = own(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dustMat = own(materials.points());
    const dust = addRoot(new THREE.Points(dustGeo, dustMat));
    dust.userData.role = 'dust';

    // ---- the ghost of the standard grid far behind, and the cell that opens ----
    const gcol = (i) => GRID.cx + (i - (GRID.cols - 1) / 2) * GRID.sx;
    const grow = (j) => GRID.cy + (j - (GRID.rows - 1) / 2) * GRID.sy;
    const gpts = [];
    for (let i = 0; i < GRID.cols; i++) {
      for (let j = 0; j < GRID.rows; j++) {
        const seg8 = rectSegs(CELL.w, CELL.h);
        for (let k = 0; k < seg8.length; k += 3) gpts.push(seg8[k] + gcol(i), seg8[k + 1] + grow(j), GRID.z);
      }
    }
    const ghostGridLines = addRoot(new THREE.LineSegments(geo(gpts), tint(own(materials.edge()), theme.dim)));
    ghostGridLines.userData.role = 'ghostGrid';
    const hiX = gcol(GRID.hiCol), hiY = grow(GRID.hiRow);
    const hiCell = addRoot(new THREE.Group());
    hiCell.position.set(hiX, hiY, GRID.z + 0.02);
    hiCell.userData.role = 'hiCell';
    const hiFill = new THREE.Mesh(unitPlane, own(materials.stroke('flow')));
    hiFill.scale.set(CELL.w, CELL.h, 1);
    const hiEdge = new THREE.LineSegments(unitRect, own(materials.line('flow')));
    hiEdge.scale.set(CELL.w, CELL.h, 1);
    hiCell.add(hiFill, hiEdge);

    // The camera-facing copy of that cell, which grows into the diagram's frame.
    const frame = addRoot(new THREE.Group());
    frame.userData.role = 'frame';
    const frameFill = new THREE.Mesh(unitPlane, own(materials.cellBack()));
    frameFill.position.z = -0.3;
    const frameEdge = new THREE.LineSegments(unitRect, tint(own(materials.edge()), theme.flow));
    frame.add(frameFill, frameEdge);

    // ---- block outlines and titles ----
    const blockBox = (b, name) => {
      const g = new THREE.Group();
      g.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, -0.2);
      g.userData.role = `block:${name}`;
      const w = b.x1 - b.x0, h = b.y1 - b.y0;
      const line = new THREE.LineSegments(geo(roundRectSegs(w, h, 0.28)), tint(own(materials.edge()), theme.dim));
      const fill = new THREE.Mesh(unitPlane, own(materials.cellBack()));
      fill.scale.set(w, h, 1);
      fill.position.z = -0.05;
      g.add(fill, line);
      addRoot(g);
      return { g, line, fill, segs: line.geometry.getAttribute('position').count };
    };
    const attnBox = blockBox(ATTN, 'attention');
    const mlpBox = setBlockRet(blockBox(MLP, 'mlp'));
    function setBlockRet(b) { setBlock(b.g, 'mlp'); return b; }
    const attnTitle = addRoot(label(LABEL_TEXT.attention, 0.44, theme.attention));
    attnTitle.position.set(ATTN.x1 - 0.3 - attnTitle.scale.x / 2, ATTN.y1 - 0.36, 0);
    const mlpTitle = setBlock(addRoot(label(LABEL_TEXT.mlp, 0.44, theme.flow)), 'mlp');
    mlpTitle.position.set(MLP.x1 - 0.3 - mlpTitle.scale.x / 2, MLP.y1 - 0.36, 0);

    // ---- the residual bus and its three stream barcodes ----
    const busLen = BUS.y1 - BUS.y0;
    const busLine = addRoot(new THREE.Mesh(unitPlane, own(materials.stroke('flow'))));
    busLine.userData.role = 'bus';
    const busGlow = addRoot(new THREE.Mesh(unitPlane, own(materials.stroke('flow'))));
    busGlow.userData.role = 'busGlow';

    const alphaFloor = theme.cell.barAlpha;
    const pA = barcodePixels(BAR_SEED, { alphaFloor });
    const pB = mixPixels(pA, barcodePixels(BAR_SEED + 1, { alphaFloor }), 0.3);
    const pC = mixPixels(pB, barcodePixels(BAR_SEED + 2, { alphaFloor }), 0.3);
    const pOut = barcodePixels(BAR_SEED + 3, { alphaFloor });
    const barTexture = (px) => {
      const map = own(new THREE.DataTexture(px, BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType));
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearFilter;
      map.generateMipmaps = false;
      map.needsUpdate = true;
      return map;
    };
    const barFace = (px) => {
      const m = own(materials.cellBars(barTexture(px)));
      m.color.set(theme.bars);
      if (dark) m.color.multiplyScalar(1.5);
      else m.color.lerp(new THREE.Color(theme.flow), 0.35);
      return m;
    };
    const FACE_H = CELL.h * 0.78;
    const makeBar = (pxFrom, pxTo, y, role) => {
      const g = new THREE.Group();
      g.userData.role = role;
      g.position.set(BUS.x, y, 0.06);
      const back = new THREE.Mesh(unitPlane, own(materials.cellBack()));
      back.scale.set(BAR_W, CELL.h, 1);
      const faceA = new THREE.Mesh(unitPlane, barFace(pxFrom));
      faceA.scale.set(BAR_W * 0.92, FACE_H, 1);
      faceA.position.z = 0.01;
      g.add(back, faceA);
      let faceB = null;
      if (pxTo) {
        faceB = new THREE.Mesh(unitPlane, barFace(pxTo));
        faceB.scale.set(BAR_W * 0.92, FACE_H, 1);
        faceB.position.z = 0.012;
        g.add(faceB);
      }
      addRoot(g);
      return { g, back, faceA, faceB };
    };
    const inBar = makeBar(pA, null, BUS.y0, 'inputBar');
    const midBar = makeBar(pA, pB, BUS.midY, 'midBar');
    const outBar = makeBar(pB, pC, BUS.y1, 'outputBar');
    const lblIn = addRoot(label(LABEL_TEXT.w2560, TEXT_H, ink));
    lblIn.userData.leftEdge = BUS.x + BAR_W / 2 + 0.18;   // keeps its left edge when the beat 01 boost grows it
    lblIn.position.set(lblIn.userData.leftEdge + lblIn.scale.x / 2, BUS.y0, 0.06);

    const busPackets = [];
    for (let k = 0; k < BUS_PACKETS; k++) busPackets.push(addRoot(packet(theme.flow, 0.36, 'busPacket')));

    // ---- matrix slabs ----
    const slabs = {};
    for (const name of SLAB_NAMES) {
      const s = SLABS[name];
      const kind = s.block === 'attention' ? 'attention' : 'flow';
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      g.userData.role = `slab:${name}`;
      const body = new THREE.Group();          // scaled to the slab's width and height (widen and narrow scale x)
      const back = new THREE.Mesh(unitPlane, own(materials.stroke(kind)));
      back.position.set(0.035, -0.05, -0.14);
      const fill = new THREE.Mesh(unitPlane, own(materials.stroke(kind)));
      const edge = new THREE.LineSegments(unitRect, own(materials.line(kind)));
      const nh = name === 'down_proj' ? 40 : s.w > 1.7 ? 14 : 10;
      const hp = [];
      for (let c = 1; c < nh; c++) { const x = c / nh - 0.5; hp.push(x, -0.5, 0.005, x, 0.5, 0.005); }
      const hair = new THREE.LineSegments(geo(hp), own(materials.line(kind)));
      body.add(back, fill, edge, hair);
      body.scale.set(s.w, s.h, 1);
      const halo = packet(theme[kind], 1, 'halo');
      halo.scale.set(s.w + 1.0, s.h + 1.0, 1);
      halo.position.z = -0.2;
      const name3 = label(name, TEXT_H, ink, 'label', theme.fonts.mono);
      name3.position.z = 0.05;
      g.add(halo, body, name3);
      g.userData.fill = fill;
      addRoot(g);
      if (s.block === 'mlp') setBlock(g, 'mlp');
      slabs[name] = { g, body, back, fill, edge, hair, halo, name: name3, kind, i: SLAB_NAMES.indexOf(name) };
    }

    // ---- attention: readers, marks, ghost columns, arcs, value chips, the mixed value ----
    const readY = READERS[0].y;
    const wTop = SLABS.W_q.y - SLABS.W_q.h / 2;
    const attnFeedPts = [BUS.x, readY, 0.02, SLABS.W_v.x, readY, 0.02];
    const arrowPts = [];
    for (const n of ['W_q', 'W_k', 'W_v']) {
      attnFeedPts.push(SLABS[n].x, readY, 0.02, SLABS[n].x, wTop - 0.08, 0.02);
      arrowPts.push(SLABS[n].x - 0.09, wTop - 0.17, 0.02, SLABS[n].x + 0.09, wTop - 0.17, 0.02, SLABS[n].x, wTop - 0.03, 0.02);
    }
    const attnFeed = addRoot(new THREE.LineSegments(geo(attnFeedPts), own(materials.line('flow'))));
    attnFeed.userData.role = 'reader';
    const attnArrows = addRoot(new THREE.Mesh(geo(arrowPts), own(materials.stroke('flow'))));
    attnArrows.userData.role = 'readerArrow';
    const readerPaths = ['W_q', 'W_k', 'W_v'].map((n) => [[BUS.x, readY, 0.04], [SLABS[n].x, readY, 0.04], [SLABS[n].x, wTop, 0.04]]);
    const readerDots = readerPaths.map(() => addRoot(packet(theme.flow, 0.42, 'pulse')));

    const markMesh = (g, kind) => {
      const m = new THREE.Mesh(g, own(materials.stroke(kind)));
      m.renderOrder = 8;
      return m;
    };
    const qMark = addRoot(markMesh(triUp, 'attention'));
    qMark.userData.role = 'queryMark';
    const kMark = addRoot(markMesh(unitPlane, 'attention'));
    kMark.userData.role = 'keyMark';
    const vMark = addRoot(markMesh(unitPlane, 'attention'));
    vMark.userData.role = 'valueMark';
    vMark.rotation.z = Math.PI / 4;

    const ghosts = GHOSTS.map((gh) => {
      const g = new THREE.Group();
      g.position.set(gh.x, gh.y, 0);
      g.userData.role = 'ghostCol';
      const edge = new THREE.LineSegments(unitRect, tint(own(materials.edge()), theme.dim));
      edge.scale.set(gh.w, gh.h, 1);
      const lit = new THREE.LineSegments(unitRect, own(materials.line('attention')));
      lit.scale.set(gh.w, gh.h, 1);
      const key = markMesh(unitPlane, 'attention');
      key.scale.set(gh.w * 0.62, 0.13, 1);
      key.position.set(0, 0.3, 0.02);
      const val = markMesh(unitPlane, 'attention');
      val.scale.set(0.13, 0.13, 1);
      val.rotation.z = Math.PI / 4;
      val.position.set(0, -0.18, 0.02);
      g.add(edge, lit, key, val);
      addRoot(g);
      return { g, edge, lit, key, val, keyPt: [gh.x, gh.y + 0.3, 0.05], valPt: [gh.x, gh.y - 0.18, 0.05] };
    });
    const lblOther = addRoot(label(LABEL_TEXT.otherCols, TEXT_H, theme.dim));
    lblOther.position.set(GHOSTS.length ? (GHOSTS[0].x + GHOSTS.at(-1).x) / 2 : -3, -1.72, 0);

    const arcs = ghosts.map((gh) => {
      const pts = arcPoints(QUERY_PT, gh.keyPt, { n: ARC_N, lift: 0.42, zLift: 0.5 });
      const line = addRoot(new THREE.Line(geo(pts.flat()), own(materials.line('attention'))));
      line.userData.role = 'arc';
      const back = [gh.valPt, ...pts.slice().reverse()];
      const chip = addRoot(markMesh(unitPlane, 'attention'));
      chip.userData.role = 'valueChip';
      chip.rotation.z = Math.PI / 4;
      chip.scale.set(0.15, 0.15, 1);
      return { line, back, chip };
    });

    const leg0 = [QUERY_PT, [SLABS.W_q.x, -1.9, 0.05], [SLABS.o_proj.x, -1.9, 0.05], [SLABS.o_proj.x, SLABS.o_proj.y, 0.05]];
    const oLeft = SLABS.o_proj.x - SLABS.o_proj.w / 2;
    const leg1 = [[SLABS.o_proj.x, SLABS.o_proj.y, 0.05], [oLeft - 0.1, SLABS.o_proj.y, 0.05], [BUS.x, SLABS.o_proj.y, 0.05]];
    const resultLine = addRoot(new THREE.Line(geo(leg0.slice(0, 3).concat([[SLABS.o_proj.x, SLABS.o_proj.y - SLABS.o_proj.h / 2, 0.05]]).flat()), own(materials.line('attention'))));
    resultLine.userData.role = 'resultLine';
    const mixChip = addRoot(markMesh(unitPlane, 'attention'));
    mixChip.userData.role = 'mixChip';
    mixChip.rotation.z = Math.PI / 4;
    mixChip.scale.set(0.22, 0.22, 1);
    const mixGlow = addRoot(packet(theme.attention, 0.7, 'mixGlow'));
    const cAtt = new THREE.Color(theme.attention), cFlow = new THREE.Color(theme.flow);

    // ---- writers: a solid line into the bus, an arrowhead, and a "+" on the bus ----
    const writer = (name, y, block) => {
      const line = addRoot(new THREE.Mesh(unitPlane, own(materials.stroke('flow'))));
      line.userData.role = 'writerLine';
      line.userData.writer = name;
      const head = addRoot(new THREE.Mesh(triUp, own(materials.stroke('flow'))));
      head.rotation.z = Math.PI / 2;           // points left, into the bus
      head.scale.set(0.22, 0.22, 1);
      head.position.set(BUS.x + 0.42, y, 0.03);
      head.userData.role = 'writerArrow';
      const p = addRoot(label('+', 0.62, ink, 'plus', theme.fonts.mono));
      p.userData.writer = name;
      p.position.set(BUS.x, y, 0.1);
      const pBase = p.scale.clone();
      const pring = addRoot(new THREE.LineSegments(geo(circleSegs(0.27, 28, 0.09)), tint(own(materials.edge()), ink)));
      pring.position.set(BUS.x, y, 0);
      pring.userData.role = 'plusRing';
      for (const o of [line, head, p, pring]) if (block) setBlock(o, block);
      return { line, head, p, pBase, pring, y };
    };
    const wO = writer('o_proj', WRITERS[0].y, null);
    const wD = writer('down_proj', WRITERS[1].y, 'mlp');
    const setWriterLine = (w, xRight) => {
      const x0 = BUS.x + 0.3;
      w.line.scale.set(Math.max(0.001, xRight - x0), 0.05, 1);
      w.line.position.set((xRight + x0) / 2, w.y, 0.02);
    };
    setWriterLine(wO, oLeft);

    const ringOf = (name) => {
      const s = SLABS[name];
      const line = addRoot(new THREE.LineSegments(geo(roundRectSegs(s.w + 0.44, s.h + 0.38, 0.16)), tint(own(materials.edge()), ink)));
      line.position.set(s.x, s.y, s.z + 0.08);
      line.userData.role = 'ring';
      if (s.block === 'mlp') setBlock(line, 'mlp');
      return { line, n: line.geometry.getAttribute('position').count };
    };
    const ringO = ringOf('o_proj');
    const ringD = ringOf('down_proj');
    const lblWriteO = addRoot(label(LABEL_TEXT.writes, TEXT_H, ink));
    lblWriteO.position.set((BUS.x + 0.5 + oLeft) / 2, WRITERS[0].y + 0.34, 0.05);
    const lblWriteD = setBlock(addRoot(label(LABEL_TEXT.writes, TEXT_H, ink)), 'mlp');
    lblWriteD.position.set((BUS.x + 0.5 + SLABS.down_proj.x - BAR_W / 2) / 2, WRITERS[1].y + 0.34, 0.05);

    // ---- MLP: the reader fork, pulses, outputs into the multiply, the band, down_proj's fan and output ----
    const mlpY = READERS[1].y;
    const gate = SLABS.gate_proj, up = SLABS.up_proj;
    const mlpFeedGeo = geo(new Array(18).fill(0));
    const mlpFeed = setBlock(addRoot(new THREE.LineSegments(mlpFeedGeo, own(materials.line('flow')))), 'mlp');
    mlpFeed.userData.role = 'reader';
    mlpFeed.frustumCulled = false;
    const left0 = gate.x - BAR_W / 2;
    const mlpPaths = [gate, up].map((s) => [[BUS.x, mlpY, s.z + 0.04], [left0 - 0.28, mlpY, s.z + 0.04], [left0, s.y, s.z + 0.04]]);
    const mlpDots = mlpPaths.map(() => setBlock(addRoot(packet(theme.flow, 0.42, 'pulse')), 'mlp'));

    const multRing = setBlock(addRoot(new THREE.LineSegments(geo(circleSegs(MULT.r, 28, 0)), tint(own(materials.edge()), ink))), 'mlp');
    multRing.position.set(MULT.x, MULT.y, 0);
    multRing.userData.role = 'multRing';
    const multSign = setBlock(addRoot(label('×', 0.44, ink, 'glyph', theme.fonts.mono)), 'mlp');
    multSign.position.set(MULT.x, MULT.y, 0.02);
    const multBase = multSign.scale.clone();
    const multInGeo = geo(new Array(12).fill(0));
    const multIn = setBlock(addRoot(new THREE.LineSegments(multInGeo, own(materials.line('flow')))), 'mlp');
    multIn.userData.role = 'multIn';
    multIn.frustumCulled = false;
    const bandRight = SLABS.down_proj.x + WIDE_W / 2;
    const product = setBlock(addRoot(new THREE.Line(geo([MULT.x, MULT.y + MULT.r, 0, MULT.x, BAND_Y, 0, bandRight + 0.06, BAND_Y, 0]), own(materials.line('flow')))), 'mlp');
    product.userData.role = 'product';

    // The band: 9,728 points, ordered right to left so a growing draw range reveals it from the multiply.
    const act = activations();
    const order = Array.from({ length: PER_LAYER }, (_, k) => k).sort((a, b) => bandLocal(b)[0] - bandLocal(a)[0] || a - b);
    const bpos = new Float32Array(PER_LAYER * 3);
    const bcol = new Float32Array(PER_LAYER * 3);
    const cBase = new THREE.Color(theme.dim).lerp(new THREE.Color(theme.bg), dark ? 0.55 : 0.35);
    const cHot = dark ? new THREE.Color(theme.ink) : new THREE.Color(theme.flow).lerp(new THREE.Color(theme.ink), 0.3);
    const jit = rng(DUST.seed + 5);
    order.forEach((k, n) => {
      const [x, y] = bandLocal(k);
      bpos[n * 3] = SLABS.down_proj.x + x + (jit() - 0.5) * 0.006;
      bpos[n * 3 + 1] = BAND_Y + y + (jit() - 0.5) * 0.008;
      bpos[n * 3 + 2] = 0;
      const v = act[k];
      const c = new THREE.Color().copy(cBase).lerp(cFlow, Math.min(1, v * 1.25));
      bcol[n * 3] = c.r; bcol[n * 3 + 1] = c.g; bcol[n * 3 + 2] = c.b;
    });
    const bandGeo = own(new THREE.BufferGeometry());
    bandGeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    bandGeo.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
    const bandMat = own(materials.points({ size: BAND_PT }));
    bandMat.vertexColors = true;
    bandMat.color.setRGB(1, 1, 1);
    const bandPts = setBlock(addRoot(new THREE.Points(bandGeo, bandMat)), 'mlp');
    bandPts.userData.role = 'band';
    bandPts.frustumCulled = false;
    // The brightest neurons, drawn larger, also right to left.
    const hotIdx = Array.from({ length: PER_LAYER }, (_, k) => k).sort((a, b) => act[b] - act[a] || a - b).slice(0, HOT_N)
      .sort((a, b) => bandLocal(b)[0] - bandLocal(a)[0] || a - b);
    const hpos = new Float32Array(HOT_N * 3), hcol = new Float32Array(HOT_N * 3);
    hotIdx.forEach((k, n) => {
      const [x, y] = bandLocal(k);
      hpos[n * 3] = SLABS.down_proj.x + x; hpos[n * 3 + 1] = BAND_Y + y; hpos[n * 3 + 2] = 0.01;
      const c = new THREE.Color().copy(cFlow).lerp(cHot, act[k]);
      hcol[n * 3] = c.r; hcol[n * 3 + 1] = c.g; hcol[n * 3 + 2] = c.b;
    });
    const hotX = hotIdx.map((k) => SLABS.down_proj.x + bandLocal(k)[0]);
    const hotGeo = own(new THREE.BufferGeometry());
    hotGeo.setAttribute('position', new THREE.BufferAttribute(hpos, 3));
    hotGeo.setAttribute('color', new THREE.BufferAttribute(hcol, 3));
    const hotMat = own(materials.points({ size: BAND_PT * 2.4 }));
    hotMat.vertexColors = true;
    hotMat.color.setRGB(1, 1, 1);
    const hotPts = setBlock(addRoot(new THREE.Points(hotGeo, hotMat)), 'mlp');
    hotPts.userData.role = 'bandHot';
    hotPts.frustumCulled = false;
    const surge = setBlock(addRoot(new THREE.Mesh(unitPlane, own(materials.stroke('flow')))), 'mlp');
    surge.userData.role = 'surge';
    surge.scale.set(WIDE_W, 0.08, 1);

    const down = SLABS.down_proj;
    const dTop = down.y + down.h / 2, oBot = OUT_Y - OUT_H / 2;
    const fanGeo = own(new THREE.BufferGeometry());
    fanGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
    const fan = setBlock(addRoot(new THREE.Mesh(fanGeo, own(materials.stroke('flow')))), 'mlp');
    fan.userData.role = 'fan';
    fan.frustumCulled = false;
    const fanEdgeGeo = geo(new Array(12).fill(0));
    const fanEdge = setBlock(addRoot(new THREE.LineSegments(fanEdgeGeo, own(materials.line('flow')))), 'mlp');
    fanEdge.userData.role = 'fanEdge';
    fanEdge.frustumCulled = false;
    const outG = setBlock(addRoot(new THREE.Group()), 'mlp');
    outG.userData.role = 'downOut';
    outG.position.set(down.x, OUT_Y, 0.02);
    const outBack = new THREE.Mesh(unitPlane, own(materials.cellBack()));
    const outFace = new THREE.Mesh(unitPlane, barFace(pOut));
    outFace.position.z = 0.01;
    outG.add(outBack, outFace);
    const downDot = setBlock(addRoot(packet(theme.flow, 0.5, 'pulse')), 'mlp');
    const downPath = [[down.x - BAR_W / 2, OUT_Y, 0.05], [BUS.x, OUT_Y, 0.05]];

    // Width labels.
    const lbl9728 = setBlock(addRoot(label(LABEL_TEXT.w9728, TEXT_H, ink)), 'mlp');
    lbl9728.position.set(up.x, up.y - up.h / 2 - 0.3, up.z);
    const lblNeurons = setBlock(addRoot(label(LABEL_TEXT.neurons, TEXT_H, ink)), 'mlp');
    lblNeurons.position.set(down.x - WIDE_W / 2 - 0.2 - lblNeurons.scale.x / 2, BAND_Y + 0.02, 0);
    const lblIllus = setBlock(addRoot(label(LABEL_TEXT.illus, TEXT_H, ink)), 'mlp');   // ink, not dim: dim was unreadable in dark
    lblIllus.position.set(down.x, BAND_Y - BAND_H / 2 - 0.22, 0);
    const lblOut = setBlock(addRoot(label(LABEL_TEXT.w2560, TEXT_H, ink)), 'mlp');
    lblOut.position.set(down.x + BAR_W / 2 + 0.22 + lblOut.scale.x / 2, OUT_Y + 0.04, 0.05);

    // Beat 5: the traced neuron and its column of down_proj.
    const nx = down.x + bandLocal(NEURON_K)[0], ny = BAND_Y + bandLocal(NEURON_K)[1];
    const nRing = setBlock(addRoot(new THREE.LineSegments(geo(circleSegs(0.1, 20, 0.04)), tint(own(materials.edge()), ink))), 'mlp');
    nRing.position.set(nx, ny, 0);
    nRing.userData.role = 'neuronRing';
    const nDot = setBlock(addRoot(packet(dark ? theme.ink : theme.flow, 0.3, 'neuronDot')), 'mlp');
    nDot.position.set(nx, ny, 0.05);
    const nLink = setBlock(addRoot(new THREE.LineSegments(geo([nx, ny + 0.1, 0.04, nx, down.y - down.h / 2, 0.04]), tint(own(materials.edge()), ink))), 'mlp');
    nLink.userData.role = 'neuronLink';
    const strip = setBlock(addRoot(new THREE.Mesh(unitPlane, own(materials.figureFill('ink')))), 'mlp');
    strip.userData.role = 'neuronColumn';
    strip.position.set(nx, down.y, down.z + 0.06);
    strip.renderOrder = 9;
    const stripFan = setBlock(addRoot(new THREE.LineSegments(geo([nx, dTop, 0.06, down.x - BAR_W / 2, oBot, 0.06, nx, dTop, 0.06, down.x + BAR_W / 2, oBot, 0.06]), tint(own(materials.edge()), ink))), 'mlp');
    stripFan.userData.role = 'neuronFan';
    const lblCol1 = setBlock(addRoot(label(LABEL_TEXT.col1, TEXT_H, ink)), 'mlp');
    const lblCol2 = setBlock(addRoot(label(LABEL_TEXT.col2, TEXT_H, ink)), 'mlp');
    const colX0 = down.x + WIDE_W / 2 + 0.42;
    lblCol1.position.set(colX0 + lblCol1.scale.x / 2, down.y + 0.22, 0.05);
    lblCol2.position.set(colX0 + lblCol2.scale.x / 2, down.y - 0.2, 0.05);

    // ---- per-frame state ----
    function updateSlab(t, name, width) {
      const s = slabs[name];
      const { presence, lit } = slab(t, name);
      const breathe = 1 + 0.07 * lit * Math.sin(t * 2.3 + s.i * 1.3);
      s.body.scale.x = width;
      s.halo.scale.x = width + 1.0;
      fade(s.fill, presence * (dark ? 0.1 + 0.15 * lit : 0.1 + 0.2 * lit) * breathe);
      fade(s.back, presence * (dark ? 0.05 + 0.06 * lit : 0.06 + 0.1 * lit));
      fade(s.edge, presence * (0.5 + 0.5 * lit));
      fade(s.hair, presence * (dark ? 0.12 + 0.14 * lit : 0.14 + 0.16 * lit));
      fade(s.halo, dark ? presence * lit * 0.2 * breathe : 0);
      fade(s.name, presence * (0.72 + 0.28 * lit));
      return { presence, lit };
    }
    const place = (o, p) => o.position.set(p[0], p[1], p[2]);

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const o = outro(t);
      // Beat 01 is the widest shot: labels are drawn at least WIDE_LABEL_H tall there, then ease to their own heights.
      const boost = labelBoost(t);
      for (const l of allLabels) {
        const h = lerp(l.userData.baseH, Math.max(l.userData.baseH, WIDE_LABEL_H), boost);
        const k = h / l.userData.baseH;
        l.scale.set(l.userData.baseW * k, h, 1);
        if (l.userData.leftEdge !== undefined) l.position.x = l.userData.leftEdge + l.scale.x / 2;
      }
      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
      dustMat.opacity = theme.dust.opacity * o;

      // Beat 1: the grid, the opening cell, the frame.
      const gg = ghostGrid(t);
      fade(ghostGridLines, gg.grid * (dark ? 0.5 : 0.45));
      fade(hiFill, gg.cell * (dark ? 0.4 : 0.22));
      fade(hiEdge, gg.cell);
      const ex = expand(t);
      frame.position.set(lerp(hiX, FRAME.cx, ex.u), lerp(hiY, FRAME.cy, ex.u), lerp(GRID.z + 0.05, -0.5, ex.u));
      frame.scale.set(lerp(CELL.w, FRAME.w, ex.u), lerp(CELL.h, FRAME.h, ex.u), 1);
      fade(frameEdge, ex.frame * (dark ? 0.8 : 0.6));
      fade(frameFill, ex.fill * (dark ? 0.5 : 0.6));

      const bl = blocks(t);
      for (const [b, a] of [[attnBox, bl.attn], [mlpBox, bl.mlp]]) {
        const n = Math.floor((b.segs / 2) * a) * 2;
        b.line.geometry.setDrawRange(0, n);
        fade(b.line, a > 0 ? 0.85 : 0);
        fade(b.fill, a * (dark ? 0.12 : 0.3));
      }
      fade(attnTitle, bl.attnTitle);
      fade(mlpTitle, bl.mlpTitle);

      const bu = bus(t);
      const len = Math.max(0.001, busLen * bu.draw);
      busLine.scale.set(BUS.w, len, 1);
      busLine.position.set(BUS.x, BUS.y0 + len / 2, 0);
      busGlow.scale.set(BUS.w * 3.5, len, 1);
      busGlow.position.set(BUS.x, BUS.y0 + len / 2, -0.02);
      fade(busLine, bu.a * (bu.draw > 0 ? 1 : 0));
      fade(busGlow, bu.a * (bu.draw > 0 ? (dark ? 0.12 : 0) : 0));
      for (let k = 0; k < BUS_PACKETS; k++) {
        const p = busPacket(t, k);
        busPackets[k].position.set(BUS.x, BUS.y0 + busLen * p.u, 0.08);
        fade(busPackets[k], p.a * (dark ? 0.8 : 0.55));
      }
      const bc = barcodes(t);
      const barAlpha = (b, a, shift) => {
        fade(b.back, a * (dark ? 0.45 : 0.85));
        fade(b.faceA, a * 0.95 * (b.faceB ? 1 - shift : 1));
        if (b.faceB) fade(b.faceB, a * 0.95 * shift);
        b.g.visible = a > 0;
      };
      barAlpha(inBar, bc.inA, 0);
      barAlpha(midBar, bc.midA, bc.midShift);
      barAlpha(outBar, bc.outA, bc.outShift);
      // The barcode above each join nudges as the write lands ("shifts slightly").
      midBar.g.position.x = BUS.x + 0.05 * Math.sin(Math.PI * bc.midShift);
      outBar.g.position.x = BUS.x + 0.05 * Math.sin(Math.PI * bc.outShift);

      const lb = labels(t);
      fade(lblIn, lb.w2560In);

      // Attention slabs and readers.
      for (const n of ['W_q', 'W_k', 'W_v', 'o_proj']) updateSlab(t, n, SLABS[n].w);
      const fa = feed(t, 'attn');
      fade(attnFeed, fa * (dark ? 0.75 : 0.7));
      fade(attnArrows, fa * 0.8);
      readerPaths.forEach((path, k) => {
        const p = readerPulse(t, k);
        place(readerDots[k], pointOnPolyline(path, p.u));
        fade(readerDots[k], p.a);
      });
      const mk = marks(t);
      qMark.scale.set(0.3 * mk.q + 0.001, 0.26 * mk.q + 0.001, 1);
      qMark.position.set(SLABS.W_q.x, lerp(wTop, MARK_Y, mk.q), 0.05);
      kMark.scale.set(0.3 * mk.k + 0.001, 0.15 * mk.k + 0.001, 1);
      kMark.position.set(SLABS.W_k.x, lerp(wTop, MARK_Y, mk.k), 0.05);
      vMark.scale.set(0.17 * mk.v + 0.001, 0.17 * mk.v + 0.001, 1);
      vMark.position.set(SLABS.W_v.x, lerp(wTop, MARK_Y, mk.v), 0.05);
      fade(qMark, mk.q);
      fade(kMark, mk.k);
      fade(vMark, mk.v);

      const gl = ghostLight(t);
      const gp = slab(t, 'W_q').presence;
      for (const gh of ghosts) {
        fade(gh.edge, gp * (dark ? 0.55 : 0.6) * (1 - gl));
        fade(gh.lit, gl);
        fade(gh.key, gl * 0.95);
      }
      fade(lblOther, lb.otherCols);
      const aa = arcAlpha(t);
      arcs.forEach((a, i) => {
        const dr = arcDraw(t, i, arcs.length);
        a.line.geometry.setDrawRange(0, Math.round(ARC_N * dr));
        fade(a.line, dr > 0 ? aa * theme.strokes.arc : 0);
        const vf = valueFlow(t, i, arcs.length);
        place(a.chip, pointOnPolyline(a.back, vf.u));
        fade(a.chip, vf.a);
        // The ghost's own value sits under the moving chip until it leaves.
        fade(ghosts[i].val, 0);
      });

      // Beat 3: the mixed value through o_proj, into the bus.
      const oc = oChip(t);
      const op = slab(t, 'o_proj');
      fade(resultLine, Math.max(oc.a * (oc.leg === 0 ? 1 : 0.5), 0.35 * op.lit) * op.presence * (dark ? 0.8 : 0.9));
      const mp = pointOnPolyline(oc.leg === 0 ? leg0 : leg1, oc.u);
      place(mixChip, mp);
      place(mixGlow, mp);
      mixChip.material.color.lerpColors(cAtt, cFlow, oc.leg === 1 ? Math.min(1, oc.u * 3) : 0);
      mixGlow.material.color.copy(mixChip.material.color);
      fade(mixChip, oc.a);
      fade(mixGlow, oc.a * (dark ? 0.75 : 0.5));
      const writerAlpha = (w, name, p) => {
        const pl = plus(t, name);
        fade(w.line, Math.max(0.28 * p, pl.a) * (dark ? 0.85 : 0.9));
        fade(w.head, Math.max(0.28 * p, pl.a));
        fade(w.p, pl.a);
        fade(w.pring, pl.a * 0.9);
        w.p.scale.copy(w.pBase).multiplyScalar(pl.pop);
        w.pring.scale.set(pl.pop, pl.pop, 1);
      };
      writerAlpha(wO, 'o_proj', op.presence);
      const ringAlpha = (rg, name) => {
        const ri = ring(t, name);
        rg.line.geometry.setDrawRange(0, Math.floor((rg.n / 2) * ri.draw) * 2);
        fade(rg.line, ri.draw > 0 ? ri.a : 0);
      };
      ringAlpha(ringO, 'o_proj');
      fade(lblWriteO, lb.writeO);

      // Beats 4 and 5: the MLP.
      const wv = widen(t);
      const gw = lerp(BAR_W, WIDE_W, wv);
      updateSlab(t, 'gate_proj', gw);
      updateSlab(t, 'up_proj', gw);
      const dp = updateSlab(t, 'down_proj', WIDE_W);
      const fm = feed(t, 'mlp');
      const left = gate.x - gw / 2 - 0.03;
      const fx = left - 0.28;
      const fp = mlpFeedGeo.getAttribute('position');
      fp.setXYZ(0, BUS.x, mlpY, 0.02); fp.setXYZ(1, fx, mlpY, 0.02);
      fp.setXYZ(2, fx, mlpY, 0.02); fp.setXYZ(3, left, gate.y, gate.z);
      fp.setXYZ(4, fx, mlpY, 0.02); fp.setXYZ(5, left, up.y, up.z);
      fp.needsUpdate = true;
      fade(mlpFeed, fm * (dark ? 0.75 : 0.7));
      mlpPaths.forEach((path, k) => {
        const p = mlpPulse(t, k);
        place(mlpDots[k], pointOnPolyline(path, p.u));
        fade(mlpDots[k], p.a);
      });
      const mg = multGlyph(t);
      fade(multRing, mg.a);
      fade(multSign, mg.a);
      multSign.scale.copy(multBase).multiplyScalar(mg.pop);
      multRing.scale.set(mg.pop, mg.pop, 1);
      const right = gate.x + gw / 2 + 0.03;
      const mi = multInGeo.getAttribute('position');
      mi.setXYZ(0, right, gate.y, gate.z); mi.setXYZ(1, MULT.x - MULT.r * 0.8, MULT.y + 0.12, 0);
      mi.setXYZ(2, right, up.y, up.z); mi.setXYZ(3, MULT.x - MULT.r * 0.8, MULT.y - 0.12, 0);
      mi.needsUpdate = true;
      fade(multIn, mg.a * 0.85);
      const ba = band(t);
      fade(product, mg.a * (0.5 + 0.5 * seg01(ba.reveal * 4)) * 0.9);
      bandGeo.setDrawRange(0, Math.round(PER_LAYER * ba.reveal));
      bandMat.opacity = ba.a * (dark ? 0.9 : 0.95) * (1 + 0.1 * ba.surge) / 1.1;
      bandMat.size = BAND_PT * (1 + 0.25 * ba.surge);
      bandPts.visible = ba.a > 0 && ba.reveal > 0;
      const revealX = bandRight - WIDE_W * ba.reveal;
      let hotN = 0;
      while (hotN < HOT_N && hotX[hotN] >= revealX) hotN += 1;
      hotGeo.setDrawRange(0, hotN);
      hotMat.opacity = ba.a * (0.85 + 0.15 * Math.sin(t * 2.1));
      hotMat.size = BAND_PT * 2.4 * (1 + 0.3 * ba.surge);
      hotPts.visible = hotMat.opacity > 0 && hotN > 0;
      surge.position.set(down.x, lerp(BAND_Y + BAND_H / 2, down.y - down.h / 2, seg01(ba.surge > 0 ? (t - 37.2) / 1.1 : 0)), 0.02);
      fade(surge, ba.surge * (dark ? 0.5 : 0.35));

      const nr = narrow(t);
      const hw = lerp(WIDE_W / 2, BAR_W / 2, nr);
      const fq = fanGeo.getAttribute('position');
      const bl0 = down.x - WIDE_W / 2, br0 = down.x + WIDE_W / 2, tl = down.x - hw, tr = down.x + hw;
      fq.setXYZ(0, bl0, dTop, 0); fq.setXYZ(1, br0, dTop, 0); fq.setXYZ(2, tr, oBot, 0);
      fq.setXYZ(3, bl0, dTop, 0); fq.setXYZ(4, tr, oBot, 0); fq.setXYZ(5, tl, oBot, 0);
      fq.needsUpdate = true;
      const fe = fanEdgeGeo.getAttribute('position');
      fe.setXYZ(0, bl0, dTop, 0.01); fe.setXYZ(1, tl, oBot, 0.01); fe.setXYZ(2, br0, dTop, 0.01); fe.setXYZ(3, tr, oBot, 0.01);
      fe.needsUpdate = true;
      const dov = downOut(t);
      fade(fan, dov.a * (dark ? 0.12 : 0.12));
      fade(fanEdge, dov.a * 0.75);
      outBack.scale.set(hw * 2, OUT_H, 1);
      outFace.scale.set(hw * 2, OUT_H * 0.8, 1);
      fade(outBack, dov.a * (dark ? 0.45 : 0.85));
      fade(outFace, dov.a * 0.95);
      outG.visible = dov.a > 0;
      const dc = downChip(t);
      place(downDot, pointOnPolyline(downPath, dc.u));
      fade(downDot, dc.a);
      setWriterLine(wD, down.x - hw);
      writerAlpha(wD, 'down_proj', dp.presence);
      ringAlpha(ringD, 'down_proj');
      fade(lblWriteD, lb.writeDown);

      fade(lbl9728, lb.w9728);
      fade(lblNeurons, lb.neurons);
      fade(lblIllus, lb.illus * 0.8);
      fade(lblOut, lb.w2560Out);

      const nh = neuronHi(t);
      const g1 = seg01(nh.draw / 0.5);
      fade(nRing, nh.a);
      fade(nDot, nh.a * (0.8 + 0.2 * Math.sin(t * 3.1)));
      fade(nLink, nh.a * g1);
      strip.scale.set(0.07, Math.max(0.001, (down.h + 0.06) * g1), 1);
      fade(strip, nh.a * (g1 > 0 ? 0.92 : 0));
      fade(stripFan, nh.a * seg01((nh.draw - 0.4) / 0.4) * 0.8);
      fade(lblCol1, lb.column);
      fade(lblCol2, lb.column);
    }
    const seg01 = (x) => clamp(x);

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    // Draw the first frame so a fresh build shows the opening state (and never NaN).
    update(0);
    return { update, dispose };
  }
}

export default defineScene(meta, build);
