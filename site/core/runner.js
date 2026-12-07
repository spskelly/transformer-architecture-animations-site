// Scene runner: renderer, composer and bloom from the theme, the hermite camera with the spike's
// 9% view offset, and the caption and fade overlays. Ported from reference/spike-scene3.html.
//
//   const run = await mountScene({ container, scene, theme: 'dark', track?, data?, width?, height?, pixelRatio? })
//     data: the series2.json JSON (or its loadSeries2 view), required for series 2 scenes, absent for series 1
//     track: 'plain' (default) or 'detail', the caption track (core/track.js)
//   run.renderAt(t)            draws the frame for t; t is clamped into [0, duration], NaN -> 0
//   await run.setTheme(name)   disposes the scene and its materials, rebuilds in the new theme, redraws
//   run.setTrack(name)         switches the caption track and redraws the current frame at once
//   run.duration, run.theme, run.track, run.canvas, run.info(), run.dispose()
//
// Glossary chips (.rn-chips, first child of the caption block): on the plain track, a beat shows the
// definitions of its terms that no earlier beat used (chipsAt, at most 2). They sit above the caption
// tag in the same block, so they fade with the caption and cannot overlap it. The detail track shows
// no chips: it is the precise layer for viewers who already know the terms.
//
// The frame is a pure function of t: renderAt keeps no state between frames except what the scene
// recomputes from t. The scene meta is validated once, here, before anything is created; a bad meta,
// a missing WebGL 2 context, or a build() result without update/dispose throws an Error with `code`
// ('SCENE_INVALID', 'WEBGL_UNAVAILABLE', 'SCENE_BUILD', 'BAD_OPTIONS', 'DATA_MISSING', 'DATA_INVALID'). If a theme rebuild fails, the runner is
// broken: `theme` is null, `broken` holds the Error and renderAt throws it until a setTheme succeeds.
// Tunables and their evidence: docs/runner-tunables.md.

import * as THREE from '../vendor/three/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { validateMeta } from './contract.js';
import { getTheme, createMaterials, bloomEnabled } from './theme.js';
import { clamp, seg, easeOut, hermitePath, captionState, seededRng } from './timeline.js';
import { sceneData } from './data.js';
import { TRACKS, DEFAULT_TRACK, isTrack, captionText, chipsAt } from './track.js';

export { captionText, chipsAt };

// Spike values (reference/spike-scene3.html).
export const VIEW_OFFSET = 0.09;          // picture shifted up by 9% of the height, above the caption zone
export const CAMERA_FOV = 38;
export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 200;
// Gentle sway added to the camera position so the shot never fully stops: [amplitude, angular rate].
export const CAMERA_SWAY = Object.freeze({ x: [0.35, 0.45], y: [0.2, 0.37] });
export const FADE_SECONDS = 0.5;          // fade from and to the background at both ends
export const MAX_SIZE = 8192;
export const FONTS_CSS_TIMEOUT_MS = 3000; // bounded wait for vendor/fonts/fonts.css (see docs/runner-tunables.md)
const FONTS_CSS = new URL('../vendor/fonts/fonts.css', import.meta.url).href;
const STYLE_ID = 'rn-style';

function fail(code, message, extra = {}) {
  const e = new Error(message);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

/** Clamp any value to a finite t in [0, duration]. NaN and non-numbers give 0; +-Infinity clamp to the ends. */
export function clampTime(t, duration) {
  if (typeof t !== 'number' || Number.isNaN(t)) return 0;
  return clamp(t, 0, duration);
}

function hexToRgba(hex, a) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const EM_TOKEN = /<em( class="a")?>|<\/em>/g;

/**
 * Render caption markup into `el`. Only `<em>` and `<em class="a">` (attention colour) are markup;
 * everything else, including other tags, is shown as literal text. Never uses innerHTML.
 */
export function renderCaption(el, text) {
  el.textContent = '';
  const src = String(text);
  let cursor = 0;
  let em = null;
  const put = (s) => {
    if (!s) return;
    (em || el).appendChild(document.createTextNode(s));
  };
  for (const m of src.matchAll(EM_TOKEN)) {
    put(src.slice(cursor, m.index));
    cursor = m.index + m[0].length;
    if (m[0] === '</em>') {
      if (em) em = null;
      else put(m[0]);
    } else if (em) {
      put(m[0]);            // no nesting: an inner opening tag is text
    } else {
      em = document.createElement('em');
      if (m[1]) em.className = 'a';
      el.appendChild(em);
    }
  }
  put(src.slice(cursor));
}

// Overlay sizes scale with the stage (cqw of .rn-root) below 1280 px wide and are capped at the
// 1280x720 design values above it, so 1280 and wider frames and exports are unchanged
// (tests/e2e/caption-scale.test.mjs). N px at 1280 is N/12.8 cqw.
const CSS = `
.rn-root { position:absolute; inset:0; overflow:hidden; background:var(--rn-bg); container-type:size; }
.rn-root canvas { display:block; position:absolute; left:0; top:0; }
.rn-vignette { position:absolute; inset:0; pointer-events:none; background:radial-gradient(ellipse at center, transparent 52%, var(--rn-vignette) 100%); }
.rn-shade { position:absolute; left:0; right:0; bottom:0; height:min(300px,23.4375cqw); pointer-events:none; background:linear-gradient(to top, var(--rn-shade) 20%, var(--rn-shade-0)); }
.rn-caption { position:absolute; left:50%; bottom:min(96px,7.5cqw); width:min(880px,68.75cqw); transform:translateX(-50%); text-align:center; pointer-events:none; opacity:0; color:var(--rn-ink); }
.rn-cap-tag { font-family:var(--rn-mono); font-size:clamp(8px,.9375cqw,12px); letter-spacing:.22em; color:var(--rn-flow); margin-bottom:min(12px,.9375cqw); }
.rn-cap-text { font-family:var(--rn-caption-font); font-size:clamp(11px,2.5cqw,32px); line-height:1.32; font-weight:500; letter-spacing:-.012em; text-shadow:0 2px 28px var(--rn-bg), 0 0 2px var(--rn-bg); }
.rn-cap-text em { font-style:normal; color:var(--rn-flow); }
.rn-cap-text em.a { color:var(--rn-attention); }
.rn-chips { display:flex; flex-wrap:wrap; justify-content:center; align-items:flex-start; gap:min(10px,.78125cqw); width:min(880px,90cqw); position:relative; left:50%; transform:translateX(-50%); margin-bottom:min(14px,1.09375cqw); }
.rn-chips:empty { display:none; }
.rn-chip { max-width:min(400px,43cqw); box-sizing:border-box; padding:min(6px,.46875cqw) min(11px,.859375cqw); border:1px solid var(--rn-chip-line); border-radius:min(5px,.390625cqw); background:var(--rn-chip-bg); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); text-align:left; font-family:var(--rn-caption-font); font-size:clamp(11px,1.05cqw,13px); line-height:1.35; color:var(--rn-dim); }
.rn-chip-term { display:inline; font-family:var(--rn-mono); font-size:.85em; letter-spacing:.08em; color:var(--rn-flow); margin-right:.6em; }
.rn-chip-def { display:inline; color:var(--rn-ink); opacity:.82; }
.rn-fade { position:absolute; inset:0; pointer-events:none; background:var(--rn-bg); opacity:1; }
@container (max-width: 540px) {
  .rn-caption { bottom:36px; width:92cqw; }
  .rn-cap-tag { font-size:7.5px; margin-bottom:3px; letter-spacing:.16em; }
  .rn-cap-text { font-size:10.5px; line-height:1.25; }
}
@container (max-height: 280px) {
  .rn-chips { display:none; }
}
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

// The vendored @font-face rules must be registered before document.fonts.load can find the faces.
// A link that already failed never fires load or error again and keeps sheet === null, so the wait
// is bounded: after FONTS_CSS_TIMEOUT_MS the runner warns and carries on with fallback fonts.
async function ensureFontsCss() {
  let link = [...document.querySelectorAll('link[rel="stylesheet"]')].find((l) => l.href === FONTS_CSS);
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_CSS;
    document.head.appendChild(link);
  }
  let outcome = 'present';
  if (!link.sheet) {
    outcome = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(`no response within ${FONTS_CSS_TIMEOUT_MS} ms`), FONTS_CSS_TIMEOUT_MS);
      const done = (what) => () => { clearTimeout(timer); resolve(what); };
      link.addEventListener('load', done('load'), { once: true });
      link.addEventListener('error', done('error'), { once: true });
    });
  }
  // Chrome gives a failed (404 or aborted) stylesheet a sheet whose rules are empty or unreadable.
  let rules = 0;
  try { rules = link.sheet ? link.sheet.cssRules.length : 0; } catch { rules = 0; }
  if (rules === 0) {
    console.warn(`runner: ${FONTS_CSS} did not load (${outcome}); labels and captions will use fallback fonts`);
  }
}

/** Load every face a theme uses. Must finish before any label is made: labels bake the font into a texture. */
async function loadThemeFonts(theme) {
  await ensureFontsCss();
  const specs = [
    `400 44px ${theme.fonts.mono}`,
    `500 44px ${theme.fonts.mono}`,
    `400 32px ${theme.fonts.caption}`,
    `500 32px ${theme.fonts.caption}`,
    `600 32px ${theme.fonts.caption}`,
  ];
  const results = await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => [])));
  results.forEach((faces, i) => {
    if (!faces || faces.length === 0) console.warn(`runner: no font face loaded for ${specs[i]}; labels would use a fallback`);
  });
}

function checkOptions(o) {
  if (!o || typeof o !== 'object') throw fail('BAD_OPTIONS', 'mountScene: an options object is required');
  const { container, scene, theme, width, height, pixelRatio, track } = o;
  if (typeof HTMLElement === 'undefined' || !(container instanceof HTMLElement)) {
    throw fail('BAD_OPTIONS', 'mountScene: container must be an HTMLElement');
  }
  getTheme(theme); // throws on unknown names
  const size = (v, name) => {
    if (v === undefined) return;
    if (!Number.isInteger(v) || v < 1 || v > MAX_SIZE) {
      throw fail('BAD_OPTIONS', `mountScene: ${name} must be an integer from 1 to ${MAX_SIZE}, got ${String(v)}`);
    }
  };
  size(width, 'width');
  size(height, 'height');
  if (pixelRatio !== undefined && (typeof pixelRatio !== 'number' || !Number.isFinite(pixelRatio) || pixelRatio <= 0 || pixelRatio > 4)) {
    throw fail('BAD_OPTIONS', `mountScene: pixelRatio must be a number in (0, 4], got ${String(pixelRatio)}`);
  }
  if (track !== undefined && !isTrack(track)) {
    throw fail('BAD_OPTIONS', `mountScene: track must be one of ${TRACKS.join(', ')}, got ${JSON.stringify(track) ?? String(track)}`);
  }
  if (!scene || typeof scene !== 'object') throw fail('SCENE_INVALID', 'mountScene: scene must be an object (the scene module default export)');
}

/** Validate a scene once. Returns its meta (without build). Throws SCENE_INVALID listing every issue. */
export function checkScene(scene) {
  if (!scene || typeof scene !== 'object') throw fail('SCENE_INVALID', 'scene must be an object (the scene module default export)');
  const { build, ...meta } = scene;
  const issues = validateMeta(meta);
  if (typeof build !== 'function') issues.push({ rule: 'build', message: `build must be a function, got ${build === null ? 'null' : typeof build}` });
  if (issues.length > 0) {
    const name = typeof meta.id === 'string' ? meta.id : '(no valid id)';
    const lines = issues.map((i) => `  - [${i.rule}] ${i.message}`).join('\n');
    throw fail('SCENE_INVALID', `Scene ${name} is invalid (${issues.length} issue${issues.length === 1 ? '' : 's'}):\n${lines}`, { issues });
  }
  return meta;
}

function webgl2Context(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false, antialias: true, depth: true, stencil: false,
      premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
  } catch { gl = null; }
  if (!gl) {
    throw fail('WEBGL_UNAVAILABLE', 'This player needs WebGL 2, and this browser has it turned off or does not support it. '
      + 'Try a current Chrome, Edge or Firefox with hardware acceleration enabled.');
  }
  return gl;
}

// Dispose whatever a scene left attached under its root after its own dispose().
function sweep(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (m.map && !seen.has(m.map)) { seen.add(m.map); m.map.dispose(); }
      m.dispose();
    }
  });
  root.clear();
}

export async function mountScene(options) {
  checkOptions(options);
  const meta = checkScene(options.scene);       // validated once; captionState below never sees bad beats
  const { container, scene: sceneDef } = options;
  // ctx.data is decided by meta.series (core/data.js sceneData): null for series 1, the Series 2 view for
  // series 2. A missing or invalid view fails here, before any canvas or DOM exists.
  let data;
  try { data = sceneData(meta, options.data); } catch (e) {
    throw fail(e.code === 'DATA_MISSING' ? 'DATA_MISSING' : e.code === 'DATA_INVALID' ? 'DATA_INVALID' : 'BAD_OPTIONS', `Scene ${meta.id}: ${e.message}`, { cause: e });
  }
  const duration = meta.duration;
  const beats = meta.beats;
  const sway = meta.cameraSway ?? 1;            // per-scene wobble scale (docs/runner-tunables.md)
  const cameraPath = hermitePath(meta.camera.map((k) => ({ t: k.t, v: [...k.pos, ...k.target] })));

  const canvas = document.createElement('canvas');
  const gl = webgl2Context(canvas);             // before any DOM or GPU object exists

  const fixedW = options.width;
  const fixedH = options.height;
  const pixelRatio = options.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2);
  const sizeNow = () => ({
    w: fixedW ?? Math.max(1, container.clientWidth || window.innerWidth),
    h: fixedH ?? Math.max(1, container.clientHeight || window.innerHeight),
  });

  ensureStyle();
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const rootEl = document.createElement('div');
  rootEl.className = 'rn-root';
  const mk = (cls, parent = rootEl) => { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; };
  rootEl.appendChild(canvas);
  mk('rn-vignette');
  mk('rn-shade');
  const captionEl = mk('rn-caption');
  const chipsEl = mk('rn-chips', captionEl);
  const capTag = mk('rn-cap-tag', captionEl);
  const capText = mk('rn-cap-text', captionEl);
  const fadeEl = mk('rn-fade');
  container.appendChild(rootEl);

  let renderer = null;
  let composer = null;
  let bloom = null;
  let output = null;
  let built = null;
  let materials = null;
  let sceneRoot = null;
  let themeName = null;
  let lastT = 0;
  let capIdx = -1;
  let capTrack = null;            // the track the caption DOM was last filled for
  let trackName = options.track ?? DEFAULT_TRACK;
  let disposed = false;
  let broken = null;              // Error from a failed theme rebuild; renderAt throws until a rebuild succeeds
  let chain = Promise.resolve();

  const scene3 = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR);

  const resize = () => {
    const { w, h } = sizeNow();
    renderer.setSize(w, h);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, h * VIEW_OFFSET, w, h);
    camera.updateProjectionMatrix();
  };
  const onResize = () => { if (!disposed) { resize(); renderFrame(lastT); } };

  const applyThemeLook = (theme) => {
    renderer.setClearColor(theme.bg, 1);
    // Light theme blends normally and gets no bloom at all; its near-off bloom numbers are placeholders.
    bloom.enabled = bloomEnabled(theme);
    bloom.strength = theme.bloom.strength;
    bloom.radius = theme.bloom.radius;
    bloom.threshold = theme.bloom.threshold;
    const vars = {
      '--rn-bg': theme.bg, '--rn-ink': theme.ink, '--rn-dim': theme.dim, '--rn-flow': theme.flow,
      '--rn-attention': theme.attention, '--rn-mono': theme.fonts.mono, '--rn-caption-font': theme.fonts.caption,
      '--rn-vignette': `rgba(0,0,0,${theme.vignette})`, '--rn-shade': hexToRgba(theme.bg, 0.92), '--rn-shade-0': hexToRgba(theme.bg, 0),
      '--rn-chip-bg': hexToRgba(theme.bg, theme.blending === 'additive' ? 0.92 : 0.95), '--rn-chip-line': hexToRgba(theme.dim, 0.45),
    };
    for (const [k, v] of Object.entries(vars)) rootEl.style.setProperty(k, v);
  };

  const teardownScene = () => {
    const b = built;
    built = null;
    try { if (b) b.dispose(); } finally {
      if (sceneRoot) { sweep(sceneRoot); scene3.remove(sceneRoot); sceneRoot = null; }
      if (materials) { materials.dispose(); materials = null; }
    }
  };

  const buildScene = (theme) => {
    sceneRoot = new THREE.Group();
    scene3.add(sceneRoot);
    materials = createMaterials(THREE, theme);
    let result;
    try {
      result = sceneDef.build({ THREE, root: sceneRoot, theme, materials, rng: seededRng, data });
    } catch (e) {
      teardownScene();
      throw fail('SCENE_BUILD', `Scene ${meta.id}: build() threw: ${e && e.message ? e.message : String(e)}`, { cause: e });
    }
    if (!result || typeof result !== 'object') {
      teardownScene();
      const got = result === null ? 'null' : typeof result;
      throw fail('SCENE_BUILD', `Scene ${meta.id}: build() must return an object with update(t, env) and dispose(), got ${got}`);
    }
    const okUpdate = typeof result.update === 'function';
    const okDispose = typeof result.dispose === 'function';
    if (!okUpdate || !okDispose) {
      if (okDispose) { try { result.dispose(); } catch { /* already failing */ } }
      teardownScene();
      const missing = [!okUpdate && 'update(t, env)', !okDispose && 'dispose()'].filter(Boolean).join(' and ');
      throw fail('SCENE_BUILD', `Scene ${meta.id}: build() must return an object with update(t, env) and dispose(); missing ${missing}`);
    }
    built = result;
  };

  const placeCamera = (t) => {
    const v = cameraPath(t);
    camera.position.set(
      v[0] + Math.sin(t * CAMERA_SWAY.x[1]) * CAMERA_SWAY.x[0] * sway,
      v[1] + Math.cos(t * CAMERA_SWAY.y[1]) * CAMERA_SWAY.y[0] * sway,
      v[2],
    );
    camera.lookAt(v[3], v[4], v[5]);
  };

  const updateCaption = (t) => {
    const { index, alpha } = captionState(beats, t, duration);
    if (index !== capIdx || trackName !== capTrack) {
      capIdx = index;
      capTrack = trackName;
      chipsEl.textContent = '';
      if (index >= 0) {
        capTag.textContent = beats[index].tag;
        renderCaption(capText, captionText(beats[index], trackName));
        if (trackName === 'plain') {
          for (const c of chipsAt(beats, index, meta.series)) {
            const chip = mk('rn-chip', chipsEl);
            chip.dataset.term = c.key;
            mk('rn-chip-term', chip).textContent = c.label;
            mk('rn-chip-def', chip).textContent = c.def;
          }
        }
      }
    }
    const a = index < 0 ? 0 : alpha;
    captionEl.style.opacity = String(a);
    captionEl.style.transform = `translateX(-50%) translateY(${((1 - a) * 12).toFixed(1)}px)`;
  };

  function renderFrame(t) {
    lastT = clampTime(t, duration);
    if (!built) return;                         // mid-rebuild: the rebuild redraws at lastT
    const tt = lastT;
    placeCamera(tt);
    built.update(tt, { theme: themeName });
    updateCaption(tt);
    fadeEl.style.opacity = String(1 - Math.min(easeOut(seg(tt, 0, FADE_SECONDS)), 1 - seg(tt, duration - FADE_SECONDS, duration)));
    composer.render();
  }

  const destroy = () => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('resize', onResize);
    try { teardownScene(); } catch { /* keep releasing */ }
    if (bloom) bloom.dispose();
    if (output) output.dispose();
    if (composer) composer.dispose();
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
    rootEl.remove();
  };

  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(pixelRatio);
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene3, camera));
    const { w, h } = sizeNow();
    const first = getTheme(options.theme);
    bloom = new UnrealBloomPass(new THREE.Vector2(w, h), first.bloom.strength, first.bloom.radius, first.bloom.threshold);
    composer.addPass(bloom);
    output = new OutputPass();
    composer.addPass(output);
    resize();
    applyThemeLook(first);
    await loadThemeFonts(first);
    themeName = first.name;
    buildScene(first);
    renderFrame(0);
  } catch (e) {
    destroy();
    throw e;
  }
  if (fixedW === undefined || fixedH === undefined) window.addEventListener('resize', onResize);

  const switchTheme = async (name) => {
    if (disposed) throw fail('DISPOSED', 'runner is disposed');
    const theme = getTheme(name);
    if (theme.name === themeName && built) return;
    await loadThemeFonts(theme);                 // old scene keeps showing while fonts load
    if (disposed) throw fail('DISPOSED', 'runner is disposed');
    themeName = null;               // no theme is healthy until the new build succeeds
    capIdx = -1;
    try {
      teardownScene();              // a dispose() that throws is a failed rebuild too, not a silent stale frame
      applyThemeLook(theme);
      buildScene(theme);
    } catch (e) {
      broken = fail('BROKEN', `runner is broken: rebuilding the scene in the ${theme.name} theme failed: ${e.message}`, { cause: e });
      throw e;
    }
    broken = null;
    themeName = theme.name;
    renderFrame(lastT);
  };

  return {
    duration,
    /** Current theme name, or null while a theme rebuild has failed (see `broken`). */
    get theme() { return themeName; },
    /** Current caption track, 'plain' or 'detail'. */
    get track() { return trackName; },
    /** The Error from a failed theme rebuild, or null. A later successful setTheme clears it. */
    get broken() { return broken; },
    get canvas() { return canvas; },
    renderAt(t) {
      if (disposed) throw fail('DISPOSED', 'runner is disposed');
      if (broken) throw broken;
      renderFrame(t);
    },
    /**
     * Switch the caption track and redraw the current frame at once (no fade: the beat and its alpha
     * are unchanged, only the words and chips). Throws BAD_OPTIONS on an unknown track, changing nothing.
     * While the runner is broken the track is recorded and shows on the first good frame.
     */
    setTrack(name) {
      if (disposed) throw fail('DISPOSED', 'runner is disposed');
      if (!isTrack(name)) throw fail('BAD_OPTIONS', `setTrack: track must be one of ${TRACKS.join(', ')}, got ${JSON.stringify(name) ?? String(name)}`);
      trackName = name;
      if (!broken) renderFrame(lastT);
    },
    setTheme(name) {
      try { getTheme(name); } catch (e) { return Promise.reject(e); }
      const run = chain.then(() => switchTheme(name));
      chain = run.catch(() => {});
      return run;
    },
    info() {
      const m = renderer.info.memory;
      return { geometries: m.geometries, textures: m.textures, programs: renderer.info.programs ? renderer.info.programs.length : 0, bloom: bloom.enabled };
    },
    dispose: destroy,
  };
}
