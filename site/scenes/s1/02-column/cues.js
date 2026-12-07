// Timing and layout cues for S1-02 (one token, one column). Pure functions of t, in real seconds as played,
// from the storyboard (docs/storyboards/s1-02-column.md, "Visible per beat"). Kept apart from scene.js so
// the timing can be tested in Node without a canvas (tests/unit/s1-02-column-scene.test.mjs). Rules:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - check t at the top of every cue (a NaN that slips through draws a broken frame, not an error);
//   - layout data is frozen.
import { seg, easeIO, easeOut, lerp } from 'core';

export const TOKEN = 'sat';                // the spike's hot column token
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
/** Row 10 stands for layers 10 to 35; its ellipsis must stay visible. */
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const ELIDED_ROW = 10;
export const ELIDED_NOTE = 'layers 10 to 35';
/** The column's parent sits this far down so the rows centre on the origin (emb at y = -5.5, 36 at 5.5). */
export const WORLD_Y = -(NY - 1) / 2;
export const BAR_SEED = 2;
/** Share of bars that change a lot at each row (the rest drift a little). Row 10 stands for 26 layers. */
export const CHANGE_SHARE = Object.freeze([0, 0.2, 0.2, 0.2, 0.2, 0.22, 0.22, 0.2, 0.2, 0.2, 0.5, 0.2]);

/** The change card sits beside the column, in the column's frame (world x 2.4, z 0.4). */
export const CHANGE_X = 2.4;
export const CHANGE_Z = 0.4;
export const PLUS_X = 1.2;
/** The change card draws at this share of a cell's strength: a change, not a rewrite. */
export const CHANGE_STRENGTH = 0.5;

/**
 * The adds of beat 03, in order. Windows are [start, end] in real seconds:
 *   read   the cell below pulses (the layer reads it)
 *   carry  the row's cell settles to the pattern of the cell below (the stream arrives)
 *   form   the change card forms beside the column
 *   slide  the card slides in along the "+" glyph
 *   merge  the card fades into the cell and the cell's pattern becomes below + change
 */
export const ADDS = Object.freeze([
  { row: 5, read: [18.2, 19.4], carry: [18.6, 19.6], form: [19.0, 20.5], slide: [21.0, 23.0], merge: [22.1, 23.0] },
  { row: 6, read: [23.5, 24.2], carry: [23.6, 24.2], form: [23.6, 24.3], slide: [24.4, 25.5], merge: [24.95, 25.5] },
].map((a) => Object.freeze({ ...a, read: Object.freeze(a.read), carry: Object.freeze(a.carry), form: Object.freeze(a.form), slide: Object.freeze(a.slide), merge: Object.freeze(a.merge) })));

/** Rows 1 to 11 form one after another from ROW_START, ROW_STEP apart, each over ROW_RISE (row 11 done by 16.0). */
export const ROW_START = 9.4;
export const ROW_STEP = 0.57;
export const ROW_RISE = 0.9;
/** Beat 04: the pulse climbs from emb to 36 over this window, the stream line grows behind it. */
export const PULSE = Object.freeze([27.6, 33.0]);

/** Background dust: two layers at different depths and drift rates, for parallax. */
export const DUST = Object.freeze([
  Object.freeze({ count: 260, seed: 7, spread: Object.freeze([30, 22, 10]), z0: -12, size: 1, rot: 0.006, bob: 0.3 }),
  Object.freeze({ count: 90, seed: 11, spread: Object.freeze([20, 16, 6]), z0: -2, size: 0.7, rot: -0.011, bob: 0.18 }),
]);

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-02 cues: t must be a finite number, got ${String(t)}`);
}
function needRow(j) {
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-02 cues: row must be an integer 0..${NY - 1}, got ${String(j)}`);
}
function needAdds(adds) {
  if (!Array.isArray(adds)) throw new TypeError('s1-02 cues: adds must be an array');
  for (const ad of adds) needAdd(ad);
}
function needAdd(ad) {
  const win = (w) => Array.isArray(w) && w.length === 2 && w.every((x) => typeof x === 'number' && Number.isFinite(x)) && w[0] < w[1];
  if (!ad || typeof ad !== 'object' || !Number.isInteger(ad.row) || ad.row < 1 || ad.row >= NY
    || !['read', 'carry', 'form', 'slide', 'merge'].every((k) => win(ad[k]))) {
    throw new TypeError('s1-02 cues: an add needs row 1..' + (NY - 1) + ' and windows read, carry, form, slide, merge as [start, end]');
  }
}
const bump = (t, a, b) => Math.sin(Math.PI * seg(t, a, b));

/** Start time of row j's rise. Row 0 (the embedding) is there from the start. */
export function rowStart(j) {
  needRow(j);
  return j === 0 ? 0.3 : ROW_START + (j - 1) * ROW_STEP;
}

/** Rise-in of row j (0..1). The embedding forms first (0.3 to 1.5 s), the layers one at a time upward in beat 02. */
export function cellBuild(t, j) {
  needT(t); needRow(j);
  const a = rowStart(j);
  return easeOut(seg(t, a, a + (j === 0 ? 1.2 : ROW_RISE)));
}

/**
 * Flow glow of row j (0..1, sums clamped). Nothing moves up the column but this glow:
 *   beat 01  the embedding cell is lit and breathes, then settles as the layers form;
 *   beat 02  each row flashes as it forms and the row below pulses as it is read;
 *   beat 03  the read pulse, the carry and the merge flash of each add;
 *   beat 04  a pulse climbs emb to 36 and leaves every cell a little brighter.
 */
export function cellGlow(t, j, adds = ADDS) {
  needT(t); needRow(j); needAdds(adds);
  let g = 0;
  if (j === 0) {
    const on = easeOut(seg(t, 0.3, 1.8)) * (1 - easeIO(seg(t, 9.0, 10.6)));
    g += on * (0.5 + 0.08 * Math.sin(t * 1.6));
  }
  if (j >= 1) {
    const a = rowStart(j);
    g += 0.85 * seg(t, a, a + 0.45) * (1 - easeIO(seg(t, a + 0.55, a + 2.2)));
  }
  if (j + 1 < NY) {
    const a = rowStart(j + 1);
    g += 0.35 * bump(t, a - 0.35, a + 0.6);
  }
  for (const ad of adds) {
    if (j === ad.row - 1) g += 0.75 * bump(t, ad.read[0], ad.read[1]);
    if (j === ad.row) {
      g += 0.4 * bump(t, ad.carry[0], ad.carry[1] + 0.3);
      g += 0.9 * seg(t, ad.merge[0], ad.merge[1]) * (1 - easeIO(seg(t, ad.merge[1], ad.merge[1] + 1.2)));
    }
  }
  const on = easeIO(seg(t, PULSE[0] - 0.3, PULSE[0] + 0.2));
  if (on > 0) {
    const py = pulseRow(t);
    g += on * (Math.exp(-((j - py) ** 2) / 0.45) + 0.16 * seg(py, j, j + 1));
  }
  return Math.min(1, g);
}

/** Where the beat 04 pulse is, in rows (-0.6 before it starts, NY - 1 + 0.6 at the end, so it fully passes both ends). */
export function pulseRow(t) {
  needT(t);
  return lerp(-0.6, NY - 1 + 0.6, easeIO(seg(t, PULSE[0], PULSE[1])));
}

/**
 * How far row j's pattern is from the cell below toward its own (1 = its own pattern, 0 = the row below's).
 * Rows with an add drop to 0 over `carry` and come back to 1 over `merge`: the result is below + change.
 */
export function rowMix(t, j, adds = ADDS) {
  needT(t); needRow(j); needAdds(adds);
  let u = 1;
  for (const ad of adds) {
    if (ad.row !== j) continue;
    u = Math.min(u, 1 - easeIO(seg(t, ad.carry[0], ad.carry[1])) + easeIO(seg(t, ad.merge[0], ad.merge[1])));
  }
  return Math.min(1, u);
}

/** Brightness boost for the bars a change touched, while it merges (0..1). */
export function mergeFlash(t, ad) {
  needT(t); needAdd(ad);
  return seg(t, ad.merge[0], ad.merge[1]) * (1 - easeIO(seg(t, ad.merge[1], ad.merge[1] + 1.4)));
}

/**
 * The change card of one add: rise-in `build`, position x (CHANGE_X sliding to 0), z, and opacity scale
 * `alpha` (0..1, multiplied by CHANGE_STRENGTH in the scene); `plus` is the "+" glyph's opacity.
 */
export function changeCard(t, ad) {
  needT(t); needAdd(ad);
  const build = easeOut(seg(t, ad.form[0], ad.form[1]));
  const s = easeIO(seg(t, ad.slide[0], ad.slide[1]));
  const fade = 1 - easeIO(seg(t, ad.merge[0], ad.merge[1]));
  const sl = ad.slide[1] - ad.slide[0];
  const plus = easeOut(seg(t, ad.form[0] + 0.3 * (ad.form[1] - ad.form[0]), ad.form[1]))
    * (1 - easeIO(seg(t, ad.slide[0] + 0.35 * sl, ad.slide[0] + 0.7 * sl)));
  return {
    build,
    x: lerp(CHANGE_X, 0, s),
    z: lerp(CHANGE_Z, 0.05, s),
    bob: 0.04 * Math.sin(t * 2.2) * (1 - s),
    alpha: build * fade,
    plus,
  };
}

/** The embedding cell's barcode scrolls through a long strip (offset 0 to 0.75 of it) and comes to rest. */
export function embScroll(t) {
  needT(t);
  return 0.75 * easeIO(seg(t, 1.0, 8.6));
}

/** Beat 01 readout: "2,560 numbers", the illustrative value strip and its tag (2.0 to 3.5 s), gone as beat 02 starts. */
export function readoutOpacity(t) {
  needT(t);
  const out = 1 - easeIO(seg(t, 8.8, 9.6));
  return {
    count: easeOut(seg(t, 2.0, 2.9)) * out,
    values: easeOut(seg(t, 2.4, 3.3)) * out * 0.9,
    tag: easeOut(seg(t, 2.4, 3.5)) * out * 0.85,
  };
}

/** Token label "sat" under the embedding cell. */
export function tokenOpacity(t) {
  needT(t);
  return easeOut(seg(t, 0.6, 2.0));
}

/** Row labels appear as their rows do. */
export function rowLabelOpacity(t, j) {
  needT(t); needRow(j);
  return 0.9 * cellBuild(t, j);
}

/** The "layers 10 to 35" note beside the elided row, with that row. */
export function elidedNoteOpacity(t) {
  needT(t);
  const a = rowStart(ELIDED_ROW);
  return 0.75 * easeOut(seg(t, a + 0.3, a + 1.3));
}

/** Beat 04 stream line: opacity and how far up it has grown (in rows, follows the pulse, 0 to NY - 1). */
export function streamLine(t) {
  needT(t);
  const top = Math.max(0, Math.min(NY - 1, pulseRow(t)));
  return { alpha: easeOut(seg(t, PULSE[0] - 0.2, PULSE[0] + 0.6)), top };
}

/** The "residual stream" label at the top, once the line reaches it. */
export function streamLabelOpacity(t) {
  needT(t);
  return easeOut(seg(t, PULSE[1] - 0.4, PULSE[1] + 0.8));
}

/** Background dust drift of layer d: slow turn and bob. */
export function dustMotion(t, d) {
  needT(t);
  return { rotY: t * d.rot, y: Math.sin(t * 0.15 + d.seed) * d.bob };
}
