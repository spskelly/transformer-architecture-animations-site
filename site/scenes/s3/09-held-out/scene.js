// s3-09 scene: a rule it was never shown. Top: one glued tape with its head markers; head 1 leaves byte 0 for
// the held-out start (a ghost marks the other one). Middle: the model's token row (START, input bytes, SEP),
// which is the same either way, with a muted note that no token carries the rule. Bottom left: three bars of
// written-byte accuracy on an axis that stops at 10% and says so. Bottom right: an illustrative output strip,
// predicted edits against the edits that happened. Last: a dashed "rule" token, tagged "not run".
//   - meta.js holds beats and camera; cues.js every time-shaped value and the layout; figure.js every number,
//     built from core/series3-data.js (ctx.data is null for series 3) and refused before anything is created
//     if it cannot be drawn honestly.
//   - build(ctx) checks ctx first; on a failure midway it frees and detaches what it made.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
import { defineScene, THEMES, makeLabel, disposeLabel, createBar, createAxis, createBracket, createReadoutCard, easeIO, lerp } from 'core';
import { createTapeStrip, tapeLayout } from 'core/tape.js';
import meta from './meta.js';
import { figureData } from './figure.js';
import {
  LAYOUT, TEXT, TAPE_SEED, fade, tapeAlpha, headAlpha, headMove, ghostAlpha, startTextAlpha, rowAlpha, bracketProgress,
  noteAlpha, axisAlpha, barProgress, valueAlpha, stripAlpha, predictedAlpha, actualAlpha, pendingAlpha, notRunAlpha,
} from './cues.js';

const WHO = 's3-09-held-out';

/** Refuse a malformed ctx before anything is created. Returns the figure spec from the data module. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of ['BufferGeometry', 'Float32BufferAttribute', 'Line', 'LineLoop', 'LineSegments', 'Mesh', 'PlaneGeometry']) {
    if (typeof THREE[k] !== 'function') throw new TypeError(`${WHO}: ctx.THREE lacks ${k}`);
  }
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || ['figureLine', 'figureFill', 'stroke', 'cellBack'].some((k) => typeof materials[k] !== 'function')) {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  return figureData();
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

/** Illustrative tape bytes from the seeded rng: some instruction bytes, some zeros, the rest other bytes. */
function tapeBytes(rng, fig) {
  const r = rng(TAPE_SEED);
  const out = [];
  for (let i = 0; i < fig.pairBytes; i += 1) {
    const u = r();
    const v = r();
    if (u < 0.22) out.push(fig.instructionBytes[Math.min(fig.instructionBytes.length - 1, Math.floor(v * fig.instructionBytes.length))]);
    else if (u < 0.4) out.push(0);
    else out.push(1 + Math.min(254, Math.floor(v * 255)));
  }
  return out;
}

/** Dash segments around a rectangle, as a flat list of points for LineSegments. */
function dashedBox(x0, y0, x1, y1, on, off) {
  const pts = [];
  const side = (ax, ay, bx, by) => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round((len + off) / (on + off)));
    const step = (len + off) / n;
    const d = step - off;
    for (let k = 0; k < n; k += 1) {
      const a = (k * step) / len;
      const b = Math.min(1, (k * step + d) / len);
      pts.push([ax + (bx - ax) * a, ay + (by - ay) * a], [ax + (bx - ax) * b, ay + (by - ay) * b]);
    }
  };
  side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
  return pts;
}

function build(ctx) {
  const fig = checkCtx(ctx);
  const { THREE, root, theme, materials, rng } = ctx;
  const disposers = [];
  let figure = null;
  const cleanup = () => runAll([...disposers.slice().reverse(), () => { if (figure) root.remove(figure); }]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    figure = new THREE.Group();
    root.add(figure);
    const H = LAYOUT.h;
    const kit = { THREE, parent: figure, materials, theme };

    function label(text, { h, color = theme.ink, weight = 500, x, y, align = 'center' }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0);
      figure.add(s);
      return s;
    }
    function geometry(points) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p[0], p[1], 0]), 3));
      return geo;
    }
    function line(points, tok, kind = 'LineLoop') {
      const geo = geometry(points);
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE[kind](geo, m);
      figure.add(o);
      return o;
    }
    function own(made) {
      disposers.push(() => made.dispose());
      return made;
    }
    const box = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];

    // ---- top: the glued tape, head markers, readout ----
    const bytes = tapeBytes(rng, fig);
    const T = LAYOUT.tape;
    const tape = own(createTapeStrip({ ...kit, bytes, cell: T.cell, gap: T.gap, seam: true, origin: [0, T.y, 0] }));
    const card = own(createReadoutCard({ ...kit, lines: [...fig.card], origin: [...LAYOUT.card.origin], width: LAYOUT.card.width, labelHeight: LAYOUT.card.labelHeight }));
    const tapeTitle = label(TEXT.tapeTitle, { h: H.small, x: LAYOUT.tapeTitle.x, y: LAYOUT.tapeTitle.y, align: 'right' });
    const tapeTag = label(TEXT.illustrativeBytes, { h: H.tag, color: theme.dim, x: LAYOUT.tapeTag.x, y: LAYOUT.tapeTag.y, align: 'right' });

    const C = LAYOUT.caret;
    const caretPoints = [[0, -C.top], [C.half, -C.top - C.height], [-C.half, -C.top - C.height]];
    function caret(filled) {
      if (!filled) return line(caretPoints, 'attention');
      const m = materials.figureFill('attention');
      disposers.push(() => m.dispose());
      const o = new THREE.Mesh(geometry(caretPoints), m);
      figure.add(o);
      return o;
    }
    const xUsual = tape.cellX(fig.usualStart);
    const xStart = tape.cellX(fig.starts[0]);
    const xGhost = tape.cellX(fig.starts[1]);
    const head0 = caret(true);
    head0.position.set(xUsual, T.y, 0);
    head0.userData.marker = 'head0';
    const head1 = caret(true);
    head1.userData.marker = 'head1';
    const ghost = caret(false);
    ghost.position.set(xGhost, T.y, 0);
    ghost.userData.marker = 'ghost';
    // head 0's label sits under its caret; head 1's starts beside it and settles under its own caret as it moves
    const head0Label = label(TEXT.head0, { h: H.body, color: theme.attention, x: tape.cellX(0) - T.cell / 2, y: LAYOUT.headLabelY, align: 'left' });
    const head1LabelFrom = head0Label.position.x + LAYOUT.head1LabelStartDX;
    const head1Label = label(TEXT.head1, { h: H.body, color: theme.attention, x: head1LabelFrom, y: LAYOUT.headLabelY });
    const startText = label(fig.startText, { h: H.body, color: theme.attention, x: xGhost + LAYOUT.startTextDX, y: LAYOUT.headLabelY, align: 'left' });

    // ---- middle: the model's token row ----
    const R = LAYOUT.row;
    const rowLayout = tapeLayout({ count: bytes.length, cell: R.cell, gap: R.gap });
    const rowStrip = own(createTapeStrip({ ...kit, bytes, cell: R.cell, gap: R.gap, origin: [R.x, R.y, 0] }));
    const rowLeft = R.x - rowLayout.width / 2;
    const rowRight = R.x + rowLayout.width / 2;
    const startX = rowLeft - R.pad - R.startW / 2;
    const sepX = rowRight + R.pad + R.sepW / 2;
    const ruleX = startX - R.startW / 2 - R.pad - R.ruleW / 2;
    const tokens = [
      line(box(startX, R.y, R.startW, R.boxH), 'flow'),
      label(TEXT.start, { h: H.token, color: theme.flow, x: startX, y: R.y }),
      line(box(sepX, R.y, R.sepW, R.boxH), 'flow'),
      label(TEXT.sep, { h: H.token, color: theme.flow, x: sepX, y: R.y }),
    ];
    const bracket = own(createBracket({
      ...kit, from: [startX - R.startW / 2, R.y + LAYOUT.bracketDY], to: [sepX + R.sepW / 2, R.y + LAYOUT.bracketDY],
      heads: 'double', token: 'dim', label: TEXT.bracket, labelHeight: H.small,
    }));
    const note = label(fig.rowNote, { h: H.small, color: theme.dim, x: R.x, y: LAYOUT.noteY });
    // the pending token: dashed, muted, never solid, tagged "not run"
    const pendingBox = line(dashedBox(ruleX - R.ruleW / 2, R.y - R.boxH / 2, ruleX + R.ruleW / 2, R.y + R.boxH / 2, LAYOUT.dash.on, LAYOUT.dash.off), 'dim', 'LineSegments');
    pendingBox.userData.pending = true;
    const pendingLabel = label(TEXT.rule, { h: H.token, color: theme.pending, x: ruleX, y: R.y });
    const notRun = label(TEXT.notRun, { h: H.tag, color: theme.dim, x: ruleX, y: LAYOUT.noteY });

    // ---- bottom left: three bars on a 0 to 10% axis ----
    const B = LAYOUT.bars;
    const axis = own(createAxis({
      ...kit, scale: { type: 'linear', min: 0, max: fig.axisMax }, length: B.full, orientation: 'x', origin: [B.x, B.axisY],
      ticks: [...fig.axisTicks], format: (v) => `${v}%`, title: fig.axisTitle, labelHeight: H.tick,
    }));
    if (fig.bars.length !== B.rowY.length) throw new Error(`${WHO}: the figure has ${fig.bars.length} bars, the layout holds ${B.rowY.length}`);
    const bars = fig.bars.map((bar, k) => {
      const y = B.rowY[k];
      const length = bar.share * B.full;
      const isModel = bar.role === 'model';
      const name = label(bar.name, { h: H.body, color: isModel ? theme.ink : theme.dim, weight: isModel ? 700 : 500, x: B.nameX, y, align: 'right' });
      const value = label(bar.text, { h: H.body, color: isModel ? theme.danger : theme.ink, weight: isModel ? 700 : 500, x: B.x + length + 0.15, y, align: 'left' });
      let mesh = null;
      let core = null;
      if (isModel) {
        // warn fill: createBar takes figure tokens only (NEEDS-CORE 1), so the model bar is a local plane
        const geo = new THREE.PlaneGeometry(1, B.thickness);
        disposers.push(() => geo.dispose());
        const m = materials.stroke('blocked');
        disposers.push(() => m.dispose());
        mesh = new THREE.Mesh(geo, m);
        figure.add(mesh);
      } else {
        core = own(createBar({ ...kit, origin: [B.x, y], length, thickness: B.thickness, variant: 'fill', token: 'dim' }));
        mesh = core.group.children[0];
      }
      mesh.userData.bar = { key: bar.key, role: bar.role };
      return { k, y, length, name, value, mesh, core };
    });

    // ---- bottom right: the illustrative output strip ----
    const S = LAYOUT.strip;
    const outBytes = bytes.slice(0, fig.tapeBytes);
    const strip = own(createTapeStrip({ ...kit, bytes: outBytes, cell: S.cell, gap: S.gap, origin: [S.x, S.y, 0] }));
    const stripLeft = strip.cellX(0) - S.cell / 2;
    const stripRight = strip.cellX(outBytes.length - 1) + S.cell / 2;
    const stripTitle = label(fig.stripTitle, { h: H.small, x: stripLeft, y: S.titleY, align: 'left' });
    const stripTag = label(TEXT.illustrative, { h: H.tag, color: theme.dim, x: stripRight, y: S.titleY, align: 'right' });
    const run = (r) => [strip.cellX(r.from) - S.cell / 2 - S.padX, strip.cellX(r.from + r.count - 1) + S.cell / 2 + S.padX];
    const [p0, p1] = run(fig.predicted);
    const predictedBox = line(box((p0 + p1) / 2, S.y, p1 - p0, S.cell + 2 * S.padY), 'flow');
    predictedBox.userData.edits = 'predicted';
    const predictedLabel = label(TEXT.predicted, { h: H.small, color: theme.flow, x: stripLeft, y: S.predictedY, align: 'left' });
    const [a0, a1] = run(fig.actual);
    const actualLabel = label(TEXT.actual, { h: H.small, x: (a0 + a1) / 2, y: S.actualY });
    const inActual = (i) => i >= fig.actual.from && i < fig.actual.from + fig.actual.count;

    const op = (o, a) => { o.material.opacity = a; o.visible = a > 0; };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const f = fade(t);

      // top
      const ta = tapeAlpha(t) * f;
      const ha = headAlpha(t) * f;
      const mv = headMove(t);
      const ga = ghostAlpha(t);
      const at = lerp(fig.usualStart, fig.starts[0], mv);     // head 1's place along the tape, in cells
      tape.update(t, {
        opacity: ta,
        tone: () => 'attention',
        level: (i) => {
          const h0 = i === fig.usualStart ? 1 : 0;
          const h1 = Math.max(0, 1 - Math.abs(i - at));
          const g = i === fig.starts[1] ? 0.6 * ga : 0;
          return headAlpha(t) * Math.max(h0, h1, g);
        },
      });
      card.update(t, { opacity: ta });
      op(tapeTitle, ta); op(tapeTag, ta);
      op(head0, ha); op(head0Label, ha);
      const x1 = lerp(xUsual, xStart, mv);
      head1.position.set(x1, T.y, 0);
      op(head1, ha);
      head1Label.position.set(lerp(head1LabelFrom, xStart, mv), LAYOUT.headLabelY, 0);
      op(head1Label, ha);
      op(ghost, 0.75 * ga * f);
      op(startText, startTextAlpha(t) * f);

      // middle
      const ra = rowAlpha(t) * f;
      rowStrip.update(t, { opacity: ra });
      for (const o of tokens) op(o, ra);
      const bp = bracketProgress(t);
      bracket.update(t, { progress: bp, opacity: bp > 0 ? f : 0 });
      op(note, noteAlpha(t) * f);
      const pa = pendingAlpha(t) * f;
      op(pendingBox, 0.9 * pa); op(pendingLabel, 0.8 * pa);
      op(notRun, notRunAlpha(t) * f);

      // bottom left
      const aa = axisAlpha(t) * f;
      axis.update(t, { opacity: aa });
      for (const b of bars) {
        op(b.name, aa);
        op(b.value, valueAlpha(t, b.k) * f);
        const progress = barProgress(t, b.k);
        if (b.core) {
          b.core.update(t, { progress, opacity: 0.85 * f });
        } else {
          const w = b.length * easeIO(progress);
          b.mesh.scale.x = Math.max(w, 1e-6);
          b.mesh.position.set(LAYOUT.bars.x + w / 2, b.y, 0);
          b.mesh.material.opacity = f;
          b.mesh.visible = w > 0 && f > 0;
        }
      }

      // bottom right
      const sa = stripAlpha(t) * f;
      const ea = actualAlpha(t);
      strip.update(t, { opacity: sa, tone: () => 'ink', level: (i) => (inActual(i) ? ea : 0) });
      op(stripTitle, sa); op(stripTag, sa);
      const pr = predictedAlpha(t) * f;
      op(predictedBox, pr); op(predictedLabel, pr);
      op(actualLabel, ea * f);
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      disposers.length = 0;
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
