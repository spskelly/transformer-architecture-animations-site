// Interactive Blended 3D + 2D Player (site/interactive.html).
// Loads any scene whose meta has player: 'interactive' (Series 4, 5, 6), mounts core/rig.js,
// renders the scene's 2D Field Guide inspector + interactive controls, and switches cleanly between:
//   - Explore (default): Split / 3D / 2D + step/scrub + narration & glossary outside the canvas
//   - Watch: distraction-free 16:9 autoplay with scrubber and clean caption strip
//   - Studio (secondary button or ?studio=1): free 3D orbit + PNG capture + .srt export
// Exposes window.renderAt(t) and window.DURATION for deterministic stills and visual QA.

import { createRig, blendState, buildSRT, DEFAULT_STATE } from '../core/rig.js';
import { parsePlayerParams, chooseTrack, storageOf, writeStoredTrack } from '../core/player.js';
import { createNarration } from '../core/narration.js';
import { clamp } from '../core/timeline.js';
import { lookupTerm } from '../core/glossary.js';
import { ID_PATTERN } from '../core/contract.js';

const SITE_ROOT = new URL('../', import.meta.url);
const $ = (id) => document.getElementById(id);

const ICON_PLAY = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.6v9H2.5zm4.4 0h2.6v9H6.9z" fill="currentColor"/></svg>';

function showError(msg) {
  const box = $('scene-error');
  box.querySelector('h1').textContent = 'Scene could not be loaded';
  box.querySelector('pre').textContent = msg;
  box.hidden = false;
  document.body.dataset.state = 'error';
}

// Safe caption renderer supporting only <em> and <em class="a"> (matching core/runner.js).
const EM_TOKEN = /<em( class="a")?>|<\/em>/g;
function renderMarkup(el, text) {
  el.textContent = '';
  const src = String(text || '');
  let cursor = 0;
  let em = null;
  const put = (s) => { if (s) (em || el).append(document.createTextNode(s)); };
  EM_TOKEN.lastIndex = 0;
  for (let m; (m = EM_TOKEN.exec(src)); ) {
    put(src.slice(cursor, m.index));
    cursor = m.index + m[0].length;
    if (m[0] === '</em>') { if (em) em = null; else put(m[0]); }
    else if (em) put(m[0]);
    else { em = document.createElement('em'); if (m[1]) em.className = 'a'; el.append(em); }
  }
  put(src.slice(cursor));
}

async function loadInteractiveModule(params) {
  const id = params.scene;
  if (!id || !ID_PATTERN.test(id)) throw new Error(`Invalid or missing ?scene= id: ${JSON.stringify(id)}`);
  const res = await fetch(new URL('scenes/manifest.json', SITE_ROOT).href, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load scenes/manifest.json (HTTP ${res.status})`);
  const manifest = await res.json();
  const entry = Array.isArray(manifest.scenes) ? manifest.scenes.find((s) => s.id === id) : null;
  if (!entry) throw new Error(`Scene ${id} is not listed in scenes/manifest.json`);
  const modUrl = new URL(`scenes/${entry.path}/scene.js`, SITE_ROOT).href;
  const mod = await import(modUrl);
  if (!mod.default || !mod.interactive) throw new Error(`Scene ${id} does not export both default scene and interactive spec`);
  return { scene: mod.default, spec: mod.interactive };
}

function beatIndexAt(beats, t) {
  let idx = 0;
  for (let i = 0; i < beats.length; i += 1) {
    if (t >= beats[i].t) idx = i;
  }
  return idx;
}

function rigStateAt(metaBeats, specBeats, t) {
  if (!specBeats.length) return { ...DEFAULT_STATE };
  const idx = beatIndexAt(metaBeats, t);
  const cur = specBeats[idx]?.rig || DEFAULT_STATE;
  const next = specBeats[Math.min(specBeats.length - 1, idx + 1)]?.rig || cur;
  const bCur = metaBeats[idx];
  const bNext = metaBeats[idx + 1];
  if (!bNext) return { ...DEFAULT_STATE, ...cur };
  const span = Math.max(0.4, bNext.t - bCur.t);
  // Hold the current beat's rig state smoothly, then morph cleanly during the last 1.2 s into the next beat.
  const morphWindow = Math.min(1.2, span * 0.3);
  const morphStart = bNext.t - morphWindow;
  if (t <= morphStart) return { ...DEFAULT_STATE, ...cur };
  return blendState(cur, next, clamp((t - morphStart) / morphWindow, 0, 1));
}

async function start() {
  const params = parsePlayerParams(location.search);
  const urlParams = new URLSearchParams(location.search);
  const storage = storageOf(window);

  const { scene, spec } = await loadInteractiveModule(params);
  const duration = scene.duration;
  const metaBeats = scene.beats;
  const specBeats = spec.beats || [];

  let theme = params.theme;
  let track = chooseTrack({ urlTrack: params.trackSet ? params.track : null, storage });
  let mode = urlParams.get('studio') === '1' ? 'studio' : (urlParams.get('mode') === 'watch' ? 'watch' : 'explore');
  let focus = 'split';
  let curT = params.t !== null ? clamp(params.t, 0, duration) : (metaBeats[0]?.t ?? 0);
  let playing = mode === 'watch' && params.autoplay && !params.frozen;
  let lastBeatIdx = -1;
  let lastPlayingUi = null;

  // Interactive sandbox control values
  const values = {};
  for (const ctrl of (spec.controls || [])) {
    values[ctrl.id] = ctrl.defaultValue;
  }

  const shell = $('shell');
  document.body.dataset.theme = theme;
  if (spec.modelBadge) {
    const pill = $('model-pill');
    pill.textContent = spec.modelBadge;
    pill.hidden = false;
  }
  $('insp-title').textContent = spec.inspectorTitle || '2D Field Guide Inspector';
  $('insp-note').textContent = spec.inspectorNote || '';
  $('st-badge').value = `SERIES ${scene.series} · SCENE ${scene.number}`;
  $('st-title').value = scene.title;
  $('st-sub').value = metaBeats[0]?.plain || '';

  const initialRowSet = specBeats[0]?.rig?.rowSet || '36';
  const rig = createRig($('rig-host'), { themeName: theme, orbit: mode === 'studio', rowSet: initialRowSet });

  const syncVoiceBtn = ({ enabled, blocked, missing }) => {
    const vb = $('btn-voice');
    if (!vb) return;
    vb.hidden = Boolean(missing);
    const active = enabled && !blocked;
    vb.textContent = blocked ? 'Unmute' : (enabled ? 'Voice' : 'Muted');
    vb.setAttribute('aria-pressed', String(active));
    vb.setAttribute('aria-label', blocked ? 'Unmute spoken narration' : (enabled ? 'Mute spoken narration' : 'Enable spoken narration'));
  };
  const voice = createNarration({
    sceneId: scene.id,
    track,
    storage,
    onChange: syncVoiceBtn,
  });

  // Build clickable beat outline & scrubber ticks
  const outline = $('outline');
  const scrub = $('scrub');
  const outlineButtons = [];
  metaBeats.forEach((b, i) => {
    const sb = specBeats[i] || {};
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1).padStart(2, '0');
    const title = document.createElement('span');
    title.className = 't';
    title.textContent = sb.shortTitle || b.tag.replace(/^\d+\s*·\s*/, '');
    const tm = document.createElement('span');
    tm.className = 'tm';
    tm.textContent = `${Math.round(b.t)}s`;
    btn.append(num, title, tm);
    btn.addEventListener('click', () => {
      playing = false;
      curT = b.t + 0.05;
      voice.seek(curT, false);
      draw(true);
    });
    li.append(btn);
    outline.append(li);
    outlineButtons.push(btn);

    if (b.t > 0) {
      const tick = document.createElement('div');
      tick.className = 'scrub-tick';
      tick.style.left = `${(b.t / duration) * 100}%`;
      tick.title = b.tag;
      tick.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      tick.addEventListener('click', (ev) => {
        ev.stopPropagation();
        playing = false;
        curT = b.t + 0.05;
        voice.seek(curT, false);
        draw(true);
      });
      scrub.append(tick);
    }
  });

  // Render glossary chips for the active beat (outside 3D canvas)
  function renderChips(beat) {
    const host = $('chips');
    host.replaceChildren();
    if (track !== 'plain' || !Array.isArray(beat.terms) || beat.terms.length === 0) return;
    for (const key of beat.terms) {
      const entry = lookupTerm(scene.series, key);
      if (!entry) continue;
      const chip = document.createElement('div');
      chip.className = 'chip';
      const b = document.createElement('b');
      b.textContent = entry.label;
      chip.append(b, document.createTextNode(entry.def));
      host.append(chip);
    }
  }

  // Build interactive sandbox controls once and update inspector on state change
  let sandboxEl = null;
  function buildSandbox() {
    if (!Array.isArray(spec.controls) || spec.controls.length === 0) return null;
    const bar = document.createElement('div');
    bar.className = 'sandbox';
    for (const ctrl of spec.controls) {
      if (ctrl.type === 'range') {
        const lab = document.createElement('label');
        lab.append(document.createTextNode(ctrl.label));
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(ctrl.min);
        input.max = String(ctrl.max);
        input.step = String(ctrl.step ?? 1);
        input.value = String(values[ctrl.id]);
        const val = document.createElement('span');
        val.className = 'val';
        val.textContent = ctrl.format ? ctrl.format(values[ctrl.id]) : String(values[ctrl.id]);
        input.addEventListener('input', () => {
          values[ctrl.id] = Number(input.value);
          val.textContent = ctrl.format ? ctrl.format(values[ctrl.id]) : String(values[ctrl.id]);
          draw(true);
        });
        lab.append(input, val);
        bar.append(lab);
      } else if (ctrl.type === 'pills') {
        const lab = document.createElement('label');
        lab.append(document.createTextNode(ctrl.label));
        const grp = document.createElement('span');
        grp.className = 'sandbox-pills';
        const btns = [];
        for (const opt of ctrl.options) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opt.label;
          btn.setAttribute('aria-pressed', String(values[ctrl.id] === opt.value));
          btn.addEventListener('click', () => {
            values[ctrl.id] = opt.value;
            for (const o of btns) o.btn.setAttribute('aria-pressed', String(o.value === opt.value));
            draw(true);
          });
          grp.append(btn);
          btns.push({ btn, value: opt.value });
        }
        lab.append(grp);
        bar.append(lab);
      }
    }
    return bar;
  }
  sandboxEl = buildSandbox();

  function renderInspector(beatIdx) {
    const body = $('insp-body');
    const beat = metaBeats[beatIdx];
    const sb = specBeats[beatIdx] || {};
    body.replaceChildren();
    if (sandboxEl) body.append(sandboxEl);
    const content = document.createElement('div');
    content.style.display = 'flex';
    content.style.flexDirection = 'column';
    content.style.gap = '10px';
    if (typeof spec.renderInspector === 'function') {
      spec.renderInspector(content, { beatIndex: beatIdx, beat, specBeat: sb, values, theme, track });
    }
    body.append(content);
  }

  function currentRigState() {
    let st = rigStateAt(metaBeats, specBeats, curT);
    if (typeof spec.applyControls === 'function') {
      st = { ...st, ...spec.applyControls(st, values, beatIndexAt(metaBeats, curT)) };
    }
    return st;
  }

  function syncToolbar() {
    shell.dataset.mode = mode;
    shell.dataset.focus = focus;
    $('mode-explore').setAttribute('aria-pressed', String(mode === 'explore'));
    $('mode-watch').setAttribute('aria-pressed', String(mode === 'watch'));
    $('btn-studio').setAttribute('aria-pressed', String(mode === 'studio'));
    $('focus-group').style.display = mode === 'explore' ? 'inline-flex' : 'none';
    for (const b of document.querySelectorAll('#focus-group button')) {
      b.setAttribute('aria-pressed', String(b.dataset.focus === focus));
    }
    $('btn-track').textContent = track === 'plain' ? 'Detail' : 'Plain';
    $('btn-track').setAttribute('aria-pressed', String(track === 'detail'));
    $('btn-theme').textContent = theme === 'dark' ? 'Light' : 'Dark';
    $('btn-theme').setAttribute('aria-pressed', String(theme === 'light'));
    rig.setOrbit(mode === 'studio');
    setTimeout(() => rig.resize(), 0);
  }

  function draw(forceUi = false) {
    const idx = beatIndexAt(metaBeats, curT);
    const b = metaBeats[idx];
    const sb = specBeats[idx] || {};

    rig.render(currentRigState(), curT);

    // Transport UI — only mutate play button icon when playing state actually flips,
    // so 60fps frames never detach the <svg> between mousedown and mouseup.
    if (playing !== lastPlayingUi) {
      lastPlayingUi = playing;
      const playBtn = $('btn-play');
      playBtn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
      playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      playBtn.setAttribute('aria-pressed', String(playing));
    }
    const pct = `${(curT / duration) * 100}%`;
    $('scrub-fill').style.width = pct;
    $('scrub-knob').style.left = pct;
    $('clock').textContent = `${curT.toFixed(1)} / ${duration.toFixed(1)}`;
    voice.sync({ playing, t: curT, track });

    if (forceUi || idx !== lastBeatIdx) {
      lastBeatIdx = idx;
      const capText = track === 'detail' ? b.caption : b.plain;
      $('beat-tag').textContent = b.tag;
      renderMarkup($('beat-text'), capText);
      $('watch-cap-tag').textContent = b.tag;
      renderMarkup($('watch-cap-text'), capText);

      const statEl = $('beat-stat');
      if (sb.stat) {
        statEl.textContent = sb.stat;
        statEl.hidden = false;
      } else {
        statEl.hidden = true;
      }
      renderChips(b);
      outlineButtons.forEach((btn, i) => {
        if (i === idx) btn.setAttribute('aria-current', 'step');
        else btn.removeAttribute('aria-current');
      });
      renderInspector(idx);
    }
  }

  // Event wiring
  $('mode-explore').addEventListener('click', () => { mode = 'explore'; syncToolbar(); draw(true); });
  $('mode-watch').addEventListener('click', () => {
    mode = 'watch';
    playing = true;
    voice.unlock(curT, true);
    syncToolbar();
    draw(true);
  });
  $('btn-studio').addEventListener('click', () => {
    mode = mode === 'studio' ? 'explore' : 'studio';
    if (mode === 'studio') { playing = false; voice.stop(); }
    syncToolbar();
    draw(true);
  });
  for (const b of document.querySelectorAll('#focus-group button')) {
    b.addEventListener('click', () => { focus = b.dataset.focus; syncToolbar(); draw(true); });
  }
  $('btn-voice').addEventListener('click', () => {
    voice.toggle(curT, playing);
  });
  $('btn-track').addEventListener('click', () => {
    track = track === 'plain' ? 'detail' : 'plain';
    writeStoredTrack(storage, track);
    voice.setTrack(track, curT, playing);
    syncToolbar();
    draw(true);
  });
  $('btn-theme').addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.body.dataset.theme = theme;
    rig.setTheme(theme);
    syncToolbar();
    draw(true);
  });

  $('btn-play').addEventListener('click', () => {
    if (!playing && curT >= duration - 0.1) curT = 0;
    playing = !playing;
    voice.unlock(curT, playing);
    draw(false);
  });
  const stepBeat = (delta) => {
    playing = false;
    const idx = beatIndexAt(metaBeats, curT);
    const nextIdx = clamp(idx + delta, 0, metaBeats.length - 1);
    curT = metaBeats[nextIdx].t + 0.05;
    voice.seek(curT, false);
    draw(true);
  };
  $('btn-prev').addEventListener('click', () => stepBeat(-1));
  $('btn-next').addEventListener('click', () => stepBeat(1));

  // Pointer scrubbing
  let scrubbing = false;
  const scrubAt = (ev) => {
    const r = scrub.getBoundingClientRect();
    const u = clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1);
    curT = u * duration;
    draw(false);
  };
  scrub.addEventListener('pointerdown', (ev) => {
    scrubbing = true;
    playing = false;
    voice.stop();
    scrub.setPointerCapture?.(ev.pointerId);
    scrubAt(ev);
  });
  scrub.addEventListener('pointermove', (ev) => { if (scrubbing) scrubAt(ev); });
  scrub.addEventListener('pointerup', () => { scrubbing = false; voice.seek(curT, false); });

  // Studio downloads
  $('btn-png').addEventListener('click', () => {
    const [w, h] = $('st-aspect').value.split('x').map(Number);
    const url = rig.capturePNG({
      width: w, height: h, state: currentRigState(), animT: curT,
      overlay: { badge: $('st-badge').value.trim(), title: $('st-title').value.trim(), subtitle: $('st-sub').value.trim() },
    });
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scene.id}-${w}x${h}.png`;
    a.click();
  });
  $('btn-srt').addEventListener('click', () => {
    const srt = buildSRT(metaBeats, track);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${scene.id}-${track}.srt`;
    a.click();
  });
  $('btn-reset-cam').addEventListener('click', () => { rig.resetOrbit(); draw(false); });

  // Keyboard controls
  window.addEventListener('keydown', (ev) => {
    const tag = ev.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (ev.code === 'Space') { ev.preventDefault(); $('btn-play').click(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepBeat(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepBeat(-1); }
    else if (ev.key === 'Home') { ev.preventDefault(); playing = false; curT = 0; draw(true); }
    else if (ev.key === 'End') { ev.preventDefault(); playing = false; curT = duration; draw(true); }
    else if (ev.key === 'd' || ev.key === 'D') { $('btn-track').click(); }
    else if (ev.key === 'm' || ev.key === 'M') { $('btn-voice').click(); }
    else if (ev.key === 'w' || ev.key === 'W') {
      mode = mode === 'watch' ? 'explore' : 'watch';
      syncToolbar();
      draw(true);
    }
  });

  // Animation loop
  let prevMs = performance.now();
  let frozenByRenderAt = params.frozen;
  let idleAnim = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - prevMs) / 1000);
    prevMs = now;
    if (playing) {
      curT += dt;
      if (curT >= duration) { curT = duration; playing = false; }
      draw(false);
    } else if (!frozenByRenderAt) {
      idleAnim += dt;
      rig.render(currentRigState(), curT + idleAnim);
    }
    requestAnimationFrame(tick);
  }

  // Deterministic export / QA hooks (matching site/player.html)
  window.DURATION = duration;
  window.renderAt = (t) => {
    playing = false;
    frozenByRenderAt = true;
    curT = clamp(Number(t) || 0, 0, duration);
    voice.stop();
    draw(true);
  };

  syncToolbar();
  draw(true);
  document.body.dataset.state = 'ready';
  requestAnimationFrame(tick);
}

start().catch((err) => {
  console.error(err);
  showError(err && err.message ? err.message : String(err));
});
