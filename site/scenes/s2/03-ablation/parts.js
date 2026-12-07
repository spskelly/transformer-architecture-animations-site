// s2-03 local parts: the pieces core does not have yet (NEEDS-CORE.md items 1 to 4). Built only from ctx.THREE and
// materials the caller passes in; the caller owns and disposes every material, these free their own geometry.

/** Points of a circle (closed by the caller with a LineLoop) at height z. */
export function circlePoints(cx, cy, z, r, n = 64) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out[i * 3] = cx + r * Math.cos(a);
    out[i * 3 + 1] = cy + r * Math.sin(a);
    out[i * 3 + 2] = z;
  }
  return out;
}

/** Points of an arc from angle a0 to a1 (radians). */
export function arcPoints2(cx, cy, z, r, a0, a1, n = 48) {
  const out = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out[i * 3] = cx + r * Math.cos(a);
    out[i * 3 + 1] = cy + r * Math.sin(a);
    out[i * 3 + 2] = z;
  }
  return out;
}

/** A Line (or LineLoop) over flat xyz points; the geometry is freed by dispose(). */
export function makeLine(THREE, material, points, { loop = false, name = '' } = {}) {
  if (!(points instanceof Float32Array) || points.length < 6 || points.length % 3 !== 0) throw new TypeError('makeLine: points must be a Float32Array of at least two xyz points');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const obj = loop ? new THREE.LineLoop(geo, material) : new THREE.Line(geo, material);
  obj.name = name;
  return { obj, geo, dispose: () => geo.dispose() };
}

/**
 * Pinned-point rings: one InstancedMesh of `count` flat rings (inner 0.72 of the outer radius). setAt(i, x, y, z, r)
 * places ring i; call commit() after a frame's placements. The ring geometry is shared and freed by the caller.
 */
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

/**
 * Activation brightness: writes instance k's colour as base + (top - base) * value(k), value clamped 0..1.
 * createNeuronField sets its instance colours once; this repaints them per frame (NEEDS-CORE item 1).
 */
export function paintField(mesh, count, value, base, top) {
  const arr = mesh.instanceColor.array;
  const dr = top.r - base.r, dg = top.g - base.g, db = top.b - base.b;
  for (let k = 0; k < count; k++) {
    let v = value(k);
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    arr[k * 3] = base.r + dr * v;
    arr[k * 3 + 1] = base.g + dg * v;
    arr[k * 3 + 2] = base.b + db * v;
  }
  mesh.instanceColor.needsUpdate = true;
}
