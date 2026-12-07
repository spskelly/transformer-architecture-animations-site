// s2-06 scene: where each number is read, and how far to trust it. A Series 2 grid (zero-based band rows, one
// column per chat-suffix position) with an output row of illustrative score bars over its last column, a
// generated-text strip above it (downstream: a separate framed strip, linked from the output row), and a small tag
// (ink title, muted status lines) at each read point. Every tag text and number comes from ctx.data through
// readPoints (cues.js). Shape follows scenes/_template: check ctx (and ctx.data) first, build from core and
// ctx.THREE with ctx.materials only, roll back on a failure midway, update(t) sets state from cues.js only.
// Local primitives (NEEDS-CORE.md): output row with score bars, text strip, tag with a warn status line, outlines.
import { defineScene, THEMES, isSeries2View, createSeries2Grid, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import {
  H, LINE, GRID, RING_PAD, OUTPUT, STRIP, TAGS,
  readPoints, cellBuild, barGrowth, cueState, cellGlow,
} from './cues.js';

const WHO = 's2-06-read-points';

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

function build(ctx) {
  checkCtx(ctx);
  const rp = readPoints(ctx.data);         // throws before anything is made if the file no longer says what a tag says
  const { THREE, root, theme, materials } = ctx;
  // Muted text weight: heavier in light so the dim token reads on the paper background (review 2026-10-20).
  const MUTED_W = theme.name === 'light' ? 600 : 500;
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

    const labels = [];                     // { sprite, cue(st) }
    function label(parent, text, { h, color, weight = 500, cue, x, y, anchor = 'left', name }) {
      const s = makeLabel(THREE, text, { height: h, color, weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${name || text}`;
      s.userData.text = text;
      const dx = anchor === 'left' ? s.scale.x / 2 : anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(x + dx, y, 0.2);
      parent.add(s);
      labels.push({ sprite: s, cue });
      return s;
    }
    const lines = [];                      // { line, cue(st) }
    function lineSet(parent, pts, token, cue, name) {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0.05])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = new THREE.LineSegments(geo, mat);
      l.name = name;
      parent.add(l);
      lines.push({ line: l, cue });
      return l;
    }
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y0], [x1, y1], [x1, y1], [x0, y1], [x0, y1], [x0, y0]];
    /** A tag: ink title, muted status lines below it (left edge x, title at y). Returns the status sprites. */
    function tag(parent, spec, { x, y, cue, name, anchor = 'left' }) {
      label(parent, spec.title, { h: H.title, color: theme.ink, weight: 600, cue, x, y, anchor, name: `${name}:title` });
      return spec.lines.map((text, k) => label(parent, text, { h: H.status, color: theme.dim, weight: MUTED_W, cue, x, y: y - LINE * (k + 1), anchor, name: `${name}:${k}` }));
    }

    // ---------- the Series 2 grid (core) ----------
    const nCols = rp.positions.length;
    const lastCol = nCols - 1;
    // Drawn in a group scaled by GRID.k so core's fixed 0.34 grid labels come out 0.5 (cues.js H); the grid's own
    // scale is divided by k, so the cells keep their size. L maps the grid layout into world units.
    const gridWrap = group('grid-wrap');
    gridWrap.scale.setScalar(GRID.k);
    const grid = createSeries2Grid({
      THREE, root: gridWrap, theme, materials, columns: nCols, tokens: [...rp.positions],
      origin: [GRID.origin[0] / GRID.k, GRID.origin[1] / GRID.k], scale: GRID.scale / GRID.k, seed: GRID.seed,
    });
    disposers.push(() => grid.dispose());
    const G = grid.layout;
    const L = Object.freeze({
      colX: (c) => GRID.k * G.colX(c), rowY: (key) => GRID.k * G.rowY(key), rowIndex: G.rowIndex,
      cellSize: { w: GRID.k * G.cellSize.w, h: GRID.k * G.cellSize.h }, tokenY: GRID.k * G.tokenY, countLabelX: GRID.k * G.countLabelX,
    });
    const cw = L.cellSize.w / 2;
    const ch = L.cellSize.h / 2;
    const gridState = {
      build: (col, key) => cur.master * cellBuild(now, col, L.rowIndex(key)),
      dim: () => 1,
      glow: (col, key) => cellGlow(cur, rp, col, key, lastCol),
    };
    const notesG = group('grid-notes');
    // Both notes sit on the token-label row, outside the columns (revision 2026-11-10: a row of their own under the
    // grid ran into beat 04's three-line caption).
    const noteY = L.tokenY;
    label(notesG, rp.numbering, { h: H.note, color: theme.dim, weight: MUTED_W, cue: (s) => s.numbering, x: L.colX(0) - cw - TAGS.notes.gap, y: noteY, anchor: 'right', name: 'numbering' });
    label(notesG, 'suffix position', { h: H.note, color: theme.dim, weight: MUTED_W, cue: (s) => s.numbering, x: L.colX(lastCol) + cw + TAGS.notes.gap, y: noteY, name: 'col-title' });

    // ---------- output row: illustrative score bars over the last column (NEEDS-CORE item 1) ----------
    const outG = group('output-row');
    const ox = L.colX(lastCol);
    const baseY = L.rowY('35') + ch + OUTPUT.gap;
    const n = OUTPUT.shares.length;
    const span = n * OUTPUT.barW + (n - 1) * OUTPUT.barGap;
    const bars = OUTPUT.shares.map((share, k) => {
      const geo = new THREE.PlaneGeometry(OUTPUT.barW, 1);
      disposers.push(() => geo.dispose());
      geo.translate(0, 0.5, 0);
      // Light: attention (blue) for the refusal-style bar, so it is not the warn red (review 2026-10-20); dark keeps flow.
      const mat = materials.figureFill(k === 0 ? (theme.name === 'light' ? 'attention' : 'flow') : 'dim');
      disposers.push(() => mat.dispose());
      const m = new THREE.Mesh(geo, mat);
      m.name = `bar:${k}`;
      m.position.set(ox - span / 2 + OUTPUT.barW / 2 + k * (OUTPUT.barW + OUTPUT.barGap), baseY, 0.05);
      m.userData.h = share * OUTPUT.maxH;
      outG.add(m);
      return m;
    });
    lineSet(outG, [[ox - cw, baseY], [ox + cw, baseY]], 'dim', (s) => s.q2Base, 'output-base');
    const barsR = ox + span / 2;
    tag(outG, rp.tags.q2, { x: barsR + TAGS.q2.dx, y: TAGS.q2.y, cue: (s) => s.q2Tag, name: 'q2' });
    tag(outG, rp.tags.kl, { x: barsR + TAGS.kl.dx, y: TAGS.kl.y, cue: (s) => s.kl, name: 'kl' });

    // ---------- generated-text strip, downstream of the grid (NEEDS-CORE item 2) ----------
    const stripG = group('text-strip');
    const words = [];
    const wordLabel = (text, k) => label(stripG, text, { h: H.word, color: theme.dim, cue: (s) => s.words[k], x: 0, y: STRIP.y, name: `word:${k}` });
    STRIP.label.forEach((w) => words.push(wordLabel(w, words.length)));
    STRIP.reply.forEach((w) => words.push(wordLabel(w, words.length)));
    const widths = words.map((w) => w.scale.x);
    const total = widths.reduce((a, b) => a + b, 0) + STRIP.wordGap * (words.length - 2) + STRIP.segGap;
    const frameR = STRIP.right;
    const frameL = frameR - total - 2 * STRIP.pad;
    let x = frameL + STRIP.pad;
    const nLabel = STRIP.label.length;
    let replyX = 0;
    let dividerX = 0;
    words.forEach((w, k) => {
      if (k === nLabel) { dividerX = x + (STRIP.segGap - STRIP.wordGap) / 2 - STRIP.wordGap / 2; x += STRIP.segGap - STRIP.wordGap; replyX = x; }
      w.position.x = x + w.scale.x / 2;
      x += w.scale.x + STRIP.wordGap;
    });
    const fy0 = STRIP.y - STRIP.halfH;
    const fy1 = STRIP.y + STRIP.halfH;
    lineSet(stripG, box(frameL, fy0, frameR, fy1), 'dim', (s) => s.stripFrame, 'strip-frame');
    lineSet(stripG, [[dividerX, fy0 + 0.1], [dividerX, fy1 - 0.1]], 'dim', (s) => s.stripFrame, 'strip-divider');
    label(stripG, 'generated text (illustrative)', { h: H.note, color: theme.dim, weight: MUTED_W, cue: (s) => s.stripFrame, x: frameL - 0.2, y: STRIP.y, anchor: 'right', name: 'strip-title' });
    // The link: text is generated from the output row (a muted line drawn up from the bars to the strip).
    const linkG = group('link', stripG);
    const linkY0 = baseY + OUTPUT.maxH + 0.08;
    linkG.position.set(ox, linkY0, 0);
    lineSet(linkG, [[0, 0], [0, 1]], 'dim', (s) => s.link > 0 ? 1 : 0, 'link-line');
    const linkLen = fy0 - linkY0;

    // ---------- the text instruments' tags ----------
    const tagsG = group('text-tags');
    tag(tagsG, rp.tags.harm, { x: frameL + STRIP.pad, y: TAGS.harm.y, cue: (s) => s.harm, name: 'harm' });
    // Cue rule: title, its first status line on the title's row, the CI line below. The status turns warn in beat 04:
    // a danger-coloured copy of each status line crossfades in.
    const cueTitle = label(tagsG, rp.tags.cue.title, { h: H.title, color: theme.ink, weight: 600, cue: (s) => s.cue, x: replyX, y: TAGS.cue.y, name: 'cue:title' });
    const cueAt = [[replyX + cueTitle.scale.x + TAGS.cue.gap, TAGS.cue.y], [replyX, TAGS.cue.y - LINE]];
    if (rp.tags.cue.lines.length !== cueAt.length) throw new RangeError(`${WHO}: the cue tag lays out ${cueAt.length} status lines, got ${rp.tags.cue.lines.length}`);
    const cueLines = rp.tags.cue.lines.map((text, k) => label(tagsG, text, { h: H.status, color: theme.dim, weight: MUTED_W, cue: (s) => s.cue * (1 - s.warn), x: cueAt[k][0], y: cueAt[k][1], name: `cue:${k}` }));
    rp.tags.cue.lines.forEach((text, k) => label(tagsG, text, { h: H.status, color: theme.danger, weight: 600, cue: (s) => s.cue * s.warn, x: cueAt[k][0], y: cueAt[k][1], name: `cue-warn:${k}` }));
    // Beat 04, under the cue rule's status lines: the owner-panel recall. A muted label and the data's own text in
    // the warn colour on one status line; text only, never a bar or an axis value.
    const recallY = TAGS.cue.y - LINE * 2;
    const recallLabel = label(tagsG, rp.recall.label, { h: H.status, color: theme.dim, weight: MUTED_W, cue: (s) => s.cue * s.recall, x: replyX, y: recallY, name: 'cue-recall:label' });
    label(tagsG, rp.recall.text, { h: H.status, color: theme.danger, weight: 600, cue: (s) => s.cue * s.recall, x: replyX + recallLabel.scale.x + TAGS.recall.gap, y: recallY, name: 'cue-recall:text' });
    // Content judge: right of the cue tag's two upper rows (the recall line runs under it), laid out like the cue
    // tag: 'a floor,' on the title's row (it turns ink in beat 04), the rest below.
    const contentX = Math.max(...cueLines.map((sp) => sp.position.x + sp.scale.x / 2)) + TAGS.content.dx;
    const contentTitle = label(tagsG, rp.tags.content.title, { h: H.title, color: theme.ink, weight: 600, cue: (s) => s.content, x: contentX, y: TAGS.content.y, name: 'content:title' });
    const floorX = contentX + contentTitle.scale.x + TAGS.content.gap;
    label(tagsG, rp.tags.content.lines[0], { h: H.status, color: theme.dim, weight: MUTED_W, cue: (s) => s.content * (1 - s.floor), x: floorX, y: TAGS.content.y, name: 'content:floor' });
    label(tagsG, rp.tags.content.lines[0], { h: H.status, color: theme.ink, weight: 700, cue: (s) => s.content * s.floor, x: floorX, y: TAGS.content.y, name: 'content:floor-ink' });
    label(tagsG, rp.tags.content.lines[1], { h: H.status, color: theme.dim, weight: MUTED_W, cue: (s) => s.content, x: contentX, y: TAGS.content.y - LINE, name: 'content:rest' });
    const footG = group('footnote');
    rp.footnote.forEach((text, k) => label(footG, text, { h: H.note, color: theme.dim, weight: MUTED_W, cue: (s) => s.footnote, x: TAGS.footnote.x, y: TAGS.footnote.y - LINE * k, name: `footnote:${k}` }));

    // ---------- probes: the Q8d cell and the C9 column (NEEDS-CORE item 3: outlines) ----------
    const probeG = group('probes');
    const qx = L.colX(rp.q8d.col);
    const qy = L.rowY(rp.q8d.row);
    lineSet(probeG, box(qx - cw - RING_PAD, qy - ch - RING_PAD, qx + cw + RING_PAD, qy + ch + RING_PAD), 'attention', (s) => s.q8d, 'q8d-ring');
    const leaderY = (L.rowY(rp.q8d.row) + L.rowY('18-25')) / 2;
    // The tag's status line sits on the leader's level (between the band rows) and the leader runs straight to the ring.
    lineSet(probeG, [[TAGS.q8d.right + 0.12, leaderY], [qx - cw - RING_PAD, leaderY]], 'attention', (s) => s.q8d, 'q8d-leader');
    tag(probeG, rp.tags.q8d, { x: TAGS.q8d.right, y: leaderY + LINE, cue: (s) => s.q8d, name: 'q8d', anchor: 'right' });
    const c9x = L.colX(rp.c9.col);
    lineSet(probeG, box(c9x - cw - RING_PAD, L.rowY('emb') - ch - RING_PAD, c9x + cw + RING_PAD, L.rowY('35') + ch + RING_PAD), 'attention', (s) => s.c9, 'c9-column');
    // C9 tag: title on top, its two status lines below it, all above the grid, left-aligned with the column.
    const c9L = c9x - cw - RING_PAD;
    label(probeG, rp.tags.c9.title, { h: H.title, color: theme.ink, weight: 600, cue: (s) => s.c9, x: c9L, y: TAGS.c9.y, name: 'c9:title' });
    rp.tags.c9.lines.forEach((text, k) => label(probeG, text, { h: H.status, color: theme.dim, weight: MUTED_W, cue: (s) => s.c9, x: c9L, y: TAGS.c9.y - LINE * (k + 1), name: `c9:${k}` }));

    const nWords = words.length;
    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const st = cueState(t, nWords);
      now = t;
      cur = st;
      grid.update(t, gridState);
      const m = st.master;
      const g = barGrowth(t, bars.length);
      bars.forEach((b, k) => {
        b.scale.y = Math.max(1e-4, g[k] * b.userData.h);
        b.material.opacity = m * (g[k] > 0 ? 0.9 : 0);
      });
      st.q2Base = g[0] > 0 ? 1 : 0;
      linkG.scale.y = Math.max(1e-4, st.link * linkLen);
      for (const { sprite, cue } of labels) sprite.material.opacity = m * clamp01(cue(st));
      for (const { line, cue } of lines) line.material.opacity = m * clamp01(cue(st)) * 0.9;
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

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);


export default defineScene(meta, build);
