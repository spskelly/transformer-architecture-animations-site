// s3-04-dataset: one million interactions. A training example is one interaction (128 bytes in, 128 bytes
// out); most output bytes are unchanged, so the score that matters is the written bytes; the data is split
// by whole soups, with a different-physics set kept apart. Storyboard: storyboard.md.
//   - meta.js holds the beats and camera (defineScene validates them before anything is built).
//   - cues.js holds every time-shaped value as a pure function of t, and every number shown, built from
//     core/series3-data.js (ctx.data is null for series 3).
//   - build(ctx) checks ctx first, then makes objects only from core factories and ctx.THREE, with
//     materials from ctx.materials. If anything throws midway, what was already made is disposed and
//     detached before the error propagates.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
//   - dispose() runs every disposer even if one throws, detaches everything, then rethrows the first error.
import { defineScene, THEMES, makeLabel, disposeLabel } from 'core';
import { createTapeStrip } from 'core/tape.js';
import meta from './meta.js';
import {
  PAIR, TEXT, STAGES, STACK, LAYOUT, SPLIT, HELD, makePair,
  pairFade, pairPose, outputAppear, arrowDraw, arrowAlpha, pairLabelOpacity, stackCard, countOpacity,
  soupsOpacity, chipOpacity, stripOpacity, keptOpacity, unchangedReadout, writtenReadout, writtenLight,
  litOpacity, copyReadout, partLength, partX, partLabelOpacity, splitTitleOpacity, heldNoteOpacity,
} from './cues.js';

const WHO = 's3-04-dataset';

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureFill !== 'function' || typeof materials.figureLine !== 'function' || typeof materials.cellBack !== 'function') {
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
  const cleanup = () => runAll([...disposers, ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;

    // ---------- ownership helpers ----------
    const top = (o) => { root.add(o); made.push(o); return o; };
    const geo = (g) => { disposers.push(() => g.dispose()); return g; };
    const mat = (m) => { disposers.push(() => m.dispose()); return m; };
    const label = (parent, text, { height, color, role }) => {
      const s = makeLabel(THREE, text, { height, color, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.userData.role = role;
      s.userData.text = text;
      parent.add(s);
      return s;
    };
    const leftAt = (s, x, y) => s.position.set(x + s.scale.x / 2, y, 0);
    const rightAt = (s, x, y) => s.position.set(x - s.scale.x / 2, y, 0);
    const rectLoop = (w, h) => {
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0]), 3));
      return g;
    };

    // ---------- the pair: input strip, arrow, output strip (beats 01, 03, 04; small in 02) ----------
    const data = makePair(rng);
    const pair = top(new THREE.Group());
    pair.userData.role = 'pair';

    // beat 02 cards first, so they sit behind the strips: card 0 frames the pair, the rest fan out behind it.
    const cardFillGeo = geo(new THREE.PlaneGeometry(STACK.w, STACK.h));
    const cardEdgeGeo = rectLoop(STACK.w, STACK.h);
    const cards = [];
    for (let k = 0; k < STACK.cards; k += 1) {
      const fill = mat(materials.cellBack());
      fill.color.set(theme.bg);
      const edge = mat(materials.figureLine('dim'));
      const g = new THREE.Group();
      g.position.set(k * STACK.step, k * STACK.step, -0.02 * (k + 1));
      const f = new THREE.Mesh(cardFillGeo, fill);
      const e = new THREE.LineLoop(cardEdgeGeo, edge);
      f.renderOrder = -2 * (k + 1);
      e.renderOrder = -2 * (k + 1) + 1;
      g.add(f, e);
      g.userData = { role: 'stackCard', k };
      pair.add(g);
      cards.push({ g, fill, edge });
    }

    const strips = {};
    for (const [name, bytes, y] of [['input', data.input, PAIR.rowDy], ['output', data.output, -PAIR.rowDy]]) {
      const s = createTapeStrip({ THREE, parent: pair, materials, theme, bytes: [...bytes], cell: PAIR.cell, gap: PAIR.gap, seam: true, origin: [0, y, 0] });
      disposers.push(() => s.dispose());
      s.group.userData.role = `${name}Strip`;
      strips[name] = s;
    }
    const stripW = strips.input.layout.width;

    // written positions: a solid muted mark in both strips (beat 03), then the accent in the output (beat 04).
    const markGeo = geo(new THREE.PlaneGeometry(PAIR.cell, PAIR.cell));
    const keptMat = mat(materials.figureFill('dim'));
    const litMat = mat(materials.figureFill('flow'));
    const kept = [];
    const lit = [];
    data.written.forEach((i, n) => {
      for (const y of [PAIR.rowDy, -PAIR.rowDy]) {
        const m = new THREE.Mesh(markGeo, keptMat);
        m.position.set(strips.input.cellX(i), y, 0.01);
        m.renderOrder = 1;
        m.userData = { role: 'keptMark', index: i, strip: y > 0 ? 'input' : 'output' };
        pair.add(m);
        kept.push(m);
      }
      const m = new THREE.Mesh(markGeo, litMat);
      m.position.set(strips.output.cellX(i), -PAIR.rowDy, 0.02);
      m.renderOrder = 2;                 // always over the muted mark beneath it
      m.userData = { role: 'writtenMark', index: i, n };
      pair.add(m);
      lit.push(m);
    });

    // the arrow "one run": shaft and head rewritten from t.
    const arrowMat = mat(materials.figureLine('ink'));
    const arrowGeo = geo(new THREE.BufferGeometry());
    arrowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
    const arrow = new THREE.LineSegments(arrowGeo, arrowMat);
    arrow.frustumCulled = false;
    arrow.userData = { role: 'arrow', dynamic: true };
    pair.add(arrow);
    const ARROW = { top: PAIR.rowDy - 0.3, bottom: -PAIR.rowDy + 0.3, head: 0.2 };

    // labels beside the full-size pair (root level, so they never shrink with it).
    const notes = top(new THREE.Group());
    const inputLabel = label(notes, TEXT.input, { height: LAYOUT.labelH, color: theme.ink, role: 'pairLabel' });
    const outputLabel = label(notes, TEXT.output, { height: LAYOUT.labelH, color: theme.ink, role: 'pairLabel' });
    const tagLabel = label(notes, TEXT.tag, { height: LAYOUT.labelH, color: theme.dim, role: 'illustrativeTag' });
    const runLabel = label(notes, TEXT.run, { height: LAYOUT.labelH, color: theme.ink, role: 'pairLabel' });
    leftAt(inputLabel, PAIR.home[0] - stripW / 2, LAYOUT.inputLabelY);
    leftAt(outputLabel, PAIR.home[0] - stripW / 2, LAYOUT.outputLabelY);
    rightAt(tagLabel, PAIR.home[0] + stripW / 2, LAYOUT.inputLabelY);
    leftAt(runLabel, PAIR.home[0] + 0.4, PAIR.home[1]);

    // ---------- beat 02: the counts and the stage chips ----------
    const pairsLabel = label(notes, TEXT.pairs, { height: LAYOUT.bigH, color: theme.ink, role: 'count' });
    const soupsLabel = label(notes, TEXT.soups, { height: LAYOUT.mediumH, color: theme.ink, role: 'count' });
    leftAt(pairsLabel, LAYOUT.countX, LAYOUT.countY);
    leftAt(soupsLabel, LAYOUT.countX, LAYOUT.soupsY);
    const chips = STAGES.map((s) => {
      const text = label(notes, s.label, { height: LAYOUT.labelH, color: s.muted ? theme.dim : theme.ink, role: 'chip' });
      text.userData.key = s.key;
      const w = text.scale.x + 2 * LAYOUT.chipPad;
      const edge = mat(materials.figureLine('dim'));
      const frame = new THREE.LineLoop(rectLoop(w, LAYOUT.labelH + 0.3), edge);
      frame.userData.role = 'chipFrame';
      notes.add(frame);
      return { text, frame, edge, w };
    });
    let cx = -(chips.reduce((a, c) => a + c.w, 0) + LAYOUT.chipGap * (chips.length - 1)) / 2;
    for (const c of chips) {
      c.text.position.set(cx + c.w / 2, LAYOUT.chipY, 0);
      c.frame.position.set(cx + c.w / 2, LAYOUT.chipY, 0);
      cx += c.w + LAYOUT.chipGap;
    }

    // ---------- beats 03 and 04: the readouts ----------
    const unchangedLabel = label(notes, TEXT.unchanged, { height: LAYOUT.bigH, color: theme.ink, role: 'readout' });
    const writtenLabel = label(notes, TEXT.written, { height: LAYOUT.mediumH, color: theme.flow, role: 'readout' });
    unchangedLabel.position.set(0, LAYOUT.readoutY, 0);
    writtenLabel.position.set(0, LAYOUT.readout2Y, 0);
    const copyTitle = label(notes, TEXT.copyTitle, { height: LAYOUT.mediumH, color: theme.ink, role: 'copyReadout' });
    const copyWritten = label(notes, TEXT.copyWritten, { height: LAYOUT.mediumH, color: theme.danger, role: 'copyReadout' });
    const copyUnchanged = label(notes, TEXT.copyUnchanged, { height: LAYOUT.mediumH, color: theme.dim, role: 'copyReadout' });
    copyTitle.position.set(0, LAYOUT.copyTitleY, 0);
    copyWritten.position.set(-LAYOUT.copyX, LAYOUT.copyY, 0);
    copyUnchanged.position.set(LAYOUT.copyX, LAYOUT.copyY, 0);

    // ---------- beat 05: the split bar, parts sized by pairs ----------
    const split = top(new THREE.Group());
    const barGeo = geo(new THREE.PlaneGeometry(1, SPLIT.h));
    const splitTitle = label(split, TEXT.pairs, { height: LAYOUT.mediumH, color: theme.ink, role: 'splitTitle' });
    splitTitle.position.set(0, SPLIT.titleY, 0);
    const lineH = 0.64;
    // dark blooms a large bright fill, so the bar is drawn at lower strength there.
    const barK = theme.blending === 'additive' ? 0.62 : 1;
    const partsBuilt = SPLIT.parts.map((p, k) => {
      const m = mat(materials.figureFill(p.tone));
      const bar = new THREE.Mesh(barGeo, m);
      bar.position.y = SPLIT.y;
      bar.userData = { role: 'splitPart', key: p.key, pairs: p.pairs };
      split.add(bar);
      const lines = [
        label(split, p.label, { height: LAYOUT.labelH * 1.1, color: k === HELD ? theme.attention : theme.ink, role: 'splitName' }),
        label(split, p.count, { height: LAYOUT.labelH, color: theme.ink, role: 'splitCount' }),
        label(split, p.soupsText, { height: LAYOUT.labelH, color: theme.dim, role: 'splitSoups' }),
      ];
      lines.forEach((l) => { l.userData.key = p.key; });
      const ys = p.side === 'below'
        ? lines.map((_, n) => SPLIT.y - SPLIT.h / 2 - 0.55 - n * lineH)
        : lines.map((_, n) => SPLIT.y + SPLIT.h / 2 + 0.55 + (lines.length - 1 - n) * lineH);
      return { p, bar, m, lines, ys };
    });
    const heldNote = label(split, TEXT.heldNote, { height: LAYOUT.labelH, color: theme.attention, role: 'heldNote' });

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);

      // the pair.
      const pose = pairPose(t);
      const fade = pairFade(t);
      pair.position.set(pose.x, pose.y, PAIR.home[2]);
      pair.scale.setScalar(pose.scale);
      pair.visible = fade > 0;
      const so = stripOpacity(t);
      strips.input.update(t, { opacity: so });
      strips.output.update(t, { opacity: so * outputAppear(t) });
      const ko = keptOpacity(t);
      keptMat.opacity = ko;
      for (const m of kept) m.visible = ko > 0;
      litMat.opacity = litOpacity(t);
      for (const m of lit) {
        const u = writtenLight(t, m.userData.n);
        m.visible = u > 0.001 && litMat.opacity > 0;
        m.scale.setScalar(Math.max(u * PAIR.litScale, 1e-4));
      }
      const ad = arrowDraw(t);
      const tip = ARROW.top + (ARROW.bottom - ARROW.top) * ad;
      const ap = arrowGeo.getAttribute('position');
      ap.array.set([0, ARROW.top, 0, 0, tip, 0, -ARROW.head, tip + ARROW.head, 0, 0, tip, 0, ARROW.head, tip + ARROW.head, 0, 0, tip, 0]);
      ap.needsUpdate = true;
      arrowMat.opacity = arrowAlpha(t);
      arrow.visible = arrowMat.opacity > 0;
      inputLabel.material.opacity = pairLabelOpacity(t, 'input');
      outputLabel.material.opacity = pairLabelOpacity(t, 'output');
      tagLabel.material.opacity = pairLabelOpacity(t, 'tag');
      runLabel.material.opacity = pairLabelOpacity(t, 'run');

      // beat 02.
      cards.forEach(({ g, fill, edge }, k) => {
        const a = stackCard(t, k) * fade;
        fill.opacity = a;
        edge.opacity = a;
        g.visible = a > 0;
      });
      pairsLabel.material.opacity = countOpacity(t);
      soupsLabel.material.opacity = soupsOpacity(t);
      chips.forEach((c, k) => {
        const a = chipOpacity(t, k);
        c.text.material.opacity = a;
        c.edge.opacity = a;
        c.frame.visible = a > 0;
      });

      // beats 03 and 04.
      unchangedLabel.material.opacity = unchangedReadout(t);
      writtenLabel.material.opacity = writtenReadout(t);
      copyTitle.material.opacity = copyReadout(t, 'title');
      copyWritten.material.opacity = copyReadout(t, 'written');
      copyUnchanged.material.opacity = copyReadout(t, 'unchanged');

      // beat 05.
      splitTitle.material.opacity = splitTitleOpacity(t);
      partsBuilt.forEach(({ p, bar, m, lines, ys }, k) => {
        const len = partLength(t, k);
        const x0 = partX(t, k);
        bar.visible = len > 1e-5;
        bar.scale.x = Math.max(len, 1e-5);
        bar.position.x = x0 + bar.scale.x / 2;
        m.opacity = p.opacity * barK;
        const a = partLabelOpacity(t, k);
        lines.forEach((l, n) => {
          l.material.opacity = a;
          l.position.set(x0 + p.len / 2, ys[n], 0);
        });
      });
      heldNote.material.opacity = heldNoteOpacity(t);
      rightAt(heldNote, partX(t, HELD) + SPLIT.parts[HELD].len, SPLIT.y + SPLIT.h / 2 + 0.55);
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    // a first frame, so nothing is ever shown in its construction state.
    update(0);
    return { update, dispose };
  }
}

export default defineScene(meta, build);
