// s3-10 scene: what is not known yet (teaching). No result is drawn. The small model is a closed box with its
// input and output strips (beat 01); the box opens to the grid and a planned probe reads one ringed cell (02);
// the predicted mirror attention is drawn as dashed arches over the grid, tagged as a prediction (03); the model
// shrinks aside for the two planned controls and one planned probe across all three (04); a second model, built
// but not converged, appears as a solid outline with its checkpoint and two results (05). A checklist of empty
// boxes (everything still open) builds on the right. No result about the inside of the model is drawn.
//   - meta.js holds beats and camera; cues.js the layout, every string and every time-shaped value;
//     status.js the check on SERIES3.pending; dashes.js the dashed stroke geometry.
//   - build(ctx) checks ctx and the pending status first, and creates nothing if either fails; on a failure
//     midway it frees and detaches what it made, then rethrows.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
// Local stand-ins for primitives core lacks are listed in NEEDS-CORE.md.
import { defineScene, THEMES, makeLabel, disposeLabel, createGrid } from 'core';
import { createTapeStrip } from 'core/tape.js';
import { SERIES3 } from 'core/series3-data.js';
import meta from './meta.js';
import { pendingStatus } from './status.js';
import { ribbonQuads, archPoints, rectPoints } from './dashes.js';
import {
  NX, NY, LAYOUT, TEXT, COLUMNS, statusText, stepText,
  fade, modelPose, boxOutline, boxFill, modelLabel, stripAlpha, groupCap, readout, stripLevel, cellBuild, colLabel, ring,
  probeProgress, probeAlpha, probeText, listHeader, listStatus, itemAlpha, predProgress, predAlpha, predTag, formula,
  slotName, untrainedBuild, rawAlpha, bracketProgress, bracketAlpha, bracketLabel, stepProgress, stepStrip, stepAlpha, stepLabel, stepTag, stepResult,
} from './cues.js';

const WHO = 's3-10-open';
const NEED_THREE = ['Group', 'Sprite', 'SpriteMaterial', 'CanvasTexture', 'BufferGeometry', 'Float32BufferAttribute', 'BufferAttribute',
  'LineLoop', 'Mesh', 'PlaneGeometry', 'InstancedMesh', 'Matrix4', 'Color'];

/** Refuse a malformed ctx, or a pending status that has moved on, before anything is created. Returns the status words. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  for (const k of NEED_THREE) if (typeof THREE[k] !== 'function') throw new TypeError(`${WHO}: ctx.THREE lacks ${k}`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function' || typeof materials.cellBack !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  return pendingStatus(SERIES3.pending);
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
  const status = checkCtx(ctx);
  const sText = statusText(status);
  const stepInfo = stepText();
  const { THREE, root, theme, materials } = ctx;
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
    let now = 0;
    figure = new THREE.Group();
    figure.name = WHO;
    root.add(figure);
    const L = LAYOUT;
    const H = L.h;
    const Z = 0.4;

    function label(text, { h = H.small, color = theme.ink, weight = 500, x, y, align = 'center', role }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      const dx = align === 'left' ? s.scale.x / 2 : align === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, Z);
      s.userData.role = role;
      figure.add(s);
      return s;
    }
    /** A thin closed outline (a real frame, not a planned thing). */
    function frame([x0, y0, x1, y1], tok, role, parent = figure, z = Z) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], 3));
      const m = materials.figureLine(tok);
      disposers.push(() => m.dispose());
      const o = new THREE.LineLoop(geo, m);
      o.userData.role = role;
      parent.add(o);
      return o;
    }
    /** A ribbon stroke along a polyline; dashed when `dash` is [on, off]. Draw-on through setProgress. */
    function stroke(points, tok, { width, dash = null, closed = false, role }) {
      const r = ribbonQuads(points, { width, dash: dash ? dash[0] : 0, gap: dash ? dash[1] : 0, z: Z, closed });
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(r.positions, 3));
      const m = materials.figureFill(tok);
      disposers.push(() => m.dispose());
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      o.userData.role = role;
      o.userData.dashed = dash !== null;
      o.userData.duty = r.inked / r.length;
      o.userData.quads = r.quads;
      figure.add(o);
      return o;
    }
    const progress = (o, p) => { o.geometry.setDrawRange(0, 6 * Math.round(o.userData.quads * p)); };
    const op = (o, a) => { o.material.opacity = a; o.visible = a > 0; };

    // ---- the model group: closed box, grid, input and output strips. it moves and shrinks as one (beat 04).
    const model = new THREE.Group();
    figure.add(model);
    const B = L.box;
    const fillGeo = new THREE.PlaneGeometry(B.x1 - B.x0, B.y1 - B.y0);
    disposers.push(() => fillGeo.dispose());
    const fillMat = materials.figureFill('dim');
    disposers.push(() => fillMat.dispose());
    const boxFillMesh = new THREE.Mesh(fillGeo, fillMat);
    boxFillMesh.position.set((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, 0.3);
    boxFillMesh.userData.role = 'boxFill';
    model.add(boxFillMesh);
    const boxLine = frame([B.x0, B.y0, B.x1, B.y1], 'dim', 'box', model, 0.3);

    // the grid frees its own cells and materials on dispose. no core labels: they would shrink with the group.
    const grid = createGrid({ THREE, parent: model, materials, theme, columns: NX, rows: NY, cellMode: 'barcode', seed: L.seed.trained });
    disposers.push(() => grid.dispose());

    // strips: every cell is a plain dim cell (no byte value is shown, so nothing here is made up).
    const S = L.strip;
    const plain = new Array(S.count).fill(1);
    const strips = [['in', S.inX], ['out', S.outX]].map(([side, x]) => {
      const strip = createTapeStrip({ THREE, parent: model, materials, theme, bytes: plain, cell: S.cell, gap: S.gap, origin: [x, S.y, 0] });
      disposers.push(() => strip.dispose());
      strip.group.userData.role = `strip-${side}`;
      return { side, strip };
    });

    // ---- labels around the model at rest (beats 01 to 03)
    const modelText = label(TEXT.model, { h: H.model, x: L.modelLabel.x, y: L.modelLabel.y, weight: 600, role: 'modelLabel' });
    const colLabels = COLUMNS.map((c, i) => label(c.text, { x: L.colX[i], y: L.colLabelY, color: theme.dim, role: 'colLabel' }));
    const caps = [
      label(TEXT.groupIn, { x: L.groupCap.inX, y: L.groupCap.y, color: theme.dim, role: 'groupCap' }),
      label(TEXT.groupOut, { x: L.groupCap.outX, y: L.groupCap.y, color: theme.dim, role: 'groupCap' }),
    ];
    const layersText = label(TEXT.layers, { x: L.layers.x, y: L.layers.y, color: theme.dim, align: 'right', role: 'layers' });
    const readoutFrame = frame(L.readout.frame, 'dim', 'readoutFrame');
    const readoutText = [
      label(TEXT.readout[0], { x: L.readout.x, y: L.readout.y[0], color: theme.dim, role: 'readout' }),
      label(TEXT.readout[1], { x: L.readout.x, y: L.readout.y[1], weight: 600, role: 'readout' }),
    ];

    // ---- beat 02: an attention ring on one cell and a planned probe (dashed, muted) reading it
    const ringMesh = stroke(rectPoints(...L.ring.rect), 'attention', { width: L.stroke.ring, closed: true, role: 'ring' });
    const probeLead = stroke(L.probe.lead, 'dim', { width: L.stroke.plan, dash: L.stroke.planDash, role: 'probe' });
    const probeBox = stroke(rectPoints(...L.probe.rect), 'dim', { width: L.stroke.plan, dash: L.stroke.planDash, closed: true, role: 'probe' });
    const probeLabel = label(TEXT.probe, { x: L.probe.text.x, y: L.probe.text.y, color: theme.dim, role: 'probeText' });
    const probeTagLabel = label(TEXT.probeTag, { x: L.probe.tag.x, y: L.probe.tag.y, color: theme.dim, role: 'planTag' });

    // ---- beat 03: the predicted mirror pattern. dashed arches above the grid (no layer is claimed), never solid.
    const arcs = L.arcs.x.map(([x0, x1], k) => stroke(archPoints(x0, x1, L.arcs.y, L.arcs.rise[k]), 'attention', {
      width: L.stroke.arc, dash: L.stroke.arcDash, role: 'predArc',
    }));
    const predTagLabel = label(TEXT.predTag, { h: H.name, x: L.predTag.x, y: L.predTag.y, color: theme.dim, weight: 600, role: 'predTag' });
    const formulaLabel = label(TEXT.formula, { x: L.formula.x, y: L.formula.y, color: theme.dim, align: 'left', role: 'formula' });

    // ---- beat 04: the untrained control (same shape, other cells, muted), the raw-byte strip, one planned probe
    const slot = new THREE.Group();
    slot.position.set(L.slotB.x, L.slotB.y, 0);
    slot.scale.setScalar(L.slotB.s);
    figure.add(slot);
    const untrained = createGrid({ THREE, parent: slot, materials, theme, columns: NX, rows: NY, cellMode: 'barcode', seed: L.seed.untrained });
    disposers.push(() => untrained.dispose());
    const raw = createTapeStrip({ THREE, parent: figure, materials, theme, bytes: new Array(L.raw.count).fill(1), cell: L.raw.cell, gap: L.raw.gap, origin: [L.raw.x, L.raw.y, 0] });
    disposers.push(() => raw.dispose());
    raw.group.userData.role = 'strip-raw';
    const names = TEXT.names.map((s, k) => label(s, { h: H.name, x: L.names.x[k], y: L.names.y, color: k === 0 ? theme.ink : theme.dim, role: 'slotName' }));
    const nameTags = TEXT.nameTags.map((s, k) => (s ? label(s, { x: L.names.x[k], y: L.names.tagY, color: theme.dim, role: 'planTag' }) : null));
    const K = L.bracket;
    const bracketParts = [
      stroke([[K.drops[0][0], K.y], [K.drops[2][0], K.y]], 'dim', { width: L.stroke.plan, dash: L.stroke.planDash, role: 'bracket' }),
      ...K.drops.map(([x, y]) => stroke([[x, K.y], [x, y]], 'dim', { width: L.stroke.plan, dash: L.stroke.planDash, role: 'bracket' })),
    ];
    const bracketText = label(TEXT.bracket, { x: K.label.x, y: K.label.y, color: theme.dim, role: 'planTag' });

    // ---- beat 05: the step model, built and not converged: a solid outline (a real model), the checkpoint tag, two results
    const stepBox = stroke(rectPoints(...L.step.rect), 'ink', { width: L.stroke.ring, closed: true, role: 'stepBox' });
    const SS = L.step.strip;
    const stepIn = createTapeStrip({ THREE, parent: figure, materials, theme, bytes: new Array(SS.count).fill(1), cell: SS.cell, gap: SS.gap, origin: [L.step.x, SS.y, 0] });
    disposers.push(() => stepIn.dispose());
    stepIn.group.userData.role = 'strip-step';
    const stepText = label(TEXT.step, { x: L.step.x, y: L.step.y, color: theme.dim, role: 'stepLabel' });
    const stepTagText = label(stepInfo.tag, { x: L.step.x, y: L.step.tagY, color: theme.dim, role: 'stepTag' });
    const stepResultText = stepInfo.lines.map((s, k) => label(s, { x: L.step.x, y: L.step.results.y[k], color: k === 0 ? theme.ink : theme.dim, weight: k === 0 ? 600 : 500, role: 'stepResult' }));

    // ---- the checklist card: every item muted, an empty box, never a mark
    const Li = L.list;
    if (TEXT.items.length > Li.itemY.length) throw new Error(`${WHO}: ${TEXT.items.length} checklist items, the layout holds ${Li.itemY.length}`);
    const listFrame = frame(Li.frame, 'dim', 'listFrame');
    const header = label(TEXT.listHeader, { h: H.header, x: Li.headerX, y: Li.headerY, color: theme.dim, weight: 600, align: 'left', role: 'listHeader' });
    const listStatusText = label(sText.listStatus, { x: Li.headerX, y: Li.statusY, color: theme.dim, align: 'left', role: 'listStatus' });
    const items = TEXT.items.map((s, k) => {
      const y = Li.itemY[k];
      const b = Li.box / 2;
      const box = frame([Li.boxX, y - b, Li.boxX + Li.box, y + b], 'dim', 'checkBox');
      const text = label(s, { x: Li.textX, y, color: theme.dim, align: 'left', role: 'item' });
      return { box, text };
    });

    const light = theme.name === 'light';
    const fillK = light ? 0.2 : 0.16;
    const zero = () => 0;
    const gridState = { build: (i, j) => cellBuild(now, i, j), dim: () => fade(now), glow: zero };
    const untrainedState = { build: (i, j) => untrainedBuild(now, i, j), dim: () => 0.4 * fade(now), glow: zero };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;
      const f = fade(t);

      const p = modelPose(t);
      model.position.set(p.x, p.y, 0);
      model.scale.setScalar(p.s);
      grid.update(t, gridState);
      op(boxLine, boxOutline(t) * f);
      op(boxFillMesh, fillK * boxFill(t) * f);
      const sa = stripAlpha(t) * f;
      for (const { side, strip } of strips) {
        strip.update(t, { opacity: sa, level: (i) => stripLevel(t, side, i, S.count), tone: () => (side === 'in' ? 'ink' : 'flow') });
      }

      op(modelText, modelLabel(t) * f);
      const cl = colLabel(t) * f;
      for (const s of colLabels) op(s, cl);
      op(layersText, cl);
      const gc = groupCap(t) * f;
      for (const s of caps) op(s, gc);
      const ro = readout(t) * f;
      op(readoutFrame, 0.85 * ro);
      for (const s of readoutText) op(s, ro);

      op(ringMesh, ring(t) * f);
      const pa = probeAlpha(t) * f;
      const pp = probeProgress(t);
      for (const o of [probeLead, probeBox]) { op(o, pa); progress(o, pp); }
      const pt = probeText(t) * f;
      op(probeLabel, pt);
      op(probeTagLabel, pt);

      const aa = predAlpha(t) * f;
      arcs.forEach((o, k) => { op(o, aa); progress(o, predProgress(t, k)); });
      op(predTagLabel, predTag(t) * f);
      op(formulaLabel, formula(t) * f);

      untrained.update(t, untrainedState);
      raw.update(t, { opacity: rawAlpha(t) * f });
      names.forEach((s, k) => {
        const a = slotName(t, k) * f;
        op(s, a);
        if (nameTags[k]) op(nameTags[k], a);
      });
      const ba = bracketAlpha(t) * f;
      const bp = bracketProgress(t);
      for (const o of bracketParts) { op(o, ba); progress(o, bp); }
      op(bracketText, bracketLabel(t) * f);

      op(stepBox, stepAlpha(t) * f);
      progress(stepBox, stepProgress(t));
      stepIn.update(t, { opacity: stepStrip(t) * f });
      op(stepText, stepLabel(t) * f);
      op(stepTagText, stepTag(t) * f);
      for (const s of stepResultText) op(s, stepResult(t) * f);

      const lh = listHeader(t) * f;
      op(listFrame, 0.7 * lh);
      op(header, lh);
      op(listStatusText, listStatus(t) * f);
      items.forEach((it, k) => {
        const a = itemAlpha(t, k) * f;
        op(it.box, a);
        op(it.text, a);
      });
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
