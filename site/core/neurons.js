// Neuron field: a grid of tiny cells, one per neuron, with a few lit.
// The point of the picture is how SPARSE the selection is (500 of 350,208, about 1 in 700), so the
// helpers here refuse to draw anything that would imply a bigger share than the data supports.
// Layout and validation are pure and run in Node; only createNeuronField touches THREE.

export const NEURON_SPEC = Object.freeze({ layers: 36, perLayer: 9728, total: 36 * 9728 });

// A lit marker may be at most this many times the width of a normal cell, so its area is at most 4x.
export const MAX_MARKER_RATIO = 2;
export const DEFAULT_MARKER_RATIO = 1.5;
// The true density this animation is about: 500 selected neurons of 350,208 (about 1 in 700).
// Every field's lit allowance is derived from it; there is no free-form fraction knob.
export const SPARSE_REF = Object.freeze({ lit: 500, total: 350208 });
// A field may show up to this multiple of the true density.
export const SPARSE_TOLERANCE = 2;
// Refuse to allocate more instances than this (the real field is 350,208).
const MAX_INSTANCES = 2_000_000;

const isInt = (x) => typeof x === 'number' && Number.isInteger(x);
const isPosInt = (x) => isInt(x) && x > 0;
const isArr = (x) => Array.isArray(x);

function checkSpec(spec) {
  if (!spec || typeof spec !== 'object' || !isPosInt(spec.layers) || !isPosInt(spec.perLayer) || spec.total !== spec.layers * spec.perLayer) {
    throw new Error(`selectionLayout: invalid spec ${JSON.stringify(spec)} (need positive integer layers, perLayer, and total = layers * perLayer)`);
  }
}

// Shared check for a list of {rowKey, indexKey} cells: integers in range, no duplicates.
// Returns the per-row counts. Throws on the first problem, before the caller does anything with the data.
function tally(selected, rows, perRow, rowKey, who) {
  if (!isArr(selected)) throw new TypeError(`${who}: selected must be an array, got ${selected === null ? 'null' : typeof selected}`);
  const counts = new Array(rows).fill(0);
  const seen = new Set();
  for (let i = 0; i < selected.length; i++) {
    const s = selected[i];
    if (!s || typeof s !== 'object') throw new TypeError(`${who}: selected[${i}] must be an object, got ${String(s)}`);
    const r = s[rowKey];
    const x = s.index;
    if (!isInt(r) || r < 0 || r >= rows) throw new RangeError(`${who}: selected[${i}].${rowKey} must be an integer in 0..${rows - 1}, got ${String(r)}`);
    if (!isInt(x) || x < 0 || x >= perRow) throw new RangeError(`${who}: selected[${i}].index must be an integer in 0..${perRow - 1}, got ${String(x)}`);
    const key = r * perRow + x;
    if (seen.has(key)) throw new Error(`${who}: duplicate selection at ${rowKey} ${r}, index ${x}`);
    seen.add(key);
    counts[r]++;
  }
  return counts;
}

/** Validate a selection against the spec and return per-layer counts, the count, and the true fraction. */
export function selectionLayout(selected, spec = NEURON_SPEC) {
  checkSpec(spec);
  const perRow = tally(selected, spec.layers, spec.perLayer, 'layer', 'selectionLayout');
  return { perRow, total: selected.length, fraction: selected.length / spec.total };
}

function checkCount(selectedCount, total, who) {
  if (!isPosInt(total)) throw new TypeError(`${who}: total must be a positive integer, got ${String(total)}`);
  if (!isInt(selectedCount) || selectedCount < 0 || selectedCount > total) {
    throw new RangeError(`${who}: selectedCount must be an integer in 0..${total}, got ${String(selectedCount)}`);
  }
}

/**
 * How many cells a field of `count` cells may light. Two bounds, the smaller wins, never below 1:
 *  - count bound: floor(2 * count * 500/350208), twice the true density of lit cells;
 *  - area bound: lit AREA (lit * ratio^2 / count) may be at most 2x the true density measured at the default marker
 *    ratio, i.e. 2 * d * 1.5^2, so enlarging markers uses up the allowance: lit <= floor(2 * d * 1.5^2 * count / ratio^2).
 * The floor of 1 means a single lit marker always passes, even in a field too small for the density to apply.
 * Examples: 350,208 cells -> 1000 (500 fits); 36 x 20 = 720 cells -> 2; 10 cells -> 1; ratio 2 on 350,208 -> 562.
 */
export function allowedLitCount(count, markerRatio = DEFAULT_MARKER_RATIO) {
  if (!isPosInt(count)) throw new TypeError(`allowedLitCount: count must be a positive integer, got ${String(count)}`);
  checkRatio(markerRatio, 'allowedLitCount');
  const d = SPARSE_REF.lit / SPARSE_REF.total;
  const byCount = Math.floor(SPARSE_TOLERANCE * d * count + 1e-9);
  const byArea = Math.floor((SPARSE_TOLERANCE * d * DEFAULT_MARKER_RATIO ** 2 * count) / (markerRatio * markerRatio) + 1e-9);
  return Math.max(1, Math.min(byCount, byArea));
}

/** Smallest number of cells whose allowance is at least `lit` (what to enlarge rows*perRow to). */
export function minCellsFor(lit, markerRatio = DEFAULT_MARKER_RATIO) {
  if (!isPosInt(lit)) throw new TypeError(`minCellsFor: lit must be a positive integer, got ${String(lit)}`);
  checkRatio(markerRatio, 'minCellsFor');
  const perCell = Math.min(1, DEFAULT_MARKER_RATIO ** 2 / (markerRatio * markerRatio)) * SPARSE_TOLERANCE * SPARSE_REF.lit / SPARSE_REF.total;
  let n = Math.max(1, Math.ceil(lit / perCell));
  while (allowedLitCount(n, markerRatio) < lit) n++;
  while (n > 1 && allowedLitCount(n - 1, markerRatio) >= lit) n--;
  return n;
}

/**
 * Per-row allowance for a row that stands for `layers` real layers holding `real` selected neurons, drawn with
 * `perRow` cells. Same two bounds as allowedLitCount, but from the row's own real density real / (layers * 9728)
 * instead of the overall 500 / 350,208, and never more than `real` (a row cannot show neurons that are not there).
 * real = 0 gives 0; otherwise at least 1. Examples: layer 34 (69 real) in a 9,728-cell row -> 69; in 700 cells -> 9.
 */
export function allowedRowLit(row, perRow, markerRatio = DEFAULT_MARKER_RATIO) {
  const who = 'allowedRowLit';
  if (!row || typeof row !== 'object') throw new TypeError(`${who}: row must be { real, layers }, got ${String(row)}`);
  const { real, layers } = row;
  if (!isPosInt(layers) || layers > NEURON_SPEC.layers) throw new RangeError(`${who}: layers must be an integer 1..${NEURON_SPEC.layers}, got ${String(layers)}`);
  if (!isInt(real) || real < 0 || real > layers * NEURON_SPEC.perLayer) {
    throw new RangeError(`${who}: real must be an integer 0..${layers * NEURON_SPEC.perLayer} (layers x ${NEURON_SPEC.perLayer}), got ${String(real)}`);
  }
  if (!isPosInt(perRow)) throw new RangeError(`${who}: perRow must be a positive integer, got ${String(perRow)}`);
  checkRatio(markerRatio, who);
  if (real === 0) return 0;
  const d = real / (layers * NEURON_SPEC.perLayer);
  const byCount = Math.floor(SPARSE_TOLERANCE * d * perRow + 1e-9);
  const byArea = Math.floor((SPARSE_TOLERANCE * d * DEFAULT_MARKER_RATIO ** 2 * perRow) / (markerRatio * markerRatio) + 1e-9);
  return Math.min(real, Math.max(1, Math.min(byCount, byArea)));
}

// rowCounts: [{ lit, real, layers = 1 }] per row. Shape and arithmetic are always checked (a caller cannot
// lie about its own counts); the density bounds are skipped only for illustrative fields.
function checkRowCounts(rowCounts, selectedCount, total, markerRatio, illustrative, who) {
  if (!isArr(rowCounts) || rowCounts.length === 0) throw new TypeError(`${who}: rowCounts must be a non-empty array of { lit, real, layers? }`);
  if (total % rowCounts.length !== 0) throw new RangeError(`${who}: ${rowCounts.length} rowCounts rows do not divide ${total} cells evenly`);
  const perRow = total / rowCounts.length;
  let sum = 0;
  const rows = rowCounts.map((r, i) => {
    if (!r || typeof r !== 'object') throw new TypeError(`${who}: rowCounts[${i}] must be { lit, real, layers? }, got ${String(r)}`);
    const layers = r.layers === undefined ? 1 : r.layers;
    if (!isInt(r.lit) || r.lit < 0 || r.lit > perRow) throw new RangeError(`${who}: rowCounts[${i}].lit must be an integer 0..${perRow}, got ${String(r.lit)}`);
    if (!isPosInt(layers) || layers > NEURON_SPEC.layers) throw new RangeError(`${who}: rowCounts[${i}].layers must be an integer 1..${NEURON_SPEC.layers}, got ${String(layers)}`);
    if (!isInt(r.real) || r.real < 0 || r.real > layers * NEURON_SPEC.perLayer) throw new RangeError(`${who}: rowCounts[${i}].real must be an integer 0..${layers * NEURON_SPEC.perLayer}, got ${String(r.real)}`);
    sum += r.lit;
    return { lit: r.lit, real: r.real, layers };
  });
  if (sum !== selectedCount) throw new Error(`${who}: rowCounts lit sum to ${sum}, but selectedCount is ${selectedCount}`);
  if (illustrative === true) return;
  rows.forEach((r, i) => {
    const allowed = allowedRowLit(r, perRow, markerRatio);
    if (r.lit > allowed) {
      throw new Error(`${who}: row ${i} lights ${r.lit} of ${perRow} cells, over its real density (${r.real} of ${r.layers} x ${NEURON_SPEC.perLayer}` +
        ` real neurons allows at most ${allowed} here${r.lit > r.real ? `, and only ${r.real} really sit there` : ''}). Use the counts from depth_distribution and allowedRowLit.`);
    }
  });
}

function checkIllustrative(v, who) {
  if (v !== undefined && typeof v !== 'boolean') throw new TypeError(`${who}: illustrative must be true or false, got ${String(v)}`);
}

/**
 * Throw if lighting selectedCount of total cells would imply a bigger share than the data supports (see
 * allowedLitCount). Options: markerRatio (default 1.5) and illustrative. `illustrative: true` skips the bound; a
 * scene that uses it MUST show a visible "illustrative" caption (declare `claims: ["illustrative"]` in the scene meta;
 * `requireCaveats` then checks the caption), because the picture no longer shows the true density. There is deliberately no fraction knob.
 */
export function assertSparse(selectedCount, total, options = {}) {
  if (!options || typeof options !== 'object') throw new TypeError('assertSparse: options must be an object');
  if ('maxFraction' in options) throw new Error('assertSparse: maxFraction was removed; the allowance is derived from the true density. Use illustrative: true (with a visible caption) for a deliberately non-honest picture');
  const { markerRatio = DEFAULT_MARKER_RATIO, illustrative = false, rowCounts } = options;
  checkIllustrative(illustrative, 'assertSparse');
  checkRatio(markerRatio, 'assertSparse');
  checkCount(selectedCount, total, 'assertSparse');
  if (rowCounts !== undefined) checkRowCounts(rowCounts, selectedCount, total, markerRatio, illustrative, 'assertSparse');
  if (illustrative === true) return;
  const allowed = allowedLitCount(total, markerRatio);
  if (selectedCount > allowed) {
    throw new Error(
      `assertSparse: ${selectedCount} lit of ${total} cells is over the bound; allowed ${allowed} lit cells for this field ` +
      `(true density: 500 of 350,208, about 1 in 700). Fix: lower selected to at most ${allowed}, or enlarge rows*perRow to at least ` +
      `${minCellsFor(selectedCount, markerRatio)} cells for ${selectedCount} lit, or pass illustrative: true and caption the scene as illustrative.`,
    );
  }
}

/** Share of the field's area covered by lit markers: count * ratio^2 / total. Never more than 4x the true fraction. */
export function litAreaFraction(selectedCount, total, markerRatio = DEFAULT_MARKER_RATIO) {
  checkRatio(markerRatio, 'litAreaFraction');
  checkCount(selectedCount, total, 'litAreaFraction');
  return (selectedCount * markerRatio * markerRatio) / total;
}

function checkRatio(markerRatio, who) {
  if (typeof markerRatio !== 'number' || !Number.isFinite(markerRatio) || markerRatio <= 0 || markerRatio > MAX_MARKER_RATIO) {
    throw new RangeError(`${who}: markerRatio must be a number in (0, ${MAX_MARKER_RATIO}], got ${String(markerRatio)}`);
  }
}

/**
 * Pure instance layout for a rows x perRow field, centered on the origin. Row 0 is the top row, index 0 the
 * leftmost cell. Returns flat typed arrays: positions (x,y,z per instance), sel (1 if lit), scales (marker
 * ratio if lit, else 1). cellW and cellH are the world size of an unlit cell.
 */
export function buildFieldData({ rows, perRow, selected, markerRatio = DEFAULT_MARKER_RATIO, width = 12, height = 6, fill = 0.7 } = {}) {
  if (!isPosInt(rows)) throw new RangeError(`buildFieldData: rows must be a positive integer, got ${String(rows)}`);
  if (!isPosInt(perRow)) throw new RangeError(`buildFieldData: perRow must be a positive integer, got ${String(perRow)}`);
  if (rows * perRow > MAX_INSTANCES) throw new RangeError(`buildFieldData: field too large (count ${rows * perRow} > ${MAX_INSTANCES})`);
  checkRatio(markerRatio, 'buildFieldData');
  for (const [k, v] of [['width', width], ['height', height], ['fill', fill]]) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new RangeError(`buildFieldData: ${k} must be a positive number, got ${String(v)}`);
  }
  tally(selected, rows, perRow, 'row', 'buildFieldData');

  const count = rows * perRow;
  const pitchX = width / perRow;
  const pitchY = height / rows;
  const positions = new Float32Array(count * 3);
  const sel = new Float32Array(count);
  const scales = new Float32Array(count).fill(1);
  for (let r = 0; r < rows; r++) {
    const y = ((rows - 1) / 2 - r) * pitchY;
    for (let x = 0; x < perRow; x++) {
      const i = r * perRow + x;
      positions[i * 3] = (x - (perRow - 1) / 2) * pitchX;
      positions[i * 3 + 1] = y;
    }
  }
  for (const s of selected) {
    const i = s.row * perRow + s.index;
    sel[i] = 1;
    scales[i] = markerRatio;
  }
  return { count, positions, sel, scales, cellW: pitchX * fill, cellH: pitchY * fill };
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const THREE_NEEDS = ['InstancedMesh', 'PlaneGeometry', 'InstancedBufferAttribute', 'Matrix4', 'Color'];

/**
 * One InstancedMesh for the whole field. Lit cells are bigger by markerRatio (at most 2) and use the theme's flow
 * color; the rest are the theme's dim color pulled toward the background. A per-instance attribute `aSel`
 * (1 = lit) is kept on the geometry; it is exposed for inspection and custom shaders, the stock material does not read it
 * (lit cells are distinguished by instance color and size). Refuses, before touching parent, any field that lights more
 * than allowedLitCount(rows*perRow, markerRatio) cells, unless `illustrative: true` (the scene must then caption it
 * as illustrative). state for update: { opacity?: 0..1 } (default 1).
 */
export function createNeuronField({ THREE, parent, materials, theme, rows, perRow, selected, markerRatio = DEFAULT_MARKER_RATIO, maxFraction, illustrative = false, rowCounts, width, height } = {}) {
  if (maxFraction !== undefined) throw new Error('createNeuronField: maxFraction was removed; use illustrative: true (with a visible caption) instead');
  checkIllustrative(illustrative, 'createNeuronField');
  if (!THREE || THREE_NEEDS.some((n) => typeof THREE[n] !== 'function')) throw new Error('createNeuronField: THREE namespace is required');
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') throw new Error('createNeuronField: parent must be an Object3D');
  if (!materials || typeof materials.cellBack !== 'function') throw new Error('createNeuronField: materials from createMaterials is required');
  if (!theme || typeof theme !== 'object') throw new Error('createNeuronField: theme is required');
  for (const k of ['dim', 'bg', 'flow']) {
    if (typeof theme[k] !== 'string' || !HEX.test(theme[k])) throw new Error(`createNeuronField: theme.${k} must be a hex color, got ${String(theme[k])}`);
  }
  const data = buildFieldData({ rows, perRow, selected, markerRatio, width, height });
  if (rowCounts !== undefined) {
    if (!isArr(rowCounts) || rowCounts.length !== rows) throw new RangeError(`createNeuronField: rowCounts must list all ${rows} rows, got ${isArr(rowCounts) ? rowCounts.length : typeof rowCounts}`);
    const actual = tally(selected, rows, perRow, 'row', 'createNeuronField');
    actual.forEach((n, r) => {
      const said = rowCounts[r] && rowCounts[r].lit;
      if (n !== said) throw new Error(`createNeuronField: row ${r}: selected has ${n} lit, rowCounts says ${String(said)}`);
    });
  }
  assertSparse(selected.length, data.count, { markerRatio, illustrative, rowCounts });

  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.setAttribute('aSel', new THREE.InstancedBufferAttribute(data.sel, 1));
  // White base so the per-instance colors are the colors; opacity (fade) stays on the material.
  const material = materials.cellBack();
  material.color.set(0xffffff);
  const mesh = new THREE.InstancedMesh(geometry, material, data.count);
  mesh.frustumCulled = false;

  const m = new THREE.Matrix4();
  const dimColor = new THREE.Color(theme.dim).lerp(new THREE.Color(theme.bg), 0.55);
  const litColor = new THREE.Color(theme.flow);
  for (let i = 0; i < data.count; i++) {
    const s = data.scales[i];
    m.makeScale(data.cellW * s, data.cellH * s, 1);
    m.setPosition(data.positions[i * 3], data.positions[i * 3 + 1], data.positions[i * 3 + 2]);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, data.sel[i] === 1 ? litColor : dimColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);

  let disposed = false;
  return {
    mesh,
    count: data.count,
    update(t, state = {}) {
      if (disposed) throw new Error('createNeuronField.update: field is disposed');
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`createNeuronField.update: t must be a finite number, got ${String(t)}`);
      if (!state || typeof state !== 'object') throw new TypeError('createNeuronField.update: state must be an object');
      const o = state.opacity === undefined ? 1 : state.opacity;
      if (typeof o !== 'number' || Number.isNaN(o)) throw new TypeError(`createNeuronField.update: opacity must be a number, got ${String(o)}`);
      const op = Math.min(1, Math.max(0, o));
      material.opacity = op;
      mesh.visible = op > 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      parent.remove(mesh);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
