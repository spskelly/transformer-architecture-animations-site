// Timing and layout cues for S1-08 (reading the output). Pure functions of t, in real seconds as played; no
// clocks, no Math.random, no state kept between calls. Kept apart from scene.js so the timing can be tested
// in Node (tests/unit/s1-08-reading-output-scene.test.mjs). Times follow the storyboard's "Visible per beat".
//
// Coordinates: world units throughout. The scene shifts the grid group by (GRID_X, WORLD_Y) so the last
// prompt column (column 4) stands at x = 0 and its top cell (layer 36) at (0, 5.5, 0), as the storyboard says.
import { seg, easeIO, easeOut, clamp, lerp, linearScale } from 'core';

const freeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) freeze(v);
  return Object.freeze(o);
};

// ---------- grid ----------

export const TOKENS = freeze(['The', 'cat', 'sat', 'on', 'the', 'mat']);
export const NX = TOKENS.length;           // 6 column slots: the prompt and one new column
export const PROMPT = 5;                   // "The cat sat on the"
export const LAST = 4;                     // the last prompt column: the only one read
export const NEW = 5;                      // the column the chosen token becomes
export const NY = 12;                      // embedding, layers 1 to 9, the elided layers, layer 36
export const TOP = NY - 1;
/** Row 10 stands for layers 10 to 35; its ellipsis keeps the stack reading as 36 layers (labels 1 to 36). */
export const ROW_LABELS = freeze({ 0: 'emb', 1: '1', 2: '2', 3: '3', 10: '…', 11: '36' });
const SPACING_X = 2.2;                     // gridLayout default
/** Grid group offset: gridLayout centres the columns; this puts column LAST at x = 0. */
export const GRID_X = -(LAST - (NX - 1) / 2) * SPACING_X;
/** The grid group sits this far down so the rows run -5.5 to 5.5. */
export const WORLD_Y = -(NY - 1) / 2;
export const GRID_SEED = 10;
/** New-column build: rows 0 to NEW_ROWS - 1 rise one after another as the chosen token lands. */
export const NEW_BUILD = freeze({ start: 32.6, step: 0.42, rise: 0.5, rows: 5 });

// ---------- objects above and beside the grid (world) ----------

/** lm_head slab: wide and thin, spanning the score strip, not the cell. */
export const SLAB = freeze({ x: 0, y: 6.6, w: 16.6, h: 0.26 });
/** Score strip: N drawn bars standing for about 152,000 scores (drawn compressed, heights illustrative). */
export const STRIP = freeze({ y: 7.6, x0: -8, x1: 8, n: 320, barW: 0.032, low: [0.05, 0.3], seed: 1010 });
const PITCH = (STRIP.x1 - STRIP.x0) / STRIP.n;
/** A few mid-height bars elsewhere in the strip ("a few stand out"). */
export const STANDOUTS = freeze([{ x: -5.3, h: 0.6 }, { x: -2.1, h: 0.72 }, { x: 6.8, h: 0.55 }]);
/** Compression break marks on the strip baseline (clear of every tall bar). */
export const BREAKS = freeze([-6.6, -3.6, -0.4, 6.2]);

/**
 * Candidate tokens (illustrative): their bar in the strip (stripX, score height), their probability (p, of 1;
 * `rest` is every other token's share), and the candidate bar row at y = 3, z = 3, right of the grid.
 */
export const CAND = freeze({
  tokens: ['mat', 'floor', 'bed', 'sofa', 'rug'],
  stripX: [3.6, 1.9, 5.1, 2.7, 4.4],
  score: [1.4, 1.24, 1.14, 1.06, 1.0],   // tuned from [2.0 .. 1.36]: the tallest cleared the frame top at 26.7 s
  p: [0.38, 0.18, 0.12, 0.09, 0.07],
  rest: 0.16,
  x0: 4.6, pitch: 1.2, w: 0.7, y: 3, z: 3, hTot: 2.6, tallW: 0.07, gap: 0.06,
  stackX: 10.7, stackW: 0.6,
  fly: [27.6, 28.4], flyStagger: 0.1, resize: [28.8, 29.5], slide: [29.0, 29.5], slideStagger: 0.05, restFill: [29.5, 29.9],
  choose: 30.0,
});
const PROB = linearScale({ min: 0, max: 1, size: CAND.hTot });

/** Chosen-token chip: forms over the "mat" bar, travels to the bottom (embedding row) of column NEW. */
export const CHIP = freeze({ form: [30.0, 30.5], move: [30.5, 32.5], fade: [32.5, 33.1], z: 3.25, landZ: 0.4 });

export const FAN = freeze({ n: 48, t0: 11.4, t1: 13.5, draw: 0.7, spread: 0.78, period: 1.6, packets: [12.0, 18.6] });
export const PULSE = freeze({ t0: 1.2, t1: 5.0 });
export const READ_HERE = freeze({ x: 1.2, arm: 0.22, half: 0.36, labelX: 1.65 });

export const TEXT = freeze({
  slab: 'lm_head (unembedding)',
  strip: 'about 152,000 scores (drawn compressed)',
  readHere: 'read here',
  illustrative: 'illustrative',
  total: 'shared total',
  rest: 'all other tokens',
});

/** Label heights in world units; nothing under 0.34 (about 12 px at 1280 x 720 from the final camera). */
// Heights raised 2026-10-20 (review): at the beat holds every scene label must project to at least a 12 px font
// at 1280x720 (tests/unit/s1-08-reading-output-scene.test.mjs, "pixel size"). 0.38 gave 7 to 9 px at the old 36 s key.
export const TEXT_H = Object.freeze({ slab: 0.5, strip: 0.5, readHere: 0.46, cand: 0.6, tag: 0.56, total: 0.56, rest: 0.56, chip: 0.64 });
/** Background dust: count, seed and spread only. Colour, opacity, size and blending come from materials.points(). */
export const DUST = freeze({ count: 560, seed: 10, spread: [66, 38, 22], x0: 0, y0: 2.5, z0: -16 });

// ---------- checks ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s1-08 cues: t must be a finite number, got ${String(t)}`);
}
function needCol(i) {
  if (!Number.isInteger(i) || i < 0 || i >= NX) throw new RangeError(`s1-08 cues: column must be an integer 0..${NX - 1}, got ${String(i)}`);
}
function needCell(i, j) {
  needCol(i);
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-08 cues: row must be an integer 0..${NY - 1}, got ${String(j)}`);
}
function needIndex(k, n, what) {
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new RangeError(`s1-08 cues: ${what} must be an integer 0..${n - 1}, got ${String(k)}`);
}

/** A flash over u in 0..1: quick rise to 1 by u = 0.15, eased fall to 0 at u = 1, exactly 0 outside. */
function bump(u) {
  if (u <= 0 || u >= 1) return 0;
  return u < 0.15 ? easeOut(u / 0.15) : 1 - easeIO((u - 0.15) / 0.85);
}
const frac = (x) => x - Math.floor(x);

// ---------- layout ----------

/** World x of column i (column LAST at 0). */
export function colX(i) {
  needCol(i);
  return (i - LAST) * SPACING_X;
}
/** World y of row j (the embedding row at -5.5, layer 36 at 5.5). */
export function rowY(j) {
  if (!Number.isInteger(j) || j < 0 || j >= NY) throw new RangeError(`s1-08 cues: row must be an integer 0..${NY - 1}, got ${String(j)}`);
  return j + WORLD_Y;
}

/** Strip slot of world x (clamped to the strip), and the centre x of slot k. */
export function barIndex(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError(`s1-08 cues: x must be a finite number, got ${String(x)}`);
  return Math.min(STRIP.n - 1, Math.max(0, Math.floor((x - STRIP.x0) / PITCH)));
}
export function barX(k) {
  needIndex(k, STRIP.n, 'strip slot');
  return STRIP.x0 + (k + 0.5) * PITCH;
}

/** Strip slots of the five candidates and of the standouts. */
export const CAND_SLOTS = freeze(CAND.stripX.map(barIndex));
export const STANDOUT_SLOTS = freeze(STANDOUTS.map((s) => barIndex(s.x)));

/**
 * Bar heights of the strip, from the seeded rng factory (ctx.rng in the scene): most bars low, the
 * standouts mid-height, the candidate slots at their score. Illustrative, not data.
 */
export function stripHeights(rngFactory) {
  if (typeof rngFactory !== 'function') throw new TypeError('s1-08 cues: stripHeights needs the seeded rng factory');
  const r = rngFactory(STRIP.seed);
  if (typeof r !== 'function') throw new TypeError('s1-08 cues: the rng factory must return a function');
  const h = new Array(STRIP.n);
  for (let k = 0; k < STRIP.n; k++) {
    const v = r();
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1) throw new RangeError(`s1-08 cues: rng gave ${String(v)}, expected [0, 1)`);
    h[k] = STRIP.low[0] + (STRIP.low[1] - STRIP.low[0]) * v * v * v;   // cubed: most scores sit near the floor
  }
  STANDOUTS.forEach((s, q) => { h[STANDOUT_SLOTS[q]] = s.h; });
  CAND.score.forEach((s, q) => { h[CAND_SLOTS[q]] = s; });
  return Object.freeze(h);
}

/** Candidate bar k's centre x in the candidate row, and its probability height. */
export function candX(k) {
  needIndex(k, CAND.tokens.length, 'candidate');
  return CAND.x0 + k * CAND.pitch;
}
export function probHeight(k) {
  needIndex(k, CAND.tokens.length, 'candidate');
  return PROB(CAND.p[k]);
}
/** Sum of the stacked probability heights below candidate k (mat at the bottom). */
export function stackBase(k) {
  needIndex(k, CAND.tokens.length + 1, 'stack slot');
  let s = 0;
  for (let q = 0; q < k; q++) s += CAND.p[q];
  return PROB(s);
}

// ---------- grid cues ----------

/** Time cell (i, j) starts rising: the prompt early in beat 1, the new column when the chip lands. */
export function rowStart(i, j) {
  needCell(i, j);
  if (i < PROMPT) return 0.15 + j * 0.06 + i * 0.04;
  return NEW_BUILD.start + j * NEW_BUILD.step;
}

export function cellBuild(t, i, j) {
  needT(t);
  needCell(i, j);
  if (i === NEW && j >= NEW_BUILD.rows) return 0;    // only a few rows of the new column build here
  const s = rowStart(i, j);
  return easeOut(seg(t, s, s + (i < PROMPT ? 0.6 : NEW_BUILD.rise)));
}

/** Columns 0 to 3 mute as the pulse climbs and stay muted; column 4 eases a little so its top cell stands out. */
export function columnDim(t, i) {
  needT(t);
  needCol(i);
  if (i < LAST) return 1 - 0.62 * easeIO(seg(t, 3.0, 5.0));
  if (i === LAST) return 1 - 0.3 * easeIO(seg(t, 3.6, 5.2));
  return 1;
}

/** Height of the read pulse on column LAST (world y) and its strength. */
export function pulseState(t) {
  needT(t);
  const u = easeIO(seg(t, PULSE.t0, PULSE.t1));
  const y = lerp(rowY(0), rowY(TOP), u);
  const opacity = easeOut(seg(t, PULSE.t0, PULSE.t0 + 0.3)) * (1 - easeIO(seg(t, PULSE.t1 - 0.15, PULSE.t1 + 0.35)));
  return { y, opacity };
}

/** Glow held on the top cell of column LAST once the pulse arrives: the one place that is read. */
export function topGlow(t) {
  needT(t);
  return easeOut(seg(t, 4.6, 5.4)) * (1 - 0.5 * easeIO(seg(t, 11.0, 12.4))) * (1 - 0.4 * easeIO(seg(t, 27.2, 28.4)));
}

/** Flow glow of cell (i, j): the pulse passing, the held top cell, and a flash as each cell lands. */
export function cellGlow(t, i, j) {
  needT(t);
  needCell(i, j);
  let g = 0;
  if (i === LAST) {
    const p = pulseState(t);
    g += p.opacity * Math.max(0, 1 - Math.abs(p.y - rowY(j)) / 1.1);
    if (j === TOP) g += topGlow(t);
  }
  if (i !== NEW || j < NEW_BUILD.rows) {
    const s = rowStart(i, j);
    g += (i < PROMPT ? 0.35 : 0.9) * bump(seg(t, s, s + 0.9));
  }
  return Math.min(1, g);
}

/** Token label under column i: the prompt early; the new token's label as its chip lands. */
export function tokenOpacity(t, i) {
  needT(t);
  needCol(i);
  if (i === NEW) return easeOut(seg(t, CHIP.move[1], CHIP.move[1] + 0.6));
  return easeOut(seg(t, 0.5, 1.9));
}

export function rowLabelOpacity(t) {
  needT(t);
  return 0.9 * easeOut(seg(t, 1.0, 2.6));
}

/** "read here" bracket and label beside the top cell, from the pulse's arrival to the start of beat 2. */
export function readHereAlpha(t) {
  needT(t);
  return easeOut(seg(t, 4.8, 5.6)) * (1 - easeIO(seg(t, 9.2, 9.9)));
}

// ---------- beat 2: the barcode lifts into lm_head; the slab lights; the fan ----------

/** The top cell's barcode copy rising into the slab: position, stretch and opacity. */
export function liftState(t) {
  needT(t);
  const e = easeIO(seg(t, 9.6, 11.2));
  const m = easeIO(seg(t, 10.6, 11.2));           // merging: stretches wide and thin into the slab
  return {
    x: 0,
    y: lerp(rowY(TOP), SLAB.y, e),
    z: lerp(0.28, 0.32, e) + 0.35 * Math.sin(Math.PI * e),
    sx: lerp(1, 2.8, m),
    sy: lerp(1, 0.32, m),
    opacity: easeOut(seg(t, 9.5, 9.8)) * (1 - easeIO(seg(t, 10.9, 11.4))),
  };
}

/** Slab: frame and back strength, the lit band's width (cell width to full width), its glow, the label. */
export function slabState(t) {
  needT(t);
  const recede = 1 - 0.55 * easeIO(seg(t, 27.4, 28.4));
  const frame = easeOut(seg(t, 9.2, 10.0)) * recede;
  const sweep = easeOut(seg(t, 11.0, 11.9));
  const glow = easeOut(seg(t, 10.9, 11.3)) * (1 - 0.62 * easeIO(seg(t, 11.9, 13.6))) * (1 - 0.6 * easeIO(seg(t, 27.4, 28.4)));
  return {
    frame,
    width: lerp(1.8, SLAB.w, sweep),
    glow,
    label: easeOut(seg(t, 9.8, 10.6)) * (1 - easeIO(seg(t, 28.4, 29.2))),   // gone once the camera drops below the slab in beat 4
  };
}

/** Destination x of fan line k on the strip, and its source x on the slab's top edge. */
function fanDst(k) {
  return STRIP.x0 + ((k + 0.5) / FAN.n) * (STRIP.x1 - STRIP.x0);
}

/** Fan line k: drawn from the slab's top edge out toward the strip, centre lines first. */
export function fanLine(t, k) {
  needT(t);
  needIndex(k, FAN.n, 'fan line');
  const dst = fanDst(k);
  const src = FAN.spread * dst;
  const half = (STRIP.x1 - STRIP.x0) / 2;
  const a = FAN.t0 + (FAN.t1 - FAN.t0 - FAN.draw) * (Math.abs(dst) / half);
  const d = easeOut(seg(t, a, a + FAN.draw));
  const y0 = SLAB.y + SLAB.h / 2;
  return { x0: src, y0, x1: lerp(src, dst, d), y1: lerp(y0, STRIP.y, d), draw: d };
}

export function fanAlpha(t) {
  needT(t);
  return easeOut(seg(t, FAN.t0, FAN.t0 + 0.4)) * (1 - 0.7 * easeIO(seg(t, 19.0, 21.5))) * (1 - easeIO(seg(t, 27.2, 28.2)));
}

/** Packet k travelling up fan line k (u along the line, size 0..1); only on a fully drawn line. */
export function packet(t, k) {
  needT(t);
  needIndex(k, FAN.n, 'packet');
  const line = fanLine(t, k);
  const on = seg(t, FAN.packets[0], FAN.packets[0] + 0.6) * (1 - seg(t, FAN.packets[1] - 1, FAN.packets[1]));
  if (on <= 0 || line.draw < 1) return { u: 0, size: 0, x: line.x0, y: line.y0 };
  const u = frac((t - FAN.packets[0]) / FAN.period + frac(k * 0.6180339887));
  const size = on * Math.sin(Math.PI * u);
  return { u, size, x: lerp(line.x0, line.x1, u), y: lerp(line.y0, line.y1, u) };
}

// ---------- beat 3: the strip fills ----------

/** Strength of the strip's ordinary bars: forms in beat 2, recedes when the candidates leave in beat 4. */
export function stripAlpha(t) {
  needT(t);
  return easeOut(seg(t, 13.5, 14.2)) * (1 - 0.6 * easeIO(seg(t, 27.4, 28.4)));
}

/** Baseline half-width (draws from the centre out in beat 2) and its strength. */
export function baseline(t) {
  needT(t);
  return { half: ((STRIP.x1 - STRIP.x0) / 2) * easeOut(seg(t, 13.5, 15.0)), alpha: stripAlpha(t) };
}

export function stripLabelAlpha(t) {
  needT(t);
  return 0.85 * easeOut(seg(t, 14.6, 15.6)) * (1 - easeIO(seg(t, 28.4, 29.2)));   // gone once the camera drops below the strip in beat 4
}

const isTall = (k) => CAND_SLOTS.includes(k) || STANDOUT_SLOTS.includes(k);

/**
 * Drawn height of strip bar k with full height h: a stub forms from the centre out in beat 2, then the
 * bar grows left to right in beat 3 (18.8 to 21.5 s); tall bars rise slower and overshoot a little.
 */
export function barHeight(t, k, h) {
  needT(t);
  needIndex(k, STRIP.n, 'strip slot');
  if (typeof h !== 'number' || !Number.isFinite(h) || h < 0) throw new TypeError(`s1-08 cues: bar height must be a finite number >= 0, got ${String(h)}`);
  const x = barX(k);
  const pre = 0.03 * easeOut(seg(t, 13.8 + 1.6 * (Math.abs(x) / 8), 14.2 + 1.6 * (Math.abs(x) / 8)));
  const tall = isTall(k);
  const rise = tall ? 0.8 : 0.35;
  const a = 18.8 + (21.5 - 18.8 - rise) * (k / (STRIP.n - 1));
  const e = easeOut(seg(t, a, a + rise));
  const grown = h * (tall ? e + 0.14 * Math.sin(Math.PI * e) : e);
  return Math.max(Math.min(pre, h), grown);
}

/** Glow on the tall bars in beat 3, a slow breathing pulse; gone before they drop in beat 4. */
export function tallGlow(t) {
  needT(t);
  const on = easeOut(seg(t, 21.4, 22.4)) * (1 - easeIO(seg(t, 27.3, 27.9)));
  if (on === 0) return 0;                          // also keeps a huge |t| from overflowing the phase to NaN
  return on * (0.78 + 0.22 * Math.sin((2 * Math.PI * (t - 21.4)) / 2.2));
}

// ---------- beat 4: candidates, probabilities, choice, hand-off ----------

/**
 * Candidate k's bar (world, base at y): in the strip until it drops (27.6 s on, staggered), then at its
 * place in the candidate row at the raw score height, then resized to its probability height.
 */
export function candBar(t, k, grownH) {
  needT(t);
  needIndex(k, CAND.tokens.length, 'candidate');
  if (typeof grownH !== 'number' || !Number.isFinite(grownH) || grownH < 0) throw new TypeError(`s1-08 cues: grown height must be a finite number >= 0, got ${String(grownH)}`);
  const f0 = CAND.fly[0] + k * CAND.flyStagger;
  const u = easeIO(seg(t, f0, CAND.fly[1] + k * CAND.flyStagger));
  const xs = barX(CAND_SLOTS[k]);
  const r = easeIO(seg(t, CAND.resize[0], CAND.resize[1]));
  const h = lerp(lerp(grownH, CAND.score[k], u), probHeight(k), r);
  return {
    x: lerp(xs, candX(k), u),
    y: lerp(STRIP.y, CAND.y, u) + 0.9 * Math.sin(Math.PI * u),
    z: lerp(0, CAND.z, u),
    w: lerp(CAND.tallW, CAND.w, u),
    h,
    flying: u > 0 && u < 1,
    landed: u >= 1,
  };
}

/** The five bars in ink while they are the strip's tallest; they hand over to the accent bars on landing. */
export function inkAlpha(t) {
  needT(t);
  return easeOut(seg(t, 13.5, 14.2)) * (1 - easeIO(seg(t, 28.6, 29.2)));
}
/** Accent candidate bars: in on landing; after the choice the four not chosen go muted. */
export function candAlpha(t) {
  needT(t);
  return easeIO(seg(t, 28.4, 29.0)) * (1 - 0.55 * easeIO(seg(t, CAND.choose, CAND.choose + 0.5)));
}
/** The chosen bar ("mat") over its muted copy, from the choice on. */
export function chosenAlpha(t) {
  needT(t);
  return easeOut(seg(t, CAND.choose, CAND.choose + 0.35));
}
/** Glow behind the chosen bar, a short swell then a steady breathing. */
export function chosenGlow(t) {
  needT(t);
  const on = easeOut(seg(t, CAND.choose, CAND.choose + 0.4));
  if (on === 0) return 0;
  const phase = Math.min(t - CAND.choose, 1e6);    // a huge t would overflow the phase to NaN
  return on * (0.75 + 0.25 * Math.cos((2 * Math.PI * phase) / 1.8));
}

/** Token label under candidate k; the four not chosen dim with their bars. */
export function candLabelAlpha(t, k) {
  needT(t);
  needIndex(k, CAND.tokens.length, 'candidate');
  const a = 28.5 + k * 0.08;
  const on = easeOut(seg(t, a, a + 0.6));
  return on * (k === 0 ? 1 : 1 - 0.45 * easeIO(seg(t, CAND.choose, CAND.choose + 0.5)));
}

export function candFrameAlpha(t) {
  needT(t);
  return {
    baseline: 0.6 * easeOut(seg(t, 28.2, 28.8)),
    tag: 0.95 * easeOut(seg(t, 29.0, 29.6)),   // "illustrative" is a required disclosure: near full strength (review 2026-10-20)
    stack: 0.7 * easeOut(seg(t, 28.8, 29.4)),
    total: 0.85 * easeOut(seg(t, 29.2, 29.8)),
    rest: 0.8 * easeOut(seg(t, 29.7, 30.3)),
  };
}

/**
 * Stack segment k: a copy of candidate k's probability bar slides into the shared-total column, mat at
 * the bottom; `u` 0 means not out yet (drawn at size 0).
 */
export function stackSeg(t, k) {
  needT(t);
  needIndex(k, CAND.tokens.length, 'candidate');
  const a = CAND.slide[0] + k * CAND.slideStagger;
  const u = easeIO(seg(t, a, CAND.slide[1] + k * CAND.slideStagger));
  const h = probHeight(k);
  return {
    u,
    x: lerp(candX(k), CAND.stackX, u),
    y: lerp(CAND.y + h / 2, CAND.y + stackBase(k) + h / 2, u) + 0.25 * Math.sin(Math.PI * u),
    z: CAND.z + 0.05 + 0.3 * Math.sin(Math.PI * u),
    w: lerp(CAND.w, CAND.stackW, u),
    h,
  };
}

/** The muted remainder at the top of the stack (every other token's share), filling in after the five. */
export function restSeg(t) {
  needT(t);
  const f = easeOut(seg(t, CAND.restFill[0], CAND.restFill[1]));
  const base = stackBase(CAND.tokens.length);
  const h = PROB(CAND.rest) * f;
  return { x: CAND.stackX, y: CAND.y + base + h / 2, z: CAND.z, w: CAND.stackW, h };
}

/**
 * The chosen token's chip: forms over the mat bar, slides left over column NEW, drops to its bottom
 * (embedding) row, then swells and fades as that cell rises.
 */
export function chipState(t) {
  needT(t);
  const f = easeOut(seg(t, CHIP.form[0], CHIP.form[1]));
  const u = seg(t, CHIP.move[0], CHIP.move[1]);
  const xs = candX(0), ys = CAND.y + probHeight(0) + 0.6;
  const xb = colX(NEW), yb = rowY(0);
  const hx = easeIO(clamp(u / 0.4));
  const drop = easeIO(clamp((u - 0.22) / 0.78));
  let x = lerp(xs, xb, hx);
  let y = lerp(ys + 0.6 * Math.sin(Math.PI * hx), yb, drop);
  let z = lerp(CHIP.z, CHIP.landZ, drop) + 0.4 * Math.sin(Math.PI * u);
  if (u >= 1) { x = xb; y = yb; z = CHIP.landZ; }
  const fade = easeIO(seg(t, CHIP.fade[0], CHIP.fade[1]));
  return {
    x, y, z,
    opacity: f * (1 - fade),
    scale: 0.78 + 0.22 * f + 0.12 * Math.sin(Math.PI * f) + 0.3 * fade,
  };
}

/** Background dust drift: slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
