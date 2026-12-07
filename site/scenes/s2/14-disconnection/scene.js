// s2-14 scene: the disconnection. Left, a small Series 2 grid (zero-based band rows, 9 suffix columns) with the one
// cell the frozen Q8d probe reads. Right, a grouped bar chart: per condition, what the model says (hollow ink
// outline) and what the frozen probe reads (attention fill), of 100. The stated values under the direction
// variants are a range in the file, so each variant's says bar is that range (outline to the low end, a cap to
// the high end), never an invented per-variant value. Shape follows scenes/_template: check ctx (and ctx.data)
// first, build from core figures and ctx.THREE with ctx.materials only, roll back on a failure midway, update(t)
// sets state from cues.js only.
import { defineScene, THEMES, isSeries2View, CELL, createGrid, createAxis, createBar, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import { ROWS, GRID, CHART, MIN_LABEL_H, figureData, barGeometry, cueState, cellBuild, floodGlow } from './cues.js';

const WHO = 's2-14-disconnection';

// Label heights (world units); nothing below MIN_LABEL_H (lesson 1).
const H = Object.freeze({ small: MIN_LABEL_H, note: 0.36, value: 0.38, cond: 0.38, site: 0.38, drop: 0.4 });
// Caveat lines, top to bottom, left-aligned with the probe-site label so the chart keys keep them in frame. The
// longest line sits above the axis title "of 100"; the lines level with the title and the "100" tick end left of them.
const CAVEAT_YS = Object.freeze([9.05, 8.6, 8.15, 7.7]);
const STATUS_Y = 7.25;                     // the criterion status line, under the caveat lines (from beat 05)
const LEGEND_Y = 9.4;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function' || typeof materials.figureFill !== 'function') {
    throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  }
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

function build(ctx) {
  checkCtx(ctx);
  const fig = figureData(ctx.data);        // throws before anything is made if the data cannot be drawn honestly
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
    let now = 0;                           // the t of the frame being drawn; grid state callbacks read it
    let cur = null;                        // the cue state of that frame
    const world = new THREE.Group();
    world.name = 'world';
    root.add(world);
    made.push(world);

    const group = (name, parent = world) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };
    const labels = [];                     // { sprite, cue }: opacity = cue(state)
    function label(parent, text, { h, color, weight = 500, cue, x, y, anchor = 'center', name }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${name || text}`;
      s.userData.text = text;
      const dx = anchor === 'left' ? s.scale.x / 2 : anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.02);
      parent.add(s);
      labels.push({ sprite: s, cue });
      return s;
    }
    const lines = [];                      // { line, cue }
    function lineSet(parent, pts, token, cue, name) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = new THREE.LineSegments(geo, mat);
      l.name = name;
      parent.add(l);
      lines.push({ line: l, cue });
      return l;
    }
    const prims = [];                      // { p, state(s) }
    const prim = (p, state) => { disposers.push(() => p.dispose()); prims.push({ p, state }); return p; };
    const k = { THREE, materials, theme };
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y0], [x1, y1], [x1, y1], [x0, y1], [x0, y1], [x0, y0]];

    // ---------- left: the small Series 2 grid ----------
    const gridG = group('grid');
    gridG.position.set(GRID.x, GRID.y, 0);
    gridG.scale.set(GRID.scale, GRID.scale, GRID.scale);
    const nCols = fig.columns.length;
    const grid = createGrid({ THREE, parent: gridG, materials, theme, columns: nCols, rows: ROWS.length, cellMode: 'flood', seed: GRID.seed });
    disposers.push(() => grid.dispose());
    const gx = (i) => GRID.x + GRID.scale * grid.layout.colX(i);
    const gy = (j) => GRID.y + GRID.scale * grid.layout.rowY(j);
    const cellHalfW = (CELL.w * GRID.scale) / 2;
    const cellHalfH = (CELL.h * GRID.scale) / 2;
    const amb = Array.from({ length: nCols }, () => new Float32Array(ROWS.length));
    const { row: siteRow, col: siteCol } = fig.site;
    const gridState = {
      build: (_i, j) => cellBuild(now, j),
      dim: () => cur.grid * cur.gridDim,
      glow: (i, j) => floodGlow(cur.flood, theme.name, i === siteCol && j === siteRow),
      amb,
    };

    // Row labels (local; NEEDS-CORE item 1): zero-based band rows, left of the grid, at a readable size.
    const gridLabelsG = group('grid-labels');
    const rowLabelX = gx(0) - cellHalfW - 0.18;
    ROWS.forEach((r, j) => label(gridLabelsG, r.text, { h: H.small, color: theme.dim, cue: 'gridLabels', x: rowLabelX, y: gy(j), anchor: 'right', name: `row:${r.text}` }));
    fig.columns.forEach((c, i) => label(gridLabelsG, c, { h: H.small, color: theme.dim, cue: 'gridLabels', x: gx(i), y: gy(0) - cellHalfH - 0.3, name: `col:${c}` }));
    // The scene's one statement of the numbering, under the grid's left edge; the column title under its right edge.
    label(gridLabelsG, fig.numberingNote, { h: H.small, color: theme.dim, cue: 'gridLabels', x: gx(0) - cellHalfW, y: gy(0) - cellHalfH - 0.78, anchor: 'left', name: 'numbering' });
    label(gridLabelsG, 'suffix position', { h: H.small, color: theme.dim, cue: 'gridLabels', x: gx(nCols - 1) + cellHalfW, y: gy(0) - cellHalfH - 0.78, anchor: 'right', name: 'col-title' });

    // The probe cell: an attention outline around it (local; NEEDS-CORE item 2), a leader up to its labels, and
    // the frozen glyph (six spokes) with its word. The leader runs up the gap between the probe column and the next
    // one, so it crosses no cell (review 2026-10-20), and ends under the band note, which says the band row
    // "26 to 30" holds block 26 (the grid has one row per band, so the block itself cannot be singled out).
    const ringG = group('probe-ring');
    const sx = gx(siteCol); const sy = gy(siteRow);
    lineSet(ringG, box(sx - cellHalfW - 0.07, sy - cellHalfH - 0.07, sx + cellHalfW + 0.07, sy + cellHalfH + 0.07), 'attention', 'ring', 'probe-ring-box');
    const siteG = group('probe-site');
    const noteY = gy(ROWS.length - 1) + cellHalfH + 0.35;
    const siteY = noteY + 0.46;
    const gapX = (gx(siteCol) + gx(Math.min(siteCol + 1, nCols - 1))) / 2 || sx + cellHalfW + 0.08;
    const leaderX = siteCol + 1 < nCols ? gapX : sx + cellHalfW + 0.08;
    lineSet(siteG, [[leaderX, sy + cellHalfH + 0.07], [leaderX, noteY - H.small / 2 - 0.06]], 'attention', 'ring', 'probe-leader');
    label(siteG, fig.bandNote, { h: H.small, color: theme.dim, cue: 'ring', x: sx - 0.3, y: noteY, anchor: 'left', name: 'band-note' });
    const siteLabel = label(siteG, fig.siteText, { h: H.site, color: theme.ink, weight: 600, cue: 'ring', x: sx - 0.3, y: siteY, anchor: 'left', name: 'site' });
    const fx = siteLabel.position.x + siteLabel.scale.x / 2 + 0.35;
    const spokes = [];
    for (let a = 0; a < 3; a++) {
      const th = (a * Math.PI) / 3 + Math.PI / 2;
      spokes.push([fx + 0.17 * Math.cos(th), siteY + 0.17 * Math.sin(th)], [fx - 0.17 * Math.cos(th), siteY - 0.17 * Math.sin(th)]);
    }
    const frozenG = group('frozen');
    lineSet(frozenG, spokes, 'dim', 'frozen', 'frozen-glyph');
    label(frozenG, 'frozen', { h: H.small, color: theme.dim, cue: 'frozen', x: fx + 0.28, y: siteY, anchor: 'left', name: 'frozen' });

    // Caveat lines, from beat 01 to the end (they qualify every value drawn later).
    const caveatG = group('caveat');
    fig.caveatLines.forEach((t, i) => label(caveatG, t, { h: H.note, color: theme.dim, cue: 'caveat', x: sx - 0.3, y: CAVEAT_YS[i], anchor: 'left', name: `caveat:${i}` }));
    // Beat 05: the probe failed its prelogged accuracy criterion (figureData refuses the scene unless the file says so).
    label(caveatG, fig.criterionText, { h: H.note, color: theme.ink, weight: 600, cue: 'criterion', x: sx - 0.3, y: STATUS_Y, anchor: 'left', name: 'criterion' });

    // ---------- right: the grouped bar chart ----------
    const x1 = CHART.x0 + CHART.width;
    const axisG = group('chart-axes');
    prim(createAxis({
      ...k, parent: axisG, scale: { type: 'linear', min: 0, max: CHART.max }, length: CHART.height, orientation: 'y',
      origin: [CHART.x0, CHART.y0], ticks: [0, 50, 100], format: (v) => String(v), title: fig.axisTitle, labelHeight: H.small,
    }), (s) => ({ opacity: s.axes }));
    lineSet(axisG, [[CHART.x0, CHART.y0], [x1, CHART.y0]], 'dim', 'axes', 'baseline');
    // The chance line never runs through a bar (review 2026-10-20: it crossed the hollow says outlines). The pieces
    // between conditions are always drawn; under each bar a piece shows only while that bar is still below chance,
    // and the short piece between a condition's two bars only while either is, so the line reads whole before the
    // bars grow and is hidden behind each bar once it rises past 50.
    const { width: barW } = barGeometry(fig.conditions.length);
    const pad = 0.05;
    const cy = fig.chance.y;
    const cGrowS = (s, i) => (i === 0 ? s.origBars : s.saysBars[i - 1]);
    const cGrowR = (s, i) => (i === 0 ? s.origBars : s.readsBars[i - 1]);
    const below = (grow, top) => grow * (top - CHART.y0) < cy - CHART.y0 - 1e-9;
    const chanceParts = [];                 // { line, vis(s) }
    const chancePts = [];
    let from = CHART.x0;
    for (const c of fig.conditions) {
      const sa = c.saysX - barW / 2 - pad; const sb = c.saysX + barW / 2 + pad;
      const ra = c.readsX - barW / 2 - pad; const rb = c.readsX + barW / 2 + pad;
      if (sa > from) chancePts.push([from, cy], [sa, cy]);
      const sBelow = (s) => below(cGrowS(s, c.index), c.says.top);
      const rBelow = (s) => below(cGrowR(s, c.index), c.reads.top);
      const part = (a, b, vis, name) => chanceParts.push({ line: lineSet(axisG, [[a, cy], [b, cy]], 'dim', 'axes', name), vis });
      part(sa, sb, sBelow, `chance-under:says:${c.index}`);
      if (ra > sb) part(sb, ra, (s) => sBelow(s) || rBelow(s), `chance-under:gap:${c.index}`);
      part(Math.max(ra, sb), rb, rBelow, `chance-under:reads:${c.index}`);
      from = rb;
    }
    if (x1 > from) chancePts.push([from, cy], [x1, cy]);
    lineSet(axisG, chancePts, 'dim', 'axes', 'chance-line');
    label(axisG, 'chance', { h: H.small, color: theme.dim, cue: 'axes', x: x1 + 0.15, y: fig.chance.y, anchor: 'left', name: 'chance' });
    for (const c of fig.conditions) {
      label(axisG, c.label, { h: H.cond, color: theme.ink, cue: 'axes', x: c.cx, y: CHART.y0 - 0.38, name: `cond:${c.index}` });
    }
    // The original's probe bar is the recalibrated probe's own original (like for like with the variants).
    label(axisG, fig.recalNote, { h: H.small, color: theme.dim, cue: 'origVals', x: fig.conditions[0].cx, y: CHART.y0 - 0.86, name: 'recal-note' });
    const vars = fig.conditions.slice(1);
    const varMid = (vars[0].cx + vars.at(-1).cx) / 2;
    label(axisG, fig.variantNote, { h: H.small, color: theme.dim, cue: 'axes', x: varMid, y: CHART.y0 - 0.86, name: 'variant-note' });

    // Legend: an outline swatch for says, a filled swatch for reads.
    const legendG = group('legend');
    const sw = 0.3;
    const lx0 = CHART.x0 + 0.5;
    lineSet(legendG, box(lx0, LEGEND_Y - sw / 2, lx0 + sw, LEGEND_Y + sw / 2), 'ink', 'legend', 'legend-says');
    const ls = label(legendG, fig.legend.says, { h: H.small, color: theme.ink, cue: 'legend', x: lx0 + sw + 0.15, y: LEGEND_Y, anchor: 'left', name: 'legend-says' });
    const rx0 = ls.position.x + ls.scale.x / 2 + 0.6;
    const swGeo = new THREE.PlaneGeometry(sw, sw);
    disposers.push(() => swGeo.dispose());
    const swMat = materials.figureFill('attention');
    disposers.push(() => swMat.dispose());
    const swatch = new THREE.Mesh(swGeo, swMat);
    swatch.name = 'legend-reads-swatch';
    swatch.position.set(rx0 + sw / 2, LEGEND_Y, 0);
    legendG.add(swatch);
    const fills = [{ mat: swMat, cue: 'legend' }];
    label(legendG, fig.legend.reads, { h: H.small, color: theme.ink, cue: 'legend', x: rx0 + sw + 0.15, y: LEGEND_Y, anchor: 'left', name: 'legend-reads' });

    // Bars: vertical, from core createBar (horizontal) inside a group turned a quarter (NEEDS-CORE item 3).
    const barsG = group('bars');
    const valsG = group('values');
    const upright = (name, x) => { const g = group(name, barsG); g.position.set(x, CHART.y0, 0); g.rotation.z = Math.PI / 2; return g; };
    for (const c of fig.conditions) {
      const v = c.index - 1;                                   // variant index, -1 for the original
      const grow = (s) => (v < 0 ? s.origBars : s.saysBars[v]);
      const growR = (s) => (v < 0 ? s.origBars : s.readsBars[v]);
      const alphaS = (s) => (v < 0 ? s.origAlpha : s.saysAlpha);
      const alphaR = (s) => (v < 0 ? s.origAlpha : s.readsAlpha);
      const sg = upright(`says:${c.index}`, c.saysX);
      if (c.says.kind === 'range') {
        const len1 = c.says.lowTop - CHART.y0;
        const total = c.says.top - CHART.y0;
        const frac = len1 / total;
        prim(createBar({ ...k, parent: sg, origin: [0, 0], length: len1, thickness: barW, variant: 'outline', token: 'ink' }),
          (s) => ({ opacity: alphaS(s), progress: clamp01(grow(s) / frac) }));
        if (total > len1) {
          prim(createBar({ ...k, parent: sg, origin: [len1, 0], length: total - len1, thickness: barW, variant: 'outline', token: 'ink' }),
            (s) => ({ opacity: alphaS(s), progress: clamp01((grow(s) - frac) / (1 - frac)) }));
        }
      } else {
        prim(createBar({ ...k, parent: sg, origin: [0, 0], length: c.says.top - CHART.y0, thickness: barW, variant: 'outline', token: 'ink' }),
          (s) => ({ opacity: alphaS(s), progress: grow(s) }));
      }
      const rg = upright(`reads:${c.index}`, c.readsX);
      prim(createBar({ ...k, parent: rg, origin: [0, 0], length: c.reads.top - CHART.y0, thickness: barW, variant: 'fill', token: 'attention' }),
        (s) => ({ opacity: alphaR(s), progress: growR(s) }));

      // Value labels on top of every bar. A range label keeps clear of its neighbour reads bar.
      const vs = v < 0 ? 'origVals' : `saysVal${v}`;
      const vr = v < 0 ? 'origVals' : `readsVal${v}`;
      const sl = label(valsG, c.says.text, { h: H.value, color: theme.ink, cue: vs, x: c.saysX, y: c.says.top + 0.3, name: `val:says:${c.index}` });
      const maxX = c.cx - 0.03 - sl.scale.x / 2;
      if (sl.position.x > maxX) sl.position.x = maxX;
      label(valsG, c.reads.text, { h: H.value, color: theme.ink, cue: vr, x: c.readsX, y: c.reads.top + 0.3, name: `val:reads:${c.index}` });
    }

    // Beat 05: the drops. Per variant, the readout drop; once over the variants, the stated drop (a range).
    const dropsG = group('drops');
    const dropY = Math.max(...vars.map((c) => c.reads.top)) + 0.85;
    for (const c of vars) label(dropsG, c.reads.dropText, { h: H.drop, color: theme.ink, weight: 600, cue: 'drops', x: c.cx, y: dropY, name: `drop:${c.index}` });
    label(dropsG, fig.saysDropLines[0], { h: H.drop, color: theme.ink, weight: 600, cue: 'drops', x: varMid, y: dropY + 1.06, name: 'says-drop' });
    label(dropsG, fig.saysDropLines[1], { h: H.small, color: theme.dim, cue: 'drops', x: varMid, y: dropY + 0.6, name: 'says-drop-2' });

    const n = fig.variantCount;
    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t, n);
      s.saysVals.forEach((a, i) => { s[`saysVal${i}`] = a; });
      s.readsVals.forEach((a, i) => { s[`readsVal${i}`] = a; });
      now = t;
      cur = s;
      for (const col of amb) col.fill(0);
      amb[siteCol][siteRow] = 0.9 * s.ring;
      grid.update(t, gridState);
      for (const { p, state } of prims) p.update(t, state(s));
      for (const { sprite, cue } of labels) sprite.material.opacity = s[cue];
      for (const { line, cue } of lines) line.material.opacity = s[cue];
      for (const { line, vis } of chanceParts) line.material.opacity = vis(s) ? s.axes : 0;
      for (const { mat, cue } of fills) mat.opacity = s[cue];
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
