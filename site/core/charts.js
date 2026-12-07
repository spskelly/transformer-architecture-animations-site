// Chart math for the scenes: axis scales, Wilson confidence intervals, number formatting.
// Pure functions, no DOM, no randomness.

function assertFiniteNumber(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new TypeError(`${name} must be a finite number, got ${String(v)}`);
  }
}

function assertScaleConfig(cfg, fnName) {
  if (cfg === null || typeof cfg !== 'object') {
    throw new TypeError(`${fnName} needs a { min, max, size } object`);
  }
  const { min, max, size } = cfg;
  assertFiniteNumber(min, `${fnName}.min`);
  assertFiniteNumber(max, `${fnName}.max`);
  assertFiniteNumber(size, `${fnName}.size`);
  if (max <= min) throw new RangeError(`${fnName}: max (${max}) must be greater than min (${min})`);
  if (size <= 0) throw new RangeError(`${fnName}: size (${size}) must be positive`);
  return { min, max, size };
}

// Log axis. Maps min -> 0 and max -> size, with equal distance per factor of 10. Used where values
// span several orders of magnitude (e.g. 0.862 down to 0.0000765), which a linear axis would squash
// into the same pixel. Values outside [min, max] throw instead of being clamped, so a bad number
// shows up as an error and not as a bar quietly drawn at the edge.
export function logScale(cfg) {
  const { min, max, size } = assertScaleConfig(cfg, 'logScale');
  if (min <= 0) throw new RangeError(`logScale: min (${min}) must be greater than 0`);
  const lo = Math.log10(min);
  const span = Math.log10(max) - lo;
  // min < max can still give a zero span after log10 rounding (ulp-adjacent values), which would map every v to NaN.
  if (!Number.isFinite(span) || span <= 0) throw new RangeError(`logScale: [${min}, ${max}] is too narrow to scale`);
  return (v) => {
    assertFiniteNumber(v, 'logScale value');
    if (v <= 0) throw new RangeError(`logScale: value ${v} must be greater than 0`);
    if (v < min || v > max) throw new RangeError(`logScale: value ${v} is outside [${min}, ${max}]`);
    return ((Math.log10(v) - lo) / span) * size;
  };
}

// Linear axis. Maps min -> 0 and max -> size. Out-of-domain values throw, same as logScale.
export function linearScale(cfg) {
  const { min, max, size } = assertScaleConfig(cfg, 'linearScale');
  const span = max - min;
  // Opposite-sign huge bounds overflow to Infinity, which would map every v to NaN or 0.
  if (!Number.isFinite(span) || span <= 0) throw new RangeError(`linearScale: [${min}, ${max}] has an unusable span`);
  return (v) => {
    assertFiniteNumber(v, 'linearScale value');
    if (v < min || v > max) throw new RangeError(`linearScale: value ${v} is outside [${min}, ${max}]`);
    return ((v - min) / span) * size;
  };
}

function assertCounts(k, n) {
  if (!Number.isInteger(k)) throw new TypeError(`k must be an integer, got ${String(k)}`);
  if (!Number.isInteger(n)) throw new TypeError(`n must be an integer, got ${String(n)}`);
  if (n < 1) throw new RangeError(`n must be at least 1, got ${n}`);
  if (k < 0) throw new RangeError(`k must not be negative, got ${k}`);
  if (k > n) throw new RangeError(`k (${k}) must not exceed n (${n})`);
}

// Why Wilson and not the "normal approximation" (p +/- z*sqrt(p(1-p)/n))? The normal formula treats
// the uncertainty as symmetric around the observed rate, so near 0% or 100%, or with few trials, it
// can reach below 0 or above 1 (impossible for a proportion), and it collapses to a zero-width
// interval when k = 0 or k = n (claiming certainty from a finite sample). The Wilson score interval
// asks a different question: which true rates would make this result unsurprising? Its bounds are
// always inside [0, 1], it is lopsided toward the middle when p is extreme (as it should be), and it
// stays honest at small n. Returns [lo, hi] as proportions (0..1); z = 1.96 gives 95% coverage.
export function wilson(k, n, z = 1.96) {
  assertCounts(k, n);
  assertFiniteNumber(z, 'z');
  if (z <= 0) throw new RangeError(`z must be positive, got ${z}`);
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  // At k = 0 the lower bound is exactly 0 and at k = n the upper is exactly 1; floating point
  // noise can leave +/-1e-17 there, so pin those and clamp the rest.
  const lo = k === 0 ? 0 : Math.max(0, center - half);
  const hi = k === n ? 1 : Math.min(1, center + half);
  return [lo, hi];
}

// k out of n as a percentage (0..100), unrounded. Same input rules as wilson.
export function pct(k, n) {
  assertCounts(k, n);
  return (k / n) * 100;
}

// Compact scientific notation with 3 significant digits: 0.000451 -> "4.51e-4". Zero is "0".
export function formatSci(v) {
  assertFiniteNumber(v, 'formatSci value');
  if (v === 0) return '0';
  return v.toExponential(2);
}
