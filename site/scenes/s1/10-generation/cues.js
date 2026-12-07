// Timing and layout cues for S1-10 (generation). Pure functions of t, in real seconds as played; no clocks,
// no Math.random, no state kept between calls. Kept apart from scene.js so the timing can be tested in Node
// (tests/unit/s1-10-generation-scene.test.mjs). Times follow the storyboard's "Visible per beat" table.
//
// Coordinates: grid-local for the grid, cache, slivers, chips and tag (row j sits at y = j, the scene shifts
// the group down by WORLD_Y so the grid centres on the origin); world for the triangle and its text.
import { seg, easeIO, easeOut, clamp, lerp } from 'core';

const freeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) freeze(v);
  return Object.freeze(o);
};

export const TOKENS = freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;           // 7 column slots
export const PROMPT = 5;                   // "The cat sat on the"
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
export const TOP = NY - 1;
/** Row 10 stands for layers 10 to 35; its ellipsis keeps the stack reading as 36 layers. */
export const ROW_LABELS = freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
/** The grid's parent sits this far down so the grid is centred on the origin (rows -5.5 to 5.5). */
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = 9;
const SPACING_X = 2.2;                     // gridLayout default
/** Next-token chip: world y = 6.4 (storyboard), in grid-local units. */
export const CHIP_Y = 6.4 - WORLD_Y;
/** Chip depth: in front of the grid's arcs (ARC_Z 0.65) so it reads on top while it travels. */
const CHIP_Z = 1.1;
/** KV cache stack depth (storyboard: z = -4, as in scene 9). */
export const CACHE_Z = -4;

export const TEXT = freeze({
  readout: 'about 5 x 10^9 query-key pairs per head, per layer, at 100k',
  // One storyboard line, split in two: makeLabel takes at most 64 characters.
  list: ['FlashAttention, paged attention,', 'quantized KV cache, sliding-window attention'],
  tag: 'cached, not recomputed',
  triangle: 'N x N, half filled',
  cache: 'KV cache',
});

/** Prefill: every prompt column builds together, row by row, rows rising 0.7 s each, done at 6.5 s. */
export const PREFILL = freeze({ build: [1.2, 6.5], rise: 0.7 });
const PREFILL_STEP = (PREFILL.build[1] - PREFILL.build[0] - PREFILL.rise) / (NY - 1);

/**
 * Decode, one entry per generated token: the top of column `from` lights (glow), a chip forms above it
 * (form), arcs over and drops to the bottom of column `col` (move), then the column builds bottom to top
 * (build). `rise` is one row's rise time, `dur` one arc's flight. Column 6 runs faster than column 5.
 */
export const DECODE = freeze([
  { col: 5, from: 4, token: 'mat', glow: [9.4, 9.8], form: [9.8, 11.0], move: [11.0, 12.6], build: [12.8, 17.0], rise: 0.5, dur: 0.36 },
  { col: 6, from: 5, token: '.', glow: [18.8, 19.0], form: [19.0, 19.7], move: [19.7, 20.8], build: [20.9, 24.6], rise: 0.42, dur: 0.3 },
]);

/** Columns 0 to 5 hold at this strength from beat 3 on (visibly not rebuilt); column 6 joins them in beat 4. */
const HOLD = 0.5;
const SLIVER_FLIGHT = 0.55;                // a K or V sliver's flight from its cell back to the cache
const READ_HOLD = 0.6;                     // a cache read pulse: full decay window starts this long after arrival

/**
 * Attention triangle (world units): top-left corner at (x0, yTop), side grows side0 -> side1 while N grows
 * n0 -> n1 (n1 is illustrative). Rows of the 7 x 7 light one by one in `draw`; the whole grows in `grow`.
 */
export const TRI = freeze({
  x0: 9.6, yTop: 5.0, n0: 7, n1: 36, side0: 4.9, side1: 8.6,
  frameIn: [27.9, 28.5], draw: [28.2, 31.0], rowStep: 0.38, kStep: 0.025, pop: 0.28,
  grow: [31.5, 35.2], label: [31.6, 32.4],
});

/** Background dust: count, seed and spread only. Colour, opacity, size and blending come from materials.points(). */
export const DUST = freeze({ count: 520, seed: 9, spread: [60, 30, 16], x0: 4, z0: -13 });

// ---------- checks ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-10 cues: t must be a finite number, got ${String(t)}`);
}
function needCol(i) {
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-10 cues: column must be an integer 0..${NX - 1}, got ${String(i)}`);
}
function needCell(i, j) {
  needCol(i);
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-10 cues: row must be an integer 0..${NY - 1}, got ${String(j)}`);
}
function needDecode(d) {
  if (!DECODE.includes(d)) throw new TypeError('s1-10 cues: chip state needs one of the DECODE entries');
}
function needTriIndex(q, k) {
  for (const v of [q, k]) if (!Number.isInteger(v) || v < 0 || v >= TRI.n1) throw new RangeError(`s1-10 cues: triangle index must be an integer 0..${TRI.n1 - 1}, got ${String(v)}`);
}

/** A flash over u in 0..1: quick rise to 1 by u = 0.15, eased fall to 0 at u = 1, exactly 0 outside. */
function bump(u) {
  if (u <= 0 || u >= 1) return 0;
  return u < 0.15 ? easeOut(u / 0.15) : 1 - easeIO((u - 0.15) / 0.85);
}

const decodeOf = (i) => DECODE.find((d) => d.col === i);

// ---------- layout ----------

/** Grid-local x of column i (gridLayout: spacing 2.2, centred). */
export function colX(i) {
  needCol(i);
  return (i - (NX - 1) / 2) * SPACING_X;
}

/** Time cell (i, j) starts rising: all prompt columns share one clock (prefill), new columns their own (decode). */
export function rowStart(i, j) {
  needCell(i, j);
  if (i < PROMPT) return PREFILL.build[0] + j * PREFILL_STEP;
  const d = decodeOf(i);
  return d.build[0] + j * ((d.build[1] - d.build[0] - d.rise) / (NY - 1));
}
const riseOf = (i) => (i < PROMPT ? PREFILL.rise : decodeOf(i).rise);

// ---------- grid ----------

export function cellBuild(t, i, j) {
  needT(t);
  const s = rowStart(i, j);
  return easeOut(seg(t, s, s + riseOf(i)));
}

/** Column visibility. Never brightens after beat 1: held columns are cached, not recomputed. */
export function columnDim(t, i) {
  needT(t);
  needCol(i);
  const k = i < 6 ? easeIO(seg(t, 18.8, 19.8)) : easeIO(seg(t, 26.6, 28.0));
  return 1 - (1 - HOLD) * k;
}

/** Start of triangle row q's lighting (rows of the 7 x 7). */
const triRowStart = (q) => TRI.draw[0] + q * TRI.rowStep;

/**
 * Flow glow of cell (i, j): the hand-off top cell before each chip forms; a flash as each cell lands
 * (prompt cells weaker, prefill); and in beat 4 a soft pulse on column q as triangle row q lights.
 * Every term has finite support, so a held column is exactly dark while a later column is added.
 */
export function cellGlow(t, i, j) {
  needT(t);
  needCell(i, j);
  let g = 0;
  for (const d of DECODE) {
    if (i === d.from && j === TOP) g += easeOut(seg(t, d.glow[0], d.glow[1])) * (1 - easeIO(seg(t, d.move[0], d.move[0] + 0.6)));
  }
  const s = rowStart(i, j);
  g += (i < PROMPT ? 0.55 : 0.9) * bump(seg(t, s, s + 0.9));
  if (i < TRI.n0) {
    const r = triRowStart(i);
    g += 0.45 * bump(seg(t, r, r + 0.9));
  }
  return Math.min(1, g);
}

/** Token label under column i: prompt labels early; a new token's label as its chip lands. */
export function tokenOpacity(t, i) {
  needT(t);
  needCol(i);
  const d = decodeOf(i);
  const on = d ? easeOut(seg(t, d.move[1], d.move[1] + 0.6)) : easeOut(seg(t, 0.6, 2.2));
  return on * columnDim(t, i);
}

export function rowLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 1.0, 2.8)) * 0.9;
}

// ---------- attention bundles ----------

function bundle(kind, layer, src, t0, dur, stagger, strength, outAfter) {
  const targets = Array.from({ length: src }, (_, k) => src - 1 - k);   // nearest first
  return { kind, layer, src, targets, t0, dur, stagger, strength, fadeIn: [t0 - 0.06, t0], fadeOut: [t0 + outAfter, t0 + outAfter + 0.3] };
}

/** Prefill: at every layer row, every prompt position attends to the ones before it, all together. */
export const PREFILL_BUNDLES = freeze((() => {
  const out = [];
  for (let j = 1; j < NY; j++) for (let src = 1; src < PROMPT; src++) out.push(bundle('prefill', j, src, rowStart(0, j) + 0.18, 0.3, 0.03, 0.55, 0.5));
  return out;
})());

/** Decode: each row of a new column reaches every cached column at that same row. */
export const DECODE_BUNDLES = freeze((() => {
  const out = [];
  for (const d of DECODE) for (let j = 1; j < NY; j++) out.push(bundle('decode', j, d.col, rowStart(d.col, j) + 0.08, d.dur, 0.035, 0.85, 0.65));
  return out;
})());

export const BUNDLES = freeze([...PREFILL_BUNDLES, ...DECODE_BUNDLES]);

export function bundleAlpha(b, t) {
  needT(t);
  return b.strength * seg(t, b.fadeIn[0], b.fadeIn[1]) * (1 - seg(t, b.fadeOut[0], b.fadeOut[1]));
}

/** Options for createAttentionBundle, in real seconds (default timeScale 1). */
export function bundleOptions(b) {
  return { t0: b.t0, dur: b.dur, stagger: b.stagger, alpha: (t) => bundleAlpha(b, t) };
}

// ---------- KV cache ----------

const sliverLaunch = (i, j) => rowStart(i, j) + riseOf(i) * 0.7;

/** K and V sliver of cell (i, j) flying back to the cache: u is flight progress. No sliver from the embedding row. */
export function sliver(t, i, j) {
  needT(t);
  needCell(i, j);
  if (j === 0) return { u: 0, visible: false };
  const a = sliverLaunch(i, j);
  const u = seg(t, a, a + SLIVER_FLIGHT);
  return { u, visible: u > 0 && u < 1 };
}

/** Cache tile (i, j): appears as its sliver lands and stays (the cache persists). */
export function kvBuild(t, i, j) {
  needT(t);
  needCell(i, j);
  if (j === 0) return 0;
  const land = sliverLaunch(i, j) + SLIVER_FLIGHT;
  return easeOut(seg(t, land - 0.05, land + 0.3));
}

/** Read pulse on cache tile (i, j) when a decode arc lands on that column at that row. */
export function cacheRead(t, i, j) {
  needT(t);
  needCell(i, j);
  let p = 0;
  for (const b of DECODE_BUNDLES) {
    if (b.layer !== j) continue;
    const k = b.targets.indexOf(i);
    if (k < 0) continue;
    const at = b.t0 + k * b.stagger + b.dur;
    if (t < at || t > at + READ_HOLD + 0.6) continue;
    p = Math.max(p, Math.exp(-(t - at) * 3) * (1 - seg(t, at + READ_HOLD, at + READ_HOLD + 0.6)));
  }
  return clamp(p);
}

/** Number of columns with anything in the cache. */
export function cacheColumns(t) {
  needT(t);
  let n = 0;
  for (let i = 0; i < NX; i++) if (kvBuild(t, i, 1) > 0) n += 1;
  return n;
}

// ---------- next-token chip ----------

/**
 * Chip d at time t (grid-local): rises out of the top of column d.from to CHIP_Y while it forms, arcs over
 * to column d.col, drops to its bottom row, then swells and fades as that cell rises (it becomes the
 * embedding cell). Never right of d.col.
 */
export function chipState(t, d) {
  needT(t);
  needDecode(d);
  const f = easeOut(seg(t, d.form[0], d.form[1]));
  const u = seg(t, d.move[0], d.move[1]);
  const xa = colX(d.from), xb = colX(d.col);
  let x = xa, y = lerp(TOP + 0.3, CHIP_Y, f);
  if (t >= d.move[0]) {
    const h = easeIO(clamp(u / 0.42));
    const drop = easeIO(clamp((u - 0.42) / 0.58));
    x = lerp(xa, xb, h);
    y = lerp(CHIP_Y + 0.7 * Math.sin(Math.PI * h), 0, drop);
    if (u >= 1) { x = xb; y = 0; }
  }
  const fade = easeIO(seg(t, d.move[1], d.build[0] + 0.5));
  const opacity = f * (1 - fade);
  const scale = 0.7 + 0.3 * f + 0.12 * Math.sin(Math.PI * f) + 0.35 * fade;
  const z = CHIP_Z + 0.5 * Math.sin(Math.PI * u);
  return { opacity, x, y, z, scale };
}

/** "cached, not recomputed" tag over columns 0 to 5, beat 3 only. */
export function tagAlpha(t) {
  needT(t);
  return easeOut(seg(t, 20.4, 21.2)) * (1 - easeIO(seg(t, 26.6, 27.4)));   // after the "." chip has left the top
}

// ---------- attention triangle ----------

/** Triangle size at t: continuous N (nf), side length, square pitch, frame and label opacity. */
export function triFrame(t) {
  needT(t);
  const g = easeIO(seg(t, TRI.grow[0], TRI.grow[1]));
  const nf = g >= 1 ? TRI.n1 : lerp(TRI.n0, TRI.n1, g);
  const side = lerp(TRI.side0, TRI.side1, g);
  return { nf, side, cell: side / nf, frameAlpha: easeOut(seg(t, TRI.frameIn[0], TRI.frameIn[1])), labelAlpha: 0.85 * easeOut(seg(t, TRI.label[0], TRI.label[1])) };
}

/** Square counts for an n x n causal grid: filled on and below the diagonal. */
export function triangleLayout(n) {
  if (!Number.isInteger(n) || n < 0 || n > TRI.n1) throw new RangeError(`s1-10 cues: triangle size must be an integer 0..${TRI.n1}, got ${String(n)}`);
  return { n, filled: (n * (n + 1)) / 2, empty: n === 0 ? 0 : (n * (n - 1)) / 2 };   // n = 0 gave -0
}

const presence = (nf, q, k) => clamp(nf - Math.max(q, k));

/** Fill of square (q = query row, k = key column), 0..1. Always 0 above the diagonal (k > q). */
export function triFill(t, q, k) {
  needT(t);
  needTriIndex(q, k);
  if (k > q) return 0;
  if (q < TRI.n0) {
    const s = triRowStart(q) + k * TRI.kStep;
    return easeOut(seg(t, s, s + TRI.pop));
  }
  return presence(triFrame(t).nf, q, k);
}

/** Muted empty square above the diagonal, 0..1 (0 on and below it). */
export function triEmpty(t, q, k) {
  needT(t);
  needTriIndex(q, k);
  if (k <= q) return 0;
  const f = triFrame(t);
  return f.frameAlpha * presence(f.nf, q, k);
}

export function readoutAlpha(t) {
  needT(t);
  return easeOut(seg(t, 36.6, 37.4));
}

/** Methods list, line 0 at 39.0 s and line 1 0.5 s later, muted at 80%. */
export function listAlpha(t, line) {
  needT(t);
  if (line !== 0 && line !== 1) throw new RangeError(`s1-10 cues: list line must be 0 or 1, got ${String(line)}`);
  const a = 39.0 + line * 0.5;
  return 0.8 * easeOut(seg(t, a, a + 0.8));
}

/** Background dust drift: slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
