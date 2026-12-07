// s3-02-instructions cues: the demonstration tape, a small interpreter that really runs it, and every
// time-shaped value as a pure function of t (real seconds). Kept apart from scene.js so it runs in Node.
//
// The picture is one real run: the reading pointer walks the 128-byte tape left to right, bytes that are not
// instructions do nothing, and each instruction it meets does what SERIES3.soup.ops says. The schedule below
// only says when each executed instruction happens on screen; what it does comes from the interpreter.
// The bytes are illustrative (filler from the seeded rng); the instruction characters, the tape length and
// the step limit are read from core/series3-data.js.
import { seg, easeIO, lerp, tableLayout } from 'core';
import { SERIES3 } from 'core/series3-data.js';
import { tapeLayout, byteKind } from 'core/tape.js';
import meta from './meta.js';

const WHO = 's3-02-instructions cues';

export const OPS = SERIES3.soup.ops;
export const N = SERIES3.soup.pairBytes;
export const STEP_LIMIT = SERIES3.soup.stepLimit;
/** how many values one byte can take: derived, not typed. */
export const BYTE_VALUES = 2 ** (8 * Uint8Array.BYTES_PER_ELEMENT);

// each role is found in the data by its meaning, so the scene never types a character or a table position.
const ROLE_TEXT = Object.freeze({
  H0_LEFT: /^move head 0 left$/,
  H0_RIGHT: /^move head 0 right$/,
  H1_LEFT: /^move head 1 left$/,
  H1_RIGHT: /^move head 1 right$/,
  DEC: /^subtract 1 from the byte under head 0$/,
  INC: /^add 1 to the byte under head 0$/,
  PUT: /^copy the byte under head 0 to head 1$/,
  GET: /^copy the byte under head 1 to head 0$/,
  OPEN: /^if the byte under head 0 is 0, jump past the matching/,
  CLOSE: /^if the byte under head 0 is not 0, jump back to the matching/,
});
export const OP = Object.freeze(Object.fromEntries(Object.entries(ROLE_TEXT).map(([name, re]) => {
  const hits = OPS.map((o, i) => (re.test(o.does) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) throw new Error(`${WHO}: SERIES3.soup.ops has ${hits.length} entries for ${name}, expected 1`);
  return [name, hits[0]];
})));
if (new Set(Object.values(OP)).size !== OPS.length) throw new Error(`${WHO}: the ops table does not match the ${Object.keys(OP).length} known roles`);

/** rows of the table come in pairs, in data order. */
export const pairOf = (row) => Math.floor(row / 2);
/** the instructions each beat talks about (beat 1 talks about all of them). */
export const BEAT_OPS = Object.freeze([
  null,
  Object.freeze([OP.H0_LEFT, OP.H0_RIGHT, OP.H1_LEFT, OP.H1_RIGHT]),
  Object.freeze([OP.DEC, OP.INC]),
  Object.freeze([OP.PUT, OP.GET]),
  Object.freeze([OP.OPEN, OP.CLOSE]),
]);

// ---------- layout (world units; camera frame F sees about x -14..14, y -1.9..9.4 above the caption zone) ----------

export const TAPE = Object.freeze({ y: 6.9, cell: 0.17, gap: 0.025 });
export const LAYOUT = tapeLayout({ count: N, cell: TAPE.cell, gap: TAPE.gap, seam: true });
export const CHARS = Object.freeze({ h: 0.46, y: TAPE.y + 0.37 });
export const POINTER = Object.freeze({ tipY: TAPE.y + 0.65, h: 0.38, halfW: 0.17, labelY: TAPE.y + 1.95, labelH: 0.44, maxX: 13.3 });
export const HEADS = Object.freeze({ tipY: TAPE.y - 0.15, h: 0.35, halfW: 0.17, labelH: 0.46, labelY: Object.freeze([TAPE.y - 0.85, TAPE.y - 1.45]), stemW: 0.035 });
/** the byte under each head is printed above the tape end the head is at: head 0 from the left edge, head 1 to the right edge. */
export const READOUT = Object.freeze({ y: TAPE.y + 0.42, wordH: 0.42, valueH: 0.56, gap: 0.14 });
export const ARC = Object.freeze({ y: TAPE.y - 0.25, depth: 1.45, points: 48, width: 0.05, packetR: 0.13 });
export const JUMP = Object.freeze({ y: TAPE.y + 1.1, rise: 0.4, points: 16, width: 0.05 });
/** the table is two blocks side by side: the first three pairs, then the last two. */
export const TABLE = Object.freeze({ x: Object.freeze([-12.9, -3.0]), split: 3, top: 4.6, rowH: 0.74, pairGap: 0.2, charW: 1.1, textW: Object.freeze([8, 12]), labelH: 0.5, chip: 0.58, markW: 0.1, markH: 0.52, markDx: -0.3 });
export const COUNTER = Object.freeze({ x: 3.2, y: 0.5, h: 1.0, subY: -0.38, subH: 0.44 });
export const TAG = Object.freeze({ y: TAPE.y + 1.25, h: 0.4 });
/** opacity of a table row nobody is talking about; readable in both themes, clearly behind the lit pair. */
export const DIM_ROW = 0.42;

/** x of a (possibly fractional, possibly off-tape) cell position. */
export function cellXf(u) {
  if (typeof u !== 'number' || !Number.isFinite(u)) throw new TypeError(`${WHO}: cell position must be a finite number, got ${String(u)}`);
  if (u <= 0) return LAYOUT.cellX(0) + u * LAYOUT.pitch;
  if (u >= N - 1) return LAYOUT.cellX(N - 1) + (u - (N - 1)) * LAYOUT.pitch;
  const a = Math.floor(u);
  return lerp(LAYOUT.cellX(a), LAYOUT.cellX(a + 1), u - a);
}

/** which block a row is drawn in, and its row index inside that block. */
export function rowBlock(r) {
  if (!Number.isInteger(r) || r < 0 || r >= OPS.length) throw new RangeError(`${WHO}: row must be an integer 0 to ${OPS.length - 1}, got ${String(r)}`);
  const block = pairOf(r) < TABLE.split ? 0 : 1;
  return { block, index: r - block * TABLE.split * 2 };
}
const BLOCKS = [0, 1].map((b) => {
  const rows = OPS.map((o, r) => r).filter((r) => rowBlock(r).block === b);
  return tableLayout({
    columns: [{ width: TABLE.charW, align: 'left' }, { width: TABLE.textW[b], align: 'left' }],
    rows: rows.map((r) => [OPS[r].char, OPS[r].does]), rowHeight: TABLE.rowH, origin: [TABLE.x[b], TABLE.top],
  });
});

/** where table row r is drawn: block left edge, text left edge and row centre (a small gap between pairs). */
export function rowPos(r) {
  const { block, index } = rowBlock(r);
  const cell = BLOCKS[block].cells.find((c) => c.row === index && c.col === 1);
  return { x: TABLE.x[block], textX: cell.x, y: cell.y - (pairOf(r) - block * TABLE.split) * TABLE.pairGap };
}

/** n + 1 points [x, y] of the copy arc under the tape, from one cell to another. */
export function copyArc(fromCell, toCell, n = ARC.points) {
  const x0 = cellXf(fromCell);
  const x1 = cellXf(toCell);
  const depth = Math.min(ARC.depth, 0.3 + Math.abs(x1 - x0) * 0.2);
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = k / n;
    return [lerp(x0, x1, s), ARC.y - depth * 4 * s * (1 - s)];
  });
}

/** n + 1 points of the jump arc above the reading pointer, from one cell back to another. */
export function jumpArc(fromCell, toCell, n = JUMP.points) {
  const x0 = cellXf(fromCell);
  const x1 = cellXf(toCell);
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = k / n;
    return [lerp(x0, x1, s), JUMP.y + JUMP.rise * 4 * s * (1 - s)];
  });
}

// ---------- the demonstration program ----------

/** where each instruction sits on the tape. A real program: runTape() below executes exactly this. */
export const PROGRAM = Object.freeze([
  // beat 2: head 0 right and back, head 1 right and back, then head 1 left once more, past the start
  [12, OP.H0_RIGHT], [16, OP.H0_LEFT], [20, OP.H1_RIGHT], [24, OP.H1_LEFT], [28, OP.H1_LEFT],
  // beat 3: up, then down
  [40, OP.INC], [46, OP.DEC],
  // beat 4: head 0 to head 1, head 1 one step left (onto a different byte), head 1 to head 0
  [58, OP.PUT], [66, OP.H1_LEFT], [74, OP.GET],
  // beat 5: a loop that moves both heads and copies one byte each pass, until head 0 reads 0
  [90, OP.OPEN], [91, OP.H0_RIGHT], [92, OP.H1_LEFT], [93, OP.PUT], [94, OP.CLOSE],
].map(([cell, op]) => Object.freeze({ cell, op })));
/** the byte that ends the loop: head 0 reaches this cell on the fourth pass and reads 0. */
export const LOOP_STOP_CELL = 4;
export const DEMO_SEED = 302;

/** when each executed instruction happens on screen (real seconds), in execution order. */
export const SCHEDULE = Object.freeze([
  11.2, 12.5, 13.8, 15.0, 16.2,
  20.0, 22.4,
  28.0, 30.0, 30.6,
  34.1,
  34.7, 35.25, 35.8, 36.35,
  36.9, 37.32, 37.74, 38.16,
  38.6, 38.96, 39.32, 39.68,
  40.1, 40.46, 40.82, 41.18,
]);

const TIMES = Object.freeze({
  tapeIn: [0.3, 1.3],
  litFrom: 1.8, litStep: 0.14, litDur: 0.4, litSettle: [7.2, 8.6], litRest: 0.45,
  counterIn: [2.4, 3.2], counterDim: [8.7, 9.6], counterRest: 0.5,
  rowsFrom: 3.0, rowsStep: 0.1, rowsDur: 0.5, rowsIntro: 0.85,
  pointerIn: [5.4, 6.0], pointerStart: 6.0, pointerOut: [42.6, 43.2], pointerEnd: 43.2,
  headsIn: [[9.5, 10.3], [9.9, 10.7]],
  hop: 0.2,
  wrapDur: 1.1, wrapCells: 2.5,
  packetMax: 1.5,
});

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
function needDemo(demo) {
  if (!demo || demo.isDemo !== true) throw new TypeError(`${WHO}: a demo from buildDemo(rng) is required`);
}
function needHead(h) {
  if (h !== 0 && h !== 1) throw new RangeError(`${WHO}: head must be 0 or 1, got ${String(h)}`);
}

/**
 * runTape(bytes, { limit }) -> { events, halt, steps, final }
 * the engine's rules as the storyboard states them: both heads and the reading pointer start at byte 0, heads
 * wrap, the pointer moves right one byte per step, and the run ends when the pointer leaves the tape, meets
 * an unmatched bracket or reaches the step limit. Only executed instructions are recorded as events.
 */
export function runTape(bytes, { limit = STEP_LIMIT } = {}) {
  const ok = bytes && (Array.isArray(bytes) || ArrayBuffer.isView(bytes)) && bytes.length >= 1;
  if (!ok) throw new TypeError(`${WHO}: runTape needs a non-empty array of bytes`);
  for (const b of bytes) byteKind(b);
  if (!Number.isInteger(limit) || limit < 0) throw new RangeError(`${WHO}: limit must be a whole number of steps, got ${String(limit)}`);
  const tape = Uint8Array.from(bytes);
  const n = tape.length;
  const opOf = new Map(OPS.map((o, i) => [o.byte, i]));
  const match = (from, dir) => {
    let depth = 0;
    for (let p = from; p >= 0 && p < n; p += dir) {
      const o = opOf.get(tape[p]);
      if (o === OP.OPEN) depth += 1;
      else if (o === OP.CLOSE) depth -= 1;
      if (depth === 0) return p;
    }
    return -1;
  };
  let pc = 0, h0 = 0, h1 = 0, steps = 0, halt = null;
  const events = [];
  while (halt === null) {
    if (pc < 0 || pc >= n) { halt = 'left the tape'; break; }
    if (steps >= limit) { halt = 'step limit'; break; }
    steps += 1;
    const op = opOf.get(tape[pc]);
    if (op !== undefined) {
      const ev = { step: steps - 1, pc, op, h0From: h0, h1From: h1, head: null, wrap: false, write: null, jump: null, tested: null };
      if (op === OP.H0_LEFT) { ev.head = 0; ev.wrap = h0 === 0; h0 = (h0 + n - 1) % n; }
      else if (op === OP.H0_RIGHT) { ev.head = 0; ev.wrap = h0 === n - 1; h0 = (h0 + 1) % n; }
      else if (op === OP.H1_LEFT) { ev.head = 1; ev.wrap = h1 === 0; h1 = (h1 + n - 1) % n; }
      else if (op === OP.H1_RIGHT) { ev.head = 1; ev.wrap = h1 === n - 1; h1 = (h1 + 1) % n; }
      else if (op === OP.DEC) { tape[h0] = (tape[h0] + BYTE_VALUES - 1) % BYTE_VALUES; ev.write = { cell: h0, value: tape[h0], from: null }; }
      else if (op === OP.INC) { tape[h0] = (tape[h0] + 1) % BYTE_VALUES; ev.write = { cell: h0, value: tape[h0], from: null }; }
      else if (op === OP.PUT) { tape[h1] = tape[h0]; ev.write = { cell: h1, value: tape[h1], from: h0 }; }
      else if (op === OP.GET) { tape[h0] = tape[h1]; ev.write = { cell: h0, value: tape[h0], from: h1 }; }
      else {
        ev.tested = tape[h0];
        const jumps = op === OP.OPEN ? tape[h0] === 0 : tape[h0] !== 0;
        if (jumps) {
          const m = match(pc, op === OP.OPEN ? 1 : -1);
          if (m < 0) halt = 'unmatched bracket';
          else { ev.jump = m; pc = m; }
        }
      }
      ev.h0 = h0;
      ev.h1 = h1;
      events.push(ev);
    }
    pc += 1;
  }
  return { events, halt, steps, final: tape };
}

/**
 * buildDemo(rng) -> the frozen demonstration: initial bytes, the executed events with their screen times,
 * and lookups the time cues use. rng is ctx.rng (the seeded factory); nothing else is random.
 */
export function buildDemo(rng) {
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: buildDemo needs the seeded rng factory`);
  const r = rng(DEMO_SEED);
  if (typeof r !== 'function') throw new TypeError(`${WHO}: rng(seed) must return a function`);
  const filler = () => {
    for (let k = 0; k < 4096; k++) {
      const b = 1 + Math.floor(r() * (BYTE_VALUES - 1));
      if (Number.isInteger(b) && b > 0 && b < BYTE_VALUES - 1 && byteKind(b) === 'other' && byteKind(b + 1) === 'other') return b;
    }
    throw new Error(`${WHO}: the rng gave no usable filler byte`);
  };
  const initial = new Uint8Array(N);
  const programCells = new Set(PROGRAM.map((p) => p.cell));
  for (let i = 0; i < N; i++) {
    const zero = r() < 0.12 && i > 8 && i < N - 8;
    const b = filler();
    initial[i] = zero ? 0 : b;
  }
  // the bytes the heads read must tell apart: head 0's first cells differ, and so do the two far-end cells
  const distinct = [0, 1, 2, 3, N - 2, N - 1];
  for (let k = 0; k < distinct.length; k++) {
    let tries = 0;
    while (distinct.slice(0, k).some((c) => initial[c] === initial[distinct[k]])) {
      initial[distinct[k]] = filler();
      if (++tries > 4096) throw new Error(`${WHO}: could not draw distinct filler bytes`);
    }
  }
  initial[LOOP_STOP_CELL] = 0;
  for (const p of PROGRAM) initial[p.cell] = OPS[p.op].byte;

  const run = runTape(initial);
  if (run.halt !== 'left the tape') throw new Error(`${WHO}: the demonstration should run off the end of the tape, but it stopped with "${run.halt}"`);
  if (run.events.length !== SCHEDULE.length) throw new Error(`${WHO}: ${run.events.length} instructions ran but the schedule has ${SCHEDULE.length} times`);
  const events = run.events.map((ev, k) => {
    const T = SCHEDULE[k];
    const gap = k + 1 < SCHEDULE.length ? SCHEDULE[k + 1] - T : 1;
    if (!(gap > 0)) throw new Error(`${WHO}: schedule times must increase (at ${k})`);
    if (ev.write && programCells.has(ev.write.cell)) throw new Error(`${WHO}: the demonstration must not overwrite its own instructions (cell ${ev.write.cell})`);
    const copy = ev.write !== null && ev.write.from !== null;
    const dur = ev.head !== null ? (ev.wrap ? TIMES.wrapDur : Math.min(0.35, 0.6 * gap)) : copy ? Math.min(TIMES.packetMax, 0.75 * gap) : Math.min(0.12, 0.3 * gap);
    return Object.freeze({ ...ev, k, T, gap, dur, copy, land: ev.write ? T + dur : null, write: ev.write && Object.freeze(ev.write) });
  });
  const cellsOf = [new Set([0]), new Set([0])];
  for (const ev of events) { cellsOf[0].add(ev.h0); cellsOf[1].add(ev.h1); }
  const values = cellsOf.map((cells) => {
    const out = new Set();
    for (const c of cells) {
      out.add(initial[c]);
      for (const ev of events) if (ev.write && ev.write.cell === c) out.add(ev.write.value);
    }
    return Object.freeze([...out].sort((a, b) => a - b));
  });
  return Object.freeze({
    isDemo: true,
    initial,
    final: run.final,
    steps: run.steps,
    halt: run.halt,
    events: Object.freeze(events),
    moves: Object.freeze([0, 1].map((h) => Object.freeze(events.filter((e) => e.head === h)))),
    writes: Object.freeze(events.filter((e) => e.write !== null)),
    copies: Object.freeze(events.filter((e) => e.copy)),
    jumps: Object.freeze(events.filter((e) => e.jump !== null)),
    /** every value a head's readout can ever show, so the scene can make its labels up front. */
    values: Object.freeze(values),
    programCells: Object.freeze([...programCells].sort((a, b) => a - b)),
  });
}

// ---------- time cues ----------

/** the bytes on the tape at time t: the initial bytes with every write that has landed. */
export function bytesAt(demo, t) {
  needDemo(demo); needT(t);
  const out = Uint8Array.from(demo.initial);
  for (const ev of demo.writes) if (t >= ev.land) out[ev.write.cell] = ev.write.value;
  return out;
}

export function tapeAlpha(t) {
  needT(t);
  return seg(t, TIMES.tapeIn[0], TIMES.tapeIn[1]);
}

/** how far instruction j (program order) has lit in beat 1; also drives its character label. */
export function charAlpha(t, j) {
  needT(t);
  if (!Number.isInteger(j) || j < 0 || j >= PROGRAM.length) throw new RangeError(`${WHO}: instruction index must be 0 to ${PROGRAM.length - 1}, got ${String(j)}`);
  const a = TIMES.litFrom + j * TIMES.litStep;
  return seg(t, a, a + TIMES.litDur);
}

/** a pulse around an event: quick rise just before T, full at T, gone by T + fall. */
function pulse(t, T, hold, fall) {
  return t >= T ? 1 - seg(t, T + hold, T + fall) : seg(t, T - 0.12, T);
}

/** the reading pointer: fractional cell position and opacity. */
export function pointerState(demo, t) {
  needDemo(demo); needT(t);
  const ev = demo.events;
  const alpha = seg(t, TIMES.pointerIn[0], TIMES.pointerIn[1]) * (1 - seg(t, TIMES.pointerOut[0], TIMES.pointerOut[1]));
  const last = ev[ev.length - 1];
  let u;
  if (t >= last.T) {
    // after the last instruction: glide right and off the end of the tape (the run ends there)
    u = lerp(last.pc, N + 1, easeIO(seg(t, last.T + 0.3, TIMES.pointerEnd)));
  } else {
    let k = 0;
    while (ev[k].T < t) k += 1;            // first event at or after t
    const prev = k > 0 ? ev[k - 1] : null;
    const cur = ev[k];
    const jumped = prev !== null && prev.jump !== null;
    const from = prev === null ? 0 : jumped ? prev.jump : prev.pc;
    const t0 = prev === null ? TIMES.pointerStart : prev.T + (jumped ? TIMES.hop : 0) + Math.min(0.3, 0.3 * prev.gap);
    const t1 = cur.T - Math.min(0.2, 0.2 * (prev === null ? 1 : prev.gap));
    u = lerp(from, cur.pc, easeIO(seg(t, t0, Math.max(t1, t0 + 1e-3))));
    if (jumped && t < prev.T + TIMES.hop) u = lerp(prev.pc, prev.jump, easeIO(seg(t, prev.T, prev.T + TIMES.hop)));
  }
  return { u, alpha };
}

/** how visible jump q's arc is (the accent path from the closing bracket back to the opening one). */
export function jumpAlpha(demo, t, q) {
  needDemo(demo); needT(t);
  const ev = Number.isInteger(q) ? demo.jumps[q] : undefined;
  if (!ev) throw new RangeError(`${WHO}: jump index must be 0 to ${demo.jumps.length - 1}, got ${String(q)}`);
  return t >= ev.T ? 1 - seg(t, ev.T + 0.5 * ev.gap, ev.T + Math.max(0.9 * ev.gap, 0.4)) : 0;
}

/** head h: fractional cell position (off the tape during a wrap), the cell it is on, and opacity. */
export function headState(demo, h, t) {
  needDemo(demo); needHead(h); needT(t);
  const [a0, a1] = TIMES.headsIn[h];
  let alpha = seg(t, a0, a1);
  let cell = 0;
  let u = 0;
  let m = null;
  for (const ev of demo.moves[h]) { if (ev.T <= t) m = ev; else break; }
  if (m !== null) {
    const from = h === 0 ? m.h0From : m.h1From;
    const to = h === 0 ? m.h0 : m.h1;
    const s = easeIO(seg(t, m.T, m.T + m.dur));
    if (!m.wrap) {
      u = lerp(from, to, s);
    } else {
      const dir = to > from ? -1 : 1;      // a wrap to the far end leaves in the direction of the step
      if (s < 0.5) { u = from + dir * TIMES.wrapCells * (s * 2); alpha *= 1 - s * 2; }
      else { u = to - dir * TIMES.wrapCells * (1 - (s - 0.5) * 2); alpha *= (s - 0.5) * 2; }
    }
    cell = s < 0.5 ? from : to;
  }
  return { u, cell, alpha };
}

/** how much of head 1's stem shows when the heads are dx apart: none while its line would cross head 0's label. */
export function stemClear(dx) {
  if (typeof dx !== 'number' || !Number.isFinite(dx) || dx < 0) throw new RangeError(`${WHO}: distance must be a finite number of 0 or more, got ${String(dx)}`);
  return seg(dx, 0.7, 1.2);
}

/** the readout next to head h: the byte under it now, opacity, and a short pop when that byte is written. */
export function readoutState(demo, h, t) {
  needDemo(demo); needHead(h); needT(t);
  const head = headState(demo, h, t);
  const b = meta.beats[2].t;
  let pop = 0;
  for (const ev of demo.writes) {
    if (ev.write.cell === head.cell && t >= ev.land) pop = Math.max(pop, 1 - seg(t, ev.land, ev.land + 0.5));
  }
  return { value: bytesAt(demo, t)[head.cell], alpha: seg(t, b + 0.1, b + 0.7) * head.alpha, pop };
}

/** copy q (in execution order): how visible its arc is and how far the packet has travelled. */
export function copyState(demo, t, q) {
  needDemo(demo); needT(t);
  const ev = Number.isInteger(q) ? demo.copies[q] : undefined;
  if (!ev) throw new RangeError(`${WHO}: copy index must be 0 to ${demo.copies.length - 1}, got ${String(q)}`);
  const fade = Math.min(0.5, 0.4 * ev.gap);
  const alpha = t < ev.T ? 0 : seg(t, ev.T, ev.T + Math.min(0.1, 0.2 * ev.dur)) * (1 - seg(t, ev.land + 0.2 * fade, ev.land + fade));
  return { alpha, progress: easeIO(seg(t, ev.T, ev.land)), packet: t >= ev.T && t <= ev.land ? 1 : 0 };
}

/**
 * per-cell highlight for the strip: level 0..1 toward a tone. instruction cells light in the accent in
 * beat 1 and pulse when executed; the cell under a head is attention coloured; a written cell flashes accent.
 */
export function cellLook(demo, t) {
  needDemo(demo); needT(t);
  const level = new Float32Array(N);
  const tone = new Array(N).fill('flow');
  const rest = lerp(1, TIMES.litRest, seg(t, TIMES.litSettle[0], TIMES.litSettle[1]));
  PROGRAM.forEach((p, j) => { level[p.cell] = charAlpha(t, j) * rest; });
  for (const ev of demo.events) level[ev.pc] = Math.max(level[ev.pc], pulse(t, ev.T, 0.15, 0.7));
  for (const h of [0, 1]) {
    const s = headState(demo, h, t);
    const lv = 0.85 * s.alpha;
    if (lv > level[s.cell]) { level[s.cell] = lv; tone[s.cell] = 'attention'; }
  }
  for (const ev of demo.writes) {
    if (t < ev.land) continue;
    const lv = lerp(1, 0.4, seg(t, ev.land, ev.land + 1.0));
    const c = ev.write.cell;
    if (lv >= level[c] || lv > 0.5) { level[c] = Math.max(level[c], lv); tone[c] = 'flow'; }
  }
  return { level, tone };
}

/** table row r: opacity (lit pair 1, others dim) and the accent mark that flashes when its instruction runs. */
export function rowState(demo, t, r) {
  needDemo(demo); needT(t);
  const { y } = rowPos(r);                  // also checks r
  const a = TIMES.rowsFrom + r * TIMES.rowsStep;
  const shown = seg(t, a, a + TIMES.rowsDur);
  let lit = 0;
  for (let b = 1; b < meta.beats.length; b++) {
    if (!BEAT_OPS[b].includes(r)) continue;
    const from = meta.beats[b].t;
    const to = b + 1 < meta.beats.length ? meta.beats[b + 1].t : Infinity;
    lit = Math.max(lit, seg(t, from - 0.2, from + 0.3) * (to === Infinity ? 1 : 1 - seg(t, to - 0.2, to + 0.3)));
  }
  const focus = lerp(DIM_ROW, 1, lit);
  const base = lerp(TIMES.rowsIntro, focus, seg(t, meta.beats[1].t - 0.2, meta.beats[1].t + 0.3));
  let mark = 0;
  for (const ev of demo.events) if (ev.op === r) mark = Math.max(mark, pulse(t, ev.T, 0.3, 0.8));
  return { y, opacity: Math.max(base, mark) * shown, mark: mark * shown };
}

/** the "10 of 256" counter: full in beat 1, then it steps back. */
export function counterAlpha(t) {
  needT(t);
  return seg(t, TIMES.counterIn[0], TIMES.counterIn[1]) * lerp(1, TIMES.counterRest, seg(t, TIMES.counterDim[0], TIMES.counterDim[1]));
}

/** the "illustrative bytes" tag: up with the tape and kept. */
export function tagAlpha(t) {
  needT(t);
  return 0.9 * seg(t, TIMES.tapeIn[1], TIMES.tapeIn[1] + 0.6);
}
