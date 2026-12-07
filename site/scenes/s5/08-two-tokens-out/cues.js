// S5-08 cues: pure deterministic choreography for "Two tokens out" (40 s, 5 beats).
// Matches docs/storyboards/s5-08-two-tokens-out.md beat-for-beat.
import { seg, easeIO, easeOut, clamp, lerp } from 'core';

export const PREFIX_TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the']);
export const NX = PREFIX_TOKENS.length; // 5 prefix columns at x = -4.4, -2.2, 0, +2.2, +4.4
export const NY = 5;                    // top 5 rows of the stack; row labels hidden
export const WORLD_Y = 1.65;
export const WORLD_SY = 0.80;           // row 0 at y = 1.65, top row 4 at y = 4.85, token labels at y = +0.89
export const GRID_SEED = 58;

export const SPACING_X = 2.2;
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X; // col 4 ("the") = +4.4, col 5 ("mat") = +6.6
export const rowY = (j) => WORLD_Y + j * WORLD_SY;
export const TOP_ROW_Y = rowY(NY - 1);  // 4.85
export const MTP_Y = TOP_ROW_Y + 0.92;  // 5.77
export const EMIT_Y = MTP_Y + 1.02;     // 6.79

// Beat 03 training pairs: [nextToken, twoAheadDraft] per column 0..4
export const TRAIN_PAIRS = Object.freeze([
  ['cat', 'sat'],
  ['sat', 'on'],
  ['on', 'the'],
  ['the', 'mat'],
  ['mat', '.'],
]);

export const DUST = Object.freeze({ count: 340, seed: 508, spread: [44, 24, 14], z0: -10, x0: 4 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-08 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master scene fade-out (39.0 to 40.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 39.0, 40.0));
}

/** Beat 05 grid shift/compression toward left edge so cache stack + drafter stand cleanly to its right. */
export function gridTransform(t) {
  needT(t);
  const u = easeIO(seg(t, 32.8, 34.4));
  return {
    x: lerp(0, -1.35, u),
    scaleX: lerp(1.0, 0.78, u),
    u,
  };
}

/** 5-column prefix builds swiftly in Beat 01 (1.2 to 3.0 s) and holds. */
export function cellBuild(t, col, row) {
  needT(t);
  const start = 1.2 + col * 0.22 + row * 0.14;
  return easeOut(seg(t, start, start + 0.42));
}

/** Column dimming: in Beats 01, 02, 04 earlier columns soften slightly; in Beat 03 all 5 are full; in Beat 05 muted. */
export function colDim(t, col) {
  needT(t);
  const inB3 = easeIO(seg(t, 14.6, 15.4)) * (1 - easeIO(seg(t, 23.4, 24.2)));
  const inB5 = easeIO(seg(t, 32.8, 34.0));
  if (inB5 > 0.01) {
    const base = col === NX - 1 ? 1 : 0.65;
    return lerp(base, 0.48, inB5);
  }
  if (col === NX - 1) return 1;
  return lerp(0.55, 1.0, inB3);
}

/** Token labels under the 5 prefix columns. */
export function tokenOpacity(t, col) {
  needT(t);
  return easeOut(seg(t, 1.2 + col * 0.18, 1.65 + col * 0.18)) * colDim(t, col) * masterFade(t);
}

/** Beat 01: column 4 emits "mat" (3.4..4.4 s), then column 5 ("mat") begins (4.8..6.0 s), rewinding at 6.4..7.0 s. */
export function beat1State(t) {
  needT(t);
  const mf = masterFade(t);
  const rewind = 1 - easeIO(seg(t, 6.4, 6.95));
  const emitProg = easeOut(seg(t, 3.4, 4.4));
  const emitOpacity = emitProg * rewind * mf;
  const col5Build = (row) => {
    const start = 4.8 + row * 0.18;
    return easeOut(seg(t, start, start + 0.36)) * rewind;
  };
  return {
    emitProg,
    emitOpacity,
    col5Build,
    col5TokenOpacity: easeOut(seg(t, 4.8, 5.3)) * rewind * mf,
  };
}

/** Beat 02: ONE slim MTP block ONLY above col 4 (7.4..8.8 s), col 4 emits "mat", MTP emits dimmer "." (9.2..12.4 s). */
export function beat2State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = 1 - easeIO(seg(t, 14.4, 15.0));
  // MTP block above col 4 stays across Beats 02, 03, 04 and exits at Beat 05
  const mtpIn = easeOut(seg(t, 7.4, 8.6));
  const mtpOut = 1 - easeIO(seg(t, 32.6, 33.4));
  const mtpOpacity = mtpIn * mtpOut * mf;

  const matEmit = easeOut(seg(t, 9.2, 10.2));
  const dotEmit = easeOut(seg(t, 10.2, 11.4));
  const qwenTagOpacity = easeIO(seg(t, 8.6, 9.3)) * leave * mf;
  const mtpLabelOpacity = easeIO(seg(t, 8.0, 8.8)) * (1 - easeIO(seg(t, 14.4, 15.0))) * mf;

  return {
    mtpOpacity,
    mtpLabelOpacity,
    matProg: matEmit,
    matOpacity: matEmit * leave * mf,
    dotProg: dotEmit,
    dotOpacity: dotEmit * leave * mf, // rendered visibly dimmer (0.45) in scene.js!
    qwenTagOpacity,
  };
}

/** Beat 03: ghost MTP blocks across every column (15.2..16.8 s), training loop two targets per col (17.2..22.4 s), "training" label. */
export function beat3State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = 1 - easeIO(seg(t, 23.4, 24.1));
  const trainLabelOpacity = easeIO(seg(t, 15.0, 15.7)) * leave * mf;
  const ghostBlockOpacity = (col) => {
    const start = 15.2 + col * 0.24;
    return easeOut(seg(t, start, start + 0.52)) * leave * mf;
  };
  const pairState = (col) => {
    const start = 17.2 + col * 0.78;
    const main = easeOut(seg(t, start, start + 0.48)) * leave * mf;
    const second = easeOut(seg(t, start + 0.24, start + 0.72)) * leave * mf;
    const pulse = seg(t, start, start + 0.22) * (1 - easeIO(seg(t, start + 0.45, start + 1.0)));
    return { main, second, pulse };
  };
  return {
    visible: seg(t, 14.8, 24.2) > 0 && leave > 0.005,
    trainLabelOpacity,
    ghostBlockOpacity,
    pairState,
  };
}

/** Beat 04: "writing" label, accepted draft check (25.2..29.6 s) + rejected draft replay (29.8..32.5 s). */
export function beat4State(t) {
  needT(t);
  const mf = masterFade(t);
  const enter = easeIO(seg(t, 24.0, 24.6));
  const leave = 1 - easeIO(seg(t, 32.5, 33.2));
  const active = enter * leave;

  // Column 5 ("mat") builds at 25.2..26.6 s and stays through 32.5 s
  const col5Build = (row) => {
    const start = 25.2 + row * 0.18;
    return easeOut(seg(t, start, start + 0.36)) * leave;
  };
  const col5TokenOpacity = easeOut(seg(t, 25.2, 25.7)) * leave * mf;

  // Accepted phase (26.6..29.6 s)
  const acceptSolid = easeIO(seg(t, 26.8, 27.6)) * (1 - easeIO(seg(t, 29.6, 29.95)));
  const tickOpacity = easeIO(seg(t, 27.0, 27.6)) * (1 - easeIO(seg(t, 29.55, 29.9))) * leave * mf;

  // Rejected replay phase (29.8..32.5 s)
  const rejectProg = easeOut(seg(t, 29.9, 30.5));
  const rejectActive = easeIO(seg(t, 29.8, 30.1)) * leave;
  const crossOpacity = rejectProg * leave * mf;
  const replaceProg = easeOut(seg(t, 30.5, 31.3));
  const replaceOpacity = replaceProg * leave * mf;

  // Draft "." opacity: 0.46 when draft -> 1.0 when accepted -> 0.48 when crossed out (still crisp under danger cross in light mode!)
  const dotBaseAlpha = lerp(0.46, 1.0, acceptSolid) * lerp(1.0, 0.92, rejectActive);

  const illusTagOpacity = easeIO(seg(t, 25.3, 25.9)) * leave * mf;
  const writingLabelOpacity = enter * leave * mf;

  return {
    visible: active > 0.005,
    writingLabelOpacity,
    matOpacity: active * mf,
    dotOpacity: active * dotBaseAlpha * mf,
    dotFrameOpacity: active * (1 - 0.85 * acceptSolid) * mf,
    col5Build,
    col5TokenOpacity,
    tickOpacity,
    crossProg: rejectProg,
    crossOpacity,
    replaceProg,
    replaceOpacity,
    illusTagOpacity,
  };
}

/** Beat 05: separate 4-layer drafter + cache stack + read arrows FROM cache INTO drafter + Gemma 4 label. */
export function beat5State(t) {
  needT(t);
  const mf = masterFade(t);
  const cacheIn = easeOut(seg(t, 33.4, 34.8));
  const drafterCellIn = (layerIdx) => {
    const start = 33.8 + layerIdx * 0.30;
    return easeOut(seg(t, start, start + 0.55));
  };
  const arrowProg = (layerIdx) => {
    const start = 35.6 + layerIdx * 0.28;
    return easeIO(seg(t, start, start + 0.85));
  };
  // Travelling read packets strictly FROM cache (u=0) INTO drafter (u=1)
  const packetU = (layerIdx) => {
    const start = 35.8 + layerIdx * 0.25;
    if (t < start) return -1;
    return ((t - start) * 0.72) % 1;
  };
  const drafterLabelOpacity = easeIO(seg(t, 34.4, 35.2)) * mf;
  const readsLabelOpacity = easeIO(seg(t, 36.2, 36.9)) * mf;
  const gemmaLabelOpacity = easeIO(seg(t, 37.1, 37.8)) * mf;

  return {
    visible: cacheIn > 0.005,
    cacheOpacity: cacheIn * mf,
    drafterCellIn,
    arrowProg,
    packetU,
    drafterLabelOpacity,
    readsLabelOpacity,
    gemmaLabelOpacity,
    mf,
  };
}

/** Combined cell glow for the 5 prefix columns. */
export function cellGlow(t, col, row) {
  needT(t);
  let g = 0;
  // Beat 01 emission glow on col 4 top
  if (col === NX - 1 && row === NY - 1) {
    const b1 = seg(t, 3.2, 3.6) * (1 - easeIO(seg(t, 4.4, 5.2)));
    const b2 = seg(t, 9.0, 9.5) * (1 - easeIO(seg(t, 11.4, 12.6)));
    g = Math.max(g, b1 * 0.85, b2 * 0.75);
  }
  // Beat 03 training scan glow across each column's top cell
  if (row === NY - 1) {
    const b3 = beat3State(t);
    if (b3.visible) {
      g = Math.max(g, b3.pairState(col).pulse * 0.85);
    }
  }
  return clamp(g, 0, 1);
}

/** Gentle dust drift. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.23) * 0.16 };
}
