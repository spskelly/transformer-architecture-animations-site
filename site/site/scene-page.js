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
//   - Fullscreen (F or the player's fullscreen button) expands #stage (with CSS theater fallback), keeping
//     both the player and the end-of-scene Up Next card visible and advancing smoothly inside fullscreen.
//   - Scenes stop cleanly at the end instead of looping, showing Replay / Up Next (with optional 3s auto-next
//     within the same series, stored in localStorage under taa.autonext).

import { loadManifest, sceneIdParam, resolveScene, neighbors, scenePageHref, playerSrc, numberLabel, clockText,
  seriesTitle, normalizeTheme, keyAction, fitBox } from './browser.js';
import { ID_ALIASES } from './aliases.js';

const SITE = new URL('./', import.meta.url);
const MANIFEST_URL = new URL('../scenes/manifest.json', import.meta.url).href;
const THEME_KEY = 'scene-browser-theme';
const AUTONEXT_KEY = 'taa.autonext';
const AUTONEXT_SECONDS = 3;
const $ = (id) => document.getElementById(id);
const stage = $('stage');

let frame = null;
let manifest = null;
let currentId = null;
let currentNeighbors = null;
let links = { prev: null, next: null };
let isInteractive = false;
let theme = 'dark';
let autoNext = true;
let countdownTimer = 0;

function readTheme() {
  try { return normalizeTheme(localStorage.getItem(THEME_KEY)); } catch { return 'dark'; }
}
function storeTheme(name) {
  try { localStorage.setItem(THEME_KEY, name); } catch { /* blocked storage */ }
}
function readAutoNext() {
  try {
    const v = localStorage.getItem(AUTONEXT_KEY);
    if (v === 'off') return false;
    if (v === 'on') return true;
  } catch { /* blocked storage */ }
  return true;
}
function storeAutoNext(on) {
  try { localStorage.setItem(AUTONEXT_KEY, on ? 'on' : 'off'); } catch { /* blocked storage */ }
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

function isStageMaximized() {
  return document.fullscreenElement === stage || stage.classList.contains('theater');
}

function notifyPlayerFullscreen() {
  if (!frame || !frame.contentWindow) return;
  try {
    const origin = location.origin && location.origin !== 'null' ? location.origin : '*';
    frame.contentWindow.postMessage({ type: 'taa:fullscreen-state', active: isStageMaximized() }, origin);
  } catch { /* ignore */ }
}

function toggleFullscreen() {
  if (document.fullscreenElement === stage) {
    document.exitFullscreen?.().catch(() => {});
    return;
  }
  if (stage.classList.contains('theater')) {
    stage.classList.remove('theater');
    layoutFrame();
    notifyPlayerFullscreen();
    return;
  }
  if (typeof stage.requestFullscreen === 'function') {
    stage.requestFullscreen().catch(() => {
      // Fallback to CSS full-viewport theater mode when native fullscreen is unavailable/blocked
      stage.classList.add('theater');
      layoutFrame();
      notifyPlayerFullscreen();
    });
  } else {
    stage.classList.add('theater');
    layoutFrame();
    notifyPlayerFullscreen();
  }
}

function clearCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = 0;
  }
}

function hideEndCard() {
  clearCountdown();
  const card = $('end-card');
  if (card) card.hidden = true;
}

function showEndCard() {
  const card = $('end-card');
  if (!card || !currentNeighbors) return;
  clearCountdown();
  const { next, nextCrosses } = currentNeighbors;
  const nextBtn = $('end-next');
  const cancelBtn = $('end-cancel');

  if (!next) {
    $('end-kicker').textContent = 'Series complete';
    $('end-title').textContent = 'You reached the final scene.';
    $('end-sub').textContent = 'Replay this scene or return to the scene index.';
    nextBtn.textContent = 'All scenes';
    nextBtn.onclick = () => location.assign('./index.html');
    cancelBtn.hidden = false;
    card.hidden = false;
    return;
  }

  const nextLabel = `${numberLabel(next)} ${next.title}`;
  const willAuto = autoNext && !nextCrosses;
  $('end-kicker').textContent = nextCrosses ? `On to ${seriesTitle(next.series)}` : 'Up next';
  $('end-title').textContent = nextLabel;
  nextBtn.textContent = willAuto ? 'Play now' : (nextCrosses ? 'Continue to next series' : 'Next scene');
  nextBtn.onclick = () => advanceToScene(next.id, { pushHistory: true });
  cancelBtn.hidden = false;

  if (willAuto) {
    let left = AUTONEXT_SECONDS;
    $('end-sub').textContent = `Continuing in ${left}s…`;
    countdownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearCountdown();
        advanceToScene(next.id, { pushHistory: true });
      } else {
        $('end-sub').textContent = `Continuing in ${left}s…`;
      }
    }, 1000);
  } else {
    $('end-sub').textContent = nextCrosses
      ? 'End of this series. Continue when ready, or replay.'
      : 'Stopped at the end. Play next or replay.';
  }
  card.hidden = false;
}

function follow(action) {
  if (action === 'next' && currentNeighbors?.next && isStageMaximized()) {
    advanceToScene(currentNeighbors.next.id, { pushHistory: true });
    return;
  }
  if (action === 'prev' && currentNeighbors?.prev && isStageMaximized()) {
    advanceToScene(currentNeighbors.prev.id, { pushHistory: true });
    return;
  }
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
  next.allowFullscreen = true;
  next.setAttribute('allow', 'fullscreen');
  next.addEventListener('load', () => {
    try { next.contentWindow.addEventListener('keydown', onFrameKey); } catch { /* not same-origin */ }
    notifyPlayerFullscreen();
    if (hadFocus || isStageMaximized()) next.focus();
  });
  next.src = src;
  if (frame) frame.replaceWith(next);
  else stage.prepend(next);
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

function renderScene(id, { pushHistory = false } = {}) {
  hideEndCard();
  const scene = manifest.scenes.find((s) => s.id === id);
  if (!scene) return;
  currentId = id;
  if (pushHistory) history.pushState({ id }, '', scenePageHref(id));

  const n = neighbors(manifest.scenes, id);
  currentNeighbors = n;
  const group = manifest.groups.find((g) => g.series === scene.series);
  const inSeries = group.scenes.indexOf(scene) + 1;

  $('back').textContent = `All scenes in ${group.title}`;
  $('back').setAttribute('href', `./index.html#series-${scene.series}`);
  $('title').replaceChildren(span('num', numberLabel(scene)), document.createTextNode(scene.title));
  $('series').textContent = group.title;
  $('where').textContent = `scene ${inSeries} of ${group.scenes.length}`;
  const runtime = clockText(manifest.durations.get(id));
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
  } else {
    delete document.body.dataset.player;
    delete stage.dataset.player;
  }
  $('scene').hidden = false;

  const label = `${numberLabel(scene)} ${scene.title}`;
  stage.dataset.theme = theme;
  mountFrame(new URL(playerSrc(id, theme, manifest.scenes), SITE).href, label);
}

function advanceToScene(id, opts) {
  if (isStageMaximized()) {
    renderScene(id, opts);
  } else {
    location.assign(scenePageHref(id));
  }
}

async function start() {
  const requested = sceneIdParam(location.search);
  if (!requested) {
    showMessage('Scene not found', 'This address does not name a scene.', 'missing');
    return;
  }
  manifest = await loadManifest(MANIFEST_URL);
  for (const w of manifest.warnings) console.warn(`scene page: ${w}`);
  if (!manifest.ok) {
    showMessage('Scene list unavailable', manifest.error, 'error');
    return;
  }
  const id = resolveScene(requested, manifest.scenes, ID_ALIASES);
  if (!id) {
    showMessage('Scene not found', `There is no scene ${requested} in the scene list.`, 'missing');
    return;
  }
  if (id !== requested) history.replaceState(null, '', scenePageHref(id));

  const light = $('light');
  theme = readTheme();
  light.checked = theme === 'light';
  light.addEventListener('change', () => {
    theme = light.checked ? 'light' : 'dark';
    storeTheme(theme);
    renderScene(currentId);
  });

  const autoNextEl = $('autonext');
  autoNext = readAutoNext();
  if (autoNextEl) {
    autoNextEl.checked = autoNext;
    autoNextEl.addEventListener('change', () => {
      autoNext = autoNextEl.checked;
      storeAutoNext(autoNext);
    });
  }

  $('end-replay').addEventListener('click', () => {
    hideEndCard();
    try {
      const pl = frame?.contentWindow?.__player;
      if (pl) { pl.seek(0); pl.play(); return; }
    } catch { /* fallback reload */ }
    renderScene(currentId);
  });
  $('end-cancel').addEventListener('click', () => hideEndCard());

  window.addEventListener('message', (ev) => {
    if (!ev || !ev.data || typeof ev.data !== 'object') return;
    if (ev.source !== frame?.contentWindow) return;
    if (ev.data.type === 'taa:ended') showEndCard();
    else if (ev.data.type === 'taa:activity') hideEndCard();
    else if (ev.data.type === 'taa:fullscreen') toggleFullscreen();
  });

  document.addEventListener('fullscreenchange', () => {
    layoutFrame();
    notifyPlayerFullscreen();
  });

  window.addEventListener('popstate', () => {
    const req = sceneIdParam(location.search);
    const nextId = req ? resolveScene(req, manifest.scenes, ID_ALIASES) : null;
    if (nextId && nextId !== currentId) renderScene(nextId);
  });

  new ResizeObserver(layoutFrame).observe(stage);
  $('skip').addEventListener('click', (ev) => { ev.preventDefault(); if (frame) frame.focus(); });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && stage.classList.contains('theater')) {
      ev.preventDefault();
      stage.classList.remove('theater');
      layoutFrame();
      notifyPlayerFullscreen();
      return;
    }
    const tag = ev.target && ev.target.tagName;
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && (ev.key === 'f' || ev.key === 'F')) {
      ev.preventDefault();
      toggleFullscreen();
      return;
    }
    const act = keyAction(ev, { inFrame: frame !== null && document.activeElement === frame });
    if (act) { ev.preventDefault(); follow(act); }
  });

  renderScene(id);
  document.body.dataset.state = 'ready';
}

start().catch((e) => {
  console.warn(e);
  showMessage('Scene page failed', e && e.message ? e.message : String(e), 'error');
});
