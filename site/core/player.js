// Playback UI around a runner: play/pause, scrubber with beat ticks, HUD, theme toggle, keyboard.
// Ported from reference/spike-scene3.html (controls, HUD and scrubber styling).
//
//   const player = mountPlayer(runner, scene, { root?, ui?, autoplay?, t?, onError? })
//     Space toggles play, ArrowRight / ArrowLeft jump between beat starts (first stop 0),
//     H toggles the chrome, D toggles the caption track (plain / detail).
//     player.renderAt(t) pauses, seeks and draws synchronously (export hook).
//   Caption track: opts.track if given, else a valid ?track= in the page URL, else the stored choice
//   (localStorage TRACK_KEY), else plain. The toggle and player.setTrack write storage; loading with ?track= never does. Every
//   storage access is wrapped, so a private window or blocked site data just means plain.
//
// Also the page helpers site/player.html uses: parsePlayerParams(search), loadScene(params) and
// loadSceneData(scene) (data/series2.json for series 2 scenes, null for series 1).

import { ID_PATTERN } from './contract.js';
import { THEMES } from './theme.js';
import { clamp } from './timeline.js';
import { loadSeries2 } from './data.js';
import { TRACKS, DEFAULT_TRACK, isTrack } from './track.js';
import { createNarration } from './narration.js';

const SITE_ROOT = new URL('../', import.meta.url);
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const MAX_DT = 0.25;               // a backgrounded tab must not jump the clock
const LEFT_GRACE = 0.4;            // spike: ArrowLeft within 0.4 s after a stop goes to the stop before
const RIGHT_EPS = 0.05;
const STYLE_ID = 'pl-style';
export const TRACK_KEY = 'taa.track';
// `src` may only name a scene module: scenes/** (real scenes) or tests/fixtures/scenes/** (test fixtures).
// Matched against the path with its leading slash removed; dots only in the extension.
export const SRC_ALLOW = /^(?:scenes|tests\/fixtures\/scenes)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.m?js$/;

const ICON_PLAY = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.6v9H2.5zm4.4 0h2.6v9H6.9z" fill="currentColor"/></svg>';
const ICON_FS_ENTER = '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 5.2V1.5h3.7M8.8 1.5h3.7v3.7M12.5 8.8v3.7H8.8M5.2 12.5H1.5V8.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_FS_EXIT = '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.2 1.5v3.7H1.5M12.5 5.2H8.8V1.5M8.8 12.5V8.8h3.7M1.5 8.8h3.7v3.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * Parse the player query string. Never throws; problems come back in `warnings`.
 * -> { scene, src, theme, track, trackSet, t, frozen, ui, autoplay, warnings }
 *   track: 'plain' (default) or 'detail'; trackSet is true only when the URL gave a valid track.
 *   Any other track value (DETAIL, empty, ../x) gives plain with a warning, like a bad theme.
 *   t: a finite number >= 0 when the `t` param is present (malformed or negative -> 0), else null.
 *   Clamping to the scene duration happens once the scene is known.
 */
export function parsePlayerParams(search) {
  const p = new URLSearchParams(typeof search === 'string' ? search : '');
  const warnings = [];
  const one = (k) => (p.has(k) ? p.get(k) : null);
  let theme = one('theme') ?? 'dark';
  if (!Object.hasOwn(THEMES, theme)) {
    warnings.push(`player: unknown theme ${JSON.stringify(theme)}, using dark`);
    theme = 'dark';
  }
  const rawTrack = one('track');
  const trackSet = isTrack(rawTrack);
  if (rawTrack !== null && !trackSet) {
    warnings.push(`player: unknown track ${JSON.stringify(rawTrack)}, using ${DEFAULT_TRACK} (expected ${TRACKS.join(' or ')})`);
  }
  const track = trackSet ? rawTrack : DEFAULT_TRACK;
  let t = null;
  const rawT = one('t');
  if (rawT !== null) {
    const n = NUMBER.test(rawT.trim()) ? Number(rawT) : NaN;
    if (Number.isFinite(n) && n >= 0) t = n;
    else {
      t = 0;
      if (rawT !== '') warnings.push(`player: t=${JSON.stringify(rawT)} is not a time >= 0 in seconds, using 0`);
    }
  }
  return {
    scene: one('scene'),
    src: one('src'),
    theme,
    track,
    trackSet,
    t,
    frozen: rawT !== null,
    ui: one('ui') !== '0',
    autoplay: rawT === null && one('autoplay') !== '0',
    warnings,
  };
}

/** window.localStorage, or null when there is none or reading the property throws (blocked site data). */
export function storageOf(win) {
  if (!win) return null;
  try { return win.localStorage ?? null; } catch { return null; }
}

/** The stored track, or null when storage is missing, throws, or holds anything but a valid track. */
export function readStoredTrack(storage) {
  try {
    const v = storage ? storage.getItem(TRACK_KEY) : null;
    return isTrack(v) ? v : null;
  } catch { return null; }
}

/** Store a valid track. Returns false (and writes nothing) for a bad track or when storage throws. */
export function writeStoredTrack(storage, track) {
  if (!isTrack(track) || !storage) return false;
  try { storage.setItem(TRACK_KEY, track); return true; } catch { return false; }
}

/** The URL track if valid, else the stored track, else plain. Never throws. */
export function chooseTrack({ urlTrack = null, storage = null } = {}) {
  if (isTrack(urlTrack)) return urlTrack;
  return readStoredTrack(storage) ?? DEFAULT_TRACK;
}

function refused(src, why) {
  const e = new Error(`Scene source ${JSON.stringify(src)} refused: ${why}`);
  e.code = 'SRC_REFUSED';
  return e;
}

/**
 * Resolve a `src` param to a same-origin module URL under the site root, or throw SRC_REFUSED.
 * Allowed: a module under scenes/ or tests/fixtures/scenes/ (SRC_ALLOW), such as /tests/fixtures/scenes/stub/scene.js.
 * Refused before any request: schemes, protocol-relative or backslash paths, "." or ".." or dot-leading
 * segments, percent escapes, query or fragment, and anything that resolves outside the site root.
 */
export function resolveSceneSrc(src, root = SITE_ROOT) {
  if (typeof src !== 'string' || src.length === 0) throw refused(src, 'empty');
  if (src.length > 300) throw refused(src.slice(0, 40) + '...', 'too long');
  if (/[\\%?#:\s]/.test(src) || src.startsWith('//')) throw refused(src, 'only plain site paths are allowed');
  const segs = src.replace(/^\//, '').split('/');
  if (segs.some((s) => s === '' || s.startsWith('.'))) throw refused(src, 'empty, "." or ".." path segments are not allowed');
  if (!segs.every((s) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s))) throw refused(src, 'path segments may only use letters, digits, "_", "-" and "."');
  if (!/\.m?js$/.test(src)) throw refused(src, 'must name a .js or .mjs module');
  if (!SRC_ALLOW.test(segs.join('/'))) throw refused(src, 'only modules under scenes/ or tests/fixtures/scenes/ may be loaded');
  const url = new URL(segs.join('/'), root);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) throw refused(src, 'outside the site');
  return url.href;
}

function sceneError(message) {
  const e = new Error(message);
  e.code = 'SCENE_LOAD';
  return e;
}

async function importScene(href, label) {
  let mod;
  try {
    mod = await import(href);
  } catch (e) {
    throw sceneError(`Could not load scene module ${label}: ${e && e.message ? e.message : String(e)}`);
  }
  const def = mod.default;
  if (!def || typeof def !== 'object') {
    throw sceneError(`Scene module ${label} has no default export (expected the object from defineScene)`);
  }
  return def;
}

/**
 * Load the scene named by parsed params: `scene=<id>` via scenes/manifest.json, or `src=<path>`.
 * `aliases` maps old ids to live ids (one hop, only when the id is not live and the target is).
 */
export async function loadScene(params, { root = SITE_ROOT, fetchImpl = fetch, aliases = null } = {}) {
  const { scene: id, src } = params;
  if (id !== null && src !== null) throw sceneError('Give either scene=<id> or src=<path>, not both.');
  if (id === null && src === null) throw sceneError('No scene given. Open this page with ?scene=<id> (for example ?scene=s1-03-grid) or ?src=<path to scene.js>.');
  if (src !== null) return importScene(resolveSceneSrc(src, root), src);

  if (!ID_PATTERN.test(id)) throw sceneError(`Scene id ${JSON.stringify(id)} is not a scene id (expected the form s1-03-grid).`);
  const manifestUrl = new URL('scenes/manifest.json', root).href;
  let res;
  try { res = await fetchImpl(manifestUrl, { cache: 'no-store' }); } catch (e) { res = null; }
  if (!res || !res.ok) throw sceneError(`Cannot look up scene ${id}: scenes/manifest.json is missing (run npm run manifest).`);
  let manifest;
  try { manifest = await res.json(); } catch { throw sceneError(`Cannot look up scene ${id}: scenes/manifest.json is not valid JSON.`); }
  const list = manifest && Array.isArray(manifest.scenes) ? manifest.scenes : [];
  let entry = list.find((s) => s && s.id === id);
  // One hop through the caller's old-id table (site/aliases.js, passed in so core never imports site).
  if (!entry && aliases && typeof aliases === 'object' && Object.hasOwn(aliases, id)) {
    entry = list.find((s) => s && s.id === aliases[id]);
  }
  if (!entry) throw sceneError(`Scene ${id} is not in scenes/manifest.json.`);
  if (typeof entry.path !== 'string' || !/^s\d+\/[a-z0-9-]+$/.test(entry.path)) {
    throw sceneError(`Scene ${id} has a malformed manifest path ${JSON.stringify(entry.path)}.`);
  }
  return importScene(new URL(`scenes/${entry.path}/scene.js`, root).href, id);
}

// The one data file each series may load, a fixed path under the site root (never from the query string).
// Series 1 has none. scripts/export-video.mjs drives this same page, so export gets the same data.
export const SERIES_DATA = Object.freeze({ 2: 'data/series2.json' });

function dataError(message, cause) {
  const e = new Error(message);
  e.code = 'DATA_LOAD';
  if (cause) e.cause = cause;
  return e;
}

/**
 * Fetch and validate the data a scene's series needs: null for series 1 (no request), the loadSeries2 view
 * for series 2. Rejects with code DATA_LOAD on a network error, a non-OK status, bad JSON or a validation
 * failure, so the page shows its error state instead of a half-drawn scene.
 */
export async function loadSceneData(scene, { root = SITE_ROOT, fetchImpl = fetch } = {}) {
  const series = scene && typeof scene === 'object' ? scene.series : undefined;
  if (series === 1 || series === 3 || series === 4 || series === 5 || series === 6) return null;
  if (series !== 2) throw dataError(`Scene data: unknown series ${JSON.stringify(series)}`);
  const rel = SERIES_DATA[2];
  const url = new URL(rel, root).href;
  let res;
  try { res = await fetchImpl(url, { cache: 'no-store' }); } catch (e) {
    throw dataError(`Could not fetch ${rel}: ${e && e.message ? e.message : String(e)}`, e);
  }
  if (!res || !res.ok) throw dataError(`Could not fetch ${rel}: HTTP ${res ? res.status : 'no response'}`);
  let raw;
  try { raw = await res.json(); } catch (e) { throw dataError(`${rel} is not valid JSON: ${e.message}`, e); }
  try { return loadSeries2(raw); } catch (e) { throw dataError(`${rel} refused: ${e.message}`, e); }
}

const CSS = `
.pl-hud { position:fixed; font-family:var(--pl-mono); font-size:11px; letter-spacing:.16em; text-transform:uppercase; color:var(--pl-dim); pointer-events:none; z-index:2; }
.pl-hud-tl { top:12px; left:20px; }
.pl-hud-tr { top:12px; right:20px; color:var(--pl-attention); }
.pl-controls { position:fixed; left:50%; bottom:30px; width:min(880px,86vw); transform:translateX(-50%); display:flex; align-items:center; gap:18px; z-index:2; }
.pl-btn { height:34px; border-radius:17px; border:1px solid var(--pl-line); background:var(--pl-btn-bg); color:var(--pl-ink); cursor:pointer; display:grid; place-items:center; padding:0; font-family:var(--pl-mono); font-size:10px; letter-spacing:.14em; text-transform:uppercase; }
.pl-play, .pl-fs { width:34px; flex:none; }
.pl-play svg, .pl-fs svg { pointer-events:none; }
.pl-theme, .pl-track, .pl-voice { padding:0 12px; }
.pl-voice[aria-pressed="true"] { border-color:var(--pl-flow); color:var(--pl-flow); }
.pl-btn:hover, .pl-btn:focus-visible { border-color:var(--pl-flow); outline:none; }
.pl-btn:disabled { opacity:.5; cursor:default; }
.pl-scrub { position:relative; flex:1; height:22px; cursor:pointer; touch-action:none; }
.pl-scrub::before { content:''; position:absolute; left:0; right:0; top:10px; height:2px; background:var(--pl-rail); }
.pl-fill { position:absolute; left:0; top:10px; height:2px; width:0; background:var(--pl-flow); box-shadow:0 0 10px var(--pl-glow); pointer-events:none; }
.pl-knob { position:absolute; top:6px; width:10px; height:10px; margin-left:-5px; border-radius:50%; background:var(--pl-knob); box-shadow:0 0 12px var(--pl-glow); pointer-events:none; z-index:1; }
.pl-tick { position:absolute; top:2px; width:9px; height:18px; margin-left:-4px; cursor:pointer; }
.pl-tick::after { content:''; position:absolute; left:4px; top:3px; width:1px; height:12px; background:var(--pl-line); transition:background .12s; }
.pl-tick:hover::after { background:var(--pl-flow); }
.pl-time { font-family:var(--pl-mono); font-size:11px; letter-spacing:.1em; color:var(--pl-dim); min-width:78px; text-align:right; }
.pl-noui .pl-hud, .pl-noui .pl-controls { display:none; }
@media (max-width: 860px) {
  .pl-controls { bottom:10px; gap:10px; }
  .pl-btn { height:28px; border-radius:14px; font-size:10px; }
  .pl-play, .pl-fs { width:28px; }
  .pl-theme, .pl-track, .pl-voice { height:26px; padding:0 9px; font-size:10px; }
}
@media (max-width: 540px) {
  .pl-hud { top:7px; font-size:8px; letter-spacing:.08em; max-width:45vw; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .pl-hud-tl { left:10px; }
  .pl-hud-tr { right:10px; }
  .pl-controls { bottom:6px; width:calc(100vw - 18px); gap:6px; }
  .pl-btn { height:24px; border-radius:12px; font-size:8.5px; letter-spacing:.08em; }
  .pl-play, .pl-fs { width:24px; }
  .pl-theme, .pl-track, .pl-voice { height:22px; padding:0 7px; font-size:8.5px; }
  .pl-time { font-size:9px; letter-spacing:.03em; min-width:54px; }
}
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function applyChromeTheme(root, name) {
  const th = THEMES[name];
  const dark = th.blending === 'additive';
  const vars = {
    '--pl-mono': th.fonts.mono, '--pl-ink': th.ink, '--pl-dim': th.dim, '--pl-flow': th.flow, '--pl-attention': th.attention,
    '--pl-line': rgba(th.dim, 0.55), '--pl-rail': rgba(th.dim, dark ? 0.28 : 0.45), '--pl-btn-bg': rgba(th.bg, 0.6),
    '--pl-knob': dark ? '#ffffff' : th.ink, '--pl-glow': dark ? th.flow : 'transparent',
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.background = th.bg;
  root.style.color = th.ink;
}

/** Stops for the arrow keys: 0 then every beat start, sorted, without duplicates. */
export function beatStops(beats) {
  return [...new Set([0, ...beats.map((b) => b.t)])].sort((a, b) => a - b);
}

export function mountPlayer(runner, scene, opts = {}) {
  if (!runner || typeof runner.renderAt !== 'function' || typeof runner.setTheme !== 'function') {
    throw new TypeError('mountPlayer: runner from mountScene is required');
  }
  if (!scene || !Array.isArray(scene.beats)) throw new TypeError('mountPlayer: scene with beats is required');
  if (opts.track !== undefined && !isTrack(opts.track)) {
    throw new TypeError(`mountPlayer: track must be one of ${TRACKS.join(', ')}, got ${JSON.stringify(opts.track) ?? String(opts.track)}`);
  }
  const canTrack = typeof runner.setTrack === 'function';
  const root = opts.root || document.body;
  const onError = typeof opts.onError === 'function' ? opts.onError : (e) => console.error(e);
  const duration = runner.duration;
  const stops = beatStops(scene.beats);
  // Same rule as the runner: NaN and non-numbers give 0, +-Infinity clamp to the ends.
  const fit = (x) => (typeof x === 'number' && !Number.isNaN(x) ? clamp(x, 0, duration) : 0);

  let t = fit(opts.t ?? 0);
  let playing = opts.autoplay !== false && opts.t == null;
  let last = null;
  let dragging = false;
  let dirty = true;
  let stopped = false;
  let rafId = 0;
  let switching = null;

  ensureStyle();
  const el = (tag, cls, parent) => { const d = document.createElement(tag); d.className = cls; if (parent) parent.appendChild(d); return d; };
  const hudL = el('div', 'pl-hud pl-hud-tl');
  hudL.textContent = `Series ${scene.series} · Scene ${scene.number}`;
  const hudR = el('div', 'pl-hud pl-hud-tr');
  hudR.textContent = scene.pending ? `${scene.title} · pending` : scene.title;
  const controls = el('div', 'pl-controls');
  const playBtn = el('button', 'pl-btn pl-play', controls);
  playBtn.type = 'button';
  playBtn.setAttribute('aria-label', 'Play or pause');
  const scrub = el('div', 'pl-scrub', controls);
  scrub.setAttribute('role', 'slider');
  scrub.setAttribute('aria-label', 'Scene time');
  scrub.tabIndex = 0;
  scrub.setAttribute('aria-valuemin', '0');
  scrub.setAttribute('aria-valuemax', String(duration));
  const fill = el('div', 'pl-fill', scrub);
  const knob = el('div', 'pl-knob', scrub);
  for (const s of stops) {
    if (s === 0) continue;
    const beat = scene.beats.find((b) => b.t === s);
    const tick = el('div', 'pl-tick', scrub);
    tick.style.left = `${(s / duration) * 100}%`;
    if (beat && beat.tag) tick.title = beat.tag;
    tick.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    tick.addEventListener('click', (ev) => { ev.stopPropagation(); seek(s); draw(); });
  }
  const timeEl = el('div', 'pl-time', controls);
  const voiceBtn = el('button', 'pl-btn pl-voice', controls);
  voiceBtn.type = 'button';
  const trackBtn = el('button', 'pl-btn pl-track', controls);
  trackBtn.type = 'button';
  const themeBtn = el('button', 'pl-btn pl-theme', controls);
  themeBtn.type = 'button';
  const fsBtn = el('button', 'pl-btn pl-fs', controls);
  fsBtn.type = 'button';
  fsBtn.title = 'Fullscreen (F)';
  fsBtn.setAttribute('aria-label', 'Enter fullscreen');
  fsBtn.innerHTML = ICON_FS_ENTER;
  root.append(hudL, hudR, controls);
  if (opts.ui === false) root.classList.add('pl-noui');

  const syncTheme = () => {
    applyChromeTheme(root, runner.theme);
    const other = runner.theme === 'dark' ? 'light' : 'dark';
    themeBtn.textContent = other;
    themeBtn.setAttribute('aria-label', `Switch to the ${other} theme`);
  };
  const storage = storageOf(typeof window === 'undefined' ? null : window);
  const syncVoiceBtn = ({ enabled, blocked, missing }) => {
    voiceBtn.hidden = Boolean(missing);
    const active = enabled && !blocked;
    voiceBtn.textContent = blocked ? 'Unmute' : (enabled ? 'Voice' : 'Muted');
    voiceBtn.setAttribute('aria-pressed', String(active));
    voiceBtn.setAttribute('aria-label', blocked ? 'Unmute spoken narration' : (enabled ? 'Mute spoken narration' : 'Enable spoken narration'));
  };
  const voice = createNarration({
    sceneId: scene.id,
    track: canTrack ? runner.track : DEFAULT_TRACK,
    audioBase: new URL('site/audio/', SITE_ROOT),
    storage,
    onChange: syncVoiceBtn,
  });
  const syncTrack = () => {
    const other = runner.track === 'detail' ? 'plain' : 'detail';
    trackBtn.textContent = other === 'plain' ? 'Plain' : 'Detail';
    trackBtn.setAttribute('aria-label', `Switch to the ${other} captions`);
  };
  let lastPlayingUi = null;
  const syncUI = () => {
    if (playing !== lastPlayingUi) {
      lastPlayingUi = playing;
      playBtn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    }
    const f = (t / duration) * 100;
    fill.style.width = `${f}%`;
    knob.style.left = `${f}%`;
    scrub.setAttribute('aria-valuenow', String(Math.round(t * 1000) / 1000));
    scrub.setAttribute('aria-valuetext', `${t.toFixed(1)} of ${duration.toFixed(1)} seconds`);
    timeEl.textContent = `${t.toFixed(1)} / ${duration.toFixed(1)}`;
    voice.sync({ playing: playing && !dragging && !switching, t, track: canTrack ? runner.track : DEFAULT_TRACK });
  };
  const halt = (e) => {
    stopped = true;
    playing = false;
    cancelAnimationFrame(rafId);
    onError(e);
  };
  const draw = () => {
    try { runner.renderAt(t); } catch (e) { halt(e); return; }
    dirty = false;
    syncUI();
  };

  const isEmbedded = typeof window !== 'undefined' && window.parent && window.parent !== window;
  const postParent = (msg) => {
    if (!isEmbedded) return;
    try {
      const origin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
      window.parent.postMessage(msg, origin);
    } catch { /* cross-origin parent */ }
  };
  let isFs = false;
  const syncFsUi = (on) => {
    isFs = Boolean(on);
    fsBtn.innerHTML = isFs ? ICON_FS_EXIT : ICON_FS_ENTER;
    fsBtn.setAttribute('aria-label', isFs ? 'Exit fullscreen' : 'Enter fullscreen');
    fsBtn.setAttribute('aria-pressed', String(isFs));
  };
  const toggleFullscreen = () => {
    if (isEmbedded) {
      postParent({ type: 'taa:fullscreen' });
      return;
    }
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };
  const onFsChange = () => {
    if (!isEmbedded && typeof document !== 'undefined') syncFsUi(Boolean(document.fullscreenElement));
  };
  const onParentMessage = (ev) => {
    if (!ev || !ev.data || typeof ev.data !== 'object') return;
    if (ev.data.type === 'taa:fullscreen-state') syncFsUi(Boolean(ev.data.active));
  };
  if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', onFsChange);
  if (typeof window !== 'undefined') window.addEventListener('message', onParentMessage);

  const setPlaying = (on) => {
    if (on && t >= duration - 0.05) t = 0;
    playing = on;
    last = null;
    dirty = true;
    if (on) postParent({ type: 'taa:activity' });
    voice.unlock(t, on);
    syncUI();
  };
  const seek = (x) => {
    t = fit(x);
    dirty = true;
    postParent({ type: 'taa:activity' });
    voice.seek(t, playing && !dragging);
  };
  const toggle = () => setPlaying(!playing);

  const toggleTheme = () => {
    if (switching) return switching;
    themeBtn.disabled = true;
    const next = runner.theme === 'dark' ? 'light' : 'dark';
    switching = runner.setTheme(next).then(
      () => { syncTheme(); dirty = true; draw(); },
      (e) => { halt(e); throw e; },
    ).finally(() => { switching = null; themeBtn.disabled = false; });
    return switching;
  };

  // The new track shows on this same frame: setTrack redraws at the current t, and the caption keeps
  // its beat and its fade alpha, so only the words (and the chips) change.
  const setTrack = (name) => {
    if (!isTrack(name)) throw new TypeError(`setTrack: track must be one of ${TRACKS.join(', ')}, got ${JSON.stringify(name) ?? String(name)}`);
    if (!canTrack) return;
    try { runner.setTrack(name); } catch (e) { halt(e); return; }
    writeStoredTrack(storage, name);
    voice.setTrack(name, t, playing);
    syncTrack();
  };
  const toggleTrack = () => setTrack(runner.track === 'detail' ? 'plain' : 'detail');

  // Blur only on pointer click (ev.detail > 0) so keyboard users keep focus on the button they activated.
  playBtn.addEventListener('click', (ev) => { toggle(); if (ev.detail > 0) playBtn.blur(); });
  voiceBtn.addEventListener('click', (ev) => { voice.toggle(t, playing); if (ev.detail > 0) voiceBtn.blur(); });
  trackBtn.addEventListener('click', (ev) => { toggleTrack(); if (ev.detail > 0) trackBtn.blur(); });
  themeBtn.addEventListener('click', (ev) => { toggleTheme().catch(() => {}); if (ev.detail > 0) themeBtn.blur(); });
  fsBtn.addEventListener('click', (ev) => { toggleFullscreen(); if (ev.detail > 0) fsBtn.blur(); });
  const scrubTo = (ev) => {
    const r = scrub.getBoundingClientRect();
    seek(clamp((ev.clientX - r.left) / r.width) * duration);
    draw();
  };
  scrub.addEventListener('pointerdown', (ev) => { dragging = true; scrub.setPointerCapture(ev.pointerId); scrubTo(ev); });
  scrub.addEventListener('pointermove', (ev) => { if (dragging) scrubTo(ev); });
  const endDrag = () => { dragging = false; last = null; };
  scrub.addEventListener('pointerup', endDrag);
  scrub.addEventListener('pointercancel', endDrag);

  const onKey = (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      toggle();
    } else if (ev.code === 'ArrowRight') {
      ev.preventDefault();
      const n = stops.find((s) => s > t + RIGHT_EPS);
      seek(n === undefined ? 0 : n);
      draw();
    } else if (ev.code === 'ArrowLeft') {
      ev.preventDefault();
      const p = [...stops].reverse().find((s) => s < t - LEFT_GRACE);
      seek(p === undefined ? 0 : p);
      draw();
    } else if (ev.key === 'h' || ev.key === 'H') {
      root.classList.toggle('pl-noui');
    } else if (ev.key === 'd' || ev.key === 'D') {
      toggleTrack();
    } else if (ev.key === 'm' || ev.key === 'M') {
      voice.toggle(t, playing);
    } else if (ev.key === 'f' || ev.key === 'F') {
      ev.preventDefault();
      toggleFullscreen();
    } else if (ev.target === scrub && ev.code === 'Home') {
      ev.preventDefault();
      seek(0);
      draw();
    } else if (ev.target === scrub && ev.code === 'End') {
      ev.preventDefault();
      seek(duration);
      draw();
    }
  };
  // Space on a focused button would also click it on keyup; swallow that.
  const onKeyUp = (ev) => { if (ev.code === 'Space') ev.preventDefault(); };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);

  const frame = (now) => {
    if (stopped) return;
    if (playing && !dragging && !switching) {
      const dt = last === null ? 0 : Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
      if (dt > 0) {
        t += dt;
        if (t >= duration) {
          t = duration;
          playing = false;
          voice.stop();
          if (typeof opts.onEnd === 'function') opts.onEnd();
          postParent({ type: 'taa:ended', scene: scene.id });
        }
        dirty = true;
      }
    }
    last = now;
    if (dirty && !switching) draw();
    rafId = requestAnimationFrame(frame);
  };

  syncTheme();
  if (canTrack) {
    let urlTrack = opts.track ?? null;
    if (opts.track === undefined && typeof location !== 'undefined') {
      const q = parsePlayerParams(location.search);   // the page already printed its warnings
      urlTrack = q.trackSet ? q.track : null;
    }
    const first = chooseTrack({ urlTrack, storage });
    try { if (runner.track !== first) runner.setTrack(first); } catch (e) { onError(e); }
    voice.setTrack(first, t, playing);
    syncTrack();
  } else {
    trackBtn.hidden = true;
  }
  draw();
  rafId = requestAnimationFrame(frame);

  return {
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    toggle,
    seek(x) { seek(x); draw(); },
    /** Export hook: pause, jump to t (clamped), and draw synchronously. */
    renderAt(x) {
      playing = false;
      t = fit(x);
      voice.stop();
      draw();
    },
    toggleTheme,
    setTrack,
    toggleTrack,
    state: () => ({ t, playing, theme: runner.theme, track: canTrack ? runner.track : null }),
    dispose() {
      stopped = true;
      cancelAnimationFrame(rafId);
      voice.dispose();
      if (typeof document !== 'undefined') document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('message', onParentMessage);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      hudL.remove(); hudR.remove(); controls.remove();
      root.classList.remove('pl-noui');
    },
  };
}
