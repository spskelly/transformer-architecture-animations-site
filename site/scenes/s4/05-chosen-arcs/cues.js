// S4-05 cues: pure time-shaped choreography for "Chosen arcs" (54 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-05-chosen-arcs.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;
export const SPACING_X = 2.2;
export const FOCUS_ROW = 7;
export const WORLD_Y = -(NY - 1) / 2; // focus row 7 sits at world y = +1.5, matching storyboard camera targets
export const GRID_SEED = 45;

export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Beat 01 & 02: query col 6 ("." at x = 6.6); seeded illustrative scores; top 3 are columns 1, 2, 6
export const Q_COL = 6;
export const SCORES = Object.freeze([0.28, 0.94, 0.85, 0.24, 0.36, 0.20, 0.78]);
export const CHOSEN_Q6 = Object.freeze([1, 2, 6]);
export const UNCHOSEN_Q6 = Object.freeze([0, 3, 4, 5]);

// Beat 03: 60 compressed columns extending right of row 7 (1 in 50 chosen => 1 earlier column out of 66)
export const EXT_COUNT = 60;
export const EXT_X0 = colX(NX - 1) + 1.25;
export const EXT_STEP = 0.20;
export const EXT_W = 0.145;
export const EXT_H = 0.56;
export const EXT_QUERY = EXT_COUNT - 1; // far-right query column (at x = 19.65, 100% inside Beat 03 camera!)
export const EXT_CHOSEN = Object.freeze([18]); // 1 chosen out of 66 earlier cols (<= 1 in 50!)
export const extColX = (k) => EXT_X0 + k * EXT_STEP;

// Beat 04 & 05: KV cache strip + thinner indexer-key strip behind row 7 at z = -4.0
export const CACHE = Object.freeze({
  z: -4.0,
  slabW: 1.56,
  kvH: 0.40,
  kvK: 0.16,
  kvDy: 0.14,
  kvYOffset: 0.42, // projects cleanly above row 7 from Beat 04's elevated camera
  idxH: 0.12, // noticeably thinner than KV cache strip (illustrative: 128 numbers per token)
  idxYOffset: -0.92, // projects cleanly below row 7 cells, completely unobstructed!
});

// Beat 05: dual queries at columns 4 and 6 with DIFFERENT chosen sets (strictly causal: target <= src)
export const DUAL_Q_A = 4;
export const DUAL_CHOSEN_A = Object.freeze([0, 3, 4]);
export const DUAL_Q_B = 6;
export const DUAL_CHOSEN_B = Object.freeze([1, 2, 6]);

// Beat 06: 4-token blocks on row 7: Block 0 = cols 0..3, Block 1 (partial) = cols 4..6
export const BLOCKS = Object.freeze([
  { id: 0, cols: [0, 1, 2, 3], label: 'block 1 (4 tokens)', score: 0.88, chosen: true },
  { id: 1, cols: [4, 5, 6], label: 'block 2 (partial)', score: 0.74, chosen: true },
]);

export const DUST = Object.freeze({ count: 360, seed: 45, spread: [48, 24, 14], z0: -10, x0: 4 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-05 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (53.0 to 54.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 53.0, 54.0));
}

/** Grid cells are built at t = 0, fading out cleanly at 53..54 s. */
export function cellBuild(t) {
  needT(t);
  return masterFade(t);
}

/** Focus row 7 stays crisp; other rows stay softly dimmed behind it (as in s1-05). */
export function rowDim(t, row) {
  needT(t);
  if (row === FOCUS_ROW) return 1;
  const inB4 = easeIO(seg(t, 28.4, 29.2)) * (1 - easeIO(seg(t, 37.4, 38.2)));
  return 0.22 - 0.06 * inB4;
}

/** Hide bottom row-0 grid token labels (which fall in the caption zone when zoomed on row 7); use crisp row-7 token labels instead. */
export function gridTokenOpacity() {
  return 0;
}

/** Crisp row-7 token labels directly below row 7 (hidden during Beat 04 so the indexer-key strip & labels below row 7 are 100% unobstructed!). */
export function focusTokenOpacity(t) {
  needT(t);
  const inB3 = easeIO(seg(t, 19.6, 20.4)) * (1 - easeIO(seg(t, 27.6, 28.4)));
  const inB4 = easeIO(seg(t, 28.2, 28.8)) * (1 - easeIO(seg(t, 37.5, 38.2)));
  return (0.92 - 0.55 * inB3) * (1 - inB4) * masterFade(t);
}

/** Beat 01 & 02: indexer fan from col 6 to ALL 7 columns (0..6). */
export function beat1IndexerFan(t) {
  needT(t);
  const progress = easeIO(seg(t, 1.2, 3.4));
  const leave = 1 - easeIO(seg(t, 19.0, 19.6));
  const softenB2 = 1 - 0.35 * easeIO(seg(t, 11.4, 12.2));
  return {
    progress,
    opacity: easeOut(seg(t, 1.0, 1.5)) * softenB2 * leave * masterFade(t),
  };
}

/** Beat 01 & 02: score ticks rising above each column (3.6..5.4 s); top 3 brighten & rest dim in Beat 02 (10.4..11.6 s). */
export function scoreTickState(t, col) {
  needT(t);
  const rise = easeOut(seg(t, 3.6 + col * 0.14, 4.7 + col * 0.14));
  const leave = 1 - easeIO(seg(t, 19.0, 19.6));
  const isChosen = CHOSEN_Q6.includes(col);
  const select = easeIO(seg(t, 10.4, 11.6));
  const opacity = rise * (isChosen ? 1 : (1 - 0.68 * select)) * leave * masterFade(t);
  return {
    heightFrac: rise,
    opacity,
    highlight: isChosen ? select : 0,
  };
}

/** Beat 01 labels: origin DeepSeek-V3.2 (2025) + illustrative scores (fades cleanly before Beat 02 labels). */
export function beat1LabelOpacity(t) {
  needT(t);
  const origin = easeIO(seg(t, 1.2, 1.9)) * (1 - easeIO(seg(t, 9.4, 10.0))) * masterFade(t);
  const scoreTag = easeIO(seg(t, 4.4, 5.1)) * (1 - easeIO(seg(t, 9.5, 10.2))) * masterFade(t);
  return { origin, scoreTag };
}

/** Beat 02: chosen full attention arcs (cols 1, 2, 6), unchosen key-tab dashes, Kimi K3.1 Pro label & illustrative tag. */
export function beat2State(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 19.0, 19.6));
  const arcAlpha = easeOut(seg(t, 11.6, 12.2)) * leave * masterFade(t);
  const selfProg = easeOut(seg(t, 12.4, 13.6));
  const dashOpacity = easeIO(seg(t, 11.2, 12.0)) * leave * masterFade(t);
  // Show Kimi K3.1 Pro label cleanly after arcs draw and well before beat midpoint 14.6 s
  const modelOpacity = easeIO(seg(t, 13.6, 14.3)) * leave * masterFade(t);
  const tagOpacity = easeIO(seg(t, 11.8, 12.5)) * leave * masterFade(t);
  return { arcAlpha, selfProg, dashOpacity, modelOpacity, tagOpacity };
}

/** Beat 03: long extension of 60 compressed columns + far-right indexer sweep + 1-in-50 chosen highlight + "about 2%" readout. */
export function beat3State(t) {
  needT(t);
  const enter = easeIO(seg(t, 19.6, 20.2));
  const leave = 1 - easeIO(seg(t, 27.6, 28.3));
  const vis = enter * leave * masterFade(t);
  const buildProg = easeIO(seg(t, 19.8, 21.8));
  const fanProg = easeIO(seg(t, 21.6, 23.0));
  const chosenProg = easeIO(seg(t, 23.0, 24.4));
  const readoutOpacity = easeIO(seg(t, 23.2, 23.9)) * leave * masterFade(t);
  return { vis, buildProg, fanProg, chosenProg, readoutOpacity };
}

/** Beat 04 & 05: KV cache strip (all 7 kept) + thinner indexer-key strip behind row 7 at z = -4.0. */
export function beat4CacheState(t) {
  needT(t);
  const appear = easeIO(seg(t, 28.6, 29.8));
  const inB5 = easeIO(seg(t, 37.8, 38.6));
  const leave = 1 - easeIO(seg(t, 46.2, 46.8));
  const vis = appear * leave * masterFade(t);
  // Stays solidly visible in Beat 04, softly dimmed (still 100% present!) in Beat 05 as reminder
  const stripStrength = vis * (1 - 0.35 * inB5);
  const labelB4 = easeIO(seg(t, 29.6, 30.4)) * (1 - inB5) * leave * masterFade(t);
  // Chosen slabs (1, 2, 6) flash brightly when read in Beat 04 (31.0..35.0 s)
  const flashWave = Math.sin(seg(t, 31.0, 35.6) * Math.PI * 2);
  const chosenFlash = seg(t, 31.0, 35.6) > 0 && seg(t, 31.0, 35.6) < 1
    ? 0.5 + 0.5 * Math.abs(flashWave)
    : (t >= 35.6 && t < 38.0 ? 0.35 : 0);
  const readLineOpacity = easeIO(seg(t, 31.0, 31.8)) * (1 - easeIO(seg(t, 36.2, 37.2))) * leave * masterFade(t);
  return { vis, stripStrength, labelB4, chosenFlash, readLineOpacity };
}

/** Beat 05: dual queries (cols 4 and 6) with different chosen subsets + "chosen by content" + "reads: 3 of 7 slabs". */
export function beat5DualState(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 46.2, 46.8));
  const fanProg = easeIO(seg(t, 38.4, 39.8));
  const fanOpacity = easeOut(seg(t, 38.2, 38.7)) * leave * masterFade(t);
  const arcProg = easeIO(seg(t, 39.6, 41.6));
  const arcOpacity = easeOut(seg(t, 39.5, 40.0)) * leave * masterFade(t);
  const labelOpacity = easeIO(seg(t, 40.4, 41.2)) * leave * masterFade(t);
  return { fanProg, fanOpacity, arcProg, arcOpacity, labelOpacity };
}

/** Beat 06: 4-token blocks (QSA), block indexer scores, whole-block attention arcs, Qwen3.8-Flash-Next label. */
export function beat6BlockState(t) {
  needT(t);
  const bracketOpacity = easeIO(seg(t, 47.0, 48.0)) * masterFade(t);
  const indexerProg = easeIO(seg(t, 48.0, 48.9));
  const indexerOpacity = easeOut(seg(t, 47.9, 48.3)) * masterFade(t);
  const arcProg = easeIO(seg(t, 48.8, 50.2));
  const arcOpacity = easeOut(seg(t, 48.7, 49.1)) * masterFade(t);
  const labelOpacity = easeIO(seg(t, 48.4, 49.1)) * masterFade(t);
  return { bracketOpacity, indexerProg, indexerOpacity, arcProg, arcOpacity, labelOpacity };
}

/** Cell glow highlights on row 7 across all 6 beats. */
export function cellGlow(t, col, row) {
  needT(t);
  if (row !== FOCUS_ROW) return 0;
  let g = 0;

  // Beat 01-02: query col 6 glows; chosen cols 1, 2, 6 light up in Beat 02
  const b12 = easeOut(seg(t, 1.0, 1.6)) * (1 - easeIO(seg(t, 19.0, 19.6)));
  if (col === Q_COL) g = Math.max(g, 0.55 * b12);
  const b2 = beat2State(t);
  if (CHOSEN_Q6.includes(col)) g = Math.max(g, 0.65 * b2.arcAlpha);

  // Beat 04: chosen cols 1, 2, 6 pulse lightly in sync with cache read
  const b4 = beat4CacheState(t);
  if (CHOSEN_Q6.includes(col)) g = Math.max(g, 0.48 * b4.chosenFlash * b4.readLineOpacity);

  // Beat 05: queries 4 & 6 glow
  const b5 = beat5DualState(t);
  if (col === DUAL_Q_A || col === DUAL_Q_B) g = Math.max(g, 0.62 * b5.arcOpacity);

  // Beat 06: ALL 4 cells in Block 0 light uniformly together when Block 0 is chosen!
  const b6 = beat6BlockState(t);
  if (col <= 3) g = Math.max(g, 0.62 * b6.arcProg * b6.arcOpacity);
  if (col >= 4) g = Math.max(g, 0.45 * b6.arcProg * b6.arcOpacity);

  return clamp(g, 0, 1);
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.23) * 0.16 };
}
