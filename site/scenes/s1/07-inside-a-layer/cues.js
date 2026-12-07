// S1-07 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// Kept apart from scene.js so the timing can be unit tested in Node without a canvas. Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - check t at the top of every cue (a NaN that slips through draws a broken frame, not an error);
//   - layout data is frozen, so nothing can change it at run time.
// Layout deviations from the storyboard (all listed in the report):
//   - matrix names sit on their slabs, not beside them (beside, they collided with the feed lines);
//   - gate_proj and up_proj are offset in y as well as z so both read from the front camera;
//   - down_proj sits at y = 3.0 with its 1.8-wide output strip at y = 3.6, so the output joins the bus
//     at the storyboard's "+" (-5, 3.6);
//   - the gate's element-wise multiply sits at the right end of the two slabs, and the product enters
//     the neuron band from the right;
//   - the blocks are wider than the storyboard's centre suggests (x -4.6 to 7.6) to hold the labels.
import { seg, easeOut, easeIO, clamp, seededRng, CELL } from 'core';

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

// ---------- facts ----------
export const D_MODEL = 2560;
export const PER_LAYER = 9728;               // MLP neurons per layer (gate_proj and up_proj output width)
export const BAR_W = CELL.w;                 // 1.8: the barcode width that stands for 2,560
export const RATIO = PER_LAYER / D_MODEL;    // 3.8
export const WIDE_W = BAR_W * RATIO;         // 6.84, to scale against the barcode
export const BAND_COLS = 512;
export const BAND_ROWS = 19;                 // 512 x 19 = 9,728
export const BAND_H = 0.36;

// ---------- layout ----------
export const BUS = deepFreeze({ x: -5, y0: -5, y1: 5, midY: -0.15, w: 0.07 });
export const ATTN = deepFreeze({ cx: 1.5, cy: -2.55, x0: -4.6, x1: 7.6, y0: -4.65, y1: -0.45 });
export const MLP = deepFreeze({ cx: 1.5, cy: 2.43, x0: -4.6, x1: 7.6, y0: 0.3, y1: 4.55 });
/** The diagram's frame: where the opened cell lands. */
export const FRAME = deepFreeze({ cx: 0.8, cy: 0, w: 14.4, h: 11.6 });
/** The ghost of the standard grid far behind, and the cell that opens. */
export const GRID = deepFreeze({ cols: 7, rows: 12, sx: 2.2, sy: 1, z: -12, cx: -0.5, cy: 0, hiCol: 3, hiRow: 6 });

export const SLABS = deepFreeze({
  W_q: { x: -1.3, y: -3.8, z: 0, w: 1.5, h: 0.5, block: 'attention' },
  W_k: { x: 0.6, y: -3.8, z: 0, w: 1.5, h: 0.5, block: 'attention' },
  W_v: { x: 2.5, y: -3.8, z: 0, w: 1.5, h: 0.5, block: 'attention' },
  o_proj: { x: 0, y: -1.2, z: 0, w: 1.6, h: 0.4, block: 'attention' },
  gate_proj: { x: 1, y: 1.25, z: 0.5, w: BAR_W, h: 0.4, block: 'mlp' },
  up_proj: { x: 1, y: 0.62, z: -0.5, w: BAR_W, h: 0.4, block: 'mlp' },
  down_proj: { x: 1, y: 3.0, z: 0, w: WIDE_W, h: 0.4, block: 'mlp' },
});
export const SLAB_NAMES = Object.freeze(Object.keys(SLABS));
const SLAB_ORDER = Object.freeze(Object.fromEntries(SLAB_NAMES.map((n, i) => [n, i])));

/** The two writers into the stream, bottom to top, and the y where each joins the bus. */
export const WRITERS = deepFreeze([{ name: 'o_proj', y: -1.2 }, { name: 'down_proj', y: 3.8 }]);
/** The two readers (feeds off the bus); they never end in a "+". */
export const READERS = deepFreeze([{ name: 'attn', y: -4.4 }, { name: 'mlp', y: 0.935 }]);
const WRITER_NAMES = Object.freeze(WRITERS.map((w) => w.name));
const READER_NAMES = Object.freeze(READERS.map((r) => r.name));

export const BAND_Y = 2.2;
export const OUT_Y = 3.8;   // fix round 1: was 3.6 with a 0.12 strip, which read as garbled text under the narrowing wedge
export const OUT_H = 0.3;
export const MULT = deepFreeze({ x: 4.95, y: 0.935, r: 0.22 });
/** Where the query, key and value marks settle above W_q, W_k and W_v. */
export const MARK_Y = -3.27;
export const QUERY_PT = Object.freeze([SLABS.W_q.x, MARK_Y, 0.05]);

/** The traced neuron of beat 5: column 460 of 512 (right part of the band), middle row. */
export const NEURON_K = 460 * BAND_ROWS + 9;

/** Background dust: count and seed only. Colour, opacity, size and blending come from materials.points(). */
export const DUST = deepFreeze({ count: 260, seed: 11, spread: [44, 26, 14], z0: -18 });
export const BUS_PACKETS = 4;
export const GHOST_N = 3;
export const BAR_SEED = 731;

export const LABEL_TEXT = deepFreeze({
  attention: 'attention', mlp: 'MLP', otherCols: 'other columns', writes: 'writes to the stream',
  w2560: '2,560', w9728: '9,728', neurons: '9,728 neurons', illus: 'illustrative activations',
  col1: 'one neuron\'s write:', col2: 'its column of down_proj',
});

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-07 cues: t must be a finite number, got ${String(t)}`);
}
function needIndex(k, n, what) {
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new RangeError(`s1-07 cues: ${what} must be an integer 0..${n - 1}, got ${String(k)}`);
}
function needOne(v, list, what) {
  if (!list.includes(v)) throw new RangeError(`s1-07 cues: ${what} must be one of ${list.join(', ')}, got ${String(v)}`);
}
const bump = (t, a, b) => Math.sin(Math.PI * seg(t, a, b));

/**
 * The ghost columns ("other columns") of the attention block: n small columns between the bus barcode and
 * W_q, left to right. n may be 0 (none) up to 6.
 */
export function ghostLayout(n) {
  if (!Number.isInteger(n) || n < 0 || n > 6) throw new RangeError(`s1-07 cues: ghost count must be an integer 0..6, got ${String(n)}`);
  const left = -3.75, right = -2.25;
  const pitch = n > 0 ? (right - left) / n : 0;
  const w = Math.min(0.42, pitch * 0.7);
  return deepFreeze(Array.from({ length: n }, (_, k) => ({ x: left + pitch * (k + 0.5), y: -2.5, w, h: 1.0 })));
}
export const GHOSTS = ghostLayout(GHOST_N);

/** Neuron k's place in the band, relative to the band centre: column-major, 512 columns by 19 rows. */
export function bandLocal(k) {
  needIndex(k, PER_LAYER, 'neuron index');
  const c = Math.floor(k / BAND_ROWS), r = k % BAND_ROWS;
  return [((c + 0.5) / BAND_COLS) * WIDE_W - WIDE_W / 2, ((r + 0.5) / BAND_ROWS) * BAND_H - BAND_H / 2];
}

let actCache = null;
/** Illustrative activations, one per neuron, seeded (the same every call); the traced neuron is pinned bright. */
export function activations() {
  if (actCache === null) {
    const r = seededRng(4099);
    const a = new Float32Array(PER_LAYER);
    for (let k = 0; k < PER_LAYER; k++) {
      const base = r() ** 2.6 * 0.8;
      a[k] = r() < 0.012 ? 0.86 + 0.14 * r() : base;
    }
    a[NEURON_K] = 1;
    actCache = a;
  }
  return actCache.slice();
}

/** The point at fraction u (by length) along a polyline of [x, y, z] points; u is clamped to 0..1. */
export function pointOnPolyline(pts, u) {
  if (!Array.isArray(pts) || pts.length === 0) throw new TypeError('s1-07 cues: polyline needs at least one point');
  for (const p of pts) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new TypeError('s1-07 cues: polyline points must be [x, y, z] finite numbers');
  }
  needT(u);
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    lens.push(d);
    total += d;
  }
  if (total === 0) return [...pts[0]];
  let s = clamp(u) * total;
  for (let i = 0; i < lens.length; i++) {
    if (s <= lens[i] || i === lens.length - 1) {
      const w = lens[i] === 0 ? 0 : Math.min(1, s / lens[i]);
      return [0, 1, 2].map((c) => pts[i][c] + (pts[i + 1][c] - pts[i][c]) * w);
    }
    s -= lens[i];
  }
  return [...pts.at(-1)];
}

// ---------- cues ----------

/** Fade-out over 47 to 48 s (was 44 to 45; the scene runs 3 s longer for the plain hand-off, narrative rewrite). */
export function outro(t) {
  needT(t);
  return 1 - seg(t, 47, 48);
}

/** The ghost grid far behind (muted once the cell has opened) and its highlighted cell. */
export function ghostGrid(t) {
  needT(t);
  const o = outro(t);
  const grid = (0.55 + 0.45 * easeOut(seg(t, 0, 0.8))) * (1 - 0.86 * easeIO(seg(t, 1.6, 3.6))) * o;
  const cell = easeOut(seg(t, 0.1, 0.7)) * (1 - 0.92 * easeIO(seg(t, 2.6, 3.6))) * o; // near gone after the expand: it read as a stray box behind the blocks
  return { grid, cell };
}

/** The cell-to-diagram expand: u mixes cell rect to frame rect (0.8 to 3.0 s); the frame stays faint after. */
export function expand(t) {
  needT(t);
  const u = easeIO(seg(t, 0.8, 3.0));
  const frame = easeOut(seg(t, 0.4, 0.8)) * (1 - 0.72 * easeIO(seg(t, 3.0, 4.4))) * outro(t);
  const fill = easeOut(seg(t, 0.4, 0.8)) * (1 - easeIO(seg(t, 2.2, 3.4))) * 0.7;
  return { u, frame, fill };
}

/** The residual bus: draws upward from the input barcode (2.6 to 4.6 s). */
export function bus(t) {
  needT(t);
  return { draw: easeIO(seg(t, 2.6, 4.6)), a: easeOut(seg(t, 2.4, 2.9)) * outro(t) };
}

/** Stream barcodes: input, between the blocks (shifts after the attention add), output (shifts after the MLP add). */
export function barcodes(t) {
  needT(t);
  const o = outro(t);
  return {
    // The input dims after beat 1 (it sits under the caption at the closer cameras) and returns for the closing wide shot.
    inA: easeOut(seg(t, 2.2, 2.9)) * (1 - 0.88 * easeIO(seg(t, 8.8, 9.8))) * o,
    midA: easeOut(seg(t, 3.4, 4.0)) * o,
    outA: easeOut(seg(t, 4.3, 4.9)) * o,
    midShift: easeIO(seg(t, 22.6, 23.6)),
    outShift: easeIO(seg(t, 40.0, 41.0)),
  };
}

/** The two block outlines (draw-on progress doubles as opacity) and their titles: attention first, then the MLP. */
export function blocks(t) {
  needT(t);
  const o = outro(t);
  return {
    attn: easeOut(seg(t, 4.4, 5.6)) * o,
    mlp: easeOut(seg(t, 5.2, 6.4)) * o,
    attnTitle: easeOut(seg(t, 5.0, 5.8)) * o,
    mlpTitle: easeOut(seg(t, 5.8, 6.6)) * o,
  };
}

const LIT = Object.freeze({
  W_q: [10.6, 18.0], W_k: [10.8, 18.0], W_v: [11.0, 18.0], o_proj: [20.0, 26.4],
  gate_proj: [28.6, 36.0], up_proj: [29.0, 36.0], down_proj: [37.3, 46],
});
/** A matrix slab: presence (rest look, from beat 1) and lit (its own beat, a quarter after). */
export function slab(t, name) {
  needT(t);
  if (typeof name !== 'string' || !Object.hasOwn(SLAB_ORDER, name)) throw new RangeError(`s1-07 cues: unknown slab ${String(name)}`);
  const i = SLAB_ORDER[name];
  const low = name === 'W_q' || name === 'W_k' || name === 'W_v';
  const dim = low ? underCaption(t) : name === 'o_proj' ? oProjQuiet(t) : 1;
  const presence = easeOut(seg(t, 6.2 + i * 0.18, 6.9 + i * 0.18)) * dim * outro(t);
  const [on, off] = LIT[name];
  const lit = easeOut(seg(t, on, on + 0.4)) * (1 - 0.75 * easeIO(seg(t, off, off + 0.8)));
  return { presence, lit };
}

/** Reader line opacity: faint from beat 1, full in its own beat. */
export function feed(t, which) {
  needT(t);
  needOne(which, READER_NAMES, 'reader');
  const base = 0.35 * easeOut(seg(t, 6.4, 7.4));
  const act = which === 'attn'
    ? easeOut(seg(t, 9.3, 9.7)) * (1 - easeIO(seg(t, 17.6, 18.4)))
    : easeOut(seg(t, 27.3, 27.7)) * (1 - easeIO(seg(t, 35.6, 36.4)));
  return (base + (1 - base) * act) * outro(t);
}

function travel(t, s, e) {
  return { u: easeIO(seg(t, s, e)), a: seg(t, s - 0.05, s + 0.15) * (1 - seg(t, e - 0.15, e + 0.05)) };
}
/** Pulse k (0 W_q, 1 W_k, 2 W_v) from the bus into its slab, all inside 9.6 to 11.0 s. */
export function readerPulse(t, k) {
  needT(t);
  needIndex(k, 3, 'reader pulse');
  return travel(t, 9.6 + 0.2 * k, 10.6 + 0.2 * k);
}
/** Pulse k (0 gate_proj, 1 up_proj) from the bus into its slab, inside 27.6 to 29.0 s. */
export function mlpPulse(t, k) {
  needT(t);
  needIndex(k, 2, 'MLP pulse');
  return travel(t, 27.6 + 0.4 * k, 28.6 + 0.4 * k);
}

/** Continuous flow up the bus: packet k's place (0 bottom, 1 top) and opacity; never above the drawn bus. */
export function busPacket(t, k) {
  needT(t);
  needIndex(k, BUS_PACKETS, 'bus packet');
  const b = bus(t);
  const x = (t - 3.5) * 0.14 + k / BUS_PACKETS;
  const u = x - Math.floor(x);
  const a = t < 3.5 || u > b.draw ? 0 : Math.sin(Math.PI * u) * 0.85 * b.a;
  return { u, a };
}

/** The query, key and value marks rising out of W_q, W_k and W_v (beat 2), gone by beat 3. */
export function marks(t) {
  needT(t);
  const off = (1 - easeIO(seg(t, 18.8, 19.6))) * outro(t);
  return { q: easeOut(seg(t, 10.7, 11.3)) * off, k: easeOut(seg(t, 10.9, 11.5)) * off, v: easeOut(seg(t, 11.1, 11.7)) * off };
}

/** The ghost columns light up (attention tint) for beat 2, then settle back to muted. */
export function ghostLight(t) {
  needT(t);
  return easeOut(seg(t, 11.8, 12.4)) * (1 - 0.7 * easeIO(seg(t, 18.4, 19.4))) * underCaption(t) * outro(t);
}

function stagger(i, n, start, end, dur) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s1-07 cues: target count must be a positive integer, got ${String(n)}`);
  needIndex(i, n, 'target');
  if (n === 1) return [start, end];
  const step = (end - start - dur) / (n - 1);
  const s = start + i * step;
  return [s, i === n - 1 ? end : s + dur];
}
/** Arc i of n, query to key i: draw progress, all inside 12.5 to 14.5 s, in order. */
export function arcDraw(t, i, n) {
  needT(t);
  const [s, e] = stagger(i, n, 12.5, 14.5, 1.2);
  return easeIO(seg(t, s, e));
}
/** Arc opacity: they leave as beat 3 starts. */
export function arcAlpha(t) {
  needT(t);
  return easeOut(seg(t, 12.4, 12.7)) * (1 - easeIO(seg(t, 18.6, 19.6))) * outro(t);
}
/** Value chip i of n flowing back along its arc to the query, inside 15.0 to 17.0 s. */
export function valueFlow(t, i, n) {
  needT(t);
  const [s, e] = stagger(i, n, 15.0, 17.0, 1.4);
  return { u: easeIO(seg(t, s, e)), a: easeOut(seg(t, 11.9, 12.5)) * (1 - seg(t, e - 0.12, e + 0.05)) * outro(t) };
}

/** The mixed value: leg 0 from the query to o_proj (19.2 to 20.6 s), leg 1 from o_proj to the "+" (21.0 to 23.0 s). */
export function oChip(t) {
  needT(t);
  const a = easeOut(seg(t, 16.7, 17.1)) * (1 - seg(t, 23.0, 23.5));
  if (t < 21.0) return { leg: 0, u: easeIO(seg(t, 19.2, 20.6)), a };
  return { leg: 1, u: easeIO(seg(t, 21.0, 23.0)), a };
}
/** The down_proj output travelling to the "+" (39.0 to 40.5 s). */
export function downChip(t) {
  needT(t);
  return { u: easeIO(seg(t, 39.0, 40.5)), a: easeOut(seg(t, 38.6, 39.0)) * (1 - seg(t, 40.5, 41.0)) };
}

/** A writer's "+" on the bus: appears before its merge and pops when the merge lands. */
export function plus(t, which) {
  needT(t);
  needOne(which, WRITER_NAMES, 'writer');
  const o = outro(t);
  if (which === 'o_proj') return { a: easeOut(seg(t, 20.6, 21.0)) * o, pop: 1 + 0.45 * bump(t, 22.7, 23.5) };
  return { a: easeOut(seg(t, 38.6, 39.0)) * o, pop: 1 + 0.45 * bump(t, 40.2, 41.0) };
}

/** A writer's ring highlight ("writes to the stream"): draw-on progress and opacity. */
export function ring(t, which) {
  needT(t);
  needOne(which, WRITER_NAMES, 'writer');
  const o = outro(t);
  if (which === 'o_proj') {
    // A beat 03 object: gone through beat 04 (the beat 04 tag would overprint it), back when beat 05 names both writers.
    const quiet = 1 - easeIO(seg(t, 26.0, 26.8)) + easeIO(seg(t, 40.6, 41.2));
    return { draw: easeIO(seg(t, 23.4, 24.4)), a: easeOut(seg(t, 23.4, 23.8)) * quiet * o };
  }
  return { draw: easeIO(seg(t, 39.6, 40.6)), a: easeOut(seg(t, 39.6, 40.0)) * o };
}

/** gate_proj and up_proj widen from 1.8 to 6.84 (29.0 to 31.0 s). */
export function widen(t) {
  needT(t);
  return easeIO(seg(t, 29.0, 31.0));
}
/** down_proj's output narrows from 6.84 back to 1.8 (37.2 to 38.8 s). */
export function narrow(t) {
  needT(t);
  return easeIO(seg(t, 37.2, 38.8));
}

/** The element-wise multiply glyph where the two outputs meet. */
export function multGlyph(t) {
  needT(t);
  return { a: easeOut(seg(t, 31.0, 31.5)) * outro(t), pop: 1 + 0.4 * bump(t, 31.5, 32.3) };
}

/** The neuron band: reveal (right to left from the multiply, 31.5 to 33.5 s), opacity, and the surge into down_proj. */
export function band(t) {
  needT(t);
  return { reveal: easeIO(seg(t, 31.5, 33.5)), a: seg(t, 31.4, 31.6) * outro(t), surge: bump(t, 37.2, 38.3) };
}

/** The down_proj output strip and the narrowing fan. */
export function downOut(t) {
  needT(t);
  return { a: easeOut(seg(t, 37.3, 37.8)) * outro(t) };
}

/** Beat 5's traced neuron: its column strip draws 40.8 to 43.0 s. */
export function neuronHi(t) {
  needT(t);
  return { draw: easeIO(seg(t, 40.8, 43.0)), a: easeOut(seg(t, 40.8, 41.2)) * outro(t) };
}

/** Label opacities. */
export function labels(t) {
  needT(t);
  const o = outro(t);
  return {
    w2560In: easeOut(seg(t, 3.0, 3.8)) * (1 - easeIO(seg(t, 8.4, 9.2))) * o, // beat 1 only: under the caption at the closer cameras
    w9728: easeOut(seg(t, 30.2, 31.0)) * o,
    w2560Out: easeOut(seg(t, 38.6, 39.2)) * o,
    neurons: easeOut(seg(t, 33.0, 33.8)) * o,
    illus: easeOut(seg(t, 33.4, 34.2)) * o,
    otherCols: easeOut(seg(t, 12.0, 12.6)) * (1 - 0.6 * easeIO(seg(t, 18.4, 19.4))) * (1 - easeIO(seg(t, 24.6, 25.4))) * o, // gone before the beat 04 move: under the caption there
    writeO: ring(t, 'o_proj').a * easeOut(seg(t, 23.8, 24.4)),
    writeDown: ring(t, 'down_proj').a * easeOut(seg(t, 40.0, 40.6)),
    column: easeOut(seg(t, 41.6, 42.4)) * o,
    names: easeOut(seg(t, 6.6, 7.8)) * o,
  };
}

/** Background dust drift: a slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.005, y: Math.sin(t * 0.13) * 0.35 };
}

/**
 * Dimmer for the attention block's lower row (W_q, W_k, W_v and the ghost columns): from the end of beat 03 until
 * the closing wide shot the beat 04 and 05 cameras put that row under the caption, so it drops to a quarter there.
 */
export function underCaption(t) {
  needT(t);
  return 1 - 0.75 * easeIO(seg(t, 24.6, 25.6));   // fix round 1: earlier (was 25.4 to 26.6) and no return, the scene ends close
}

/** o_proj's slab after beat 03: a quarter through beat 04 (under the beat 04 tag), full again when beat 05 names both writers. */
export function oProjQuiet(t) {
  needT(t);
  return 1 - 0.75 * easeIO(seg(t, 26.0, 26.8)) + 0.75 * easeIO(seg(t, 40.6, 41.2));
}

/**
 * Beat 01 label boost: 1 through beat 01, 0 from 9.4. The opening shot is the widest (distance 23.5), so labels are
 * drawn at least WIDE_LABEL_H tall there to reach 12 px at 1280x720, then ease back to their own heights.
 */
export const WIDE_LABEL_H = 0.54;
export function labelBoost(t) {
  needT(t);
  return 1 - easeIO(seg(t, 8.6, 9.4));
}
