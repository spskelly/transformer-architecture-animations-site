// Themes and theme-driven materials. Scenes never hard-code colors or blending: they ask for a material here.
// Dark values come from the approved spike (reference/spike-scene3.html), light values from the approved mockup.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export const THEMES = deepFreeze({
  // Instrument panel: additive glow on near-black.
  dark: {
    name: 'dark',
    bg: '#05080c',
    ink: '#dcecf5',
    dim: '#6f8a9b',
    flow: '#4fd1ff',
    attention: '#ffb347',
    danger: '#ff5577',
    ok: '#4fe3a0',
    pending: '#5d7a8c',
    cellFill: '#0a2a3a',
    edge: '#4fd1ff', // spike line-segment color (0x4fd1ff), same as flow
    fonts: { caption: "Inter, system-ui, 'Segoe UI', sans-serif", mono: "'JetBrains Mono', ui-monospace, Consolas, monospace", label: "'JetBrains Mono', ui-monospace, Consolas, monospace" },
    bars: '#4fd1ff', // barcode bars at rest: the flow colour, as in the spike
    // Cell look (core/grid.js): opacity = [base * visibility, + lit * k]; gain brightens lit cells
    // (additive only); heat and tint move bars, edges and backing toward the accent when lit. Spike values.
    cell: { back: [0.16, 0.22], edge: [0.28, 0.7], face: [0.30, 0.7], gain: 1.8, heat: 0, tint: 0, barAlpha: 0.35, edgeDim: 1, dimGamma: 1 },
    // Arcs (core/paths.js): line opacity at full alpha, blocked-arc opacity, stroke width in world units
    // (0 = the 1 px line the spike drew), packet sprite style. Spike values.
    strokes: { arc: 0.6, blocked: 0.85, width: 0, packet: 'glow' },
    // Background dust (materials.points): spike PointsMaterial(0x4fd1ff, size 0.07, opacity 0.35).
    dust: { color: '#4fd1ff', opacity: 0.35, size: 0.07 },
    blending: 'additive',
    // Spike values: UnrealBloomPass(strength 0.38, radius 0.18, threshold 0.3).
    bloom: { strength: 0.38, radius: 0.18, threshold: 0.3 },
    // Spike vignette: radial-gradient to rgba(0,0,0,.6) at the edge.
    vignette: 0.6,
  },
  // Printed journal: warm paper, ink lines, one vermilion accent, normal blending, almost no bloom.
  light: {
    name: 'light',
    bg: '#f6f1e7',
    ink: '#1d1d1b',
    dim: '#6e6858',
    flow: '#d1495b',
    // Navy, not the mockup's ink-black: black packets read as axes and text. Passes the 100 RGB distance and 3:1 tests.
    attention: '#2b4c7e',
    danger: '#b3122e',
    ok: '#2f7d4f',
    pending: '#8a8272',
    cellFill: '#e9e2d3',
    edge: '#2e2b25',
    fonts: { caption: "'Source Serif 4', Georgia, 'Times New Roman', serif", mono: "'JetBrains Mono', ui-monospace, Consolas, monospace", label: "'Source Serif 4', Georgia, 'Times New Roman', serif" },
    // Printed figure (Task 14, docs/runner-tunables.md "Theme look tokens"): ink bars and ink outlines on a warm card; a lit
    // cell turns vermilion (flow) or navy (attention) instead of glowing, because normal blending
    // cannot brighten past the paper.
    bars: '#2e2b25',
    cell: { back: [0.55, 0.25], edge: [1, 0], face: [1, 0], gain: 0, heat: 2.2, tint: 0.45, barAlpha: 1, edgeDim: 0, dimGamma: 0.5 },
    strokes: { arc: 0.95, blocked: 1, width: 0.07, packet: 'dot' },
    dust: { color: '#7d7566', opacity: 0.8, size: 0.14 },
    blending: 'normal',
    // Near-off on purpose: strength 0.05 with threshold 0.9 barely registers. The player (Task 10) skips the bloom pass when blending is 'normal'.
    bloom: { strength: 0.05, radius: 0.1, threshold: 0.9 },
    vignette: 0.12,
  },
});

export function getTheme(name) {
  if (typeof name !== 'string' || !Object.hasOwn(THEMES, name)) {
    throw new Error(`Unknown theme: ${JSON.stringify(name)} (expected one of ${Object.keys(THEMES).join(', ')})`);
  }
  return THEMES[name];
}

function parseHex(hex) {
  if (typeof hex !== 'string') throw new Error(`Invalid hex color: ${String(hex)}`);
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex);
  if (!m) throw new Error(`Invalid hex color: ${JSON.stringify(hex)}`);
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// WCAG 2.x relative luminance, then (L1 + 0.05) / (L2 + 0.05) with the lighter color on top.
function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(hexA, hexB) {
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const THEME_COLOR_KEYS = ['bg', 'ink', 'dim', 'flow', 'attention', 'danger', 'ok', 'pending', 'cellFill', 'edge', 'bars'];
const LINE_KINDS = ['flow', 'attention', 'blocked'];
// Theme tokens a figure primitive (core/axis.js, core/marks.js, core/cards.js) may draw in.
export const FIGURE_TOKENS = Object.freeze(['ink', 'dim', 'flow', 'attention']);
const PACKET_STYLES = ['glow', 'dot'];
const THREE_NEEDS = ['MeshBasicMaterial', 'LineBasicMaterial', 'LineDashedMaterial', 'SpriteMaterial'];

const isUnit = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** Bloom runs only for the additive (dark) look. Blending decides, not bloom strength. */
export function bloomEnabled(theme) {
  if (!theme || typeof theme !== 'object' || (theme.blending !== 'additive' && theme.blending !== 'normal')) {
    throw new TypeError(`bloomEnabled: theme with blending 'additive' or 'normal' is required, got ${theme && typeof theme === 'object' ? JSON.stringify(theme.blending) : String(theme)}`);
  }
  return theme.blending === 'additive';
}

function checkTheme(theme) {
  if (!theme || typeof theme !== 'object') throw new Error('createMaterials: theme is required');
  for (const k of THEME_COLOR_KEYS) {
    try { parseHex(theme[k]); } catch { throw new Error(`createMaterials: theme.${k} is not a hex color: ${String(theme[k])}`); }
  }
  if (theme.blending !== 'additive' && theme.blending !== 'normal') {
    throw new Error(`createMaterials: theme.blending must be 'additive' or 'normal', got ${JSON.stringify(theme.blending)}`);
  }
  const d = theme.dust;
  if (!d || typeof d !== 'object') throw new Error('createMaterials: theme.dust is required');
  try { parseHex(d.color); } catch { throw new Error(`createMaterials: theme.dust.color is not a hex color: ${String(d.color)}`); }
  if (!isUnit(d.opacity) || d.opacity === 0) throw new Error(`createMaterials: theme.dust.opacity must be in (0, 1], got ${String(d.opacity)}`);
  if (typeof d.size !== 'number' || !Number.isFinite(d.size) || d.size <= 0) throw new Error(`createMaterials: theme.dust.size must be a positive number, got ${String(d.size)}`);
  const s = theme.strokes;
  if (!s || typeof s !== 'object') throw new Error('createMaterials: theme.strokes is required');
  for (const k of ['arc', 'blocked']) {
    if (!isUnit(s[k]) || s[k] === 0) throw new Error(`createMaterials: theme.strokes.${k} must be in (0, 1], got ${String(s[k])}`);
  }
  if (typeof s.width !== 'number' || !Number.isFinite(s.width) || s.width < 0) throw new Error(`createMaterials: theme.strokes.width must be a number >= 0, got ${String(s.width)}`);
  if (!PACKET_STYLES.includes(s.packet)) throw new Error(`createMaterials: theme.strokes.packet must be one of ${PACKET_STYLES.join(', ')}, got ${JSON.stringify(s.packet)}`);
}

// Every material is fresh (scenes fade them independently) and starts at opacity 0 (the dust, which is
// static, starts at the theme's dust opacity). Ownership: whoever disposes a material first owns that
// release. The registry listens for each material's 'dispose' event and forgets it, so a component that
// frees what it was handed (grid.dispose, bundle.dispose) is never followed by a second dispose here, and
// a host that rebuilds a scene many times against one registry does not accumulate dead materials.
// dispose() frees whatever is still live. Caller-owned textures are never disposed here.
export function createMaterials(THREE, theme) {
  if (!THREE || THREE_NEEDS.some((n) => typeof THREE[n] !== 'function') || THREE.AdditiveBlending === undefined || THREE.NormalBlending === undefined) {
    throw new Error('createMaterials: THREE namespace is required');
  }
  checkTheme(theme);
  const glow = theme.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
  const live = new Set();
  const track = (mat) => {
    live.add(mat);
    const forget = () => { live.delete(mat); mat.removeEventListener('dispose', forget); };
    mat.addEventListener('dispose', forget);
    return mat;
  };
  const base = (blending) => ({ transparent: true, opacity: 0, depthWrite: false, blending });
  const needMap = (map, who) => {
    if (!map || map.isTexture !== true) throw new Error(`createMaterials.${who}: texture map is required`);
  };
  const needKind = (kind, who) => {
    if (!LINE_KINDS.includes(kind)) {
      throw new Error(`createMaterials.${who}: unknown kind ${JSON.stringify(kind)} (expected ${LINE_KINDS.join(', ')})`);
    }
  };
  const needToken = (token, who) => {
    if (!FIGURE_TOKENS.includes(token)) {
      throw new Error(`createMaterials.${who}: unknown token ${JSON.stringify(token)} (expected ${FIGURE_TOKENS.join(', ')})`);
    }
  };
  const kindColor = (kind) => (kind === 'blocked' ? theme.danger : kind === 'flow' ? theme.flow : theme.attention);
  const look = Object.freeze({ ...theme.strokes });

  return {
    /** The theme's stroke tokens (arc and blocked opacity, stroke width, packet style), read by core/paths.js. */
    look,
    /** Number of live materials this registry still owns. */
    get size() { return live.size; },
    cellBack() {
      return track(new THREE.MeshBasicMaterial({ color: theme.cellFill, ...base(THREE.NormalBlending) }));
    },
    cellBars(map) {
      needMap(map, 'cellBars');
      return track(new THREE.MeshBasicMaterial({ map, color: theme.flow, ...base(glow) }));
    },
    edge() {
      return track(new THREE.LineBasicMaterial({ color: theme.edge, ...base(glow) }));
    },
    line(kind) {
      needKind(kind, 'line');
      if (kind === 'blocked') {
        return track(new THREE.LineDashedMaterial({ color: theme.danger, dashSize: 0.14, gapSize: 0.12, ...base(glow) }));
      }
      return track(new THREE.LineBasicMaterial({ color: kindColor(kind), ...base(glow) }));
    },
    /** Fill for a thick arc ribbon (themes with strokes.width > 0): the line colour on a double-sided mesh. */
    stroke(kind) {
      needKind(kind, 'stroke');
      return track(new THREE.MeshBasicMaterial({ color: kindColor(kind), side: THREE.DoubleSide, ...base(glow) }));
    },
    packet(map) {
      needMap(map, 'packet');
      return track(new THREE.SpriteMaterial({ map, color: theme.attention, ...base(glow) }));
    },
    /** Background dust: theme dust colour and opacity, theme blending. `size` defaults to theme.dust.size. */
    points(opts) {
      if (opts !== undefined && (opts === null || typeof opts !== 'object' || Array.isArray(opts))) {
        throw new TypeError(`createMaterials.points: options must be an object, got ${JSON.stringify(opts)}`);
      }
      const size = opts && 'size' in opts ? opts.size : theme.dust.size;
      if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
        throw new TypeError(`createMaterials.points: size must be a positive finite number, got ${String(size)}`);
      }
      if (typeof THREE.PointsMaterial !== 'function') throw new Error('createMaterials.points: THREE.PointsMaterial is required');
      return track(new THREE.PointsMaterial({
        color: theme.dust.color, size, transparent: true, opacity: theme.dust.opacity, depthWrite: false, blending: glow, sizeAttenuation: true,
      }));
    },
    /** Figure strokes (axes, ticks, frames, trails, brackets): a theme token colour, normal blending so charts stay crisp. */
    figureLine(token) {
      needToken(token, 'figureLine');
      return track(new THREE.LineBasicMaterial({ color: theme[token], ...base(THREE.NormalBlending) }));
    },
    /** Figure fills (bars, markers): a theme token colour, double-sided, normal blending. */
    figureFill(token) {
      needToken(token, 'figureFill');
      return track(new THREE.MeshBasicMaterial({ color: theme[token], side: THREE.DoubleSide, ...base(THREE.NormalBlending) }));
    },
    dispose() {
      for (const mat of [...live]) {
        if (live.has(mat)) mat.dispose();   // a listener may already have disposed a later one
      }
      live.clear();
    },
  };
}
