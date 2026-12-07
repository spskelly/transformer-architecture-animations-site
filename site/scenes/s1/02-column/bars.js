// Barcode patterns for S1-02, pure and Node-testable. Local workaround for NEEDS-CORE 2: createGrid seeds
// every cell independently, so adjacent rows look unrelated. Here each row is the row below plus a change
// (row[j] = row[j - 1] + delta[j], exactly), so the column visibly carries most of the stream forward.
//
// A pattern is { h: number[], a: number[] }: per bar, height as a fraction of the 28 px bar zone
// (0.15..1, the grid's range) and brightness 0..1 (mapped to alphaFloor..1 when drawn, as the grid does).
// Bars are drawn like core/grid.js barcodePixels: 3.2 px pitch, 2.2 px wide, standing on texture row 2.
import { seededRng } from 'core';

export const BARS = 40;                    // bars per cell face (the grid's count)
export const PITCH = 3.2;                  // px per bar, so 40 bars fill 128 px exactly
export const TEX_H = 32;
const BAR_W = 2.2;
const ZONE = 28;                           // bar height zone in px
const BASE = 30;                           // canvas y (down) the bars stand on
const H_MIN = 0.15;

const clampTo = (x, a, b) => (x < a ? a : x > b ? b : x);
const isFin = (n) => typeof n === 'number' && Number.isFinite(n);

function freezePattern(p) {
  return Object.freeze({ h: Object.freeze(p.h), a: Object.freeze(p.a) });
}

function randomPattern(r, n) {
  const h = [], a = [];
  for (let k = 0; k < n; k++) { h.push(H_MIN + (1 - H_MIN) * r()); a.push(r()); }
  return { h, a };
}

/**
 * Patterns for every row of a column: row 0 random from `seed`, each later row the row below plus a change.
 * `changeShare[j]` (0..1) is the share of bars that change a lot at row j; the rest drift by a few percent.
 * Returns frozen { rows: Pattern[], deltas: Pattern[] } where deltas[j] = rows[j] - rows[j - 1] (deltas[0] is zero).
 */
export function columnPatterns(seed, changeShare) {
  if (!Number.isInteger(seed)) throw new TypeError(`columnPatterns: seed must be an integer, got ${String(seed)}`);
  if (!Array.isArray(changeShare) || changeShare.length < 1) throw new TypeError('columnPatterns: changeShare must be a non-empty array (one entry per row)');
  changeShare.forEach((s, j) => {
    if (!isFin(s) || s < 0 || s > 1) throw new RangeError(`columnPatterns: changeShare[${j}] must be in 0..1, got ${String(s)}`);
  });
  const r = seededRng(seed);
  const rows = [randomPattern(r, BARS)];
  const deltas = [{ h: new Array(BARS).fill(0), a: new Array(BARS).fill(0) }];
  for (let j = 1; j < changeShare.length; j++) {
    const below = rows[j - 1];
    const h = [], a = [], dh = [], da = [];
    for (let k = 0; k < BARS; k++) {
      const big = r() < changeShare[j];
      const sh = big ? (r() - 0.5) * 1.1 : (r() - 0.5) * 0.06;
      const sa = big ? (r() - 0.5) * 0.9 : (r() - 0.5) * 0.04;
      const nh = clampTo(below.h[k] + sh, H_MIN, 1);
      const na = clampTo(below.a[k] + sa, 0, 1);
      h.push(nh); a.push(na); dh.push(nh - below.h[k]); da.push(na - below.a[k]);
    }
    rows.push({ h, a });
    deltas.push({ h: dh, a: da });
  }
  return Object.freeze({ rows: Object.freeze(rows.map(freezePattern)), deltas: Object.freeze(deltas.map(freezePattern)) });
}

/** Per-bar weight 0..1: how much a delta changes each bar, relative to its largest change. All 0 for a zero delta. */
export function changeWeights(delta) {
  const m = delta.h.map((dh, k) => Math.abs(dh) + 0.5 * Math.abs(delta.a[k]));
  const top = Math.max(0, ...m);
  return Object.freeze(m.map((v) => (top > 0 ? v / top : 0)));
}

/**
 * The pattern drawn on a "change" card: one bar per number (same count, same width as a cell), height and
 * brightness by how much that bar changes (square root, so the many small changes still read). Small changes still draw a short bar: every number gets a change.
 */
export function changePattern(delta) {
  const w = changeWeights(delta);
  return freezePattern({ h: w.map((v) => 0.2 + 0.8 * Math.sqrt(v)), a: w.map((v) => 0.3 + 0.7 * Math.sqrt(v)) });
}

/** below + u * (above - below), per bar. u is clamped to 0..1. */
export function mixPatterns(below, above, u) {
  if (!isFin(u)) throw new TypeError(`mixPatterns: u must be a finite number, got ${String(u)}`);
  if (below.h.length !== above.h.length) throw new RangeError('mixPatterns: patterns differ in length');
  const v = clampTo(u, 0, 1);
  return { h: below.h.map((x, k) => x + v * (above.h[k] - x)), a: below.a.map((x, k) => x + v * (above.a[k] - x)) };
}

/** Several patterns side by side, as one long strip (the embedding cell scrolls through one). */
export function joinPatterns(list) {
  if (!Array.isArray(list) || list.length === 0) throw new TypeError('joinPatterns: need at least one pattern');
  return freezePattern({ h: list.flatMap((p) => [...p.h]), a: list.flatMap((p) => [...p.a]) });
}

/** A strip of `tiles` random patterns from `seed`, ending in `last` (so the strip comes to rest on it). */
export function scrollStrip(seed, tiles, last) {
  if (!Number.isInteger(seed)) throw new TypeError(`scrollStrip: seed must be an integer, got ${String(seed)}`);
  if (!Number.isInteger(tiles) || tiles < 1 || tiles > 16) throw new RangeError(`scrollStrip: tiles must be an integer 1..16, got ${String(tiles)}`);
  const r = seededRng(seed);
  const list = [];
  for (let q = 0; q < tiles - 1; q++) list.push(randomPattern(r, BARS));
  list.push(last);
  return joinPatterns(list);
}

/** Texture width in px for a pattern of n bars. */
export const texWidth = (n) => Math.round(n * PITCH);

/**
 * Draw a pattern into RGBA bytes (white, alpha carries the bars), texture row 0 at the bottom.
 * alphaFloor as in the grid (theme.cell.barAlpha). `boost[k]` (optional, >= 0) adds brightness to bar k:
 * the bars a change touched light up as it merges. Writes into `out` when given (same size), else allocates.
 */
export function drawPattern(p, { alphaFloor, boost = null, out = null }) {
  if (!p || !Array.isArray(p.h) || !Array.isArray(p.a) || p.h.length !== p.a.length || p.h.length === 0) {
    throw new TypeError('drawPattern: pattern must be { h, a } arrays of one equal, non-zero length');
  }
  if (boost !== null && (!boost || boost.length !== p.h.length)) throw new TypeError('drawPattern: boost must have one entry per bar');
  if (!isFin(alphaFloor) || alphaFloor < 0 || alphaFloor > 1) throw new TypeError(`drawPattern: alphaFloor must be in 0..1, got ${String(alphaFloor)}`);
  const n = p.h.length;
  const W = texWidth(n);
  const px = out || new Uint8Array(W * TEX_H * 4);
  if (px.length !== W * TEX_H * 4) throw new RangeError('drawPattern: out has the wrong size');
  for (let i = 0; i < px.length; i += 4) { px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 0; }
  const span = 1 - alphaFloor;
  for (let k = 0; k < n; k++) {
    const hk = p.h[k], ak = p.a[k], bk = boost ? boost[k] : 0;
    if (!isFin(hk) || !isFin(ak) || !isFin(bk)) throw new TypeError(`drawPattern: bar ${k} is not finite`);
    const h = clampTo(hk, 0, 1) * ZONE;
    const a = Math.min(1, alphaFloor + span * clampTo(ak, 0, 1) + Math.max(0, bk));
    const x0 = k * PITCH + 1, x1 = x0 + BAR_W;
    const y0 = BASE - h, y1 = BASE;
    for (let cx = Math.floor(x0); cx < Math.min(W, Math.ceil(x1)); cx++) {
      const covX = Math.min(x1, cx + 1) - Math.max(x0, cx);
      if (covX <= 0) continue;
      for (let cy = Math.floor(y0); cy < Math.ceil(y1); cy++) {
        const covY = Math.min(y1, cy + 1) - Math.max(y0, cy);
        if (covY <= 0) continue;
        const idx = ((TEX_H - 1 - cy) * W + cx) * 4 + 3;
        px[idx] = Math.max(px[idx], Math.round(255 * a * covX * covY));
      }
    }
  }
  return px;
}
