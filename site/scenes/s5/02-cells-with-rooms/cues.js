// S5-02 cues: pure time-shaped choreography for "Cells with rooms" (58 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-02-cells-with-rooms.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 36 -> 48
export const BASE_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…',
});
export const WORLD_Y = -(NY - 1) / 2 + 1.05; // row 0 at -4.45, row 6 at +1.55, row 11 at +6.55 (all rows framed cleanly)
export const GRID_SEED = 2;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

export const FOCUS_CELL = Object.freeze({ col: 4, row: 6 }); // col 4 ("the") at x = +2.2
export const NUM_SLOTS = 16;

// Hero focus cell overlay geometry (Beats 02 & 03), cleanly above 2 glossary chips + caption
export const HERO = Object.freeze({
  cx: colX(FOCUS_CELL.col), // +2.2
  cy: 1.85, // world y (camera targets [2.2, 0.5, 0]; 1.85 keeps hero + router + tag well inside frame & above chips!)
  z: 1.15,
  w: 4.8,
  h: 1.56,
  sharedFrac: 0.24,
  gapY: 0.08,
});

// Deterministic router scores for Beat 03 (16 slots); exactly 2 winners: slots 3 and 11
export const HERO_SCORES = Object.freeze([
  0.22, 0.41, 0.18, 0.96, 0.34, 0.27, 0.52, 0.15,
  0.38, 0.24, 0.47, 0.91, 0.30, 0.19, 0.44, 0.26,
]);
export const HERO_WINNERS = Object.freeze([3, 11]);

// Beat 05 to-scale bars from zero (neurons per layer, axis 0..350,000)
export const BARS = Object.freeze({
  axisMax: 350000,
  originX: -4.2,
  axisY: 1.05,
  length: 10.5,
  z: 0.9,
  available: 328320,
  flashUsed: 7040,
  qwen4bUsed: 9728,
  yAvail: 4.25,
  yFlash: 3.05,
  yQwen: 1.95,
  thickness: 0.42,
});

// Beat 06 memory demo column
export const MEM_DEMO_COL = 4;

export const DUST = Object.freeze({ count: 360, seed: 52, spread: [42, 24, 14], z0: -10, x0: 1 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-02 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Deterministic seeded routed slots (1 or 2 slots) for grid cell (col, row); neighboring columns differ! */
export function routedSlotsFor(col, row) {
  const s1 = (col * 5 + row * 3 + 2) % NUM_SLOTS;
  const twoSlots = ((col + row) % 3) !== 0; // mix of 1 and 2 routed slots (never > 2!)
  if (!twoSlots) return [s1];
  const offset = 3 + ((col * 3 + row * 7) % 10);
  const s2 = (s1 + offset) % NUM_SLOTS;
  return [s1, s2];
}

/** Master scene fade-out (57.0 to 58.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 57.0, 58.0));
}

/** Beat 01: row 11 label crossfade from "36" to "48" at 7.6 s. */
export function topRowLabelState(t) {
  needT(t);
  const swap = easeIO(seg(t, 7.5, 8.1));
  const mf = masterFade(t);
  const barDim = 1 - 0.85 * (easeIO(seg(t, 38.2, 38.8)) * (1 - easeIO(seg(t, 47.6, 48.2))));
  return {
    op36: (1 - swap) * barDim * mf,
    op48: swap * barDim * mf,
  };
}

/** Beat 01: full dense neuron field flashes on column 6 (1.2..3.4 s), then across every column (3.8..7.0 s). */
export function beat1Flash(t, col, row) {
  needT(t);
  if (row === 0) return 0; // emb row is not an MLP
  let g = 0;
  // Column 6 wave bottom-to-top (1.2..3.4 s)
  if (col === 6) {
    const start = 1.2 + ((row - 1) / (NY - 2)) * 1.4;
    const hit = seg(t, start, start + 0.25) * (1 - easeIO(seg(t, start + 0.4, start + 0.95)));
    g = Math.max(g, hit);
  }
  // All columns wave left-to-right (3.8..7.0 s)
  const cStart = 3.8 + col * 0.34 + ((row - 1) / (NY - 2)) * 0.45;
  const hitAll = seg(t, cStart, cStart + 0.22) * (1 - easeIO(seg(t, cStart + 0.35, cStart + 0.85)));
  g = Math.max(g, hitAll * 0.9);
  return clamp(g, 0, 1);
}

/** Per-column grid visibility/dim across beats. */
export function gridColDim(t, col) {
  needT(t);
  const inHero = easeIO(seg(t, 9.8, 10.6)) * (1 - easeIO(seg(t, 28.2, 28.9)));
  const inBars = easeIO(seg(t, 38.2, 38.8)) * (1 - easeIO(seg(t, 47.6, 48.3)));
  let d = 1;
  if (col !== FOCUS_CELL.col) d = Math.min(d, 1 - 0.72 * inHero);
  else d = Math.min(d, 1 - 0.45 * inHero);
  d *= (1 - 0.88 * inBars);
  return clamp(d, 0.10, 1);
}

/** Beat 02 & 03: Hero focus cell overlay (splits 10.4..13.6 s, router 19.6..26.4 s, fades 28.2..28.9 s). */
export function heroState(t) {
  needT(t);
  const enter = easeIO(seg(t, 9.8, 10.5));
  const leave = 1 - easeIO(seg(t, 28.2, 28.9));
  const opacity = enter * leave * masterFade(t);
  const split = easeIO(seg(t, 10.4, 13.6));
  // Beat 03 router + score ticks + winner light + pulse
  const routerOp = easeOut(seg(t, 19.6, 20.8)) * leave * masterFade(t);
  const ticksRise = easeOut(seg(t, 21.2, 22.8));
  const winLight = easeIO(seg(t, 23.2, 24.4)) * leave;
  const pulseU = seg(t, 24.8, 26.4);
  const pulseOp = (pulseU > 0 && pulseU < 1
    ? seg(pulseU, 0, 0.1) * (1 - seg(pulseU, 0.88, 1))
    : 0) * leave * masterFade(t);
  return {
    opacity,
    split,
    routerOp,
    ticksRise,
    winLight,
    pulseU,
    pulseOp,
  };
}

/** Grid-wide expert slots visibility: split across grid (14.0..16.4 s), hidden during Beat 05 bars, clearly present in Beat 06. */
export function gridSlotsState(t) {
  needT(t);
  const splitIn = easeIO(seg(t, 14.0, 16.4));
  const hideBars = 1 - easeIO(seg(t, 38.1, 38.7));
  const returnB6 = easeIO(seg(t, 48.0, 48.8));
  const inBarsMask = t < 43.0 ? hideBars : returnB6;
  const heroOverlay = easeIO(seg(t, 9.8, 10.5)) * (1 - easeIO(seg(t, 28.2, 28.9)));
  const opacity = splitIn * inBarsMask * masterFade(t);
  return {
    opacity,
    inHero: heroOverlay,
    inB6: returnB6 * masterFade(t),
  };
}

/** Per-cell compute activation during Beat 04 (29.2..35.6 s) and Beat 06 single-column pass (52.0..54.6 s). */
export function cellExpertActive(t, col, row) {
  needT(t);
  if (row === 0) return { lit: 0, flash: 0 };
  let lit = 0;
  let flash = 0;
  // Beat 04: left to right, bottom to top (29.2..35.6 s)
  const b4Start = 29.2 + col * 0.72 + ((row - 1) / (NY - 2)) * 1.45;
  const b4Enter = easeOut(seg(t, b4Start, b4Start + 0.32));
  const b4Leave = 1 - easeIO(seg(t, 37.8, 38.5));
  const b4Flash = seg(t, b4Start, b4Start + 0.16) * (1 - easeIO(seg(t, b4Start + 0.25, b4Start + 0.65)));
  lit = Math.max(lit, b4Enter * b4Leave);
  flash = Math.max(flash, b4Flash * b4Leave);

  // Beat 06: single column (col 4) computes once more (52.0..54.6 s)
  if (col === MEM_DEMO_COL) {
    const b6Start = 52.0 + ((row - 1) / (NY - 2)) * 2.1;
    const b6Enter = easeOut(seg(t, b6Start, b6Start + 0.28));
    const b6Flash = seg(t, b6Start, b6Start + 0.14) * (1 - easeIO(seg(t, b6Start + 0.25, b6Start + 0.7)));
    lit = Math.max(lit, b6Enter * masterFade(t));
    flash = Math.max(flash, b6Flash * masterFade(t));
  }
  return { lit: clamp(lit, 0, 1), flash: clamp(flash, 0, 1) };
}

/** Owner rule: "illustrative: real ratio 10 of 512" is ON SCREEN whenever ANY slot is drawn! */
export function illustrativeTagState(t) {
  needT(t);
  const hs = heroState(t);
  const gs = gridSlotsState(t);
  // Visible as soon as hero starts splitting OR grid slots are visible!
  const anySlots = Math.max(
    hs.opacity * easeOut(seg(t, 10.3, 10.9)),
    gs.opacity,
  );
  const isWide = easeIO(seg(t, 28.4, 29.2));
  const routingNoteOp = easeOut(seg(t, 29.5, 30.2)) * (1 - easeIO(seg(t, 37.8, 38.5))) * masterFade(t);
  return {
    opacity: clamp(anySlots, 0, 1) * masterFade(t),
    isWide,
    routingNoteOp,
  };
}

/** Beat 05: to-scale horizontal bars from zero (38.8..47.6 s). */
export function barsState(t) {
  needT(t);
  const enter = easeIO(seg(t, 38.6, 39.2));
  const leave = 1 - easeIO(seg(t, 47.5, 48.1));
  const opacity = enter * leave * masterFade(t);
  return {
    opacity,
    availProg: easeIO(seg(t, 39.2, 41.0)),
    flashProg: easeIO(seg(t, 41.4, 42.6)),
    qwenProg: easeIO(seg(t, 43.0, 44.6)),
    pctOp: easeOut(seg(t, 44.8, 45.4)) * leave * masterFade(t),
  };
}

/** Beat 06: "all in memory" label + ink readout card (48.4..57.0 s). */
export function memoryCardState(t) {
  needT(t);
  const mf = masterFade(t);
  return {
    memLabelOp: easeOut(seg(t, 48.6, 49.4)) * mf,
    cardOp: easeOut(seg(t, 50.6, 51.4)) * mf,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.010, offsetY: Math.sin(t * 0.22) * 0.16 };
}
