// S5-01 cues: pure time-shaped choreography for "Every neuron, once" (44 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-01-two-costs-up.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 36
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const WORLD_Y = -(NY - 1) / 2 + 0.65; // row 0 at -4.85, row 5 at +0.15, row 11 at +6.15 (all rows cleanly framed)
export const GRID_SEED = 0;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j; // local y inside world group

// Beat 02: focus cell at row 5 (col 4 = "the") opens into a dense all-lit neuron dot grid
export const FOCUS_CELL = Object.freeze({ col: 4, row: 5 });
export const NEURON_PANEL = Object.freeze({
  cx: 1.5, // local x inside world group (aligned with beat 02 camera target [1, 1.8, 0])
  cy: 7.45, // local y -> world y = +2.60 (cleanly above bottom 28% caption zone)
  z: 1.45,
  w: 6.4,
  h: 3.1,
  cols: 24,
  rows: 10,
});

// Beat 03 & Beat 04: single column ("sat", col 2, x = -2.2) matches beat 04 camera target [-2, 0, 0]
export const CLIMB_COL = 2;

// Beat 05 & Beat 06: three summary labels to the right of the grid (all cleanly above caption zone)
export const THREE_LABELS = Object.freeze([
  { text: 'every neuron', y: 9.2, appear: 29.2, pulseStart: 29.6, pulseEnd: 31.1 },
  { text: 'once', y: 6.9, appear: 30.8, pulseStart: 31.2, pulseEnd: 32.5 },
  { text: 'one stream', y: 4.6, appear: 32.2, pulseStart: 32.6, pulseEnd: 33.9 },
]);
export const THREE_LABEL_X = colX(NX - 1) + 1.75;

// Background dust matching Series 1 / Series 4
export const DUST = Object.freeze({ count: 360, seed: 51, spread: [42, 24, 14], z0: -10, x0: 1 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-01 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out in final second (43.0 to 44.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 43.0, 44.0));
}

/** Beat 01: plain Series 1 grid fades in smoothly from s4-07's last frame (0.0 to 1.4 s). */
export function gridFadeIn(t) {
  needT(t);
  return easeOut(seg(t, 0.0, 1.4)) * masterFade(t);
}

/** Model label ("Qwen3-4B") fades in at 1.8 s and stays legible when wide. */
export function modelLabelOpacity(t) {
  needT(t);
  const appear = easeOut(seg(t, 1.8, 2.5));
  const inNeuronClose = easeIO(seg(t, 8.0, 8.8)) * (1 - easeIO(seg(t, 14.8, 15.6)));
  const inStreamClose = easeIO(seg(t, 22.0, 22.8)) * (1 - easeIO(seg(t, 28.4, 29.2)));
  return appear * (1 - 0.65 * Math.max(inNeuronClose, inStreamClose)) * masterFade(t);
}

/** Per-column dim factor across beats. */
export function colDim(t, col) {
  needT(t);
  // Beat 02: softly dim non-focus columns so the opened neuron grid stands out
  const inB2 = easeIO(seg(t, 8.2, 9.0)) * (1 - easeIO(seg(t, 14.4, 15.2)));
  // Beat 03: softly dim other columns while CLIMB_COL climbs once
  const inB3 = easeIO(seg(t, 15.4, 16.0)) * (1 - easeIO(seg(t, 21.3, 22.0)));
  // Beat 04: softly dim other columns while CLIMB_COL shows its single residual stream
  const inB4 = easeIO(seg(t, 22.1, 22.8)) * (1 - easeIO(seg(t, 28.2, 29.0)));

  let dim = 1;
  if (col !== FOCUS_CELL.col) dim = Math.min(dim, 1 - 0.68 * inB2);
  if (col !== CLIMB_COL) dim = Math.min(dim, 1 - 0.65 * Math.max(inB3, inB4));
  return clamp(dim, 0.25, 1);
}

/** Token label opacity under each column. */
export function tokenOpacity(t, col) {
  needT(t);
  return gridFadeIn(t) * colDim(t, col);
}

/** Row label opacity on the left of the grid. */
export function rowLabelOpacity(t) {
  needT(t);
  const inB2 = easeIO(seg(t, 8.2, 9.0)) * (1 - easeIO(seg(t, 14.4, 15.2)));
  return gridFadeIn(t) * (1 - 0.55 * inB2);
}

/** Beat 02: one cell at row 5 opens into an all-lit dot grid (8.4..11.4 s), readout & tag (11.8 s). */
export function neuronPanelState(t) {
  needT(t);
  const open = easeIO(seg(t, 8.4, 10.2));
  const dotWave = easeOut(seg(t, 9.2, 11.4));
  const close = 1 - easeIO(seg(t, 14.5, 15.2));
  const opacity = open * close * masterFade(t);
  const readoutOpacity = easeOut(seg(t, 11.6, 12.2)) * close * masterFade(t);
  const tagOpacity = easeOut(seg(t, 11.8, 12.4)) * close * masterFade(t);
  return {
    open: open * close,
    dotWave,
    opacity,
    readoutOpacity,
    tagOpacity,
  };
}

/** Beat 03: single monotonic climb from row 0 (emb) to row 11 (layer 36), visiting each row ONCE (15.6..20.0 s). */
export function climbState(t) {
  needT(t);
  const u = seg(t, 15.6, 20.0);
  const active = u > 0 && u < 1;
  const fade = 1 - easeIO(seg(t, 21.3, 22.0));
  const y = easeIO(u) * (NY - 1);
  const pulseOpacity = (active ? seg(u, 0, 0.08) * (1 - seg(u, 0.92, 1)) : 0) * masterFade(t);
  const counterOpacity = easeOut(seg(t, 20.2, 20.8)) * fade * masterFade(t);
  return {
    active,
    progress: u,
    y,
    pulseOpacity,
    visitedMaxRow: u > 0 ? y : -1,
    trailOpacity: (u > 0 ? 1 : 0) * fade * masterFade(t),
    counterOpacity,
  };
}

/** Beat 04: one single vertical residual stream line draws (22.4..24.0 s) and each layer drops a bright tick into it (24.4..27.4 s). */
export function streamState(t) {
  needT(t);
  const draw = easeIO(seg(t, 22.4, 24.0));
  const climbU = seg(t, 24.4, 27.4);
  const climbY = easeIO(climbU) * (NY - 1);
  const fade = 1 - easeIO(seg(t, 28.2, 28.9));
  const labelOpacity = easeOut(seg(t, 23.6, 24.3)) * fade * masterFade(t);
  const pulseOpacity = (climbU > 0 && climbU < 1
    ? seg(climbU, 0, 0.08) * (1 - seg(climbU, 0.9, 1))
    : 0) * fade * masterFade(t);
  return {
    draw,
    climbU,
    climbY,
    opacity: (draw > 0 ? 1 : 0) * fade * masterFade(t),
    pulseOpacity,
    labelOpacity,
  };
}

/** Per-row tick drop into the single stream line during Beat 04 (rows 1..11). */
export function streamTickState(t, row) {
  needT(t);
  const st = streamState(t);
  if (st.opacity <= 0.001 || row < 1) return { progress: 0, flash: 0, opacity: 0 };
  // Monotonic arrival time for each layer 1..11 during 24.4..27.4 s
  const hitT = 24.4 + ((row - 0.5) / (NY - 1)) * 2.85;
  const progress = easeOut(seg(t, hitT, hitT + 0.28));
  const flash = seg(t, hitT, hitT + 0.14) * (1 - easeIO(seg(t, hitT + 0.25, hitT + 0.7)));
  return {
    progress,
    flash,
    opacity: progress * st.opacity,
  };
}

/** Cell glow across all beats (focus cell in B2, monotonic once-per-row climb in B3, stream additions in B4). */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 02 focus cell glow
  if (col === FOCUS_CELL.col && row === FOCUS_CELL.row) {
    const ns = neuronPanelState(t);
    g = Math.max(g, ns.opacity * 0.9);
  }
  // Beat 03 monotonic climb on CLIMB_COL: each row lights brightly once as passed, then settles to a soft visited glow
  if (col === CLIMB_COL) {
    const cs = climbState(t);
    if (cs.trailOpacity > 0.001 && cs.visitedMaxRow >= row - 0.35) {
      const dist = Math.abs(cs.y - row);
      const headBoost = cs.active && dist < 1.1 ? (1 - dist / 1.1) : 0;
      const visitedBase = cs.visitedMaxRow >= row ? 0.34 : 0;
      g = Math.max(g, (visitedBase + 0.66 * headBoost) * cs.trailOpacity);
    }
    // Beat 04 layer contribution flash
    const ts = streamTickState(t, row);
    if (ts.opacity > 0.001) {
      g = Math.max(g, (0.25 + 0.7 * ts.flash) * ts.opacity);
    }
  }
  return clamp(g, 0, 1);
}

/** Beat 05 & 06: three summary labels ("every neuron", "once", "one stream"), each pulsing once in order. */
export function summaryLabelState(t, idx) {
  needT(t);
  const spec = THREE_LABELS[idx];
  const appear = easeOut(seg(t, spec.appear, spec.appear + 0.55));
  const pulseIn = easeOut(seg(t, spec.pulseStart, spec.pulseStart + 0.38));
  const pulseOut = 1 - easeIO(seg(t, spec.pulseEnd - 0.48, spec.pulseEnd));
  const pulse = clamp(pulseIn * pulseOut, 0, 1);
  return {
    opacity: appear * masterFade(t),
    pulse,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
