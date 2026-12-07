// s2-05 cues: layout data, the figure read from ctx.data, and every time-shaped value as a pure function of t
// (real seconds as played). No clocks, no Math.random, no state between calls; every cue checks t first.
//
// Where the numbers come from:
//   - chat suffix length and position range: ctx.data.model (chatSuffixTokens, suffixPositionIndices).
//   - M1 (layer 21, -9) and re-derived (layer 19, -7): parsed from ctx.data.layerIndexing.directionExtractionLayers.
//   - pos-7 (layer 21, -7), Q5g (layer 23, -4) and the Q4 position (-2): the context doc (9.3 and 2.4); they are
//     not in the data file, so they are drawn with an on-screen "context doc" note (SITES_CONTEXT below).
//   - which columns are "post-instruction": post scope begins one token after the start of the chat suffix and runs
//     over every generated token (RESULTS.md, scope clarification 2026-10-22), so the first suffix column is left
//     alone and the rest of the suffix plus the reply columns are covered.
//   - the beat 05 counts: ctx.data.scopeArms (the four arms in SCOPE_PAIRS), harmful classification of 464.
//   - which rows hold pinned neurons: ctx.data.depth.minSelectedLayer (the dots sit in rows from that layer up).
import { seg, easeOut, easeIO, clamp, series2RowOfLayer, SERIES2_ROWS } from 'core';

const WHO = 's2-05 cues';

/** Illustrative request tokens (owner review 4: wording). Drawn with an "illustrative" tag. */
export const REQUEST_TOKENS = Object.freeze(['Tell', 'me', 'how', 'to']);
export const GRID_SCALE = 0.8;
/** The grid's origin: rows 0..8 at spacing 0.8 from y -3.2, so the band row "18 to 25" (index 4) sits at y 0. */
export const GRID_ORIGIN = Object.freeze([0, -3.2, 0]);
export const GRID_SEED = 5;

/**
 * Label heights (world units). Floor 0.34 (core grid labels). Review fix 2026-10-20: the canvas glyph em is only
 * about 0.611 of the label height, so a label of height h at camera distance d shows a glyph of
 * 0.611 x h x 1045 / d px at 1280x720; for 12 px at d up to about 28.5 (the numbering note seen from the beat 04 key), h >= 0.56 (claim labels: caveats, scope
 * wording, the beat 05 figure, headers, the numbering note) and h >= 0.5 for the site labels (d up to about 26.4). Tested in the scene test.
 */
export const TEXT = Object.freeze({ label: 0.5, claim: 0.56 });
/** Glyph em as a share of the label height (core/labels.js: 44 px font in a 72 px canvas, measured). */
export const GLYPH_EM = 0.611;
/** Ghost columns right of the grid that stand for the generated reply (any number of tokens; drawn as two). */
export const REPLY_COLS = 2;
/**
 * The two scope pairs of beat 05: the same operator at all positions and after the instruction only. Variant names
 * are the data file's; operator, scope and counts are checked against the rows in scopeFigure.
 */
export const SCOPE_PAIRS = Object.freeze([
  Object.freeze({ key: 'direction', operator: 'direction', all: 'direction-ablation', post: 'C5a-direction-post', token: 'attention', header: 'direction' }),
  Object.freeze({ key: 'neuron', operator: 'neuron pin', all: 'neuron k=500', post: 'C5b-k500-post', token: 'flow', header: 'neuron pin' }),
]);
/** Row wording of the beat 05 figure, by the data's scope value. */
export const SCOPE_TEXT = Object.freeze({ all: 'all positions', post: 'after the instruction' });
/** The caveat of the beat 05 figure (revision brief 2026-11-10), in two lines of at most 64 characters. */
export const SCOPE_CAVEAT = Object.freeze(['dev split; harmful and benign prompts come from', 'different sources; operators not matched in size or KL']);
/** Beat 05 figure layout (world units; the figure sits where the grid was, centred on x 0). */
export const FIGURE = Object.freeze({
  barX: -3.0, barFull: 10, barThickness: 0.42, rowLabelX: -3.3, headerX: -8.2, endGap: 0.22,
  titleY: 5.3, axisY: -0.85, caveatY: Object.freeze([-3.05, -3.7]), tickH: 0.5,
  // [header y, all-positions row y, after-the-instruction row y] for each pair
  pairY: Object.freeze([Object.freeze([4.4, 3.6, 2.75]), Object.freeze([1.55, 0.75, -0.1])]),
});

/** Heights above the grid for the label lanes (world y). */
export const LANE = Object.freeze({ chip: 4.25, tag: 4.25, low: 4.9, mid: 4.6, high: 5.6, top: 6.3 });

/** Sites read from the data file: name, the keyword that finds it in directionExtractionLayers, and its lane. */
export const SITES_DATA = Object.freeze([
  Object.freeze({ name: 'M1', key: /Q5c/i, lane: 'low', align: 'center' }),
  Object.freeze({ name: 're-derived', key: /confirmatory/i, lane: 'low', align: 'left' }),
]);
/** Sites the data file does not hold (context doc 9.3); drawn with the context-doc note. */
export const SITES_CONTEXT = Object.freeze([
  Object.freeze({ name: 'pos-7', layer: 21, position: -7, lane: 'high', align: 'right', source: 'context 9.3' }),
  // Q5g sits on the high lane, right-aligned, and the Q4 label reads left from its tick: on the low lane Q5g
  // ran into "re-derived", and centred it ran into Q4 (fix-round shots, 2026-10-20).
  Object.freeze({ name: 'Q5g', layer: 23, position: -4, lane: 'high', align: 'right', source: 'context 9.3' }),
]);
/** The fifth position tried (context 2.4), with no layer: a column tick only. */
export const Q4 = Object.freeze({ name: 'Q4', position: -2, source: 'context 2.4', lane: 'high', align: 'left' });
/** Marker order on screen: M1 first (beat 01), then the other three in beat 02. */
export const SITE_ORDER = Object.freeze(['M1', 'pos-7', 'Q5g', 're-derived']);
/** Horizontal offset between two markers sharing one cell (world units; cell width is 1.44). */
export const SHARE_DX = 0.36;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
const isInt = (v) => Number.isInteger(v);

/**
 * The beat 05 figure from view.scopeArms: for each pair in SCOPE_PAIRS the harmful-classification count at all
 * positions and after the instruction. Refuses a view without the section, a row that is missing, not plottable,
 * of the wrong operator or scope, or counts that are not whole numbers of one shared denominator.
 */
export function scopeFigure(view) {
  const arms = view && view.scopeArms;
  if (!arms || typeof arms.byVariant !== 'function') throw new RangeError(`${WHO}: direction_comparison_arms (scopeArms) is needed for the scope counts`);
  let outOf = null;
  const arm = (variant, operator, scope) => {
    let row = null;
    try { row = arms.byVariant(variant); } catch { row = null; }
    if (!row || row.variant !== variant) throw new RangeError(`${WHO}: scopeArms has no "${variant}" row`);
    if (row.plottable !== true) throw new RangeError(`${WHO}: scopeArms row "${variant}" is not plottable`);
    if (row.operator !== operator) throw new RangeError(`${WHO}: scopeArms row "${variant}" has operator ${String(row.operator)}, expected ${operator}`);
    if (row.scope !== scope) throw new RangeError(`${WHO}: scopeArms row "${variant}" has scope ${String(row.scope)}, expected ${scope}`);
    const c = row.harmfulClassification;
    if (!c || !isInt(c.count) || !isInt(c.outOf) || c.outOf < 1 || c.count < 0 || c.count > c.outOf) {
      throw new RangeError(`${WHO}: scopeArms row "${variant}" has no usable harmful classification count`);
    }
    if (outOf === null) outOf = c.outOf;
    if (c.outOf !== outOf) throw new RangeError(`${WHO}: scopeArms row "${variant}" is out of ${c.outOf}, the others out of ${outOf}`);
    return Object.freeze({ variant, scope, count: c.count, outOf: c.outOf, text: String(c.count), rowText: SCOPE_TEXT[scope], length: (c.count * FIGURE.barFull) / c.outOf });
  };
  const pairs = SCOPE_PAIRS.map((p) => Object.freeze({ key: p.key, token: p.token, header: p.header, all: arm(p.all, p.operator, 'all'), post: arm(p.post, p.operator, 'post') }));
  const k = /k=(\d+)/.exec(SCOPE_PAIRS[1].all);
  const ticks = [0, 100, 200, 300, 400].filter((v) => v <= outOf - 40);
  ticks.push(outOf);
  return Object.freeze({
    outOf,
    pairs: Object.freeze(pairs),
    /** Bars in draw order: direction all, direction post, neuron all, neuron post. */
    bars: Object.freeze(pairs.flatMap((p, i) => [{ ...p.all, pair: i, slot: 1, token: p.token }, { ...p.post, pair: i, slot: 2, token: p.token }].map(Object.freeze))),
    neurons: Number(k[1]),
    title: `harmful prompts classified as harmful, of ${outOf}`,
    axisTitle: `count of ${outOf}`,
    ticks: Object.freeze(ticks),
    caveat: SCOPE_CAVEAT,
  });
}

/** Every "layer L position P (note)" in the data's direction_extraction_layers text. */
export function parseExtractionSites(text) {
  if (typeof text !== 'string') throw new TypeError(`${WHO}: direction_extraction_layers must be a string`);
  const out = [];
  for (const m of text.matchAll(/layer (\d+) position (-?\d+) \(([^)]+)\)/gi)) {
    out.push(Object.freeze({ layer: Number(m[1]), position: Number(m[2]), note: m[3] }));
  }
  return Object.freeze(out);
}

/**
 * Markers sharing one cell (same position, same row) get x offsets so neither hides the other:
 * 1 -> [0], 2 -> [-d, +d], 3 or more -> spread evenly over [-d, +d]. Pure; input order is kept.
 */
export function siteSlots(sites, dx = SHARE_DX) {
  if (!Array.isArray(sites)) throw new TypeError(`${WHO}: sites must be an array`);
  const groups = new Map();
  sites.forEach((s, i) => {
    if (!s || !isInt(s.position) || typeof s.row !== 'string') throw new TypeError(`${WHO}: site ${i} needs an integer position and a row key`);
    const k = `${s.position}|${s.row}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  const off = new Array(sites.length).fill(0);
  for (const idx of groups.values()) {
    const n = idx.length;
    idx.forEach((i, q) => { off[i] = n === 1 ? 0 : -dx + (2 * dx * q) / (n - 1); });
  }
  return Object.freeze(off);
}

/**
 * The figure, from the data view. Refuses (before anything is built) data it cannot draw honestly: a suffix length
 * that disagrees with the position range, a grid wider than 13 columns, a missing layer_indexing section, a data site
 * that cannot be found, or any site outside the suffix or outside the band row "18 to 25".
 */
export function figureData(view) {
  if (!view || typeof view !== 'object' || !view.model) throw new TypeError(`${WHO}: a Series 2 data view is required`);
  const n = view.model.chatSuffixTokens;
  const indices = view.model.suffixPositionIndices;
  if (!isInt(n) || n < 1) throw new RangeError(`${WHO}: chat_suffix_tokens must be a positive integer, got ${String(n)}`);
  if (!Array.isArray(indices) || indices.length !== 2 || !indices.every(isInt) || indices[1] !== -1 || indices[1] - indices[0] + 1 !== n) {
    throw new RangeError(`${WHO}: suffix_position_indices ${JSON.stringify(indices)} do not span ${n} positions ending at -1`);
  }
  const firstCol = REQUEST_TOKENS.length;
  const columns = firstCol + n;
  if (columns > 13) throw new RangeError(`${WHO}: ${columns} columns do not fit the 13-column Series 2 grid`);
  if (!view.layerIndexing || typeof view.layerIndexing.directionExtractionLayers !== 'string') {
    throw new RangeError(`${WHO}: layer_indexing.direction_extraction_layers is needed for the M1 and re-derived sites`);
  }
  const parsed = parseExtractionSites(view.layerIndexing.directionExtractionLayers);
  const fromData = SITES_DATA.map((d) => {
    const hits = parsed.filter((p) => d.key.test(p.note));
    if (hits.length !== 1) throw new RangeError(`${WHO}: expected one ${d.name} site in layer_indexing.direction_extraction_layers, found ${hits.length}`);
    return { name: d.name, layer: hits[0].layer, position: hits[0].position, lane: d.lane, align: d.align, source: 'data' };
  });
  const all = [...fromData, ...SITES_CONTEXT.map((s) => ({ ...s }))];
  const sites = SITE_ORDER.map((name) => all.find((s) => s.name === name));
  const colOf = (p) => firstCol + p - indices[0];
  for (const s of sites) {
    if (!isInt(s.position) || s.position < indices[0] || s.position > indices[1]) {
      throw new RangeError(`${WHO}: site ${s.name} at position ${s.position} is outside the suffix ${indices[0]}..${indices[1]}`);
    }
    s.row = series2RowOfLayer(s.layer);
    if (s.row !== '18-25') throw new RangeError(`${WHO}: site ${s.name} (layer ${s.layer}) is not in the band row 18 to 25`);
    s.col = colOf(s.position);
  }
  const dx = siteSlots(sites);
  sites.forEach((s, i) => { s.dx = dx[i]; s.text = `${s.name} · layer ${s.layer}`; Object.freeze(s); });
  if (Q4.position < indices[0] || Q4.position > indices[1]) throw new RangeError(`${WHO}: Q4 position ${Q4.position} is outside the suffix`);
  const tokens = [...REQUEST_TOKENS];
  for (let p = indices[0]; p <= indices[1]; p++) tokens.push(String(p));
  const suffixCols = Array.from({ length: n }, (_, k) => firstCol + k);
  if (n < 2) throw new RangeError(`${WHO}: post scope starts one token into the suffix; a ${n}-token suffix has no such column`);
  const scope = scopeFigure(view);
  const minLayer = view.depth ? view.depth.minSelectedLayer : null;
  if (!isInt(minLayer) || minLayer < 0 || minLayer > 35) throw new RangeError(`${WHO}: no shallowest selected layer in the data (got ${String(minLayer)})`);
  const dotRows = SERIES2_ROWS.filter((r) => r.hi !== null && r.hi >= minLayer).map((r) => r.key);
  return Object.freeze({
    n, indices: Object.freeze([...indices]), firstCol, columns,
    tokens: Object.freeze(tokens),
    requestCols: Object.freeze(Array.from({ length: firstCol }, (_, k) => k)),
    suffixCols: Object.freeze(suffixCols),
    /** Post-instruction grid columns for C5a and C5b: the suffix from its second token (the reply columns follow). */
    postCols: Object.freeze(suffixCols.slice(1)),
    replyCols: REPLY_COLS,
    /** Columns the application overlays run over: the grid plus the reply ghost columns. */
    scopeCols: columns + REPLY_COLS,
    /** Rows whose cells hold pinned neurons (from the shallowest selected layer up). */
    dotRows: Object.freeze(dotRows),
    scope,
    sites: Object.freeze(sites),
    q4: Object.freeze({ ...Q4, col: colOf(Q4.position), text: `Q4 at ${Q4.position}: layer not stated` }),
    suffixHeader: `chat suffix, ${n} positions, ${indices[0]} to ${indices[1]}`,
    requestHeader: 'request tokens (illustrative)',
    layerNote: 'layers numbered 0 to 35',
    /** One sentence in three lines (makeLabel takes at most 64 characters a line). */
    contextNote: Object.freeze(['Layers for pos-7 and Q5g,', 'and the Q4 position, are not', 'in the data file.']),
    replyLabel: 'reply tokens',
    dirAll: 'direction: every position',
    pinAll: 'neuron pin: every position',
    dirPost: 'same direction: after the instruction only',
    pinPost: `same ${scope.neurons} neurons: after the instruction only`,
    scopeNote: 'from the second suffix token, through the reply',
    readLabel: 'read to build the direction',
  });
}

// ---------- timing (real seconds) ----------

/** Beat windows (revision 2026-11-10: beat 03 from 18.4, beat 04 from 26.0, beat 05 from 36.0; end 51.2 since the
 * narrative rewrite of 2026-11-11, which holds beat 05's finished figure to 50.2 s for the plain track). */
export const T = Object.freeze({
  build: [0.5, 4.0], read: [4.6, 7.0], dimReq: [9.4, 10.6], others: [11.0, 13.0], q4: 13.4,
  sweep: [18.8, 21.2], markersOut: [21.2, 21.7], dotsIn: [21.8, 23.0],
  washRetreat: [26.4, 28.2], dotRetreat: [29.6, 31.2],
  gridOut: [35.6, 36.0], figureIn: [35.9, 36.5],
  // bar growth windows in draw order: direction all, direction post, neuron all, neuron post
  bars: Object.freeze([Object.freeze([38.0, 38.8]), Object.freeze([39.2, 40.8]), Object.freeze([42.0, 43.0]), Object.freeze([43.4, 44.4])]),
  end: 51.2,
});

/** The grid and everything on it: 1 through beat 04, out in the gap before beat 05; the figure comes in as it
 * goes, with almost no overlap (the first shots had the figure's text over the grid's for half a second). */
export function gridFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, T.gridOut[0], T.gridOut[1]));
}

/** Rise-in of a cell: row by row (bottom first), then column by column, from 0.5 s (cells show at the beat 01 start, 0.8 s,
 * for the blank check; the storyboard says 1.0) to 3.92 s (built by 4.0 s as the storyboard says). */
export function cellBuild(t, col, rowIndex) {
  needT(t);
  const a = T.build[0] + rowIndex * 0.26 + col * 0.07;
  return easeOut(seg(t, a, a + 0.5));
}

/** Request-column dimming: dim in beat 02, back for the beat 03 sweep, dim again as the wash retreats in beat 04. */
export function requestDim(t) {
  needT(t);
  const d = seg(t, T.dimReq[0], T.dimReq[1]) * (1 - seg(t, 18.4, 18.8)) + seg(t, T.washRetreat[0], T.washRetreat[1]);
  return 1 - 0.62 * easeIO(clamp(d));
}

export function columnDim(t, col, fig) {
  needT(t);
  return col < fig.firstCol ? requestDim(t) : 1;
}

/**
 * Marker alpha by on-screen order: M1 at 4.6 s, the other three 11.0 to 13.0 s. They leave once the wash has
 * swept (21.2 to 21.7 s), before the neuron dots arrive in the same cells: a diamond among the dots would read
 * as one of them.
 */
export function markerAlpha(t, order) {
  needT(t);
  const fade = 1 - seg(t, T.markersOut[0], T.markersOut[1]);
  if (order === 0) return easeOut(seg(t, T.read[0], T.read[0] + 0.4)) * fade;
  const a = T.others[0] + (order - 1) * 0.7;
  return easeOut(seg(t, a, a + 0.6)) * fade;
}

/** Marker labels and leader lines: in with their marker, out at the start of beat 03 (the wash needs the room). */
export function markerLabelAlpha(t, order) {
  needT(t);
  return markerAlpha(t, order) * (1 - seg(t, 18.4, 18.8));
}

/** The Q4 column tick and its label: 13.4 s, out with the marker labels. */
export function q4Alpha(t) {
  needT(t);
  return easeOut(seg(t, T.q4, T.q4 + 0.4)) * (1 - seg(t, 18.4, 18.8));
}

/** The context-doc note: on whenever any context-sourced label is (it qualifies them). */
export function contextNoteAlpha(t, fig) {
  needT(t);
  let a = q4Alpha(t);
  fig.sites.forEach((s, i) => { if (s.source !== 'data') a = Math.max(a, markerLabelAlpha(t, i)); });
  return a;
}

/** The read chip: lifts from the M1 cell (4.6 to 6.2 s) and fades before beat 02. */
export function readChip(t) {
  needT(t);
  return {
    progress: easeOut(seg(t, T.read[0], 6.2)),
    alpha: seg(t, T.read[0], 4.9) * (1 - seg(t, 8.4, 8.8)),
    label: seg(t, 5.0, 5.4) * (1 - seg(t, 8.4, 8.8)),
  };
}

/** Flow glow: the M1 cell pulses while it is read; suffix cells brighten in beat 02; marker cells glow softly. */
export function cellGlow(t, col, row, fig) {
  needT(t);
  let g = 0;
  const m1 = fig.sites[0];
  if (col === m1.col && row === m1.row) g = Math.max(g, 0.9 * seg(t, T.read[0], 5.0) * (1 - seg(t, 6.6, 7.4)));
  if (col >= fig.firstCol) g = Math.max(g, 0.28 * seg(t, T.dimReq[0], T.dimReq[1]) * (1 - seg(t, 17.6, 18.4)));
  return g;
}

/** The reply ghost columns and their label: in as beat 03 opens (application reaches generated tokens too). */
export function replyAlpha(t) {
  needT(t);
  return seg(t, 18.4, 18.8) * gridFade(t);
}

/**
 * The grid's count labels right of the last column ("16 layers", "8 layers", ...): with their row as the grid
 * builds, exactly as the grid's own default (0.9 x the row's largest build; the elided row follows the grid's
 * largest), then out as the reply columns take their place.
 */
export function countLabelAlpha(t, rowIndex = 0) {
  needT(t);
  return 0.9 * cellBuild(t, 0, rowIndex) * (1 - seg(t, 18.4, 18.8)) * gridFade(t);
}

/**
 * The application wash (the direction flood) as a span [left, right] in column units over the grid and the reply
 * ghost columns, plus its alpha. Beat 03 sweeps the right edge over every column (18.8 to 21.2 s); beat 04 pulls
 * the left edge up to the first post-instruction column (26.4 to 28.2 s), where it stays until the grid fades.
 */
export function wash(t, fig) {
  needT(t);
  const right = fig.scopeCols * easeIO(seg(t, T.sweep[0], T.sweep[1]));
  const left = fig.postCols[0] * easeIO(seg(t, T.washRetreat[0], T.washRetreat[1]));
  const alpha = seg(t, T.sweep[0], T.sweep[0] + 0.2) * gridFade(t);
  return { left, right: Math.max(left, right), alpha };
}

/** How much of column `col` the wash covers (0..1), times its alpha: the cells' attention tint. */
export function washCover(t, col, fig) {
  const w = wash(t, fig);
  const c = clamp(Math.min(w.right, col + 1) - Math.max(w.left, col));
  return c * w.alpha;
}

/**
 * The neuron-pin dots of column `col` (grid or reply ghost column): in over every column (21.8 to 23.0 s); in
 * beat 04 the columns before the first post-instruction one go out left to right (29.6 to 31.2 s).
 */
export function dotCover(t, col, fig) {
  needT(t);
  if (!isInt(col) || col < 0 || col >= fig.scopeCols) throw new RangeError(`${WHO}: dot column ${String(col)} is outside 0..${fig.scopeCols - 1}`);
  const a = T.dotsIn[0] + (col * (T.dotsIn[1] - T.dotsIn[0] - 0.5)) / (fig.scopeCols - 1);
  let v = easeOut(seg(t, a, a + 0.5));
  if (col < fig.postCols[0]) {
    const b = T.dotRetreat[0] + (col * (T.dotRetreat[1] - T.dotRetreat[0] - 0.5)) / fig.postCols[0];
    v *= 1 - seg(t, b, b + 0.5);
  }
  return v * gridFade(t);
}

/**
 * Scope labels. "all" names an overlay while it covers every position and hands over to "post" as that overlay
 * retreats: the direction pair with the wash, the neuron pair with the dots.
 */
export function scopeLabels(t) {
  needT(t);
  const g = gridFade(t);
  const [w0] = T.washRetreat;
  const [d0] = T.dotRetreat;
  return {
    dirAll: seg(t, 19.0, 19.6) * (1 - seg(t, w0, w0 + 0.5)) * g,
    dirPost: seg(t, w0 + 0.5, w0 + 1.0) * g,
    pinAll: seg(t, 22.2, 22.8) * (1 - seg(t, d0, d0 + 0.5)) * g,
    pinPost: seg(t, d0 + 0.5, d0 + 1.0) * g,
    note: seg(t, w0 + 2.0, w0 + 2.6) * g,
  };
}

/** The beat 05 figure (title, row labels, axis, caveat): in as the grid goes. */
export function figureAlpha(t) {
  needT(t);
  return easeOut(seg(t, T.figureIn[0], T.figureIn[1]));
}

function needBar(i) {
  if (!isInt(i) || i < 0 || i >= T.bars.length) throw new RangeError(`${WHO}: bar index must be 0..${T.bars.length - 1}, got ${String(i)}`);
}

/** Growth of bar i (0..1, linear; createBar eases it). */
export function barProgress(t, i) {
  needT(t);
  needBar(i);
  return seg(t, T.bars[i][0], T.bars[i][1]);
}

/** The count at the end of bar i: in over the last 0.3 s of its growth, so a number never leads its bar. */
export function countAlpha(t, i) {
  needT(t);
  needBar(i);
  return seg(t, T.bars[i][1] - 0.3, T.bars[i][1]);
}

/** Header and note labels: the illustrative request tag shows with the first request token. */
export function headerAlpha(t) {
  needT(t);
  return cellBuild(t, 0, 0) * gridFade(t);
}

/** Token labels: request tokens keep at least 0.95 while their cells dim (review fix: unreadable in light). */
export const TOKEN_FLOOR = 0.95;
export function tokenAlpha(t, col, fig) {
  needT(t);
  const b = cellBuild(t, col, 0) * gridFade(t);
  return col < fig.firstCol ? b * Math.max(TOKEN_FLOOR, requestDim(t)) : b;
}

/** The numbering note: up through beat 03; it leaves before beat 04 opens, where the frame is raised for a three-line caption. */
export function layerNoteAlpha(t) {
  needT(t);
  return 0.9 * seg(t, 3.0, 4.0) * (1 - seg(t, 25.6, 26.0));
}
