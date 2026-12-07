// S3-01: the soup. A loose field of 64-cell tape strips flickers in (beat 1); two strips leave the field
// and are glued end to end, with a brace reading the pair length (beat 2); a pointer walks the glued tape
// while a few cells change and a step counter runs to the limit (beat 3); the tape splits at the middle and
// the halves go home (beat 4); in a second, waiting pair one cell is replaced (beat 5).
//   - meta.js holds beats and camera; cues.js holds the layout, the seeded soup and every time-shaped value.
//   - every number that exists in SERIES3.soup reaches the screen through cues.js; none is typed here.
//   - build(ctx) checks ctx, then makes objects only from core factories and ctx.THREE, with materials from
//     ctx.materials. If anything throws midway, what was made is freed and detached, then it rethrows.
//   - update(t) only sets state from cues; every property it touches is written on every frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createBracket, createReadoutCard } from 'core';
import { createTapeStrip } from 'core/tape.js';
import meta from './meta.js';
import {
  TAPE, PAIR, TEXT, FIELD, STAGE, STAGE_LAYOUT, ACTORS, LABEL, POS, CARET, COUNTER_TEXT,
  makeSoup, stripAlpha, actorDim, fieldByte, fieldFlicker, fieldDim, actorPose, actorCell, pointerCell, stageX, runAlpha,
  counterIndex, stepCardAlpha, halfLabelAlpha, brace, noiseCardAlpha, mutationMark, creditAlpha, tagAlpha,
} from './cues.js';

const WHO = 's3-01-soup';

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.cellBack !== 'function' || typeof materials.figureFill !== 'function' || typeof materials.stroke !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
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
  const made = [];                         // objects added to root, removed on dispose
  const disposers = [];
  const cleanup = () => runAll([...disposers].reverse().concat(made.map((o) => () => root.remove(o))));

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const own = (x) => { disposers.push(() => x.dispose()); return x; };
    const kit = { THREE, materials, theme };
    const soup = makeSoup(rng);

    const world = new THREE.Group();
    root.add(world);
    made.push(world);
    disposers.push(() => world.clear());

    const label = (text, height, color, font = theme.fonts.label) => {
      const s = makeLabel(THREE, text, { height, color, font });
      disposers.push(() => disposeLabel(s));
      world.add(s);
      return s;
    };

    // ---------- the tapes: one strip each, the field's and the four that travel ----------
    const actorOf = new Map(ACTORS.map((a, k) => [a.strip, k]));
    const strips = soup.strips.map((s, n) => {
      const strip = own(createTapeStrip({ ...kit, parent: world, bytes: s.bytes, cell: FIELD.cell, gap: FIELD.gap }));
      strip.group.userData.role = actorOf.has(n) ? 'actor' : 'field';
      return strip;
    });
    // per-frame scratch, fully rewritten on every update (no state survives a frame)
    const bytes = new Uint8Array(TAPE);
    const levels = new Float32Array(TAPE);
    const tones = new Array(TAPE).fill('flow');
    const cellState = { opacity: 0, bytes, level: (i) => levels[i], tone: (i) => tones[i] };

    // ---------- labels ----------
    const credit = label(TEXT.credit, LABEL.small, theme.dim);
    credit.position.set(POS.credit[0] + credit.scale.x / 2, POS.credit[1], 0);
    credit.userData.role = 'credit';
    const tag = label(TEXT.tag, LABEL.small, theme.dim);
    tag.position.set(POS.tag[0] - tag.scale.x / 2, POS.tag[1], 0);
    tag.userData.role = 'tag';
    const halves = [0, 1].map((k) => {
      const s = label(TEXT.half, LABEL.counterH, theme.ink, theme.fonts.mono);
      s.userData.role = 'half';
      return s;
    });
    const counter = COUNTER_TEXT.map((text) => {
      const s = label(text, LABEL.counterH, theme.ink, theme.fonts.mono);
      s.position.set(0, POS.counterY, 0);
      s.userData.role = 'counter';
      return s;
    });

    // ---------- the brace under the glued pair (drawn right to left so its label sits below) ----------
    const x0 = STAGE_LAYOUT.cellX(0) - STAGE_LAYOUT.cell / 2;
    const x1 = STAGE_LAYOUT.cellX(PAIR - 1) + STAGE_LAYOUT.cell / 2;
    const pairBrace = own(createBracket({
      ...kit, parent: world, from: [x1, POS.braceY], to: [x0, POS.braceY], heads: 'double', token: 'ink',
      head: 0.2, label: TEXT.brace, labelHeight: LABEL.h,
    }));
    pairBrace.group.userData.role = 'brace';

    // ---------- readout cards ----------
    const card = (line, role) => {
      const c = own(createReadoutCard({ ...kit, parent: world, lines: [line], origin: [-POS.cardW / 2, POS.cardTop], width: POS.cardW, labelHeight: LABEL.h }));
      c.group.userData.role = role;
      return c;
    };
    const stepCard = card(TEXT.stepCard, 'step-card');
    const noiseCard = card(TEXT.noiseCard, 'noise-card');

    // ---------- the reading pointer: an ink caret above the tape ----------
    const caretGeo = own(new THREE.BufferGeometry());
    caretGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      -CARET.w / 2, CARET.h, 0, CARET.w / 2, CARET.h, 0, 0, 0, 0,
    ]), 3));
    const caret = new THREE.Mesh(caretGeo, own(materials.figureFill('ink')));
    caret.userData.role = 'pointer';
    world.add(caret);

    // ---------- the mutation mark: a warn frame that closes onto the replaced cell ----------
    const markGeo = own(new THREE.RingGeometry(0.4, 0.5, 4, 1, Math.PI / 4));   // a square frame, outer half-diagonal 0.5
    const mark = new THREE.Mesh(markGeo, own(materials.stroke('blocked')));
    mark.userData.role = 'mutation';
    mark.position.set(stageX(soup.mutation.cell), STAGE.y, STAGE.z + 0.05);
    world.add(mark);
    const markUnit = STAGE_LAYOUT.cell * Math.SQRT2;   // scale 1 = a frame whose outer side is one stage cell

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);

      const dim = fieldDim(t);
      for (let n = 0; n < strips.length; n += 1) {
        const s = soup.strips[n];
        const strip = strips[n];
        const k = actorOf.get(n);
        if (k === undefined) {
          for (let i = 0; i < TAPE; i += 1) {
            bytes[i] = fieldByte(t, s, i);
            levels[i] = fieldFlicker(t, s, i);
            tones[i] = 'ink';
          }
          strip.group.position.set(s.x, s.y, 0);
          strip.group.rotation.z = s.rot;
          strip.group.scale.setScalar(1);
          cellState.opacity = stripAlpha(t, s) * dim;
        } else {
          for (let i = 0; i < TAPE; i += 1) {
            const c = actorCell(t, soup, k, i);
            bytes[i] = c.byte;
            levels[i] = c.level;
            tones[i] = c.tone;
          }
          const p = actorPose(t, soup, k);
          strip.group.position.set(p.x, p.y, p.z);
          strip.group.rotation.z = p.rot;
          strip.group.scale.setScalar(p.scale);
          cellState.opacity = stripAlpha(t, s) * actorDim(t, ACTORS[k].pair);
        }
        strip.update(t, cellState);
      }

      credit.material.opacity = creditAlpha(t);
      tag.material.opacity = tagAlpha(t);

      const ha = halfLabelAlpha(t);
      halves.forEach((s, k) => {
        s.position.set(actorPose(t, soup, k).x, POS.halfY, STAGE.z);
        s.material.opacity = ha;
      });
      pairBrace.update(t, brace(t));

      const ra = runAlpha(t);
      const shown = counterIndex(t);
      counter.forEach((s, k) => {
        s.material.opacity = k === shown ? ra : 0;
        s.visible = k === shown && ra > 0;
      });
      caret.position.set(stageX(pointerCell(t)), POS.caretY, STAGE.z);
      caret.material.opacity = ra;
      caret.visible = ra > 0;
      stepCard.update(t, { opacity: stepCardAlpha(t) });
      noiseCard.update(t, { opacity: noiseCardAlpha(t) });

      const m = mutationMark(t);
      mark.scale.setScalar(m.size * markUnit);
      mark.material.opacity = m.opacity;
      mark.visible = m.opacity > 0;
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
