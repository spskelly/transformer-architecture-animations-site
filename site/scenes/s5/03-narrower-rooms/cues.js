// S5-03 cues: pure time-shaped choreography for "Narrower rooms, more of them" (50 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-03-narrower-rooms.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '93',
});
export const WORLD_Y = -(NY - 1) / 2 + 1.55;
export const GRID_SEED = 3;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

export const FOCUS_CELL = Object.freeze({ col: 4, row: 6 }); // col 4 ("the") at x = +2.2

// Hero LatentMoE cell geometry (exact 1/2 waist: 6.0 -> 3.0 -> 6.0!)
// Shifted cleanly into y ∈ [-0.85, +4.08] so "illustrative: real ratio 16 of 896" stays inside ALL 6 beats
// AND the bottom stays cleanly above Beat 02's glossary chip + caption zone!
export const CELL_GEO = Object.freeze({
  cx: colX(FOCUS_CELL.col), // +2.2
  z: 1.05,
  fullW: 6.0,   // represents 7,168
  waistW: 3.0,  // represents 3,584 (EXACTLY 1/2 of fullW!)
  topBarY: 2.76,
  topBarH: 0.22,
  pinchTopY: 2.65,
  pinchBotY: 2.04,
  waistTopY: 2.04,
  waistBotY: 0.84,
  widenTopY: 0.84,
  widenBotY: 0.23,
  botBarY: 0.12,
  botBarH: 0.22,
  sharedY: -0.40,  // OUTSIDE the waist, ALWAYS fullW = 6.0!
  sharedH: 0.26,
  routerTopY: 3.48, // OUTSIDE the waist, ALWAYS fullW = 6.0!
  routerBotY: 3.00,
  slotsBase: 16,
  slotsMore: 24,
});

// Deterministic lit slot indices
export const LIT_16 = Object.freeze([4, 11]);
export const LIT_24 = Object.freeze([4, 12, 19]); // 3 lit slots in Beat 05 ("two to three light")

// Beat 06 muted Nemotron 3 Super inset panel (EXACTLY 1/4 waist: 3.2 -> 0.8 -> 3.2!)
export const NEMOTRON = Object.freeze({
  cx: -4.15,
  cy: 1.58,
  z: 1.05,
  fullW: 3.2,
  waistW: 0.8, // EXACTLY 1/4 of fullW (4,096 to 1,024)!
});

export const DUST = Object.freeze({ count: 360, seed: 53, spread: [42, 24, 14], z0: -10, x0: 1 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-03 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (49.0 to 50.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 49.0, 50.0));
}

/** Background grid dims softly so the hero LatentMoE focus cell dominates. */
export function gridDim(t, col) {
  needT(t);
  const focusIn = easeIO(seg(t, 1.2, 3.2));
  const pullBack = easeIO(seg(t, 48.2, 49.4));
  const inFocus = focusIn * (1 - pullBack);
  if (col === FOCUS_CELL.col) return clamp(1 - 0.62 * inFocus, 0.18, 1);
  return clamp(1 - 0.82 * inFocus, 0.14, 1);
}

/** Hero focus cell appearance + slots fade-in (1.2..4.0 s). */
export function heroAppear(t) {
  needT(t);
  const fade = easeOut(seg(t, 1.2, 2.6)) * masterFade(t);
  const slotsIn = easeOut(seg(t, 1.4, 3.8));
  return { opacity: fade, slotsIn };
}

/** Owner rule: "illustrative: real ratio 16 of 896" on screen whenever slots are drawn! */
export function illusTagOpacity(t) {
  needT(t);
  return easeOut(seg(t, 1.2, 2.0)) * masterFade(t);
}

/** Beat 01 width label ("7,168 wide", appears at 4.4 s; shifts out of router's way in Beat 04). */
export function widthLabelState(t) {
  needT(t);
  const appear = easeOut(seg(t, 4.4, 5.0));
  const hideForRouter = 1 - easeIO(seg(t, 24.8, 25.4));
  return {
    opacity: appear * hideForRouter * masterFade(t),
  };
}

/** Beat 02 pinch (9.6..12.0 s) & Beat 03 widen back (21.8..23.4 s). */
export function pinchState(t) {
  needT(t);
  const pinch = easeIO(seg(t, 9.6, 12.0));
  const widenBack = easeIO(seg(t, 21.8, 23.4));
  const downGlyphOp = easeOut(seg(t, 12.2, 12.8)) * masterFade(t);
  const waistLabelOp = easeOut(seg(t, 12.4, 13.0)) * masterFade(t);
  const upGlyphOp = easeOut(seg(t, 22.4, 23.2)) * masterFade(t);
  const outLabelOp = easeOut(seg(t, 23.0, 23.6)) * masterFade(t);
  return {
    pinch,
    widenBack,
    waistW: CELL_GEO.fullW + (CELL_GEO.waistW - CELL_GEO.fullW) * pinch,
    // Bottom half narrows with waist in Beat 02, then widens BACK to fullW in Beat 03!
    bottomW: CELL_GEO.fullW + (CELL_GEO.waistW - CELL_GEO.fullW) * pinch * (1 - widenBack),
    downGlyphOp,
    waistLabelOp,
    upGlyphOp,
    outLabelOp,
  };
}

/** Beat 03 routed slots light inside waist (17.2..19.2 s) & pulse passes through (19.6..21.6 s). */
export function beat3PassState(t) {
  needT(t);
  const lightIn = easeIO(seg(t, 17.2, 19.2));
  const lightDim = 1 - 0.72 * easeIO(seg(t, 24.6, 25.4)); // dim during Beat 04 shared-focus
  const hideFor24 = 1 - easeIO(seg(t, 33.2, 34.4));
  const pulseU = seg(t, 19.6, 21.6);
  const pulseOp = (pulseU > 0 && pulseU < 1
    ? seg(pulseU, 0, 0.1) * (1 - seg(pulseU, 0.88, 1))
    : 0) * masterFade(t);
  return {
    lit16: lightIn * lightDim * hideFor24,
    pulseU,
    pulseOp,
  };
}

/** Beat 04: full-width router funnel outside waist (25.2..27.6 s) & full-width shared slot lights (28.0..30.0 s). */
export function fullPartsState(t) {
  needT(t);
  const routerOp = easeOut(seg(t, 25.2, 27.2)) * masterFade(t);
  const bypassDraw = easeIO(seg(t, 25.8, 27.6));
  const sharedLit = easeIO(seg(t, 28.0, 30.0));
  const sharedSettle = 1 - 0.35 * easeIO(seg(t, 32.8, 33.8));
  return {
    routerOp,
    bypassDraw,
    sharedLit: sharedLit * sharedSettle,
    sharedLabelOp: easeOut(seg(t, 28.2, 29.0)) * masterFade(t),
  };
}

/** Beat 05: waist switches from 16 to 24 slots (33.2..36.0 s), 3 light (36.4..38.4 s), readout (38.8 s). */
export function moreRoomsState(t) {
  needT(t);
  const morph24 = easeIO(seg(t, 33.2, 36.0));
  const lit24 = easeIO(seg(t, 36.4, 38.4));
  const readoutFadeB6 = 1 - easeIO(seg(t, 40.6, 41.2));
  const readoutOp = easeOut(seg(t, 38.6, 39.2)) * readoutFadeB6 * masterFade(t);
  return {
    morph24,
    lit24,
    readoutOp,
  };
}

/** Beat 06: projection names (41.2..43.0 s), dual glyph pulse (43.4..45.2 s), muted Nemotron 3 Super inset (45.8 s). */
export function costState(t) {
  needT(t);
  const mf = masterFade(t);
  const downNoteOp = easeOut(seg(t, 41.2, 42.0)) * mf;
  const upNoteOp = easeOut(seg(t, 42.1, 42.9)) * mf;
  // Single token pass from top through down-projection -> waist -> up-projection -> bottom (43.4..45.2 s)
  const passU = seg(t, 43.4, 45.2);
  const passOp = (passU > 0 && passU < 1
    ? seg(passU, 0, 0.08) * (1 - seg(passU, 0.9, 1))
    : 0) * mf;
  // Down glyph pulses at passU ~ 0.18..0.38, up glyph pulses at passU ~ 0.62..0.85
  const downPulse = seg(passU, 0.10, 0.25) * (1 - seg(passU, 0.30, 0.48));
  const upPulse = seg(passU, 0.56, 0.72) * (1 - seg(passU, 0.76, 0.94));
  const nemotronOp = easeOut(seg(t, 45.8, 46.8)) * mf;
  return {
    downNoteOp,
    upNoteOp,
    passU,
    passOp,
    downPulse: clamp(downPulse, 0, 1),
    upPulse: clamp(upPulse, 0, 1),
    nemotronOp,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.010, offsetY: Math.sin(t * 0.23) * 0.16 };
}
