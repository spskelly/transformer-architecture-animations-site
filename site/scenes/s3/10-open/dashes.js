// s3-10 dashed strokes: planned work is drawn dashed in this scene, and core has no dashed stroke in the
// attention or muted colour (NEEDS-CORE 1). This builds a flat ribbon of separate quads along a 2D polyline,
// one or more quads per dash, in path order, so a draw range over the first k quads draws the path on.
// Pure geometry: no three.js, no state.

const WHO = 's3-10-open dashes';
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

function needPoints(points) {
  if (!Array.isArray(points) || points.length < 2) throw new TypeError(`${WHO}: points must be an array of at least 2 [x, y] pairs`);
  for (const p of points) if (!Array.isArray(p) || !fin(p[0]) || !fin(p[1])) throw new TypeError(`${WHO}: every point must be [x, y] of finite numbers`);
}

/**
 * ribbonQuads(points, { width, dash, gap, z = 0, closed = false }) -> { positions: Float32Array, quads, length, inked }
 * positions holds 6 vertices (2 triangles) per quad. gap 0 gives a solid stroke (dash is then ignored).
 * `length` is the path length and `inked` the length covered by quads, so inked / length is the dash duty.
 */
export function ribbonQuads(points, opts = {}) {
  needPoints(points);
  const { width, dash = 0, gap = 0, z = 0, closed = false } = opts ?? {};
  if (!fin(width) || width <= 0) throw new RangeError(`${WHO}: width must be above 0, got ${String(width)}`);
  if (!fin(gap) || gap < 0) throw new RangeError(`${WHO}: gap must be 0 or more, got ${String(gap)}`);
  const solid = gap === 0;
  if (!solid && (!fin(dash) || dash <= 0)) throw new RangeError(`${WHO}: dash must be above 0 when gap is above 0, got ${String(dash)}`);
  if (!fin(z)) throw new RangeError(`${WHO}: z must be finite`);
  const pts = closed ? [...points, points[0]] : points;
  const period = dash + gap;
  const out = [];
  let s = 0;
  let inked = 0;
  const h = width / 2;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k];
    const [bx, by] = pts[k + 1];
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) continue;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    const nx = -uy * h;
    const ny = ux * h;
    let a = 0;
    while (a < len - 1e-9) {
      let b = len;
      let on = true;
      if (!solid) {
        const ph = (s + a) % period;
        on = ph < dash - 1e-9;
        b = Math.min(len, Math.max(a + 1e-6, a + (on ? dash - ph : period - ph)));
      }
      if (on) {
        // a solid stroke is extended by half its width at both ends so corners close
        const a2 = solid ? a - h : a;
        const b2 = solid ? b + h : b;
        const x0 = ax + ux * a2; const y0 = ay + uy * a2;
        const x1 = ax + ux * b2; const y1 = ay + uy * b2;
        out.push(
          x0 - nx, y0 - ny, z, x1 - nx, y1 - ny, z, x1 + nx, y1 + ny, z,
          x0 - nx, y0 - ny, z, x1 + nx, y1 + ny, z, x0 + nx, y0 + ny, z,
        );
        inked += b - a;
      }
      a = b;
    }
    s += len;
  }
  return { positions: new Float32Array(out), quads: out.length / 18, length: s, inked };
}

/** An arch from (x0, y) to (x1, y) rising `rise` at the middle, as n + 1 points. */
export function archPoints(x0, x1, y, rise, n = 48) {
  for (const v of [x0, x1, y, rise]) if (!fin(v)) throw new TypeError(`${WHO}: arch needs finite numbers`);
  if (!Number.isInteger(n) || n < 2 || n > 512) throw new RangeError(`${WHO}: arch segments must be an integer 2 to 512`);
  const out = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    out.push([x0 + (x1 - x0) * u, y + rise * Math.sin(Math.PI * u)]);
  }
  return out;
}

/** The four corners of a rectangle, for a closed stroke. */
export function rectPoints(x0, y0, x1, y1) {
  for (const v of [x0, y0, x1, y1]) if (!fin(v)) throw new TypeError(`${WHO}: rect needs finite numbers`);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
