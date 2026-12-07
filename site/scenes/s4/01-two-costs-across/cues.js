// S4-01 cues: pure time-shaped choreography for "The cost of looking back" (44 s, 5 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-01-two-costs-across.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 36
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const WORLD_Y = -(NY - 1) / 2 + 1.15; // lifted cleanly above bottom 28% caption zone
export const GRID_SEED = 0;
export const SPACING_X = 2.2;
export const FOCUS_ROW = 7;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j; // local y inside world group

// Beat 01 vertical flow & intro attention bundle
export const PULSE_COL = 4;
export const INTRO_ATTN = Object.freeze({ layer: FOCUS_ROW, src: 5, targets: [0, 1, 2, 3, 4] });

// Beat 02 & 03 KV cache stack behind the grid (s1-09 convention: layers 1..11 only, NEVER emb row 0)
export const STACK = Object.freeze({
  z: -4.2,
  w: 1.56,
  h: 0.14,
  dy: 0.17,
  kOpacity: 0.92,
  vOpacity: 0.48,
});

// Beat 03: 6 extra compressed columns extending right of the 7 base columns
export const EXTRA_COLS = 6;
export const EXTRA = Object.freeze({
  x0: colX(NX - 1) + 1.70,
  stepX: 0.74,
  w: 0.54,
  h: 0.54,
  startT: 18.6,
  spanT: 4.4, // 18.6 to 23.0 s
});
export const extraColX = (k) => EXTRA.x0 + k * EXTRA.stepX;

// Highlighted slab in Beat 03 ("2,048 numbers per layer")
export const HIGHLIGHT_SLAB = Object.freeze({ col: 4, row: 6 });

// Beat 04: 7 progressive attention steps at row 7 (n(n+1)/2 = 1, 3, 6, 10, 15, 21, 28)
export const ARC_COUNTS = Object.freeze([1, 3, 6, 10, 15, 21, 28]);
export const COMPUTE_START = 27.4;
export const COMPUTE_STEP = 0.86; // 7 steps: 27.4..33.42 s

// Two cost meters at the right of the grid (above bottom 28% caption zone)
export const METERS = Object.freeze({
  memY: 3.1,
  compY: 0.25,
  barMaxW: 4.2,
  barH: 0.34,
  baseSteps: NX,
  totalSteps: NX + EXTRA_COLS, // 7 base + 6 extra = 13 linear steps
});

// Background dust matching s1-03 / s1-09
export const DUST = Object.freeze({ count: 380, seed: 41, spread: [42, 24, 14], z0: -10, x0: 2 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-01 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out in final second (43.0 to 44.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 43.0, 44.0));
}

/** Beat 01: swift s1-03 grid build (0.8 to 4.6 s), holding at 1 thereafter. */
export function cellBuild(t, col, row) {
  needT(t);
  const start = 0.8 + col * 0.24 + row * 0.14;
  return easeOut(seg(t, start, start + 0.55));
}

/** Per-row dim factor: Beat 04 dims every row except row 7; Beat 05 restores all rows. */
export function rowDim(t, row) {
  needT(t);
  const enter = easeIO(seg(t, 27.0, 27.8));
  const leave = easeIO(seg(t, 36.2, 37.2));
  const dimBeat = enter * (1 - leave);
  if (row === FOCUS_ROW) return 1;
  return 1 - 0.72 * dimBeat;
}

/** Grid token labels (bottom) fade in with columns and stay visible. */
export function tokenOpacity(t, col) {
  needT(t);
  return easeOut(seg(t, 0.9 + col * 0.22, 1.45 + col * 0.22)) * masterFade(t);
}

/** Grid row labels (left) fade in with rows; dim softly off-row in Beat 04. */
export function rowLabelOpacity(t, row) {
  needT(t);
  return easeOut(seg(t, 1.0 + row * 0.14, 1.6 + row * 0.14)) * rowDim(t, row) * masterFade(t);
}

/** Beat 01: single vertical pulse climbing PULSE_COL (4.8 to 6.6 s). */
export function beat1Pulse(t) {
  needT(t);
  const u = seg(t, 4.8, 6.5);
  if (u <= 0 || u >= 1) return { active: false, y: 0, opacity: 0 };
  const env = seg(u, 0, 0.12) * (1 - seg(u, 0.85, 1));
  return { active: true, y: easeIO(u) * (NY - 1), opacity: env * masterFade(t) };
}

/** Beat 01: cell glow boost as the vertical pulse passes row j in PULSE_COL. */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 01 vertical pulse
  if (col === PULSE_COL) {
    const p = beat1Pulse(t);
    if (p.active) {
      const dist = Math.abs(p.y - row);
      if (dist < 1.3) g = Math.max(g, (1 - dist / 1.3) * p.opacity);
    }
  }
  // Beat 04 row 7 step highlight as each column fires its bundle
  if (row === FOCUS_ROW) {
    const stepT = COMPUTE_START + col * COMPUTE_STEP;
    const hit = seg(t, stepT, stepT + 0.18) * (1 - easeIO(seg(t, stepT + 0.45, stepT + 1.0)));
    g = Math.max(g, hit * 0.95);
  }
  return clamp(g, 0, 1);
}

/** Beat 01: single attention bundle at row 7 (5.8 to 7.8 s). */
export function beat1Attention(t) {
  needT(t);
  const draw = easeIO(seg(t, 5.8, 6.9));
  const fade = 1 - easeIO(seg(t, 7.2, 8.0));
  return { progress: draw, opacity: clamp(draw * fade, 0, 1) * masterFade(t) };
}

/** Beat 02–05: cache stack behind the grid (slides out 9.2..10.8 s, dims in Beat 04, slightly dimmed in Beat 05). */
export function cacheState(t) {
  needT(t);
  const slide = easeIO(seg(t, 9.2, 10.8));
  const inCompute = easeIO(seg(t, 27.0, 27.8)) * (1 - easeIO(seg(t, 36.2, 37.2)));
  const inQuestion = easeIO(seg(t, 36.2, 37.2));
  const strength = slide * (1 - 0.82 * inCompute) * (1 - 0.35 * inQuestion);
  return {
    z: STACK.z * slide,
    opacity: clamp(strength, 0, 1) * masterFade(t),
    labelOpacity: easeIO(seg(t, 10.4, 11.4)) * (1 - inCompute) * (1 - 0.35 * inQuestion) * masterFade(t),
  };
}

/** Beat 03: compressed extra column k (0..5) appears one by one (18.6..23.0 s) and fades (25.8..26.6 s). */
export function extraColState(t, k) {
  needT(t);
  const step = EXTRA.spanT / EXTRA_COLS;
  const start = EXTRA.startT + k * step;
  const appear = easeOut(seg(t, start, start + 0.42));
  const fadeOut = 1 - easeIO(seg(t, 25.8, 26.6));
  const opacity = appear * fadeOut * masterFade(t);
  const flash = seg(t, start, start + 0.16) * (1 - easeIO(seg(t, start + 0.25, start + 0.65)));
  return { opacity, flash };
}

/** Beat 03: highlighted single slab + "2,048 numbers per layer" callout (24.0..26.6 s). */
export function slabCalloutOpacity(t) {
  needT(t);
  return easeIO(seg(t, 23.8, 24.4)) * (1 - easeIO(seg(t, 26.0, 26.7))) * masterFade(t);
}

/** Horizontal X of the right-side meters: clears Beat 03 extension and stays cleanly inside every camera frame. */
export function meterX(t) {
  needT(t);
  const inExt = easeIO(seg(t, 18.0, 18.8)) * (1 - easeIO(seg(t, 25.8, 26.8)));
  const inComp = easeIO(seg(t, 26.8, 27.6)) * (1 - easeIO(seg(t, 36.2, 37.2)));
  return 9.6 + 3.0 * inExt - 1.5 * inComp;
}

/** Memory meter state (Beats 02, 03, dims in Beat 04, returns in Beat 05). */
export function memoryMeterState(t) {
  needT(t);
  const appear = easeIO(seg(t, 11.0, 11.8));
  const readout1 = easeIO(seg(t, 13.8, 14.6));
  const readout2 = easeIO(seg(t, 14.8, 15.6));
  const inComp = easeIO(seg(t, 27.0, 27.8)) * (1 - easeIO(seg(t, 36.2, 37.2)));
  const opacity = appear * (1 - 0.78 * inComp) * masterFade(t);

  // Linear growth: starts at 7/13 (the 7 base tokens), adds 1/13 for EACH extra column in Beat 03!
  let extraAdded = 0;
  const step = EXTRA.spanT / EXTRA_COLS;
  for (let k = 0; k < EXTRA_COLS; k += 1) {
    extraAdded += easeOut(seg(t, EXTRA.startT + k * step, EXTRA.startT + k * step + 0.42));
  }
  const fillFrac = (METERS.baseSteps + extraAdded) / METERS.totalSteps;
  const barGrow = easeIO(seg(t, 11.2, 12.2));
  return {
    opacity,
    readout1Opacity: readout1 * (1 - 0.78 * inComp) * masterFade(t),
    readout2Opacity: readout2 * (1 - 0.78 * inComp) * masterFade(t),
    barFrac: fillFrac * barGrow,
    stepsVisible: Math.min(METERS.totalSteps, METERS.baseSteps + Math.round(extraAdded)),
  };
}

/** Beat 04: progressive attention bundle for query column c (0..6) at row 7. */
export function computeArcStep(t, c) {
  needT(t);
  const start = COMPUTE_START + c * COMPUTE_STEP;
  const draw = easeOut(seg(t, start, start + 0.58));
  const leave = 1 - easeIO(seg(t, 36.2, 37.2));
  // Active step is brightest; completed earlier steps stay cleanly visible so quadratic buildup reads!
  const age = t - (start + 0.58);
  const settle = age > 0 ? (1 - 0.52 * easeIO(clamp(age / 0.9, 0, 1))) : 1;
  return {
    progress: draw,
    opacity: draw * settle * leave * masterFade(t),
  };
}

/** Beat 04 & 05: "looking back" compute meter state & live quadratic arc counter (1, 3, 6, 10, 15, 21, 28). */
export function computeMeterState(t) {
  needT(t);
  const appear = easeIO(seg(t, 27.2, 27.9));
  let stepIdx = -1;
  for (let c = 0; c < NX; c += 1) {
    if (t >= COMPUTE_START + c * COMPUTE_STEP + 0.12) stepIdx = c;
  }
  const count = stepIdx >= 0 ? ARC_COUNTS[stepIdx] : 0;
  // Smoothly interpolate quadratic bar fraction across steps
  let smoothCount = 0;
  for (let c = 0; c < NX; c += 1) {
    const start = COMPUTE_START + c * COMPUTE_STEP;
    const u = easeOut(seg(t, start, start + 0.52));
    smoothCount += (c + 1) * u; // sum_{k=1..n} k = n(n+1)/2
  }
  const noteOpacity = easeIO(seg(t, 33.2, 34.0)) * masterFade(t);
  return {
    opacity: appear * masterFade(t),
    stepIdx,
    count,
    barFrac: clamp(smoothCount / 28, 0, 1),
    noteOpacity,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.012, offsetY: Math.sin(t * 0.25) * 0.18 };
}
