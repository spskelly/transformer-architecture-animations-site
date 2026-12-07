// S1-09 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// Kept apart from scene.js so the timing can be unit tested in Node without a canvas
// (tests/unit/s1-09-what-is-stored-scene.test.mjs). Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - t is checked at the top of every cue (a NaN that slips through draws a broken frame, not an error);
//   - layout data is frozen.
// Facts (storyboard.md, Accuracy notes): 36 x 2,560 x 100,000 = 9.2 billion numbers, 18.4 GB at bf16;
// Qwen3-4B has 32 query heads sharing 8 key/value heads (4 per KV head); 147 kB per token and 14.7 GB at
// 100,000 tokens with sharing, 590 kB and 59 GB without (decimal units throughout: 147,456 and 589,824 bytes). The embedding row makes no keys or values.
import { seg, easeIO, easeOut, clamp, linearScale } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
/** Row 10 stands for layers 10 to 35. */
export const ROW_LABELS = Object.freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
export const EMB_ROW = 0;
/** The grid's parent sits this far down so the grid is centred on the origin (rows -5.5 to 5.5). */
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = 0;
export const SPACING_X = 2.2;              // createGrid's default column spacing
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;

/** Readout panel (beat 02). Sits above the stretched grid so the text never overlaps the columns. */
export const READOUT = Object.freeze({
  x: 11.5, y: [8.6, 7.7, 6.8], height: 0.72,
  lines: Object.freeze(['36 × 2,560 × 100,000', '= 9.2 billion numbers', '18.4 GB at bf16']),
  starts: Object.freeze([12.0, 13.2, 14.4]),
});

/** The compressed extension (beat 02): thin columns from just right of the grid to x = 30. Count is illustrative. */
export const COMPRESSED = Object.freeze({ count: 48, x0: colX(NX - 1) + SPACING_X * 0.9, x1: 30, bands: 6, label: '100,000 columns (compressed)' });

/** Column k of the extension: x centre, width and depth band. Spacing shrinks toward x1 so it reads as receding. */
export function compressedColumn(k) {
  if (!Number.isInteger(k) || k < 0 || k >= COMPRESSED.count) throw new RangeError(`s1-09 cues: compressed column ${String(k)} out of range`);
  const pos = (u) => COMPRESSED.x0 + (COMPRESSED.x1 - COMPRESSED.x0) * (1 - (1 - u) ** 1.7);
  const n = COMPRESSED.count;
  const x = pos(k / (n - 1));
  const next = k < n - 1 ? pos((k + 1) / (n - 1)) : x + (x - pos((k - 1) / (n - 1)));
  const w = Math.max(0.06, (next - x) * 0.72);
  const band = Math.min(COMPRESSED.bands - 1, Math.floor((k / n) * COMPRESSED.bands));
  return { x, w, band };
}

/** Strength of depth band b: the far columns fade toward the background. */
export function bandStrength(b) {
  if (!Number.isInteger(b) || b < 0 || b >= COMPRESSED.bands) throw new RangeError(`s1-09 cues: band ${String(b)} out of range`);
  return 1 - 0.85 * (b / (COMPRESSED.bands - 1));
}

/** KV cache stack (beat 03): one K and one V sliver per cell of layers 1 and up, at z = -4. */
export const STACK = Object.freeze({ z: -4, w: 1.55, h: 0.13, dy: 0.17, kOpacity: 0.95, vOpacity: 0.5 });

/** Head grouping (beat 04). Shared side on the right, unshared on the left. */
export const HEADS = Object.freeze({
  query: 32, kvShared: 8, perKv: 4, spacing: 0.27, glyph: 0.22, strip: 0.09,
  qY: 2, kvY: -1, sharedX: 5.0, unsharedX: -5.0, readoutY: -2.0, titleY: 3.1,
});
/** On-screen per-token readouts under each side (beat 04). Decimal kB, matching the GB bars: 147,456 and 589,824 bytes. */
export const HEAD_READOUTS = Object.freeze({ shared: '147 kB per token', unshared: '590 kB per token' });
/** Which KV head query head k reads: 4 to 1 when shared, 1 to 1 without sharing. */
export function kvOf(k, shared) {
  if (!Number.isInteger(k) || k < 0 || k >= HEADS.query) throw new RangeError(`s1-09 cues: query head ${String(k)} out of range`);
  return shared ? Math.floor(k / HEADS.perKv) : k;
}
export function queryX(k, shared) {
  kvOf(k, shared);
  return (shared ? HEADS.sharedX : HEADS.unsharedX) + (k - (HEADS.query - 1) / 2) * HEADS.spacing;
}
/** x of KV head g: under the middle of its four query heads when shared, under its one query head without. */
export function kvX(g, shared) {
  const n = shared ? HEADS.kvShared : HEADS.query;
  if (!Number.isInteger(g) || g < 0 || g >= n) throw new RangeError(`s1-09 cues: KV head ${String(g)} out of range`);
  const c = shared ? HEADS.sharedX : HEADS.unsharedX;
  const mid = shared ? g * HEADS.perKv + (HEADS.perKv - 1) / 2 : g;
  return c + (mid - (HEADS.query - 1) / 2) * HEADS.spacing;
}

/** Bars (beat 05): linear axis from 0 GB, to scale. */
export const BARS = Object.freeze({
  x0: -6, size: 16, max: 60, h: 0.9,
  shared: Object.freeze({ value: 14.7, y: 4.6, label: 'with sharing', text: '14.7 GB' }),
  unshared: Object.freeze({ value: 59, y: 1.6, label: 'without', text: '59 GB' }),
  bracketY: 3.1, ratio: 4,
});
const barScale = linearScale({ min: 0, max: BARS.max, size: BARS.size });
/** Bar length in world units for a value in GB (throws outside 0..60, so a bad number cannot draw). */
export const barLength = (gb) => barScale(gb);

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-09 cues: t must be a finite number, got ${String(t)}`);
}
function needCell(i, j) {
  if (!Number.isInteger(i) || i < 0 || i >= NX || !Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-09 cues: cell (${String(i)}, ${String(j)}) out of range`);
}

// ---------- the two compute waves ----------

/** When cell (i, j) is computed in wave 1 (beat 01: 1.0 to 6.0 s) or wave 2 (beat 03: 18.4 to 24.0 s). */
export function waveStart(wave, i, j) {
  needCell(i, j);
  if (wave === 1) return 1.0 + j * 0.4 + i * 0.045;
  if (wave === 2) return 18.4 + j * 0.38 + i * 0.04;
  throw new RangeError(`s1-09 cues: wave must be 1 or 2, got ${String(wave)}`);
}
/** Lit then gone: up in 0.12 s, held briefly, back to 0 by 0.75 s after the cell is computed. */
export function pulse(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError(`s1-09 cues: pulse needs a finite number, got ${String(x)}`);
  if (x <= 0) return 0;
  return seg(x, 0, 0.12) * (1 - easeIO(seg(x, 0.25, 0.75)));
}
/** Beat 02: the hypothetical "kept whole" grid, filled at low strength, then gone to outlines. */
export function keptFill(t) {
  needT(t);
  return 0.3 * easeIO(seg(t, 9.4, 10.4)) * (1 - easeIO(seg(t, 16.0, 17.4)));
}
/** When the grid starts to leave in beat 04: column by column, top rows a little first. */
function exitStart(i, j) { return 26.9 + i * 0.08 + (NY - 1 - j) * 0.025; }

export function cellBuild(t, i, j) {
  needT(t); needCell(i, j);
  const a = waveStart(1, i, j);
  const e = exitStart(i, j);
  return easeOut(seg(t, a, a + 0.35)) * (1 - easeIO(seg(t, e, e + 0.6)));
}
export function columnDim(t, i) {
  needT(t);
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-09 cues: column ${String(i)} out of range`);
  return 1;
}
export function cellGlow(t, i, j) {
  needT(t); needCell(i, j);
  return clamp(Math.max(pulse(t - waveStart(1, i, j)), pulse(t - waveStart(2, i, j)), keptFill(t)));
}
export function tokenOpacity(t, i) {
  needT(t);
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-09 cues: column ${String(i)} out of range`);
  return easeOut(seg(t, 0.6, 2.0)) * (1 - easeIO(seg(t, 26.9 + i * 0.08, 27.5 + i * 0.08)));
}
export function rowLabelOpacity(t) {
  needT(t);
  return 0.9 * easeOut(seg(t, 1.0, 2.6)) * (1 - easeIO(seg(t, 26.8, 27.4)));
}
/** Grid slides aside (left and back) as the head diagram takes the centre. */
export function gridSlide(t) {
  needT(t);
  const u = easeIO(seg(t, 26.8, 28.2));
  return { x: -7 * u, z: -2.5 * u };
}
/** The wave front: a thin line that climbs with the compute wave. y in grid rows. */
export function scanLine(t) {
  needT(t);
  const w1 = seg(t, 0.9, 1.3) * (1 - seg(t, 5.7, 6.3));
  if (w1 > 0) return { y: clamp((t - 1.15) / 0.4, -0.4, NY - 0.6), alpha: w1 };
  const w2 = seg(t, 18.3, 18.7) * (1 - seg(t, 22.7, 23.3));
  if (w2 > 0) return { y: clamp((t - 18.55) / 0.38, -0.4, NY - 0.6), alpha: w2 };
  return { y: 0, alpha: 0 };
}
/** Discarded specks of cell (i, j): life 0..1 after the cell fades, or -1 when none are in flight. */
export function emberLife(t, i, j) {
  needT(t); needCell(i, j);
  for (const wave of [1, 2]) {
    const x = t - (waveStart(wave, i, j) + 0.3);
    if (x > 0 && x < 1.1) return x / 1.1;
  }
  return -1;
}

// ---------- beat 02: the stretched grid and the readout ----------

/** Rise-in of compressed column k (left to right, 9.4 to 12.0 s), then it collapses, far end first. */
export function compressedReveal(t, k) {
  needT(t);
  const n = COMPRESSED.count;
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new RangeError(`s1-09 cues: compressed column ${String(k)} out of range`);
  const s = 9.4 + 2.1 * (k / (n - 1));
  const e = 17.4 + 0.6 * ((n - 1 - k) / (n - 1));
  return easeOut(seg(t, s, s + 0.5)) * (1 - easeIO(seg(t, e, e + 0.6)));
}
/** Outline strength of the extension (multiplied by the theme's edge opacity). */
export function compressedEdge(t) {
  needT(t);
  return easeIO(seg(t, 9.4, 10.0)) * (1 - easeIO(seg(t, 17.6, 18.6)));
}
export function compressedLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 11.0, 11.8)) * (1 - easeIO(seg(t, 16.6, 17.4)));
}
/** Readout line n: fades and rises in at its start (the product before its totals), out at 17.0 to 17.6 s. */
export function readoutOpacity(t, n) {
  needT(t);
  if (!Number.isInteger(n) || n < 0 || n >= READOUT.starts.length) throw new RangeError(`s1-09 cues: readout line ${String(n)} out of range`);
  const s = READOUT.starts[n];
  return easeOut(seg(t, s, s + 0.6)) * (1 - easeIO(seg(t, 17.0, 17.6)));
}
export function readoutRise(t, n) {
  needT(t);
  if (!Number.isInteger(n) || n < 0 || n >= READOUT.starts.length) throw new RangeError(`s1-09 cues: readout line ${String(n)} out of range`);
  const s = READOUT.starts[n];
  return 0.35 * (1 - easeOut(seg(t, s, s + 0.7)));
}

// ---------- beat 03: the KV cache ----------

/**
 * K and V slivers of cell (i, j): `appear` 0..1 as they peel off the cell, `p` 0..1 along the slide back
 * to the stack. The embedding row makes no keys or values: (i, 0) is always { appear: 0, p: 0 }.
 */
export function sliver(t, i, j) {
  needT(t); needCell(i, j);
  if (j === EMB_ROW) return { appear: 0, p: 0 };
  const a = waveStart(2, i, j);
  return { appear: easeOut(seg(t, a + 0.08, a + 0.3)), p: easeIO(seg(t, a + 0.15, a + 1.1)) };
}
/** Whole cache: up through beat 03, fades as it slides aside in beat 04. */
export function cacheAlpha(t) {
  needT(t);
  return 1 - easeIO(seg(t, 27.0, 28.0));
}
export function cacheSlide(t) {
  needT(t);
  const u = easeIO(seg(t, 26.8, 28.2));
  return { x: 7 * u, z: -2.5 * u };
}
/** Top of the stack's frame, in grid rows: follows the highest layer whose slivers have landed. */
export function stackTop(t) {
  needT(t);
  return clamp((t - 19.0) / 0.38, 1, NY - 1) + 0.5;
}
export function stackFrameAlpha(t) {
  needT(t);
  return easeOut(seg(t, 18.8, 19.6)) * cacheAlpha(t);
}
export function cacheLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 19.6, 20.4)) * cacheAlpha(t);
}

// ---------- beat 04: the head grouping ----------

export function diagramAlpha(t) {
  needT(t);
  return 1 - easeIO(seg(t, 35.6, 36.4));
}
function needSide(shared) {
  if (typeof shared !== 'boolean') throw new TypeError(`s1-09 cues: shared must be a boolean, got ${String(shared)}`);
}
/** Query glyph k pops in: shared side first (27.2 s), then the unshared side (30.8 s). */
export function queryAppear(t, k, shared) {
  needT(t); needSide(shared); kvOf(k, shared);
  const s = shared ? 27.2 + k * 0.025 : 30.8 + k * 0.012;
  return easeOut(seg(t, s, s + 0.35)) * diagramAlpha(t);
}
export function kvAppear(t, g, shared) {
  needT(t); needSide(shared); kvX(g, shared);
  const s = shared ? 28.2 + g * 0.08 : 31.0 + g * 0.012;
  return easeOut(seg(t, s, s + 0.35)) * diagramAlpha(t);
}
/** Link from query head k down to its KV head: drawn 28.6 to 30.5 s (shared) and 31.3 to 32.5 s (unshared). */
export function linkDraw(t, k, shared) {
  needT(t); needSide(shared); kvOf(k, shared);
  const s = shared ? 28.6 + k * 0.045 : 31.3 + k * 0.025;
  return easeIO(seg(t, s, s + (shared ? 0.5 : 0.4)));
}
/** Once drawn, each shared KV head pulses in turn with its four links: one KV head feeds four query heads. */
export function groupPulse(t, g) {
  needT(t); kvX(g, true);
  const x = t - 30.6 - g * 0.28;
  if (x <= 0) return 0;
  const ph = x % 2.6;
  return Math.exp(-((ph - 0.3) ** 2) / 0.03) * seg(t, 30.6, 31.0) * diagramAlpha(t);
}
export function titleOpacity(t, shared) {
  needT(t); needSide(shared);
  const s = shared ? 27.2 : 30.8;
  return easeOut(seg(t, s, s + 0.6)) * diagramAlpha(t);
}
export function headRowLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 27.4, 28.0)) * diagramAlpha(t);
}
export function headReadoutOpacity(t) {
  needT(t);
  return easeOut(seg(t, 33.0, 33.6)) * diagramAlpha(t);
}

// ---------- beat 05: the bars ----------

/** Both bars grow on the same clock (36.4 to 39.0 s), so their lengths keep the 4 to 1 ratio throughout. */
export function barGrow(t) {
  needT(t);
  return easeIO(seg(t, 36.4, 39.0));
}
export function barLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 36.2, 36.9));
}
export function barValueOpacity(t) {
  needT(t);
  return easeOut(seg(t, 38.6, 39.3));
}
/** Bracket along the long bar: the line draws from 40.0 s, ticks at each 14.7 GB step, then "4x". */
export function bracketDraw(t) {
  needT(t);
  return easeIO(seg(t, 40.0, 40.9));
}
export function bracketTick(t, m) {
  needT(t);
  if (!Number.isInteger(m) || m < 0 || m > BARS.ratio) throw new RangeError(`s1-09 cues: tick ${String(m)} out of range`);
  const s = 40.0 + m * 0.2;
  return easeOut(seg(t, s, s + 0.3));
}
export function fourXOpacity(t) {
  needT(t);
  return easeOut(seg(t, 40.9, 41.5));
}

/** Background dust drift: a slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
