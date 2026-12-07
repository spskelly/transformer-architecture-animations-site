// S5-06 cues: pure time-shaped choreography for "Looking back down the column" (54 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-06-looking-down.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, 1..3, …, last (93)
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '…', 11: '93',
});
export const WORLD_SCALE = 0.65; // keeps emb..93 and all block nodes cleanly above bottom 35% caption+chips in every beat
export const WORLD_Y = -1.78;
export const GRID_SEED = 56;
export const SPACING_X = 2.2;
export const FOCUS_COL = 3; // column 3 ("on"), colX(3) = 0
export const HERO_ROW = 8;  // upper row firing depth arcs and holding Beat 05's two query marks
export const PIVOT_ROW = 6; // Beat 03 90-degree rotation pivot row

export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j; // local y inside gridWorld
export const worldX = (lx) => lx * WORLD_SCALE;
export const worldY = (ly) => WORLD_Y + ly * WORLD_SCALE;

// Beat 01: plain sum bar (4 strictly equal slices representing equal weight 1)
export const SUM_SLICES = 4;
export const SUM_SLICE_W = 0.34;
export const SUM_SLICE_GAP = 0.04;

// Beat 02: depth arcs from HERO_ROW down to earlier rows (varying illustrative thicknesses, NO numeric weight labels!)
export const FULL_DEPTH_ARCS = Object.freeze([
  { targetRow: 0, width: 0.145, bow: 2.95 },
  { targetRow: 1, width: 0.048, bow: 2.50 },
  { targetRow: 2, width: 0.095, bow: 2.15 },
  { targetRow: 3, width: 0.130, bow: 1.85 },
  { targetRow: 5, width: 0.042, bow: 1.45 },
  { targetRow: 6, width: 0.115, bow: 1.15 },
  { targetRow: 7, width: 0.068, bow: 0.82 },
]);

// Beat 04+: block-sum landing nodes ONLY (emb row 0, block-1 sum row 3, block-2 sum row 6, current running sum row 7)
export const BLOCK_ARC_SOURCES = Object.freeze([
  { targetRow: 0, width: 0.145, bow: 2.85, kind: 'emb' },
  { targetRow: 3, width: 0.118, bow: 2.15, kind: 'block' },
  { targetRow: 6, width: 0.056, bow: 1.45, kind: 'block' },
  { targetRow: 7, width: 0.132, bow: 0.92, kind: 'running' },
]);

// Beat 04: block brackets ("12 layers" — NEVER "12 sublayers"!)
export const BLOCK_BRACKETS = Object.freeze([
  { fromRow: 1, toRow: 3, label: '12 layers' },
  { fromRow: 4, toRow: 6, label: '12 layers' },
]);

// Beat 05: two distinct sublayer query arc sets from HERO_ROW (varying thicknesses!)
export const ATTN_QUERY_ARCS = Object.freeze([
  { targetRow: 0, width: 0.140, bow: 2.75 },
  { targetRow: 3, width: 0.055, bow: 2.05 },
  { targetRow: 6, width: 0.125, bow: 1.40 },
  { targetRow: 7, width: 0.075, bow: 0.88 },
]);
export const MLP_QUERY_ARCS = Object.freeze([
  { targetRow: 0, width: 0.060, bow: 2.55 },
  { targetRow: 3, width: 0.135, bow: 1.85 },
  { targetRow: 6, width: 0.048, bow: 1.25 },
  { targetRow: 7, width: 0.145, bow: 0.78 },
]);

// Background dust
export const DUST = Object.freeze({ count: 360, seed: 560, spread: [40, 24, 14], z0: -10, x0: -2 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-06 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (53.0 to 54.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 53.0, 54.0));
}

/** Beat 01: column 3 builds upward row by row (1.2..4.4 s); other columns appear dim from start. */
export function cellBuild(t, col, row) {
  needT(t);
  if (col === FOCUS_COL) {
    const start = 1.2 + (row / (NY - 1)) * 2.8;
    return easeOut(seg(t, start, start + 0.42)) * masterFade(t);
  }
  return easeOut(seg(t, 0.3 + col * 0.05, 0.85 + col * 0.05)) * masterFade(t);
}

/** Dim every column except column 3 ("on"), slightly reviving cols 0..2 during Beat 03 sideways attention comparison. */
export function colDim(t, col) {
  needT(t);
  if (col === FOCUS_COL) return 1;
  const b3Side = easeIO(seg(t, 19.0, 19.8)) * (1 - easeIO(seg(t, 27.0, 27.8)));
  const b5Close = easeIO(seg(t, 37.2, 38.2)) * (1 - easeIO(seg(t, 46.2, 47.0)));
  if (col < FOCUS_COL && b3Side > 0) return clamp(0.22 + 0.24 * b3Side, 0.14, 0.55);
  return clamp(0.22 * (1 - 0.35 * b5Close), 0.12, 0.30);
}

/** Token labels below columns. */
export function tokenOpacity(t, col) {
  needT(t);
  const base = easeOut(seg(t, 0.4 + col * 0.05, 0.9 + col * 0.05));
  return base * (col === FOCUS_COL ? 1 : colDim(t, col) * 1.4) * masterFade(t);
}

/** Row labels left of grid (ellipsis row stays visible!). */
export function rowLabelOpacity(t, row) {
  needT(t);
  return easeOut(seg(t, 0.5 + row * 0.04, 1.0 + row * 0.04)) * 0.85 * masterFade(t);
}

/** Beat 01: plain sum equal-slice bar (2.0..6.0 s) and "1 1 1 1" marks (6.4 s); dims to outline in Beat 02, gone by Beat 03. */
export function plainSumState(t) {
  needT(t);
  const dimToOutline = easeIO(seg(t, 10.2, 11.2));
  const leaveB3 = 1 - easeIO(seg(t, 18.6, 19.4));
  const marksFade = 1 - easeIO(seg(t, 10.0, 10.8));
  const slices = [];
  for (let s = 0; s < SUM_SLICES; s += 1) {
    const start = 2.0 + s * 0.92;
    slices.push(easeOut(seg(t, start, start + 0.72)));
  }
  return {
    slices,
    fillOpacity: (1 - 0.85 * dimToOutline) * leaveB3 * masterFade(t),
    outlineOpacity: (0.45 + 0.35 * dimToOutline) * leaveB3 * masterFade(t),
    marksOpacity: easeOut(seg(t, 6.4, 7.1)) * marksFade * masterFade(t),
  };
}

/** Persistent tags: "rows drawn are a few of 93 layers" (Beats 01–06) and "illustrative: weights are learned; up to 9 sources" (Beats 02–06). */
export function persistentTagsState(t) {
  needT(t);
  // Gentle bounded lift in Beat 05 (peaks while camera is high, settles back before t=44 so tags never crop top!)
  const b5Lift = easeIO(seg(t, 37.2, 38.8)) * (1 - easeIO(seg(t, 42.0, 44.6)));
  return {
    rowsTagOpacity: easeOut(seg(t, 1.0, 1.8)) * masterFade(t),
    illusTagOpacity: easeOut(seg(t, 11.0, 11.8)) * masterFade(t),
    yOffset: 0.65 * b5Lift,
  };
}

/** Beat 02: initial depth arcs (10.8..14.4 s), pausing during Beat 03 rotation, fading out as Beat 04 re-aims to block nodes. */
export function fullDepthArcsState(t, idx) {
  needT(t);
  const start = 10.8 + idx * 0.34;
  const draw = easeIO(seg(t, start, start + 1.15));
  const dimB3 = easeIO(seg(t, 19.0, 19.8)) * (1 - easeIO(seg(t, 27.0, 27.8)));
  const fadeForBlocks = 1 - easeIO(seg(t, 31.6, 32.8));
  const op = seg(t, start, start + 0.28) * (1 - 0.88 * dimB3) * fadeForBlocks * masterFade(t);
  return { progress: draw, opacity: op };
}

/** Beat 03: faint sideways attention bundle (19.2..20.8 s) rotating 90 degrees into vertical depth arcs (21.2..25.6 s). */
export function rotateBeat3State(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 27.6, 28.4));
  const sideDraw = easeOut(seg(t, 19.2, 20.8));
  const sideGhostOp = seg(t, 19.2, 19.8) * (1 - 0.45 * easeIO(seg(t, 21.2, 23.0))) * leave * masterFade(t);
  const rotProg = easeIO(seg(t, 21.2, 25.4));
  const angle = rotProg * (Math.PI / 2); // +90 deg CCW turns leftward (-x) arcs into downward (-y) depth arcs!
  const rotOp = seg(t, 20.4, 21.2) * leave * masterFade(t);
  const acrossLblOp = easeOut(seg(t, 19.8, 20.6)) * leave * masterFade(t);
  const downLblOp = easeOut(seg(t, 25.0, 25.8)) * leave * masterFade(t);
  return { sideDraw, sideGhostOp, angle, rotOp, acrossLblOp, downLblOp };
}

/** Beat 04–06: "12 layers" brackets, block-sum nodes, re-aimed block depth arcs, and "up to 9 sources" counter. */
export function blockModeState(t) {
  needT(t);
  const b5Dim = easeIO(seg(t, 37.2, 38.2)) * (1 - easeIO(seg(t, 46.2, 47.0)));
  const bracketProg = easeIO(seg(t, 28.4, 30.8));
  const bracketOp = seg(t, 28.4, 29.0) * (1 - 0.45 * b5Dim) * masterFade(t);
  const nodeOp = easeOut(seg(t, 30.0, 31.4)) * masterFade(t);
  const arcDraw = (idx) => easeIO(seg(t, 31.8 + idx * 0.42, 33.4 + idx * 0.42));
  const arcOp = (idx) => seg(t, 31.8 + idx * 0.42, 32.2 + idx * 0.42) * (1 - 0.85 * b5Dim) * masterFade(t);
  const counterOp = easeOut(seg(t, 33.6, 34.3)) * (1 - easeIO(seg(t, 37.0, 37.8))) * masterFade(t);
  return { bracketProg, bracketOp, nodeOp, arcDraw, arcOp, counterOp };
}

/** Beat 05: two query marks on HERO_ROW ("attention step", "neuron step") firing depth arcs in turn + "187 queries in the model". */
export function beat5QueriesState(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 46.0, 46.8));
  const q1Op = easeOut(seg(t, 39.0, 39.8)) * leave * masterFade(t);
  const q2Op = easeOut(seg(t, 39.6, 40.4)) * leave * masterFade(t);
  const q1ArcProg = easeIO(seg(t, 40.8, 42.4));
  const q1ArcOp = seg(t, 40.8, 41.2) * (1 - 0.35 * easeIO(seg(t, 42.6, 43.2))) * leave * masterFade(t);
  const q2ArcProg = easeIO(seg(t, 42.4, 44.0));
  const q2ArcOp = seg(t, 42.4, 42.8) * leave * masterFade(t);
  const countOp = easeOut(seg(t, 44.2, 44.9)) * leave * masterFade(t);
  return { q1Op, q2Op, q1ArcProg, q1ArcOp, q2ArcProg, q2ArcOp, countOp };
}

/** Beat 06: attributed paper cost readouts appearing in turn (47.2 s and 49.6 s). */
export function beat6CostState(t) {
  needT(t);
  return {
    trainOp: easeOut(seg(t, 47.2, 48.0)) * masterFade(t),
    inferOp: easeOut(seg(t, 49.6, 50.4)) * masterFade(t),
  };
}

/** Gentle background dust drift. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.22) * 0.16 };
}
