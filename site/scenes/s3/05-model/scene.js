// s3-05: the model. A token row (START, the input bytes, SEP, the output bytes, elided) and, above it, the
// Series 1 grid look at littlepond's size: the embedding row plus one row per layer. Beats: bytes as tokens,
// the sequence, the grid and its sizes, looking back (causal attention), no interpreter (the rules card
// stays outside the model).
//   - meta.js holds the beats and camera; cues.js holds layout, text and every time-shaped value.
//   - build(ctx) checks ctx, then makes objects from core factories and ctx.THREE with materials from
//     ctx.materials; if anything throws midway, what was made is disposed and detached, then rethrown.
//   - update(t) only sets state from cues, so the same t always gives the same frame.
// Every number drawn comes from core/series3-data.js through cues.js (ctx.data is null in series 3).
import {
  defineScene, THEMES, createGrid, createAttentionBundle, createBlockedArc, createReadoutCard, createBracket,
  makeLabel, disposeLabel,
} from 'core';
import meta from './meta.js';
import {
  SLOTS, NX, NY, ELLIPSIS, ROW_TEXT, GRID_SEED, MODEL, FRAME, ROW_LABEL, GAP_MARK, TOKEN, BRACES,
  BUNDLES, BLOCKED, PANEL, VOCAB, TITLE, TEXT, DUST, colX, rowY, isGap,
  tokenPose, slotAlpha, slotWritten, slotPulse, braceProgress, vocabAlpha, cellBuild, rowAlpha, frameAlpha,
  columnDim, cellGlow, bundleOptions, blockedAlpha, readoutAlpha, compareAlpha, cardAlpha, linkProgress,
  crossAlpha, stepsAlpha, dustMotion,
} from './cues.js';

const WHO = 's3-05-model';

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.points !== 'function' || typeof materials.figureFill !== 'function') {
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
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it
    const kit = { THREE, materials, theme };

    const group = (parent = root) => {
      const g = new THREE.Group();
      parent.add(g);
      if (parent === root) made.push(g);
      return g;
    };
    /** A text sprite the scene owns. `role` and `text` are kept for tests. */
    const label = (parent, text, { height, color = theme.ink, weight = 500, at, role }) => {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.position.set(at[0], at[1], at[2] ?? 0.06);
      s.userData.text = text;
      s.userData.role = role;
      parent.add(s);
      return s;
    };
    /** A label whose left edge sits at x. */
    const labelLeft = (parent, text, opts) => {
      const s = label(parent, text, opts);
      s.position.x = opts.at[0] + s.scale.x / 2;
      return s;
    };
    const geometry = (g) => { disposers.push(() => g.dispose()); return g; };
    const material = (m) => { disposers.push(() => m.dispose()); return m; };
    const outline = (parent, x0, y0, x1, y1, token) => {
      const g = geometry(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], 3));
      const o = new THREE.LineLoop(g, material(materials.figureLine(token)));
      parent.add(o);
      return o;
    };

    // ---- the token row: its own group, so it can sit large (beats 1 and 2) and then drop under the grid.
    const tokens = group();
    const cellGeo = geometry(new THREE.PlaneGeometry(TOKEN.w, TOKEN.h));
    const slots = SLOTS.map((slot, i) => {
      const x = colX(i);
      if (slot.kind === 'gap') {
        const mark = label(tokens, ELLIPSIS, { height: TOKEN.gapLabel, color: theme.dim, at: [x, TOKEN.gapLift], role: 'tokenGap' });
        return { slot, mark };
      }
      const tone = slot.kind === 'marker' ? 'attention' : 'flow';
      const fill = new THREE.Mesh(cellGeo, material(materials.figureFill(tone)));
      fill.position.set(x, 0, 0);
      fill.userData.role = 'tokenFill';
      fill.userData.slot = i;
      tokens.add(fill);
      const edge = outline(tokens, x - TOKEN.w / 2, -TOKEN.h / 2, x + TOKEN.w / 2, TOKEN.h / 2, tone);
      edge.userData.role = 'tokenEdge';
      const text = label(tokens, slot.text, { height: TOKEN.label, at: [x, 0], weight: 600, role: 'token' });
      return { slot, fill, edge, text };
    });

    const braces = BRACES.map((b) => {
      // drawn right to left so createBracket puts the label under the line
      const br = createBracket({
        ...kit, parent: tokens, heads: 'double', token: 'ink', head: TOKEN.braceHead,
        from: [colX(b.slots[1]) + TOKEN.w / 2, TOKEN.braceY], to: [colX(b.slots[0]) - TOKEN.w / 2, TOKEN.braceY],
        label: b.text, labelHeight: TOKEN.braceLabel,
      });
      disposers.push(() => br.dispose());
      for (const s of br.group.children) if (s.isSprite) { s.userData.text = b.text; s.userData.role = 'brace'; }
      return br;
    });

    const vocab = label(root, TEXT.vocab, { height: VOCAB.height, at: [VOCAB.x, VOCAB.y], weight: 600, role: 'vocab' });
    made.push(vocab);

    // ---- the model: the Series 1 grid look, scaled, with its own row labels and "..." marks.
    const model = group();
    model.position.set(MODEL.x, MODEL.y, 0);
    model.scale.setScalar(MODEL.scale);
    const grid = createGrid({ THREE, parent: model, materials, theme, columns: NX, rows: NY, cellMode: 'barcode', seed: GRID_SEED });
    disposers.push(() => grid.dispose());

    const rowLabels = ROW_TEXT.map((text, j) => label(model, text, { height: ROW_LABEL.height, color: theme.dim, at: [ROW_LABEL.x, rowY(j), 0.3], role: 'row' }));
    const gapMarks = [];
    for (let i = 0; i < NX; i++) {
      if (!isGap(i)) continue;
      for (let j = 0; j < NY; j++) {
        gapMarks.push({ j, s: label(model, ELLIPSIS, { height: GAP_MARK.height, color: theme.dim, at: [colX(i), rowY(j) + GAP_MARK.lift, 0.3], role: 'gridGap' }) });
      }
    }
    const frame = outline(model, FRAME.x0, FRAME.y0, FRAME.x1, FRAME.y1, 'dim');
    frame.userData.role = 'modelFrame';
    const title = labelLeft(model, TEXT.title, { height: TITLE.height, color: theme.dim, at: [FRAME.x0, FRAME.y1 + TITLE.height * 0.8, 0.3], role: 'title' });

    const bundles = BUNDLES.map((b) => {
      const bundle = createAttentionBundle({
        THREE, parent: model, materials, columnX: colX, rowY,
        layer: b.layer, src: b.src, targets: [...b.targets], ...bundleOptions(b),
      });
      disposers.push(() => bundle.dispose());
      return bundle;
    });
    const blocked = createBlockedArc({
      THREE, parent: model, materials, columnX: colX, rowY,
      layer: BLOCKED.layer, src: BLOCKED.src, t0: BLOCKED.t0, dur: BLOCKED.dur,
    });
    disposers.push(() => blocked.dispose());

    // ---- the right-hand panel: sizes (beat 3), then the rules card that never reaches the model (beat 5).
    const panel = group();
    const readouts = TEXT.readouts.map((text, n) => labelLeft(panel, text, { height: PANEL.readoutH, at: [PANEL.x, PANEL.readoutY[n]], weight: 600, role: 'readout' }));
    const compare = TEXT.compare.map((text, n) => labelLeft(panel, text, { height: PANEL.compareH, color: theme.dim, at: [PANEL.x, PANEL.compareY[n]], role: 'compare' }));

    const card = createReadoutCard({ ...kit, parent: panel, lines: [...TEXT.rules], origin: [...PANEL.card.origin], width: PANEL.card.width, labelHeight: PANEL.card.labelHeight });
    disposers.push(() => card.dispose());
    card.group.children.filter((s) => s.isSprite).forEach((s, n) => { s.userData.role = 'rules'; s.userData.text = TEXT.rules[n]; });

    // the link from the card toward the model: warn-coloured dashes and a cross, so it reads as refused
    const linkX1 = PANEL.card.origin[0] - 0.15;
    const linkX0 = MODEL.x + FRAME.x1 * MODEL.scale + 0.15;
    const dashGeo = geometry(new THREE.PlaneGeometry(PANEL.dash, PANEL.dashH));
    const dashMat = material(materials.stroke('blocked'));
    const dashes = [];
    for (let x = linkX1 - PANEL.dash / 2; x - PANEL.dash / 2 >= linkX0; x -= PANEL.dash + PANEL.dashGap) {
      const d = new THREE.Mesh(dashGeo, dashMat);
      d.position.set(x, PANEL.linkY, 0);
      d.userData.role = 'linkDash';
      panel.add(d);
      dashes.push(d);
    }
    const linkMid = (linkX0 + linkX1) / 2;
    const cross = label(panel, '×', { height: PANEL.crossH, color: theme.danger, at: [linkMid, PANEL.linkY + 0.04, 0.2], role: 'cross' });
    const notGiven = label(panel, TEXT.notGiven, { height: PANEL.tagH, color: theme.danger, at: [linkMid, PANEL.linkY - 0.95], role: 'notGiven' });
    const steps = TEXT.steps.map((text, n) => label(panel, text, { height: PANEL.stepsH, at: [PANEL.stepsX, PANEL.stepsY[n]], weight: 600, role: 'steps' }));

    // ---- background dust (last: rng(seed) is the only randomness).
    const r = rng(DUST.seed);
    const pos = new Float32Array(DUST.count * 3);
    for (let k = 0; k < DUST.count; k++) {
      pos[k * 3] = (r() - 0.5) * DUST.spread[0];
      pos[k * 3 + 1] = (r() - 0.5) * DUST.spread[1];
      pos[k * 3 + 2] = DUST.z0 + r() * DUST.spread[2];
    }
    const dustGeo = geometry(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, material(materials.points()));
    root.add(dust);
    made.push(dust);

    const amb = Array.from({ length: NX }, () => new Float32Array(NY));
    const state = {
      build: (i, j) => cellBuild(now, i, j),
      dim: (i) => columnDim(now, i),
      glow: (i, j) => cellGlow(now, i, j),
      amb,
    };
    const lookBlocked = materials.look.blocked;

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      now = t;

      const pose = tokenPose(t);
      tokens.position.set(pose.x, pose.y, 0);
      tokens.scale.setScalar(pose.scale);
      slots.forEach((s, i) => {
        const a = slotAlpha(t, i);
        const w = slotWritten(t, i);
        const p = slotPulse(t, i);
        if (s.mark) {
          s.mark.material.opacity = a * (TOKEN.faint + (1 - TOKEN.faint) * w) * 0.9;
          return;
        }
        s.fill.material.opacity = a * w * Math.min(1, TOKEN.fill + 0.5 * p);
        s.edge.material.opacity = a * (TOKEN.hollow + (1 - TOKEN.hollow) * w);
        s.text.material.opacity = a * (TOKEN.faint + (1 - TOKEN.faint) * w);
      });
      braces.forEach((b, k) => {
        const u = braceProgress(t, k);
        b.update(t, { progress: u, opacity: u > 0 ? 1 : 0 });
      });
      vocab.material.opacity = vocabAlpha(t);

      for (const col of amb) col.fill(0);
      for (const b of bundles) b.update(t, amb);
      blocked.update(t, blockedAlpha(t));
      grid.update(t, state);
      rowLabels.forEach((s, j) => { s.material.opacity = rowAlpha(t, j); });
      for (const g of gapMarks) g.s.material.opacity = rowAlpha(t, g.j);
      const fa = frameAlpha(t);
      frame.material.opacity = fa;
      title.material.opacity = fa;

      readouts.forEach((s, n) => { s.material.opacity = readoutAlpha(t, n); });
      const ca = compareAlpha(t);
      for (const s of compare) s.material.opacity = ca;
      card.update(t, { opacity: cardAlpha(t) });
      const shown = linkProgress(t) * dashes.length;
      dashes.forEach((d, k) => { d.visible = shown > k; });
      dashMat.opacity = lookBlocked;
      const xa = crossAlpha(t);
      cross.material.opacity = xa;
      notGiven.material.opacity = xa;
      steps.forEach((s, n) => { s.material.opacity = stepsAlpha(t, n); });

      const d = dustMotion(t);
      dust.rotation.y = d.rotY;
      dust.position.y = d.y;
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
