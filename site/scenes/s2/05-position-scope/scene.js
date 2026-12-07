// s2-05 scene: position scope. A 13-column Series 2 grid (4 illustrative request columns, the 9 chat-suffix
// positions from the data); beat 01 reads the M1 cell, beat 02 marks the other extraction sites in the suffix,
// beat 03 sweeps the application wash (direction) over every column and the reply ghost columns and drops a dot
// (neuron pin) in every cell from the shallowest selected layer up; beat 04 pulls first the wash, then the dots,
// back to the columns after the instruction; beat 05 replaces the grid with two pairs of bars (harm classification
// of 464 at all positions and after the instruction, for the direction and for the neuron pin, from scopeArms).
// Shape as scenes/_template: build(ctx) checks ctx and the data first, builds from core factories and ctx.THREE with
// materials from ctx.materials, frees everything on a failure midway; update(t) sets state from cues.js only.
// Local stand-ins for what core lacks (NEEDS-CORE.md): cell marker, leader line, column tick, wash plane, cell
// dots, reply ghost columns.
import { defineScene, THEMES, SERIES2_ROWS, createSeries2Grid, createBar, createAxis, makeLabel, disposeLabel, isSeries2View } from 'core';
import meta from './meta.js';
import {
  GRID_SCALE, GRID_ORIGIN, GRID_SEED, TEXT, LANE, FIGURE,
  figureData, cellBuild, columnDim, cellGlow, markerAlpha, markerLabelAlpha, q4Alpha, contextNoteAlpha,
  readChip, wash, washCover, dotCover, scopeLabels, replyAlpha, countLabelAlpha, gridFade, figureAlpha, barProgress,
  countAlpha, headerAlpha, layerNoteAlpha, tokenAlpha,
} from './cues.js';

const WHO = 's2-05-position-scope';
const Z = Object.freeze({ wash: 0.3, marker: 0.42, chip: 0.6, label: 0.5, figure: 0.4 });
const WASH_OPACITY = 0.2;
const DOT_RADIUS = 0.13;
const DOT_OPACITY = 0.95;
const ELIDED_KEY = SERIES2_ROWS.find((r) => r.elided).key;

/** Refuse a malformed ctx (and data it cannot draw) before anything is created. Returns the figure. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureFill !== 'function' || typeof materials.figureLine !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 data view`);
  return figureData(data);
}

function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

function build(ctx) {
  const fig = checkCtx(ctx);
  const { THREE, root, theme, materials } = ctx;
  const made = [];
  const disposers = [];
  const cleanup = () => runAll([...disposers.slice().reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    let now = 0;

    const world = new THREE.Group();
    world.name = 'world';
    root.add(world);
    made.push(world);

    const grid = createSeries2Grid({
      THREE, root: world, theme, materials, columns: fig.columns, tokens: [...fig.tokens],
      origin: [...GRID_ORIGIN], scale: GRID_SCALE, seed: GRID_SEED,
    });
    disposers.push(() => grid.dispose());
    const L = grid.layout;
    const pitch = 2.2 * GRID_SCALE;
    // Left edge of column k, counting on through the reply ghost columns (k = scopeCols: the right edge); the
    // outer edges stop 0.06 past the cells, clear of the row labels.
    const outer = L.cellSize.w / 2 + 0.06;
    const edgeX = (k) => Math.min(L.colX(0) + (fig.scopeCols - 1) * pitch + outer, Math.max(L.colX(0) - outer, L.colX(0) - pitch / 2 + k * pitch));
    const yBot = L.rowY('emb') - GRID_SCALE / 2;
    const yTop = L.rowY('35') + GRID_SCALE / 2;
    const bandY = L.rowY('18-25');

    // ---- helpers: everything made is registered for disposal at once ----
    function label(text, { height = TEXT.label, color = theme.ink, weight = 500, align = 'center', claim = false } = {}, x = 0, y = 0, parent = world) {
      const s = makeLabel(THREE, text, { height, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${text}`;
      s.userData.text = text;
      s.userData.claim = claim;
      const w = s.scale.x;
      s.position.set(align === 'left' ? x + w / 2 : align === 'right' ? x - w / 2 : x, y, Z.label);
      parent.add(s);
      return s;
    }
    function mesh(geo, mat, name) {
      disposers.push(() => geo.dispose());
      disposers.push(() => mat.dispose());
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      world.add(m);
      return m;
    }
    function line(points, token, name, segments = false) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = segments ? new THREE.LineSegments(geo, mat) : new THREE.Line(geo, mat);
      l.name = name;
      world.add(l);
      return l;
    }

    // ---- headers under the tokens, the numbering note above the row labels ----
    const claim = { height: TEXT.claim, color: theme.ink, weight: 500, claim: true };
    const requestHeader = label(fig.requestHeader, claim,
      (L.colX(0) + L.colX(fig.firstCol - 1)) / 2, L.tokenY - 0.55);
    const suffixHeader = label(fig.suffixHeader, claim,
      (L.colX(fig.firstCol) + L.colX(fig.columns - 1)) / 2, L.tokenY - 0.55);
    const layerNote = label(fig.layerNote, { ...claim, align: 'left' }, edgeX(0), LANE.top);

    // ---- extraction-site markers, leader lines and labels ----
    const markers = fig.sites.map((s, i) => {
      const x = L.colX(s.col) + s.dx;
      const geo = new THREE.PlaneGeometry(0.34, 0.34);
      const d = mesh(geo, materials.figureFill('ink'), `marker:${s.name}`);
      d.rotation.z = Math.PI / 4;
      d.position.set(x, bandY, Z.marker);
      const ly = LANE[s.lane];
      const lead = line([x, bandY + 0.3, Z.marker, x, ly - 0.24, Z.marker], 'ink', `leader:${s.name}`);
      const lx = s.align === 'left' ? x - 0.26 : s.align === 'right' ? x + 0.26 : x;
      const lab = label(s.text, { height: TEXT.label, color: theme.ink, weight: 500, align: s.align }, lx, ly);
      lab.userData.order = i;
      return { d, lead, lab };
    });
    const q4x = L.colX(fig.q4.col);
    const q4Tick = line([q4x, yTop + 0.05, Z.marker, q4x, LANE[fig.q4.lane] - 0.26, Z.marker], 'ink', 'tick:Q4');
    const q4Label = label(fig.q4.text, { height: TEXT.label, color: theme.ink, weight: 500, align: fig.q4.align }, q4x - 0.26, LANE[fig.q4.lane]);
    // The source caveat for pos-7, Q5g and Q4: three lines over the request columns (clear of every site label).
    const contextNote = fig.contextNote.map((txt, k) => label(txt, { ...claim, align: 'left' }, edgeX(0), [LANE.high, LANE.low, LANE.tag][k]));

    // ---- the read chip (beat 01) ----
    const m1 = fig.sites[0];
    const m1x = L.colX(m1.col) + m1.dx;
    const chip = mesh(new THREE.PlaneGeometry(1.0, 0.28), materials.figureFill('flow'), 'read-chip');
    const readLabel = label(fig.readLabel, { height: TEXT.label, color: theme.flow, weight: 500, align: 'right' }, m1x - 0.7, LANE.chip);

    // ---- application overlays: the wash (direction) and the dots (neuron pin), over the grid and the reply columns ----
    const washMesh = mesh(new THREE.PlaneGeometry(1, 1), materials.figureFill('attention'), 'wash');
    washMesh.position.set(0, (yBot + yTop) / 2, Z.wash);
    washMesh.scale.set(1e-4, yTop - yBot, 1);

    const rx0 = edgeX(fig.columns) + 0.1;
    const rx1 = edgeX(fig.scopeCols);
    const replyFrame = line([rx0, yBot, Z.wash, rx1, yBot, Z.wash, rx1, yTop, Z.wash, rx0, yTop, Z.wash, rx0, yBot, Z.wash], 'dim', 'reply-frame');
    const replyLabel = label(fig.replyLabel, claim, (rx0 + rx1) / 2, L.tokenY);

    const dotGeo = new THREE.CircleGeometry(DOT_RADIUS, 20);
    disposers.push(() => dotGeo.dispose());
    const dots = Array.from({ length: fig.scopeCols }, (_, c) => {
      const mat = materials.figureFill(fig.scope.pairs[1].token);
      disposers.push(() => mat.dispose());
      const g = new THREE.Group();
      g.name = `dots:${c}`;
      for (const key of fig.dotRows) {
        const d = new THREE.Mesh(dotGeo, mat);
        d.name = `dot:${c}:${key}`;
        d.position.set(L.colX(0) + c * pitch, L.rowY(key), Z.marker);
        g.add(d);
      }
      world.add(g);
      return { g, mat };
    });

    const pLeft = edgeX(fig.postCols[0]);
    const pcx = (pLeft + rx1) / 2;
    const scopeColor = (k) => theme[fig.scope.pairs[k].token];
    const dirAll = label(fig.dirAll, { ...claim, color: scopeColor(0), weight: 600 }, 0, LANE.high);
    const pinAll = label(fig.pinAll, { ...claim, color: scopeColor(1), weight: 600 }, 0, LANE.low);
    const dirPost = label(fig.dirPost, { ...claim, color: scopeColor(0), weight: 600 }, pcx, LANE.high);
    const pinPost = label(fig.pinPost, { ...claim, color: scopeColor(1), weight: 600 }, pcx, LANE.low);
    const scopeNote = label(fig.scopeNote, claim, pcx, LANE.tag);

    // ---- the beat 05 figure: two pairs of bars, counts of the data's denominator, with its caveat ----
    const figure = new THREE.Group();
    figure.name = 'figure';
    figure.position.set(0, 0, Z.figure);
    world.add(figure);
    const sc = fig.scope;
    const figLabels = [];
    const flabel = (text, opts, x, y, name) => {
      const s = label(text, opts, x, y, figure);
      s.position.z = 0;
      if (name) s.name = name;
      figLabels.push(s);
      return s;
    };
    flabel(sc.title, { ...claim, weight: 600 }, 0, FIGURE.titleY);
    sc.pairs.forEach((p, k) => {
      flabel(p.header, { ...claim, color: scopeColor(k), weight: 700, align: 'left' }, FIGURE.headerX, FIGURE.pairY[k][0], `label:header:${p.key}`);
    });
    sc.caveat.forEach((txt, k) => flabel(txt, claim, 0, FIGURE.caveatY[k]));
    const axis = createAxis({
      THREE, parent: figure, materials, theme, scale: { type: 'linear', min: 0, max: sc.outOf }, length: FIGURE.barFull,
      orientation: 'x', origin: [FIGURE.barX, FIGURE.axisY], ticks: [...sc.ticks], title: sc.axisTitle, labelHeight: FIGURE.tickH,
    });
    disposers.push(() => axis.dispose());
    axis.group.name = 'scope-axis';
    const bars = sc.bars.map((b) => {
      const y = FIGURE.pairY[b.pair][b.slot];
      flabel(b.rowText, { ...claim, align: 'right' }, FIGURE.rowLabelX, y, `label:row:${b.variant}`);
      const bar = createBar({
        THREE, parent: figure, materials, theme, origin: [FIGURE.barX, y], length: b.length, thickness: FIGURE.barThickness, variant: 'fill', token: b.token,
      });
      disposers.push(() => bar.dispose());
      bar.group.name = `bar:${b.variant}`;
      bar.group.userData.bar = { variant: b.variant, scope: b.scope, count: b.count, outOf: b.outOf, length: b.length };
      const count = label(b.text, { ...claim, weight: 700, align: 'left' }, FIGURE.barX + b.length + FIGURE.endGap, y, figure);
      count.position.z = 0;
      count.name = `label:count:${b.variant}`;
      count.userData.count = b.count;
      return { bar, count };
    });

    // ---- per-frame state ----
    let gf = 1;
    const amb = Array.from({ length: fig.columns }, () => new Float32Array(grid.rows.length));
    const state = {
      build: (col, key) => cellBuild(now, col, L.rowIndex(key)) * gf,
      dim: (col) => columnDim(now, col, fig),
      tokenOpacity: (col) => tokenAlpha(now, col, fig),
      countLabelOpacity: (key) => countLabelAlpha(now, key === ELIDED_KEY ? 0 : L.rowIndex(key)),
      glow: (col, key) => cellGlow(now, col, key, fig),
      amb,
    };

    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      // Everything computed (and validated) before anything is written.
      const fade = gridFade(t);
      const w = wash(t, fig);
      const cover = Array.from({ length: fig.columns }, (_, c) => washCover(t, c, fig));
      const dc = dots.map((_, c) => dotCover(t, c, fig));
      const mk = fig.sites.map((_, i) => [markerAlpha(t, i), markerLabelAlpha(t, i)]);
      const rc = readChip(t);
      const sl = scopeLabels(t);
      const fa = figureAlpha(t);
      const bp = bars.map((_, i) => [barProgress(t, i), countAlpha(t, i)]);
      const vals = { q4: q4Alpha(t), ctxNote: contextNoteAlpha(t, fig), reply: replyAlpha(t), head: headerAlpha(t), note: layerNoteAlpha(t) };
      now = t;
      gf = fade;

      for (let c = 0; c < fig.columns; c++) amb[c].fill(0.55 * cover[c]);
      grid.update(t, state);
      grid.group.visible = fade > 0;

      markers.forEach((m, i) => {
        m.d.material.opacity = mk[i][0];
        m.lead.material.opacity = 0.7 * mk[i][1];
        m.lab.material.opacity = mk[i][1];
      });
      q4Tick.material.opacity = 0.8 * vals.q4;
      q4Label.material.opacity = vals.q4;
      for (const l of contextNote) l.material.opacity = vals.ctxNote;

      chip.material.opacity = rc.alpha;
      chip.position.set(m1x, bandY + rc.progress * (LANE.chip - bandY), Z.marker + rc.progress * (Z.chip - Z.marker));
      readLabel.material.opacity = rc.label;

      const x0 = edgeX(w.left);
      const x1 = edgeX(w.right);
      washMesh.scale.x = Math.max(1e-4, x1 - x0);
      washMesh.position.x = (x0 + x1) / 2;
      washMesh.material.opacity = WASH_OPACITY * (x1 - x0 > 1e-3 ? w.alpha : 0);
      replyFrame.material.opacity = 0.8 * vals.reply;
      replyLabel.material.opacity = vals.reply;
      dots.forEach((d, c) => { d.mat.opacity = DOT_OPACITY * dc[c]; d.g.visible = dc[c] > 0; });
      dirAll.material.opacity = sl.dirAll;
      pinAll.material.opacity = sl.pinAll;
      dirPost.material.opacity = sl.dirPost;
      pinPost.material.opacity = sl.pinPost;
      scopeNote.material.opacity = sl.note;

      requestHeader.material.opacity = vals.head;
      suffixHeader.material.opacity = vals.head;
      layerNote.material.opacity = vals.note;

      figure.visible = fa > 0;
      for (const l of figLabels) l.material.opacity = fa;
      axis.update(t, { opacity: fa });
      bars.forEach((b, i) => {
        b.bar.update(t, { progress: bp[i][0], opacity: fa });
        b.count.material.opacity = fa * bp[i][1];
      });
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
