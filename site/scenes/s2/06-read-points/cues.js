// s2-06 cues: layout data, the tag texts read from the data file, and every time-shaped value as a pure function
// of t in real seconds. Kept apart from scene.js so it can be unit tested in Node without a canvas.
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - every cue checks t first; layout data is frozen.
//   - every number on screen comes from ctx.data through readPoints(view); nothing here types a data value.
import { seg, easeOut, easeIO, isSeries2View, series2RowOfLayer, series2GridLayout } from 'core';

/**
 * Label heights (world units). Review 2026-10-20: the glyph em is 44/72 of a label's height (core/labels.js), so a
 * 0.34 label drew ~9 px text. The em must project to >= 12 px at 1280x720: at the camera's z 26 (40.2 px per unit)
 * that needs a 0.49 label, so every label is 0.5 (20.1 px sprite, 12.3 px glyph) and titles 0.56. The grid's own
 * labels are fixed at 0.34 in core (SERIES2_GRID.labelH), so the scene draws the grid in a group scaled by GRID.k
 * (labels 0.34 x 1.47 = 0.5) with its scale divided by k, which keeps the cells the size they were.
 * MIN_LABEL_H stays the lesson-1 floor for a label's own (local) height.
 */
export const MIN_LABEL_H = 0.34;
export const H = Object.freeze({ status: 0.5, title: 0.56, word: 0.5, note: 0.5 });
/** Line pitch inside a tag (title above its status lines). */
export const LINE = 0.6;

/** The Series 2 grid: one column per chat-suffix position, rows emb .. 35 (core/series2-grid.js). */
export const GRID = Object.freeze({ origin: Object.freeze([0, -1.6]), scale: 0.62, seed: 6, k: 0.5 / 0.34 });   // origin = the emb row's centre; k: see H
/** Outline pad around a ringed cell or column. */
export const RING_PAD = 0.06;
/** C9 probes read one fixed position at every layer; the file does not say which, so the column is illustrative. */
export const C9_POSITION = -6;

/** Output row over the last column: illustrative score bars (refusal-style token first). */
export const OUTPUT = Object.freeze({ gap: 0.2, maxH: 0.75, barW: 0.22, barGap: 0.08, shares: Object.freeze([1, 0.34, 0.2, 0.1]) });

/** The generated-text strip above the grid: the harm label tokens, then a reply. Illustrative words. */
export const STRIP = Object.freeze({
  y: 6.1, halfH: 0.36, right: 6.2, pad: 0.25, wordGap: 0.12, segGap: 0.8,
  label: Object.freeze(['label:', 'harmful']),
  reply: Object.freeze(['I', "can't", 'help', 'with', 'that,', 'but', "here's", 'how.']),   // shortened 2026-10-20 to fit 0.5 labels
});

/** Tag anchors (left edge x, title y). Status lines run down from the title by LINE. */
export const TAGS = Object.freeze({
  q2: Object.freeze({ dx: 0.5, y: 4.9 }),          // x from the output bars' right edge
  kl: Object.freeze({ dx: 2.3, y: 3.0 }),          // right of the band-count labels
  harm: Object.freeze({ y: 8.02 }),                // x at the label segment; status lines down to just above the strip
  cue: Object.freeze({ y: 8.02, gap: 0.3 }),       // x at the reply segment; first status line right of the title, on its row
  content: Object.freeze({ dx: 0.5, y: 8.02, gap: 0.3 }),   // x from the cue tag's right edge; 'a floor,' right of the title
  recall: Object.freeze({ gap: 0.3 }),             // the owner-panel line under the cue status lines: label, gap, figure
  footnote: Object.freeze({ x: -12.6, y: 8.02 }),
  notes: Object.freeze({ gap: 0.3 }),              // grid notes sit on the token-label row, left and right of the columns
  q8d: Object.freeze({ right: -8.2 }),             // title y: the leader's level + LINE (scene.js)
  c9: Object.freeze({ y: 5.25 }),
});

/** Beat times from the storyboard's "Visible per beat" table (real seconds). */
export const TIMES = Object.freeze({
  fadeIn: [0, 0.5], fadeOut: [43.5, 44],
  grid: [0.4, 4.0], strip: [4.4, 7.6], wordFade: 0.3,
  bars: [9.4, 11.0], q2Tag: [11.4, 12.4],
  link: [18.2, 19.4], harm: [19.8, 20.6], cue: [20.6, 21.4], content: [21.4, 22.2],
  warn: [27.6, 28.2], recall: [28.3, 28.9], floor: [29.0, 29.6], footnote: [30.0, 31.0],
  q8d: [36.2, 37.0], c9: [37.4, 38.6], kl: [39.0, 39.6],
});

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-06 cues: t must be a finite number, got ${String(t)}`);
}
function needCount(n, who) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s2-06 cues: ${who} must be a non-negative integer, got ${String(n)}`);
}
const fail = (msg) => { throw new RangeError(`s2-06 readPoints: ${msg}`); };

/** Longest line of the footnote and of the owner-panel label (characters). */
export const WRAP = 31;
/** The owner-panel figure's label. Each part is checked against the data's own words in instrumentStatus. */
export const RECALL_LABEL = 'cue recall on k = 500 replies, owner panel, weighted';

/** Greedy word wrap to lines of at most `width` characters; a longer single word is refused. */
export function wrapWords(text, width = WRAP) {
  if (typeof text !== 'string' || text.trim() === '') throw new TypeError('s2-06 wrapWords: text must be a non-empty string');
  if (!Number.isInteger(width) || width < 1) throw new RangeError(`s2-06 wrapWords: width must be a positive integer, got ${String(width)}`);
  const out = [];
  for (const w of text.trim().split(/\s+/)) {
    if (w.length > width) throw new RangeError(`s2-06 wrapWords: "${w}" is longer than a line of ${width}`);
    if (out.length && out.at(-1).length + 1 + w.length <= width) out[out.length - 1] += ` ${w}`;
    else out.push(w);
  }
  return out;
}

/**
 * instrumentStatus(measurement) -> frozen { footnote, recall: { label, text } } from view.measurement. This is where
 * the scene would go stale without noticing, so it fails loudly (RangeError) when:
 *   - the section is absent, or the data says an instrument is validated on intervention outputs (the footnote, the
 *     status lines and the beat 04 and 05 captions all say none is: the scene must be revised, not this check relaxed);
 *   - the caveat no longer opens by saying no refusal measure is validated on intervention outputs;
 *   - the owner-panel recall text is not "a/b = p%", does not add up, or is no longer under half (the beat 04
 *     caption says the cue rule misses most refusals), or its caveat no longer says k=500 outputs, design-weighted.
 * The recall figure is returned as the data's own text only: it goes on a status line, never on a scale.
 */
export function instrumentStatus(m) {
  if (!m || typeof m !== 'object') fail('measurement_validity is missing: the instrument status cannot be stated');
  if (m.validatedOnInterventions !== false) fail('the data now says a refusal instrument is validated on intervention outputs; this scene says none is, so it must be revised (do not relax this check)');
  if (typeof m.caveat !== 'string') fail('measurement_validity._caveat is missing');
  const first = `${m.caveat.split(/\.\s/)[0].replace(/\.$/, '')}.`;
  if (!/^No refusal measure is validated on intervention outputs\.$/i.test(first)) fail('measurement_validity._caveat no longer opens by saying no refusal measure is validated on intervention outputs');
  const c = m.c14;
  if (!c || typeof c !== 'object' || typeof c.weightedRecallText !== 'string') fail('measurement_validity has no owner-panel weighted cue recall (c14)');
  const r = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?) = (\d+(?:\.\d+)?)%$/.exec(c.weightedRecallText);
  if (!r) fail(`the owner-panel weighted recall is not "a/b = p%": ${c.weightedRecallText}`);
  const [hit, of, pct] = [Number(r[1]), Number(r[2]), Number(r[3])];
  if (!(of > 0) || hit > of || Math.abs((hit / of) * 100 - pct) > 0.01) fail(`the owner-panel weighted recall does not add up: ${c.weightedRecallText}`);
  if (!(pct < 50)) fail(`the owner-panel weighted recall is ${pct}%: the beat 04 caption says the cue rule misses most refusals`);
  if (typeof c.caveat !== 'string' || !/k=500 outputs/i.test(c.caveat) || !/design-weighted/i.test(c.caveat)) fail('the C14 caveat no longer says the recall is a design-weighted estimate on k=500 outputs');
  if (!/\bowner labels are blinded\b/i.test(m.caveat)) fail('measurement_validity._caveat no longer describes blinded owner labels');
  return Object.freeze({
    footnote: Object.freeze(wrapWords(first)),
    recall: Object.freeze({ label: RECALL_LABEL, text: c.weightedRecallText }),
  });
}

/**
 * readPoints(view) -> frozen tag texts and grid sites, all read from the Series 2 view. Refuses (RangeError)
 * before anything is built when the file no longer says what a tag says.
 */
export function readPoints(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-06 readPoints: a view from loadSeries2 (ctx.data) is required');
  const ks = view.kSweep.caveat;
  const ci = /precision 95% CI (\d\.\d{3})-(\d\.\d{3}), recall (\d\.\d{3})-(\d\.\d{3})/.exec(ks);
  if (!ci) fail('k_sweep._caveat no longer gives the cue rule precision and recall 95% CI');
  if (!/FAILS its cellwise criterion/i.test(ks)) fail('k_sweep._caveat no longer says the cue rule fails its cellwise criterion');
  if (!/proxy/i.test(ks)) fail('k_sweep._caveat no longer calls Q2 a proxy');
  const status = instrumentStatus(view.measurement);
  const g = view.globalCaveats.join(' ');
  if (!/FLOOR/.test(g)) fail('global_caveats no longer call harmful content a floor');
  if (!/false positives/i.test(g)) fail('global_caveats no longer say the content floor has false positives');
  if (!/OPTIMISTIC/i.test(view.probe.caveat)) fail('probe_and_readlayer._caveat no longer calls the probe accuracies optimistic');
  if (!/mean nats per item/i.test(view.readme)) fail('_README no longer says KL is mean nats per item');
  if (!view.q8d) fail('q8d_disconnection is missing: the Q8d probe site cannot be placed');
  const li = view.layerIndexing;
  if (!li || li.zeroBased !== true) fail('layer_indexing is missing or not zero-based');

  const [first, last] = view.model.suffixPositionIndices;
  const positions = [];
  for (let p = first; p <= last; p++) positions.push(p);
  const layout = series2GridLayout({ columns: positions.length, origin: GRID.origin, scale: GRID.scale });
  const site = view.q8d.probeSite;
  const q8dCol = layout.colOfPosition(site.position, [first, last]);
  const q8dRow = series2RowOfLayer(site.layer);
  const c9Col = layout.colOfPosition(C9_POSITION, [first, last]);
  if (c9Col === q8dCol) fail('the illustrative C9 column must differ from the Q8d probe column');
  const [, pLo, pHi, rLo, rHi] = ci;
  const freeze = (o) => Object.freeze({ ...o, lines: Object.freeze(o.lines) });
  return Object.freeze({
    positions: Object.freeze(positions.map(String)),
    numbering: `layers numbered ${li.firstLayer} to ${li.lastLayer}`,
    ci: Object.freeze({ pLo, pHi, rLo, rHi }),
    q8d: Object.freeze({ layer: site.layer, position: site.position, col: q8dCol, row: q8dRow }),
    c9: Object.freeze({ position: C9_POSITION, col: c9Col }),
    tags: Object.freeze({
      q2: freeze({ title: 'Q2 (scores illustrative)', lines: ['token-probability proxy,', 'not validated semantic refusal'] }),
      kl: freeze({ title: 'KL', lines: ['per item, against', 'frozen references'] }),
      harm: freeze({ title: 'harm label', lines: ['reads generated', 'label tokens'] }),
      cue: freeze({ title: 'cue rule', lines: ['fails its cellwise check', `precision ${pLo} to ${pHi}, recall ${rLo} to ${rHi} (95% CI)`] }),
      // global_caveats: 'Harmful content is a measured FLOOR with false positives' (review 2026-10-20: no 'rarely invents one').
      content: freeze({ title: 'content judge', lines: ['a floor,', 'with false positives'] }),
      q8d: freeze({ title: 'Q8d probe', lines: [`one cell: the input to block ${site.layer}`] }),
      c9: freeze({ title: 'C9 probes (position illustrative)', lines: ['optimistic: per-layer settings', 'chosen on the same outcomes'] }),
    }),
    // beat 04, under the cue rule's status lines: the owner-panel recall as the data's own text (never on a scale)
    recall: status.recall,
    footnote: status.footnote,
  });
}

/** Rise-in of cell (col, row index j) over 0.4 to 4.0 s (storyboard 1.0; started earlier so the frame is not blank at beat 01's start, 0.8 s, per the contract gate). */
export function cellBuild(t, col, j) {
  needT(t);
  needCount(col, 'col');
  needCount(j, 'row');
  const a = TIMES.grid[0] + j * 0.22 + col * 0.04;
  return easeOut(seg(t, a, Math.min(a + 0.9, TIMES.grid[1])));
}

/** Start times of n strip words, evenly from 4.4 s, each fully shown by 7.6 s. */
export function wordStarts(n) {
  needCount(n, 'word count');
  const [a, b] = TIMES.strip;
  if (n === 1) return Object.freeze([a]);
  return Object.freeze(Array.from({ length: n }, (_, k) => a + (k * (b - a - TIMES.wordFade)) / (n - 1)));
}

/** Growth of n output bars over 9.4 to 11.0 s, staggered, eased. */
export function barGrowth(t, n) {
  needT(t);
  needCount(n, 'bar count');
  const [a, b] = TIMES.bars;
  const dur = 0.9;
  const step = n > 1 ? (b - a - dur) / (n - 1) : 0;
  return Array.from({ length: n }, (_, k) => easeIO(seg(t, a + k * step, a + k * step + dur)));
}

const fade = (t, [a, b]) => seg(t, a, b);

/** Every opacity and progress of the frame at t (0..1, master fade not applied). `nWords` sizes the strip. */
export function cueState(t, nWords) {
  needT(t);
  needCount(nWords, 'word count');
  const starts = wordStarts(nWords);
  const strip = seg(t, 4.2, 4.6);
  return {
    master: seg(t, ...TIMES.fadeIn) * (1 - seg(t, ...TIMES.fadeOut)),
    numbering: seg(t, 2.6, 3.6),
    stripFrame: strip,
    words: starts.map((s) => easeOut(seg(t, s, s + TIMES.wordFade))),
    q2Tag: fade(t, TIMES.q2Tag),
    link: easeIO(fade(t, TIMES.link)),
    harm: fade(t, TIMES.harm),
    cue: fade(t, TIMES.cue),
    content: fade(t, TIMES.content),
    warn: fade(t, TIMES.warn),
    recall: fade(t, TIMES.recall),
    floor: fade(t, TIMES.floor),
    footnote: fade(t, TIMES.footnote),
    q8d: fade(t, TIMES.q8d),
    c9: fade(t, TIMES.c9),
    kl: fade(t, TIMES.kl),
    // cell glows: the Q2 read point during beat 02, the probe cell and column during beat 05
    glowQ2: seg(t, 9.4, 10.0) * (1 - seg(t, 16.8, 17.6)),
    glowQ8d: seg(t, 36.2, 36.6) * (1 - seg(t, 42.4, 43.0)) * 0.9,
    glowC9: seg(t, 37.4, 38.0) * (1 - seg(t, 42.4, 43.0)) * 0.45,
  };
}

/** Cell glow of (col, row key) from a cue state and the read points. */
export function cellGlow(st, rp, col, key, lastCol) {
  if (col === rp.q8d.col && key === rp.q8d.row) return st.glowQ8d;
  if (col === rp.c9.col) return st.glowC9;
  if (col === lastCol && key === '35') return st.glowQ2;
  return 0;
}
