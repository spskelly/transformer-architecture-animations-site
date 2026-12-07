// S4-04 cues: pure time-shaped choreography for "Shorter arcs" (50 s, 6 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-04-shorter-arcs.md beat-for-beat.
import { seg, easeIO, easeOut, clamp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, sliding x5, full, sliding x3, …, full
export const SPACING_X = 2.2;
export const WORLD_SCALE = 0.84;
export const WORLD_Y = -(NY - 1) / 2 * WORLD_SCALE + 1.32; // fits all 12 rows + top arcs + bottom tokens cleanly above caption zone
export const GRID_SEED = 44;

export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Exact 5:1 pattern from docs/storyboards/s4-04-shorter-arcs.md:
// emb, then 5 sliding (rows 1..5), 1 full (row 6), 3 sliding (rows 7..9), elision (row 10), 1 full (row 11).
export const ROW_TYPES = Object.freeze([
  'emb',
  'sliding', 'sliding', 'sliding', 'sliding', 'sliding',
  'full',
  'sliding', 'sliding', 'sliding',
  'elision',
  'full',
]);

export const ROW_TYPE_LABELS = Object.freeze({
  0: 'emb',
  1: 'sliding',
  2: 'sliding',
  3: 'sliding',
  4: 'sliding',
  5: 'sliding',
  6: 'full',
  7: 'sliding',
  8: 'sliding',
  9: 'sliding',
  10: '…',
  11: 'full',
});

export const SLIDING_ROWS = Object.freeze([1, 2, 3, 4, 5, 7, 8, 9]);
export const FULL_ROWS = Object.freeze([6, 11]);
export const WINDOW_SIZE = 2; // illustrative window: src and src - 1

// Beat 01: row 3, column 5 ("mat")
export const BEAT1_ROW = 3;
export const BEAT1_SRC = 5;

// Beat 02: all sliding rows play windowed bundles from col 5; full rows play full bundles from col 6
export const BEAT2_SLIDING_SRC = 5;
export const BEAT2_FULL_SRC = 6;

// Beat 03 & 04: cache strips behind grid at z = -4.0 (layers 1..9 and 11; NEVER emb row 0 or elision row 10)
export const CACHE = Object.freeze({
  z: -4.0,
  slabW: 1.56,
  slabH: 0.34,
  kH: 0.14,
  dy: 0.14,
  buildStart: 17.4,
  buildEnd: 23.2,
});

// Beat 05: relay path climbs 1 window step (1 column) per row: (0,1)->(1,2)->(2,3)->(3,4)->(4,5)->(5,6)->(6,7)
export const RELAY_STOPS = Object.freeze([
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
]);

// Beat 05 & 06: direct full-row arc at row 6 from column 6 to column 0
export const DIRECT_ROW = 6;
export const DIRECT_SRC = 6;
export const DIRECT_TGT = 0;

// Beat 06: sliding-row cut-off pulse on row 8, query col 6 (window covers cols 5, 6; cut-off before col 4; col 0 dimmed)
export const TRADE_ROW = 8;
export const TRADE_SRC = 6;

export const DUST = Object.freeze({ count: 360, seed: 44, spread: [42, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-04 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (49.0 to 50.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 49.0, 50.0));
}

/** Grid is already built at t = 0 (opens from s4-03), fades out at 49..50 s. */
export function cellBuild(t) {
  needT(t);
  return masterFade(t);
}

/** Per-row visibility/dim factor across all 6 beats. */
export function rowDim(t, row) {
  needT(t);
  const type = ROW_TYPES[row];
  const inB1 = 1 - easeIO(seg(t, 8.2, 9.0));
  const inB34 = easeIO(seg(t, 16.8, 17.6)) * (1 - easeIO(seg(t, 32.6, 33.4)));
  const inB5 = easeIO(seg(t, 33.0, 33.8)) * (1 - easeIO(seg(t, 41.2, 42.0)));
  const inB6 = easeIO(seg(t, 42.4, 44.2));

  let d = 1;
  // Beat 01: focus on row 3 so the cut-off reads cleanly
  if (inB1 > 0 && row !== BEAT1_ROW) {
    d *= 1 - 0.56 * inB1;
  }
  // Beat 03-04: soften grid slightly so cache strips at z = -4 read clearly behind it
  if (inB34 > 0) {
    const stripBoost = type === 'full' ? 0.14 : 0.34;
    d *= 1 - stripBoost * inB34;
  }
  // Beat 05: gently dim non-relay rows so relay ribbon + full row 6 stand out
  if (inB5 > 0) {
    const keep = row >= 1 && row <= 7;
    d *= 1 - (keep ? 0.22 : 0.52) * inB5;
  }
  // Beat 06: sliding rows dim slightly, full rows stay bright (42.6..44.6 s)
  if (inB6 > 0) {
    if (type === 'sliding') d *= 1 - 0.44 * inB6;
    else if (type === 'emb' || type === 'elision') d *= 1 - 0.52 * inB6;
  }
  return clamp(d, 0.12, 1);
}

/** Beat 06: far-left column on TRADE_ROW dims beyond the cut-off tick (45.0..47.6 s). */
export function tradeFarDim(t, col, row) {
  needT(t);
  if (row !== TRADE_ROW || col >= TRADE_SRC - 1) return 1;
  const u = easeIO(seg(t, 44.6, 45.6)) * (1 - easeIO(seg(t, 48.4, 49.2)));
  return 1 - 0.65 * u;
}

/** Bottom token label opacity (stays cleanly visible, softens slightly during tight Beat 05 zoom). */
export function tokenOpacity(t) {
  needT(t);
  const inB5 = easeIO(seg(t, 33.0, 33.8)) * (1 - easeIO(seg(t, 41.2, 42.0)));
  return (0.92 - 0.15 * inB5) * masterFade(t);
}

/** Beat 01: full Series 1 bundle at row 3, col 5 -> 0..4 + self (1.2..3.6 s), then 0..3 fade (3.6..4.4 s). */
export function beat1Arcs(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 8.2, 8.8));
  const fullAlpha = easeOut(seg(t, 1.1, 1.5)) * leave * masterFade(t);
  const cutAway = easeIO(seg(t, 3.6, 4.4)); // 0..3 fade out cleanly by 4.4 s
  const outerAlpha = fullAlpha * (1 - cutAway);
  const innerAlpha = fullAlpha;
  const tickOpacity = easeIO(seg(t, 3.7, 4.3)) * leave * masterFade(t);
  const selfProgress = easeOut(seg(t, 1.6, 2.5));
  return { outerAlpha, innerAlpha, tickOpacity, selfProgress };
}

/** Illustrative window tag: visible whenever windowed arcs are on screen (Beats 01 after cutoff, 02, 05, 06). */
export function windowTagOpacity(t) {
  needT(t);
  const b12 = easeIO(seg(t, 4.1, 4.7)) * (1 - easeIO(seg(t, 16.4, 17.0)));
  const b56 = easeIO(seg(t, 33.6, 34.4));
  return Math.max(b12, b56) * masterFade(t);
}

/** Beat 02..06: row-type tags down the left ('emb', 'sliding', 'full', '…'). */
export function rowTypeTagOpacity(t, row) {
  needT(t);
  const start = 9.0 + row * 0.10;
  const appear = easeOut(seg(t, start, start + 0.55));
  const type = ROW_TYPES[row];
  const inB6 = easeIO(seg(t, 42.4, 44.2));
  const dim = type === 'sliding' ? (1 - 0.35 * inB6) : 1;
  return appear * dim * masterFade(t);
}

/** Beat 02: Gemma 4 31B (2026) label + 5:1 pattern note. */
export function modelNoteOpacity(t) {
  needT(t);
  const appear = easeIO(seg(t, 9.2, 9.8));
  const leave = 1 - easeIO(seg(t, 16.4, 17.0));
  return appear * leave * masterFade(t);
}

/** Beat 02: sliding rows play windowed bundles (10.8..13.2 s); full rows play full bundles (12.4..16.0 s). */
export function beat2Bundles(t) {
  needT(t);
  const leave = 1 - easeIO(seg(t, 16.3, 17.0));
  const slidingIn = easeOut(seg(t, 10.6, 11.1));
  const fullIn = easeOut(seg(t, 12.2, 12.7));
  const slidingSelf = easeOut(seg(t, 10.9, 11.7));
  const fullSelf = easeOut(seg(t, 12.6, 13.5));
  // Sliding arcs stay visible (gently settled) while full arcs draw so the length contrast is obvious!
  const slidingSettle = 1 - 0.25 * easeIO(seg(t, 13.8, 14.8));
  return {
    slidingAlpha: slidingIn * slidingSettle * leave * masterFade(t),
    slidingSelf,
    slidingTick: easeIO(seg(t, 10.8, 11.4)) * leave * masterFade(t),
    fullAlpha: fullIn * leave * masterFade(t),
    fullSelf,
  };
}

/** Beat 03 & 04: progressive column step u in [0, NX] as cache strips grow left to right (17.4..23.2 s). */
export function cacheStepProgress(t) {
  needT(t);
  return seg(t, CACHE.buildStart, CACHE.buildEnd) * NX; // 0 -> 7
}

/** Beat 03 & 04: master cache strip visibility & per-slab (col, row) state. */
export function cacheState(t) {
  needT(t);
  const appear = easeIO(seg(t, 17.0, 17.7));
  const leave = 1 - easeIO(seg(t, 32.6, 33.4));
  const vis = appear * leave * masterFade(t);
  // Beat 04: sliding strips pulse once at their 2-slab cap (25.6..27.4 s), full strips keep a bright highlight
  const capPulse = Math.sin(seg(t, 25.5, 27.5) * Math.PI);
  const fullBoost = easeIO(seg(t, 25.2, 26.2)) * leave;
  const labelB3 = easeIO(seg(t, 19.2, 20.0)) * (1 - easeIO(seg(t, 24.8, 25.4))) * masterFade(t);
  const readoutMain = easeIO(seg(t, 25.6, 26.3)) * leave * masterFade(t);
  const readoutNote = easeIO(seg(t, 27.0, 27.8)) * leave * masterFade(t);
  return { vis, capPulse, fullBoost, labelB3, readoutMain, readoutNote };
}

/**
 * Per-slab state in Beats 03 & 04.
 * Full rows: slab col appears when step >= col and STAYS forever (up to all 7 slabs).
 * Sliding rows: slab col appears when step >= col, and DROPS OFF the left once step >= col + 2
 * (so strictly at most 2 slabs are active at any moment!).
 */
export function cacheSlabState(t, col, row) {
  needT(t);
  const type = ROW_TYPES[row];
  if (type !== 'sliding' && type !== 'full') return { opacity: 0, dropGhost: 0, xShift: 0 };
  const step = cacheStepProgress(t); // 0..7
  const arrive = easeOut(clamp(step - col, 0, 1));
  if (type === 'full') {
    return { opacity: arrive, dropGhost: 0, xShift: 0 };
  }
  // Sliding row: strictly capped at WINDOW_SIZE = 2 slabs!
  // Active when col is among the last 2 arrived columns; once col + WINDOW_SIZE arrives, this slab drops off!
  const dropProgress = clamp(step - (col + WINDOW_SIZE), 0, 1);
  const active = arrive * (1 - easeIO(dropProgress));
  // Subtle fading drop-off ghost slipping slightly left as it leaves the window
  const dropGhost = dropProgress > 0 && dropProgress < 1 ? Math.sin(dropProgress * Math.PI) * 0.45 : 0;
  return { opacity: active, dropGhost, xShift: -0.35 * easeIO(dropProgress) };
}

/** Beat 03 & 04: sliding window frame around the active 2-slab window on sliding rows. */
export function slidingCapWindowX(t) {
  needT(t);
  const step = cacheStepProgress(t);
  const head = clamp(step - 1, 0, NX - 1);
  const tail = Math.max(0, head - (WINDOW_SIZE - 1));
  const centerIdx = (tail + head) / 2;
  const spanCols = Math.max(1, head - tail + 1);
  return { x: colX(centerIdx), spanCols };
}

/** Beat 05 & 06: relay ribbon climbing row by row (33.6..37.6 s), holding through Beat 06. */
export function relayState(t) {
  needT(t);
  const numSegs = RELAY_STOPS.length - 1; // 6 hops: (0,1)->...->(6,7)
  const prog = easeIO(seg(t, 33.6, 37.6));
  const inB6 = easeIO(seg(t, 42.4, 44.2));
  const opacity = easeOut(seg(t, 33.4, 33.9)) * (1 - 0.16 * inB6) * masterFade(t);
  return { prog, numSegs, opacity };
}

/** Beat 05: windowed step arc flashing as relay climbs into stop k (1..6). */
export function relayStepArc(t, k) {
  needT(t);
  const numSegs = RELAY_STOPS.length - 1;
  const tStart = 33.6 + ((k - 1) / numSegs) * 3.8;
  const draw = easeOut(seg(t, tStart, tStart + 0.55));
  const fade = 1 - easeIO(seg(t, tStart + 1.2, tStart + 2.4));
  // Keep subtle ghost of the relay hops during Beat 05 & 06 so each step's window is clear
  const hold = easeOut(seg(t, tStart, tStart + 0.4)) * 0.34;
  return {
    progress: draw,
    opacity: Math.max(draw * fade * 0.92, hold) * masterFade(t),
  };
}

/** Beat 05 & 06: direct full-row arc at row 6 from column 6 to column 0 (37.4..39.4 s). */
export function directArcState(t) {
  needT(t);
  const progress = easeIO(seg(t, 37.4, 39.4));
  const opacity = easeOut(seg(t, 37.3, 37.8)) * masterFade(t);
  return { progress, opacity };
}

/** Beat 06: "direct" and "relayed" labels + cut-off tick pulse on row 8 (45.0..47.6 s). */
export function beat6State(t) {
  needT(t);
  const labelOpacity = easeIO(seg(t, 41.8, 42.5)) * masterFade(t);
  const tradeIn = easeIO(seg(t, 44.4, 45.2));
  // Two crisp pulses on the cut-off tick in 45.0..47.6 s
  const pulsePhase = seg(t, 44.8, 47.8);
  const tickPulse = pulsePhase > 0 && pulsePhase < 1
    ? 0.5 + 0.5 * Math.sin(pulsePhase * Math.PI * 4)
    : 0;
  return {
    labelOpacity,
    tradeOpacity: tradeIn * masterFade(t),
    tickPulse,
  };
}

/** Cell glow boost for active focus cells across beats. */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 01: highlight col 5 & col 4 at row 3 after cut-off
  const b1 = easeIO(seg(t, 3.8, 4.5)) * (1 - easeIO(seg(t, 8.2, 8.8)));
  if (row === BEAT1_ROW && (col === BEAT1_SRC || col === BEAT1_SRC - 1)) {
    g = Math.max(g, 0.55 * b1);
  }
  // Beat 05-06: highlight relay stop cells as ribbon reaches them
  const rs = relayState(t);
  if (rs.opacity > 0.01) {
    for (let k = 0; k < RELAY_STOPS.length; k += 1) {
      const [sc, sr] = RELAY_STOPS[k];
      if (sc === col && sr === row) {
        const reach = clamp(rs.prog * rs.numSegs - (k - 0.35), 0, 1);
        g = Math.max(g, 0.65 * reach * rs.opacity);
      }
    }
  }
  // Beat 05-06: highlight direct full-row endpoints (col 6 and col 0 at row 6)
  const da = directArcState(t);
  if (row === DIRECT_ROW && da.opacity > 0.01) {
    if (col === DIRECT_SRC) g = Math.max(g, 0.72 * da.opacity);
    if (col === DIRECT_TGT) g = Math.max(g, 0.78 * da.progress * da.opacity);
  }
  return clamp(g, 0, 1);
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
