// S4-06 cues: pure time-shaped choreography for "Rows without arcs" (66 s, 8 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-06-rows-without-arcs.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 36/64

// Grid handles labels 0..10; row 11 swaps cleanly from '36' to '64' at t = 3.0 s.
export const BASE_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…',
});

export const LINEAR_ROWS = Object.freeze([1, 2, 3, 5, 6, 7, 9]);
export const FULL_ROWS = Object.freeze([4, 8, 11]); // layers 4, 8, 64 (3:1 hybrid)
export const ALL_LAYER_ROWS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 11]);
export const IS_LINEAR = Object.freeze(Array.from({ length: NY }, (_, r) => LINEAR_ROWS.includes(r)));
export const IS_FULL = Object.freeze(Array.from({ length: NY }, (_, r) => FULL_ROWS.includes(r)));

export const WORLD_Y = -5.2; // rows 1..3 sit at y = -4.2..-2.2, matching Beat 02/03 camera framing
export const GRID_SEED = 6;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Fixed-thickness running-memory state bars behind linear rows (NEVER lengthen or thicken!)
export const STATE_BAR = Object.freeze({
  xMin: -7.8,
  xMax: 7.8,
  length: 15.6,
  thickness: 0.18,
  z: -0.4,
  baseOpacity: 0.44,
});

// Beat 03: floating 6x6 illustrative state matrix above row 2
export const MATRIX = Object.freeze({
  n: 6,
  row: 2,
  col: 3,
  worldX: 0.4,
  worldY: -1.45,
  worldZ: 0.9,
  cellSize: 0.30,
  gap: 0.06,
  overwriteRow: 2, // 0-indexed row inside 6x6 replaced when col 4 writes
});

// Beat 04: KV cache strips behind FULL attention rows ONLY (never linear rows, never emb)
export const CACHE = Object.freeze({
  z: -4.0,
  w: 1.52,
  h: 0.14,
  dy: 0.16,
  kOpacity: 0.92,
  vOpacity: 0.50,
});

// Beat 04 & 05: GB bar chart (strictly to scale from 0 to 28 GB)
export const CHART = Object.freeze({
  originX: -4.1,
  axisY: 0.55,
  axisLen: 10.64, // 0.38 world units per GB -> 28 GB = 10.64
  maxGb: 28,
  barH: 0.44,
  q27Gb: 6.6,      // 64 KB/tok at 100k tokens
  q4Gb: 14.7,      // 144 KB/tok at 100k tokens
  all64Gb: 26.2,   // 256 KB/tok at 100k tokens
  stateGb: 0.151,  // 37.7M numbers at fp32 (~151 MB) -> true scale sliver!
  yAll64: 4.85,
  yQ4: 3.65,
  yQ27: 2.45,
  yState: 1.35,
});

// Beat 07: KDA 6 channel lanes on linear row 2, each with a visibly distinct decay rate
export const KDA = Object.freeze({
  row: 2,
  lanes: 6,
  segments: 28,
  laneSpacing: 0.21,
  laneThickness: 0.085,
  // Fast -> slow per-channel forgetting rates (distinct speeds, never uniform!)
  decayRates: Object.freeze([4.2, 2.2, 1.15, 0.58, 0.24, 0.07]),
  spatialDecay: Object.freeze([3.4, 2.1, 1.3, 0.72, 0.32, 0.08]),
});

// Beat 08: NoPE attention row (row 8) with position ticks that fade while arcs stay
export const NOPE = Object.freeze({
  row: 8,
  src: 6,
  targets: Object.freeze([0, 1, 2, 3, 4, 5]),
});

export const DUST = Object.freeze({ count: 360, seed: 46, spread: [44, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-06 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (65.0 to 66.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 65.0, 66.0));
}

/** Top row label swaps from '36' to '64' at t = 3.0 s. */
export function topRowLabels(t) {
  needT(t);
  const mf = masterFade(t);
  const swap = easeIO(seg(t, 2.75, 3.25));
  const rowDim11 = rowVisibility(t, 11);
  return {
    op36: (1 - swap) * 0.9 * rowDim11 * mf,
    op64: swap * 0.9 * rowDim11 * mf,
  };
}

/** Per-row visibility/dim factor across the 8 beats. */
export function rowVisibility(t, row) {
  needT(t);
  // Beat 02 (8.6..17.8): focus rows 1..3 gently
  const b2 = easeIO(seg(t, 8.6, 9.4)) * (1 - easeIO(seg(t, 17.6, 18.2)));
  // Beat 03 (18.2..25.4): focus row 2 gently, dim other rows so 6x6 matrix pops
  const b3 = easeIO(seg(t, 18.2, 19.0)) * (1 - easeIO(seg(t, 25.0, 25.8)));
  // Beat 05 (35.0..43.4): dim entire grid strongly behind the GB comparison chart
  const b5 = easeIO(seg(t, 34.4, 35.3)) * (1 - easeIO(seg(t, 43.2, 44.0)));
  // Beat 06 (43.8..52.6): brighten attention rows (4, 8, 11) + comparison linear row 6
  const b6 = easeIO(seg(t, 43.8, 44.6)) * (1 - easeIO(seg(t, 52.4, 53.1)));
  // Beat 07 (53.0..59.0): focus linear row 2 for KDA 6-lane split
  const b7 = easeIO(seg(t, 53.0, 53.8)) * (1 - easeIO(seg(t, 58.8, 59.5)));
  // Beat 08 (59.4..64.8): focus attention row 8 for NoPE
  const b8 = easeIO(seg(t, 59.4, 60.1)) * (1 - easeIO(seg(t, 64.5, 65.2)));

  let v = 1;
  if (b2 > 0) {
    const keep = (row >= 1 && row <= 3) ? 1 : 0.42;
    v *= 1 - (1 - keep) * b2;
  }
  if (b3 > 0) {
    const keep = row === MATRIX.row ? 0.92 : 0.28;
    v *= 1 - (1 - keep) * b3;
  }
  if (b5 > 0) {
    v *= 1 - 0.86 * b5;
  }
  if (b6 > 0) {
    const keep = IS_FULL[row] ? 1.0 : (row === 6 ? 0.82 : 0.34);
    v *= 1 - (1 - keep) * b6;
  }
  if (b7 > 0) {
    const keep = row === KDA.row ? 1.0 : 0.25;
    v *= 1 - (1 - keep) * b7;
  }
  if (b8 > 0) {
    const keep = row === NOPE.row ? 1.0 : 0.26;
    v *= 1 - (1 - keep) * b8;
  }
  return clamp(v, 0.08, 1);
}

/** Beat 01: initial Series 1 arcs on ALL rows, then linear rows drop arcs permanently at 3.6..5.4 s. */
export function beat1ArcAlpha(t, row) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 1.2, 2.2));
  const leaveAll = 1 - easeIO(seg(t, 7.8, 8.6));
  if (IS_LINEAR[row]) {
    // Linear rows lose their arcs in Beat 01 and NEVER show arcs again.
    const drop = 1 - easeIO(seg(t, 3.6, 5.4));
    return enter * drop * mf;
  }
  if (IS_FULL[row]) {
    const pulse = 0.65 + 0.35 * seg(t, 5.8, 6.4) * (1 - seg(t, 7.1, 7.8));
    return enter * pulse * leaveAll * mf;
  }
  return 0;
}

/** Beat 01: single pulse bundle on full attention rows 4, 8, 64 (5.8..7.6 s). */
export function beat1FullPulseAlpha(t) {
  needT(t);
  const enter = easeIO(seg(t, 5.8, 6.3));
  const leave = 1 - easeIO(seg(t, 7.4, 8.2));
  return enter * leave * masterFade(t);
}

/** Model label ("Qwen3.8-27B (2026)" vs "Kimi K3 (2026)") and position per beat. */
export function modelLabels(t) {
  needT(t);
  const mf = masterFade(t);
  const inB5 = easeIO(seg(t, 34.4, 35.3)) * (1 - easeIO(seg(t, 43.2, 44.0)));
  const inB2B3 = easeIO(seg(t, 8.5, 9.2)) * (1 - easeIO(seg(t, 25.4, 26.2)));
  const qwenOp = easeIO(seg(t, 3.0, 3.6)) * (1 - easeIO(seg(t, 52.4, 53.0))) * (1 - 0.85 * inB5) * (1 - inB2B3) * mf;

  const kimiB7 = easeIO(seg(t, 53.2, 54.0)) * (1 - easeIO(seg(t, 58.6, 59.3))) * mf;
  const kimiB8 = easeIO(seg(t, 59.6, 60.3)) * (1 - easeIO(seg(t, 64.5, 65.2))) * mf;

  // Row-type key & elision note: visible in Beats 01 (after 3.0) and 06 (omitted in Beat 04 so "no cache, fixed state" has full space)
  const keyB1 = easeIO(seg(t, 3.2, 3.9)) * (1 - easeIO(seg(t, 8.2, 8.8)));
  const keyB6 = easeIO(seg(t, 44.0, 44.8)) * (1 - easeIO(seg(t, 52.3, 53.0)));
  const keyOp = clamp(Math.max(keyB1, keyB6), 0, 1) * mf;
  const elisionOp = clamp(Math.max(keyB1, keyB6, easeIO(seg(t, 26.2, 27.0)) * (1 - easeIO(seg(t, 34.4, 35.2)))), 0, 1) * mf;

  return { qwenOp, kimiB7, kimiB8, keyOp, elisionOp };
}

/** Beat 02..08: fixed-thickness state bars behind LINEAR rows ONLY. */
export function stateBarState(t, row) {
  needT(t);
  if (!IS_LINEAR[row]) return { opacity: 0, slide: 0 };
  const mf = masterFade(t);
  const slide = easeIO(seg(t, 9.0, 10.6));
  // Hide row 2's single bar during Beat 07 when it splits into 6 KDA lanes!
  const splitOut = row === KDA.row
    ? easeIO(seg(t, 53.4, 54.4)) * (1 - easeIO(seg(t, 58.8, 59.5)))
    : 0;
  const vis = rowVisibility(t, row);
  const inB5 = easeIO(seg(t, 34.4, 35.3)) * (1 - easeIO(seg(t, 43.2, 44.0)));
  const opacity = slide * (1 - splitOut) * vis * (1 - 0.85 * inB5) * mf;
  return { opacity, slide };
}

/** Beat 02: left-to-right column compute on rows 1..3 (11.0 to 16.2 s). */
export function beat2WritePulse(t, row, col) {
  needT(t);
  if (row < 1 || row > 3) return { write: 0, read: 0, barGlow: 0, cellGlow: 0 };
  const step = 0.68;
  const rowLag = (row - 1) * 0.14;
  const start = 11.0 + col * step + rowLag;
  const wProg = seg(t, start, start + 0.34);
  const rProg = seg(t, start + 0.18, start + 0.52);
  const write = wProg > 0 && wProg < 1 ? Math.sin(wProg * Math.PI) : 0;
  const read = rProg > 0 && rProg < 1 ? Math.sin(rProg * Math.PI) * 0.65 : 0;
  const barGlow = seg(t, start + 0.10, start + 0.28) * (1 - easeIO(seg(t, start + 0.35, start + 1.15)));
  const cellGlow = seg(t, start, start + 0.16) * (1 - easeIO(seg(t, start + 0.30, start + 0.80)));
  return { write, read, barGlow, cellGlow };
}

/** Beat 02 explanatory label opacity. */
export function beat2LabelOpacity(t) {
  needT(t);
  return easeIO(seg(t, 10.6, 11.4)) * (1 - easeIO(seg(t, 17.2, 18.0))) * masterFade(t);
}

/** Beat 03: floating 6x6 illustrative state matrix (18.6 to 25.4 s). */
export function matrixState(t) {
  needT(t);
  const mf = masterFade(t);
  const rise = easeOut(seg(t, 18.6, 20.0));
  const leave = 1 - easeIO(seg(t, 25.0, 25.8));
  const opacity = rise * leave * mf;
  const overwrite = easeIO(seg(t, 20.4, 21.6));
  const overwriteFlash = seg(t, 20.4, 21.0) * (1 - easeIO(seg(t, 21.2, 22.6)));
  const decay = easeIO(seg(t, 23.0, 25.0));
  const noteOverwrite = easeIO(seg(t, 20.4, 20.9)) * (1 - easeIO(seg(t, 22.6, 23.1))) * mf;
  const noteDecay = easeIO(seg(t, 23.0, 23.5)) * leave * mf;
  return {
    opacity,
    rise,
    overwrite,
    overwriteFlash,
    decay,
    noteOverwrite,
    noteDecay,
  };
}

/** Beat 04: KV cache strips behind FULL attention rows (4, 8, 11) ONLY (26.2 to 34.6 s). */
export function cacheStripState(t, col) {
  needT(t);
  const mf = masterFade(t);
  const step = 0.65;
  const start = 26.2 + col * step;
  const appear = easeOut(seg(t, start, start + 0.48));
  const leave = 1 - easeIO(seg(t, 34.4, 35.3));
  const flash = seg(t, start, start + 0.22) * (1 - easeIO(seg(t, start + 0.28, start + 0.72)));
  return {
    opacity: appear * leave * mf,
    flash,
  };
}

/** Beat 04 labels ("no cache, fixed state" and "KV cache (16 attention layers)"). */
export function beat4Labels(t) {
  needT(t);
  const mf = masterFade(t);
  const op = easeIO(seg(t, 27.6, 28.6)) * (1 - easeIO(seg(t, 34.3, 35.1))) * mf;
  return { op };
}

/** Beat 04 & 05: GB comparison bar chart (32.0 to 43.8 s). */
export function chartState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 31.8, 32.6));
  const leave = 1 - easeIO(seg(t, 43.2, 44.0));
  const opacity = enter * leave * mf;
  const backdropOp = easeIO(seg(t, 34.5, 35.4)) * leave * mf;

  return {
    opacity,
    backdropOp,
    q27Prog: easeIO(seg(t, 32.0, 34.0)),
    q27LabelOp: easeIO(seg(t, 32.4, 33.4)) * leave * mf,
    q4Prog: easeIO(seg(t, 35.6, 37.6)),
    q4Op: easeIO(seg(t, 35.4, 36.2)) * leave * mf,
    all64Prog: easeIO(seg(t, 38.0, 40.0)),
    all64Op: easeIO(seg(t, 37.8, 38.6)) * leave * mf,
    sliverOp: easeIO(seg(t, 40.2, 41.0)) * leave * mf,
    sizeTagOp: easeIO(seg(t, 41.0, 41.8)) * leave * mf,
  };
}

/** Beat 06: The trade — long attention arc (col 6 -> col 0) vs fading linear write (43.8 to 52.6 s). */
export function beat6State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = 1 - easeIO(seg(t, 52.2, 53.0));
  const arcProg = easeIO(seg(t, 44.6, 46.8));
  const arcOp = easeIO(seg(t, 44.4, 45.0)) * leave * mf;
  // On linear row 6: write at col 0 glows bright at 47.4, then fades smoothly across 47.8..50.6
  const writeEnter = easeOut(seg(t, 47.2, 47.8));
  const writeFade = 1 - 0.86 * easeIO(seg(t, 47.8, 50.4));
  const linearOp = writeEnter * leave * mf;
  const studyNoteOp = easeIO(seg(t, 50.2, 51.0)) * leave * mf;
  return {
    arcProg,
    arcOp,
    linearOp,
    linearStrength: writeEnter * writeFade,
    studyNoteOp,
  };
}

/** Beat 07: KDA 6-lane per-channel forgetting (53.0 to 59.0 s). */
export function beat7KdaState(t) {
  needT(t);
  const mf = masterFade(t);
  const split = easeIO(seg(t, 53.4, 54.8));
  const leave = 1 - easeIO(seg(t, 58.6, 59.4));
  const opacity = split * leave * mf;
  // Write arrives at t = 55.2 s; elapsed time drives per-channel exponential decay
  const writeAge = Math.max(0, t - 55.2);
  const writeActive = easeOut(seg(t, 55.0, 55.4));
  const tagOp = easeIO(seg(t, 53.8, 54.6)) * leave * mf;
  return {
    opacity,
    split,
    writeActive,
    writeAge,
    tagOp,
  };
}

/** Beat 08: NoPE attention row (59.4 to 64.8 s) — position ticks fade while arcs stay bright. */
export function beat8NopeState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 59.6, 60.4));
  const leave = 1 - easeIO(seg(t, 64.6, 65.4));
  const arcProg = easeOut(seg(t, 59.6, 61.0));
  const arcOp = enter * leave * mf;
  // Position ticks appear at 59.8 and fade COMPLETELY out over 60.6..62.0 while arcs stay!
  const tickOp = easeIO(seg(t, 59.6, 60.1)) * (1 - easeIO(seg(t, 60.6, 62.0))) * mf;
  const tagOp = easeIO(seg(t, 61.0, 61.8)) * leave * mf;
  return {
    arcProg,
    arcOp,
    tickOp,
    tagOp,
  };
}

/** Combined cell glow for grid.update(). */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 02 write/read compute on rows 1..3
  if (t >= 10.8 && t <= 17.5 && row >= 1 && row <= 3) {
    g = Math.max(g, beat2WritePulse(t, row, col).cellGlow * 0.9);
  }
  // Beat 03: column 4 row 2 flashes during overwrite
  if (row === MATRIX.row && col === 4) {
    g = Math.max(g, matrixState(t).overwriteFlash * 0.95);
  }
  // Beat 04: columns flash as cache strips build
  if (t >= 26.0 && t <= 33.5 && row >= 1) {
    g = Math.max(g, cacheStripState(t, col).flash * (IS_FULL[row] ? 0.75 : 0.35));
  }
  // Beat 06: col 6 & col 0 on attention row 4; col 0 on linear row 6
  if (t >= 44.0 && t <= 52.8) {
    const b6 = beat6State(t);
    if (row === 4 && col === 6) g = Math.max(g, b6.arcOp * 0.85);
    if (row === 4 && col === 0) g = Math.max(g, b6.arcProg * b6.arcOp * 0.95);
    if (row === 6 && col === 0) g = Math.max(g, b6.linearStrength * b6.linearOp * 0.9);
  }
  // Beat 07: col 1 on row 2 flashes when KDA write lands
  if (row === KDA.row && col === 1) {
    const hit = seg(t, 55.0, 55.3) * (1 - easeIO(seg(t, 55.4, 56.4)));
    g = Math.max(g, hit * 0.95);
  }
  return clamp(g, 0, 1);
}

export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
