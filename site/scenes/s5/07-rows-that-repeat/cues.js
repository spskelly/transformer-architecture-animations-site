// S5-07 cues: pure deterministic choreography for "Rows that repeat" (54 s, 6 beats).
// Matches docs/storyboards/s5-07-rows-that-repeat.md beat-for-beat.
import { seg, easeIO, easeOut, clamp, lerp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;
export const FOCUS_COL = 3; // "on" at world x = -2.2

export const WORLD_X = -2.2;
export const WORLD_Y = -2.05;
export const WORLD_SCALE = 0.66;
export const GRID_SEED = 57;

// Series 1 labels (Beat 01) vs 32-layer SenseNova-Loop-9B mapping (Beats 02..06)
export const S1_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const LOOP_ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '4', 3: '5', 4: '6', 5: '…', 6: '26', 7: '27', 8: '28', 9: '29', 10: '31', 11: '32',
});

// Band spans rows 3..8 (standing for layers 5..28, NEVER 1..4 or 29..32)
export const BAND_BOT = 3;
export const BAND_TOP = 8;
export const SPLIT_ROW = 5;

export const colWorldX = (i) => WORLD_X + (i - (NX - 1) / 2) * 2.2 * WORLD_SCALE;
export const rowWorldY = (j) => WORLD_Y + j * WORLD_SCALE;

export const DUST = Object.freeze({ count: 360, seed: 507, spread: [44, 24, 14], z0: -10, x0: 0 });

// Cache strip constants (Beat 05)
export const CACHE_BASE_SLOTS = 8;
export const CACHE_TOTAL_SLOTS = 14;
export const CACHE_EXTRA_SLOTS = 6;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s5-07 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (53.0 to 54.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 53.0, 54.0));
}

/** Beat 01: column 3 builds upward row by row (1.2 to 4.4 s); other columns rise softly beside it. */
export function cellBuild(t, col, row) {
  needT(t);
  if (col === FOCUS_COL) {
    const start = 1.2 + row * 0.24;
    return easeOut(seg(t, start, start + 0.56));
  }
  const dist = Math.abs(col - FOCUS_COL);
  const start = 0.8 + dist * 0.16 + row * 0.14;
  return easeOut(seg(t, start, start + 0.55));
}

/** Other columns dim from Beat 01 onward and fade further when camera focuses on Column 3. */
export function colDim(t, col) {
  needT(t);
  if (col === FOCUS_COL) return 1;
  const focus = easeIO(seg(t, 9.0, 10.2));
  const inCache = easeIO(seg(t, 35.6, 36.8)) * (1 - easeIO(seg(t, 44.4, 45.2)));
  // Hide right-side dimmed columns completely in Beat 05 so cache strips sit on clean space
  const base = lerp(0.24, 0.08, focus);
  return base * (1 - inCache);
}

/** Token labels below columns. */
export function tokenOpacity(t, col) {
  needT(t);
  const mf = masterFade(t);
  if (col === FOCUS_COL) return easeOut(seg(t, 1.0, 1.6)) * mf;
  return easeOut(seg(t, 1.0, 1.8)) * colDim(t, col) * 0.85 * mf;
}

/** Series 1 left-edge row labels (Beat 01 only). */
export function s1RowLabelOpacity(t, row) {
  needT(t);
  const appear = easeOut(seg(t, 1.1 + row * 0.12, 1.6 + row * 0.12));
  const fadeOut = 1 - easeIO(seg(t, 9.1, 9.8));
  return appear * fadeOut * masterFade(t);
}

/** SenseNova-Loop-9B per-row labels next to Column 3 (Beats 02..06). */
export function loopRowLabelOpacity(t, row) {
  needT(t);
  const appear = easeIO(seg(t, 9.5, 10.3));
  const inBeat6 = easeIO(seg(t, 45.0, 46.0));
  const dimBeat6 = row === SPLIT_ROW ? 1 : (1 - 0.55 * inBeat6);
  return appear * dimBeat6 * masterFade(t);
}

/** Non-focus column visibility multiplier applied to ALL cell parts (fixes light-theme edgeDim=0). */
export function otherColOpacity(t) {
  needT(t);
  const focus = easeIO(seg(t, 9.0, 10.2));
  const inCache = easeIO(seg(t, 35.6, 36.8)) * (1 - easeIO(seg(t, 44.4, 45.2)));
  return lerp(0.24, 0.09, focus) * (1 - inCache);
}

/** Persistent muted tag opacity: "illustrative: 32 stored layers, drawn as a few rows" (Beats 02..06). */
export function persistentTagOpacity(t) {
  needT(t);
  return easeIO(seg(t, 9.8, 10.6)) * masterFade(t);
}

/** Beat 01: single vertical pulse climbing Column 3 (4.8 to 8.0 s) and "36 executions" counter. */
export function beat1State(t) {
  needT(t);
  const u = seg(t, 4.8, 8.0);
  const active = u > 0 && u < 1;
  const env = seg(u, 0, 0.08) * (1 - seg(u, 0.90, 1));
  const rowPos = easeIO(u) * (NY - 1);
  const counterAppear = easeIO(seg(t, 7.6, 8.2));
  const counterFade = 1 - easeIO(seg(t, 9.0, 9.5));
  return {
    pulseActive: active,
    pulseRow: rowPos,
    pulseOpacity: env * masterFade(t),
    counterOpacity: counterAppear * counterFade * masterFade(t),
  };
}

/** Beat 02..06: loop band bracket (10.0..12.0 s), return arrow (12.4..14.4 s), "x2" tag (14.6 s), "once" labels. */
export function bandState(t) {
  needT(t);
  const mf = masterFade(t);
  const bracketProg = easeIO(seg(t, 10.0, 12.0));
  const arrowProg = easeIO(seg(t, 12.4, 14.4));
  const x2Opacity = easeIO(seg(t, 14.4, 15.0)) * mf;
  const onceOpacity = easeIO(seg(t, 14.8, 15.6)) * (1 - easeIO(seg(t, 26.8, 27.5))) * mf;
  // Slightly soften bracket/arrow during Beat 06 split so the split ghost copies take focus
  const b6Dim = 1 - 0.55 * easeIO(seg(t, 45.2, 46.2));
  return {
    bracketProg,
    bracketOpacity: clamp(bracketProg, 0, 1) * b6Dim * mf,
    arrowProg,
    arrowOpacity: clamp(arrowProg, 0, 1) * b6Dim * mf,
    x2Opacity: x2Opacity * b6Dim,
    onceOpacity,
  };
}

/** Beat 03: 56-execution 2-pass climb (19.0..25.0 s) + live formula readout + attributed model card label. */
export function beat3State(t) {
  needT(t);
  const mf = masterFade(t);
  // 5-phase motion:
  //   P1 (19.0..19.7): rows 1..2 (layers 1..4)
  //   P2 (19.7..21.5): band pass 1 (rows 3..8, layers 5..28)
  //   P3 (21.5..22.5): return along arrow curve (rows 8 -> 3)
  //   P4 (22.5..24.3): band pass 2 (rows 3..8, layers 5..28 second time)
  //   P5 (24.3..25.0): rows 9..11 (layers 29..32)
  let active = false;
  let onReturn = false;
  let returnU = 0;
  let rowPos = 1;
  let pass2Active = false;
  let stageIdx = -1; // 0: "4", 1: "4 + 24 = 28", 2: "4 + 24 x 2 = 52", 3: "4 + 24 x 2 + 4 = 56 executions"

  if (t >= 19.0 && t <= 25.2) {
    active = true;
    if (t < 19.7) {
      rowPos = lerp(1, 2.5, easeIO(seg(t, 19.0, 19.7)));
      stageIdx = 0;
    } else if (t < 21.5) {
      rowPos = lerp(BAND_BOT, BAND_TOP, easeIO(seg(t, 19.7, 21.5)));
      stageIdx = t > 20.4 ? 1 : 0;
    } else if (t < 22.5) {
      onReturn = true;
      returnU = easeIO(seg(t, 21.5, 22.5));
      rowPos = lerp(BAND_TOP, BAND_BOT, returnU);
      stageIdx = 1;
    } else if (t < 24.3) {
      pass2Active = true;
      rowPos = lerp(BAND_BOT, BAND_TOP, easeIO(seg(t, 22.5, 24.3)));
      stageIdx = t > 23.2 ? 2 : 1;
    } else {
      rowPos = lerp(BAND_TOP + 1, NY - 1, easeIO(seg(t, 24.3, 25.0)));
      stageIdx = 3;
    }
  } else if (t > 25.2 && t < 27.1) {
    stageIdx = 3;
  }

  const pulseEnv = seg(t, 19.0, 19.25) * (1 - seg(t, 24.85, 25.2));
  const readoutOpacity = easeIO(seg(t, 19.1, 19.7)) * (1 - easeIO(seg(t, 26.5, 27.1))) * mf;
  const modelCardOpacity = easeIO(seg(t, 25.4, 26.0)) * (1 - easeIO(seg(t, 26.6, 27.1))) * mf;

  return {
    active: active && pulseEnv > 0.005,
    onReturn,
    returnU,
    rowPos,
    pass2Active,
    pulseOpacity: pulseEnv * mf,
    stageIdx,
    readoutOpacity,
    modelCardOpacity,
  };
}

/** Beat 04: slow replay of single clean return arrow at the join (27.6..32.0 s) + "nothing else enters" (31.8 s). */
export function beat4State(t) {
  needT(t);
  const mf = masterFade(t);
  const u = seg(t, 27.6, 32.0);
  const active = u > 0 && u < 1;
  const env = seg(u, 0, 0.08) * (1 - seg(u, 0.90, 1));
  const inBeat = easeIO(seg(t, 27.2, 27.8)) * (1 - easeIO(seg(t, 35.2, 35.9)));
  const labelOpacity = easeIO(seg(t, 31.6, 32.3)) * (1 - easeIO(seg(t, 35.2, 35.9))) * mf;
  // Secondary gentle loop pulse after label appears so the beat stays alive cleanly
  const u2 = seg(t, 32.6, 35.2);
  const active2 = u2 > 0 && u2 < 1;
  const env2 = seg(u2, 0, 0.12) * (1 - seg(u2, 0.85, 1)) * 0.7;
  return {
    inBeat,
    returnU: active ? easeIO(u) : easeIO(u2),
    pulseActive: active || active2,
    pulseOpacity: (active ? env : env2) * mf,
    labelOpacity,
  };
}

/** Beat 05: doubled cache strip (8 muted slots -> 32 KB, then 14 slots with 6 attention extra -> 56 KB). */
export function beat5State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = 1 - easeIO(seg(t, 44.2, 44.9));
  const strip8Grow = easeOut(seg(t, 37.6, 39.6));
  const read8Opacity = easeIO(seg(t, 39.0, 39.6)) * leave * mf;
  const strip14BaseGrow = easeOut(seg(t, 39.6, 40.4));
  const strip14ExtraGrow = easeOut(seg(t, 40.0, 42.0));
  const read14Opacity = easeIO(seg(t, 41.4, 42.1)) * leave * mf;
  const illusTagOpacity = easeIO(seg(t, 40.0, 40.7)) * leave * mf;
  return {
    visible: strip8Grow * leave > 0.005,
    leave: leave * mf,
    strip8Grow,
    read8Opacity,
    strip14BaseGrow,
    strip14ExtraGrow,
    read14Opacity,
    illusTagOpacity,
  };
}

/** Beat 06: one band row splits into two ghost copies sharing one muted weight block (45.2..49.0 s, hold to 53.0 s). */
export function beat6State(t) {
  needT(t);
  const mf = masterFade(t);
  const split = easeIO(seg(t, 45.2, 48.6));
  const weightIn = easeIO(seg(t, 46.2, 48.0));
  const linesIn = easeIO(seg(t, 47.0, 48.8));
  return {
    visible: split > 0.005,
    split,
    opacity: split * mf,
    weightOpacity: weightIn * mf,
    linesOpacity: linesIn * mf,
  };
}

/** Combined cell glow for Column 3 across Beat 01, Beat 03, Beat 04, and Beat 06. */
export function cellGlow(t, col, row) {
  needT(t);
  if (col !== FOCUS_COL) return 0;
  let g = 0;

  // Beat 01 pulse
  const b1 = beat1State(t);
  if (b1.pulseActive) {
    const d = Math.abs(b1.pulseRow - row);
    if (d < 1.3) g = Math.max(g, (1 - d / 1.3) * b1.pulseOpacity);
  }

  // Beat 02 subtle highlight on band rows as bracket draws
  const b2Hi = easeIO(seg(t, 10.6, 12.2)) * (1 - easeIO(seg(t, 17.5, 18.4)));
  if (row >= BAND_BOT && row <= BAND_TOP) {
    g = Math.max(g, 0.24 * b2Hi);
  }

  // Beat 03 2-pass climb
  const b3 = beat3State(t);
  if (b3.active && !b3.onReturn) {
    const d = Math.abs(b3.rowPos - row);
    if (d < 1.3) g = Math.max(g, (1 - d / 1.3) * b3.pulseOpacity * (b3.pass2Active ? 1.0 : 0.85));
  }
  if (b3.pass2Active && row >= BAND_BOT && row <= BAND_TOP) {
    g = Math.max(g, 0.28);
  }

  // Beat 04 top/bottom join highlight
  const b4 = beat4State(t);
  if (b4.inBeat > 0.01 && (row === BAND_BOT || row === BAND_TOP)) {
    g = Math.max(g, 0.45 * b4.inBeat);
  }

  // Beat 06 highlighted split row
  const b6 = beat6State(t);
  if (b6.visible && row === SPLIT_ROW) {
    g = Math.max(g, 0.72 * b6.split);
  }

  return clamp(g, 0, 1);
}

/** Gentle dust motion (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.22) * 0.16 };
}
