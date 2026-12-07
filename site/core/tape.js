// Byte-tape strip for Series 3 (littlepond): one tape drawn as a row of small square cells, one per byte.
// Import by file: `import { createTapeStrip, byteKind, tapeLayout } from 'core/tape.js'`.
//
// A cell's base look says what kind of byte it holds: an instruction byte (one of the ten BFF characters)
// is tinted with the flow colour, a zero byte is nearly background, any other byte is a dim cell. A scene
// can raise a per-cell highlight toward a theme token (flow, attention, danger, ink) to show a head, a
// written byte or an error, and can swap the bytes shown at any time. Everything is a pure function of the
// state passed to update(); the strip keeps no state between calls except the last colours it wrote.
// It draws cells only. Characters, carets and braces are the scene's (use cellX(i) to place them).

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const THREE_NEEDS = ['InstancedMesh', 'PlaneGeometry', 'Matrix4', 'Color', 'Group'];
const TONES = Object.freeze(['flow', 'attention', 'danger', 'ink']);
// the ten instruction bytes: < > { } - + . , [ ]
const INSTRUCTION_BYTES = Object.freeze([60, 62, 123, 125, 45, 43, 46, 44, 91, 93]);

export const TAPE_MAX_CELLS = 256;
export const TAPE_TONES = TONES;

function fail(message, Type = Error) {
  return new Type(`createTapeStrip: ${message}`);
}

/** 'instruction' for one of the ten BFF instruction bytes, 'zero' for 0, 'other' for the rest. Throws on a non-byte. */
export function byteKind(b) {
  if (!Number.isInteger(b) || b < 0 || b > 255) throw new RangeError(`byteKind: expected an integer byte 0 to 255, got ${String(b)}`);
  if (b === 0) return 'zero';
  return INSTRUCTION_BYTES.includes(b) ? 'instruction' : 'other';
}

/**
 * tapeLayout({ count, cell = 0.2, gap = 0.04, seam = false }) -> { count, cell, pitch, width, cellX(i), seamX }
 * Cell centres along x, centred on 0. With `seam: true` (count must be even) the two halves are pushed
 * apart by one extra cell width so a glued pair reads as two tapes; seamX is the middle (0), else null.
 */
export function tapeLayout({ count, cell = 0.2, gap = 0.04, seam = false } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > TAPE_MAX_CELLS) throw new RangeError(`tapeLayout: count must be an integer 1 to ${TAPE_MAX_CELLS}, got ${String(count)}`);
  for (const [k, v] of [['cell', cell], ['gap', gap]]) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (k === 'cell' && v === 0)) throw new RangeError(`tapeLayout: ${k} must be a finite number ${k === 'cell' ? 'above 0' : 'of 0 or more'}, got ${String(v)}`);
  }
  if (typeof seam !== 'boolean') throw new TypeError(`tapeLayout: seam must be a boolean, got ${String(seam)}`);
  if (seam && count % 2 !== 0) throw new RangeError(`tapeLayout: a seam needs an even count, got ${count}`);
  const pitch = cell + gap;
  const extra = seam ? cell : 0;
  const width = count * pitch - gap + extra;
  const half = count / 2;
  const cellX = (i) => {
    if (!Number.isInteger(i) || i < 0 || i >= count) throw new RangeError(`tapeLayout.cellX: index must be an integer 0 to ${count - 1}, got ${String(i)}`);
    return -width / 2 + cell / 2 + i * pitch + (seam && i >= half ? extra : 0);
  };
  return Object.freeze({ count, cell, pitch, width, cellX, seamX: seam ? 0 : null });
}

function checkBytes(bytes, count, who) {
  const ok = bytes && typeof bytes.length === 'number' && (Array.isArray(bytes) || ArrayBuffer.isView(bytes));
  if (!ok) throw fail(`${who} must be an array or typed array of bytes, got ${bytes === null ? 'null' : typeof bytes}`, TypeError);
  if (count !== undefined && bytes.length !== count) throw fail(`${who} must hold ${count} bytes, got ${bytes.length}`, RangeError);
  for (let i = 0; i < bytes.length; i += 1) byteKind(bytes[i]);
}

/**
 * createTapeStrip({ THREE, parent, materials, theme, bytes, cell?, gap?, seam?, origin? = [0, 0, 0] })
 *   -> { group, count, layout, cellX(i), update(t, state), dispose() }
 * state: { opacity? = 1, bytes? (same length; the bytes to show now), level?: (i) => 0..1, tone?: (i) => one of TAPE_TONES }
 * level(i) blends cell i from its base colour toward tone(i) (default 'flow'). cellX(i) is in the parent's frame
 * (origin included); the strip sits at y = origin[1].
 */
export function createTapeStrip({ THREE, parent, materials, theme, bytes, cell, gap, seam, origin = [0, 0, 0] } = {}) {
  if (!THREE || THREE_NEEDS.some((n) => typeof THREE[n] !== 'function')) throw fail('THREE namespace is required');
  if (!parent || typeof parent.add !== 'function' || typeof parent.remove !== 'function') throw fail('parent must be an Object3D');
  if (!materials || typeof materials.cellBack !== 'function') throw fail('materials from createMaterials is required');
  if (!theme || typeof theme !== 'object') throw fail('theme is required');
  for (const k of ['bg', 'dim', ...TONES]) {
    if (typeof theme[k] !== 'string' || !HEX.test(theme[k])) throw fail(`theme.${k} must be a hex color, got ${String(theme[k])}`);
  }
  checkBytes(bytes, undefined, 'bytes');
  if (!Array.isArray(origin) || origin.length !== 3 || origin.some((v) => typeof v !== 'number' || !Number.isFinite(v))) throw fail('origin must be [x, y, z] of finite numbers', TypeError);
  const layout = tapeLayout({ count: bytes.length, ...(cell !== undefined && { cell }), ...(gap !== undefined && { gap }), ...(seam !== undefined && { seam }) });
  const count = layout.count;
  const initial = Array.from(bytes);

  const bg = new THREE.Color(theme.bg);
  const base = {
    instruction: new THREE.Color(theme.flow).lerp(bg, 0.45),
    zero: new THREE.Color(theme.dim).lerp(bg, 0.85),
    other: new THREE.Color(theme.dim).lerp(bg, 0.5),
  };
  const toneColor = Object.fromEntries(TONES.map((k) => [k, new THREE.Color(theme[k])]));

  let geometry = null;
  let material = null;
  let mesh = null;
  const group = new THREE.Group();
  try {
    geometry = new THREE.PlaneGeometry(1, 1);
    material = materials.cellBack();
    material.color.set(0xffffff);   // white base so the per-instance colours are the colours
    mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i += 1) {
      m.makeScale(layout.cell, layout.cell, 1);
      m.setPosition(layout.cellX(i), 0, 0);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, base[byteKind(initial[i])]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    group.position.set(origin[0], origin[1], origin[2]);
    parent.add(group);
  } catch (e) {
    if (mesh && typeof mesh.dispose === 'function') mesh.dispose();
    if (geometry) geometry.dispose();
    if (material) material.dispose();
    throw e;
  }

  const scratch = new THREE.Color();
  let disposed = false;
  return {
    group,
    count,
    layout,
    cellX: (i) => origin[0] + layout.cellX(i),
    update(t, state = {}) {
      if (disposed) throw fail('update: the strip is disposed');
      if (typeof t !== 'number' || !Number.isFinite(t)) throw fail(`update: t must be a finite number, got ${String(t)}`, TypeError);
      if (!state || typeof state !== 'object') throw fail('update: state must be an object', TypeError);
      const o = state.opacity === undefined ? 1 : state.opacity;
      if (typeof o !== 'number' || Number.isNaN(o)) throw fail(`update: opacity must be a number, got ${String(o)}`, TypeError);
      const shown = state.bytes === undefined ? initial : state.bytes;
      if (state.bytes !== undefined) checkBytes(shown, count, 'update: state.bytes');
      for (const k of ['level', 'tone']) {
        if (state[k] !== undefined && typeof state[k] !== 'function') throw fail(`update: state.${k} must be a function of the cell index`, TypeError);
      }
      // validate every cell before writing any colour, so a bad state changes nothing
      const levels = new Array(count);
      const tones = new Array(count);
      for (let i = 0; i < count; i += 1) {
        const lv = state.level ? state.level(i) : 0;
        if (typeof lv !== 'number' || Number.isNaN(lv)) throw fail(`update: level(${i}) must be a number, got ${String(lv)}`, TypeError);
        levels[i] = Math.min(1, Math.max(0, lv));
        const tn = state.tone ? state.tone(i) : 'flow';
        if (!TONES.includes(tn)) throw fail(`update: tone(${i}) must be one of ${TONES.join(', ')}, got ${String(tn)}`, RangeError);
        tones[i] = tn;
      }
      for (let i = 0; i < count; i += 1) {
        scratch.copy(base[byteKind(shown[i])]).lerp(toneColor[tones[i]], levels[i]);
        mesh.setColorAt(i, scratch);
      }
      mesh.instanceColor.needsUpdate = true;
      const op = Math.min(1, Math.max(0, o));
      material.opacity = op;
      mesh.visible = op > 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      parent.remove(group);
      group.remove(mesh);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
