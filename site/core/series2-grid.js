// The Series 2 grid: the token-by-layer grid drawn with the Series 2 grid rows (docs/storyboards/series2-plan.md,
// Figure conventions): emb, 0, "1 to 16" (elided, label kept), 17, then the band rows "18 to 25", "26 to 30",
// "31 to 33", "34", "35". Layers are zero-based, 36 in all. One shared row table so scenes s2-01 to s2-06 and s2-15
// do not each keep a copy (prior art: scenes/s2/14-disconnection/cues.js ROWS, rowOf, colOf).
//
// Built on createGrid: the cells are a createGrid of 9 rows inside a group placed at `origin` and scaled by `scale`.
// The row labels, the count labels of compressed rows and the token labels are drawn beside it at a fixed WORLD
// height (SERIES2_GRID.labelH), so they stay readable whatever the scale (createGrid's own labels would shrink with it).
// Layout and the row/density helpers are pure and run in Node. Like createGrid, the grid holds no clock: update(t,
// state) is a pure function of state.
import { gridLayout, createGrid, CELL } from './grid.js';
import { makeLabel, disposeLabel } from './labels.js';
import { allowedRowLit, allowedLitCount, DEFAULT_MARKER_RATIO } from './neurons.js';
import { isSeries2View } from './data.js';

const row = (key, label, lo, hi, { elided = false, band = false } = {}) => {
  const layers = lo === null ? 0 : hi - lo + 1;
  return Object.freeze({ key, label, lo, hi, layers, elided, band, countLabel: layers > 1 ? `${layers} layers` : null });
};

/**
 * The Series 2 grid rows, bottom (row index 0) to top. `key` is the data-band spelling ("18-25"), `label` the
 * on-screen text ("18 to 25"), `lo`/`hi` the zero-based layers it stands for (emb, the embedding output, stands
 * for none), `layers` how many, `elided` the one row whose layers are compressed out of view ("1 to 16"), `band`
 * the rows from 18 up (where the 500 selected neurons sit, one row per depth_distribution band), and `countLabel`
 * the "N layers" note every row standing for more than one layer carries.
 */
export const SERIES2_ROWS = Object.freeze([
  row('emb', 'emb', null, null),
  row('0', '0', 0, 0),
  row('1-16', '1 to 16', 1, 16, { elided: true }),
  row('17', '17', 17, 17),
  row('18-25', '18 to 25', 18, 25, { band: true }),
  row('26-30', '26 to 30', 26, 30, { band: true }),
  row('31-33', '31 to 33', 31, 33, { band: true }),
  row('34', '34', 34, 34, { band: true }),
  row('35', '35', 35, 35, { band: true }),
]);

/**
 * Tunables (world units unless stated; docs/runner-tunables.md, Series 2 grid).
 * maxColumns 13: the widest storyboard (s2-05, 4 request + 9 suffix columns). labelH 0.34: about 12 px at
 * 1280x720 at z 26, the smallest readable label found in s2-09/12/13/14. Gaps from s2-14's local grid.
 */
export const SERIES2_GRID = Object.freeze({
  maxColumns: 13, labelH: 0.34, rowLabelGap: 0.18, countLabelGap: 0.18, tokenGap: 0.3, labelZ: 0.2, labelOpacity: 0.9,
});

const KEYS = SERIES2_ROWS.map((r) => r.key);
const INDEX = new Map(KEYS.map((k, j) => [k, j]));
const FIELD_KEYS = Object.freeze(SERIES2_ROWS.filter((r) => r.layers > 0).map((r) => r.key));
const LAST_LAYER = 35;
const MAX_TEXT = 64;
const MODES = ['barcode', 'outline', 'flood'];

const isFin = (n) => typeof n === 'number' && Number.isFinite(n);
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const show = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));

function rowIndexOf(key, who) {
  if (typeof key !== 'string' || !INDEX.has(key)) throw new RangeError(`${who}: unknown row key ${show(key)}; keys are ${KEYS.join(', ')}`);
  return INDEX.get(key);
}

/** The row key holding zero-based layer `layer` (an integer 0..35). s2-14's rowOf, returning the key, not the index. */
export function series2RowOfLayer(layer) {
  if (!isInt(layer) || layer < 0 || layer > LAST_LAYER) {
    throw new RangeError(`series2RowOfLayer: layer must be an integer 0..${LAST_LAYER} (zero-based), got ${show(layer)}`);
  }
  return SERIES2_ROWS.find((r) => r.lo !== null && layer >= r.lo && layer <= r.hi).key;
}

/**
 * series2GridLayout({ columns, origin: [x, y] | [x, y, z], scale }) -> frozen layout, in the coordinates of the
 * grid's `root`. cell(key, col) -> [x, y, z] cell centre; colX(col), rowY(key), rowIndex(key); cellSize { w, h };
 * rowLabelX (right edge of the row labels), countLabelX (left edge of the count labels), tokenY (token label centre);
 * colOfPosition(position, [first, last], firstCol = 0) -> the column of a suffix position (s2-14's colOf, plus an
 * offset for grids with request columns before the suffix, as in s2-05). Everything off the grid throws RangeError.
 */
export function series2GridLayout(o) {
  const { columns, origin, scale } = isObj(o) ? o : {};
  if (!isInt(columns) || columns < 1 || columns > SERIES2_GRID.maxColumns) {
    throw new RangeError(`series2GridLayout: columns must be an integer 1..${SERIES2_GRID.maxColumns}, got ${show(columns)}`);
  }
  if (!isFin(scale) || scale <= 0) throw new RangeError(`series2GridLayout: scale must be a positive finite number, got ${show(scale)}`);
  if (!Array.isArray(origin) || (origin.length !== 2 && origin.length !== 3) || !origin.every(isFin)) {
    throw new RangeError(`series2GridLayout: origin must be [x, y] or [x, y, z] finite numbers, got ${JSON.stringify(origin)}`);
  }
  const [ox, oy, oz = 0] = origin;
  const g = gridLayout({ columns, rows: SERIES2_ROWS.length });
  const who = 'series2GridLayout';
  const colX = (col) => {
    if (!isInt(col) || col < 0 || col >= columns) throw new RangeError(`${who}: column must be an integer 0..${columns - 1}, got ${show(col)}`);
    return ox + scale * g.colX(col);
  };
  const rowY = (key) => oy + scale * g.rowY(rowIndexOf(key, who));
  const cellSize = Object.freeze({ w: scale * CELL.w, h: scale * CELL.h });
  function colOfPosition(position, indices, firstCol = 0) {
    if (!Array.isArray(indices) || indices.length !== 2 || !indices.every(isInt) || indices[0] > indices[1]) {
      throw new RangeError(`${who}.colOfPosition: indices must be [first, last] integers, got ${JSON.stringify(indices)}`);
    }
    if (!isInt(firstCol) || firstCol < 0 || firstCol + indices[1] - indices[0] > columns - 1) {
      throw new RangeError(`${who}.colOfPosition: ${indices[1] - indices[0] + 1} positions from column ${show(firstCol)} do not fit ${columns} columns`);
    }
    if (!isInt(position) || position < indices[0] || position > indices[1]) {
      throw new RangeError(`${who}.colOfPosition: position must be an integer ${indices[0]}..${indices[1]}, got ${show(position)}`);
    }
    return firstCol + position - indices[0];
  }
  return Object.freeze({
    columns, origin: Object.freeze([ox, oy, oz]), scale,
    cell: (key, col) => { const y = rowY(key); return [colX(col), y, oz]; },
    colX, rowY, rowIndex: (key) => rowIndexOf(key, who), cellSize,
    rowLabelX: ox + scale * g.colX(0) - cellSize.w / 2 - SERIES2_GRID.rowLabelGap,
    countLabelX: ox + scale * g.colX(columns - 1) + cellSize.w / 2 + SERIES2_GRID.countLabelGap,
    tokenY: oy + scale * g.rowY(0) - cellSize.h / 2 - SERIES2_GRID.tokenGap,
    width: scale * g.width, height: scale * g.height,
    colOfPosition,
  });
}

// Selected neurons in a drawn row, from the data's depth bands. A band wholly inside the row adds its count; a band
// that only partly overlaps the row adds 0 when its count is 0 (0-17 covers rows 0, 1 to 16 and 17) and is refused
// otherwise: the file does not say how its neurons divide, and guessing would draw a density the data does not give.
function realOf(r, bands) {
  let real = 0;
  for (const b of bands) {
    if (b.hi < r.lo || b.lo > r.hi) continue;
    if (b.lo >= r.lo && b.hi <= r.hi) real += b.count;
    else if (b.count !== 0) {
      throw new RangeError(`series2RowCounts: data band ${b.label} (${b.count} neurons) cannot be split across row "${r.label}"; the file does not say how its neurons divide`);
    }
  }
  return real;
}

/**
 * series2RowCounts(view, { keys?, perRow, markerRatio?, lit? }) -> frozen [{ key, label, layers, real, allowed, lit }]
 * One entry per drawn neuron-field row (default: every row but emb, which has no MLP neurons), in `keys` order.
 * `real` is the selected-neuron count of the row from view.depth.bands; `allowed` is allowedRowLit at the row's own
 * density for a row of `perRow` cells. `lit` defaults to a share of the field's global allowance (allowedLitCount of
 * keys.length x perRow) in proportion to `real`, capped at `allowed`; override per key (`lit: { '34': 3 }`) up to
 * `allowed`, and the sum may not pass the field allowance (RangeError, before any field is built). The entries are
 * createNeuronField's `rowCounts` as they stand: the field still runs assertSparse on them, so this helper adds
 * bounds and removes none.
 *
 * What the default draws (8 field rows at 9,728 cells, field allowance 222): real counts 105/143/106/69/77 in rows
 * 18-25 to 35 give pro-rata 46/63/47/30/34, but the per-row caps pin 18-25 at 26 (and 26-30 at 57) and the 28 left
 * of the 222 are NOT redistributed, so 194 lit cells (26/57/47/30/34) of the 222 allowed. That is a sub-sample, not "the 500", and it is a per-band share,
 * not per-layer density: row 18-25 stands for 8 layers, so its true per-layer gradient against 34/35 is about 6x while
 * the drawing shows about 1.3x. Scenes must not caption it as "500 dots" or as per-layer density; it is illustrative.
 */
export function series2RowCounts(view, opts = {}) {
  const who = 'series2RowCounts';
  if (!isSeries2View(view)) throw new TypeError(`${who}: a view from loadSeries2 (ctx.data) is required`);
  if (!isObj(opts)) throw new TypeError(`${who}: options must be an object`);
  const { keys = FIELD_KEYS, perRow, markerRatio, lit } = opts;
  if (!Array.isArray(keys) || keys.length === 0) throw new RangeError(`${who}: keys must be a non-empty array of row keys`);
  const seen = new Set();
  for (const k of keys) {
    rowIndexOf(k, who);
    if (k === 'emb') throw new RangeError(`${who}: emb is the embedding output and has no MLP neurons; it has no field row`);
    if (seen.has(k)) throw new RangeError(`${who}: duplicate key ${show(k)}`);
    seen.add(k);
  }
  if (!isInt(perRow) || perRow < 1) throw new RangeError(`${who}: perRow must be a positive integer, got ${show(perRow)}`);
  if (lit !== undefined) {
    if (!isObj(lit)) throw new RangeError(`${who}: lit must be an object of row key -> count`);
    for (const k of Object.keys(lit)) if (!seen.has(k)) throw new RangeError(`${who}: lit names ${show(k)}, which is not one of the keys`);
  }
  const ratio = markerRatio === undefined ? DEFAULT_MARKER_RATIO : markerRatio;
  const base = keys.map((k) => {
    const r = SERIES2_ROWS[INDEX.get(k)];
    const real = realOf(r, view.depth.bands);
    return { r, real, allowed: allowedRowLit({ real, layers: r.layers }, perRow, ratio) };
  });
  // The field as a whole must still pass assertSparse's global bound (2x 500 of 350,208). Equal-width drawn rows
  // over-weight the dense one-layer rows (34, 35), so every row at its own allowance is usually over it. The default
  // shares the field allowance out in proportion to each row's real count, capped at the row's allowance, rounded down.
  const fieldAllowed = allowedLitCount(keys.length * perRow, ratio);
  const sumReal = base.reduce((a, b) => a + b.real, 0);
  let sumLit = 0;
  const out = base.map(({ r, real, allowed }) => {
    const k = r.key;
    let n = sumReal === 0 ? 0 : Math.min(allowed, Math.floor((fieldAllowed * real) / sumReal + 1e-9));
    if (lit !== undefined && Object.hasOwn(lit, k)) {
      n = lit[k];
      if (!isInt(n) || n < 0 || n > allowed) {
        throw new RangeError(`${who}: lit[${show(k)}] must be an integer 0..${allowed} (row "${r.label}": ${real} real of ${r.layers} x 9728 in ${perRow} cells), got ${show(n)}`);
      }
    }
    sumLit += n;
    return Object.freeze({ key: k, label: r.label, layers: r.layers, real, allowed, lit: n });
  });
  if (sumLit > fieldAllowed) {
    throw new RangeError(`${who}: ${sumLit} lit over the field bound of ${fieldAllowed} for ${keys.length} x ${perRow} cells (assertSparse would refuse it); lower lit or enlarge perRow`);
  }
  return Object.freeze(out);
}

function checkArgs(o) {
  const { THREE, root, tokens, cellMode, createCanvas } = o;
  if (!THREE || ['Group', 'Sprite', 'SpriteMaterial', 'CanvasTexture'].some((n) => typeof THREE[n] !== 'function')) {
    throw new TypeError('createSeries2Grid: THREE namespace is required');
  }
  if (!root || typeof root.add !== 'function' || typeof root.remove !== 'function') throw new TypeError('createSeries2Grid: root must be an Object3D');
  if (cellMode !== undefined && !MODES.includes(cellMode)) throw new TypeError(`createSeries2Grid: cellMode must be one of ${MODES.join(', ')}, got ${show(cellMode)}`);
  if (createCanvas !== undefined && typeof createCanvas !== 'function') throw new TypeError('createSeries2Grid: createCanvas must be a function');
  if (tokens !== undefined) {
    if (!Array.isArray(tokens) || tokens.length !== o.columns) {
      throw new TypeError(`createSeries2Grid: tokens must hold one string per column (${show(o.columns)})`);
    }
    tokens.forEach((s, i) => {
      if (typeof s !== 'string' || s.length < 1 || s.length > MAX_TEXT) throw new TypeError(`createSeries2Grid: tokens[${i}] must be a string of 1 to ${MAX_TEXT} characters`);
    });
  }
}

/**
 * createSeries2Grid({ THREE, root, theme, materials, columns, tokens?, origin, scale, seed, cellMode = 'barcode', createCanvas? })
 *   -> { group, layout, rows, rowOfLayer(layer), update(t, state), dispose() }
 * `layout` is series2GridLayout({ columns, origin, scale }). Everything is validated, and the whole grid built, before
 * anything is added to `root`; a failed build frees what it made (root untouched, materials.size back where it was).
 *
 * state = { build(col, key), dim(col), glow(col, key), amb?, scope?(col), tokenOpacity?(col), rowLabelOpacity?(key),
 *           countLabelOpacity?(key) }: createGrid's state with the row given as its KEY ("18-25"); `amb` stays an
 *   array per column indexed by row index (layout.rowIndex(key)). Defaults: a row label shows at 0.9 x the row's
 *   largest build, except the elided "1 to 16" label, whose floor is 0.9 x the largest build anywhere in the grid (it
 *   stays visible whenever the grid is, built or not; at 0 when nothing is built); a count label follows its row
 *   label (so "16 layers" keeps the same floor); a token label is dim(col) x build(col, 'emb'). The opacity
 *   overrides replace these defaults outright. Values are clamped to 0..1; NaN, Infinity or undefined
 *   throws before anything is written. update after dispose throws; dispose twice is safe.
 */
export function createSeries2Grid(o = {}) {
  if (!isObj(o)) throw new TypeError('createSeries2Grid: options are required');
  const layout = series2GridLayout({ columns: o.columns, origin: o.origin, scale: o.scale });
  checkArgs(o);
  const { THREE, root, theme, materials, columns, tokens, seed, cellMode = 'barcode', createCanvas } = o;
  const [ox, oy, oz] = layout.origin;

  const group = new THREE.Group();
  group.name = 'series2-grid';
  const cellsG = new THREE.Group();
  cellsG.position.set(ox, oy, oz);
  cellsG.scale.set(o.scale, o.scale, o.scale);
  group.add(cellsG);
  const sprites = [];
  let grid = null;
  let disposed = false;
  const release = () => {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    if (grid) grid.dispose();
    for (const s of sprites) disposeLabel(s);
    sprites.length = 0;
  };

  const rowLabels = [];
  const countLabels = [];
  const tokenLabels = [];
  try {
    grid = createGrid({ THREE, parent: cellsG, materials, theme, columns, rows: SERIES2_ROWS.length, cellMode, seed });
    const label = (text, color, weight, role) => {
      const s = makeLabel(THREE, text, { height: SERIES2_GRID.labelH, color, weight, font: theme.fonts.label, createCanvas });
      sprites.push(s);
      s.userData.role = role;
      group.add(s);
      return s;
    };
    for (const r of SERIES2_ROWS) {
      const s = label(r.label, theme.dim, 400, 'rowLabel');
      s.userData.key = r.key;
      s.position.set(layout.rowLabelX - s.scale.x / 2, layout.rowY(r.key), oz + SERIES2_GRID.labelZ);
      rowLabels.push(s);
      if (r.countLabel) {
        const c = label(r.countLabel, theme.dim, 400, 'countLabel');
        c.userData.key = r.key;
        c.position.set(layout.countLabelX + c.scale.x / 2, layout.rowY(r.key), oz + SERIES2_GRID.labelZ);
        countLabels.push(c);
      }
    }
    if (tokens) {
      tokens.forEach((text, i) => {
        const s = label(text, theme.ink, 500, 'token');
        s.userData.col = i;
        s.position.set(layout.colX(i), layout.tokenY, oz + SERIES2_GRID.labelZ);
        tokenLabels.push(s);
      });
    }
    root.add(group);
  } catch (err) {
    release();
    throw err;
  }

  const nRows = SERIES2_ROWS.length;
  const maxBuild = new Float64Array(nRows);
  const rowV = new Float64Array(rowLabels.length);
  const countV = new Float64Array(countLabels.length);
  const tokenV = new Float64Array(tokenLabels.length);
  const num = (v, what) => {
    if (!isFin(v)) throw new TypeError(`createSeries2Grid.update: ${what} returned ${String(v)}, expected a finite number`);
    return clamp01(v);
  };

  function update(t, state) {
    if (disposed) throw new Error('createSeries2Grid.update: grid is disposed');
    if (!isFin(t)) throw new TypeError(`createSeries2Grid.update: t must be a finite number, got ${String(t)}`);
    if (!state || typeof state !== 'object') throw new TypeError('createSeries2Grid.update: state is required');
    const { build, dim, glow, amb, scope, tokenOpacity, rowLabelOpacity, countLabelOpacity } = state;
    for (const [k, f] of [['build', build], ['dim', dim], ['glow', glow]]) {
      if (typeof f !== 'function') throw new TypeError(`createSeries2Grid.update: state.${k} must be a function`);
    }
    for (const [k, f] of [['scope', scope], ['tokenOpacity', tokenOpacity], ['rowLabelOpacity', rowLabelOpacity], ['countLabelOpacity', countLabelOpacity]]) {
      if (f !== undefined && typeof f !== 'function') throw new TypeError(`createSeries2Grid.update: state.${k} must be a function`);
    }
    // Label opacities first (validated, nothing written), then the grid (which validates before it writes), then the labels.
    for (let j = 0; j < nRows; j++) {
      let best = 0;
      for (let i = 0; i < columns; i++) best = Math.max(best, num(build(i, KEYS[j]), `build(${i}, ${KEYS[j]})`));
      maxBuild[j] = best;
    }
    let gridMax = 0;
    for (let j = 0; j < nRows; j++) gridMax = Math.max(gridMax, maxBuild[j]);
    const rowOpacity = new Map();
    rowLabels.forEach((s, q) => {
      const key = s.userData.key;
      // The elided row's label is the grid's statement that layers 1 to 16 exist: its default floor is the grid's
      // largest build, so it shows whenever any part of the grid does, even while its own row is not built.
      const own = maxBuild[INDEX.get(key)];
      rowV[q] = rowLabelOpacity ? num(rowLabelOpacity(key), `rowLabelOpacity(${key})`)
        : SERIES2_GRID.labelOpacity * (SERIES2_ROWS[INDEX.get(key)].elided ? Math.max(own, gridMax) : own);
      rowOpacity.set(key, rowV[q]);
    });
    countLabels.forEach((s, q) => {
      const key = s.userData.key;
      countV[q] = countLabelOpacity ? num(countLabelOpacity(key), `countLabelOpacity(${key})`) : rowOpacity.get(key);
    });
    tokenLabels.forEach((s, q) => {
      const i = s.userData.col;
      tokenV[q] = tokenOpacity ? num(tokenOpacity(i), `tokenOpacity(${i})`) : num(dim(i), `dim(${i})`) * num(build(i, 'emb'), `build(${i}, emb)`);
    });
    grid.update(t, {
      build: (i, j) => build(i, KEYS[j]), dim, glow: (i, j) => glow(i, KEYS[j]), amb, scope,
    });
    rowLabels.forEach((s, q) => { s.material.opacity = rowV[q]; });
    countLabels.forEach((s, q) => { s.material.opacity = countV[q]; });
    tokenLabels.forEach((s, q) => { s.material.opacity = tokenV[q]; });
  }

  return { group, layout, rows: SERIES2_ROWS, rowOfLayer: series2RowOfLayer, update, dispose: release };
}
