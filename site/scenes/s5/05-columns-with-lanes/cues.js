// S5-05 cues: pure time-shaped choreography for "Columns with lanes" (54 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-05-columns-with-lanes.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // Row labels intentionally hidden per storyboard
export const WORLD_Y = -4.5; // rows 3..6 sit at world y = -1.5..+1.5, dead-center above caption + chips
export const GRID_SEED = 55;
export const SPACING_X = 2.2;
export const FOCUS_COL = 3; // column 3 ("on"), colX(3) = 0
export const BLOCK_ROW = 5; // row 5 -> world y = +0.5
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j; // local y inside world

// 4 equal-width lanes filling the 1.8 cell width (0.38 wide, 0.08 gap: 4*0.38 + 3*0.08 = 1.76)
export const LANE_COUNT = 4;
export const LANE_W = 0.38;
export const LANE_GAP = 0.08;
export const LANE_PITCH = LANE_W + LANE_GAP;
export const laneOffsetX = (l) => (l - (LANE_COUNT - 1) / 2) * LANE_PITCH; // -0.69, -0.23, +0.23, +0.69

// Row-5 block positioned cleanly right of column 3
export const BLOCK = Object.freeze({ x: 2.35, y: BLOCK_ROW, w: 1.28, h: 0.72 });

// Illustrative approximate doubly-stochastic 4x4 matrix (20 Sinkhorn steps -> rows & cols sum to ~1)
export const MHC_MATRIX = Object.freeze([
  Object.freeze([0.52, 0.21, 0.16, 0.11]),
  Object.freeze([0.19, 0.48, 0.20, 0.12]),
  Object.freeze([0.17, 0.19, 0.45, 0.19]),
  Object.freeze([0.12, 0.12, 0.19, 0.58]),
]);

// Illustrative read/write weights for mHC (Beats 02–04)
export const MHC_READ_W = Object.freeze([0.85, 0.42, 0.68, 0.30]);
export const MHC_WRITE_W = Object.freeze([0.38, 0.90, 0.52, 0.76]);

// Illustrative write dial scalars in [0, 2] for Gated Residual (Beat 06)
export const GATED_WRITE_SCALARS = Object.freeze([0.55, 1.55, 1.15, 0.35]);

// Rows between which mHC mixing ribbons draw in Beats 03–04
export const MIX_PAIRS = Object.freeze([3, 4, 5]); // 3->4, 4->5, 5->6

// Background dust
export const DUST = Object.freeze({ count: 360, seed: 550, spread: [42, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-05 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (53.0 to 54.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 53.0, 54.0));
}

/** Grid cells build quickly at start. */
export function cellBuild(t, col, row) {
  needT(t);
  const start = 0.2 + col * 0.05 + row * 0.03;
  return easeOut(seg(t, start, start + 0.35)) * masterFade(t);
}

/** Column dimming: keep column 3 hero, softly dim neighbours, clear space right of col 3 during close-up Beats 02–06. */
export function gridColDim(t, col) {
  needT(t);
  const closeup = easeIO(seg(t, 7.6, 8.8)) * (1 - easeIO(seg(t, 49.0, 51.5)));
  const wideReturn = easeIO(seg(t, 49.0, 51.5));
  if (col === FOCUS_COL) return 1;
  // Columns 4 and 5 sit behind the block / 4x4 balance readout during close-ups: dim extra low so diagrams read crisply
  if (col === 4 || col === 5) {
    return clamp(0.32 * (1 - 0.78 * closeup) + 0.38 * wideReturn, 0.06, 0.72);
  }
  return clamp(0.32 * (1 - 0.32 * closeup) + 0.38 * wideReturn, 0.20, 0.72);
}

/** Token label opacity below columns. */
export function tokenOpacity(t, col) {
  needT(t);
  const base = easeOut(seg(t, 0.3 + col * 0.05, 0.8 + col * 0.05));
  return base * (col === FOCUS_COL ? 1 : gridColDim(t, col)) * masterFade(t);
}

/** Beat 01: one continuous accent residual band rising up column 3 (1.2..5.6 s), fading as lanes split (8.0..9.8 s). */
export function singleStreamState(t) {
  needT(t);
  const rise = easeIO(seg(t, 1.2, 5.6));
  const fadeOut = 1 - easeIO(seg(t, 8.0, 9.6));
  const opacity = seg(t, 1.0, 1.4) * fadeOut * masterFade(t);
  return { rise, opacity };
}

/** Beat 01: small addition flash on row j of column 3 as the single stream passes it. */
export function beat1RowAdd(t, row) {
  needT(t);
  const st = singleStreamState(t);
  if (st.opacity <= 0.005) return 0;
  const front = st.rise * (NY - 1);
  const dist = Math.abs(front - row);
  const pulse = dist < 1.1 ? (1 - dist / 1.1) : 0;
  const settled = front >= row ? 0.28 : 0;
  return clamp(Math.max(pulse, settled) * st.opacity, 0, 1);
}

/** Lane split progress for column col (0 = single centered band, 1 = 4 equal lanes side by side). */
export function laneSplit(t, col) {
  needT(t);
  if (col === FOCUS_COL) return easeIO(seg(t, 8.0, 10.4));
  const dist = Math.abs(col - FOCUS_COL);
  const start = 10.8 + (dist - 1) * 0.32;
  return easeIO(seg(t, start, start + 1.1));
}

/** Lane opacity for column col (0 before split starts, full once visible). */
export function laneOpacity(t, col) {
  needT(t);
  const appear = col === FOCUS_COL
    ? easeOut(seg(t, 7.9, 8.6))
    : easeOut(seg(t, 10.6 + (Math.abs(col - FOCUS_COL) - 1) * 0.3, 11.4 + (Math.abs(col - FOCUS_COL) - 1) * 0.3));
  const d = col === FOCUS_COL ? 1 : gridColDim(t, col);
  return appear * d * masterFade(t);
}

/** Beat 04 (30.0..32.0 s): steady equal-brightness wave climbing ALL 4 lanes of column 3 together (proving balanced depth!). */
export function steadyDepthWave(t, row) {
  needT(t);
  const u = seg(t, 30.0, 32.0);
  if (u <= 0 || u >= 1) return 0;
  const yFront = easeIO(u) * (NY - 1);
  const dist = Math.abs(yFront - row);
  const env = seg(u, 0, 0.12) * (1 - seg(u, 0.85, 1));
  return dist < 1.8 ? (1 - dist / 1.8) * env * 0.85 * masterFade(t) : 0;
}

/** Row-5 block box opacity (Beats 02..06, fades during final wide pull-out). */
export function blockState(t) {
  needT(t);
  const appear = easeIO(seg(t, 12.6, 13.4));
  const leave = 1 - easeIO(seg(t, 49.0, 50.4));
  return { opacity: appear * leave * masterFade(t) };
}

/** Mode labels: DeepSeek-V4 (2026) in Beats 02–04, Qwen3.8-Flash-Next (2026) in Beats 05–06, + persistent "illustrative weights". */
export function modeLabelsState(t) {
  needT(t);
  const leaveWide = 1 - easeIO(seg(t, 49.0, 50.4));
  const mhc = easeIO(seg(t, 12.6, 13.4)) * (1 - easeIO(seg(t, 33.0, 34.0))) * masterFade(t);
  const gated = easeIO(seg(t, 34.0, 35.0)) * leaveWide * masterFade(t);
  const illus = easeIO(seg(t, 12.8, 13.6)) * leaveWide * masterFade(t);
  return { mhcOpacity: mhc, gatedOpacity: gated, illusOpacity: illus };
}

/** Beat 02–04: mHC read blend ribbons (13.0..15.0 s), write ribbons (16.4..18.4 s), mixing ribbons (18.8..22.6 s). */
export function mhcFlowState(t) {
  needT(t);
  const fadeOut = 1 - easeIO(seg(t, 33.0, 34.6));
  const readProg = easeIO(seg(t, 13.0, 15.0));
  const writeProg = easeIO(seg(t, 16.4, 18.4));
  const mixProg = easeIO(seg(t, 18.8, 22.6));
  return {
    readProgress: readProg,
    readOpacity: seg(t, 13.0, 13.4) * fadeOut * masterFade(t),
    writeProgress: writeProg,
    writeOpacity: seg(t, 16.4, 16.8) * fadeOut * masterFade(t),
    mixProgress: mixProg,
    mixOpacity: seg(t, 18.8, 19.3) * fadeOut * masterFade(t),
  };
}

/** Beat 04: 4x4 balance readout card (24.8..32.6 s) + row/col "about 1" labels appearing one by one (26.4..29.6 s). */
export function balanceMatrixState(t) {
  needT(t);
  const fadeOut = 1 - easeIO(seg(t, 32.8, 33.8));
  const cardOpacity = easeIO(seg(t, 24.8, 26.0)) * fadeOut * masterFade(t);
  const rowSumOpacity = (r) => easeOut(seg(t, 26.4 + r * 0.36, 26.85 + r * 0.36)) * fadeOut * masterFade(t);
  const colSumOpacity = (c) => easeOut(seg(t, 28.0 + c * 0.36, 28.45 + c * 0.36)) * fadeOut * masterFade(t);
  return { cardOpacity, rowSumOpacity, colSumOpacity };
}

/** Beats 05–06: Gated Residual read lines + gate glyphs + average merge (35.2..39.6 s) and write dials "0 to 2" (41.6..45.6 s). */
export function gatedResState(t) {
  needT(t);
  const leaveWide = 1 - easeIO(seg(t, 49.0, 50.4));
  const straightOpacity = easeIO(seg(t, 33.4, 34.8)) * leaveWide * masterFade(t);
  const readProg = easeIO(seg(t, 35.2, 39.2));
  const readOpacity = seg(t, 35.2, 35.7) * leaveWide * masterFade(t);
  const gateOpacity = easeOut(seg(t, 36.2, 37.2)) * leaveWide * masterFade(t);
  const avgOpacity = easeOut(seg(t, 37.8, 38.8)) * leaveWide * masterFade(t);

  const writeProg = easeIO(seg(t, 41.6, 45.2));
  const writeOpacity = seg(t, 41.6, 42.1) * leaveWide * masterFade(t);
  const dialOpacity = easeOut(seg(t, 42.6, 43.8)) * leaveWide * masterFade(t);
  const dialLabelOpacity = easeOut(seg(t, 43.8, 44.8)) * leaveWide * masterFade(t);

  // Beat 06 (44.8..48.4 s): old lanes pass straight up unchanged beside the block
  const passU = seg(t, 44.8, 48.4);
  const passEnv = seg(passU, 0, 0.14) * (1 - seg(passU, 0.84, 1));
  const passY = 2.6 + easeIO(passU) * 4.8; // local y 2.6..7.4 passing right by row 5 unchanged!
  return {
    straightOpacity,
    readProgress: readProg,
    readOpacity,
    gateOpacity,
    avgOpacity,
    writeProgress: writeProg,
    writeOpacity,
    dialOpacity,
    dialLabelOpacity,
    passActive: passU > 0 && passU < 1,
    passY,
    passOpacity: passEnv * leaveWide * masterFade(t),
    unchangedNoteOpacity: easeOut(seg(t, 44.8, 45.6)) * leaveWide * masterFade(t),
  };
}

/** Gentle dust drift. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.23) * 0.16 };
}
