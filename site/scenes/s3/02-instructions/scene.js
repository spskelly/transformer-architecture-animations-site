// S3-02: ten instructions, two tape heads. One glued 128-byte tape runs a small real program: the reading pointer
// (ink caret above) walks right, and each instruction it meets moves a head (attention carets below),
// changes the byte under head 0, copies a byte between the heads, or loops. The table of the ten
// instructions (from SERIES3.soup.ops) lights the pair each beat talks about.
//   - meta.js holds beats and camera; cues.js holds the program, the interpreter and every time cue.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE, with materials
//     from ctx.materials. if anything throws midway, what was made is freed and detached, then it rethrows.
//   - update(t) only sets state from cues; every property it touches is written on every frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
import { defineScene, THEMES, makeLabel, disposeLabel } from 'core';
import { createTapeStrip } from 'core/tape.js';
import meta from './meta.js';
import {
  OPS, BYTE_VALUES, PROGRAM, TAPE, CHARS, POINTER, HEADS, READOUT, ARC, JUMP, TABLE, COUNTER, TAG,
  cellXf, rowPos, copyArc, jumpArc, buildDemo, bytesAt, tapeAlpha, charAlpha, pointerState, jumpAlpha,
  headState, stemClear, readoutState, copyState, cellLook, rowState, counterAlpha, tagAlpha,
} from './cues.js';

const WHO = 's3-02-instructions';

/** refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureFill !== 'function' || typeof materials.cellBack !== 'function' || !materials.look) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  const s = theme.strokes;
  if (!s || materials.look.arc !== s.arc || materials.look.width !== s.width || materials.look.packet !== s.packet) {
    throw new TypeError(`${WHO}: ctx.theme "${theme.name}" is not the theme ctx.materials was built from`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
}

/** run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

/** a flat ribbon along [x, y] points: two vertices per point, indexed so a draw range can draw it on. */
function ribbonGeometry(THREE, pts, width) {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    const nx = (-ty / len) * width / 2;
    const ny = (tx / len) * width / 2;
    pos.set([pts[i][0] + nx, pts[i][1] + ny, 0, pts[i][0] - nx, pts[i][1] - ny, 0], i * 6);
    if (i < n - 1) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

/** a triangle with its tip at the origin, opening along +y (dir 1) or -y (dir -1). */
function caretGeometry(THREE, halfW, h, dir) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, -halfW, dir * h, 0, halfW, dir * h, 0]), 3));
  return geo;
}

function build(ctx) {
  checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const made = [];                         // objects added to root, removed on dispose
  const disposers = [];
  const cleanup = () => runAll([...disposers, ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const demo = buildDemo(rng);
    const own = (x) => { disposers.push(() => x.dispose()); return x; };
    const world = new THREE.Group();
    root.add(world);
    made.push(world);
    const label = (text, height, color, font, weight = 500) => {
      const s = makeLabel(THREE, text, { height, color, font, weight });
      disposers.push(() => disposeLabel(s));
      world.add(s);
      return { s, sx: s.scale.x, sy: s.scale.y };
    };
    const mono = theme.fonts.mono;
    const serif = theme.fonts.label;
    const fill = (token, geo) => {
      const m = new THREE.Mesh(geo, own(materials.figureFill(token)));
      world.add(m);
      return m;
    };
    const show = (o, a) => { o.material.opacity = a; o.visible = a > 0.001; };

    // ---------- the tape (cells from core), its instruction characters and the illustrative tag ----------
    const strip = createTapeStrip({ THREE, parent: world, materials, theme, bytes: demo.initial, cell: TAPE.cell, gap: TAPE.gap, seam: true, origin: [0, TAPE.y, 0] });
    disposers.push(() => strip.dispose());
    const chars = PROGRAM.map((p) => {
      const l = label(OPS[p.op].char, CHARS.h, theme.ink, mono, 700);
      l.s.position.set(strip.cellX(p.cell), CHARS.y, 0.02);
      return l;
    });
    const tag = label('illustrative bytes', TAG.h, theme.dim, serif);
    tag.s.position.set(strip.cellX(demo.initial.length - 1) + TAPE.cell / 2 - tag.sx / 2, TAG.y, 0);

    // ---------- reading pointer: an ink caret above the tape, with its jump-back path in the accent ----------
    const pointerGeo = own(caretGeometry(THREE, POINTER.halfW, POINTER.h, 1));
    const pointer = fill('ink', pointerGeo);
    const pointerLabel = label('reading pointer', POINTER.labelH, theme.ink, serif);
    const jumps = demo.jumps.map((ev) => fill('flow', own(ribbonGeometry(THREE, jumpArc(ev.pc, ev.jump), JUMP.width))));

    // ---------- the two heads: attention carets below the tape; head 1 hangs its label one line lower ----------
    const headGeo = own(caretGeometry(THREE, HEADS.halfW, HEADS.h, -1));
    const unit = own(new THREE.PlaneGeometry(1, 1));
    const heads = [0, 1].map((h) => {
      const caret = fill('attention', headGeo);
      const stemTop = HEADS.tipY - HEADS.h;
      const stemBottom = HEADS.labelY[h] + HEADS.labelH * 0.55;
      const stem = stemTop - stemBottom > 0.05 ? fill('attention', unit) : null;
      if (stem) stem.scale.set(HEADS.stemW, stemTop - stemBottom, 1);
      const name = label(`head ${h}`, HEADS.labelH, theme.attention, serif, 600);
      const word = label('byte', READOUT.wordH, theme.dim, serif);
      const values = new Map(demo.values[h].map((v) => [v, label(String(v), READOUT.valueH, theme.ink, mono, 600)]));
      return { caret, stem, stemY: (stemTop + stemBottom) / 2, name, word, values };
    });

    // ---------- copies: an attention arc under the tape per copy, and one packet that rides the live arc ----------
    const copies = demo.copies.map((ev) => {
      const pts = copyArc(ev.write.from, ev.write.cell);
      return { pts, mesh: fill('attention', own(ribbonGeometry(THREE, pts, ARC.width))) };
    });
    const packet = fill('attention', own(new THREE.CircleGeometry(ARC.packetR, 20)));
    packet.position.z = 0.05;

    // ---------- the table of the ten instructions, read from the data ----------
    const rows = OPS.map((o, r) => {
      const { x, textX, y } = rowPos(r);
      const chip = fill('flow', unit);
      chip.scale.set(TABLE.chip, TABLE.chip, 1);
      chip.position.set(x + TABLE.chip / 2, y, -0.02);
      const mark = fill('flow', unit);
      mark.scale.set(TABLE.markW, TABLE.markH, 1);
      mark.position.set(x + TABLE.markDx, y, 0);
      const ch = label(o.char, TABLE.labelH, theme.ink, mono, 700);
      ch.s.position.set(x + TABLE.chip / 2, y, 0);
      const does = label(o.does, TABLE.labelH, theme.ink, serif);
      does.s.position.set(textX + does.sx / 2, y, 0);
      return { chip, mark, ch, does };
    });

    // ---------- the counter: how many of the byte values are instructions ----------
    const counter = label(`${OPS.length} of ${BYTE_VALUES}`, COUNTER.h, theme.ink, mono, 600);
    counter.s.position.set(COUNTER.x, COUNTER.y, 0);
    const counterSub = label('byte values are instructions', COUNTER.subH, theme.dim, serif);
    counterSub.s.position.set(COUNTER.x, COUNTER.subY, 0);

    const tapeLeft = strip.cellX(0) - TAPE.cell / 2;
    const tapeRight = strip.cellX(demo.initial.length - 1) + TAPE.cell / 2;
    const chipRest = theme.blending === 'additive' ? 0.3 : 0.22;

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);

      // tape
      const ta = tapeAlpha(t);
      const look = cellLook(demo, t);
      strip.update(t, { opacity: ta, bytes: bytesAt(demo, t), level: (i) => look.level[i], tone: (i) => look.tone[i] });
      chars.forEach((c, j) => show(c.s, charAlpha(t, j) * ta));
      show(tag.s, tagAlpha(t));

      // reading pointer
      const p = pointerState(demo, t);
      const px = cellXf(p.u);
      pointer.position.set(px, POINTER.tipY, 0.03);
      show(pointer, p.alpha);
      const lim = POINTER.maxX - pointerLabel.sx / 2;
      pointerLabel.s.position.set(Math.max(-lim, Math.min(lim, px)), POINTER.labelY, 0);
      show(pointerLabel.s, p.alpha);
      jumps.forEach((j, q) => show(j, jumpAlpha(demo, t, q)));

      // heads and their readouts
      heads.forEach((hd, h) => {
        const s = headState(demo, h, t);
        const x = cellXf(s.u);
        hd.caret.position.set(x, HEADS.tipY, 0.03);
        show(hd.caret, s.alpha);
        // head 1's stem would cut through head 0's label while both heads sit on the same byte
        if (hd.stem) { hd.stem.position.set(x, hd.stemY, 0); show(hd.stem, s.alpha * 0.8 * stemClear(Math.abs(x - cellXf(headState(demo, 0, t).u)))); }
        const y = HEADS.labelY[h];
        hd.name.s.position.set(x, y, 0.02);
        show(hd.name.s, s.alpha);
        // the byte under the head, printed above the tape: head 0 from the left, head 1 to the right
        const ro = readoutState(demo, h, t);
        const shownValue = hd.values.get(ro.value);
        if (!shownValue) throw new Error(`${WHO}: no readout label for byte ${ro.value} under head ${h}`);
        const k = 1 + 0.3 * ro.pop;
        // anchored at the tape end the head works at, so a three digit value never reaches the first instruction
        const edge = h === 0 ? tapeLeft : tapeRight;
        const wordX = h === 0 ? edge + hd.word.sx / 2 : edge - shownValue.sx - READOUT.gap - hd.word.sx / 2;
        const valueX = h === 0 ? edge + hd.word.sx + READOUT.gap + shownValue.sx / 2 : edge - shownValue.sx / 2;
        hd.word.s.position.set(wordX, READOUT.y, 0.02);
        show(hd.word.s, ro.alpha);
        for (const [v, l] of hd.values) {
          l.s.position.set(valueX, READOUT.y, 0.02);
          l.s.scale.set(l.sx * k, l.sy * k, 1);
          show(l.s, v === ro.value ? ro.alpha : 0);
        }
      });

      // copies
      let px2 = 0, py2 = 0, pa = 0;
      copies.forEach((c, q) => {
        const s = copyState(demo, t, q);
        const drawn = Math.round(s.progress * (c.pts.length - 1));
        c.mesh.geometry.setDrawRange(0, drawn * 6);
        show(c.mesh, s.alpha * 0.9);
        if (s.packet > 0) {
          const f = s.progress * (c.pts.length - 1);
          const a = Math.min(c.pts.length - 2, Math.floor(f));
          px2 = c.pts[a][0] + (c.pts[a + 1][0] - c.pts[a][0]) * (f - a);
          py2 = c.pts[a][1] + (c.pts[a + 1][1] - c.pts[a][1]) * (f - a);
          pa = 1;
        }
      });
      packet.position.set(px2, py2, 0.05);
      show(packet, pa);

      // table
      rows.forEach((row, r) => {
        const s = rowState(demo, t, r);
        show(row.ch.s, s.opacity);
        show(row.does.s, s.opacity);
        show(row.chip, s.opacity * (chipRest + (1 - chipRest) * 0.6 * s.mark));
        show(row.mark, s.mark);
      });

      // counter
      const ca = counterAlpha(t);
      show(counter.s, ca);
      show(counterSub.s, ca);
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
