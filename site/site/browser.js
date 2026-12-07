// Scene logic shared by site/scene.html (one scene per page), the home page's series cards (site/home.js)
// and the old site/scenes.html redirect. Pure functions, no DOM, so Node can test them
// (tests/unit/site-browser.test.mjs, tests/unit/scene-page.test.mjs).
//
//   loadManifest(url, { fetchImpl })  -> { ok, error?, scenes, groups, durations, warnings }  (never throws)
//   parseManifest(raw)                -> same shape, from an already parsed JSON value
//   durationsOf(raw, scenes)          -> Map id -> seconds or null, from the entry parseManifest kept
//   sceneIdParam(location.search)     -> the raw ?id= text when it is a well formed scene id, else null
//   resolveScene(id, scenes)          -> the listed id (a live id, or one hop through site/aliases.js), else null
//   neighbors(scenes, id)             -> { index, total, prev, next, prevCrosses, nextCrosses } or null
//   scenePageHref(id) / redirectTarget(hash) / clockText(seconds)
//   playerSrc(id, theme, scenes)      -> 'player.html?scene=<id>&theme=<theme>', throws unless id is in
//                                        the manifest list and theme is dark|light
//   keyAction(ev, { inFrame }) / fitBox(width, height)
//
// Trust: the manifest, the query string and the hash are all untrusted text. Only ids that match the
// contract's ID_PATTERN survive parseManifest; the ?id= and #id text is checked raw (never decoded,
// trimmed or case folded) and only ever resolves to a string taken from the manifest list; playerSrc
// re-checks both before a URL is built.

import { ID_PATTERN } from '../core/contract.js';
import { ID_ALIASES } from './aliases.js';

export const SERIES_TITLES = Object.freeze({
  1: 'Series 1: transformer anatomy',
  2: 'Series 2: refusal anatomy',
  3: 'Series 3: a small transformer learns the soup',
  4: 'Series 4: across (attention and memory)',
  5: 'Series 5: up (experts, lanes and depth)',
  6: 'Series 6: precision',
});
export const THEME_NAMES = Object.freeze(['dark', 'light']);
const ID_MAX = 120; // longer than any real id; a longer one is refused before any lookup

export function seriesTitle(series) {
  return Object.hasOwn(SERIES_TITLES, series) ? SERIES_TITLES[series] : `Series ${series}`;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function failed(error, warnings = []) {
  return { ok: false, error, scenes: [], groups: [], durations: new Map(), warnings };
}

// Returns a clean { id, series, number, title, player? } or a reason string.
function checkEntry(e) {
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return 'is not an object';
  const { id, series, number, title, player } = e;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return `has an id that is not a scene id (${JSON.stringify(id)?.slice(0, 60)})`;
  const m = /^s(\d+)-(\d+)-/.exec(id);
  if (!Number.isInteger(series) || series !== Number(m[1])) return `${id}: series ${JSON.stringify(series)} does not match the id`;
  if (!Number.isInteger(number) || number !== Number(m[2])) return `${id}: number ${JSON.stringify(number)} does not match the id`;
  if (typeof title !== 'string' || title.trim() === '') return `${id}: title must be a non-empty string`;
  const out = { id, series, number, title };
  if (player === 'interactive') out.player = 'interactive';
  return out;
}

export function groupBySeries(scenes) {
  const groups = [];
  for (const s of scenes) {
    let g = groups[groups.length - 1];
    if (!g || g.series !== s.series) {
      g = { series: s.series, title: seriesTitle(s.series), scenes: [] };
      groups.push(g);
    }
    g.scenes.push(s);
  }
  return groups;
}

/** Validate and sort a parsed manifest. Bad entries are dropped with a warning; never throws. */
export function parseManifest(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.scenes)) {
    return failed('scenes/manifest.json does not have the expected shape ({ "scenes": [...] }). Run npm run manifest, then reload.');
  }
  const warnings = [];
  const seen = new Set();
  const scenes = [];
  raw.scenes.forEach((e, i) => {
    const r = checkEntry(e);
    if (typeof r === 'string') return warnings.push(`manifest entry ${i} skipped: ${r}`);
    if (seen.has(r.id)) return warnings.push(`manifest entry ${i} skipped: duplicate id ${r.id}`);
    seen.add(r.id);
    scenes.push(r);
  });
  scenes.sort((a, b) => a.series - b.series || a.number - b.number || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { ok: true, scenes, groups: groupBySeries(scenes), durations: durationsOf(raw, scenes), warnings };
}

/** Fetch and parse the manifest. Every failure comes back as { ok: false, error }. */
export async function loadManifest(url, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const useTimeout = typeof AbortController === 'function' && Number.isFinite(timeoutMs) && timeoutMs > 0;
  const ac = useTimeout ? new AbortController() : null;
  let timedOut = false;
  const timer = ac ? setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs) : null;
  const opts = ac ? { cache: 'no-store', signal: ac.signal } : { cache: 'no-store' };
  let res;
  try {
    res = await fetchImpl(url, opts);
  } catch (e) {
    if (timer) clearTimeout(timer);
    if (timedOut) return failed(`scenes/manifest.json timed out after ${timeoutMs} ms. Is npm run serve running?`);
    return failed(`scenes/manifest.json could not be fetched (${e && e.message ? e.message : String(e)}). Is npm run serve running?`);
  }
  if (!res || !res.ok) {
    if (timer) clearTimeout(timer);
    const status = res && res.status;
    if (status === 404) return failed('scenes/manifest.json is missing (HTTP 404). Run npm run manifest, then reload.');
    return failed(`scenes/manifest.json could not be fetched (HTTP ${status}).`);
  }
  let text;
  try {
    text = await res.text();
  } catch (e) {
    if (timedOut) return failed(`scenes/manifest.json timed out after ${timeoutMs} ms. Is npm run serve running?`);
    return failed(`scenes/manifest.json could not be read (${e && e.message ? e.message : String(e)}).`);
  } finally {
    if (timer) clearTimeout(timer);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return failed('scenes/manifest.json is not valid JSON. Run npm run manifest, then reload.');
  }
  return parseManifest(raw);
}

export function numberLabel(scene) {
  return String(scene.number).padStart(2, '0');
}

const isId = (v) => typeof v === 'string' && v.length <= ID_MAX && ID_PATTERN.test(v);

/** The scene id named by a query string (location.search): exactly one id= whose raw value is a scene id. */
export function sceneIdParam(search) {
  if (typeof search !== 'string' || search.length > 2000) return null;
  const text = search.startsWith('?') ? search.slice(1) : search;
  const values = text.split('&').filter((p) => p.startsWith('id=')).map((p) => p.slice(3));
  return values.length === 1 && isId(values[0]) ? values[0] : null;
}

/**
 * The listed id for a requested id, or null. A live id always wins; otherwise one hop through the alias
 * table (site/aliases.js: old bookmarked ids to the renumbered ids), and only a listed target counts.
 * The result is always the string from the list, never the input.
 */
export function resolveScene(id, scenes, aliases = ID_ALIASES) {
  if (!isId(id) || !Array.isArray(scenes)) return null;
  const hit = scenes.find((s) => s.id === id);
  if (hit) return hit.id;
  if (!aliases || !Object.hasOwn(aliases, id)) return null;
  const target = scenes.find((s) => s.id === aliases[id]);
  return target ? target.id : null;
}

/** The scenes before and after `id` in manifest order; a neighbor in another series is flagged. */
export function neighbors(scenes, id) {
  if (!Array.isArray(scenes) || typeof id !== 'string') return null;
  const index = scenes.findIndex((s) => s.id === id);
  if (index === -1) return null;
  const cur = scenes[index];
  const prev = index > 0 ? scenes[index - 1] : null;
  const next = index < scenes.length - 1 ? scenes[index + 1] : null;
  return { index, total: scenes.length, prev, next,
    prevCrosses: prev !== null && prev.series !== cur.series, nextCrosses: next !== null && next.series !== cur.series };
}

/** The page of one scene, relative to site/; null unless id is a well formed scene id. */
export function scenePageHref(id) {
  return isId(id) ? `./scene.html?id=${id}` : null;
}

/** Where the old site/scenes.html#<id> goes: that id's page when it is well formed, else the home page. */
export function redirectTarget(hash) {
  const ok = typeof hash === 'string' && hash.startsWith('#') && isId(hash.slice(1));
  return ok ? scenePageHref(hash.slice(1)) : './index.html';
}

/** A runtime as m:ss ('0:36'), or null when there is no usable number of seconds. */
export function clockText(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  const t = Math.round(seconds);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * Each kept scene's duration in seconds (null when unusable: not a finite number >= 0). A duration comes
 * only from the raw entry parseManifest kept: same id, series and number, first match. A dropped entry
 * with the same id never supplies one (review of the site split, 2026-12-04, Minor 1).
 */
export function durationsOf(raw, scenes) {
  const out = new Map();
  if (!isObject(raw) || !Array.isArray(raw.scenes) || !Array.isArray(scenes)) return out;
  const kept = new Map(scenes.map((s) => [s.id, s]));
  for (const e of raw.scenes) {
    if (!isObject(e) || typeof e.id !== 'string' || out.has(e.id) || !kept.has(e.id)) continue;
    const k = kept.get(e.id);
    if (e.series !== k.series || e.number !== k.number) continue;
    const d = e.duration;
    out.set(e.id, typeof d === 'number' && Number.isFinite(d) && d >= 0 ? d : null);
  }
  return out;
}

export function normalizeTheme(v) {
  return THEME_NAMES.includes(v) ? v : 'dark';
}

/** Relative player URL (resolve against site/). Throws unless id is a listed scene id and theme is known. */
export function playerSrc(id, theme, scenes) {
  const entry = typeof id === 'string' ? scenes.find((s) => s.id === id) : null;
  if (!entry) throw new Error(`playerSrc: scene ${JSON.stringify(id)} is not in the manifest`);
  if (!ID_PATTERN.test(id)) throw new Error(`playerSrc: ${JSON.stringify(id)} is not a scene id`);
  if (!THEME_NAMES.includes(theme)) throw new Error(`playerSrc: theme ${JSON.stringify(theme)} must be dark or light`);
  const page = entry.player === 'interactive' ? 'interactive.html' : 'player.html';
  return `${page}?${new URLSearchParams({ scene: id, theme })}`;
}

/**
 * The largest 16:9 box (whole pixels) that fits a width x height area, centred. Scenes are designed
 * and exported at 16:9, so the player frame is letterboxed rather than stretched to the area.
 * Non-numeric, non-finite, zero or negative sizes give an empty box at 0,0.
 */
export function fitBox(width, height) {
  const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  if (!ok(width) || !ok(height)) return { width: 0, height: 0, left: 0, top: 0 };
  const w = Math.floor(Math.min(width, (height * 16) / 9));
  const h = Math.floor((w * 9) / 16);
  return { width: w, height: h, left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2) };
}

const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

function isTextEntry(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable) return true;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUT_TYPES.has(String(target.type || 'text').toLowerCase());
  return false;
}

/**
 * Map a keydown to 'prev', 'next' or null. [ ] PageUp PageDown work everywhere; Left and Right only
 * outside the player frame (inFrame defaults to true, the safe side), because the player uses them
 * to jump between beats. Space, Up, Down and modified keys are never taken.
 */
export function keyAction(ev, { inFrame = true } = {}) {
  if (!ev || typeof ev.key !== 'string') return null;
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return null;
  if (isTextEntry(ev.target)) return null;
  switch (ev.key) {
    case '[': case 'PageUp': return 'prev';
    case ']': case 'PageDown': return 'next';
    case 'ArrowLeft': return inFrame || ev.shiftKey ? null : 'prev';
    case 'ArrowRight': return inFrame || ev.shiftKey ? null : 'next';
    default: return null;
  }
}
