// S3-01 cues: layout, the seeded soup (tapes, slots, writes, the mutation) and every time-shaped value,
// as pure functions of t in real seconds. No clocks, no state: the same t gives the same value.
// Every number that exists in SERIES3.soup (tape length, pair length, step limit, mutation rate) is read
// from it here; nothing below types one.
import { seg, easeIO, easeOut, lerp, clamp } from 'core';
import { SERIES3 } from 'core/series3-data.js';
import { tapeLayout } from 'core/tape.js';

const SOUP = SERIES3.soup;
export const TAPE = SOUP.tapeBytes;         // cells in one tape
export const PAIR = SOUP.pairBytes;         // cells in a glued pair
export const STEP_LIMIT = SOUP.stepLimit;
export const MUTATION_ONE_IN = SOUP.mutationOneIn;

/** A count in full with thousands separators. */
export function fmt(n) {
  if (!Number.isInteger(n) || n < 0) throw new TypeError(`s3-01 cues: fmt needs a non-negative integer, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export const TEXT = Object.freeze({
  credit: 'after Computational Life (Aguera y Arcas et al., 2024)',
  tag: 'illustrative bytes',
  half: fmt(TAPE),
  brace: `${fmt(PAIR)} bytes`,
  stepCard: `at most ${fmt(STEP_LIMIT)} steps`,
  noiseCard: `1 in ${fmt(MUTATION_ONE_IN)} per byte, per run`,
});

// ---------- layout ----------

/** The field: a loose pile of strips in the upper frame (brick rows, jittered and slightly tilted). */
export const FIELD = Object.freeze({
  rows: 12, wide: 4, top: 8.45, dy: 0.42, cell: 0.07, gap: 0.015, between: 0.52,
  jitterRow: 0.9, jitterX: 0.3, jitterY: 0.2, tilt: 0.028, seed: 301,
});
export const FIELD_LAYOUT = tapeLayout({ count: TAPE, cell: FIELD.cell, gap: FIELD.gap });
/** Strips on screen: rows alternate `wide` and `wide - 1` (illustrative; a real soup holds thousands). */
export const STRIPS = Math.ceil(FIELD.rows / 2) * FIELD.wide + Math.floor(FIELD.rows / 2) * (FIELD.wide - 1);

/** The stage: where a glued pair sits, drawn at twice the field's cell size. */
export const STAGE = Object.freeze({ y: 1.85, scale: 2, apart: 0.9, z: 0.2 });
export const STAGE_LAYOUT = tapeLayout({ count: PAIR, cell: FIELD.cell * STAGE.scale, gap: FIELD.gap * STAGE.scale, seam: true });
/** Centre of the right half of the glued tape (the left half is its mirror). */
export const HALF_X = (STAGE_LAYOUT.cellX(TAPE) + STAGE_LAYOUT.cellX(PAIR - 1)) / 2;

/** The four strips that leave the field: [pair, side]. Pair 0 runs (beats 02 to 04), pair 1 waits (beat 05). */
export const ACTORS = Object.freeze([
  Object.freeze({ strip: 12, pair: 0, side: -1 }),
  Object.freeze({ strip: 30, pair: 0, side: 1 }),
  Object.freeze({ strip: 8, pair: 1, side: -1 }),
  Object.freeze({ strip: 23, pair: 1, side: 1 }),
]);

export const LABEL = Object.freeze({ h: 0.46, small: 0.46, counterH: 0.5 });
export const POS = Object.freeze({
  credit: Object.freeze([-12.9, 9.05]),       // left edge, centre y
  tag: Object.freeze([12.2, 3.2]),           // right edge, centre y
  halfY: STAGE.y + 0.66,
  braceY: STAGE.y - 0.45,
  counterY: STAGE.y - 0.78,
  cardTop: STAGE.y - 1.18,
  cardW: 6.4,
  caretY: STAGE.y + FIELD.cell * STAGE.scale / 2 + 0.06,
});
export const CARET = Object.freeze({ w: 0.26, h: 0.3 });

// ---------- times (real seconds) ----------

/**
 * Seconds the soup story starts after its original timing: the scene opens on two framing beats (the series
 * frame and the part-one question, narrative rewrite 2026-11-11) with the field fading in at the start and then still; the cells flicker and settle under
 * beat 03. Every time is its original value plus OPEN.
 */
export const OPEN = 23;
const o = (x) => Math.round((x + OPEN) * 1000) / 1000;

export const T = Object.freeze({
  fieldIn: Object.freeze([0.05, 1.6]),         // strips start to appear across this window; the field is then still
  settleFrom: o(0.8),                          // the cells flicker, then settle, from here: under beat 03 (plain review I1)
  settle: Object.freeze([0.6, 2.4]),          // a cell settles this long after settleFrom (offset, spread)
  pick: Object.freeze([o(9.3), o(10.1)]),
  lift: Object.freeze([o(10.2), o(13.0)]),
  join: Object.freeze([o(13.3), o(14.6)]),
  halfIn: Object.freeze([o(13.0), o(13.8)]),
  brace: Object.freeze([o(14.8), o(16.0)]),
  clear: Object.freeze([o(18.6), o(19.1)]),         // the 64 labels and the brace leave before the run
  run: Object.freeze([o(19.7), o(25.4)]),
  runIn: Object.freeze([o(19.2), o(19.7)]),
  stepCard: Object.freeze([o(25.6), o(26.2)]),
  runOut: Object.freeze([o(28.1), o(28.6)]),
  split: Object.freeze([o(29.0), o(30.2)]),
  back: Object.freeze([o(30.8), o(34.2)]),
  calm: Object.freeze([o(32.6), o(34.6)]),          // accent fades to muted as the halves land
  fieldUp: Object.freeze([o(33.6), o(35.2)]),
  pick2: Object.freeze([o(36.9), o(37.6)]),
  lift2: Object.freeze([o(37.0), o(38.8)]),
  join2: Object.freeze([o(38.9), o(39.6)]),
  mutate: o(40.0),
  noiseCard: Object.freeze([o(40.3), o(40.8)]),
});

/** The pointer's walk during the run, as [u0, u1, cell0, cell1] over run progress u: forward, with jumps back (loops). */
export const WALK = Object.freeze([
  [0.00, 0.20, 0, 36], [0.20, 0.36, 18, 58], [0.36, 0.54, 44, 92],
  [0.54, 0.66, 70, 92], [0.66, 0.78, 70, 92], [0.78, 0.90, 70, 92], [0.90, 1.00, 70, 83],
].map((s) => Object.freeze(s)));
/** Run progress at which each written cell changes. */
export const WRITE_AT = Object.freeze([0.1, 0.19, 0.31, 0.45, 0.58, 0.72, 0.86]);
/** The counter shows this many equal strides of the step limit, the last one the limit itself. */
export const COUNTER_STRIDES = 16;
export const COUNTER_TEXT = Object.freeze(Array.from({ length: COUNTER_STRIDES + 1 }, (_, k) => `step ${fmt(Math.round((STEP_LIMIT * k) / COUNTER_STRIDES))}`));

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-01 cues: t must be a finite number, got ${String(t)}`);
}
const ramp = (t, w) => seg(t, w[0], w[1]);

// ---------- the seeded soup ----------

/**
 * makeSoup(rng) -> frozen { strips: [{ x, y, rot, appear, bytes, scramble: [a, b], phase }], writes, mutation }.
 * `rng` is ctx.rng (the seeded factory). Bytes are illustrative: uniform random, as a fresh soup's are.
 */
export function makeSoup(rng) {
  if (typeof rng !== 'function') throw new TypeError('s3-01 cues: makeSoup needs the seeded rng factory');
  const r = rng(FIELD.seed);
  const byte = () => Math.floor(r() * 256);
  const tape = () => Object.freeze(Array.from({ length: TAPE }, byte));
  const pitch = FIELD_LAYOUT.width + FIELD.between;
  const strips = [];
  for (let row = 0; row < FIELD.rows; row += 1) {
    const n = row % 2 === 0 ? FIELD.wide : FIELD.wide - 1;
    const rowX = (r() - 0.5) * FIELD.jitterRow;
    for (let k = 0; k < n; k += 1) {
      strips.push(Object.freeze({
        x: (k - (n - 1) / 2) * pitch + rowX + (r() - 0.5) * FIELD.jitterX,
        y: FIELD.top - row * FIELD.dy + (r() - 0.5) * FIELD.jitterY,
        rot: (r() - 0.5) * 2 * FIELD.tilt,
        appear: lerp(T.fieldIn[0], T.fieldIn[1], r()),
        bytes: tape(),
        scramble: Object.freeze([tape(), tape()]),
        phase: Object.freeze(Array.from({ length: TAPE }, () => r())),
      }));
    }
  }
  // written cells of pair 0: distinct cells anywhere on the glued tape, each given a new byte
  const cells = [];
  while (cells.length < WRITE_AT.length) {
    const c = Math.floor(r() * PAIR);
    if (!cells.includes(c)) cells.push(c);
  }
  const fresh = (old) => (old + 1 + Math.floor(r() * 255)) % 256;   // never the old value
  const at = (pair, cell) => {
    const side = cell < TAPE ? -1 : 1;
    const actor = ACTORS.findIndex((a) => a.pair === pair && a.side === side);
    return { actor, index: cell % TAPE, old: strips[ACTORS[actor].strip].bytes[cell % TAPE] };
  };
  const writes = cells.map((cell, k) => {
    const w = at(0, cell);
    return Object.freeze({ cell, actor: w.actor, index: w.index, byte: fresh(w.old), t: lerp(T.run[0], T.run[1], WRITE_AT[k]) });
  });
  const mutCell = Math.floor(PAIR * 0.25 + r() * PAIR * 0.5);
  const m = at(1, mutCell);
  const mutation = Object.freeze({ cell: mutCell, actor: m.actor, index: m.index, byte: fresh(m.old), t: T.mutate });
  return Object.freeze({ strips: Object.freeze(strips), writes: Object.freeze(writes), mutation });
}

// ---------- beat 01: the field ----------

export function stripAlpha(t, strip) {
  needT(t);
  return seg(t, strip.appear, strip.appear + 0.6);
}
const settleAt = (strip, i) => T.settleFrom + T.settle[0] + strip.phase[i] * T.settle[1];
const tick = (t) => Math.floor(Math.max(0, t) * 10);

/** The byte cell i of a field strip shows at t: scrambled until the cell settles, then its own. */
export function fieldByte(t, strip, i) {
  needT(t);
  if (t < T.settleFrom || t >= settleAt(strip, i)) return strip.bytes[i];
  const k = tick(t);
  return strip.scramble[(k + i) % 2][(i + k * 7) % TAPE];
}
/** Flicker highlight (toward ink) of cell i: lively until it settles, then gone in 0.3 s. */
export function fieldFlicker(t, strip, i) {
  needT(t);
  const s = settleAt(strip, i);
  if (t < T.settleFrom) return 0;
  if (t >= s) return 0.45 * (1 - seg(t, s, s + 0.3));
  return 0.45 * strip.phase[(i * 5 + tick(t) * 11) % TAPE];
}
/** Opacity of the strips left in the field: muted while a pair is on the stage. */
export function fieldDim(t) {
  needT(t);
  return 1 - 0.5 * clamp(seg(t, o(9.3), o(10.4)) - ramp(t, T.fieldUp) + seg(t, T.pick2[0], T.pick2[0] + 0.9));
}

/** Opacity factor of a chosen strip: it dims with the field until it is picked, and again once it is home. */
export function actorDim(t, pair) {
  needT(t);
  const picked = pair === 0 ? ramp(t, T.pick) * (1 - ramp(t, T.fieldUp)) : ramp(t, T.pick2);
  return lerp(fieldDim(t), 1, picked);
}

// ---------- beats 02 to 05: the pairs ----------

/** 0 at home in the field, 1 on the stage. */
export function pairOut(t, pair) {
  needT(t);
  if (pair === 0) return easeIO(ramp(t, T.lift)) * (1 - easeIO(ramp(t, T.back)));
  return easeIO(ramp(t, T.lift2));
}
/** Extra distance of each half from its glued place: STAGE.apart before the join and after the split, 0 glued. */
export function pairApart(t, pair) {
  needT(t);
  if (pair === 0) return STAGE.apart * (1 - easeIO(ramp(t, T.join)) + easeIO(ramp(t, T.split)));
  return STAGE.apart * (1 - easeIO(ramp(t, T.join2)));
}
/** Where actor k's strip is at t: { x, y, z, scale, rot }. */
export function actorPose(t, soup, k) {
  needT(t);
  const a = ACTORS[k];
  const home = soup.strips[a.strip];
  const u = pairOut(t, a.pair);
  return {
    x: lerp(home.x, a.side * (HALF_X + pairApart(t, a.pair)), u),
    y: lerp(home.y, STAGE.y, u),
    z: STAGE.z * Math.min(1, u * 8),
    scale: lerp(1, STAGE.scale, u),
    rot: home.rot * (1 - u),
  };
}
/** Accent tint of a chosen strip's cells. */
export function pairTint(t, pair) {
  needT(t);
  if (pair === 0) return 0.5 * ramp(t, T.pick) * (1 - 0.7 * seg(t, o(18.8), o(19.6))) * (1 - ramp(t, T.calm));
  return 0.3 * ramp(t, T.pick2);
}

/** Run progress 0..1. */
export function runU(t) {
  needT(t);
  return ramp(t, T.run);
}
/** The pointer's cell on the glued tape (fractional while it moves). */
export function pointerCell(t) {
  const u = runU(t);
  for (const [u0, u1, c0, c1] of WALK) if (u < u1) return lerp(c0, c1, clamp((u - u0) / (u1 - u0)));
  return WALK[WALK.length - 1][3];
}
/** World x of a (fractional) cell of the glued tape. */
export function stageX(cell) {
  const c = clamp(cell, 0, PAIR - 1);
  const lo = Math.floor(c);
  const hi = Math.min(PAIR - 1, lo + 1);
  return lerp(STAGE_LAYOUT.cellX(lo), STAGE_LAYOUT.cellX(hi), c - lo);
}
export function runAlpha(t) {
  needT(t);
  return ramp(t, T.runIn) * (1 - ramp(t, T.runOut));
}
export function counterIndex(t) {
  return Math.min(COUNTER_STRIDES, Math.floor(runU(t) * COUNTER_STRIDES + 1e-9));
}
export function stepCardAlpha(t) {
  needT(t);
  return ramp(t, T.stepCard) * (1 - ramp(t, T.runOut));
}
export function halfLabelAlpha(t) {
  needT(t);
  return ramp(t, T.halfIn) * (1 - ramp(t, T.clear));
}
export function brace(t) {
  needT(t);
  return { progress: ramp(t, T.brace), opacity: seg(t, T.brace[0] - 0.1, T.brace[0] + 0.1) * (1 - ramp(t, T.clear)) };
}
export function noiseCardAlpha(t) {
  needT(t);
  return ramp(t, T.noiseCard);
}
/** The mutation mark: a frame that closes onto the replaced cell. size in cells. */
export function mutationMark(t) {
  needT(t);
  const u = seg(t, T.mutate, T.mutate + 0.7);
  return { opacity: seg(t, T.mutate, T.mutate + 0.15), size: lerp(7, 2.6, easeOut(u)) };
}

/** What cell i of actor k shows at t: { byte, level, tone }. */
export function actorCell(t, soup, k, i) {
  needT(t);
  const a = ACTORS[k];
  const strip = soup.strips[a.strip];
  let byte = fieldByte(t, strip, i);
  let level = pairTint(t, a.pair);
  let tone = 'flow';
  const flick = fieldFlicker(t, strip, i);
  if (flick > level) { level = flick; tone = 'ink'; }
  if (a.pair === 0) {
    for (const w of soup.writes) {
      if (w.actor === k && w.index === i && t >= w.t) {
        byte = w.byte;
        level = 1 - 0.65 * ramp(t, T.calm);   // changed cells keep a trace of accent after the return
        tone = 'flow';
      }
    }
    const here = a.side < 0 ? i : i + TAPE;
    const p = runAlpha(t) * clamp(1 - Math.abs(pointerCell(t) - here));
    if (p > level) { level = p; tone = 'ink'; }
  } else {
    const m = soup.mutation;
    if (m.actor === k && m.index === i && t >= m.t) {
      byte = m.byte;
      level = 1;
      tone = 'danger';
    }
  }
  return { byte, level, tone };
}

export function creditAlpha(t) {
  needT(t);
  return seg(t, 0.1, 0.7);
}
export function tagAlpha(t) {
  needT(t);
  return seg(t, 1.2, 2.0);
}
