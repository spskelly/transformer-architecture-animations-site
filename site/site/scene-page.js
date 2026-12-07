// DOM for site/scene.html: one scene per page. The decisions (which id the query names, which scene that is,
// its neighbors, the player URL, which key does what) are in site/browser.js; this file only applies them.
// All text goes in through textContent. The query string is read only through sceneIdParam.
// Covered by tests/e2e/scene-page.test.mjs.
//
// How it behaves:
//   - A missing, malformed or unknown id shows #message with a link home; no other scene is shown.
//   - An old id (site/aliases.js) shows its new scene, and the address is rewritten to the new id.
//   - Previous and next are links to the neighbor pages in manifest order; a neighbor in another series says
//     so; at an end the link has no href and aria-disabled="true". The keys follow the same links.
//   - The light checkbox changes only the player's theme (stored in localStorage, the key the old scene
//     browser used); the page itself stays dark like the rest of the site.

import { loadManifest, sceneIdParam, resolveScene, neighbors, scenePageHref, playerSrc, numberLabel, clockText,
  seriesTitle, normalizeTheme, keyAction, fitBox } from './browser.js';
import { ID_ALIASES } from './aliases.js';

const SITE = new URL('./', import.meta.url);
const MANIFEST_URL = new URL('../scenes/manifest.json', import.meta.url).href;
const THEME_KEY = 'scene-browser-theme';
const $ = (id) => document.getElementById(id);
const stage = $('stage');

let frame = null;
let links = { prev: null, next: null };
let isInteractive = false;

function readTheme() {
  try { return normalizeTheme(localStorage.getItem(THEME_KEY)); } catch { return 'dark'; }
}
function storeTheme(name) {
  try { localStorage.setItem(THEME_KEY, name); } catch { /* blocked storage: dark next time */ }
}

function showMessage(title, text, state) {
  $('message-title').textContent = title;
  $('message-text').textContent = text;
  $('message').hidden = false;
  $('scene').hidden = true;
  document.title = `${title} | Scenes`;
  document.body.dataset.state = state;
}

// Letterbox the frame to 16:9 inside the stage for classic scenes; interactive scenes fill the stage.
function layoutFrame() {
  if (!frame) return;
  if (isInteractive) {
    Object.assign(frame.style, { left: '0px', top: '0px', width: '100%', height: '100%' });
    return;
  }
  const b = fitBox(stage.clientWidth, stage.clientHeight);
  Object.assign(frame.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
}

function follow(action) {
  const href = links[action];
  if (href) location.assign(href);
}

// Same-origin frame: listen for the scene keys inside it too, so [ ] work while the player has focus.
function onFrameKey(ev) {
  const act = keyAction(ev, { inFrame: true });
  if (act) { ev.preventDefault(); follow(act); }
}

function mountFrame(src, label) {
  const hadFocus = frame !== null && document.activeElement === frame;
  const next = document.createElement('iframe');
  next.id = 'player';
  next.title = `Scene player: ${label}`;
  next.addEventListener('load', () => {
    try { next.contentWindow.addEventListener('keydown', onFrameKey); } catch { /* not same-origin: page keys only */ }
    if (hadFocus) next.focus();
  });
  next.src = src;
  if (frame) frame.replaceWith(next);
  else stage.append(next);
  frame = next;
  layoutFrame();
}

function span(cls, text) {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  return s;
}

// one previous or next link: its direction, the neighbor's number and title, and its series when that differs
function fillStep(a, dir, scene, crosses) {
  a.replaceChildren(span('dir', dir));
  if (!scene) {
    a.removeAttribute('href');
    a.setAttribute('aria-disabled', 'true');
    a.append(span('t', dir === 'Previous' ? 'This is the first scene.' : 'This is the last scene.'));
    return null;
  }
  const href = scenePageHref(scene.id);
  a.setAttribute('href', href);
  a.removeAttribute('aria-disabled');
  a.append(span('t', `${numberLabel(scene)} ${scene.title}`));
  if (crosses) a.append(span('x', `${dir === 'Previous' ? 'Back to' : 'On to'} ${seriesTitle(scene.series)}`));
  return href;
}

async function start() {
  const requested = sceneIdParam(location.search);
  if (!requested) {
    showMessage('Scene not found', 'This address does not name a scene.', 'missing');
    return;
  }
  const m = await loadManifest(MANIFEST_URL);
  for (const w of m.warnings) console.warn(`scene page: ${w}`);
  if (!m.ok) {
    showMessage('Scene list unavailable', m.error, 'error');
    return;
  }
  const id = resolveScene(requested, m.scenes, ID_ALIASES);
  if (!id) {
    showMessage('Scene not found', `There is no scene ${requested} in the scene list.`, 'missing');
    return;
  }
  if (id !== requested) history.replaceState(null, '', scenePageHref(id));
  const scene = m.scenes.find((s) => s.id === id);
  const n = neighbors(m.scenes, id);
  const group = m.groups.find((g) => g.series === scene.series);
  const inSeries = group.scenes.indexOf(scene) + 1;

  $('back').textContent = `All scenes in ${group.title}`;
  $('back').setAttribute('href', `./index.html#series-${scene.series}`);
  $('title').replaceChildren(span('num', numberLabel(scene)), document.createTextNode(scene.title));
  $('series').textContent = group.title;
  $('where').textContent = `scene ${inSeries} of ${group.scenes.length}`;
  const runtime = clockText(m.durations.get(id));
  $('runtime').textContent = runtime ? `runtime ${runtime}` : '';
  $('runtime').hidden = !runtime;
  links = {
    prev: fillStep($('prev'), 'Previous', n.prev, n.prevCrosses),
    next: fillStep($('next'), 'Next', n.next, n.nextCrosses),
  };
  document.title = `${numberLabel(scene)} ${scene.title} | Scenes`;
  document.body.dataset.scene = id;
  isInteractive = scene.player === 'interactive';
  if (isInteractive) {
    document.body.dataset.player = 'interactive';
    stage.dataset.player = 'interactive';
  }
  $('scene').hidden = false;

  const light = $('light');
  let theme = readTheme();
  light.checked = theme === 'light';
  const label = `${numberLabel(scene)} ${scene.title}`;
  const show = () => {
    stage.dataset.theme = theme;
    mountFrame(new URL(playerSrc(id, theme, m.scenes), SITE).href, label);
  };
  light.addEventListener('change', () => {
    theme = light.checked ? 'light' : 'dark';
    storeTheme(theme);
    show();
  });
  new ResizeObserver(layoutFrame).observe(stage);
  $('skip').addEventListener('click', (ev) => { ev.preventDefault(); if (frame) frame.focus(); });
  window.addEventListener('keydown', (ev) => {
    const act = keyAction(ev, { inFrame: frame !== null && document.activeElement === frame });
    if (act) { ev.preventDefault(); follow(act); }
  });
  show();
  document.body.dataset.state = 'ready';
}

start().catch((e) => {
  console.warn(e);
  showMessage('Scene page failed', e && e.message ? e.message : String(e), 'error');
});
