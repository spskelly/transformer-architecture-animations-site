// S5-09 cues: pure deterministic choreography for "Back to the search" (64 s, 8 beats).
// Matches docs/storyboards/s5-09-back-to-the-search.md beat-for-beat.
import { seg, easeIO, easeOut, clamp, lerp } from 'core';

export const MINI_TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the']);
export const FULL_TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const FULL_NX = FULL_TOKENS.length;
export const FULL_NY = 12;
export const FULL_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const FULL_WORLD_Y = -4.35; // lifted cleanly above bottom 28% caption zone
export const FULL_COL_X = (i) => (i - (FULL_NX - 1) / 2) * 2.2;
export const FULL_ROW_Y = (j) => j;
export const FULL_ATTN = Object.freeze({ layer: 7, src: 5, targets: [0, 1, 2, 3, 4] });
export const FULL_PULSE_COL = 4;

// 10 miniature recap tiles (5 "across" left + 5 "up" right) around central mini-grid
export const RECAP_TILES = Object.freeze([
  // Left group: "across" (Series 4)
  { id: 'thin-cache', group: 'across', title: 'thin cache', x: -11.4, y: 5.0 },
  { id: 'shared-cache', group: 'across', title: 'shared cache', x: -6.8, y: 5.0 },
  { id: 'window-rows', group: 'across', title: 'window rows', x: -11.4, y: 2.0 },
  { id: 'chosen-arcs', group: 'across', title: 'chosen arcs', x: -6.8, y: 2.0 },
  { id: 'state-bar', group: 'across', title: 'state bar', x: -9.1, y: -1.0 },
  // Right group: "up" (Series 5)
  { id: 'expert-slots', group: 'up', title: 'expert slots', x: 6.8, y: 5.0 },
  { id: 'lookup-block', group: 'up', title: 'lookup block', x: 11.4, y: 5.0 },
  { id: 'lane-column', group: 'up', title: 'lane column', x: 6.8, y: 2.0 },
  { id: 'depth-arcs', group: 'up', title: 'depth arcs', x: 11.4, y: 2.0 },
  { id: 'loop-band', group: 'up', title: 'loop band', x: 9.1, y: -1.0 },
]);

// 4 dedicated question stage centers matching camera targets verbatim
export const Q_CENTERS = Object.freeze({
  q4: [-6, 3],
  q5: [6, 3],
  q6: [-6, -3],
  q7: [6, -3],
});

// Beat 04: 5 token columns, marked neuron lights in ONLY 2 of 5 columns (indices 1 and 3)
export const Q4_LIT_COLS = Object.freeze([1, 3]);

export const DUST = Object.freeze({ count: 380, seed: 509, spread: [48, 28, 16], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-09 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (63.0 to 64.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 63.0, 64.0));
}

/** Wide recap visibility: Beats 01..03, fading cleanly as Beat 04 zooms into the experts question tile. */
export function recapState(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = 1 - easeIO(seg(t, 22.6, 23.4));
  const dimInB3 = 1 - 0.62 * easeIO(seg(t, 18.0, 19.0));
  const miniBuild = easeOut(seg(t, 0.9, 2.5));
  const miniLabelOp = easeIO(seg(t, 2.2, 3.0)) * dimInB3 * leave * mf;
  const acrossHeadOp = easeIO(seg(t, 1.4, 2.2)) * dimInB3 * leave * mf;
  const upHeadOp = easeIO(seg(t, 1.8, 2.6)) * dimInB3 * leave * mf;
  return {
    visible: leave > 0.005,
    leave: leave * mf,
    dimInB3,
    miniBuild: miniBuild * leave * mf,
    miniLabelOp,
    acrossHeadOp,
    upHeadOp,
  };
}

/** Individual recap tile i (0..9): build, active highlight, and 1-second miniature loop phase. */
export function recapTileState(t, idx) {
  needT(t);
  const rs = recapState(t);
  const buildStart = 1.2 + idx * 0.24;
  const build = easeOut(seg(t, buildStart, buildStart + 0.55));
  const isAcross = idx < 5;
  const localIdx = isAcross ? idx : idx - 5;

  // Beat 01: "across" group plays in turn (4.4..7.6 s)
  let highlight = 0;
  if (isAcross) {
    const s = 4.4 + localIdx * 0.58;
    const h = seg(t, s, s + 0.22) * (1 - easeIO(seg(t, s + 0.65, s + 1.05)));
    const holdGroup = easeIO(seg(t, 4.2, 4.8)) * (1 - easeIO(seg(t, 8.4, 9.2)));
    highlight = Math.max(h, 0.45 * holdGroup);
  } else {
    // Beat 02: "up" group plays in turn (9.2..15.6 s)
    const s = 9.2 + localIdx * 1.15;
    const h = seg(t, s, s + 0.28) * (1 - easeIO(seg(t, s + 1.0, s + 1.55)));
    const holdGroup = easeIO(seg(t, 8.9, 9.6)) * (1 - easeIO(seg(t, 17.5, 18.3)));
    highlight = Math.max(h, 0.45 * holdGroup);
  }

  // Smooth 1-second continuous phase for each miniature loop
  const phase = ((t + idx * 0.17) % 1.2) / 1.2;
  const baseOpacity = build * rs.dimInB3 * rs.leave;
  return {
    visible: baseOpacity > 0.005,
    opacity: baseOpacity,
    highlight: clamp(highlight, 0, 1) * rs.dimInB3,
    phase,
  };
}

/** Persistent top-right muted tag: "questions, not tested" (Beats 03..07 ONLY, GONE in Beat 08!). */
export function questionsTagState(t) {
  needT(t);
  const appear = easeIO(seg(t, 18.4, 19.0));
  // Completely gone before Beat 08 starts at 56.8 s!
  const gone = 1 - easeIO(seg(t, 56.1, 56.55));
  const opacity = appear * gone * masterFade(t);

  // Track top-right corner of the active camera keyframe cleanly across Beats 03, 04, 05, 06, 07
  const u4 = easeIO(seg(t, 22.8, 23.6));
  const u5 = easeIO(seg(t, 31.2, 32.0));
  const u6 = easeIO(seg(t, 39.6, 40.4));
  const u7 = easeIO(seg(t, 48.0, 48.8));

  // Piecewise interpolation of camera target & scale
  let x = 11.8;
  let y = 7.7;
  let scale = 1.0;
  x = lerp(x, 0.2, u4); y = lerp(y, 6.75, u4); scale = lerp(scale, 0.56, u4);
  x = lerp(x, 12.2, u5); y = lerp(y, 6.75, u5);
  x = lerp(x, 0.2, u6); y = lerp(y, 0.75, u6);
  x = lerp(x, 12.2, u7); y = lerp(y, 0.75, u7);

  return { visible: opacity > 0.005, opacity, x, y, scale };
}

/** Beat 04 (23.2..31.2 s): Experts question stage at [-6, 3]. Neuron lights in 2 of 5 cols only. */
export function beat4State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 23.0, 23.7));
  const leave = 1 - easeIO(seg(t, 31.1, 31.8));
  const opacity = enter * leave * mf;
  const colScan = (c) => {
    const start = 23.8 + c * 0.76;
    const reached = easeOut(seg(t, start, start + 0.45));
    const isLit = Q4_LIT_COLS.includes(c);
    return {
      reached,
      lit: isLit ? reached : 0,
      scanFlash: seg(t, start, start + 0.22) * (1 - easeIO(seg(t, start + 0.45, start + 0.85))),
    };
  };
  const qMarkOpacity = easeIO(seg(t, 28.0, 28.7)) * leave * mf;
  return { visible: opacity > 0.005, opacity, colScan, qMarkOpacity };
}

/** Beat 05 (31.6..39.6 s): No-arcs stage at [6, 3]. Probe ring drifts continuously and NEVER settles. */
export function beat5State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 31.4, 32.1));
  const leave = 1 - easeIO(seg(t, 39.5, 40.2));
  const opacity = enter * leave * mf;
  const stateProg = easeOut(seg(t, 32.0, 34.4));
  const u = Math.max(0, t - 32.0);
  // Continuous Lissajous drift over the empty arc space — never settles on any spot
  const probeDx = Math.sin(u * 1.65) * 2.15 + Math.cos(u * 0.92) * 0.45;
  const probeDy = Math.sin(u * 2.35 + 0.6) * 0.52;
  const probeOpacity = easeIO(seg(t, 32.1, 32.8)) * leave * mf;
  return { visible: opacity > 0.005, opacity, stateProg, probeDx, probeDy, probeOpacity };
}

/** Beat 06 (40.0..48.0 s): Looped row stage at [-6, -3]. Two ghost copies + shared block + flickering lead lines. */
export function beat6State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 39.8, 40.5));
  const leave = 1 - easeIO(seg(t, 47.9, 48.6));
  const opacity = enter * leave * mf;

  // 40.4..43.0: pass 1 (lower ghost) lights; 43.0..45.6: pass 2 (upper ghost) lights;
  // 45.8..47.9: lead lines flicker rapidly back and forth, never settling!
  const p1Pulse = seg(t, 40.5, 41.1) * (1 - easeIO(seg(t, 42.3, 43.0)));
  const p2Pulse = seg(t, 43.1, 43.7) * (1 - easeIO(seg(t, 44.9, 45.6)));
  const flickerZone = easeIO(seg(t, 45.6, 46.0));
  const osc = 0.5 + 0.5 * Math.sin((t - 45.6) * 13.0); // rapid deterministic alternation

  const lowGlow = clamp(p1Pulse + flickerZone * osc * 0.9, 0, 1);
  const highGlow = clamp(p2Pulse + flickerZone * (1 - osc) * 0.9, 0, 1);
  const dotGlow = clamp(Math.max(p1Pulse, p2Pulse, flickerZone * 0.95), 0, 1);
  const lowLineOp = clamp(0.32 + 0.68 * lowGlow, 0, 1) * opacity;
  const highLineOp = clamp(0.32 + 0.68 * highGlow, 0, 1) * opacity;
  const qMarkOpacity = easeIO(seg(t, 44.8, 45.5)) * leave * mf;

  return { visible: opacity > 0.005, opacity, lowGlow, highGlow, dotGlow, lowLineOp, highLineOp, qMarkOpacity };
}

/** Beat 07 (48.4..56.4 s): Depth-mix stage at [6, -3]. Depth arcs play beside dashed plain-sum outline + "?". */
export function beat7State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 48.2, 48.9));
  const leave = 1 - easeIO(seg(t, 56.3, 57.0));
  const opacity = enter * leave * mf;
  const arcsProg = easeIO(seg(t, 48.8, 51.8));
  const dashPulse = 0.52 + 0.36 * (0.5 + 0.5 * Math.sin((t - 48.8) * 3.8));
  const packetPhase = ((Math.max(0, t - 49.0)) * 0.55) % 1;
  const qMarkOpacity = easeIO(seg(t, 50.6, 51.4)) * leave * mf;
  return { visible: opacity > 0.005, opacity, arcsProg, dashPulse, packetPhase, qMarkOpacity };
}

/** Beat 08 (56.8..62.8 s): Full Series 1 plain Qwen3-4B grid + one attention bundle + one vertical pulse. */
export function beat8State(t) {
  needT(t);
  const mf = masterFade(t);
  const mergeProg = easeIO(seg(t, 56.6, 58.6));
  const mergeOpacity = easeIO(seg(t, 56.5, 57.0)) * (1 - easeIO(seg(t, 58.1, 58.9))) * mf;

  const fullBuild = (col, row) => {
    const start = 57.1 + col * 0.16 + row * 0.09;
    return easeOut(seg(t, start, start + 0.42)) * mf;
  };
  const tokenOp = (col) => easeOut(seg(t, 57.3 + col * 0.14, 57.9 + col * 0.14)) * mf;
  const rowOp = (row) => easeOut(seg(t, 57.4 + row * 0.08, 58.0 + row * 0.08)) * mf;

  // One vertical pulse (60.0..61.8 s)
  const pu = seg(t, 60.0, 61.8);
  const pulseActive = pu > 0 && pu < 1;
  const pulseEnv = seg(pu, 0, 0.12) * (1 - seg(pu, 0.86, 1));
  const pulseRow = easeIO(pu) * (FULL_NY - 1);

  // One attention bundle (60.3..62.6 s)
  const attnAlpha = easeIO(seg(t, 60.2, 60.7)) * (1 - easeIO(seg(t, 62.3, 62.9))) * mf;
  const qwenLabelOpacity = easeIO(seg(t, 59.4, 60.2)) * mf;

  return {
    mergeProg,
    mergeOpacity,
    fullVisible: t >= 57.0,
    fullBuild,
    tokenOp,
    rowOp,
    pulseActive,
    pulseRow,
    pulseOpacity: pulseEnv * mf,
    attnAlpha,
    qwenLabelOpacity,
  };
}

/** Gentle dust motion. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.22) * 0.16 };
}
