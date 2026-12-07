// S4-03 cues: pure time-shaped choreography for "Fewer copies" (48 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-03-fewer-copies.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // 12 illustrative layers for Gemma 4 E4B's 42 layers
export const WORLD_SCALE = 0.60;
export const WORLD_Y = -1.35; // keeps 12 rows + tokens + illustrative tag cleanly above glossary chips and captions
export const GRID_SEED = 3;
export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Repeating 5 sliding + 1 full pattern (0-based rows 0..11 = 1-based layers 1..12):
// rows 0..4 sliding, row 5 full (last full producer), row 6 sliding (last sliding producer),
// rows 7..10 sliding (borrow from row 6), row 11 full (borrows from row 5).
export const ROW_KINDS = Object.freeze([
  'sliding', 'sliding', 'sliding', 'sliding', 'sliding', 'full',
  'sliding', 'sliding', 'sliding', 'sliding', 'sliding', 'full',
]);
export const PRODUCER_COUNT = 7; // rows 0..6 make cache; rows 7..11 do not
export const FULL_PRODUCER = 5;  // 1-based row 6
export const SLID_PRODUCER = 6;  // 1-based row 7
export const BORROW_FOCUS_ROW = 8; // 1-based row 9 (borrowing sliding row in Beat 04)
export const PREVIEW_ROW = 2;      // 1-based row 3 (window preview in Beat 06)
export const PREVIEW_SRC = 5;      // column 5 ("mat")

// Per-row cache strips behind the grid at z = -4 in local world space
export const STRIP = Object.freeze({
  z: -4.0,
  w: (NX - 1) * SPACING_X + 1.8, // full span across the 7 tokens
  h: 0.14,
  dy: 0.15,
  kOpacity: 0.90,
  vOpacity: 0.48,
});

// Shared-strip pointers (Beat 03): sliding rows 7..10 -> row 6; full row 11 -> row 5
export const POINTERS = Object.freeze([
  { from: 7, to: SLID_PRODUCER, kind: 'sliding', lane: 0, start: 17.0 },
  { from: 8, to: SLID_PRODUCER, kind: 'sliding', lane: 1, start: 17.7 },
  { from: 9, to: SLID_PRODUCER, kind: 'sliding', lane: 2, start: 18.4 },
  { from: 10, to: SLID_PRODUCER, kind: 'sliding', lane: 3, start: 19.1 },
  { from: 11, to: FULL_PRODUCER, kind: 'full', lane: 4, start: 19.9 },
]);

// Beat 05: DeepSeek-V4 single shared strip serving as both key and value
export const V4 = Object.freeze({
  stripY: 0.15,
  stripW: 6.2,
  stripH: 0.56,
  glyphY: 2.25,
  keyX: -2.65,
  valX: 2.65,
  glyphW: 2.1,
  glyphH: 0.72,
});

// Background dust
export const DUST = Object.freeze({ count: 360, seed: 43, spread: [42, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-03 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out in final second (47.0 to 48.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 47.0, 48.0));
}

/** Beat 01: 12-row stack builds bottom-to-top (1.0 to 3.4 s). */
export function cellBuild(t, col, row) {
  needT(t);
  const start = 1.0 + row * 0.14 + col * 0.08;
  return easeOut(seg(t, start, start + 0.45));
}

/** Per-row visibility across beats: Beat 04 isolates row 8 (1-based row 9); Beat 05 fades stack to subtle outlines; Beat 06 restores. */
export function rowFocusDim(t, row) {
  needT(t);
  const inCost = easeIO(seg(t, 25.4, 26.2)) * (1 - easeIO(seg(t, 33.6, 34.4)));
  const inV4 = easeIO(seg(t, 34.2, 35.4)) * (1 - easeIO(seg(t, 41.6, 42.4)));
  const inPreview = easeIO(seg(t, 42.2, 42.9));

  let d = 1;
  if (inCost > 0) {
    const keep = row === BORROW_FOCUS_ROW ? 1 : (row === SLID_PRODUCER ? 0.42 : 0.16);
    d = 1 - (1 - keep) * inCost;
  }
  if (inV4 > 0) {
    d *= 1 - 0.86 * inV4;
  }
  if (inPreview > 0 && row !== PREVIEW_ROW) {
    d *= 1 - 0.58 * inPreview;
  }
  return clamp(d, 0, 1);
}

/** Face/backing multiplier: Beat 05 fades stack to outlines. */
export function stackFaceMult(t) {
  needT(t);
  const inV4 = easeIO(seg(t, 34.2, 35.4)) * (1 - easeIO(seg(t, 41.6, 42.4)));
  return 1 - inV4;
}

/** Token labels opacity (visible whenever the 12-row stack is active, fades during Beat 05 closeup). */
export function tokenOpacity(t, col) {
  needT(t);
  const enter = easeOut(seg(t, 1.0 + col * 0.08, 1.5 + col * 0.08));
  const inV4 = easeIO(seg(t, 34.0, 34.8)) * (1 - easeIO(seg(t, 41.8, 42.6)));
  return enter * (1 - inV4) * masterFade(t);
}

/** Left kind-tag ("sliding" / "full") opacity for row j. */
export function kindTagOpacity(t, row) {
  needT(t);
  const enter = easeOut(seg(t, 1.0 + row * 0.14, 1.55 + row * 0.14));
  const inV4 = easeIO(seg(t, 34.0, 34.8)) * (1 - easeIO(seg(t, 41.8, 42.6)));
  return enter * rowFocusDim(t, row) * (1 - inV4) * masterFade(t);
}

/** Gemma 4 E4B model title above stack (Beats 01-04 & Beat 06; hides cleanly during Beat 05 DeepSeek-V4!). */
export function gemmaTitleOpacity(t) {
  needT(t);
  const enter = easeIO(seg(t, 1.1, 1.7));
  const inV4 = easeIO(seg(t, 33.8, 34.5)) * (1 - easeIO(seg(t, 41.8, 42.6)));
  return enter * (1 - inV4) * masterFade(t);
}

/** Illustrative tag under the 12-row stack (visible whenever the 12-row stack is on screen!). */
export function illustrativeTagOpacity(t) {
  needT(t);
  const enter = easeIO(seg(t, 1.6, 2.3));
  const inV4 = easeIO(seg(t, 34.0, 34.8)) * (1 - easeIO(seg(t, 41.8, 42.6)));
  return enter * (1 - inV4) * masterFade(t);
}

/** Per-row cache strip state (grows bottom-to-top in Beat 01; rows 7..11 fade out top-down in Beat 02 and NEVER return). */
export function stripState(t, row) {
  needT(t);
  const mf = masterFade(t);
  const growStart = 3.8 + row * 0.20;
  const grow = easeOut(seg(t, growStart, growStart + 0.55));

  // Beat 02: upper consumer rows (7..11, i.e., 1-based rows 8..12) lose their strips top-down (8.8 to 11.4 s)
  let aliveFrac = 1;
  if (row >= PRODUCER_COUNT) {
    const orderFromTop = (NY - 1) - row; // 0 for row 11, 4 for row 7
    const dropStart = 8.8 + orderFromTop * 0.48;
    aliveFrac = 1 - easeIO(seg(t, dropStart, dropStart + 0.65));
  }

  // Beat 03: producer strips (row 5 full, row 6 sliding) pulse as each pointer lands
  let pulse = 0;
  for (const p of POINTERS) {
    if (p.to === row) {
      const landT = p.start + 0.95;
      const hit = seg(t, landT, landT + 0.16) * (1 - easeIO(seg(t, landT + 0.16, landT + 0.72)));
      pulse = Math.max(pulse, hit);
    }
  }

  // Beat 04 dims strips except row 6 (the sliding producer being borrowed by row 8)
  const inCost = easeIO(seg(t, 25.4, 26.2)) * (1 - easeIO(seg(t, 33.6, 34.4)));
  const costKeep = row === SLID_PRODUCER ? 0.92 : 0.14;
  const costMult = 1 - (1 - costKeep) * inCost;

  // Beat 05 hides Gemma strips; Beat 06 brings producer strips back softly so preview arcs pop clearly
  const inV4 = easeIO(seg(t, 34.0, 34.8)) * (1 - easeIO(seg(t, 41.8, 42.6)));
  const inPreview = easeIO(seg(t, 42.2, 42.9));
  const previewMult = 1 - 0.72 * inPreview;

  const opacity = grow * aliveFrac * costMult * (1 - inV4) * previewMult * mf;
  return {
    grow,
    opacity: clamp(opacity, 0, 1),
    pulse,
  };
}

/** Beat 02: Right-side brackets ("make cache" on rows 1..7, "no keys or values" on rows 8..12). */
export function beat2BracketsOpacity(t) {
  needT(t);
  const enter = easeIO(seg(t, 11.8, 13.0));
  const leave = easeIO(seg(t, 16.3, 17.0));
  return enter * (1 - leave) * masterFade(t);
}

/** Beat 03: Shared-strip pointer k (0..4) draw progress, opacity, and travelling pulse. */
export function pointerState(t, idx) {
  needT(t);
  const p = POINTERS[idx];
  const draw = easeIO(seg(t, p.start, p.start + 0.95));
  const leaveCost = easeIO(seg(t, 25.4, 26.2));
  const leaveV4 = easeIO(seg(t, 33.8, 34.5));
  // In Beat 04, keep ONLY row 8 (1-based row 9)'s pointer to row 6 softly visible so the borrow link stays clear!
  const keepInCost = p.from === BORROW_FOCUS_ROW ? 0.72 : 0;
  const beatMult = (1 - (1 - keepInCost) * leaveCost) * (1 - leaveV4);
  const pulseU = seg(t, p.start + 0.05, p.start + 1.0);
  const pulseOp = pulseU > 0 && pulseU < 1 ? Math.sin(pulseU * Math.PI) * beatMult * masterFade(t) : 0;
  return {
    draw,
    opacity: draw * beatMult * masterFade(t),
    pulseU: easeIO(pulseU),
    pulseOp,
  };
}

/** Beat 03: Right-side E4B sharing count notes (21.4 to 25.4 s). */
export function beat3NotesOpacity(t) {
  needT(t);
  const enter = easeIO(seg(t, 21.4, 22.4));
  const leave = easeIO(seg(t, 25.2, 25.9));
  return enter * (1 - leave) * masterFade(t);
}

/** Beat 04: Borrowing row 9 (0-based 8) empty K/V slot outline + danger cross + own query arcs + window tick (25.6 to 33.6 s). */
export function beat4State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 25.8, 26.6));
  const leave = easeIO(seg(t, 33.4, 34.1));
  const crossIn = easeOut(seg(t, 26.4, 27.0));
  const windowIn = easeIO(seg(t, 27.6, 28.4));
  return {
    slotOp: enter * (1 - leave) * mf,
    crossOp: crossIn * (1 - leave) * mf,
    arcOp: easeIO(seg(t, 26.0, 26.6)) * (1 - leave) * mf,
    windowOp: windowIn * (1 - leave) * mf,
  };
}

/** Beat 05: DeepSeek-V4 single shared strip -> key & value arrows + glyphs (34.0 to 41.6 s). */
export function beat5State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 41.4, 42.1));
  const stripOp = easeIO(seg(t, 34.8, 35.8)) * (1 - leave) * mf;
  const titleOp = easeIO(seg(t, 35.8, 36.5)) * (1 - leave) * mf;
  const arrowProg = easeIO(seg(t, 36.2, 38.0));
  const glyphOp = easeIO(seg(t, 37.6, 38.4)) * (1 - leave) * mf;
  // Two smooth pulse waves travelling along both arrows from the single strip to key & value
  const wave1 = seg(t, 38.2, 39.4);
  const wave2 = seg(t, 39.6, 40.8);
  const activeU = wave2 > 0 && wave2 < 1 ? wave2 : wave1;
  const pktOp = activeU > 0 && activeU < 1 ? Math.sin(activeU * Math.PI) * (1 - leave) * mf : 0;
  return {
    stripOp,
    titleOp,
    arrowProg,
    arrowOp: easeOut(seg(t, 36.1, 36.6)) * (1 - leave) * mf,
    glyphOp,
    pktU: easeIO(activeU),
    pktOp,
  };
}

/** Beat 06: Window preview at row 3 (0-based row 2), col 5 ("mat"): earlier arcs dim, last two stay lit (42.4 to 47.0 s). */
export function beat6PreviewState(t) {
  needT(t);
  const mf = masterFade(t);
  const drawOp = easeIO(seg(t, 42.4, 43.0)) * mf;
  const dimEarly = easeIO(seg(t, 43.8, 45.0));
  return {
    litOp: drawOp,
    earlyOp: drawOp * (1 - 0.82 * dimEarly),
    tickOp: easeIO(seg(t, 44.0, 44.8)) * mf,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
