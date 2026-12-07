// Timeline math: pure functions of time, no clocks, no unseeded randomness.
// Ported from the approved spike (reference/spike-scene3.html) with input validation added.

const isNum = (x) => typeof x === 'number' && !Number.isNaN(x);
const isFinite_ = (x) => typeof x === 'number' && Number.isFinite(x);

function needNum(x, name) {
  if (!isNum(x)) throw new TypeError(`${name} must be a number (not NaN), got ${String(x)}`);
}
function needFinite(x, name) {
  if (!isFinite_(x)) throw new TypeError(`${name} must be a finite number, got ${String(x)}`);
}

/** Clamp x into [a, b]. NaN or non-numbers throw TypeError; a > b throws RangeError. */
export function clamp(x, a = 0, b = 1) {
  needNum(x, 'x');
  needNum(a, 'a');
  needNum(b, 'b');
  if (a > b) throw new RangeError(`clamp bounds reversed: a=${a} > b=${b}`);
  return Math.min(b, Math.max(a, x));
}

/**
 * Progress of t through [a, b] as 0..1. When b === a it is a step at a
 * (0 before a, 1 at and after a). b < a throws RangeError. a and b must be finite;
 * t may be +-Infinity (clamps to 1 / 0), like clamp, easeIO and hermitePath.
 */
export function seg(t, a, b) {
  needNum(t, 't');
  needFinite(a, 'a');
  needFinite(b, 'b');
  if (b < a) throw new RangeError(`seg end before start: a=${a}, b=${b}`);
  if (b === a) return t >= a ? 1 : 0;
  return Math.min(1, Math.max(0, (t - a) / (b - a)));
}

/** Cubic ease in-out. Input is clamped to 0..1. */
export function easeIO(x) {
  needNum(x, 'x');
  x = Math.min(1, Math.max(0, x));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Cubic ease out. Input is clamped to 0..1. */
export function easeOut(x) {
  needNum(x, 'x');
  x = Math.min(1, Math.max(0, x));
  return 1 - Math.pow(1 - x, 3);
}

/** Linear interpolation. u is not clamped (extrapolates). */
export function lerp(a, b, u) {
  needNum(a, 'a');
  needNum(b, 'b');
  needNum(u, 'u');
  return a + (b - a) * u;
}

/**
 * Cubic Hermite path through keyframes `{ t, v: number[] }`.
 * Interior tangents are finite differences over the neighbouring keys (so value and first
 * derivative are continuous); tangents at the first and last key are zero. The path passes
 * through every key and clamps to the first/last value outside the key range.
 * Keys are copied, so later mutation of the caller's array does not affect the path.
 * Returns a function t -> fresh number[].
 */
export function hermitePath(keys) {
  if (!Array.isArray(keys)) throw new TypeError('hermitePath: keys must be an array');
  if (keys.length < 2) throw new RangeError(`hermitePath: need at least 2 keys, got ${keys.length}`);
  const ts = [];
  const vs = [];
  let dim = -1;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];   // index loop, not forEach: forEach skips holes in sparse arrays
    if (k === null || typeof k !== 'object') throw new TypeError(`hermitePath: key ${i} must be an object`);
    if (!isFinite_(k.t)) throw new TypeError(`hermitePath: key ${i} t must be a finite number`);
    if (!Array.isArray(k.v)) throw new TypeError(`hermitePath: key ${i} v must be an array`);
    for (let c = 0; c < k.v.length; c++) {
      if (!isFinite_(k.v[c])) throw new TypeError(`hermitePath: key ${i} v[${c}] must be a finite number`);
    }
    if (k.v.length === 0) throw new RangeError(`hermitePath: key ${i} v is empty`);
    if (dim === -1) dim = k.v.length;
    else if (k.v.length !== dim) throw new RangeError(`hermitePath: key ${i} v has length ${k.v.length}, expected ${dim}`);
    if (i > 0 && !(k.t > ts[i - 1])) throw new RangeError(`hermitePath: key ${i} t=${k.t} is not greater than previous t=${ts[i - 1]}`);
    ts.push(k.t);
    vs.push(k.v.slice());
  }

  const n = ts.length;
  const tangent = (idx, c) => (idx <= 0 || idx >= n - 1)
    ? 0
    : (vs[idx + 1][c] - vs[idx - 1][c]) / (ts[idx + 1] - ts[idx - 1]);

  return function path(t) {
    needNum(t, 't');
    if (t <= ts[0]) return vs[0].slice();
    if (t >= ts[n - 1]) return vs[n - 1].slice();
    let s = 0;
    while (s < n - 2 && t > ts[s + 1]) s++;
    const h = ts[s + 1] - ts[s];
    const u = (t - ts[s]) / h;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const out = new Array(dim);
    for (let c = 0; c < dim; c++) {
      out[c] = h00 * vs[s][c] + h10 * tangent(s, c) * h + h01 * vs[s + 1][c] + h11 * tangent(s + 1, c) * h;
    }
    // Exact at keys: at u=0 / u=1 the basis gives p0 / p1 up to rounding; snap to the key value.
    if (t === ts[s]) return vs[s].slice();
    if (t === ts[s + 1]) return vs[s + 1].slice();
    return out;
  };
}

const FADE_IN = 0.55;
const FADE_OUT = 0.4;

/**
 * Which caption beat is showing at time t and how opaque it is.
 * Beats are `{ t, end?, tag, caption }`, sorted by strictly increasing t; `end` defaults to the
 * next beat's t (or `duration` for the last beat). A beat is active on the half-open range
 * [t, end), so at a shared boundary the next beat wins. If explicit ends make beats overlap, the
 * latest-starting active beat wins. Returns `{ index, alpha }`; `{ index: -1, alpha: 0 }` when no
 * beat is active. Alpha fades in over 0.55 s (ease-out) and out over 0.4 s (linear), as in the spike.
 */
export function captionState(beats, t, duration) {
  if (!Array.isArray(beats)) throw new TypeError('captionState: beats must be an array');
  needFinite(t, 't');
  needFinite(duration, 'duration');
  const ends = [];
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if (b === null || typeof b !== 'object') throw new TypeError(`captionState: beat ${i} must be an object`);
    if (!isFinite_(b.t)) throw new TypeError(`captionState: beat ${i} t must be a finite number`);
    if (b.end !== undefined && !isFinite_(b.end)) throw new TypeError(`captionState: beat ${i} end must be a finite number`);
    if (i > 0 && !(b.t > beats[i - 1].t)) throw new RangeError(`captionState: beat ${i} t=${b.t} is not after beat ${i - 1}`);
  }
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const end = b.end !== undefined ? b.end : (i + 1 < beats.length ? beats[i + 1].t : duration);
    if (!(end > b.t)) throw new RangeError(`captionState: beat ${i} ends at ${end}, not after its start ${b.t}`);
    ends.push(end);
  }

  let index = -1;
  for (let i = 0; i < beats.length; i++) {
    if (t >= beats[i].t && t < ends[i]) index = i;
  }
  if (index < 0) return { index: -1, alpha: 0 };
  const start = beats[index].t, end = ends[index];
  const alpha = Math.min(easeOut(seg(t, start, start + FADE_IN)), 1 - seg(t, end - FADE_OUT, end));
  return { index, alpha };
}

/** mulberry32 PRNG. Returns a generator of floats in [0, 1). Seed must be a finite number (truncated to int32). */
export function seededRng(seed) {
  needFinite(seed, 'seed');
  let a = seed | 0;
  return function () {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
