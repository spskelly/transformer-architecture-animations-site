// Shared plumbing for the figure primitives (core/axis.js, core/marks.js, core/cards.js). Not exported from
// core/index.js. Every primitive follows the same rules:
//  - all arguments are validated before anything is created;
//  - everything is built into one Group; if a step throws midway, what was made is disposed and the parent
//    is left as it was (so a failed build leaves no children and materials.size back where it started);
//  - colours are theme tokens through the materials registry (figureLine / figureFill) and labels use
//    theme.ink or theme.dim, never a literal colour;
//  - update(t, state) is a pure function of state (t is checked but no clock is read); NaN and Infinity in
//    state throw, undefined means the default; update after dispose throws; dispose is safe twice.

import { makeLabel, disposeLabel } from './labels.js';
import { FIGURE_TOKENS } from './theme.js';

const THREE_NEEDS = ['Group', 'BufferGeometry', 'Float32BufferAttribute', 'Line', 'LineSegments', 'LineLoop', 'Mesh',
  'PlaneGeometry', 'CircleGeometry', 'RingGeometry', 'Sprite', 'SpriteMaterial', 'CanvasTexture'];

export function fail(who, message, Type = TypeError) {
  return new Type(`${who}: ${message}`);
}

export function checkCommon(o, who) {
  if (!o || typeof o !== 'object') throw fail(who, 'an options object is required');
  const { THREE, parent, materials, theme, createCanvas } = o;
  if (!THREE || THREE_NEEDS.some((n) => typeof THREE[n] !== 'function')) throw fail(who, 'THREE namespace is required');
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') throw fail(who, 'parent must be an Object3D');
  if (!materials || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw fail(who, 'materials from createMaterials is required');
  }
  if (!theme || typeof theme !== 'object' || typeof theme.ink !== 'string' || typeof theme.dim !== 'string' || !theme.fonts) {
    throw fail(who, 'theme is required');
  }
  if (createCanvas !== undefined && typeof createCanvas !== 'function') throw fail(who, 'createCanvas must be a function');
}

export function finite(v, name, who) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw fail(who, `${name} must be a finite number, got ${String(v)}`);
  return v;
}
export function positive(v, name, who) {
  finite(v, name, who);
  if (v <= 0) throw fail(who, `${name} must be positive, got ${v}`, RangeError);
  return v;
}
export function vec2(v, name, who) {
  if (!Array.isArray(v) || v.length !== 2) throw fail(who, `${name} must be [x, y], got ${JSON.stringify(v)}`);
  return [finite(v[0], `${name}[0]`, who), finite(v[1], `${name}[1]`, who)];
}
export function text(v, name, who) {
  if (typeof v !== 'string' || v.trim() === '') throw fail(who, `${name} must be a non-empty string, got ${JSON.stringify(v)}`);
  return v;
}
export function token(v, name, who) {
  if (!FIGURE_TOKENS.includes(v)) throw fail(who, `${name} must be one of ${FIGURE_TOKENS.join(', ')}, got ${JSON.stringify(v)}`);
  return v;
}
export function oneOf(v, list, name, who) {
  if (!list.includes(v)) throw fail(who, `${name} must be one of ${list.join(', ')}, got ${JSON.stringify(v)}`);
  return v;
}

/**
 * Build helper with rollback. kit.line(points, tok, kind) / kit.mesh(geometry, tok) / kit.label(text, opts) add
 * to the group and remember what to free; kit.done() attaches the group to the parent; kit.free() frees all.
 */
export function builder(o) {
  const { THREE, parent, materials, theme, createCanvas } = o;
  const group = new THREE.Group();
  const geometries = [];
  const mats = [];
  const labels = [];
  let attached = false;
  const kit = {
    group,
    labels,
    line(points, tok, kind = 'Line') {
      const g = new THREE.BufferGeometry();
      geometries.push(g);
      g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], 0]), 3));
      const m = materials.figureLine(tok);
      mats.push(m);
      const obj = new THREE[kind](g, m);
      group.add(obj);
      return obj;
    },
    mesh(geometry, tok) {
      geometries.push(geometry);
      const m = materials.figureFill(tok);
      mats.push(m);
      const obj = new THREE.Mesh(geometry, m);
      group.add(obj);
      return obj;
    },
    label(str, { height, color = theme.ink, weight = 500 } = {}) {
      const s = makeLabel(THREE, str, { height, color, weight, font: theme.fonts.label, createCanvas });
      labels.push(s);
      group.add(s);
      return s;
    },
    done() {
      parent.add(group);
      attached = true;
    },
    free() {
      if (attached) parent.remove(group);
      group.clear();
      for (const g of geometries) g.dispose();
      for (const m of mats) m.dispose();
      for (const s of labels) disposeLabel(s);
      geometries.length = 0;
      mats.length = 0;
      labels.length = 0;
    },
    /** Set every material in the primitive to `a` (labels too), times an optional per-object factor. */
    setOpacity(a) {
      for (const m of mats) m.opacity = a;
      for (const s of labels) s.material.opacity = a;
    },
  };
  return kit;
}

/** Run build(kit) with rollback; returns whatever build returns, after attaching the group. */
export function buildWith(o, build) {
  const kit = builder(o);
  try {
    const out = build(kit);
    kit.done();
    return out;
  } catch (e) {
    kit.free();
    throw e;
  }
}

/** The update guard: returns a reader for state numbers. */
export function stateReader(t, state, disposed, who) {
  if (disposed) throw new Error(`${who}.update: disposed`);
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${who}.update: t must be a finite number, got ${String(t)}`);
  if (state === null || typeof state !== 'object' || Array.isArray(state)) throw new TypeError(`${who}.update: state must be an object`);
  return (key, dflt, lo = 0, hi = 1) => {
    const v = state[key];
    if (v === undefined) return dflt;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`${who}.update: ${key} must be a finite number, got ${String(v)}`);
    return Math.min(hi, Math.max(lo, v));
  };
}

/** The common primitive object: { group, update, dispose } around a kit and an apply(read) function. */
export function primitive(kit, who, apply, extra = {}) {
  let disposed = false;
  return {
    group: kit.group,
    ...extra,
    update(t, state = {}) {
      const read = stateReader(t, state, disposed, who);
      apply(read);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      kit.free();
    },
  };
}

/** Rewrite a Line's positions in place (the vertex count stays fixed). */
export function setLinePoints(line, points) {
  const a = line.geometry.attributes.position;
  points.forEach((p, i) => a.setXYZ(i, p[0], p[1], 0));
  a.needsUpdate = true;
}
