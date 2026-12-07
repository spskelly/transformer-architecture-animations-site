// Timing and layout cues for S1-06 (cells vs weights). Pure functions of t, in real seconds as played.
// Kept apart from scene.js so the timing can be unit tested in Node without a canvas
// (tests/unit/s1-06-cells-vs-weights-scene.test.mjs). Rules: no clocks, no Math.random, no state kept
// between calls; every cue checks t first; layout data is frozen.
import { seg, easeIO, easeOut, lerp, clamp } from 'core';

/** The three prompts. A is the series' running prompt; B and C are illustrative, 7 word-level tokens each. */
export const PROMPTS = Object.freeze([
  Object.freeze({ name: 'A', tokens: Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']), seed: 0 }),
  Object.freeze({ name: 'B', tokens: Object.freeze(['A', 'dog', 'ran', 'in', 'the', 'park', '.']), seed: 11 }),
  Object.freeze({ name: 'C', tokens: Object.freeze(['My', 'tea', 'is', 'on', 'the', 'desk', '.']), seed: 23 }),
]);
export const NX = 7;
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
export const ROW_LABELS = Object.freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
/** The grid's parent sits this far down so the rows centre on the origin (rows -5.5 to 5.5 in world y). */
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = PROMPTS[0].seed;
const SPACING_X = 2.2;                     // core gridLayout default
/** Column centre in grid-local x (the same formula as core gridLayout with 7 columns). */
export function colX(i) { return (i - (NX - 1) / 2) * SPACING_X; }

/**
 * Prompt swaps in time order. `labels`: the token labels flip (column by column); `wave`: every cell
 * re-patterns, row by row from the embedding upward, each cell flickering over `cellDur` seconds.
 */
export const SWAPS = Object.freeze([
  Object.freeze({ from: 0, to: 1, labels: Object.freeze([9.8, 10.6]), wave: Object.freeze([10.8, 15.5]), cellDur: 0.5 }),
  Object.freeze({ from: 1, to: 2, labels: Object.freeze([28.0, 28.6]), wave: Object.freeze([28.7, 30.9]), cellDur: 0.36 }),
  Object.freeze({ from: 2, to: 0, labels: Object.freeze([31.0, 31.6]), wave: Object.freeze([31.7, 33.5]), cellDur: 0.36 }),
]);
const COL_STEP = 0.04;                     // a swap's wave leads with column 0 by this much per column
const FLICKER_STEPS = 5;                   // a changing cell shows old, new, old, new, new
const LABEL_LEAD = 0.3;                    // share of a label window spent on the column-by-column lead
export const LABEL_DY = 0.28;              // an outgoing label drops this far, an incoming one falls from this high

/** Weight arrows: one per pair of vertically adjacent rows (r = 0..NY-2 joins row r to row r + 1). */
export const ARROW_ROWS = NY - 1;
export const ARROW = Object.freeze({ t0: 19.1, step: 0.27, dur: 0.5, shaft: 0.95, fan: 0.6, z: 0.3, lift: 0.7 });
/** The row of arrows the highlight runs across (rows 2 to 3, inside the close-up). */
export const HIGHLIGHT = Object.freeze({ row: 2, t0: 23.5, step: 0.32, width: 0.55 });
/** Embedding and unembedding slabs: world y from the storyboard, drawn in over [t0, t1]. */
export const SLABS = Object.freeze([
  Object.freeze({ key: 'emb', label: 'embedding table', worldY: -7.4, t0: 18.8, t1: 19.6, seed: 401 }),
  Object.freeze({ key: 'unemb', label: 'unembedding', worldY: 6.6, t0: 21.8, t1: 22.5, seed: 409 }),
]);
export const READOUT = Object.freeze({ text: 'about 4 billion weights', worldX: 8.5, worldY: 3, t0: 23.0, t1: 23.9, height: 0.74 });
export const BRACKET = Object.freeze({ text: 'activations', draw: Object.freeze([1.4, 2.8]), out: Object.freeze([8.2, 9.0]) });
/**
 * Text heights (world units, the label sprite's height; its glyph em is 44/72 of that). Set so every
 * glyph is at least 12 px tall at 1280x720 at every beat hold (fix round 1, 2026-10-20: at 0.42 the muted
 * labels were about 8 px). The wide shots sit about 32 units away, about 32 px per world unit there, so a
 * 0.68 label has a 12.7 px em (the bracket label, farthest from the beat-01 camera, measured 11.9 px at 0.64). The unit test projects every label through the runner's camera to check.
 * `punct` scales a punctuation-only token (the "." would otherwise be a speck), `elision` the "…" row label.
 */
export const TEXT = Object.freeze({ token: 0.7, tag: 0.68, row: 0.68, slabLabel: 0.68, bracket: 0.68, readout: READOUT.height, punct: 1.7, elision: 2.2 });
/** Row label gutter: label centre this far left of column 0's centre (core grid's is 1.95 for 0.42 labels). */
export const ROW_GUTTER = 2.05;
export const DUST = Object.freeze({ count: 260, seed: 7, spread: Object.freeze([40, 24, 12]), z0: -10 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-06 cues: t must be a finite number, got ${String(t)}`);
}
function needCol(i) {
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-06 cues: column ${String(i)} is outside 0..${NX - 1}`);
}
function needCell(i, j) {
  needCol(i);
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-06 cues: row ${String(j)} is outside 0..${NY - 1}`);
}
function needArrowRow(r) {
  if (!Number.isInteger(r) || r < 0 || r >= ARROW_ROWS) throw new RangeError(`s1-06 cues: arrow row ${String(r)} is outside 0..${ARROW_ROWS - 1}`);
}
const smooth = (x) => { const u = clamp(x); return u * u * (3 - 2 * u); };

/** Change window [a, b] of cell (i, j) in swap s: the last cell (column 6, row 11) ends exactly at wave[1]. */
export function cellWindow(s, i, j) {
  needCell(i, j);
  const [w0, w1] = s.wave;
  const rowStep = (w1 - w0 - s.cellDur - (NX - 1) * COL_STEP) / (NY - 1);
  const a = w0 + j * rowStep + i * COL_STEP;
  return [a, a + s.cellDur];
}

/** Label window of column i in swap s: column 0 leads, the last column ends exactly at labels[1]. */
export function labelWindow(s, i) {
  needCol(i);
  const [l0, l1] = s.labels;
  const lead = (l1 - l0) * LABEL_LEAD;
  const a = l0 + (lead * i) / (NX - 1);
  return [a, a + (l1 - l0) - lead];
}

/**
 * Where a sequence of windows stands at t: { p } (steady on prompt p) or { from, to, u } (u in [0, 1)).
 * The windows are SWAPS.map(win); a time at or after a window's end belongs to the next state.
 */
function phase(t, win) {
  let cur = 0;
  for (const s of SWAPS) {
    const [a, b] = win(s);
    if (t < a) return { p: cur };
    if (t < b) return { from: s.from, to: s.to, u: (t - a) / (b - a) };
    cur = s.to;
  }
  return { p: cur };
}

/** Which prompt's barcode cell (i, j) shows at t: 0, 1 or 2. Flickers between old and new while changing. */
export function cellPattern(t, i, j) {
  needT(t);
  needCell(i, j);
  const ph = phase(t, (s) => cellWindow(s, i, j));
  if ('p' in ph) return ph.p;
  const k = Math.min(FLICKER_STEPS - 1, Math.floor(ph.u * FLICKER_STEPS));
  return k % 2 === 1 || k === FLICKER_STEPS - 1 ? ph.to : ph.from;
}

/** Cells are built from the first frame (the grid is already there when the scene opens). */
export function cellBuild(t, i, j) {
  needT(t);
  needCell(i, j);
  return 1;
}

/** How far the cells have dimmed to outline (beat 03): 0 = barcode, 1 = outline. */
export function outlineAmount(t) {
  needT(t);
  return easeIO(seg(t, 18.4, 19.4)) * (1 - easeIO(seg(t, 27.6, 28.4)));
}

/** Barcode face multiplier: the face goes away in beat 03 and comes back in beat 04. */
export function faceOpacity(t) {
  return 1 - outlineAmount(t);
}

/** Column visibility: every column the same; drops to 0.8 in beat 03 so the outlines read as muted. */
export function columnDim(t, i) {
  needT(t);
  needCol(i);
  return 1 - 0.2 * outlineAmount(t);
}

/** Highlight on arrow column i of the highlight row: a bump that runs left to right. */
export function highlight(t, i) {
  needT(t);
  needCol(i);
  const s = t - (HIGHLIGHT.t0 + i * HIGHLIGHT.step);
  if (s <= 0 || s >= HIGHLIGHT.width) return 0;
  return Math.sin((Math.PI * s) / HIGHLIGHT.width);
}

/**
 * Flow glow of cell (i, j): beat 01's slow sweep from bottom left to top right, a pulse while a cell
 * changes pattern, and a faint lift on the two cells the highlighted arrow joins.
 */
export function cellGlow(t, i, j) {
  needT(t);
  needCell(i, j);
  const d = 0.75 * (j / (NY - 1)) + 0.25 * (i / (NX - 1));
  const c = lerp(-0.25, 1.25, easeIO(seg(t, 1.4, 7.8)));
  const sweep = 0.6 * smooth(1 - Math.abs(d - c) / 0.16);
  let change = 0;
  for (const s of SWAPS) {
    const [a, b] = cellWindow(s, i, j);
    if (t > a && t < b) change = Math.max(change, 0.85 * Math.sin((Math.PI * (t - a)) / (b - a)));
  }
  const hl = j === HIGHLIGHT.row || j === HIGHLIGHT.row + 1 ? 0.35 * highlight(t, i) : 0;
  return clamp(Math.max(sweep, change, hl));
}

/** Token label opacities in column i: one entry per distinct token text there, { text, opacity, dy }. */
export function tokenLabels(t, i) {
  needT(t);
  needCol(i);
  const ph = phase(t, (s) => labelWindow(s, i));
  const texts = distinctTokens(i);
  if ('p' in ph || PROMPTS[ph.from].tokens[i] === PROMPTS[ph.to].tokens[i]) {
    const cur = PROMPTS['p' in ph ? ph.p : ph.to].tokens[i];
    return texts.map((text) => ({ text, opacity: text === cur ? 1 : 0, dy: 0 }));
  }
  const u = easeIO(ph.u);
  const out = PROMPTS[ph.from].tokens[i];
  const inn = PROMPTS[ph.to].tokens[i];
  return texts.map((text) => (text === out ? { text, opacity: 1 - smooth(u * 1.6), dy: -LABEL_DY * u }
    : text === inn ? { text, opacity: smooth(u * 1.6 - 0.6), dy: LABEL_DY * (1 - u) }
      : { text, opacity: 0, dy: 0 }));
}

/** The distinct token texts that ever sit under column i, in prompt order. */
export function distinctTokens(i) {
  needCol(i);
  return [...new Set(PROMPTS.map((p) => p.tokens[i]))];
}

/** The "prompt A/B/C" tag: shown in beat 02 and from beat 04 on, flipping with the labels. */
export function tagState(t, p) {
  needT(t);
  if (!Number.isInteger(p) || p < 0 || p >= PROMPTS.length) throw new RangeError(`s1-06 cues: prompt ${String(p)} is outside 0..${PROMPTS.length - 1}`);
  const env = Math.max(seg(t, 9.4, 9.9) * (1 - seg(t, 17.4, 18.2)), seg(t, 27.6, 28.0));
  const ph = phase(t, (s) => s.labels);
  if ('p' in ph) return { opacity: ph.p === p ? env : 0, dy: 0 };
  const u = easeIO(ph.u);
  if (p === ph.from) return { opacity: env * (1 - smooth(u * 1.6)), dy: -LABEL_DY * u };
  if (p === ph.to) return { opacity: env * smooth(u * 1.6 - 0.6), dy: LABEL_DY * (1 - u) };
  return { opacity: 0, dy: 0 };
}

/** The "activations" bracket: draws on in beat 01 and fades before the swap. */
export function bracketState(t) {
  needT(t);
  const fade = 1 - easeIO(seg(t, BRACKET.out[0], BRACKET.out[1]));
  return { progress: easeIO(seg(t, BRACKET.draw[0], BRACKET.draw[1])), opacity: 0.85 * fade, label: 0.9 * fade * seg(t, 2.4, 3.0) };
}

/**
 * Weight arrow row r: drops in from the camera side and settles at z = ARROW.z, shaft first, then its
 * fan. Every column of a row shares this state. Constant from the end of the draw-in to the end.
 */
export function arrowState(t, r) {
  needT(t);
  needArrowRow(r);
  const a = ARROW.t0 + r * ARROW.step;
  const u = easeOut(seg(t, a, a + ARROW.dur));
  return { u, shaft: ARROW.shaft * u, fan: ARROW.fan * seg(u, 0.35, 1), z: ARROW.z + ARROW.lift * (1 - u), scale: 0.55 + 0.45 * u };
}

/** Embedding (k = 0) and unembedding (k = 1) slabs: grow out from the centre, then hold. */
export function slabState(t, k) {
  needT(t);
  if (k !== 0 && k !== 1) throw new RangeError(`s1-06 cues: slab ${String(k)} is not 0 or 1`);
  const u = easeIO(seg(t, SLABS[k].t0, SLABS[k].t1));
  return { u, scaleX: 0.04 + 0.96 * u, opacity: u, label: 0.9 * seg(u, 0.5, 1) };
}

/** The "about 4 billion weights" readout: fades in with a small rise, then holds to the end. */
export function readoutState(t) {
  needT(t);
  const u = easeOut(seg(t, READOUT.t0, READOUT.t1));
  return { opacity: u, dy: 0.22 * (u - 1) };
}

/** Background dust drift: a slow turn and bob (parallax against the camera move). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
