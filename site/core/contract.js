// Scene contract: the meta shape every scene declares and the defineScene wrapper that
// refuses to build a scene whose meta is malformed. Pure functions, no I/O, no randomness.
//
// Meta: { id, series, number, title, kind, duration, beats, camera, claims?, axis?, pending?, cameraSway? }
//   cameraSway  optional 0..1, scales the runner camera sway amplitude (default 1; figure scenes lower it)
//   id        /^s[123]-\d{2}-[a-z0-9-]+$/
//   series    1 | 2 | 3
//   number    integer >= 0
//   kind      'teaching' | 'results'
//   duration  finite seconds, 0 < duration <= 180
//   beats     [{ t, end?, tag, caption, plain, terms? }], t strictly increasing, 0 <= t < duration,
//             t < end <= duration when end is given
//             caption is the detail track; plain (required, non-empty) is the plain track the viewer sees by default;
//             terms (optional) names up to 2 glossary keys (core/glossary.js, this series) for first-use chips
//   camera    [{ t, pos:[x,y,z], target:[x,y,z] }], >= 2 keys, strictly increasing t,
//             first t = 0, last t = duration
//
// build(ctx) -> { update(t, env:{theme}), dispose() }
//   ctx = { THREE, root, theme, materials, rng:(seed)=>()=>number, data }
//   data is null for series 1 and the frozen core/data.js loadSeries2 view of data/series2.json for series 2
//
// validateMeta never throws, even for hostile input such as a throwing getter: it returns every
// problem it finds as { rule, message } (the same Issue shape as core/guardrails.js).
// Meta objects are closed: unknown keys on meta, beats and camera keys are issues, so a typo
// such as `clams` cannot silently drop a requirement.

import { lintCaption, requireCaveats } from './guardrails.js';
import { lookupTerm } from './glossary.js';

/** @typedef {{ rule: string, message: string }} Issue */

export const ID_PATTERN = /^s[1-6]-\d{2}-[a-z0-9-]+$/;
export const KINDS = Object.freeze(['teaching', 'results']);
export const AXES = Object.freeze(['log', 'linear']);
export const MAX_DURATION = 180;
const PLAYERS = Object.freeze(['classic', 'interactive']);

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isText = (x) => typeof x === 'string' && x.trim().length > 0;
// Index loop on purpose: Array.prototype.every/forEach skip holes, so [0, , 1] would pass.
function isVec3(v) {
  if (!Array.isArray(v) || v.length !== 3) return false;
  for (let i = 0; i < 3; i++) if (!isNum(v[i])) return false;
  return true;
}

const META_KEYS = Object.freeze(['id', 'series', 'number', 'title', 'kind', 'duration', 'beats', 'camera', 'claims', 'axis', 'pending', 'cameraSway', 'player']);
const BEAT_KEYS = Object.freeze(['t', 'end', 'tag', 'caption', 'plain', 'terms']);
export const MAX_BEAT_TERMS = 2;
const CAMERA_KEYS = Object.freeze(['t', 'pos', 'target']);

function checkKeys(obj, allowed, where, add) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) add('unknown-key', `${where} has unknown key ${JSON.stringify(k)} (allowed: ${allowed.join(', ')})`);
  }
}

function show(v) {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

/**
 * Validate a scene meta. Collects all issues rather than stopping at the first.
 * @param {unknown} meta
 * @returns {Issue[]}
 */
export function validateMeta(meta) {
  try {
    return collectIssues(meta);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return [{ rule: 'meta', message: `meta could not be read: ${why}` }];
  }
}

function collectIssues(meta) {
  if (!isObj(meta)) {
    return [{ rule: 'meta', message: `meta must be an object, got ${show(meta)}` }];
  }
  /** @type {Issue[]} */
  const issues = [];
  const add = (rule, message) => issues.push({ rule, message });

  checkKeys(meta, META_KEYS, 'meta', add);

  if (typeof meta.id !== 'string' || !ID_PATTERN.test(meta.id)) {
    add('id', `id must match ${ID_PATTERN} (for example "s1-03-grid"), got ${show(meta.id)}`);
  }
  const seriesOk = Number.isInteger(meta.series) && meta.series >= 1 && meta.series <= 6;
  if (!seriesOk) add('series', `series must be an integer from 1 to 6, got ${show(meta.series)}`);
  const numberOk = Number.isInteger(meta.number) && meta.number >= 0;
  if (!numberOk) add('number', `number must be an integer >= 0, got ${show(meta.number)}`);
  // The id embeds series and number ("s1-03-grid"); they must agree. Skipped when any of the
  // three is itself invalid, so one mistake is one issue.
  if (typeof meta.id === 'string' && ID_PATTERN.test(meta.id)) {
    if (seriesOk && !meta.id.startsWith(`s${meta.series}-`)) {
      add('id-series', `id ${show(meta.id)} does not start with "s${meta.series}-" for series ${meta.series}`);
    }
    if (numberOk && Number(meta.id.slice(3, 5)) !== meta.number) {
      add('id-number', `id ${show(meta.id)} carries number ${Number(meta.id.slice(3, 5))} but number is ${meta.number}`);
    }
  }
  if (!isText(meta.title)) {
    add('title', `title must be a non-empty string, got ${show(meta.title)}`);
  }
  if (!KINDS.includes(meta.kind)) {
    add('kind', `kind must be one of ${KINDS.join(', ')}, got ${show(meta.kind)}`);
  }
  const durationOk = isNum(meta.duration) && meta.duration > 0 && meta.duration <= MAX_DURATION;
  if (!durationOk) {
    add('duration', `duration must be a number of seconds with 0 < duration <= ${MAX_DURATION}, got ${show(meta.duration)}`);
  }
  const duration = durationOk ? meta.duration : null;

  checkBeats(meta.beats, duration, seriesOk ? meta.series : null, add);
  checkCamera(meta.camera, duration, add);

  if (meta.cameraSway !== undefined && (typeof meta.cameraSway !== 'number' || !Number.isFinite(meta.cameraSway) || meta.cameraSway < 0 || meta.cameraSway > 1)) {
    add('cameraSway', `cameraSway must be a number from 0 (still camera) to 1 (default sway) when present, got ${show(meta.cameraSway)}`);
  }
  if (meta.axis !== undefined && !AXES.includes(meta.axis)) {
    add('axis', `axis must be one of ${AXES.join(', ')} when present, got ${show(meta.axis)}`);
  }
  if (meta.pending !== undefined && typeof meta.pending !== 'boolean') {
    add('pending', `pending must be a boolean when present, got ${show(meta.pending)}`);
  }
  if (meta.player !== undefined && !PLAYERS.includes(meta.player)) {
    add('player', `player must be one of ${PLAYERS.join(', ')} when present, got ${show(meta.player)}`);
  }

  let claims = meta.claims;
  if (claims !== undefined) {
    if (!Array.isArray(claims)) {
      add('claims', `claims must be an array of strings when present, got ${show(claims)}`);
      claims = undefined;
    } else {
      const clean = [];
      let bad = false;
      for (let i = 0; i < claims.length; i++) {
        if (typeof claims[i] === 'string') clean.push(claims[i]);
        else bad = true;
      }
      if (bad) add('claims', 'claims must contain only strings');
      claims = clean;
    }
  }

  // Guardrails: caption lint on every text the viewer reads, then per-claim caveats.
  const lint = (where, text) => {
    for (const i of lintCaption(text)) add(i.rule, `${where}: ${i.message}`);
  };
  if (typeof meta.title === 'string') lint('title', meta.title);
  if (Array.isArray(meta.beats)) {
    const usedTerms = new Set();
    for (let i = 0; i < meta.beats.length; i++) {
      const b = meta.beats[i];
      if (!isObj(b)) continue;
      if (typeof b.tag === 'string') lint(`beats[${i}].tag`, b.tag);
      if (typeof b.caption === 'string') lint(`beats[${i}].caption`, b.caption);
      if (typeof b.plain === 'string') lint(`beats[${i}].plain`, b.plain);
      if (Array.isArray(b.terms) && seriesOk) for (const k of b.terms) if (typeof k === 'string') usedTerms.add(k);
    }
    // One lint per distinct term, however many beats name it.
    for (const k of usedTerms) {
      const term = lookupTerm(meta.series, k);
      if (term !== null) lint(`glossary ${meta.series}/${k}`, term.def);
    }
  }
  for (const i of requireCaveats({ ...meta, claims })) add(i.rule, i.message);

  return issues;
}

function checkBeats(beats, duration, series, add) {
  if (!Array.isArray(beats)) {
    add('beats', `beats must be an array, got ${show(beats)}`);
    return;
  }
  if (beats.length === 0) {
    add('beats', 'beats must contain at least one beat');
    return;
  }
  let prevT = null;
  // Index loop on purpose: forEach skips holes, so [,,] would pass.
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const at = `beats[${i}]`;
    if (!isObj(b)) {
      add('beat', `${at} must be an object, got ${show(b)}`);
      continue;
    }
    checkKeys(b, BEAT_KEYS, at, add);
    if (!isNum(b.t)) {
      add('beat-t', `${at}.t must be a finite number, got ${show(b.t)}`);
    } else {
      if (b.t < 0) add('beat-t', `${at}.t must be >= 0, got ${b.t}`);
      else if (duration !== null && b.t >= duration) add('beat-t', `${at}.t must be < duration (${duration}), got ${b.t}`);
      if (prevT !== null) {
        if (b.t === prevT) add('beat-duplicate', `${at}.t=${b.t} duplicates the previous beat`);
        else if (b.t < prevT) add('beat-order', `${at}.t=${b.t} is earlier than the previous beat (t=${prevT}); beats must be sorted`);
      }
      prevT = b.t;
    }
    if (b.end !== undefined) {
      if (!isNum(b.end)) {
        add('beat-end', `${at}.end must be a finite number when present, got ${show(b.end)}`);
      } else {
        if (isNum(b.t) && b.end <= b.t) add('beat-end', `${at}.end (${b.end}) must be greater than t (${b.t})`);
        else if (duration !== null && b.end > duration) add('beat-end', `${at}.end (${b.end}) must be <= duration (${duration})`);
      }
    }
    if (!isText(b.tag)) add('beat-tag', `${at}.tag must be a non-empty string, got ${show(b.tag)}`);
    if (!isText(b.caption)) add('beat-caption', `${at}.caption must be a non-empty string, got ${show(b.caption)}`);
    if (b.plain === undefined) add('beat-plain', `${at}.plain is required (the plain caption every viewer sees by default)`);
    else if (!isText(b.plain)) add('beat-plain', `${at}.plain must be a non-empty string, got ${show(b.plain)}`);
    if (b.terms !== undefined) checkTerms(b.terms, series, at, add);
  }
}

function checkTerms(terms, series, at, add) {
  if (!Array.isArray(terms)) {
    add('beat-terms', `${at}.terms must be an array of glossary keys when present, got ${show(terms)}`);
    return;
  }
  if (terms.length > MAX_BEAT_TERMS) add('beat-terms', `${at}.terms has ${terms.length} entries; at most ${MAX_BEAT_TERMS} chips per beat`);
  const seen = new Set();
  // Index loop on purpose: holes must not be skipped.
  for (let i = 0; i < terms.length; i++) {
    const k = terms[i];
    if (typeof k !== 'string' || k.length === 0) {
      add('beat-terms', `${at}.terms[${i}] must be a non-empty string, got ${show(k)}`);
      continue;
    }
    if (seen.has(k)) add('beat-terms', `${at}.terms repeats ${JSON.stringify(k)}`);
    seen.add(k);
    // With an invalid series there is nothing to look up; the series issue already says so.
    if (series !== null && lookupTerm(series, k) === null) {
      add('beat-terms', `${at}.terms[${i}] ${JSON.stringify(k)} is not in the series ${series} glossary`);
    }
  }
}

function checkCamera(camera, duration, add) {
  if (!Array.isArray(camera)) {
    add('camera', `camera must be an array of keys, got ${show(camera)}`);
    return;
  }
  if (camera.length < 2) {
    add('camera', `camera needs at least 2 keys, got ${camera.length}`);
    return;
  }
  let prevT = null;
  for (let i = 0; i < camera.length; i++) {
    const k = camera[i];
    const at = `camera[${i}]`;
    if (!isObj(k)) {
      add('camera-key', `${at} must be an object, got ${show(k)}`);
      continue;
    }
    checkKeys(k, CAMERA_KEYS, at, add);
    if (!isNum(k.t)) {
      add('camera-t', `${at}.t must be a finite number, got ${show(k.t)}`);
    } else {
      if (prevT !== null && k.t <= prevT) {
        add('camera-order', `${at}.t=${k.t} must be greater than the previous key (t=${prevT}); keys must be strictly increasing`);
      }
      prevT = k.t;
    }
    if (!isVec3(k.pos)) add('camera-vec', `${at}.pos must be an array of 3 finite numbers, got ${show(k.pos)}`);
    if (!isVec3(k.target)) add('camera-vec', `${at}.target must be an array of 3 finite numbers, got ${show(k.target)}`);
  }
  const first = camera[0];
  const last = camera[camera.length - 1];
  if (isObj(first) && isNum(first.t) && first.t !== 0) {
    add('camera-first', `camera[0].t must be 0, got ${first.t}`);
  }
  if (duration !== null && isObj(last) && isNum(last.t) && last.t !== duration) {
    add('camera-last', `camera[${camera.length - 1}].t must equal duration (${duration}), got ${last.t}`);
  }
}

function deepFreeze(o) {
  if (o !== null && typeof o === 'object') {
    for (const k of Object.keys(o)) deepFreeze(o[k]);
    Object.freeze(o);
  }
  return o;
}

/**
 * Validate a scene's meta and attach its build function.
 * Throws an Error (with `.issues`) listing every problem, including a non-function build.
 * @param {object} meta
 * @param {(ctx: object) => { update(t: number, env: { theme: string }): void, dispose(): void }} build
 * @returns {object} deeply frozen `{ ...meta, build }`; the meta data is a copy, so mutating the
 *   caller's object afterwards cannot change the scene and the caller's object is not frozen
 */
export function defineScene(meta, build) {
  const issues = validateMeta(meta);
  if (typeof build !== 'function') {
    issues.push({ rule: 'build', message: `build must be a function, got ${show(build)}` });
  }
  if (issues.length > 0) {
    let name = '(no valid id)';
    try {
      if (isObj(meta) && typeof meta.id === 'string') name = meta.id;
    } catch {
      // a throwing getter is already reported as a meta issue
    }
    const lines = issues.map((i) => `  - [${i.rule}] ${i.message}`);
    const err = new Error(`defineScene: invalid scene ${name}, ${issues.length} issue${issues.length === 1 ? '' : 's'}:\n${lines.join('\n')}`);
    err.issues = issues;
    throw err;
  }
  // Valid meta is plain data (closed keys, finite numbers, strings), so structuredClone is lossless.
  // Copy first so freezing does not touch the caller's objects.
  return Object.freeze({ ...deepFreeze(structuredClone(meta)), build });
}
