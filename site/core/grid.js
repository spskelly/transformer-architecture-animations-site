// The token-by-layer grid. Ported from the approved spike (reference/spike-scene3.html, "the grid"):
// box backing, barcode face, edge lines, build rise, tint toward the attention colour by `amb`,
// brightness by `glow`. Layout and validation are pure and run in Node; createGrid needs only a
// THREE namespace (no WebGL, no canvas) unless token or row labels are asked for, and those use
// makeLabel's canvas (browser, or an injected `createCanvas` in tests).
//
// The grid is a pure function of the state handed to update(): it holds no clock and no history, so
// the same state gives the same frame whatever was rendered before. Everything time-shaped (build
// timing, pulses, dimming) is computed by the scene and passed in.
import { seededRng } from './timeline.js';
import { makeLabel, disposeLabel } from './labels.js';

/** Spike cell size: width, height, depth (world units). */
export const CELL = Object.freeze({ w: 1.8, h: 0.62, d: 0.5 });
/** Barcode texture size in pixels (spike: 128 x 32 canvas, 40 bars). */
export const BARCODE_W = 128;
export const BARCODE_H = 32;
const BARCODE_BARS = 40;

/** Safety cap: each cell is three meshes, three materials and one texture. */
export const MAX_CELLS = 4096;

const MAX_LABEL = 64;
const RISE = 0.55; // a cell not yet built sits this far below its home and rises into place
const TOKEN_LABEL = { height: 0.55, weight: 500, dy: -0.95, z: 0.3 };
const ROW_LABEL = { height: 0.42, weight: 400, gutter: 1.95, z: 0.2, opacity: 0.9 };
// An elision row label ("…", "...", "⋮": the rows that stand for many layers) is drawn this much taller,
// because the dots of a single ellipsis glyph read as a speck at row-label size (NEEDS-CORE 7, Task 14).
// Elision row labels draw 2.2x taller. Only horizontal ellipses sit on the text baseline and need the
// lift; the vertical ellipsis is already centred on its line.
const ELISION = { re: /^(?:…|\.{3}|⋮)$/u, lift: /^(?:…|\.{3})$/u, scale: 2.2 };
const MODES = ['barcode', 'outline', 'flood'];
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const isPosInt = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 1;
const isPosFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const isFin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * gridLayout({ columns, rows, spacingX = 2.2, spacingY = 1.0 }) -> { colX(i), rowY(j), width, height }
 * Columns are centred on x = 0; row 0 is at y = 0 and rows increase upward. `width` and `height` are
 * centre-to-centre extents ((columns - 1) * spacingX, (rows - 1) * spacingY), so a 1x1 grid is 0 x 0.
 * colX and rowY accept any finite number (fractional and off-grid positions are useful anchors for arcs
 * and labels); they reject NaN, Infinity and non-numbers.
 */
export function gridLayout({ columns, rows, spacingX = 2.2, spacingY = 1.0 } = {}) {
  if (!isPosInt(columns)) throw new TypeError(`gridLayout: columns must be an integer >= 1, got ${String(columns)}`);
  if (!isPosInt(rows)) throw new TypeError(`gridLayout: rows must be an integer >= 1, got ${String(rows)}`);
  if (!isPosFinite(spacingX)) throw new TypeError(`gridLayout: spacingX must be a positive finite number, got ${String(spacingX)}`);
  if (!isPosFinite(spacingY)) throw new TypeError(`gridLayout: spacingY must be a positive finite number, got ${String(spacingY)}`);
  const mid = (columns - 1) / 2;
  return {
    colX(i) {
      if (!isFin(i)) throw new TypeError(`colX: i must be a finite number, got ${String(i)}`);
      return (i - mid) * spacingX;
    },
    rowY(j) {
      if (!isFin(j)) throw new TypeError(`rowY: j must be a finite number, got ${String(j)}`);
      return j * spacingY;
    },
    width: (columns - 1) * spacingX,
    height: (rows - 1) * spacingY,
  };
}

/**
 * RGBA pixels (Uint8Array, BARCODE_W x BARCODE_H x 4) of a barcode: 40 white bars of random height and
 * alpha, standing on the bottom edge. Same bars and the same random draw order as the spike's canvas
 * version, with sub-pixel edge coverage standing in for canvas anti-aliasing. Row 0 is the TEXTURE
 * bottom (DataTexture does not flip), so the bars grow from row 1 upward. A pure function of `seed`
 * and `alphaFloor` (each bar's alpha is alphaFloor + (1 - alphaFloor) * r(); 0.35 is the spike's
 * and dark's value, light raises it so the bars print as ink rather than a faint wash).
 */
export function barcodePixels(seed, { alphaFloor = 0.35 } = {}) {
  if (!isFin(seed)) throw new TypeError(`barcodePixels: seed must be a finite number, got ${String(seed)}`);
  if (!isFin(alphaFloor) || alphaFloor < 0 || alphaFloor > 1) {
    throw new TypeError(`barcodePixels: alphaFloor must be a number in 0..1, got ${String(alphaFloor)}`);
  }
  const span = alphaFloor === 0.35 ? 0.65 : 1 - alphaFloor;
  const r = seededRng(seed + 17);
  const px = new Uint8Array(BARCODE_W * BARCODE_H * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; }
  for (let k = 0; k < BARCODE_BARS; k++) {
    const h = (0.15 + 0.85 * r()) * 28;
    const a = alphaFloor + span * r();
    const x0 = k * 3.2 + 1, x1 = x0 + 2.2;
    const y0 = 30 - h, y1 = 30; // canvas coordinates, y down
    for (let cx = Math.floor(x0); cx < Math.min(BARCODE_W, Math.ceil(x1)); cx++) {
      const covX = Math.min(x1, cx + 1) - Math.max(x0, cx);
      if (covX <= 0) continue;
      for (let cy = Math.floor(y0); cy < Math.ceil(y1); cy++) {
        const covY = Math.min(y1, cy + 1) - Math.max(y0, cy);
        if (covY <= 0) continue;
        const row = BARCODE_H - 1 - cy; // canvas y (down) -> texture row (up)
        const idx = (row * BARCODE_W + cx) * 4 + 3;
        px[idx] = Math.max(px[idx], Math.round(255 * a * covX * covY));
      }
    }
  }
  return px;
}

const THREE_NEEDS = ['Group', 'Mesh', 'BoxGeometry', 'EdgesGeometry', 'PlaneGeometry', 'LineSegments', 'DataTexture', 'Color'];

function checkArgs(o) {
  const { THREE, parent, materials, theme, columns, rows, tokens, rowLabels, cellMode, seed, createCanvas } = o;
  if (!THREE || THREE_NEEDS.some((n) => typeof THREE[n] !== 'function') || THREE.LinearFilter === undefined
    || THREE.RGBAFormat === undefined || THREE.UnsignedByteType === undefined || THREE.SRGBColorSpace === undefined) {
    throw new TypeError('createGrid: THREE namespace is required');
  }
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') {
    throw new TypeError('createGrid: parent must be an Object3D');
  }
  if (!materials || ['cellBack', 'cellBars', 'edge'].some((n) => typeof materials[n] !== 'function')) {
    throw new TypeError('createGrid: materials must come from createMaterials (cellBack, cellBars, edge)');
  }
  if (!theme || typeof theme !== 'object') throw new TypeError('createGrid: theme is required');
  for (const k of ['flow', 'attention', 'edge', 'ink', 'dim', 'cellFill', 'bars']) {
    if (typeof theme[k] !== 'string' || !HEX.test(theme[k])) throw new TypeError(`createGrid: theme.${k} must be a hex colour, got ${String(theme[k])}`);
  }
  if (theme.blending !== 'additive' && theme.blending !== 'normal') {
    throw new TypeError(`createGrid: theme.blending must be 'additive' or 'normal', got ${String(theme.blending)}`);
  }
  if (!theme.fonts || typeof theme.fonts.mono !== 'string' || theme.fonts.mono.length === 0) {
    throw new TypeError('createGrid: theme.fonts.mono is required');
  }
  if (typeof theme.fonts.label !== 'string' || theme.fonts.label.length === 0) {
    throw new TypeError('createGrid: theme.fonts.label is required');
  }
  const cl = theme.cell;
  const unit = (v) => isFin(v) && v >= 0 && v <= 1;
  if (!cl || typeof cl !== 'object' || ['back', 'edge', 'face'].some((k) => !Array.isArray(cl[k]) || cl[k].length !== 2 || !cl[k].every(unit))
    || ['gain', 'heat', 'tint'].some((k) => !isFin(cl[k]) || cl[k] < 0)
    || !unit(cl.barAlpha) || !unit(cl.edgeDim) || !isFin(cl.dimGamma) || cl.dimGamma <= 0 || cl.dimGamma > 2) {
    throw new TypeError('createGrid: theme.cell must be { back, edge, face: [base, lit] in 0..1, gain, heat, tint >= 0, barAlpha in 0..1, edgeDim in 0..1, dimGamma in (0, 2] }');
  }
  if (typeof cellMode !== 'string' || !MODES.includes(cellMode)) {
    throw new TypeError(`createGrid: cellMode must be one of ${MODES.join(', ')}, got ${JSON.stringify(cellMode)}`);
  }
  if (!isPosInt(columns) || !isPosInt(rows)) {
    throw new TypeError(`createGrid: columns and rows must be integers >= 1, got ${String(columns)} x ${String(rows)}`);
  }
  if (columns * rows > MAX_CELLS) throw new RangeError(`createGrid: ${columns} x ${rows} cells exceeds the cap of ${MAX_CELLS}`);
  if (!Number.isInteger(seed)) throw new TypeError(`createGrid: seed must be an integer, got ${String(seed)}`);
  const goodText = (s) => typeof s === 'string' && s.length >= 1 && s.length <= MAX_LABEL;
  if (tokens !== undefined) {
    if (!Array.isArray(tokens) || tokens.length !== columns) {
      throw new TypeError(`createGrid: tokens must be an array with one entry per column (${columns}), got ${Array.isArray(tokens) ? tokens.length : typeof tokens}`);
    }
    tokens.forEach((s, i) => {
      if (!goodText(s)) throw new TypeError(`createGrid: tokens[${i}] must be a string of 1 to ${MAX_LABEL} characters`);
    });
  }
  if (rowLabels !== undefined) {
    if (!rowLabels || typeof rowLabels !== 'object' || Array.isArray(rowLabels)) {
      throw new TypeError('createGrid: rowLabels must be an object keyed by row index');
    }
    for (const [k, v] of Object.entries(rowLabels)) {
      if (!/^(?:0|[1-9]\d*)$/.test(k) || Number(k) >= rows) {
        throw new RangeError(`createGrid: rowLabels key ${JSON.stringify(k)} is not a row index in 0..${rows - 1}`);
      }
      if (!goodText(v)) throw new TypeError(`createGrid: rowLabels[${k}] must be a string of 1 to ${MAX_LABEL} characters`);
    }
  }
  if (createCanvas !== undefined && typeof createCanvas !== 'function') {
    throw new TypeError('createGrid: createCanvas must be a function');
  }
}

/**
 * createGrid({ THREE, parent, materials, theme, columns, rows, tokens?, rowLabels?, cellMode, seed, createCanvas? })
 *   -> { layout, update(t, state), cellCenter(i, j), dispose() }
 *
 * cellMode: 'barcode' (backing + barcode face + edges), 'outline' (backing + edges), 'flood' (backing +
 * a full-cell face in the flow colour that shows only with glow, + edges). The grid sits at the parent's
 * origin: column centres on x = 0, row 0 on y = 0, growing upward. Shift the parent to place it.
 *
 * state = { build:(i,j)=>0..1, dim:(i)=>0..1, glow:(i,j)=>0..1, amb?:Float32Array[] (amb[i][j]), scope?:(i)=>boolean,
 *            tokenOpacity?:(i)=>0..1, rowLabelOpacity?:(j)=>0..1 }
 *   build  rise-in progress of a cell; the cell is hidden at <= 0.001
 *   dim    visibility multiplier of column i (1 = full, the spike used 0.32 for out-of-focus columns)
 *   glow   flow-colour brightness, amb attention-colour brightness; both tint and brighten the cell
 *   scope  flood mode only: false hides the flood tint of column i (backing and edges still draw)
 *   tokenOpacity     final opacity of the token label under column i (asked only when tokens were given).
 *                    Default: dim(i) * build(i, 0), so a label appears with its column.
 *   rowLabelOpacity  final opacity of the label on row j (asked only for rows that have a label).
 *                    Default: 0.9 * the largest build(i, j) over the columns.
 *   Scenes that need the spike's earlier, independent label fade pass these (spike: tokens
 *   seg(t, 0.3, 1.1) * colDim, row labels together over seg(t, 0.5, 1.4)).
 * Values outside 0..1 are clamped; non-finite values throw, and a throw leaves the scene untouched
 * (every callback is evaluated and validated before the first write).
 * `t` must be finite but is otherwise unused: the grid is a pure function of `state`.
 *
 * Look (Task 14): opacities and colour moves come from theme.cell, the resting bar colour from theme.bars.
 * Dark keeps the spike's formula exactly (bars = edge = flow, heat = tint = 0, gain 1.8). Light draws
 * ink bars and edges that turn vermilion (glow) or navy (amb) as a cell lights, with a tinted backing.
 *
 * `theme` must be the theme `materials` was built from. Its `blending` is checked against the
 * blending of the materials the grid actually receives, and a mismatch throws; its colours are not
 * (createMaterials does not expose them).
 * `seed` must be an integer: a different seed gives a different set of barcodes.
 *
 * Token labels (under each column) and row labels (left of the grid) need a canvas: the browser's, or
 * `createCanvas` for tests. Labels use theme.fonts.label.
 * grid.dispose() frees the geometries, textures, labels and the cell materials the grid took from
 * `materials`, and detaches it; the registry forgets them (core/theme.js ownership rule), so a host can
 * rebuild against one registry without growth.
 */
export function createGrid(o = {}) {
  checkArgs(o);
  const { THREE, parent, materials, theme, columns, rows, tokens, rowLabels, cellMode, seed, createCanvas } = o;
  const layout = gridLayout({ columns, rows });

  const root = new THREE.Group();
  const geometries = [];
  const textures = [];
  const labels = [];
  const mats = [];                 // cell materials taken from the registry; the grid releases them
  const take = (m) => { mats.push(m); return m; };
  let disposed = false;

  const release = () => {
    if (disposed) return;
    disposed = true;
    if (root.parent) root.parent.remove(root);
    for (const l of labels) disposeLabel(l);
    for (const t of textures) t.dispose();
    for (const g of geometries) g.dispose();
    for (const m of mats) m.dispose();
    labels.length = 0; textures.length = 0; geometries.length = 0; mats.length = 0;
  };

  const cells = [];
  const tokenLabels = [];
  const rowLabelList = [];
  try {
    const boxGeo = new THREE.BoxGeometry(CELL.w, CELL.h, CELL.d);
    geometries.push(boxGeo);
    const edgeGeo = new THREE.EdgesGeometry(boxGeo);
    geometries.push(edgeGeo);
    let faceGeo = null;
    let whiteTex = null;
    if (cellMode === 'barcode') {
      faceGeo = new THREE.PlaneGeometry(CELL.w * 0.92, CELL.h * 0.7);
    } else if (cellMode === 'flood') {
      faceGeo = new THREE.PlaneGeometry(CELL.w, CELL.h);
      whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
      whiteTex.colorSpace = THREE.SRGBColorSpace;
      whiteTex.needsUpdate = true;
      textures.push(whiteTex);
    }
    if (faceGeo) geometries.push(faceGeo);

    const seedBase = Math.imul(Math.trunc(seed) | 0, 100003);
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const g = new THREE.Group();
        g.position.set(layout.colX(i), layout.rowY(j), 0);
        g.userData.gridCell = { col: i, row: j };
        const back = new THREE.Mesh(boxGeo, take(materials.cellBack()));
        back.userData.role = 'back';
        g.add(back);
        let face = null;
        if (faceGeo) {
          let map = whiteTex;
          if (cellMode === 'barcode') {
            map = new THREE.DataTexture(barcodePixels((seedBase + i * rows + j) | 0, { alphaFloor: theme.cell.barAlpha }), BARCODE_W, BARCODE_H, THREE.RGBAFormat, THREE.UnsignedByteType);
            map.colorSpace = THREE.SRGBColorSpace;
            map.magFilter = THREE.LinearFilter;
            map.minFilter = THREE.LinearFilter;
            map.generateMipmaps = false;
            map.needsUpdate = true;
            textures.push(map);
          }
          face = new THREE.Mesh(faceGeo, take(materials.cellBars(map)));
          face.position.z = CELL.d / 2 + 0.01;
          face.userData.role = 'face';
          g.add(face);
        }
        const edgeMat = take(materials.edge());
        if (edgeMat.blending !== (theme.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending)) {
          throw new TypeError(`createGrid: theme.blending is '${theme.blending}' but the materials were built for a different theme`);
        }
        const edges = new THREE.LineSegments(edgeGeo, edgeMat);
        edges.userData.role = 'edges';
        g.add(edges);
        root.add(g);
        cells.push({ g, back, face, edges, baseY: layout.rowY(j) });
      }
    }

    if (tokens) {
      tokens.forEach((text, i) => {
        const s = makeLabel(THREE, text, { height: TOKEN_LABEL.height, color: theme.ink, weight: TOKEN_LABEL.weight, font: theme.fonts.label, createCanvas });
        labels.push(s);
        s.position.set(layout.colX(i), layout.rowY(0) + TOKEN_LABEL.dy, TOKEN_LABEL.z);
        s.userData.role = 'token';
        s.userData.col = i;
        root.add(s);
        tokenLabels.push(s);
      });
    }
    if (rowLabels) {
      for (const [k, text] of Object.entries(rowLabels)) {
        const j = Number(k);
        const elided = ELISION.re.test(text);
        const s = makeLabel(THREE, text, { height: ROW_LABEL.height * (elided ? ELISION.scale : 1), color: theme.dim, weight: ROW_LABEL.weight, font: theme.fonts.label, createCanvas });
        labels.push(s);
        // A horizontal ellipsis sits on the text baseline, below the label's centre; lift it back onto the row.
        const lifted = ELISION.lift.test(text);
        s.position.set(layout.colX(0) - ROW_LABEL.gutter, layout.rowY(j) + (lifted ? ROW_LABEL.height * 0.45 : 0), ROW_LABEL.z);
        s.userData.role = 'rowLabel';
        s.userData.row = j;
        root.add(s);
        rowLabelList.push({ sprite: s, row: j });
      }
    }
    parent.add(root);
  } catch (err) {
    release();
    throw err;
  }

  // Scratch buffers: update() validates into these first and only then touches the scene.
  const n = columns * rows;
  const buildV = new Float64Array(n);
  const glowV = new Float64Array(n);
  const ambV = new Float64Array(n);
  const dimV = new Float64Array(columns);
  const scopeV = new Uint8Array(columns);
  const tokenV = new Float64Array(tokenLabels.length);
  const rowV = new Float64Array(rowLabelList.length);
  const flowHue = new THREE.Color(theme.flow);
  const edgeHue = new THREE.Color(theme.edge);
  const attHue = new THREE.Color(theme.attention);
  const barsHue = new THREE.Color(theme.bars);
  const fillHue = new THREE.Color(theme.cellFill);
  const accent = new THREE.Color();
  const tmp = new THREE.Color();
  const { back: BACK, edge: EDGE, face: FACE, gain: GAIN, heat: HEAT, tint: TINT } = theme.cell;
  const EDGE_DIM = theme.cell.edgeDim; // 1 in dark (outlines fade with the column); 0 in light (outlines are printed structure)
  const DIM_GAMMA = theme.cell.dimGamma; // 1 in dark (linear fade, spike-exact); < 1 keeps dimmed light columns legible

  const num = (v, what, i, j) => {
    if (!isFin(v)) throw new TypeError(`createGrid.update: ${what}(${j === undefined ? i : `${i}, ${j}`}) returned ${String(v)}, expected a finite number`);
    return clamp01(v);
  };

  function update(t, state) {
    if (disposed) throw new Error('createGrid.update: grid is disposed');
    if (!isFin(t)) throw new TypeError(`createGrid.update: t must be a finite number, got ${String(t)}`);
    if (!state || typeof state !== 'object') throw new TypeError('createGrid.update: state is required');
    const { build, dim, glow, amb, scope } = state;
    if (typeof build !== 'function' || typeof dim !== 'function' || typeof glow !== 'function') {
      throw new TypeError('createGrid.update: state.build, state.dim and state.glow must be functions');
    }
    if (scope !== undefined && typeof scope !== 'function') throw new TypeError('createGrid.update: state.scope must be a function');
    const { tokenOpacity, rowLabelOpacity } = state;
    if (tokenOpacity !== undefined && typeof tokenOpacity !== 'function') throw new TypeError('createGrid.update: state.tokenOpacity must be a function');
    if (rowLabelOpacity !== undefined && typeof rowLabelOpacity !== 'function') throw new TypeError('createGrid.update: state.rowLabelOpacity must be a function');
    if (amb !== undefined) {
      if (!Array.isArray(amb) || amb.length < columns) throw new TypeError(`createGrid.update: state.amb must be an array of ${columns} column arrays`);
      for (let i = 0; i < columns; i++) {
        const col = amb[i];
        if (!col || typeof col.length !== 'number' || col.length < rows) {
          throw new TypeError(`createGrid.update: state.amb[${i}] must have ${rows} entries`);
        }
      }
    }
    for (let i = 0; i < columns; i++) {
      dimV[i] = num(dim(i), 'dim', i);
      scopeV[i] = scope ? (scope(i) ? 1 : 0) : 1;
      for (let j = 0; j < rows; j++) {
        const k = i * rows + j;
        buildV[k] = num(build(i, j), 'build', i, j);
        glowV[k] = num(glow(i, j), 'glow', i, j);
        ambV[k] = amb ? num(amb[i][j], 'amb', i, j) : 0;
      }
    }

    // Label opacities are computed (and validated) now, so a bad callback cannot leave a half-applied frame.
    for (let q = 0; q < tokenLabels.length; q++) {
      const i = tokenLabels[q].userData.col;
      tokenV[q] = tokenOpacity ? num(tokenOpacity(i), 'tokenOpacity', i) : dimV[i] * buildV[i * rows];
    }
    for (let q = 0; q < rowLabelList.length; q++) {
      const row = rowLabelList[q].row;
      if (rowLabelOpacity) {
        rowV[q] = num(rowLabelOpacity(row), 'rowLabelOpacity', row);
      } else {
        let best = 0;
        for (let i = 0; i < columns; i++) best = Math.max(best, buildV[i * rows + row]);
        rowV[q] = ROW_LABEL.opacity * best;
      }
    }

    for (let i = 0; i < columns; i++) {
      const colDim = DIM_GAMMA === 1 ? dimV[i] : dimV[i] ** DIM_GAMMA;
      const edgeColDim = EDGE_DIM === 1 ? dimV[i] : 1 - EDGE_DIM * (1 - dimV[i]);
      for (let j = 0; j < rows; j++) {
        const k = i * rows + j;
        const c = cells[k];
        const b = buildV[k];
        const vis = b * colDim;
        const a = ambV[k];
        const lit = Math.min(1, glowV[k] + a);
        c.g.visible = b > 0.001;
        c.g.position.y = c.baseY - (1 - b) * RISE;
        c.g.scale.setScalar(0.86 + 0.14 * b);
        const mix = clamp01(a / Math.max(lit, 1e-4));
        const gain = 1 + lit * GAIN;
        const heat = Math.min(1, lit * HEAT);
        // Each lerp below is an exact no-op in dark (bars = edge = flow, heat = tint = 0): dark stays the spike's.
        c.back.material.opacity = BACK[0] * vis + BACK[1] * lit;
        if (TINT > 0) c.back.material.color.copy(fillHue).lerp(accent.copy(flowHue).lerp(attHue, mix), Math.min(1, lit * TINT));
        tmp.copy(edgeHue);
        if (HEAT > 0) tmp.lerp(flowHue, heat);
        tmp.lerp(attHue, mix).multiplyScalar(gain);
        c.edges.material.color.copy(tmp);
        c.edges.material.opacity = Math.min(1, EDGE[0] * (EDGE_DIM === 1 ? vis : b * edgeColDim) + EDGE[1] * lit);
        if (c.face) {
          tmp.copy(cellMode === 'flood' ? flowHue : barsHue);
          if (HEAT > 0) tmp.lerp(flowHue, heat);
          tmp.lerp(attHue, mix).multiplyScalar(gain);
          c.face.material.color.copy(tmp);
          c.face.material.opacity = cellMode === 'flood'
            ? (scopeV[i] ? Math.min(1, 0.9 * lit) : 0)
            : Math.min(1, FACE[0] * vis + FACE[1] * lit);
        }
      }
    }

    for (let q = 0; q < tokenLabels.length; q++) tokenLabels[q].material.opacity = tokenV[q];
    for (let q = 0; q < rowLabelList.length; q++) rowLabelList[q].sprite.material.opacity = rowV[q];
  }

  function cellCenter(i, j) {
    if (!Number.isInteger(i) || i < 0 || i >= columns || !Number.isInteger(j) || j < 0 || j >= rows) {
      throw new RangeError(`createGrid.cellCenter: (${String(i)}, ${String(j)}) is outside the ${columns} x ${rows} grid`);
    }
    return [layout.colX(i), layout.rowY(j), 0];
  }

  return { layout, update, cellCenter, dispose: release };
}
