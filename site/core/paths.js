// Attention paths: arcs that carry information leftward between columns, plus the blocked arc that shows the
// future is not visible. Ported from the approved spike (reference/spike-scene3.html, makeBundle/updateBundle).
// Every update is a pure function of t (no accumulated state), so scrubbing backward gives the same frame.
// Colors and blending come from the `materials` factory (core/theme.js), never from literals here.

import { seg, easeIO, easeOut } from './timeline.js';
import { makeLabel } from './labels.js';

/**
 * Arc endpoints sit this far above the row origin (ARC_Y) and this far in front of the camera-facing cell face (ARC_Z).
 * ARC_Z must equal CELL.d / 2 + 0.4 from core/grid.js (cell depth 0.5); tests/unit/paths.test.mjs pins that.
 */
export const ARC_Y = 0.32;
export const ARC_Z = 0.65;

const N_DEFAULT = 64;
const N_MAX = 100000;
const BLOCKED_N = 33;
const LINE_OPACITY = 0.6;
const BLOCKED_OPACITY = 0.85;
const SRC_FLASH = 0.7;
const ARRIVE_RATE = 2.2;
const SRC_RATE = 1.4;
const PACKET_SIZE = 0.8;

const isNum = (x) => typeof x === 'number' && !Number.isNaN(x);
const isFin = (x) => typeof x === 'number' && Number.isFinite(x);
const isIdx = (x) => Number.isInteger(x) && x >= 0;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function needPoint(p, name) {
  if (!Array.isArray(p) || p.length !== 3 || !p.every(isFin)) {
    throw new TypeError(`arcPoints: ${name} must be [x, y, z] of finite numbers, got ${JSON.stringify(p)}`);
  }
}

/**
 * Points along a quadratic arc from `from` to `to`, n points (default 64), first exactly `from`, last exactly `to`.
 * The middle is raised by `lift` in y (default scales with horizontal distance, as in the spike) and pushed
 * `zLift` toward the camera in z. Pure; inputs are not mutated.
 */
export function arcPoints(from, to, opts = {}) {
  needPoint(from, 'from');
  needPoint(to, 'to');
  const o = opts && typeof opts === 'object' ? opts : {};
  const n = o.n === undefined ? N_DEFAULT : o.n;
  if (!Number.isInteger(n) || n < 2 || n > N_MAX) {
    throw new RangeError(`arcPoints: n must be an integer 2..${N_MAX}, got ${String(n)}`);
  }
  const dist = Math.abs(to[0] - from[0]);
  const lift = o.lift === undefined ? 0.29 + 0.055 * dist : o.lift;
  const zLift = o.zLift === undefined ? 0.45 : o.zLift;
  if (!isFin(lift)) throw new TypeError(`arcPoints: lift must be a finite number, got ${String(o.lift)}`);
  if (!isFin(zLift)) throw new TypeError(`arcPoints: zLift must be a finite number, got ${String(o.zLift)}`);

  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const w = 4 * u * (1 - u); // 0 at both ends, 1 in the middle
    pts.push([
      from[0] * (1 - u) + to[0] * u,
      from[1] * (1 - u) + to[1] * u + w * lift,
      from[2] * (1 - u) + to[2] * u + w * zLift,
    ]);
  }
  return pts;
}

// Point at fraction u (0..1) along a polyline, linearly interpolated between samples.
function pointAt(pts, u) {
  const f = clamp01(u) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const r = f - i;
  const a = pts[i];
  const b = pts[i + 1];
  return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
}

function toPositionAttribute(THREE, pts) {
  const arr = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => arr.set(p, i * 3));
  return new THREE.BufferAttribute(arr, 3);
}

// Packet sprite texture, white with a radial alpha falloff, built from raw pixels so it works without a canvas.
// 'glow' (dark, spike stops): 1 at the centre, 0.55 at r = 0.25, 0 at r = 1.
// 'dot' (light, Task 14): an opaque ink bead to r = 0.34 with a one-texel rim, clear beyond r = 0.4. A soft
// halo cannot glow on paper (normal blending), it only darkens into a smudge.
const DOT = { r: 0.34, rim: 0.06 };
function makeGlowTexture(THREE, style = 'glow') {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - c, y - c) / (size / 2);
      let a = 0;
      if (style === 'dot') a = r <= DOT.r ? 1 : r < DOT.r + DOT.rim ? 1 - (r - DOT.r) / DOT.rim : 0;
      else if (r <= 0.25) a = 1 - 0.45 * (r / 0.25);
      else if (r < 1) a = 0.55 * (1 - (r - 0.25) / 0.75);
      const k = (y * size + x) * 4;
      data[k] = 255;
      data[k + 1] = 255;
      data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// The spike's stroke look, used when a materials object carries no `look` (core/theme.js strokes tokens).
const SPIKE_LOOK = Object.freeze({ arc: LINE_OPACITY, blocked: BLOCKED_OPACITY, width: 0, packet: 'glow' });
// Dash pattern of the blocked ribbon, in world units along the arc (same as the dashed line material).
const DASH = { on: 0.14, off: 0.12 };

function lookOf(who, THREE, materials) {
  const look = materials.look === undefined ? SPIKE_LOOK : materials.look;
  if (!look || typeof look !== 'object' || !isFin(look.width) || look.width < 0 || !isFin(look.arc) || !isFin(look.blocked)) {
    throw new TypeError(`${who}: materials.look must carry the theme strokes (arc, blocked, width, packet)`);
  }
  if (look.width > 0) {
    if (typeof materials.stroke !== 'function') throw new TypeError(`${who}: materials.stroke is required when strokes.width > 0`);
    if (typeof THREE.Mesh !== 'function') throw new TypeError(`${who}: THREE.Mesh is required when strokes.width > 0`);
  }
  return look;
}

/**
 * A flat ribbon `width` wide along the polyline `pts`, offset in x/y (the plane facing the camera). Two
 * vertices per point; segment k is triangulated only when keep(k) is true (dashes). drawCount(v) gives the
 * index count that shows the same stretch as a line drawn over its first v vertices.
 */
function ribbon(THREE, pts, width, keep = () => true) {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const h = width / 2;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const len = Math.hypot(tx, ty);
    const nx = len > 0 ? -ty / len : 0, ny = len > 0 ? tx / len : 1;
    const p = pts[i];
    pos.set([p[0] + nx * h, p[1] + ny * h, p[2], p[0] - nx * h, p[1] - ny * h, p[2]], i * 6);
  }
  const index = [];
  const kept = [0];                 // kept[k] = kept segments among the first k
  for (let k = 0; k < n - 1; k++) {
    if (keep(k)) { const v = 2 * k; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    kept.push(index.length / 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.setDrawRange(0, 0);
  const drawCount = (verts) => kept[Math.max(0, Math.min(n - 1, verts - 1))] * 6;
  return { geo, drawCount };
}

function needCommon(who, o, threeNames) {
  if (!o || typeof o !== 'object') throw new TypeError(`${who}: options object is required`);
  const { THREE, parent, materials, columnX, rowY, layer, src } = o;
  if (!THREE || threeNames.some((n) => THREE[n] === undefined)) throw new TypeError(`${who}: THREE namespace is required`);
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') {
    throw new TypeError(`${who}: parent must be an Object3D (needs add and remove)`);
  }
  if (!materials || typeof materials.line !== 'function' || typeof materials.packet !== 'function') {
    throw new TypeError(`${who}: materials must come from createMaterials (needs line and packet)`);
  }
  if (typeof columnX !== 'function') throw new TypeError(`${who}: columnX must be a function (i) => x`);
  if (typeof rowY !== 'function') throw new TypeError(`${who}: rowY must be a function (j) => y`);
  if (!isIdx(layer)) throw new TypeError(`${who}: layer must be a non-negative integer, got ${String(layer)}`);
  if (!isIdx(src)) throw new TypeError(`${who}: src must be a non-negative integer, got ${String(src)}`);
}

function colX(who, columnX, i) {
  const x = columnX(i);
  if (!isFin(x)) throw new TypeError(`${who}: columnX(${i}) returned ${String(x)}, expected a finite number`);
  return x;
}

function rowYAt(who, rowY, j) {
  const y = rowY(j);
  if (!isFin(y)) throw new TypeError(`${who}: rowY(${j}) returned ${String(y)}, expected a finite number`);
  return y;
}

/** Undo a partial build: detach what was added, run every release step even if one throws. Errors here are dropped so the build's own error is the one rethrown. */
function releasePartial(parent, made, steps) {
  try { if (made.length) parent.remove(...made); } catch { /* keep releasing */ }
  for (const f of steps) {
    try { f(); } catch { /* keep releasing */ }
  }
}

const BUNDLE_THREE = ['Line', 'BufferGeometry', 'BufferAttribute', 'Sprite', 'DataTexture', 'LinearFilter', 'RGBAFormat'];

/**
 * One source token attending to strictly earlier tokens (causal attention).
 * Options: THREE, parent, materials, columnX(i), rowY(j), layer, src, targets (non-empty, unique, each < src),
 * t0 (first arc starts), dur (seconds per arc), stagger (seconds between arc starts), alpha(t) (clamped to 0..1),
 * optional timeScale (default 1): the arrival flash and source glow decay timeScale times slower, so a scene
 * played at k times an authored clock passes real seconds and timeScale k (NEEDS-CORE 2).
 * Look from materials.look (theme strokes): line opacity, and with strokes.width > 0 a ribbon mesh
 * (materials.stroke) instead of a 1 px line; the packet texture is a soft glow or a crisp dot.
 * Returns { update(t, amb), dispose() }. update merges flashes into amb[col][layer] with max, so the caller
 * zeroes amb each frame. Nothing is added to `parent` unless every option is valid.
 */
export function createAttentionBundle(o) {
  const who = 'createAttentionBundle';
  needCommon(who, o, BUNDLE_THREE);
  const { THREE, parent, materials, columnX, rowY, layer, src, targets, t0, dur, stagger, alpha } = o;
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new TypeError(`${who}: targets must be a non-empty array of column indices`);
  }
  const seen = new Set();
  for (const tg of targets) {
    if (!isIdx(tg) || tg >= src) {
      throw new RangeError(`${who}: target ${String(tg)} must be an integer in 0..${src - 1} (strictly earlier than src ${src})`);
    }
    if (seen.has(tg)) throw new RangeError(`${who}: duplicate target ${tg}`);
    seen.add(tg);
  }
  if (!isFin(t0)) throw new TypeError(`${who}: t0 must be a finite number, got ${String(t0)}`);
  const timeScale = o.timeScale === undefined ? 1 : o.timeScale;
  if (!isFin(timeScale) || timeScale <= 0) throw new TypeError(`${who}: timeScale must be a positive finite number, got ${String(o.timeScale)}`);
  if (!isFin(dur) || dur <= 0) throw new TypeError(`${who}: dur must be a positive finite number, got ${String(dur)}`);
  if (!isFin(stagger) || stagger < 0) throw new TypeError(`${who}: stagger must be a finite number >= 0, got ${String(stagger)}`);
  if (typeof alpha !== 'function') throw new TypeError(`${who}: alpha must be a function (t) => 0..1`);

  const y = rowYAt(who, rowY, layer) + ARC_Y;
  const srcX = colX(who, columnX, src);
  const tgtX = targets.map((tg) => colX(who, columnX, tg));

  // All input is valid from here on; build.
  const look = lookOf(who, THREE, materials);
  const arriveRate = ARRIVE_RATE / timeScale;
  const srcRate = SRC_RATE / timeScale;
  const glow = makeGlowTexture(THREE, look.packet);
  const cols = [src, ...targets];
  const made = [];
  // Everything this build takes is released if a later step throws (a material factory, a geometry
  // builder): materials it took from the registry are this bundle's to dispose (core/theme.js ownership
  // rule), so the registry forgets them. The original error is rethrown. Found 2026-10-20 (Task 16).
  const release = [() => glow.dispose()];
  let arcs;
  try {
    arcs = targets.map((tg, k) => {
      const pts = arcPoints([srcX, y, ARC_Z], [tgtX[k], y, ARC_Z]);
      let geo, line, drawCount = (v) => v;
      if (look.width > 0) {
        ({ geo, drawCount } = ribbon(THREE, pts, look.width));
        release.push(() => geo.dispose());
        const mat = materials.stroke('attention');
        release.push(() => mat.dispose());
        line = new THREE.Mesh(geo, mat);
      } else {
        geo = new THREE.BufferGeometry();
        release.push(() => geo.dispose());
        geo.setAttribute('position', toPositionAttribute(THREE, pts));
        geo.setDrawRange(0, 0);
        const mat = materials.line('attention');
        release.push(() => mat.dispose());
        line = new THREE.Line(geo, mat);
      }
      const pmat = materials.packet(glow);
      release.push(() => pmat.dispose());
      const packet = new THREE.Sprite(pmat);
      packet.scale.set(PACKET_SIZE, PACKET_SIZE, 1);
      packet.position.set(...pts[0]);
      made.push(line, packet);
      return { tg, pts, geo, line, packet, drawCount, start: t0 + k * stagger };
    });
    parent.add(...made);
  } catch (e) {
    releasePartial(parent, made, release);
    throw e;
  }
  let alive = true;

  function update(t, amb) {
    if (!alive) return;
    if (!isFin(t)) throw new TypeError(`${who}.update: t must be a finite number, got ${String(t)}`);
    if (!Array.isArray(amb)) throw new TypeError(`${who}.update: amb must be an array of per-column arrays`);
    for (const c of cols) {
      const row = amb[c];
      if (!row || typeof row.length !== 'number' || row.length <= layer) {
        throw new TypeError(`${who}.update: amb[${c}] must be an array with an entry for layer ${layer}`);
      }
    }
    const raw = alpha(t);
    if (!isNum(raw)) throw new TypeError(`${who}.update: alpha(t) must return a number, got ${String(raw)}`);
    const al = clamp01(raw);

    for (const a of arcs) {
      const prog = seg(t, a.start, a.start + dur);
      const e = easeIO(prog);
      a.geo.setDrawRange(0, a.drawCount(Math.floor(e * N_DEFAULT)));
      a.line.material.opacity = prog > 0 ? al * look.arc : 0;
      a.packet.position.set(...pointAt(a.pts, e));
      a.packet.material.opacity = prog > 0 && prog < 1 ? al : 0;
      const arrive = t - (a.start + dur);
      if (arrive >= 0) amb[a.tg][layer] = Math.max(amb[a.tg][layer], al * Math.exp(-arrive * arriveRate));
      const lead = t - a.start;
      if (lead >= 0) amb[src][layer] = Math.max(amb[src][layer], al * SRC_FLASH * Math.exp(-lead * srcRate));
    }
  }

  function dispose() {
    if (!alive) return;
    alive = false;
    parent.remove(...made);
    for (const a of arcs) {
      a.geo.dispose();
      a.line.material.dispose();
      a.packet.material.dispose();
    }
    glow.dispose();
  }

  return { update, dispose };
}

/**
 * The blocked arc: a dashed danger-coloured hop from `src` toward `src + 1`, the token that has not been seen yet.
 * Options: THREE, parent, materials, columnX, rowY, layer, src; optional t0 = 0 and dur = 1 (update's t is time
 * from t0 over dur; with the defaults it is plain 0..1 progress, and t outside 0..1 is clamped, not rejected).
 * Scenes should pass t0 and dur in scene time so they can call update(sceneTime, alpha) directly; optional `mark`: undefined builds a cross sprite
 * when a DOM exists, false adds none, or pass your own Sprite (caller keeps ownership of it).
 * Returns { update(t, alpha), dispose() }.
 */
export function createBlockedArc(o) {
  const who = 'createBlockedArc';
  needCommon(who, o, ['Line', 'BufferGeometry', 'BufferAttribute']);
  const { THREE, parent, materials, columnX, rowY, layer, src } = o;
  const t0 = o.t0 === undefined ? 0 : o.t0;
  const dur = o.dur === undefined ? 1 : o.dur;
  if (!isFin(t0)) throw new TypeError(`${who}: t0 must be a finite number, got ${String(o.t0)}`);
  if (!isFin(dur) || dur <= 0) throw new TypeError(`${who}: dur must be a positive finite number, got ${String(o.dur)}`);
  const m = o.mark;
  if (m !== undefined && m !== false && !(m && m.isObject3D && m.material)) {
    throw new TypeError(`${who}: mark must be undefined, false, or a Sprite`);
  }
  const rowBase = rowYAt(who, rowY, layer);
  const x0 = colX(who, columnX, src);
  const x1 = colX(who, columnX, src + 1);

  const pts = arcPoints([x0 + 0.4, rowBase + ARC_Y, ARC_Z], [x1 - 0.4, rowBase + ARC_Y, ARC_Z], { lift: 0.34, zLift: 0.35, n: BLOCKED_N });
  const look = lookOf(who, THREE, materials);
  let geo, mat, line, drawCount = (v) => v;
  if (look.width > 0) {
    // Dashed ribbon: keep a segment when its midpoint falls in the "on" part of the dash period.
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
    const keep = (k) => ((along[k] + along[k + 1]) / 2) % (DASH.on + DASH.off) < DASH.on;
    ({ geo, drawCount } = ribbon(THREE, pts, look.width, keep));
    mat = materials.stroke('blocked');
    line = new THREE.Mesh(geo, mat);
  } else {
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', toPositionAttribute(THREE, pts));
    geo.setDrawRange(0, 0);
    mat = materials.line('blocked');
    line = new THREE.Line(geo, mat);
    line.computeLineDistances(); // dashed materials draw nothing useful without these
  }

  let mark = null;
  let ownsMark = false;
  const made = [];
  try {
    if (m && m.isObject3D) {
      mark = m;
    } else if (m === undefined && typeof document !== 'undefined') {
      mark = makeLabel(THREE, '×', { height: 0.9, color: `#${mat.color.getHexString()}`, weight: 500 });
      ownsMark = true;
    }
    if (mark) mark.position.set((x0 + x1) / 2, rowBase + 0.78, 1.1);
    made.push(...(mark ? [line, mark] : [line]));
    parent.add(...made);
  } catch (e) {
    // Same rule as createAttentionBundle: release what this build took (a caller's mark stays the caller's).
    const steps = [() => geo.dispose(), () => mat.dispose()];
    if (ownsMark) steps.push(() => { if (mark.material.map) mark.material.map.dispose(); mark.material.dispose(); });
    releasePartial(parent, made, steps);
    throw e;
  }
  let alive = true;

  function update(t, alpha) {
    if (!alive) return;
    if (!isFin(t)) throw new TypeError(`${who}.update(t, alpha): t must be a finite number, got ${String(t)}`);
    if (!isNum(alpha)) throw new TypeError(`${who}.update(t, alpha): alpha must be a number, got ${String(alpha)}`);
    const al = clamp01(alpha);
    geo.setDrawRange(0, drawCount(Math.floor(easeOut(seg(t, t0, t0 + dur)) * BLOCKED_N)));
    mat.opacity = al * look.blocked;
    if (mark) mark.material.opacity = al;
  }

  function dispose() {
    if (!alive) return;
    alive = false;
    parent.remove(...made);
    geo.dispose();
    mat.dispose();
    if (ownsMark) {
      if (mark.material.map) mark.material.map.dispose();
      mark.material.dispose();
    }
  }

  return { update, dispose };
}
