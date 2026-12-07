// s3-03-replicator cues: layout, the tiny mirror-copy model and every time-shaped value, as pure functions
// of t in real seconds. No clocks, no randomness here (the scene passes in bytes drawn from ctx.rng).
// Every number shown on screen is built from SERIES3 in this file; nothing is typed.
import { seg, easeOut, easeIO, clamp } from 'core';
import { SERIES3 } from 'core/series3-data.js';
import { tapeLayout, byteKind } from 'core/tape.js';

// ---------- data ----------

export const REPLICATOR = SERIES3.soup.paperReplicator;
export const TAPE = SERIES3.soup.tapeBytes;      // bytes in one tape
export const PAIR = SERIES3.soup.pairBytes;      // bytes in a glued pair
export const PROGRAM_LEN = REPLICATOR.length;
/** the byte a zero wraps to when the loop's "-" subtracts 1 from it */
export const WRAPPED = 255;

const OP_BY_CHAR = new Map(SERIES3.soup.ops.map((o) => [o.char, o]));

/** Program text to bytes: an instruction character is its byte, a space is a zero byte. Anything else is refused. */
export function programBytes(text) {
  if (typeof text !== 'string') throw new TypeError(`s3-03 cues: program text must be a string, got ${typeof text}`);
  return Array.from(text, (ch) => {
    if (ch === ' ') return 0;
    const op = OP_BY_CHAR.get(ch);
    if (!op) throw new RangeError(`s3-03 cues: "${ch}" is not an instruction character or a space`);
    return op.byte;
  });
}

export const PROGRAM = Object.freeze(programBytes(REPLICATOR));
/** indices (0 to 31) of the program's instruction characters */
export const INSTR = Object.freeze(PROGRAM.map((b, i) => (b === 0 ? -1 : i)).filter((i) => i >= 0));

/** The first tape: the program, then zero bytes. */
export function firstTape() {
  const out = new Array(TAPE).fill(0);
  for (let i = 0; i < PROGRAM_LEN; i += 1) out[i] = PROGRAM[i];
  return out;
}

/**
 * Illustrative bytes for a tape that is not the program: `count` non-zero, non-instruction bytes from r()
 * (lowercase letters, so every cell is the dim "other" kind and no character has to be drawn).
 */
export function illustrativeBytes(r, count) {
  if (typeof r !== 'function') throw new TypeError('s3-03 cues: illustrativeBytes needs an rng function');
  if (!Number.isInteger(count) || count < 0 || count > 4096) throw new RangeError(`s3-03 cues: count must be an integer 0 to 4096, got ${String(count)}`);
  const out = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const v = r();
    if (typeof v !== 'number' || !(v >= 0 && v < 1)) throw new RangeError(`s3-03 cues: rng returned ${String(v)}, expected [0, 1)`);
    out[i] = 97 + Math.floor(v * 26);
  }
  return out;
}

/**
 * The picture's model of the loop "[[{.>]-]" on a glued pair, after `passes` copies (0 to 64).
 * Pass i: head 0 is on byte i and head 1 on byte 127 - i. If head 0's byte is zero the loop's "-" wraps it
 * to 255 first (so the first tape does not stay untouched), then "." writes it to byte 127 - i.
 * A mirror, not an interpreter: it stops when the heads meet at the seam.
 */
export function mirrorCopy(pair, passes) {
  const ok = pair && (Array.isArray(pair) || ArrayBuffer.isView(pair)) && pair.length === PAIR;
  if (!ok) throw new TypeError(`s3-03 cues: mirrorCopy needs ${PAIR} bytes`);
  if (!Number.isInteger(passes) || passes < 0 || passes > TAPE) throw new RangeError(`s3-03 cues: passes must be an integer 0 to ${TAPE}, got ${String(passes)}`);
  const out = Array.from(pair);
  out.forEach((b) => byteKind(b));
  for (let i = 0; i < passes; i += 1) {
    if (out[i] === 0) out[i] = WRAPPED;
    out[PAIR - 1 - i] = out[i];
  }
  return out;
}

/** How many halves of a pair hold the program's instruction characters in order (zeros may have changed). */
export function programCopies(pair) {
  if (!pair || pair.length !== PAIR) throw new TypeError(`s3-03 cues: programCopies needs ${PAIR} bytes`);
  let n = 0;
  for (const start of [0, PAIR - PROGRAM_LEN]) {
    if (INSTR.every((i) => pair[start + i] === PROGRAM[i])) n += 1;
  }
  return n;
}

const fmt = (n) => n.toLocaleString('en-US');

/** On-screen text, all built from SERIES3. */
export const TEXT = Object.freeze({
  program: `replicator: ${PROGRAM_LEN} bytes`,
  rowA: `first tape, bytes 0 to ${TAPE - 1}`,
  rowB: `second tape, bytes ${TAPE} to ${PAIR - 1}`,
  tag: 'illustrative',
  byte0: 'byte 0',
  byteLast: `byte ${PAIR - 1}`,
  glued: `one glued pair: ${PAIR} bytes`,
  head0: 'head 0',
  head1: 'head 1',
  wraps: `wraps to byte ${PAIR - 1}`,
  field: 'a soup of tapes',
});

/** The loop's three moves, in program order, with the data module's own wording. */
export const LOOP_OPS = Object.freeze(['{', '.', '>'].map((ch) => {
  const op = OP_BY_CHAR.get(ch);
  return Object.freeze({ char: ch, text: `${ch}  ${op.does}` });
}));

/** The E0 readout: a header and one line per soup size. */
export function readoutLines() {
  const e0 = SERIES3.phaseOne.e0;
  return [`takeovers within ${fmt(e0.epochs)} rounds`, ...e0.rows.map((r) => `${fmt(r.tapes)} tapes: ${r.takeovers} of ${r.runs}`)];
}

// ---------- layout (world units, inside the scene's group) ----------

export const WORLD_Y = -1.1;
export const CELL = Object.freeze({ cell: 0.32, gap: 0.04 });
export const LAYOUT = tapeLayout({ count: TAPE, ...CELL });
export const ROW_A = 6.0;
export const ROW_B = 3.0;
export const SPLIT = 0.4;          // how far each tape moves when the pair splits
export const H = Object.freeze({ text: 0.46, char: 0.52, big: 1.1 });
export const FRAME = Object.freeze({ padX: 0.3, padY: 0.3 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-03 cues: t must be a finite number, got ${String(t)}`);
}
function needByte(i) {
  if (!Number.isInteger(i) || i < 0 || i >= PAIR) throw new RangeError(`s3-03 cues: byte index must be an integer 0 to ${PAIR - 1}, got ${String(i)}`);
}

/** Byte i of the glued pair at rest: [x, y]. Bytes 0 to 63 are the upper row, 64 to 127 the lower row, both left to right. */
export function bytePos(i) {
  needByte(i);
  return i < TAPE ? [LAYOUT.cellX(i), ROW_A] : [LAYOUT.cellX(i - TAPE), ROW_B];
}

/** Where pass i writes: byte 127 - i. */
export function mirrorOf(i) {
  needByte(i);
  return PAIR - 1 - i;
}

// ---------- beat 1: the program appears, and reads the same both ways ----------

export const INTRO = Object.freeze({ in0: 0.2, in1: 1.0, type0: 1.0, typeStep: 0.07, typeDur: 0.4, label0: 2.4, line0: 3.1, arc0: 3.7, arcStep: 0.36, out0: 8.6, out1: 9.3 });
/** Mirror pairs of instruction characters (k, 31 - k), innermost first. */
export const MIRROR_PAIRS = Object.freeze(INSTR.filter((i) => i < PROGRAM_LEN / 2).reverse().map((k) => Object.freeze([k, PROGRAM_LEN - 1 - k])));
export const ARC_SEGMENTS = 24;

/** How many program bytes have been set on the first tape (0 to 32). */
export function typed(t) {
  needT(t);
  return clamp(Math.floor((t - INTRO.type0) / INTRO.typeStep) + 1, 0, PROGRAM_LEN);
}
/** Opacity of program character i on the first tape. */
export function charA(t, i) {
  needT(t);
  const a = INTRO.type0 + i * INTRO.typeStep;
  return easeOut(seg(t, a, a + INTRO.typeDur));
}
export function mirrorLine(t) {
  needT(t);
  return seg(t, INTRO.line0, INTRO.line0 + 0.6) * (1 - seg(t, INTRO.out0, INTRO.out1));
}
/** How many of the mirror arcs are drawn, as a float 0 to MIRROR_PAIRS.length. */
export function mirrorArcs(t) {
  needT(t);
  return clamp((t - INTRO.arc0) / INTRO.arcStep, 0, MIRROR_PAIRS.length);
}
export function mirrorArcAlpha(t) {
  needT(t);
  return seg(t, INTRO.arc0, INTRO.arc0 + 0.2) * (1 - seg(t, INTRO.out0, INTRO.out1));
}
/** A short flash on the two cells an arc joins as it lands. */
export function mirrorFlash(t, i) {
  needT(t);
  const p = MIRROR_PAIRS.findIndex(([a, b]) => a === i || b === i);
  if (p < 0) return 0;
  const a = INTRO.arc0 + p * INTRO.arcStep;
  return seg(t, a, a + 0.25) * (1 - seg(t, a + 0.5, a + 1.3));
}
export function programLabel(t) {
  needT(t);
  return seg(t, INTRO.label0, INTRO.label0 + 0.6) * (1 - seg(t, 38.9, 39.5));
}

// ---------- beats 2 and 3: the loop, slowly five times, then the sweep ----------

export const SLOW = Object.freeze({ count: 5, t0: 10.6, step: 1.6, dur: 1.5 });
export const FAST = Object.freeze({ t0: 20.0, t1: 26.8 });
const FAST_STEP = (FAST.t1 - FAST.t0) / (TAPE - SLOW.count);
// fractions of one pass: "{" moves head 1 left, "." copies, ">" moves head 0 right
export const PHASE = Object.freeze({ left: Object.freeze([0, 0.32]), copy: Object.freeze([0.36, 0.72]), right: Object.freeze([0.76, 1]) });
export const HEADS = Object.freeze({ in0: 9.3, in1: 9.9, out0: 27.4, out1: 28.2 });

/** Pass k (0 to 63): [start, duration]. */
export function passSpan(k) {
  if (!Number.isInteger(k) || k < 0 || k >= TAPE) throw new RangeError(`s3-03 cues: pass must be an integer 0 to ${TAPE - 1}, got ${String(k)}`);
  return k < SLOW.count ? [SLOW.t0 + k * SLOW.step, SLOW.dur] : [FAST.t0 + (k - SLOW.count) * FAST_STEP, FAST_STEP];
}
export function writeTime(k) {
  const [s, d] = passSpan(k);
  return s + PHASE.copy[1] * d;
}
/** How many passes have written their byte (0 to 64). */
export function written(t) {
  needT(t);
  let n = 0;
  while (n < TAPE && writeTime(n) <= t) n += 1;
  return n;
}
/** Head 0's place as a float byte index: byte 0, one step right per pass (held on the tape's last byte). */
export function head0(t) {
  needT(t);
  let p = 0;
  for (let k = 0; k < TAPE; k += 1) {
    const [s, d] = passSpan(k);
    if (t <= s) break;
    p += easeIO(seg(t, s + PHASE.right[0] * d, s + PHASE.right[1] * d));
  }
  return Math.min(p, TAPE - 1);
}
/**
 * Head 1: starts on byte 0 and steps left once per pass. The first step wraps to byte 127.
 * -> { wrap: 0..1 (the first step's progress), pos: float byte index, 127 down to 64 }
 */
export function head1(t) {
  needT(t);
  let steps = 0;
  for (let k = 0; k < TAPE; k += 1) {
    const [s, d] = passSpan(k);
    if (t <= s) break;
    steps += easeIO(seg(t, s + PHASE.left[0] * d, s + PHASE.left[1] * d));
  }
  return { wrap: Math.min(steps, 1), pos: steps <= 1 ? PAIR - 1 : PAIR - steps };
}
/** The pass in progress and how far its copy has travelled, or null between passes. */
export function currentPass(t) {
  needT(t);
  for (let k = 0; k < TAPE; k += 1) {
    const [s, d] = passSpan(k);
    if (t < s) return null;
    if (t < s + d) {
      const f = (t - s) / d;
      const op = f < PHASE.left[1] ? 0 : f < PHASE.copy[1] ? 1 : 2;
      return { k, slow: k < SLOW.count, op, copy: seg(f, PHASE.copy[0], PHASE.copy[1]) };
    }
  }
  return null;
}
export function headsAlpha(t) {
  needT(t);
  return seg(t, HEADS.in0, HEADS.in1) * (1 - seg(t, HEADS.out0, HEADS.out1));
}
/** Opacity of loop legend line n (0 "{", 1 ".", 2 ">"): bright while that move runs. */
export function legend(t, n) {
  needT(t);
  const a = seg(t, 9.5, 10.1) * (1 - seg(t, HEADS.out0, HEADS.out1));
  const c = currentPass(t);
  const lit = c === null ? 0.55 : c.slow ? (c.op === n ? 1 : 0.5) : 0.85;
  return a * lit;
}
/** The "wraps to byte 127" note: up while head 1 makes its first step, and a little after. */
export function wrapNote(t) {
  needT(t);
  const [s] = passSpan(0);
  return seg(t, s, s + 0.3) * (1 - seg(t, s + 2.6, s + 3.4));
}
/** Flash on the byte pass k wrote. */
export function writeFlash(t, k) {
  needT(t);
  const w = writeTime(k);
  return t < w ? 0 : 1 - seg(t, w + 0.15, w + 0.9);
}
/** Opacity of the copied character that pass k wrote on the second tape. */
export function charB(t, k) {
  needT(t);
  const w = writeTime(k);
  return easeOut(seg(t, w, w + 0.25));
}
/** The fan of copy lines left behind by the sweep. */
export function fanAlpha(t) {
  needT(t);
  return seg(t, SLOW.t0, SLOW.t0 + 0.5) * (1 - seg(t, 29.4, 30.2));
}
/** The "illustrative" tag fades as the second tape is overwritten. */
export function tagAlpha(t) {
  needT(t);
  return seg(t, 0.6, 1.2) * (1 - seg(t, FAST.t0 + 3.5, FAST.t1));
}

// ---------- beat 4: the pair splits, two programs ----------

export const SPLIT_T = Object.freeze({ frame0: 30.0, frame1: 30.8, move0: 30.4, move1: 32.0, lit0: 31.0, mark0: 32.6 });
/** The pair and its labels: in at the start, out before the field. */
export function pairAlpha(t) {
  needT(t);
  return seg(t, INTRO.in0, INTRO.in1) * (1 - seg(t, 38.9, 39.5));
}
export function frameAlpha(t) {
  needT(t);
  return seg(t, 0.4, 1.2) * (1 - seg(t, SPLIT_T.frame0, SPLIT_T.frame1));
}
/** 0 to 1: how far the two tapes have moved apart. */
export function split(t) {
  needT(t);
  return easeIO(seg(t, SPLIT_T.move0, SPLIT_T.move1));
}
/** Program characters lit on both tapes once the pair has split, with a slow pulse. */
export function programLit(t) {
  needT(t);
  const a = seg(t, SPLIT_T.lit0, SPLIT_T.lit0 + 0.8);
  return a * (0.55 + 0.2 * Math.sin((t - SPLIT_T.lit0) * 2.2));
}
/** The brackets and the second name tag that mark the program on each tape. */
export function bracketAlpha(t) {
  needT(t);
  return seg(t, SPLIT_T.lit0, SPLIT_T.lit0 + 0.8) * (1 - seg(t, 38.9, 39.5));
}
export function markAlpha(t) {
  needT(t);
  return easeOut(seg(t, SPLIT_T.mark0, SPLIT_T.mark0 + 0.7)) * (1 - seg(t, 38.9, 39.5));
}

// ---------- beat 5: the field and the readout ----------

export const FIELD = Object.freeze({
  cols: 3, rows: 12, cell: 0.11, gap: 0.02, pitchX: 4.6, pitchY: 0.5, x0: -11.2, yTop: 7.6,
  share: 0.85,                       // illustrative: "most" of the strips end up carrying the program
  in0: 39.5, in1: 40.5, first: 41.0, spread: 4.2, seed: 33,
});
export const FIELD_COUNT = FIELD.cols * FIELD.rows;
export const FIELD_TAKEN = Math.round(FIELD.share * FIELD_COUNT);
export const CARD = Object.freeze({ x: 3.6, yTop: 6.6, width: 7.4, in0: 43.2, in1: 44.0 });

/** Left edge x and centre y of field strip j (0 to FIELD_COUNT - 1), column by column. */
export function fieldPos(j) {
  if (!Number.isInteger(j) || j < 0 || j >= FIELD_COUNT) throw new RangeError(`s3-03 cues: strip must be an integer 0 to ${FIELD_COUNT - 1}, got ${String(j)}`);
  const col = Math.floor(j / FIELD.rows);
  const row = j % FIELD.rows;
  return [FIELD.x0 + col * FIELD.pitchX, FIELD.yTop - row * FIELD.pitchY];
}
export function fieldAlpha(t) {
  needT(t);
  return seg(t, FIELD.in0, FIELD.in1);
}
/**
 * When the strip with takeover rank m starts to carry the program (rank from the scene's seeded shuffle).
 * One strip, then a few, then most: the gaps shrink as the program spreads. Ranks past FIELD_TAKEN never do.
 */
export function takenAt(rank) {
  if (!Number.isInteger(rank) || rank < 0 || rank >= FIELD_COUNT) throw new RangeError(`s3-03 cues: rank must be an integer 0 to ${FIELD_COUNT - 1}, got ${String(rank)}`);
  if (rank >= FIELD_TAKEN) return Infinity;
  return FIELD.first + FIELD.spread * Math.pow(rank / (FIELD_TAKEN - 1), 0.5);
}
/** 0 before the strip is taken, then a flash that settles to a steady level. */
export function takenLevel(t, rank) {
  needT(t);
  const a = takenAt(rank);
  if (t < a) return 0;
  return 0.45 + 0.55 * (1 - seg(t, a + 0.1, a + 0.8));
}
export function cardAlpha(t) {
  needT(t);
  return seg(t, CARD.in0, CARD.in1);
}
