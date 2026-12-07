// Dynamic quads and rectangle outlines: one mesh (or one LineSegments) holding up to `capacity` axis-aligned
// rectangles whose vertices the scene rewrites from t every frame. Used for the KV cache plates, the slivers
// that fly into the cache, and the attention triangle, so hundreds of squares cost one draw call and one
// material each. Local stub for NEEDS-CORE items 1 and 3 (see NEEDS-CORE.md).
//
// Rules: arguments are checked before anything is added to `parent`; set() checks every value before it
// writes, so a bad call leaves the geometry as it was. The helper owns the material it is handed and the
// geometry it makes: dispose() detaches the object and frees both, and is safe twice. frustumCulled is off
// because the bounding sphere three computes on the first render would go stale as the rectangles move.

const MAX_CAPACITY = 4096;
const QUAD_FLOATS = 18;       // two triangles, three vertices of x, y, z
const RECT_FLOATS = 24;       // four segments, two vertices of x, y, z

const isFin = (v) => typeof v === 'number' && Number.isFinite(v);

function checkArgs(who, o, cls) {
  if (!o || typeof o !== 'object') throw new TypeError(`${who}: options object is required`);
  const { THREE, parent, material, capacity } = o;
  if (!THREE || typeof THREE.BufferGeometry !== 'function' || typeof THREE.BufferAttribute !== 'function' || typeof THREE[cls] !== 'function') {
    throw new TypeError(`${who}: THREE namespace with BufferGeometry, BufferAttribute and ${cls} is required`);
  }
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') throw new TypeError(`${who}: parent must be an Object3D`);
  if (!material || material.isMaterial !== true) throw new TypeError(`${who}: material must be a three.js material`);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) {
    throw new RangeError(`${who}: capacity must be an integer 1..${MAX_CAPACITY}, got ${String(capacity)}`);
  }
}

function make(who, o, cls, stride, write) {
  checkArgs(who, o, cls);
  const { THREE, parent, material, capacity } = o;
  const array = new Float32Array(capacity * stride);
  const geometry = new THREE.BufferGeometry();
  let object;
  try {
    const attr = new THREE.BufferAttribute(array, 3);
    geometry.setAttribute('position', attr);
    object = new THREE[cls](geometry, material);
    object.frustumCulled = false;
    object.userData.dynamic = true;
    parent.add(object);
  } catch (e) {
    geometry.dispose();
    throw e;
  }
  let alive = true;

  function set(k, x, y, z, w, h) {
    if (!alive) throw new Error(`${who}.set: disposed`);
    if (!Number.isInteger(k) || k < 0 || k >= capacity) throw new RangeError(`${who}.set: slot must be an integer 0..${capacity - 1}, got ${String(k)}`);
    for (const [name, v] of [['x', x], ['y', y], ['z', z], ['w', w], ['h', h]]) {
      if (!isFin(v)) throw new TypeError(`${who}.set: ${name} must be a finite number, got ${String(v)}`);
    }
    if (w < 0 || h < 0) throw new TypeError(`${who}.set: w and h must be >= 0, got ${w} x ${h}`);
    write(array, k * stride, x - w / 2, y - h / 2, x + w / 2, y + h / 2, z);
    geometry.getAttribute('position').needsUpdate = true;
  }

  function clear() {
    if (!alive) throw new Error(`${who}.clear: disposed`);
    array.fill(0);
    geometry.getAttribute('position').needsUpdate = true;
  }

  function dispose() {
    if (!alive) return;
    alive = false;
    parent.remove(object);
    geometry.dispose();
    material.dispose();
  }

  return { object, capacity, set, clear, dispose };
}

function writeQuad(a, o, x0, y0, x1, y1, z) {
  const v = [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
  for (let p = 0; p < 6; p++) { a[o + p * 3] = v[p * 2]; a[o + p * 3 + 1] = v[p * 2 + 1]; a[o + p * 3 + 2] = z; }
}

function writeRect(a, o, x0, y0, x1, y1, z) {
  const v = [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
  for (let p = 0; p < 8; p++) { a[o + p * 3] = v[p * 2]; a[o + p * 3 + 1] = v[p * 2 + 1]; a[o + p * 3 + 2] = z; }
}

/** Filled rectangles centred on (x, y) at depth z, in one Mesh. Empty slots are zero-size (invisible). */
export function createQuadField(o) {
  return make('createQuadField', o, 'Mesh', QUAD_FLOATS, writeQuad);
}

/** Rectangle outlines in one LineSegments. A rectangle of height 0 draws as a single line. */
export function createRectLines(o) {
  return make('createRectLines', o, 'LineSegments', RECT_FLOATS, writeRect);
}
