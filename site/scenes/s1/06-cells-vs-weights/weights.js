// Pure geometry data for the weight marks (no THREE, testable in Node). NEEDS-CORE items 3 and 4:
// core has no edges between cells and no matrix slab, so scene.js builds these from the arrays here.
//
// A weight arrow sits in the gap between two vertically adjacent cells, centred on its anchor
// (colX(i), rowY(r) + 0.5): a filled shaft and head (the same in every row) and a fan of thin lines
// from the lower cell's top edge to the upper cell's bottom edge. The fan is the row's own pattern
// (seeded by the row), so every arrow in a row is identical and the rows differ from each other.
// The cells' gap is 0.38 tall (CELL.h 0.62 on a 1.0 row pitch) and the arrow stays inside +-0.15,
// and inside +-0.75 in x (a cell is 1.8 wide), so it never reaches toward another column.
// Randomness comes in as the scene's ctx.rng (seededRng), never Math.random.

export const ARROW_GEOM = Object.freeze({ y0: -0.14, y1: 0.15, shaftW: 0.045, headW: 0.17, headH: 0.1, fanY0: -0.12, fanY1: 0.1 });
const FAN_SLOTS = Object.freeze([-0.72, -0.5, -0.28, 0.28, 0.5, 0.72]);
const FAN_SEED = 6151;

/** Triangles (x, y, z per vertex, z = 0) of the shaft and head: 3 triangles, 9 vertices. Same for every row. */
export function arrowShaft() {
  const { y0, y1, shaftW, headW, headH } = ARROW_GEOM;
  const w = shaftW / 2;
  const yh = y1 - headH;
  return new Float32Array([
    -w, y0, 0, w, y0, 0, w, yh, 0,
    -w, y0, 0, w, yh, 0, -w, yh, 0,
    -headW / 2, yh, 0, headW / 2, yh, 0, 0, y1, 0,
  ]);
}

/**
 * Fan line segments of arrow row r (x, y, z pairs): six lines, each from one bottom slot to one top
 * slot, the pairing a seeded permutation of the row (rng is ctx.rng). Throws for a row that is not a non-negative integer.
 */
export function fanSegments(r, rng) {
  if (!Number.isInteger(r) || r < 0) throw new RangeError(`fanSegments: row must be an integer >= 0, got ${String(r)}`);
  if (typeof rng !== 'function') throw new TypeError('fanSegments: rng must be the seeded rng factory');
  const rand = rng(FAN_SEED + r * 7919);
  const order = FAN_SLOTS.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) {
    const m = Math.floor(rand() * (k + 1));
    [order[k], order[m]] = [order[m], order[k]];
  }
  const { fanY0, fanY1 } = ARROW_GEOM;
  const out = new Float32Array(FAN_SLOTS.length * 6);
  FAN_SLOTS.forEach((x0, k) => {
    out.set([x0, fanY0, 0, FAN_SLOTS[order[k]], fanY1, 0], k * 6);
  });
  return out;
}

/** Matrix slab outline (a w x h rectangle, centred) and its internal ticks, seeded per slab. */
export function slabLines(w, h, seed, rng) {
  if (!(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) throw new RangeError(`slabLines: w and h must be positive, got ${String(w)} x ${String(h)}`);
  if (!Number.isInteger(seed)) throw new TypeError(`slabLines: seed must be an integer, got ${String(seed)}`);
  if (typeof rng !== 'function') throw new TypeError('slabLines: rng must be the seeded rng factory');
  const x = w / 2, y = h / 2;
  const outline = new Float32Array([-x, -y, 0, x, -y, 0, x, -y, 0, x, y, 0, x, y, 0, -x, y, 0, -x, y, 0, -x, -y, 0]);
  const rand = rng(seed);
  const pitch = 0.14;
  const n = Math.floor((w - 0.2) / pitch);
  const ticks = new Float32Array(n * 6);
  for (let k = 0; k < n; k++) {
    const tx = -x + 0.1 + pitch * (k + 0.5);
    const th = (0.25 + 0.6 * rand()) * h;
    ticks.set([tx, -th / 2, 0, tx, th / 2, 0], k * 6);
  }
  return { outline, ticks };
}
