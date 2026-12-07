// Timing and layout cues for S1-05 (attention). Pure functions of t, in real seconds as played; layout data
// frozen. Kept apart from scene.js so the timing is tested in Node (tests/unit/s1-05-attention-scene.test.mjs).
// Beat windows are the storyboard's (storyboard.md, Visible per beat). Weights are illustrative, integer
// percents over columns 0..5 summing to 100; they are never drawn as numbers.
import { seg, easeIO, easeOut, gridLayout, seededRng, CELL } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36 (as scene 3)
export const ROW_LABELS = Object.freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
export const WORLD_Y = -(NY - 1) / 2;      // grid centred on the origin, so row 7 sits at world y = 1.5
export const GRID_SEED = 0;
export const FOCUS_ROW = 7;
export const QCOL = 5;                     // "mat", the querying column
export const MASK_COL = 6;                 // ".", the later position the query must not see

const LAYOUT = gridLayout({ columns: NX, rows: NY });
export const colX = (i) => LAYOUT.colX(i);
export const rowY = (j) => LAYOUT.rowY(j);

const freezeDeep = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') freezeDeep(v); return Object.freeze(o); };

/** The query's illustrative match with columns 0..5 (The cat sat on the mat), percent. */
export const WEIGHTS = Object.freeze([10, 34, 8, 6, 22, 20]);
const WMAX = Math.max(...WEIGHTS);
/** Beat 05's four heads at row 7 from column 5: head 0 is the one already shown, then three other patterns. */
export const HEADS = freezeDeep([[...WEIGHTS], [55, 10, 10, 5, 10, 10], [16, 17, 17, 16, 17, 17], [5, 8, 7, 10, 55, 15]]);

/** Weight bars: base at local y 8.1 (world 2.6), heights share `total` (softmax weights), in front of the grid. */
export const BAR = Object.freeze({ base: 8.1, total: 3.2, width: 0.42, z: 0.95 });
/** Key tab on each row 7 cell's top edge, query stub on column 5 (its bead at the tip). */
export const KEY = Object.freeze({ w: 0.62, h: 0.09, dy: CELL.h / 2 + 0.07, z: CELL.d / 2 + 0.04 });
export const QUERY = Object.freeze({ w: 0.09, h: 0.62, dx: -0.12, bead: 0.42 });
export const TEXT = Object.freeze({ weights: 'illustrative weights', heads: '4 of 32 heads shown', plus: '+', cross: '×' });
/**
 * Label heights, world units. heads 1.3 and cross 0.8 were raised from 0.5 and 0.55 in review fix round 1
 * (2026-10-20): at 1280 x 720 they drew about 8 px tall; the unit tests now hold their projected x-height to
 * 12 px and 10 px.
 */
export const LABEL_H = Object.freeze({ weights: 0.36, heads: 1.3, plus: 0.75, cross: 0.8 });
/**
 * Beat 05 head spread: head h gets lift 1 + lift * h (times core's arc height), raise * h extra world units
 * of height and dz (h + 1) depth. Review fix round 1: the four heads merged at the hold; the unit tests hold
 * their arc midpoints apart in pixels.
 */
export const HEAD_SPREAD = Object.freeze({ lift: 0.4, raise: 0.3, dz: 0.8, loop: 0.18 });
export const LABEL_POS = freezeDeep({
  weights: [colX(0) + 0.45, BAR.base + 1.5, BAR.z],
  heads: [colX(NX - 1) + 5.0, rowY(FOCUS_ROW) + 1.2, 3.0],
  plus: [colX(QCOL), rowY(FOCUS_ROW), 0.85],
});
export const DUST = freezeDeep({ count: 420, seed: 7, spread: [34, 22, 14], z0: -10 });

/** Beat 01: one bundle from column 5 at row 7, as in scene 3 (core createAttentionBundle). */
export const INTRO = freezeDeep({ layer: FOCUS_ROW, src: QCOL, targets: [4, 3, 2, 1, 0], t0: 4.6, dur: 1.6, stagger: 0.3 });

/** Query stubs: column 5 in beats 02 and 03, column 2 for beat 04's second check. */
export const QUERIES = freezeDeep([
  { col: QCOL, row: FOCUS_ROW, rise: [10.0, 11.0], dim: [19.4, 20.2], out: [30.6, 31.2] },
  { col: 2, row: FOCUS_ROW, rise: [31.0, 31.5], dim: null, out: [35.8, 36.4] },
]);

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-05 cues: t must be a finite number, got ${String(t)}`);
}
function needKey(i) {
  if (!Number.isInteger(i) || i < 0 || i > QCOL) throw new RangeError(`s1-05 cues: key and bar index must be an integer 0..${QCOL}, got ${String(i)}`);
}
const isFin = (x) => typeof x === 'number' && Number.isFinite(x);
const needRange = (ok, msg) => { if (!ok) throw new RangeError(`s1-05 cues: ${msg}`); };

/** Rise, hold and fall: 0 before a, eased up over `rise`, held, eased down over `fall`. */
function bump(t, a, rise, hold, fall) {
  return easeOut(seg(t, a, a + rise)) * (1 - easeIO(seg(t, a + rise + hold, a + rise + hold + fall)));
}

function needTiming(o) {
  for (const k of ['draw0', 'drawStagger', 'drawDur', 'pkt0', 'pktStagger', 'pktDur']) needRange(isFin(o[k]), `${k} must be finite, got ${String(o[k])}`);
  needRange(o.drawDur > 0 && o.pktDur > 0 && o.drawStagger >= 0 && o.pktStagger >= 0, 'durations must be > 0 and staggers >= 0');
  needRange(Array.isArray(o.out) && o.out.length === 2 && o.out.every(isFin) && o.out[0] < o.out[1], `out must be [a, b] with a < b, got ${JSON.stringify(o.out)}`);
  needRange(isFin(o.strength) && o.strength > 0 && o.strength <= 1, `strength must be in (0, 1], got ${String(o.strength)}`);
}

/**
 * One query's bundle: arcs from `src` to every earlier column (nearest first) and a self-loop, at `row`.
 * weights[k] is the illustrative match with column k (length src + 1, non-negative, not all zero).
 * Each arc gets w (its share, the weights sum to 1) and wn (share of the largest; ties all get 1).
 */
export function makeBundle(o) {
  const { group, row, src, weights } = o;
  needRange(Number.isInteger(src) && src >= 0 && src < NX, `src must be an integer 0..${NX - 1}, got ${String(src)}`);
  needRange(Number.isInteger(row) && row >= 1 && row < NY, `row must be an integer 1..${NY - 1}, got ${String(row)}`);
  needRange(Array.isArray(weights) && weights.length === src + 1, `weights must have src + 1 = ${src + 1} entries, got ${JSON.stringify(weights)}`);
  needRange(weights.every((v) => isFin(v) && v >= 0), `weights must be finite and >= 0, got ${JSON.stringify(weights)}`);
  const sum = weights.reduce((a, b) => a + b, 0);
  const max = Math.max(...weights);
  needRange(sum > 0, 'weights must not all be zero');
  needTiming(o);
  const lift = o.lift === undefined ? 1 : o.lift;
  const dz = o.dz === undefined ? 0 : o.dz;
  const loop = o.loop === undefined ? 1 : o.loop;
  const raise = o.raise === undefined ? 0 : o.raise;
  needRange(isFin(raise) && raise >= 0, `raise must be a finite number >= 0, got ${String(raise)}`);
  const targets = [...Array.from({ length: src }, (_, k) => src - 1 - k), src];
  return targets.map((tgt, k) => freezeDeep({
    group, kind: tgt === src ? 'self' : 'solid', row, src, tgt,
    w: weights[tgt] / sum, wn: weights[tgt] / max, lift, raise, dz, loop,
    draw: [o.draw0 + k * o.drawStagger, o.draw0 + k * o.drawStagger + o.drawDur],
    packet: [o.pkt0 + k * o.pktStagger, o.pkt0 + k * o.pktStagger + o.pktDur],
    out: [...o.out], strength: o.strength,
  }));
}

/** Dashed reaches from `src` toward each later column in `targets`, each stopping short with a cross. */
export function makeBlocked(o) {
  const { group, row, src, targets, t0, stagger, dur, out } = o;
  needRange(Number.isInteger(src) && src >= 0 && src < NX - 1, `blocked src must be an integer 0..${NX - 2}, got ${String(src)}`);
  needRange(Array.isArray(targets) && targets.length > 0, `targets must be a non-empty array, got ${JSON.stringify(targets)}`);
  needRange(targets.every((x) => Number.isInteger(x) && x > src && x < NX), `every blocked target must be an integer in ${src + 1}..${NX - 1}, got ${JSON.stringify(targets)}`);
  needRange(new Set(targets).size === targets.length, `duplicate blocked target in ${JSON.stringify(targets)}`);
  needRange([t0, stagger, dur].every(isFin) && dur > 0 && stagger >= 0, 'blocked timing must be finite with dur > 0');
  needRange(Array.isArray(out) && out.length === 2 && out.every(isFin) && out[0] < out[1], 'out must be [a, b] with a < b');
  return targets.map((tgt, k) => freezeDeep({
    group, kind: 'blocked', row, src, tgt, w: 1, wn: 1, lift: 1, raise: 0, dz: 0, loop: 1,
    draw: [t0 + k * stagger, t0 + k * stagger + dur], packet: null, out: [...out], strength: 1,
  }));
}

function bgWeights(row, src) {
  const r = seededRng(101 + row * 13 + src);
  return Array.from({ length: src + 1 }, () => 4 + Math.floor(r() * 36));
}

/** Every locally drawn arc, in build order. */
export const ARCS = Object.freeze([
  // beat 03: column 5 pulls values from columns 4..0 and itself
  ...makeBundle({ group: 'pull', row: FOCUS_ROW, src: QCOL, weights: [...WEIGHTS], draw0: 19.6, drawStagger: 0.3, drawDur: 0.9, pkt0: 22.4, pktStagger: 0.2, pktDur: 1.6, out: [30.6, 31.2], strength: 1 }),
  // beat 04: column 5 cannot reach column 6; then the same check from column 2
  ...makeBlocked({ group: 'block5', row: FOCUS_ROW, src: QCOL, targets: [MASK_COL], t0: 28.8, stagger: 0, dur: 1.2, out: [30.6, 31.2] }),
  ...makeBundle({ group: 'check2', row: FOCUS_ROW, src: 2, weights: [30, 45, 25], draw0: 31.4, drawStagger: 0.25, drawDur: 0.7, pkt0: 32.8, pktStagger: 0.2, pktDur: 1.0, out: [35.8, 36.4], strength: 1 }),
  ...makeBlocked({ group: 'block2', row: FOCUS_ROW, src: 2, targets: [3, 4, 5, 6], t0: 32.5, stagger: 0.28, dur: 0.8, out: [35.8, 36.4] }),
  // beat 05: four heads from column 5 at row 7, offset in depth and height
  ...HEADS.flatMap((w, h) => makeBundle({
    group: `head${h}`, row: FOCUS_ROW, src: QCOL, weights: [...w], draw0: 36.2 + 0.35 * h, drawStagger: 0.06, drawDur: 1.0,
    pkt0: 37.4 + 0.35 * h, pktStagger: 0.05, pktDur: 1.1, out: [42.6, 43.3], strength: 1,
    lift: 1 + HEAD_SPREAD.lift * h, raise: HEAD_SPREAD.raise * h, dz: HEAD_SPREAD.dz * (h + 1), loop: 1 + HEAD_SPREAD.loop * h,
  })),
  // beat 05: every other column at rows 3, 7 and 9 runs its own bundle at once
  ...[3, FOCUS_ROW, 9].flatMap((row, ri) => Array.from({ length: NX }, (_, src) => src)
    .filter((src) => !(row === FOCUS_ROW && src === QCOL))
    .flatMap((src) => {
      const d0 = 38.8 + 0.1 * src + 0.15 * ri;
      return makeBundle({ group: 'bg', row, src, weights: bgWeights(row, src), draw0: d0, drawStagger: 0.05, drawDur: 0.9, pkt0: d0 + 1.3, pktStagger: 0.03, pktDur: 0.9, out: [42.6, 43.3], strength: row === FOCUS_ROW ? 0.35 : 0.55 });   // fainter on row 7 so the four heads stay distinct
    })),
]);

/** State of one arc at t: draw progress, line opacity factor, packet travel (0 at the target, 1 at the source), cross mark. */
export function arcState(a, t) {
  needT(t);
  const blocked = a.kind === 'blocked';
  const p = seg(t, a.draw[0], a.draw[1]);
  const draw = blocked ? easeOut(p) : easeIO(p);
  const env = a.strength * seg(t, a.draw[0], a.draw[0] + 0.25) * (1 - easeIO(seg(t, a.out[0], a.out[1])));
  const opacity = blocked ? env : env * (0.45 + 0.55 * a.wn);
  let packetU = 0, packetOpacity = 0;
  if (a.packet) {
    const q = seg(t, a.packet[0], a.packet[1]);
    packetU = easeIO(q);
    if (q > 0 && q < 1) packetOpacity = env * (0.35 + 0.65 * a.wn) * Math.min(1, q * 8, (1 - q) * 8);
  }
  const markOpacity = blocked ? env * easeOut(seg(t, a.draw[1] - 0.2, a.draw[1] + 0.2)) : 0;
  return { draw, opacity, packetU, packetOpacity, packetScale: 0.6 + 0.5 * a.wn, markOpacity };
}

/** Rise-in of cell (i, j): quick, row by row then column by column, 0.8 to 3.92 s. */
export function cellBuild(t, i, j) {
  needT(t);
  const a = 0.8 + j * 0.16 + i * 0.06;
  return easeOut(seg(t, a, a + 1.0));
}

/** How far beat 02's row dimming has gone; it lifts as beat 05 opens the view to every row. */
function dimAmount(t) {
  // Starts at the end of beat 01 (7.4-8.4), after the intro bundle, so the low rows the camera pushes under
  // the caption are already dim when beat 01's tag and caption sit on them (review fix round 1).
  return easeIO(seg(t, 7.4, 8.4)) * (1 - easeIO(seg(t, 35.8, 36.8)));
}

/** Visibility of row j: the focus row stays full, the others drop to 20%. */
export function rowDim(t, j) {
  needT(t);
  return j === FOCUS_ROW ? 1 : 1 - 0.8 * dimAmount(t);
}


export function tokenOpacity(t, _i) {
  needT(t);
  return easeOut(seg(t, 0.8, 2.2));
}

export function rowLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 1.0, 2.6)) * 0.9;
}

/** Key i's match flash (13.5 s on, left to right), scaled by its weight relative to the best match. */
function keyFlash(t, i) {
  return bump(t, 13.5 + 0.2 * i, 0.35, 0.15, 1.0) * (WEIGHTS[i] / WMAX);
}

/** Key tab on column i (0..5): lights 11.2-13.0 left to right, flashes by match, settles to a weight-shaded level. */
export function keyTab(t, i) {
  needT(t);
  needKey(i);
  const on = easeOut(seg(t, 11.2 + 0.28 * i, 11.6 + 0.28 * i));
  const flash = keyFlash(t, i);
  const settle = easeIO(seg(t, 14.6 + 0.2 * i, 15.6 + 0.2 * i)) * (WEIGHTS[i] / WMAX);
  const mask = i > 2 ? 1 - 0.75 * easeIO(seg(t, 31.0, 31.6)) : 1;   // column 2's query cannot see 3..5
  const out = 1 - easeIO(seg(t, 35.8, 36.4));
  return { opacity: Math.min(1, on * (0.55 + 0.45 * Math.max(flash, settle)) * mask * out), scale: 1 + 0.9 * flash };
}

function barEnvelope(t) {
  return easeOut(seg(t, 13.4, 13.9)) * (1 - 0.8 * easeIO(seg(t, 31.0, 31.6))) * (1 - easeIO(seg(t, 35.8, 36.4)));
}

/** Weight bar over column i (0..5): grows 13.5-16.0 to total * weight; dims for column 2's check, fades in beat 05. */
export function barState(t, i) {
  needT(t);
  needKey(i);
  const grow = easeOut(seg(t, 13.5 + 0.2 * i, 15.0 + 0.2 * i));
  return { height: BAR.total * (WEIGHTS[i] / 100) * grow, opacity: 0.9 * barEnvelope(t) };
}

/** The muted dash in column 6's bar slot. */
export function dashOpacity(t) { needT(t); return 0.8 * barEnvelope(t); }
export function baselineOpacity(t) { needT(t); return 0.5 * barEnvelope(t); }
export function weightsLabelOpacity(t) {
  needT(t);
  // Leaves as the beat 04 camera swings toward columns 5 and 6, which crops it at the left edge (screenshot loop).
  return easeOut(seg(t, 14.2, 15.2)) * (1 - easeIO(seg(t, 28.4, 29.0)));
}
export function headsLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 37.0, 37.8)) * (1 - easeIO(seg(t, 42.6, 43.3)));
}

/** Beat 01's core bundle: in with its first arc, out as beat 02 begins ("Arcs fade"). */
export function introAlpha(t) {
  needT(t);
  return seg(t, 4.4, 4.9) * (1 - easeIO(seg(t, 9.6, 10.3)));
}
export function introOptions() {
  return { t0: INTRO.t0, dur: INTRO.dur, stagger: INTRO.stagger, alpha: introAlpha };
}

/** Query stub q: rise (0..1 of its height) and opacity. */
export function queryState(t, q) {
  needT(t);
  if (!Number.isInteger(q) || q < 0 || q >= QUERIES.length) throw new RangeError(`s1-05 cues: query index must be 0..${QUERIES.length - 1}, got ${String(q)}`);
  const Q = QUERIES[q];
  const dim = Q.dim ? 1 - 0.45 * easeIO(seg(t, Q.dim[0], Q.dim[1])) : 1;
  return { rise: easeOut(seg(t, Q.rise[0], Q.rise[1])), opacity: seg(t, Q.rise[0], Q.rise[0] + 0.3) * dim * (1 - easeIO(seg(t, Q.out[0], Q.out[1]))) };
}

/** The "+" where the mix merges into column 5 (25.2-26.4). */
export function plusState(t) {
  needT(t);
  return { opacity: easeOut(seg(t, 25.2, 25.6)) * (1 - easeIO(seg(t, 26.0, 26.4))), scale: 0.8 + 0.35 * easeOut(seg(t, 25.2, 25.9)) };
}

/** Column 5's barcode shifts a little once the mix is added, and stays shifted. */
export function barcodeShift(t) {
  needT(t);
  return 0.06 * easeIO(seg(t, 25.4, 26.4));
}

/**
 * Attention tint contributions [i, j, v] at t (the scene merges them into amb with max): key flashes, the
 * query's source glow, an arc landing on its target, packets arriving at their source, and the merge.
 */
export function ambContributions(t) {
  needT(t);
  const out = [];
  const push = (i, j, v) => { if (v > 1e-3) out.push([i, j, Math.min(1, v)]); };
  for (let i = 0; i <= QCOL; i++) push(i, FOCUS_ROW, 0.7 * keyFlash(t, i));
  for (const Q of QUERIES) push(Q.col, Q.row, 0.4 * bump(t, Q.rise[0], 0.4, 0.3, 0.8));
  for (const a of ARCS) {
    if (a.kind === 'blocked') continue;
    const keep = a.strength * (1 - easeIO(seg(t, a.out[0], a.out[1])));
    if (keep <= 0) continue;
    const land = t - a.draw[1];
    if (land >= 0) push(a.tgt, a.row, keep * 0.5 * a.wn * Math.exp(-land * 2.2));
    const arrive = t - a.packet[1];
    if (arrive >= 0) push(a.src, a.row, keep * 0.85 * a.wn * Math.exp(-arrive * 1.8));
  }
  push(QCOL, FOCUS_ROW, bump(t, 25.2, 0.3, 0.3, 0.6));
  // After the merge the mix rides up column 5, row 7 then row 8, in the attention colour (amb). It used the
  // grid's flow glow until review fix round 1: vermilion in light, which read as the warn colour.
  push(QCOL, FOCUS_ROW, 0.7 * bump(t, 25.6, 0.3, 0.2, 0.9));
  push(QCOL, FOCUS_ROW + 1, 0.5 * bump(t, 26.1, 0.3, 0.2, 0.9));
  return out;
}

/** Background dust drift: slow turn and bob (as scene 3). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
