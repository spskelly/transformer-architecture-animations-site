// S4-07 cues: pure time-shaped choreography for "All of it at once" (56 s, 7 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-07-the-stack.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 93 (and restored to 36 in Beat 07!)

// Grid handles rows 0..10; row 11 swaps from '93' (Kimi K3.1 Pro) to '36' (plain Qwen3-4B in Beat 07).
export const BASE_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…',
});

export const LINEAR_ROWS = Object.freeze([1, 2, 3, 5, 6, 7, 9]);
export const FULL_ROWS = Object.freeze([4, 8, 11]); // 3:1 pattern (every 4th row)
export const ALL_LAYER_ROWS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 11]);
export const IS_LINEAR = Object.freeze(Array.from({ length: NY }, (_, r) => LINEAR_ROWS.includes(r)));
export const IS_FULL = Object.freeze(Array.from({ length: NY }, (_, r) => FULL_ROWS.includes(r)));

export const WORLD_Y = -4.6; // rows 0..11 sit at y = -4.6..+6.4 (clean clearance above bottom 28% caption zone)
export const GRID_SEED = 7;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Fixed-thickness running-memory state bars (reused visual grammar from s4-06)
export const STATE_BAR = Object.freeze({
  xMin: -7.8,
  xMax: 7.8,
  length: 15.6,
  thickness: 0.18,
  z: -0.4,
  baseOpacity: 0.44,
});

// Beat 02: attention row 8 focus — compressed MLA strip + chosen sparse arcs
export const FOCUS_ATTN_ROW = 8;
export const SPARSE_SRC = 6;
export const SPARSE_CHOSEN = Object.freeze([1, 4]); // top chosen keys (recalling s4-05)
export const SPARSE_SKIPPED = Object.freeze([0, 2, 3, 5]);

// Beat 03: thin compressed cache strips behind FULL_ROWS at z = -4.0 + pulled-forward 27.0 + 6.0 KB breakdown
export const STRIP = Object.freeze({
  z: -4.0,
  w: 1.50,
  h: 0.11, // visibly thinner compressed latent bar than full K+V!
  mlaKb: 27.0,
  idxKb: 6.0,
  totalKb: 33.0,
  scaleY: 0.125, // 33.0 KB -> 4.125 units (27.0 -> 3.375, 6.0 -> 0.750)
  panelX: 5.4,
  panelBaseY: -0.25,
  panelZ: 1.2,
  barW: 1.65,
});

// Beat 04: shared from-zero KB/token horizontal bar chart (0..150 KB)
export const CHART = Object.freeze({
  originX: -3.4,
  axisY: 0.10,
  axisLen: 10.5, // 0.070 units per KB -> 150 KB = 10.5
  maxKb: 150,
  q4Kb: 144,
  dsKb: 69,
  q27Kb: 64,
  kimiKb: 33.0,
  kimiMlaKb: 27.0,
  kimiVllmKb: 30.1,
  flashKb: 24.0,
  flashMaxKb: 27.0,
  yQ4: 5.45,
  yDs: 4.08,
  yQ27: 3.32,
  yKimi: 2.28,
  yFlash: 0.90,
});

// Beat 05: three side-by-side 4-row lab stacks (Qwen, Moonshot, SenseNova)
export const LABS = Object.freeze([
  { id: 'qwen', name: 'Qwen', x: -8.0, sparse: true },
  { id: 'moonshot', name: 'Moonshot', x: 0.0, sparse: true },
  { id: 'sensenova', name: 'SenseNova', x: 8.0, sparse: false },
]);

// Beat 06: enlarged 12-row Qwen3.8-Flash-Next stack (3:1 pattern, real 48 layers)
export const FLASH_STACK = Object.freeze({
  x: -3.2,
  baseY: -2.0,
  rows: 12,
  pitchY: 0.68,
  cols: 6,
  spacingX: 1.38,
  cellW: 1.12,
  cellH: 0.36,
});

// Beat 07: plain Series 1 grid return + single vertical pulse climbing col 4
export const PULSE_COL = 4;

export const DUST = Object.freeze({ count: 360, seed: 47, spread: [44, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-07 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (55.0 to 56.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 55.0, 56.0));
}

/** Main grid overall visibility: visible Beats 01..03, dimmed in Beat 04, hidden in Beats 05..06, restored plain in Beat 07! */
export function mainGridPresence(t) {
  needT(t);
  const mf = masterFade(t);
  const dimB4 = easeIO(seg(t, 23.4, 24.2)) * (1 - easeIO(seg(t, 31.2, 32.0)));
  const hideB5B6 = easeIO(seg(t, 31.2, 32.0)) * (1 - easeIO(seg(t, 48.2, 49.4)));
  const b4Factor = 1 - 0.88 * dimB4;
  const b56Factor = 1 - hideB5B6;
  return clamp(b4Factor * b56Factor, 0, 1) * mf;
}

/** Per-row visibility inside the main grid (Beat 02 focuses row 8; Beat 07 is 100% uniform!). */
export function mainRowVisibility(t, row) {
  needT(t);
  const b2 = easeIO(seg(t, 8.4, 9.2)) * (1 - easeIO(seg(t, 15.6, 16.4)));
  let v = 1;
  if (b2 > 0) {
    const keep = row === FOCUS_ATTN_ROW ? 1.0 : (IS_FULL[row] ? 0.50 : 0.22);
    v *= 1 - (1 - keep) * b2;
  }
  return v * mainGridPresence(t);
}

/** Row 11 label: '93' in Beats 01..04, '36' when plain Series 1 grid returns in Beat 07. */
export function topRowLabels(t) {
  needT(t);
  const mf = masterFade(t);
  const inPlain = easeIO(seg(t, 48.2, 49.4));
  const vis11 = mainRowVisibility(t, 11);
  return {
    op93: (1 - inPlain) * 0.9 * vis11,
    op36: inPlain * 0.9 * vis11 * mf,
  };
}

/** Beat 01: Kimi K3.1 Pro label (3.4 s), illustrative tag (4.0 s), bottom-up linear bar pulse (4.4..6.4 s), attention pulse (6.6..7.6 s). */
export function beat1State(t) {
  needT(t);
  const mf = masterFade(t);
  const leaveB1 = 1 - easeIO(seg(t, 8.0, 8.8));
  const leaveModel = 1 - easeIO(seg(t, 23.3, 24.0));
  return {
    modelOp: easeIO(seg(t, 3.2, 3.8)) * leaveModel * mf,
    tagOp: easeIO(seg(t, 3.8, 4.4)) * leaveB1 * mf,
    attnPulseOp: easeIO(seg(t, 6.5, 6.9)) * (1 - easeIO(seg(t, 7.6, 8.3))) * mf,
  };
}

/** Beat 01: sequential bottom-up pulse on linear rows (4.4 to 6.4 s). */
export function linearBarPulse(t, row) {
  needT(t);
  const idx = LINEAR_ROWS.indexOf(row);
  if (idx < 0) return 0;
  const start = 4.4 + idx * 0.24;
  return seg(t, start, start + 0.22) * (1 - easeIO(seg(t, start + 0.28, start + 0.72)));
}

/** State bars behind linear rows: present in Beats 01..03, fade in Beat 04, GONE in Beats 05..07! */
export function stateBarOpacity(t, row) {
  needT(t);
  if (!IS_LINEAR[row]) return 0;
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 0.8, 1.8));
  const leaveBeforeB4 = 1 - easeIO(seg(t, 23.3, 24.1));
  return enter * leaveBeforeB4 * mainRowVisibility(t, row) * mf;
}

/** Beat 02: attention row 8 thin MLA strip + chosen sparse arcs + chips (8.4 to 15.6 s). */
export function beat2State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 8.6, 9.4));
  const leave = 1 - easeIO(seg(t, 15.6, 16.4));
  const stripProg = easeIO(seg(t, 8.8, 10.6));
  const arcProg = easeIO(seg(t, 10.0, 12.2));
  const chipOp = easeIO(seg(t, 12.6, 13.6)) * leave * mf;
  return {
    opacity: enter * leave * mf,
    stripProg,
    arcProg,
    chipOp,
  };
}

/** Beat 03: compressed cache strips behind FULL_ROWS + pulled-forward 27.0 + 6.0 KB breakdown (16.0 to 23.2 s). */
export function beat3State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 16.0, 16.8));
  const leave = 1 - easeIO(seg(t, 23.2, 24.0));
  const stripOp = enter * leave * mf;
  const pullProg = easeIO(seg(t, 16.6, 18.8));
  const splitProg = easeIO(seg(t, 18.4, 20.0));
  const blocksProg = easeIO(seg(t, 19.6, 21.6));
  const totalOp = easeIO(seg(t, 21.0, 22.0)) * leave * mf;
  const qualOp = easeIO(seg(t, 22.2, 22.9)) * leave * mf;
  return {
    stripOp,
    pullProg,
    splitProg,
    blocksProg,
    totalOp,
    qualOp,
  };
}

/** Beat 04: shared from-zero KB/token horizontal bar chart (23.6 to 31.2 s). */
export function beat4ChartState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 23.6, 24.3));
  const leave = 1 - easeIO(seg(t, 31.1, 31.9));
  const opacity = enter * leave * mf;
  return {
    opacity,
    q4Prog: easeIO(seg(t, 24.4, 26.4)),
    dsProg: easeIO(seg(t, 25.4, 26.8)),
    q27Prog: easeIO(seg(t, 25.8, 27.2)),
    kimiProg: easeIO(seg(t, 26.8, 28.4)),
    flashProg: easeIO(seg(t, 27.4, 28.6)),
    ctxOp: easeIO(seg(t, 25.2, 26.0)) * leave * mf,
    kimiOp: easeIO(seg(t, 26.6, 27.3)) * leave * mf,
    flashOp: easeIO(seg(t, 27.2, 27.9)) * leave * mf,
    paramTagOp: easeIO(seg(t, 28.8, 29.5)) * leave * mf,
  };
}

/** Beat 05: three side-by-side 4-row lab stacks (31.6 to 39.2 s). */
export function beat5LabsState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeOut(seg(t, 32.0, 33.8));
  const leave = 1 - easeIO(seg(t, 39.2, 40.0));
  const arcProg = easeIO(seg(t, 34.6, 37.0));
  const budgetTagOp = easeIO(seg(t, 35.6, 36.6)) * leave * mf;
  return {
    opacity: enter * leave * mf,
    enter,
    arcProg,
    budgetTagOp,
  };
}

/** Beat 06: enlarged 12-row Qwen3.8-Flash-Next stack (39.6 to 47.8 s). */
export function beat6FlashState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeOut(seg(t, 39.8, 41.4));
  const leave = 1 - easeIO(seg(t, 47.6, 48.5));
  const arcProg = easeIO(seg(t, 41.2, 43.4));
  const countsOp = easeIO(seg(t, 41.4, 42.6)) * leave * mf;
  const kbOp = easeIO(seg(t, 44.2, 45.0)) * leave * mf;
  return {
    opacity: enter * leave * mf,
    enter,
    arcProg,
    countsOp,
    kbOp,
  };
}

/** Beat 07: plain Series 1 grid return + uniform arcs + single vertical pulse climbing col 4 (48.2 to 54.8 s). */
export function beat7PlainState(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 48.6, 50.4));
  const pulseU = seg(t, 51.0, 53.4);
  const pulseActive = pulseU > 0 && pulseU < 1;
  const pulseEnv = pulseActive ? seg(pulseU, 0, 0.10) * (1 - seg(pulseU, 0.88, 1)) : 0;
  return {
    arcOp: enter * mf,
    pulseActive,
    pulseY: easeIO(pulseU) * (NY - 1),
    pulseOp: pulseEnv * mf,
  };
}

/** Combined cell glow for main grid. */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 01 linear bottom-up pulse
  if (t >= 4.2 && t <= 7.2 && IS_LINEAR[row]) {
    g = Math.max(g, linearBarPulse(t, row) * 0.55);
  }
  // Beat 02: chosen sparse columns on row 8 glow brightly
  if (t >= 9.6 && t <= 16.0 && row === FOCUS_ATTN_ROW) {
    const b2 = beat2State(t);
    if (col === SPARSE_SRC) g = Math.max(g, b2.arcProg * b2.opacity * 0.85);
    if (SPARSE_CHOSEN.includes(col)) g = Math.max(g, b2.arcProg * b2.opacity * 0.95);
  }
  // Beat 07: single vertical pulse climbing col 4 on the restored plain Series 1 grid!
  if (col === PULSE_COL && t >= 50.8 && t <= 53.8) {
    const b7 = beat7PlainState(t);
    if (b7.pulseActive) {
      const dist = Math.abs(b7.pulseY - row);
      if (dist < 1.35) g = Math.max(g, (1 - dist / 1.35) * b7.pulseOp);
    }
  }
  return clamp(g, 0, 1);
}

export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
