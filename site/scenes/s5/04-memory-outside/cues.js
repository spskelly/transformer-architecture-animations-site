// S5-04 cues: pure time-shaped choreography for "Memory outside the grid" (52 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s5-04-memory-outside.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 48
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '48',
});
export const WORLD_SCALE = 0.86;
export const WORLD_Y = -3.35; // lifts emb, tokens, row 2, and table cleanly above caption + glossary chips
export const GRID_SEED = 54;
export const SPACING_X = 2.2;
export const TARGET_ROW = 2; // layer 2, counting from 1 (row 0 is emb, row 1 is 1, row 2 is 2)
export const FOCUS_COL = 4;  // column 4 ("the") for Beat 02 bigram/trigram showcase
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j; // local y inside world group

// Single Flash-Next lookup table left of the grid (off the accelerator, in host memory)
export const TABLE = Object.freeze({
  x: -13.6,
  y: 3.15,   // keeps "n-gram table" + "about 51 billion numbers" 100% inside frame even at end of Beat 03
  w: 2.95,
  h: 5.5,
  d: 0.62,
  rows: 20,
});

// 7 distinct prefetched row indices inside the table (placed in lower-mid band so Beat 04 close-up frames all 7!)
export const LIT_TABLE_ROWS = Object.freeze([2, 4, 6, 8, 10, 12, 14]);
export const tableRowLocalY = (rowIdx, scaleY = 1) => {
  const frac = (rowIdx + 0.5) / TABLE.rows - 0.5;
  return TABLE.y + frac * TABLE.h * scaleY;
};

// Beat 06: smaller muted Gemma 4 E4B tables block beside the grid (no arrows into rows!)
export const GEMMA = Object.freeze({
  x: -10.6,
  y: 4.65,
  w: 1.82,
  h: 3.3,
  d: 0.45,
  rows: 10,
});

// Divider between host memory (left) and accelerator grid (right)
export const DIVIDER_X = -9.3;

// Background dust
export const DUST = Object.freeze({ count: 360, seed: 540, spread: [44, 24, 14], z0: -10, x0: -3 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-04 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (51.0 to 52.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 51.0, 52.0));
}

/** Beat 01: swift grid build (0.4 to 1.4 s), holding at 1 thereafter. */
export function cellBuild(t, col, row) {
  needT(t);
  const start = 0.4 + col * 0.07 + row * 0.04;
  return easeOut(seg(t, start, start + 0.42)) * masterFade(t);
}

/** Beat 01 only: MLP neurons light once (1.2 to 3.0 s) then fade cleanly to outlines (3.0 to 3.7 s). NEVER lights again. */
export function beat1NeuronGlow(t, col, row) {
  needT(t);
  if (row === 0) return 0; // emb row has no MLP neurons
  const wave = 1.2 + col * 0.08 + row * 0.06;
  const up = easeOut(seg(t, wave, wave + 0.35));
  const down = 1 - easeIO(seg(t, 2.75, 3.55));
  return clamp(up * down, 0, 1) * masterFade(t);
}

/** Grid column dim factor: bright in Beat 01, clean outlines in Beats 02–04, dimmed in Beat 05 & 06. */
export function gridDim(t, col) {
  needT(t);
  const b1Outline = 1 - 0.38 * easeIO(seg(t, 3.0, 3.8));
  const b2Focus = easeIO(seg(t, 8.2, 8.8)) * (1 - easeIO(seg(t, 12.2, 12.8)));
  const b5Dim = easeIO(seg(t, 32.0, 32.8)) * (1 - 0.25 * easeIO(seg(t, 40.0, 40.8)));
  let d = b1Outline;
  if (b2Focus > 0 && col !== FOCUS_COL && col !== FOCUS_COL - 1 && col !== FOCUS_COL - 2) {
    d *= 1 - 0.35 * b2Focus;
  }
  d *= 1 - 0.48 * b5Dim;
  return clamp(d, 0.18, 1);
}

/** Token labels below columns. */
export function tokenOpacity(t, col) {
  needT(t);
  const base = easeOut(seg(t, 0.5 + col * 0.06, 1.0 + col * 0.06));
  const b5Dim = easeIO(seg(t, 32.0, 32.8));
  return base * (1 - 0.32 * b5Dim) * masterFade(t);
}

/** Row labels left of grid. */
export function rowLabelOpacity(t, row) {
  needT(t);
  const base = easeOut(seg(t, 0.6 + row * 0.04, 1.1 + row * 0.04));
  const b4Boost = row === TARGET_ROW ? easeIO(seg(t, 24.0, 24.6)) * (1 - easeIO(seg(t, 31.6, 32.2))) : 0;
  const b5Dim = easeIO(seg(t, 32.0, 32.8));
  return clamp(base * (0.85 - 0.3 * b5Dim + 0.15 * b4Boost), 0, 1) * masterFade(t);
}

/** Single Flash-Next table block state across Beats 01–06. */
export function tableState(t) {
  needT(t);
  const appear = easeIO(seg(t, 3.4, 6.2));
  const grow = easeIO(seg(t, 16.4, 19.2));
  const dimInB6 = easeIO(seg(t, 40.2, 41.2));
  const scaleY = 0.68 + 0.32 * grow;
  const scaleX = 0.84 + 0.16 * grow;
  const opacity = appear * (1 - 0.72 * dimInB6) * masterFade(t);
  const titleOpacity = easeIO(seg(t, 4.4, 5.4)) * (1 - 0.65 * dimInB6) * masterFade(t);
  const sizeLabelOpacity = easeIO(seg(t, 16.8, 18.2)) * (1 - dimInB6) * masterFade(t);
  const hostNoteOpacity = easeIO(seg(t, 18.0, 19.8)) * (1 - dimInB6) * masterFade(t);
  const illusTagOpacity = easeIO(seg(t, 5.2, 6.2)) * (1 - 0.6 * dimInB6) * masterFade(t);
  return {
    opacity,
    scaleX,
    scaleY,
    titleOpacity,
    sizeLabelOpacity,
    hostNoteOpacity,
    illusTagOpacity,
    dividerOpacity: easeIO(seg(t, 16.4, 17.6)) * (1 - dimInB6) * masterFade(t),
  };
}

/** Beat 02: bigram ("2 words") and trigram ("3 words") hash flows into the ONE table. NO unigram! */
export function hashFlowState(t, col) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 15.4, 16.2));
  if (col === FOCUS_COL) {
    // Column 4 hero showcase: 8.4..12.0 s
    const p2 = easeIO(seg(t, 8.4, 10.4));
    const p3 = easeIO(seg(t, 9.5, 11.8));
    const op2 = seg(t, 8.4, 8.9) * leave * masterFade(t);
    const op3 = seg(t, 9.5, 10.0) * leave * masterFade(t);
    return {
      bigramProgress: p2,
      trigramProgress: p3,
      bigramOpacity: op2,
      trigramOpacity: op3,
      heroTagOpacity: easeIO(seg(t, 8.6, 9.3)) * leave * masterFade(t),
    };
  }
  // Every other column does the same: 12.4..14.8 s
  const order = col < FOCUS_COL ? col : col - 1;
  const start = 12.4 + order * 0.24;
  const p2 = easeIO(seg(t, start, start + 1.05));
  const p3 = easeIO(seg(t, start + 0.22, start + 1.25));
  const op = seg(t, start, start + 0.35) * leave * masterFade(t);
  return {
    bigramProgress: p2,
    trigramProgress: p3,
    bigramOpacity: op * 0.78,
    trigramOpacity: op * 0.78,
    heroTagOpacity: 0,
  };
}

/** Beat 03–06: 7 prefetched rows inside the ONE table light up ahead of use (20.8..22.8 s). */
export function litTableRowOpacity(t, col) {
  needT(t);
  const start = 20.8 + col * 0.24;
  const appear = easeOut(seg(t, start, start + 0.42));
  const b5Flash = seg(t, 34.8, 35.3) * (1 - easeIO(seg(t, 36.2, 37.0)));
  const b6Dim = 1 - easeIO(seg(t, 40.2, 41.0));
  return clamp((appear * 0.85 + b5Flash * 0.25) * b6Dim, 0, 1) * masterFade(t);
}

/** Beat 04 & 05: thin lookup arrows from each lit table row into row 2 FROM THE SIDE (24.4..28.0 s). */
export function lookupArrowState(t, col) {
  needT(t);
  const start = 24.4 + col * 0.34;
  const draw = easeIO(seg(t, start, start + 1.35));
  const b5Settle = easeIO(seg(t, 32.0, 32.8));
  const b5Flash = seg(t, 34.8, 35.3) * (1 - easeIO(seg(t, 36.2, 37.0)));
  const b6Fade = 1 - easeIO(seg(t, 40.2, 41.0));
  const baseOp = seg(t, start, start + 0.25) * (1 - 0.38 * b5Settle + 0.38 * b5Flash) * b6Fade;
  return {
    progress: draw,
    opacity: clamp(baseOp, 0, 1) * masterFade(t),
    flash: b5Flash * b6Fade * masterFade(t),
  };
}

/** Beat 04 (28.4..30.4 s) & Beat 05 brief junction flash (34.8..37.0 s): gate glyph + plus mark at row 2 side entry. */
export function gateJunctionState(t, col) {
  needT(t);
  const start = 28.4 + col * 0.14;
  const b4In = easeOut(seg(t, start, start + 0.38));
  const b4Plus = seg(t, start + 0.22, start + 0.5) * (1 - easeIO(seg(t, 30.8, 31.6)));
  const b5Settle = easeIO(seg(t, 32.0, 32.8));
  const b5Flash = seg(t, 34.8, 35.25) * (1 - easeIO(seg(t, 36.2, 37.0)));
  const b6Fade = 1 - easeIO(seg(t, 40.2, 41.0));
  return {
    gateOpacity: clamp(b4In * (1 - 0.45 * b5Settle + 0.45 * b5Flash) * b6Fade, 0, 1) * masterFade(t),
    plusOpacity: clamp(Math.max(b4Plus, b5Flash) * b6Fade, 0, 1) * masterFade(t),
    junctionFlash: clamp(Math.max(b4Plus * 0.85, b5Flash) * b6Fade, 0, 1) * masterFade(t),
  };
}

/** Beat 04 label opacity beside row 2. */
export function gateNoteOpacity(t) {
  needT(t);
  return gateJunctionState(t, 1).gateOpacity * (1 - easeIO(seg(t, 31.6, 32.3)));
}

/** Beat 05 readout card: "125 billion in the grid, plus 51 billion in the table" (32.4..39.8 s). */
export function beat5CardOpacity(t) {
  needT(t);
  return easeIO(seg(t, 32.4, 34.0)) * (1 - easeIO(seg(t, 39.6, 40.4))) * masterFade(t);
}

/** Beat 06: smaller muted Gemma 4 E4B tables block + note + ink card (NO arrows into rows!). */
export function gemmaState(t) {
  needT(t);
  return {
    blockOpacity: easeIO(seg(t, 41.0, 43.6)) * masterFade(t),
    blockScale: 0.72 + 0.28 * easeOut(seg(t, 41.0, 43.8)),
    noteOpacity: easeIO(seg(t, 44.4, 45.4)) * masterFade(t),
    cardOpacity: easeIO(seg(t, 46.0, 47.2)) * masterFade(t),
  };
}

/** Gentle background dust motion. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
