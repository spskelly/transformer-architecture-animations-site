// Text labels as sprites. Ported from the approved spike (reference/spike-scene3.html, makeLabel).
// This needs a 2D canvas, so it only runs in a browser (covered by the Task 11 browser suite); tests inject
// a stand-in through `createCanvas`. Colors are passed in by the caller (taken from the theme), never defaulted.

const DEFAULT_FONT = '"JetBrains Mono", Consolas, monospace';
const MAX_TEXT = 64;
const CANVAS_H = 72;
const FONT_PX = 44;

function needTHREE(THREE) {
  const ok = THREE && ['Sprite', 'SpriteMaterial', 'CanvasTexture'].every((n) => typeof THREE[n] === 'function')
    && THREE.SRGBColorSpace !== undefined;
  if (!ok) throw new TypeError('makeLabel: THREE namespace is required');
}

/**
 * makeLabel(THREE, text, { height, color, weight = 500, font?, createCanvas? }) -> Sprite
 * `height` is world units; width follows the text. The sprite starts at opacity 0 (scenes fade it in).
 * Invalid input throws before any canvas is created.
 */
export function makeLabel(THREE, text, opts) {
  needTHREE(THREE);
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_TEXT) {
    throw new TypeError(`makeLabel: text must be a string of 1 to ${MAX_TEXT} characters, got ${JSON.stringify(text)}`);
  }
  const o = opts && typeof opts === 'object' ? opts : {};
  const { height, color, weight = 500, font = DEFAULT_FONT, createCanvas } = o;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
    throw new TypeError(`makeLabel: height must be a positive finite number, got ${String(height)}`);
  }
  if (typeof color !== 'string' || color.length === 0) {
    throw new TypeError(`makeLabel: color must be a non-empty CSS color string, got ${String(color)}`);
  }
  if (!Number.isInteger(weight) || weight < 100 || weight > 900) {
    throw new TypeError(`makeLabel: weight must be an integer 100..900, got ${String(weight)}`);
  }
  if (typeof font !== 'string' || font.length === 0) {
    throw new TypeError('makeLabel: font must be a non-empty CSS font-family string');
  }
  if (createCanvas !== undefined && typeof createCanvas !== 'function') {
    throw new TypeError('makeLabel: createCanvas must be a function');
  }
  let make = createCanvas;
  if (!make) {
    if (typeof document === 'undefined') {
      throw new Error('makeLabel: no DOM canvas available (browser only; pass createCanvas elsewhere)');
    }
    make = () => document.createElement('canvas');
  }

  const c = make();
  const g = c.getContext('2d');
  if (!g) throw new Error('makeLabel: could not get a 2d canvas context');
  const css = `${weight} ${FONT_PX}px ${font}`;
  g.font = css;
  const w = Math.ceil(g.measureText(text).width) + 24;
  c.width = w;
  c.height = CANVAS_H;
  // Resizing a canvas resets its context state, so set everything again.
  g.font = css;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
  sprite.scale.set((height * w) / CANVAS_H, height, 1);
  return sprite;
}

/** Release a label's texture and material. Safe to call twice. */
export function disposeLabel(sprite) {
  if (!sprite || !sprite.material) return;
  if (sprite.material.map) sprite.material.map.dispose();
  sprite.material.dispose();
}
