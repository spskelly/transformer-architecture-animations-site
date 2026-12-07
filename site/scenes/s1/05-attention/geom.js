// S1-05 geometry: arc, self-loop and blocked paths, ribbons and the packet sprite pixels. Pure (no THREE,
// no canvas), so tests/unit/s1-05-attention-scene.test.mjs checks it in Node. Local stand-ins for what core's
// createAttentionBundle and createBlockedArc cannot draw (NEEDS-CORE.md items 1 to 4 and 7).
import { arcPoints, ARC_Y, ARC_Z } from 'core';

const isFin = (x) => typeof x === 'number' && Number.isFinite(x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** Arc sample count; the blocked arcs use fewer points, as core's do. */
export const N_ARC = 64;
export const N_BLOCKED = 49;
/** Dash pattern of a blocked ribbon in world units along the arc (core/theme.js dashed line: 0.14 on, 0.12 off). */
export const DASH = Object.freeze({ on: 0.14, off: 0.12 });
/** Self-loop: base size (world units) of the loop drawn on the source cell's top, to its right. */
export const LOOP_SIZE = 0.5;
/** Blocked arcs leave this far right of the source centre and stop this far short of the target centre. */
export const BLOCK_GAP = Object.freeze({ from: 0.3, short: 0.55 });

/**
 * A raised arc from the source column to an earlier column: core's default lift times `lift`, plus `raise`
 * world units (beat 05 adds height per head so short arcs separate too, not only long ones).
 */
export function solidPath(x0, x1, y, z, lift = 1, raise = 0) {
  const dist = Math.abs(x1 - x0);
  return arcPoints([x0, y, z], [x1, y, z], { lift: (0.29 + 0.055 * dist) * lift + raise, zLift: 0.45, n: N_ARC });
}

/**
 * A closed loop on one cell: a cubic from P back to P bulging up and to the right, so it sits on the source
 * column's own top edge and never reads as an arc to a neighbour. `size` scales it.
 */
export function loopPath(x, y, z, size = LOOP_SIZE) {
  if (![x, y, z, size].every(isFin) || size <= 0) throw new TypeError('loopPath: x, y, z and a positive size are required');
  const c1 = [x + 1.9 * size, y + 0.45 * size, z + 0.25 * size];
  const c2 = [x + 0.45 * size, y + 1.9 * size, z + 0.25 * size];
  const pts = [];
  for (let k = 0; k < N_ARC; k++) {
    const u = k / (N_ARC - 1), v = 1 - u;
    const a = v * v * v + u * u * u, b = 3 * v * v * u, c = 3 * v * u * u;
    pts.push([a * x + b * c1[0] + c * c2[0], a * y + b * c1[1] + c * c2[1], a * z + b * c1[2] + c * c2[2]]);
  }
  pts[N_ARC - 1] = [x, y, z];
  return pts;
}

/** The dashed reach toward a later column that stops short of it. */
export function blockedPath(x0, x1, y, z) {
  const a = x0 + BLOCK_GAP.from, b = x1 - BLOCK_GAP.short;
  return arcPoints([a, y, z], [b, y, z], { lift: 0.3 + 0.05 * Math.abs(b - a), zLift: 0.35, n: N_BLOCKED });
}

/** Path of an arc spec from cues.js. pts[0] is the source end; the last point is the target end. */
export function pathFor(a, colX, rowY) {
  const y = rowY(a.row) + ARC_Y;
  const z = ARC_Z + a.dz;
  const xs = colX(a.src);
  if (a.kind === 'self') return loopPath(xs + 0.05, y, z, LOOP_SIZE * a.loop);
  if (a.kind === 'blocked') return blockedPath(xs, colX(a.tgt), y, z);
  return solidPath(xs, colX(a.tgt), y, z, a.lift, a.raise || 0);
}

/** Point at fraction u (0..1, clamped) along a polyline. */
export function pointAt(pts, u) {
  if (!Array.isArray(pts) || pts.length < 2) throw new RangeError('pointAt: at least two points are required');
  if (!isFin(u)) throw new TypeError(`pointAt: u must be a finite number, got ${String(u)}`);
  const f = clamp01(u) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const r = f - i;
  const a = pts[i], b = pts[i + 1];
  return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
}

/** keep(k) for a dashed ribbon: a segment is kept when its midpoint falls in the "on" part of the dash period. */
export function dashKeep(pts) {
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
  return (k) => ((along[k] + along[k + 1]) / 2) % (DASH.on + DASH.off) < DASH.on;
}

/**
 * A flat ribbon `width` wide along `pts`, offset in the x/y plane (facing the camera), as core/paths.js draws
 * its light-theme arcs. Two vertices per point; segment k is triangulated only when keep(k).
 * Returns { positions, index, kept } where kept[s] is the number of kept segments among the first s.
 */
export function ribbonData(pts, width, keep = () => true) {
  if (!Array.isArray(pts) || pts.length < 2) throw new RangeError('ribbonData: at least two points are required');
  if (!isFin(width) || width <= 0) throw new RangeError(`ribbonData: width must be a positive finite number, got ${String(width)}`);
  for (const p of pts) if (!Array.isArray(p) || p.length !== 3 || !p.every(isFin)) throw new TypeError(`ribbonData: bad point ${JSON.stringify(p)}`);
  const n = pts.length;
  const positions = new Float32Array(n * 6);
  const h = width / 2;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const len = Math.hypot(tx, ty);
    const nx = len > 0 ? -ty / len : 0, ny = len > 0 ? tx / len : 1;
    const p = pts[i];
    positions.set([p[0] + nx * h, p[1] + ny * h, p[2], p[0] - nx * h, p[1] - ny * h, p[2]], i * 6);
  }
  const index = [];
  const kept = [0];
  for (let k = 0; k < n - 1; k++) {
    if (keep(k)) { const v = 2 * k; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    kept.push(index.length / 6);
  }
  return { positions, index, kept };
}

/** Index count that shows the first `frac` (0..1, clamped) of a ribbon. */
export function drawCount(kept, frac) {
  if (!isFin(frac)) throw new TypeError(`drawCount: frac must be a finite number, got ${String(frac)}`);
  const segs = kept.length - 1;
  return kept[Math.round(clamp01(frac) * segs)] * 6;
}

/**
 * Packet sprite pixels, 64 x 64 RGBA white with an alpha falloff (core/paths.js makes the same two looks but
 * does not export them): 'glow' (dark, soft halo) or 'dot' (light, a crisp ink bead).
 */
export function packetPixels(style) {
  if (style !== 'glow' && style !== 'dot') throw new RangeError(`packetPixels: style must be 'glow' or 'dot', got ${JSON.stringify(style)}`);
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - c, y - c) / (size / 2);
      let a = 0;
      if (style === 'dot') a = r <= 0.34 ? 1 : r < 0.4 ? 1 - (r - 0.34) / 0.06 : 0;
      else if (r <= 0.25) a = 1 - 0.45 * (r / 0.25);
      else if (r < 1) a = 0.55 * (1 - (r - 0.25) / 0.75);
      const k = (y * size + x) * 4;
      data[k] = 255; data[k + 1] = 255; data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  }
  return data;
}
