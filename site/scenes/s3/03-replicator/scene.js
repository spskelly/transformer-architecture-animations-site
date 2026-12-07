// s3-03-replicator: a short program copies the first tape backward onto the second, and because it reads
// the same both ways the copy is the program again. Storyboard: ./storyboard.md.
//   - the glued pair is two rows of 64 cells: bytes 0 to 63 above, 64 to 127 below, both left to right;
//   - head 0 walks right from byte 0, head 1 walks left from byte 0 and wraps to byte 127, so byte i lands
//     on byte 127 - i: the copy lines cross, they never run parallel;
//   - the bytes after each pass come from mirrorCopy in cues.js (a mirror, not an interpreter);
//   - every number on screen is built from core/series3-data.js in cues.js.
// update(t) only sets state from cues, so the same t always gives the same frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createReadoutCard } from 'core';
import { createTapeStrip } from 'core/tape.js';
import meta from './meta.js';
import {
  REPLICATOR, TAPE, PROGRAM, PROGRAM_LEN, INSTR, TEXT, LOOP_OPS, WORLD_Y, CELL, LAYOUT, ROW_A, ROW_B, SPLIT, H, FRAME,
  MIRROR_PAIRS, ARC_SEGMENTS, FIELD, FIELD_COUNT, CARD,
  firstTape, illustrativeBytes, mirrorCopy, programCopies, readoutLines, mirrorOf,
  typed, charA, mirrorLine, mirrorArcs, mirrorArcAlpha, mirrorFlash, programLabel, written, head0, head1, currentPass, headsAlpha,
  legend, wrapNote, writeFlash, charB, fanAlpha, tagAlpha, pairAlpha, frameAlpha, split, programLit, markAlpha, bracketAlpha,
  fieldPos, fieldAlpha, takenAt, takenLevel, cardAlpha,
} from './cues.js';

const WHO = 's3-03-replicator';
const PAIR_SEED = 303;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.stroke !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];
  const disposers = [];
  const cleanup = () => runAll([...disposers.reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;

    const world = new THREE.Group();
    world.position.y = WORLD_Y;
    root.add(world);
    made.push(world);

    // ---- small builders; each registers its own disposer ----
    const text = (str, { height = H.text, color = theme.ink, weight = 500, font = theme.fonts.label } = {}) => {
      const s = makeLabel(THREE, str, { height, color, weight, font });
      s.renderOrder = 3;                     // labels over cells and lines whatever the camera sway does to the depth sort
      disposers.push(() => { world.remove(s); disposeLabel(s); });
      world.add(s);
      return s;
    };
    const lineOf = (points, material, Kind) => {
      disposers.push(() => material.dispose());
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
      const obj = new Kind(geo, material);
      obj.frustumCulled = false;
      obj.renderOrder = 1;
      disposers.push(() => world.remove(obj));
      world.add(obj);
      return obj;
    };
    const meshOf = (geo, material) => {
      disposers.push(() => material.dispose());
      const obj = new THREE.Mesh(geo, material);
      obj.frustumCulled = false;
      obj.renderOrder = 2;
      disposers.push(() => world.remove(obj));
      world.add(obj);
      return obj;
    };
    const strip = (bytes, origin, size = CELL) => {
      const s = createTapeStrip({ THREE, parent: world, materials, theme, bytes, ...size, origin });
      disposers.push(() => s.dispose());
      return s;
    };

    // ---- the bytes: the pair before the run and after each pass ----
    const r = rng(PAIR_SEED);
    const pair0 = [...firstTape(), ...illustrativeBytes(r, TAPE)];
    const statesA = [];
    const statesB = [];
    for (let w = 0; w <= TAPE; w += 1) {
      const p = mirrorCopy(pair0, w);
      statesA.push(p.slice(0, TAPE));
      statesB.push(p.slice(TAPE));
    }
    const copies = programCopies(mirrorCopy(pair0, TAPE));
    // the first tape while the program is being set down: bytes past the typed count are still zero
    const introA = [];
    for (let n = 0; n <= PROGRAM_LEN; n += 1) introA.push(pair0.slice(0, TAPE).map((b, i) => (i < n ? b : 0)));

    // ---- the glued pair ----
    const stripA = strip(pair0.slice(0, TAPE), [0, ROW_A, 0]);
    const stripB = strip(pair0.slice(TAPE), [0, ROW_B, 0]);
    const xOf = (col) => LAYOUT.cellX(0) + col * LAYOUT.pitch;   // a float column, for a head between two cells
    const left = LAYOUT.cellX(0) - CELL.cell / 2;
    const right = LAYOUT.cellX(TAPE - 1) + CELL.cell / 2;

    const frame = lineOf([
      [left - FRAME.padX, ROW_B - CELL.cell / 2 - FRAME.padY, -0.02], [right + FRAME.padX, ROW_B - CELL.cell / 2 - FRAME.padY, -0.02],
      [right + FRAME.padX, ROW_A + CELL.cell / 2 + FRAME.padY, -0.02], [left - FRAME.padX, ROW_A + CELL.cell / 2 + FRAME.padY, -0.02],
    ], materials.figureLine('dim'), THREE.LineLoop);

    // instruction characters: on the first tape, and where the mirror writes them on the second
    const charsA = INSTR.map((i) => ({ i, s: text(REPLICATOR[i], { height: H.char, font: theme.fonts.mono, weight: 700 }) }));
    const charsB = INSTR.map((i) => ({ i, col: mirrorOf(i) - TAPE, s: text(REPLICATOR[i], { height: H.char, font: theme.fonts.mono, weight: 700 }) }));

    // beat 1: the mirror line through the middle of the program, and arcs joining each character to its twin
    const mirrorX = (LAYOUT.cellX(PROGRAM_LEN / 2 - 1) + LAYOUT.cellX(PROGRAM_LEN / 2)) / 2;
    const mirror = lineOf([[mirrorX, ROW_A - 0.55, 0.03], [mirrorX, ROW_A + 1.95, 0.03]], materials.figureLine('ink'), THREE.Line);
    const arcPts = [];
    const spanMax = LAYOUT.cellX(PROGRAM_LEN - 1) - LAYOUT.cellX(0);
    for (const [a, b] of MIRROR_PAIRS) {
      const xa = LAYOUT.cellX(a);
      const xb = LAYOUT.cellX(b);
      const rise = 0.45 + 1.15 * ((xb - xa) / spanMax);
      const at = (u) => [xa + (xb - xa) * (1 - Math.cos(Math.PI * u)) / 2, ROW_A + CELL.cell / 2 + 0.08 + rise * Math.sin(Math.PI * u), 0.02];
      for (let k = 0; k < ARC_SEGMENTS; k += 1) arcPts.push(at(k / ARC_SEGMENTS), at((k + 1) / ARC_SEGMENTS));
    }
    const arcs = lineOf(arcPts, materials.line('flow'), THREE.LineSegments);

    // beats 2 and 3: copy lines from byte i down to byte 127 - i (they all cross), the one in use, a packet
    const fanPts = [];
    for (let i = 0; i < PROGRAM_LEN; i += 1) {
      fanPts.push([LAYOUT.cellX(i), ROW_A - CELL.cell / 2 - 0.05, -0.01], [LAYOUT.cellX(mirrorOf(i) - TAPE), ROW_B + CELL.cell / 2 + 0.05, -0.01]);
    }
    const fan = lineOf(fanPts, materials.line('attention'), THREE.LineSegments);
    const current = lineOf([[0, 0, 0], [0, 0, 0]], materials.line('attention'), THREE.Line);
    const packetGeo = new THREE.PlaneGeometry(0.2, 0.2);
    disposers.push(() => packetGeo.dispose());
    const packet = meshOf(packetGeo, materials.stroke('attention'));
    packet.rotation.z = Math.PI / 4;

    // heads: attention carets below the tape they are on. head 1 has a second caret for its place on byte 0
    // before the wrap.
    const caretGeo = new THREE.BufferGeometry();
    disposers.push(() => caretGeo.dispose());
    caretGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.17, 0, -0.16, -0.13, 0, 0.16, -0.13, 0], 3));
    const caret0 = meshOf(caretGeo, materials.stroke('attention'));
    const caret1 = meshOf(caretGeo, materials.stroke('attention'));
    const caret1Start = meshOf(caretGeo, materials.stroke('attention'));
    const head0Label = text(TEXT.head0, { color: theme.attention });
    const head1Label = text(TEXT.head1, { color: theme.attention });
    const wrapsLabel = text(TEXT.wraps, { color: theme.dim });

    // labels around the pair
    const programTag = text(TEXT.program, { weight: 600 });
    const rowALabel = text(TEXT.rowA, { color: theme.dim });
    const rowBLabel = text(TEXT.rowB, { color: theme.dim });
    const tag = text(TEXT.tag, { color: theme.dim });
    const byte0 = text(TEXT.byte0, { color: theme.dim });
    const byteLast = text(TEXT.byteLast, { color: theme.dim });
    const glued = text(TEXT.glued, { color: theme.dim });
    const legendLabels = LOOP_OPS.map((op) => text(op.text, { font: theme.fonts.mono }));
    const mark = text(`x ${copies}`, { height: H.big, color: theme.flow, weight: 700 });

    // beat 4: a bracket over the program on each tape (bytes 0 to 31 above, the last 32 bytes below)
    const bracketOf = (colFrom, colTo, y, tick) => lineOf([
      [LAYOUT.cellX(colFrom) - CELL.cell / 2, y + tick, 0.02], [LAYOUT.cellX(colFrom) - CELL.cell / 2, y, 0.02],
      [LAYOUT.cellX(colFrom) - CELL.cell / 2, y, 0.02], [LAYOUT.cellX(colTo) + CELL.cell / 2, y, 0.02],
      [LAYOUT.cellX(colTo) + CELL.cell / 2, y, 0.02], [LAYOUT.cellX(colTo) + CELL.cell / 2, y + tick, 0.02],
    ], materials.figureLine('flow'), THREE.LineSegments);
    const bracketA = bracketOf(0, PROGRAM_LEN - 1, 0, -0.14);
    const bracketB = bracketOf(TAPE - PROGRAM_LEN, TAPE - 1, 0, 0.14);
    const programTagB = text(TEXT.program, { weight: 600 });
    const programBX = (LAYOUT.cellX(TAPE - PROGRAM_LEN) + LAYOUT.cellX(TAPE - 1)) / 2;

    // ---- beat 5: a field of strips and the E0 readout ----
    const fr = rng(FIELD.seed);
    const order = Array.from({ length: FIELD_COUNT }, (_, j) => j);
    for (let j = FIELD_COUNT - 1; j > 0; j -= 1) {
      const k = Math.floor(fr() * (j + 1));
      [order[j], order[k]] = [order[k], order[j]];
    }
    const rank = new Array(FIELD_COUNT);
    order.forEach((j, m) => { rank[j] = m; });
    const fieldLayoutWidth = PROGRAM_LEN * (FIELD.cell + FIELD.gap) - FIELD.gap;
    const fieldStrips = [];
    for (let j = 0; j < FIELD_COUNT; j += 1) {
      const bytes = Array.from({ length: PROGRAM_LEN }, () => Math.floor(fr() * 256));
      const [x, y] = fieldPos(j);
      fieldStrips.push({ bytes, rank: rank[j], at: takenAt(rank[j]), strip: strip(bytes, [x + fieldLayoutWidth / 2, y, 0], { cell: FIELD.cell, gap: FIELD.gap }) });
    }
    const fieldLabel = text(TEXT.field, { color: theme.dim });
    const fieldTag = text(TEXT.tag, { color: theme.dim });
    const card = createReadoutCard({ THREE, parent: world, materials, theme, lines: readoutLines(), origin: [CARD.x, CARD.yTop], width: CARD.width, labelHeight: H.text });
    disposers.push(() => card.dispose());

    // ---- placement helpers ----
    const put = (s, x, y, z = 0.05) => s.position.set(x, y, z);
    const putLeft = (s, x, y) => put(s, x + s.scale.x / 2, y);
    const putRight = (s, x, y) => put(s, x - s.scale.x / 2, y);
    const show = (o, a) => { o.material.opacity = a; o.visible = a > 0; };
    const setLine = (obj, a, b) => {
      const p = obj.geometry.attributes.position;
      p.setXYZ(0, a[0], a[1], a[2]);
      p.setXYZ(1, b[0], b[1], b[2]);
      p.needsUpdate = true;
    };
    const arcK = theme.strokes.arc;
    const fanK = theme.blending === 'additive' ? 0.28 : 0.6;   // additive lines add up where the fan crosses

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);

      const pa = pairAlpha(t);
      const sp = split(t);
      const yA = ROW_A + SPLIT * sp;
      const yB = ROW_B - SPLIT * sp;
      const w = written(t);
      const ha = headsAlpha(t) * pa;
      const h0 = head0(t);
      const h1 = head1(t);
      const h0Cell = Math.round(h0);
      const h1Col = Math.round(h1.pos) - TAPE;
      const lit = programLit(t);
      const isInstr = (i) => i < PROGRAM_LEN && PROGRAM[i] !== 0;

      // the two tapes
      stripA.group.position.y = yA;
      stripB.group.position.y = yB;
      stripA.update(t, {
        opacity: pa,
        bytes: w === 0 ? introA[typed(t)] : statesA[w],
        level: (i) => Math.max(i === h0Cell ? 0.9 * ha : 0, i < PROGRAM_LEN ? 0.8 * mirrorFlash(t, i) : 0, isInstr(i) ? lit : 0),
        tone: (i) => (i === h0Cell && ha > 0 ? 'attention' : 'flow'),
      });
      stripB.update(t, {
        opacity: pa,
        bytes: statesB[w],
        level: (col) => {
          const k = TAPE - 1 - col;                 // the pass that writes this cell
          const head = col === h1Col ? 0.9 * ha * h1.wrap : 0;
          return Math.max(head, k < w ? 0.85 * writeFlash(t, k) : 0, k < w && isInstr(k) ? lit : 0);
        },
        tone: (col) => (col === h1Col && ha * h1.wrap > 0 && writeFlash(t, TAPE - 1 - col) < 0.5 ? 'attention' : 'flow'),
      });
      for (const c of charsA) { put(c.s, LAYOUT.cellX(c.i), yA, 0.04); show(c.s, pa * charA(t, c.i)); }
      for (const c of charsB) { put(c.s, LAYOUT.cellX(c.col), yB, 0.04); show(c.s, pa * charB(t, c.i)); }
      show(frame, 0.9 * frameAlpha(t) * pa);

      // beat 1: mirror line and arcs
      show(mirror, mirrorLine(t) * pa);
      const drawn = Math.floor(mirrorArcs(t) * ARC_SEGMENTS) * 2;
      arcs.geometry.setDrawRange(0, drawn);
      show(arcs, drawn > 0 ? arcK * mirrorArcAlpha(t) * pa : 0);

      // beats 2 and 3: the loop
      const fa = fanAlpha(t) * pa;
      const done = Math.min(w, PROGRAM_LEN);
      fan.geometry.setDrawRange(0, done * 2);
      show(fan, done > 0 ? fanK * arcK * fa : 0);
      const c = currentPass(t);
      if (c !== null) {
        const from = [LAYOUT.cellX(c.k), yA - CELL.cell / 2 - 0.05, 0.01];
        const to = [LAYOUT.cellX(mirrorOf(c.k) - TAPE), yB + CELL.cell / 2 + 0.05, 0.01];
        setLine(current, from, to);
        show(current, fa * (c.slow ? Math.min(1, c.copy * 5) : 1));
        packet.position.set(from[0] + (to[0] - from[0]) * c.copy, from[1] + (to[1] - from[1]) * c.copy, 0.06);
        show(packet, c.slow ? fa * Math.min(1, 6 * c.copy, 6 * (1 - c.copy)) : 0);
      } else {
        setLine(current, [0, 0, 0], [0, 0, 0]);
        show(current, 0);
        packet.position.set(0, 0, 0.06);
        show(packet, 0);
      }

      caret0.position.set(xOf(h0), yA - 0.5, 0.05);
      show(caret0, ha);
      putLeft(head0Label, xOf(h0) + 0.3, yA - 0.52);
      show(head0Label, ha);
      // head 1 before the wrap: on byte 0, one lane lower so both heads on that byte can be told apart
      caret1Start.position.set(xOf(0) - 0.9 * h1.wrap, yA - 1.1, 0.05);
      show(caret1Start, ha * (1 - h1.wrap));
      caret1.position.set(xOf(h1.pos - TAPE), yB - 0.5, 0.05);
      show(caret1, ha * h1.wrap);
      if (h1.wrap < 0.5) {
        putLeft(head1Label, xOf(0) - 0.9 * h1.wrap + 0.3, yA - 1.12);
        show(head1Label, ha * (1 - 2 * h1.wrap));
      } else {
        putRight(head1Label, xOf(h1.pos - TAPE) - 0.3, yB - 0.52);
        show(head1Label, ha * (2 * h1.wrap - 1));
      }
      putLeft(wrapsLabel, xOf(0) + 2.6, yA - 1.12);
      show(wrapsLabel, wrapNote(t) * pa);
      legendLabels.forEach((s, n) => {
        putRight(s, right, ROW_A + 1.5 + (legendLabels.length - 1 - n) * 0.56);
        show(s, legend(t, n) * pa);
      });

      // labels around the pair
      put(programTag, mirrorX, yA + 2.3 - 1.35 * sp);
      show(programTag, programLabel(t));
      putRight(rowALabel, right, yA + 0.9);
      show(rowALabel, pa);
      putLeft(rowBLabel, left, yB - 1.2);
      show(rowBLabel, pa);
      putLeft(tag, left + rowBLabel.scale.x + 0.3, yB - 1.2);
      show(tag, tagAlpha(t) * pa);
      putRight(byte0, left - FRAME.padX - 0.1, yA);
      show(byte0, pa);
      putLeft(byteLast, right + FRAME.padX + 0.1, yB);
      show(byteLast, pa);
      put(glued, 8.4, (ROW_A + ROW_B) / 2);
      show(glued, frameAlpha(t) * pa);
      const ba = bracketAlpha(t);
      bracketA.position.y = yA + 0.42;
      show(bracketA, ba);
      bracketB.position.y = yB - 0.42;
      show(bracketB, ba);
      put(programTagB, programBX, yB - 0.95);
      show(programTagB, ba);
      put(mark, 0, (ROW_A + ROW_B) / 2);
      show(mark, markAlpha(t));

      // beat 5: the field and the readout
      const fAlpha = fieldAlpha(t);
      for (const f of fieldStrips) {
        const taken = t >= f.at;
        const lv = taken ? takenLevel(t, f.rank) : 0;
        f.strip.update(t, { opacity: fAlpha, bytes: taken ? PROGRAM : f.bytes, level: (i) => (PROGRAM[i] !== 0 ? lv : 0) });
      }
      putLeft(fieldLabel, FIELD.x0, FIELD.yTop + 0.75);
      show(fieldLabel, fAlpha);
      putLeft(fieldTag, FIELD.x0 + fieldLabel.scale.x + 0.3, FIELD.yTop + 0.75);
      show(fieldTag, fAlpha);
      const ca = cardAlpha(t);
      card.update(t, { opacity: ca });
      card.group.visible = ca > 0;
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    update(0);
    return { update, dispose };
  }
}

export default defineScene(meta, build);
