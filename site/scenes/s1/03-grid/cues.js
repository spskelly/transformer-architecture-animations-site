// Timing and layout cues for S1-03 (the grid). Pure functions of t, in real seconds as played.
// Every value is the approved spike's (reference/spike-scene3.html), whose times were authored in a
// 16 s frame and played at SCALE 2: a spike time of 5.2 is 10.4 here. Kept apart from scene.js so
// the timing can be tested in Node without a canvas (tests/unit/s1-03-scene.test.mjs).
import { seg, easeIO, easeOut } from 'core';

/** Spike playback stretch. Passed to createAttentionBundle as timeScale so its flashes last as long as the played spike's. */
export const SCALE = 2;

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
/** Rows with a label. Row 10 stands for layers 10 to 35; its ellipsis must stay visible. */
export const ROW_LABELS = Object.freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
export const HOT = 2;                      // "sat": the column that climbs on its own in beat 2
/** The grid's parent sits this far down so the grid is centred on the origin (rows -5.5 to 5.5). */
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = 0;

/** Attention bundles. Times in real seconds; strength scales the bundle's alpha. */
export const BUNDLES = Object.freeze([
  // beat 3: "mat" at layer 7 reaches every earlier token
  { layer: 7, src: 5, targets: [4, 3, 2, 1, 0], t0: 20.4, dur: 2.2, stagger: 0.44, fadeIn: [20.4, 21.2], strength: 1 },
  // beat 4: two more, at layer 3 and in the elided band
  { layer: 3, src: 4, targets: [3, 2, 1, 0], t0: 26.6, dur: 2.0, stagger: 0.4, fadeIn: [26.4, 27.4], strength: 0.75 },
  { layer: 10, src: 6, targets: [5, 4, 3, 2, 1, 0], t0: 27.0, dur: 2.2, stagger: 0.32, fadeIn: [26.8, 27.8], strength: 0.75 },
].map((b) => Object.freeze({ ...b, targets: Object.freeze(b.targets), fadeIn: Object.freeze(b.fadeIn) })));

/** The blocked arc from "mat" to "." (the future): drawn and faded in over [t0, t0 + dur], out over fadeOut. */
export const BLOCKED = Object.freeze({ layer: 7, src: 5, t0: 23.4, dur: 1.2, fadeOut: Object.freeze([25.8, 26.4]) });

const DIM_FLOOR = 0.32;                    // out-of-focus columns in beat 2 (spike: 1 - 0.68)
const LOOP = 4.4;                          // beat 4 pulse period
const LOOP_OFFSET = 0.64;                  // phase offset per column

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-03 cues: t must be a finite number, got ${String(t)}`);
}

/** Rise-in of cell (i, j): row by row, then column by column, 1.4 s each, from 1.2 s. */
export function cellBuild(t, i, j) {
  needT(t);
  const a = 1.2 + j * 0.56 + i * 0.16;
  return easeOut(seg(t, a, a + 1.4));
}

/** How far beat 2's dimming has gone (0 = none, 1 = full). */
function dimAmount(t) {
  return easeIO(seg(t, 10.0, 11.4)) * (1 - easeIO(seg(t, 18.6, 20.0)));
}

/** Visibility of column i: 1, except the other columns drop to 32% while column 2 climbs. */
export function columnDim(t, i) {
  needT(t);
  return i === HOT ? 1 : 1 - (1 - DIM_FLOOR) * dimAmount(t);
}

/**
 * Flow-colour glow of cell (i, j). Beat 2: one pulse climbs column 2 from the embedding (10.4 s) to
 * layer 36 (17.6 s), leaving a faint trail. Beat 4: a pulse climbs every column on a 4.4 s loop.
 * The sum can pass 1; the grid clamps it, as the spike's min(1, glow + amb) did.
 */
export function cellGlow(t, i, j) {
  needT(t);
  let g = 0;
  if (i === HOT) {
    const on = easeIO(seg(t, 10.0, 10.8)) * (1 - easeIO(seg(t, 18.6, 19.8)));
    if (on > 0) {
      const py = (NY - 1) * easeIO(seg(t, 10.4, 17.6));
      g += on * (Math.exp(-((j - py) ** 2) / 0.7) + (j < py ? 0.22 : 0));
    }
  }
  const loop = easeIO(seg(t, 26.0, 27.6));
  if (loop > 0) {
    const ph = (((t - 26.6 + i * LOOP_OFFSET) % LOOP) + LOOP) % LOOP;
    const py = (ph / LOOP) * (NY + 1) - 1;
    g += loop * 0.9 * Math.exp(-((j - py) ** 2) / 0.6);
  }
  return Math.min(1, g);
}

/** Token label under column i: fades in early (0.6 to 2.2 s), then follows the column's dimming. */
export function tokenOpacity(t, i) {
  needT(t);
  return easeOut(seg(t, 0.6, 2.2)) * columnDim(t, i);
}

/** Row labels, all together (1.0 to 2.8 s), at 90%. */
export function rowLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, 1.0, 2.8)) * 0.9;
}

/** Alpha of the blocked arc and its cross. */
export function blockedAlpha(t) {
  needT(t);
  return seg(t, BLOCKED.t0, BLOCKED.t0 + BLOCKED.dur) * (1 - seg(t, BLOCKED.fadeOut[0], BLOCKED.fadeOut[1]));
}

/** Alpha of bundle b at real time t. */
export function bundleAlpha(b, t) {
  needT(t);
  return b.strength * seg(t, b.fadeIn[0], b.fadeIn[1]);
}

/**
 * createAttentionBundle timing options for bundle b, in real seconds. core/paths.js decays the arrival
 * and source flashes at rates the spike applied to its authored 16 s clock; timeScale SCALE slows them
 * so the flashes last as long as the approved, doubled spike's (NEEDS-CORE 2, resolved in Task 14).
 */
export function bundleOptions(b) {
  return { t0: b.t0, dur: b.dur, stagger: b.stagger, timeScale: SCALE, alpha: (t) => bundleAlpha(b, t) };
}

/** Background dust drift: slow turn and bob (spike: 0.012 rad and 0.3 rad per authored second). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
