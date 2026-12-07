// s2-04 local parts: the pieces core does not have yet (NEEDS-CORE.md). Built only from ctx.THREE and materials the
// caller passes in; the caller owns and disposes every material, these free their own geometry. Line and ring set
// follow scenes/s2/03-ablation/parts.js (copied, not imported: scenes import only core and their own folder).

/** A Line (or LineLoop) over flat xyz points; the geometry is freed by dispose(). */
export function makeLine(THREE, material, points, { loop = false, name = '' } = {}) {
  if (!(points instanceof Float32Array) || points.length < 6 || points.length % 3 !== 0) throw new TypeError('makeLine: points must be a Float32Array of at least two xyz points');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const obj = loop ? new THREE.LineLoop(geo, material) : new THREE.Line(geo, material);
  obj.name = name;
  return { obj, geo, dispose: () => geo.dispose() };
}

/** Rectangle corners (for a LineLoop) centred at cx, cy, height z. */
export function rectPoints(cx, cy, z, w, h) {
  return Float32Array.of(cx - w / 2, cy - h / 2, z, cx + w / 2, cy - h / 2, z, cx + w / 2, cy + h / 2, z, cx - w / 2, cy + h / 2, z);
}

/**
 * A set of `count` flat quads (one InstancedMesh over a shared unit plane): setRect(i, x0, y0, w, h, z) places quad i
 * with its lower-left corner at x0, y0; commit() after a frame's placements. Used for the flood shade and the strokes.
 */
export function createQuadSet(THREE, geometry, material, count, name) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`createQuadSet: count must be a positive integer, got ${String(count)}`);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  return {
    mesh,
    setRect(i, x0, y0, w, h, z) {
      const sw = Math.max(w, 1e-5), sh = Math.max(h, 1e-5);
      m.makeScale(sw, sh, 1);
      m.setPosition(x0 + sw / 2, y0 + sh / 2, z);
      mesh.setMatrixAt(i, m);
    },
    commit() { mesh.instanceMatrix.needsUpdate = true; },
    dispose() { mesh.dispose(); },
  };
}

/** Flat rings (one InstancedMesh over a shared RingGeometry): setAt(i, x, y, z, r). */
export function createRingSet(THREE, geometry, material, count, name) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`createRingSet: count must be a positive integer, got ${String(count)}`);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  return {
    mesh,
    setAt(i, x, y, z, r) { m.makeScale(r, r, 1); m.setPosition(x, y, z); mesh.setMatrixAt(i, m); },
    commit() { mesh.instanceMatrix.needsUpdate = true; },
    dispose() { mesh.dispose(); },
  };
}
