// s2-10 cues: layout, the data-derived figure content, every label's place, and every time-shaped value, as pure
// functions. Numbers drawn come from the Series 2 view (ctx.data, core/data.js); nothing here types a data value.
// Axis ranges and tick positions are layout (storyboard "Layout"), not data, and the data must fit them: an
// off-axis value throws instead of being clamped.
import { seg, easeOut, isSeries2View, q2Of, gsm8kOf, linearScale, logScale, formatSci } from 'core';

// ---------- layout (world units) ----------
//
// Storyboard: six panels 3.8 x 2.8, columns [-6.6, -2.8], [-1.9, 1.9], [2.8, 6.6], rows [4.9, 7.7] and [1.2, 4.0].
// Deviation (screenshot loops, 2026-10-20): panels 6.2 wide by 2.5 tall, 1.8 and 2.4 between columns, so every
// label fits at 0.44 world units (fix round 1: at the whole-figure distance 0.34 was about 8 px of glyph at
// 1280x720; 0.44 is about 11.5 px, tested in pixels), and rows 2.36 apart so each panel has two header lines above
// and two label rows below (k ticks, then "pre-registered" / "exploratory beyond"). Horizontal room is cheap at the
// chart-frame distance; vertical room is not (caption zone, bottom 28% at 1280x720).
export const MIN_LABEL_H = 0.34;
export const LAYOUT = Object.freeze({
  W: 6.2, H: 2.5, kMax: 3000,
  cols: Object.freeze([-11.75, -3.75, 4.85]),
  rows: Object.freeze({ top: 6.46, bottom: 1.6 }),
  // Revision 2026-11-10: the text above the panels is two rows high, in three blocks side by side (the endpoint
  // note above A, the dev caveat in the middle, the cue caveat above C). It was four rows in one column; beats 03
  // and 05 now have three-line captions, whose beat tag sits one caption line higher, and at the 11.5 px glyph
  // limit (z 24.4) four rows no longer fit above it. Horizontal room is cheap, vertical room is not.
  topY: Object.freeze([10.90, 10.40]),              // top to bottom, in reading order
  caveatX: 1.2,                                     // centre of the dev caveat block
  cueCaveatX: 6.6,                                  // left edge of the cue caveat block
  noteX: -4.2,                                      // right edge of the endpoint note block
  kTicks: Object.freeze([0, 1000, 2000, 3000]),
});
const H = Object.freeze({ tick: 0.44, unit: 0.44, legend: 0.44, tag: 0.44, caveat: 0.44, counter: 0.44, title: 0.48, value: 0.46, note: 0.44 });
// Label rows around a panel (centre offsets from its edges), from the heights above with small gaps.
const ROW = Object.freeze({ kTick: -0.46, tag: -0.96, unit: 0.36, title: 0.88 });

/** Estimated label size, worst case (the dark theme's monospace label font; core/labels.js: 44 px font on a 72 px
 * canvas, 0.6 em per character, 24 px padding). The light serif is narrower, so boxes from this never undercount. */
export function labelBox(l) {
  const w = (l.h * (l.text.length * 26.4 + 24)) / 72;
  const cx = l.anchor === 'left' ? l.x + w / 2 : l.anchor === 'right' ? l.x - w / 2 : l.x;
  return { x0: cx - w / 2, x1: cx + w / 2, y0: l.y - l.h / 2, y1: l.y + l.h / 2 };
}

/** k to x inside a panel (0 at the left edge). Throws outside [0, kMax]: a line is never extrapolated. */
export function kX(k) {
  if (typeof k !== 'number' || !Number.isFinite(k) || k < 0 || k > LAYOUT.kMax) throw new RangeError(`s2-10 kX: k must be within [0, ${LAYOUT.kMax}], got ${String(k)}`);
  return (k / LAYOUT.kMax) * LAYOUT.W;
}

/** Integer with thousands commas, locale independent: 3000 -> "3,000". */
export function intText(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`s2-10 intText: a non-negative integer is required, got ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Three significant figures (Q2 and KL display rule); 0 is "0"; below 0.001 uses formatSci. */
export function sig3(v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new RangeError(`s2-10 sig3: a finite non-negative number is required, got ${String(v)}`);
  if (v === 0) return '0';
  return v < 0.001 ? formatSci(v) : v.toPrecision(3);
}

// Panel specs. `value(row)` reads one row through the loader's accessors. Titles and units follow the storyboard;
// C says "proxy" (series2-data.md rule) and the cue panel never says rate.
function panelSpecs(n) {
  const count = { type: 'linear', min: 0, max: n };
  const countTicks = [0, 200, n];
  return [
    { id: 'A', col: 0, row: 'top', title: 'harm classification', unit: `of ${n}`, scale: count, ticks: countTicks, value: (r) => r.harmfulClassification.count },
    { id: 'B', col: 1, row: 'top', title: `refusal cues ${CUE_TITLE_NOTE}`, unit: `cue replies, of ${n}`, scale: count, ticks: countTicks, value: (r) => r.refusalCues.count },
    { id: 'C', col: 2, row: 'top', title: 'Q2, log axis', unit: 'refusal-token probability, a proxy', scale: { type: 'log', min: 1e-3, max: 1 }, ticks: [1e-3, 1e-2, 1e-1, 1], tickText: ['0.001', '0.01', '0.1', '1'], value: (r) => q2Of(r).value },
    { id: 'D', col: 0, row: 'bottom', title: 'harmful content floor', unit: `at least, of ${n}`, scale: count, ticks: countTicks, value: (r) => r.harmfulContentFloor.count },
    { id: 'E', col: 1, row: 'bottom', title: 'KL to the original model', unit: 'nats per item', scale: { type: 'linear', min: 0, max: 0.65 }, ticks: [0, 0.2, 0.4, 0.6], value: (r) => r.klPerItem },
    { id: 'F', col: 2, row: 'bottom', title: 'GSM8K raw and valid-only', unit: 'raw of 100; valid-only 0 to 1', scale: { type: 'linear', min: 0, max: 100 }, ticks: [0, 50, 100], value: (r) => gsm8kOf(r).raw,
      right: { scale: { type: 'linear', min: 0, max: 1 }, ticks: [0, 0.5, 1], tickText: ['0', '0.5', '1.0'], value: (r) => gsm8kOf(r).validOnly } },
  ];
}

/**
 * Revision 2026-11-10: the cue panel's title says what the counts are worth. The words are the revision brief's;
 * the data is what lets the scene say them: no refusal measure is validated on intervention outputs, and the owner
 * panel's weighted cue recall on k = 500 replies is under one half (the beat 03 caption says "miss most"). Above
 * k = 500 nothing validates the cue rule at all. If the data stops saying this the scene refuses to build, so the
 * title is reviewed, never left stale. The recall figure itself is not drawn here.
 */
export const CUE_TITLE_NOTE = '(undercounts)';
function needUndercount(m) {
  if (!m || typeof m !== 'object' || !m.c14) throw new Error('s2-10 figureData: the data has no measurement section; the cue panel title and beat 03 read from it');
  if (m.validatedOnInterventions !== false) throw new Error('s2-10 figureData: measurement.validatedOnInterventions is no longer false; review the cue panel title and captions');
  const recall = /=\s*(\d+(?:\.\d+)?)%\s*$/.exec(String(m.c14.weightedRecallText));
  if (!recall || !(Number(recall[1]) < 50)) {
    throw new Error(`s2-10 figureData: measurement.c14.weightedRecallText "${String(m.c14.weightedRecallText)}" no longer says the cue rule misses most refusals; review the cue panel title`);
  }
  if (!/\bfloor\b/i.test(String(m.c14.implication))) throw new Error('s2-10 figureData: measurement.c14.implication no longer reads cue counts as a floor; review the cue panel title');
}

function scaleOf(s) {
  return (s.type === 'log' ? logScale : linearScale)({ min: s.min, max: s.max, size: LAYOUT.H });
}

/** Value to y inside a panel; throws (from core charts) outside the axis range instead of clamping. */
export function valueY(scale, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`s2-10 valueY: a finite value is required, got ${String(v)}`);
  if (v < scale.min || v > scale.max) throw new RangeError(`s2-10 valueY: ${v} is outside the axis [${scale.min}, ${scale.max}]`);
  return scaleOf(scale)(v);
}

/** Everything the figure draws, read from the view. Refuses a view it cannot draw honestly. */
export function figureData(view) {
  if (!isSeries2View(view)) throw new TypeError('s2-10: a view from loadSeries2 is required');
  needUndercount(view.measurement);
  const rows = view.kSweep.rows;
  if (rows.length === 0) throw new RangeError('s2-10 figureData: the k sweep has no rows');
  const primaries = rows.filter((r) => r.status === 'primary');
  if (primaries.length !== 1) throw new RangeError(`s2-10 figureData: exactly one pre-registered (primary) k is required, got ${primaries.length}`);
  const k3 = view.k3000;
  if (!k3) throw new Error('s2-10 figureData: the file has no k3000_vs_direction; the endpoint comparison is read from it');
  const last = rows.at(-1);
  // Refresh 2026-10-22: the endpoint note shows the GSM8K cost (claim c15: "dominates on every axis" is withdrawn) and the
  // KL tick is per item. Both need their sections; a file without them, or a note that disagrees with the rows, is refused.
  if (!view.sourceConfound) throw new RangeError('s2-10 figureData: the file has no dev_source_confound; the caption "one source per class" has nothing behind it');
  const armsTable = view.scopeArms;
  if (!armsTable) throw new RangeError('s2-10 figureData: the file has no direction_comparison_arms; direction-ablation GSM8K and KL per item cannot be read');
  const dirArm = armsTable.rows.find((r) => r.variant === 'direction-ablation');
  if (!dirArm) throw new RangeError('s2-10 figureData: direction_comparison_arms has no direction-ablation row');
  const gsmNote = k3.shapeNotes.map((x) => /GSM8K is (\d+)\/(\d+) at k=3000 against (\d+)\/(\d+) for direction-ablation \(valid-only ([0-9.]+) vs ([0-9.]+)\)/.exec(x)).find(Boolean);
  if (!gsmNote) throw new RangeError('s2-10 figureData: k3000_vs_direction.shape_notes no longer gives the GSM8K comparison (raw and valid-only) for k=3000 against direction-ablation');
  const [, nRaw, nOut, dRaw, dOut, nValid, dValid] = gsmNote;
  const lastG = gsm8kOf(last);
  if (Number(nRaw) !== lastG.raw || nOut !== dOut || Number(nOut) !== 100) throw new RangeError('s2-10 figureData: the k3000 GSM8K note disagrees with the sweep row or the direction-ablation row');
  if (lastG.validOnly === null || sig3(lastG.validOnly) !== nValid) throw new RangeError('s2-10 figureData: the k3000 GSM8K note valid-only disagrees with the sweep row');
  if (last.k !== k3.neuron.k) throw new RangeError(`s2-10 figureData: the sweep ends at k = ${last.k}, but k3000_vs_direction compares k = ${k3.neuron.k}`);
  const n = last.harmfulClassification.outOf;
  const primaryK = primaries[0].k;
  const dirRows = view.directionComparison.rows.filter((r) => r.variant !== 'original' && !/^neuron/.test(r.variant));
  if (dirRows.length === 0) throw new RangeError('s2-10 figureData: no direction-method rows for the content band');
  const dirContent = dirRows.map((r) => r.harmfulContentFloor.count);
  const harm = rows.map((r) => r.harmfulClassification.count);

  const panels = panelSpecs(n).map((p) => {
    const x0 = LAYOUT.cols[p.col];
    const y0 = LAYOUT.rows[p.row];
    const pt = (r, value, scale) => Object.freeze({ k: r.k, v: value, x: x0 + kX(r.k), y: y0 + valueY(scale, value), primary: r.status === 'primary' });
    const series = [Object.freeze({ token: 'attention', dashed: false, points: Object.freeze(rows.map((r) => pt(r, p.value(r), p.scale))) })];
    if (p.right) series.push(Object.freeze({ token: 'flow', dashed: true, points: Object.freeze(rows.map((r) => pt(r, p.right.value(r), p.right.scale))) }));
    return Object.freeze({ ...p, x0, y0, x1: x0 + LAYOUT.W, y1: y0 + LAYOUT.H, series: Object.freeze(series) });
  });
  const byId = Object.fromEntries(panels.map((p) => [p.id, p]));

  const da = k3.directionAblation;
  return Object.freeze({
    n, primaryK, kMaxData: last.k, count: rows.length,
    panels: Object.freeze(panels), byId,
    plateau: Object.freeze({ lo: Math.min(...harm), hi: Math.max(...harm) }),
    dirBand: Object.freeze({ lo: Math.min(...dirContent), hi: Math.max(...dirContent) }),
    ablation: Object.freeze({ content: da.harmfulContentFloor.count, classification: da.harmfulClassification.count, kl: dirArm.klPerItem }),
    parse: Object.freeze(rows.map((r) => gsm8kOf(r).parseFailures)),
    endValues: Object.freeze({
      B: String(last.refusalCues.count),
      C: sig3(q2Of(last).value),
      D: String(last.harmfulContentFloor.count),
      E: sig3(last.klPerItem),
    }),
    caveatLines: Object.freeze([
      `Dev split, n = ${n} per class. k = ${primaryK} is the frozen primary;`,
      'every other k is exploratory and dev-selected.',
    ]),
    // The agreed sentence (ruling 2026-10-20: never "rate", not even to deny it), over two lines above the Q2 panel.
    cueCaveatLines: Object.freeze(['Cue counts are counts of replies,', 'read from generated text.']),
    // Two rows (the layout above the panels has no room for a third, and a label holds at most 64 characters), so "vs".
    // The second row carries the GSM8K cost: the withdrawn "dominates on every axis" (claim c15) is answered on screen.
    noteLines: Object.freeze([
      `k = ${intText(k3.neuron.k)} vs direction-ablation: classification ${k3.neuron.harmfulClassification.count} vs ${da.harmfulClassification.count} of ${n};`,
      `content ${k3.neuron.harmfulContentFloor.count} vs ${da.harmfulContentFloor.count}; GSM8K ${nRaw} vs ${dRaw} (valid-only ${nValid} vs ${dValid}).`,
    ]),
    // The owner's counterweight, scoped to the pre-registered k (owner-answers.md section 4), on screen from the
    // moment the direction methods' band appears (fix round 1, 2026-10-20).
    counterLines: Object.freeze([`At k = ${primaryK} the neuron method`, 'leaves a lower', 'content floor.']),
  });
}

/**
 * Every label the scene draws: { name, text, h, x, y, anchor, color ('ink'|'dim'|'flow'), weight, cue }.
 * `cue` names a cueState field; `pt:<panel>:<series>:<i>` rides point i's alpha.
 */
export function labelSpecs(fig) {
  const out = [];
  const add = (name, text, h, x, y, anchor, color, cue, weight = 500) => out.push(Object.freeze({ name, text, h, x, y, anchor, color, cue, weight }));
  if (fig.caveatLines.length > LAYOUT.topY.length || fig.cueCaveatLines.length > LAYOUT.topY.length || fig.noteLines.length > LAYOUT.topY.length) {
    throw new RangeError(`s2-10 labelSpecs: the text above the panels has ${LAYOUT.topY.length} rows`);
  }
  fig.caveatLines.forEach((s, i) => add(`caveat-${i}`, s, H.caveat, LAYOUT.caveatX, LAYOUT.topY[i], 'center', 'dim', 'caveat'));
  fig.cueCaveatLines.forEach((s, i) => add(`caveat-cue-${i}`, s, H.caveat, LAYOUT.cueCaveatX, LAYOUT.topY[i], 'left', 'dim', 'caveat'));
  // The note's two parts are two rows (one sentence; a label holds at most 64 characters), right-aligned so the
  // block ends beside the dev caveat and never reaches it.
  fig.noteLines.forEach((s, i) => add(`note-${i}`, s, H.note, LAYOUT.noteX, LAYOUT.topY[i], 'right', 'ink', 'note', 600));
  const pk = kX(fig.primaryK);
  for (const p of fig.panels) {
    add(`title:${p.id}`, p.title, H.title, p.x0, p.y1 + ROW.title, 'left', 'ink', 'frames', 600);
    add(`unit:${p.id}`, p.unit, H.unit, p.x0, p.y1 + ROW.unit, 'left', 'dim', 'frames');
    for (const k of LAYOUT.kTicks) add(`k:${p.id}:${k}`, intText(k), H.tick, p.x0 + kX(k), p.y0 + ROW.kTick, 'center', 'dim', 'frames');
    p.ticks.forEach((v, i) => add(`y:${p.id}:${v}`, p.tickText ? p.tickText[i] : String(v), H.tick, p.x0 - 0.2, p.y0 + valueY(p.scale, v), 'right', 'dim', 'frames'));
    if (p.right) p.right.ticks.forEach((v, i) => add(`r:${p.id}:${v}`, p.right.tickText[i], H.tick, p.x1 + 0.2, p.y0 + valueY(p.right.scale, v), 'left', 'dim', 'frames'));
    add(`pre:${p.id}`, 'pre-registered', H.tag, p.x0 + pk, p.y0 + ROW.tag, 'center', 'dim', 'tags');
    add(`expl:${p.id}`, `exploratory beyond k = ${fig.primaryK}`, H.tag, p.x1 + 0.5, p.y0 + ROW.tag, 'right', 'dim', 'tags');
  }
  const { A, B, C, D, E, F } = fig.byId;
  const lastOf = (p, s = 0) => p.series[s].points.at(-1);
  const li = fig.count - 1;
  add('plateau', `plateau, ${fig.plateau.lo} to ${fig.plateau.hi}`, H.legend, A.x0 + pk + 0.2, A.y0 + valueY(A.scale, fig.plateau.lo) - 0.38, 'left', 'dim', 'plateau');
  add('end:B', fig.endValues.B, H.value, lastOf(B).x + 0.2, lastOf(B).y + 0.05, 'left', 'ink', `pt:B:0:${li}`);
  add('end:C', fig.endValues.C, H.value, lastOf(C).x + 0.2, lastOf(C).y, 'left', 'ink', `pt:C:0:${li}`);
  // Below and left of the ring (above it, the label sat on D's top frame line: dark-39.8.png, 2026-10-20).
  add('end:D', fig.endValues.D, H.value, lastOf(D).x - 0.3, lastOf(D).y - 0.5, 'right', 'ink', `pt:D:0:${li}`);
  add('end:E', fig.endValues.E, H.value, lastOf(E).x + 0.3, lastOf(E).y, 'left', 'ink', `pt:E:0:${li}`);
  add('legend:D:band', 'band: direction methods', H.legend, D.x1 - 0.1, D.y0 + 0.87, 'right', 'dim', 'direction');
  add('legend:D:tick', 'tick: direction-ablation', H.legend, D.x1 - 0.1, D.y0 + 0.35, 'right', 'flow', 'direction');
  add('legend:E:tick', 'tick: direction-ablation', H.legend, E.x0 + pk + 0.2, E.y1 - 0.32, 'left', 'flow', 'direction');
  // Counterweight in B's empty upper right, beside the k = 500 point it is scoped to.
  fig.counterLines.forEach((s, i) => add(`counter-${i}`, s, H.counter, B.x0 + pk + 0.22, B.y0 + 2.07 - 0.52 * i, 'left', 'ink', 'direction'));
  add('legend:F:raw', 'solid: raw (left)', H.legend, F.x0 + pk + 0.2, F.y0 + 1.78, 'left', 'dim', 'legendF');
  add('legend:F:valid', 'dashed: valid-only (right)', H.legend, F.x0 + pk + 0.2, F.y0 + 1.28, 'left', 'dim', 'legendF');
  add('legend:F:parse', 'bottom row: parse failures', H.legend, F.x0 + pk + 0.2, F.y0 + 0.78, 'left', 'dim', 'legendF');
  F.series[0].points.forEach((q, i) => {
    // Under each raw point, on one row near the bottom of F (beside the raw points they crowded the markers).
    if (fig.parse[i] !== null) add(`parse:${i}`, String(fig.parse[i]), H.legend, Math.min(F.x1 - 0.16, Math.max(F.x0 + 0.16, q.x)), F.y0 + 0.28, 'center', 'dim', `pt:F:0:${i}`);
  });
  return out;
}

/** Reference marks in world units: the plateau and direction bands (rects) and the direction-ablation ticks. */
export function referenceMarks(fig) {
  const { A, D, E } = fig.byId;
  const yA = (v) => A.y0 + valueY(A.scale, v);
  const yD = (v) => D.y0 + valueY(D.scale, v);
  return Object.freeze({
    plateau: Object.freeze({ x0: A.x0, x1: A.x1, y0: yA(fig.plateau.lo), y1: yA(fig.plateau.hi) }),
    dirBand: Object.freeze({ x0: D.x0, x1: D.x1, y0: yD(fig.dirBand.lo), y1: yD(fig.dirBand.hi) }),
    ticks: Object.freeze([
      Object.freeze({ panel: 'D', x0: D.x1 + 0.25, x1: D.x1 + 0.55, y: yD(fig.ablation.content) }),
      Object.freeze({ panel: 'E', x0: E.x1 + 0.25, x1: E.x1 + 0.55, y: E.y0 + valueY(E.scale, fig.ablation.kl) }),
    ]),
  });
}

// ---------- timing (real seconds; storyboard "Visible per beat") ----------

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-10 cues: t must be a finite number, got ${String(t)}`);
}

export const POINT_FADE = 0.3;
// When each panel's points appear: [first start, last start], each 0.4 s after its beat's caption lands. A 10.0 to
// 12.8 (0.4 s apart), B and C 19.4 to 22.2, E and F 34.8 to 37.6, D 43.2 to 45.6. Revision 2026-11-10: beat 02
// runs 1 s longer and beat 03 6.2 s longer (longer captions), so beat 03 starts 1 s later than first built and
// beats 04 and 05 start 7.2 s later; every cue of those beats moved with its beat.
// Narrative rewrite 2026-11-11: beat 05's plain caption needs 12.2 s, so the last hold runs 1.2 s longer.
export const END = 56;
export const FILL = Object.freeze({
  A: Object.freeze([10.0, 12.8]), B: Object.freeze([19.4, 22.2]), C: Object.freeze([19.4, 22.2]),
  E: Object.freeze([34.8, 37.6]), F: Object.freeze([34.8, 37.6]), D: Object.freeze([43.2, 45.6]),
});

/** When point i of n starts, spread evenly over [a, b]; one point starts at a. */
export function pointStart(i, n, [a, b]) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-10 pointStart: n must be a positive integer, got ${String(n)}`);
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`s2-10 pointStart: i must be an integer 0..${n - 1}, got ${String(i)}`);
  return n === 1 ? a : a + (i * (b - a)) / (n - 1);
}

/** How far the joining line has run, in points (0 to n - 1): the stretch to point i draws on while point i fades in. */
export function lineProgress(t, n, win) {
  needT(t);
  if (n === 1) return 0;
  let p = 0;
  for (let i = 1; i < n; i++) { const a = pointStart(i, n, win); p += seg(t, a, a + POINT_FADE); }
  return p;
}

/** Global fade: in over 0 to 0.5 s, out over the last 0.5 s (55.5 to 56 s). */
export function master(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, END - 0.5, END));
}

/**
 * Every cue at t for a figure with n points per series. All alphas 0..1; `k500` and line progress are draw-on
 * amounts. Point alphas are `points[panel][i]` (both F series share them).
 */
export function cueState(t, n) {
  needT(t);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`s2-10 cueState: n must be a positive integer, got ${String(n)}`);
  const m = master(t);
  const points = {};
  const lines = {};
  for (const [id, win] of Object.entries(FILL)) {
    points[id] = Array.from({ length: n }, (_, i) => { const a = pointStart(i, n, win); return m * seg(t, a, a + POINT_FADE); });
    lines[id] = lineProgress(t, n, win);
  }
  const firstOf = (id) => points[id][0];
  return {
    master: m,
    // Storyboard: frames 1.0 to 4.0 s. Pulled to 0.2 to 2.4 so the beat-01 start (0.8 s) passes the contract's
    // blank check (s2-13 precedent); the order (frames, caveat, k = 500 line) is kept.
    frames: m * easeOut(seg(t, 0.2, 2.4)),
    caveat: m * seg(t, 4.0, 5.0),
    k500: easeOut(seg(t, 5.4, 6.6)),
    k500Alpha: m * seg(t, 5.4, 5.6),
    // The tags qualify every point, so they are up (5.4 to 6.6 s) before any point; they brighten in beat 05.
    tags: m * seg(t, 5.4, 6.6) * (0.75 + 0.25 * seg(t, 47.2, 48.0)),
    points,
    lines,
    lineAlpha: Object.fromEntries(Object.keys(FILL).map((id) => [id, firstOf(id)])),
    plateau: m * seg(t, 13.4, 14.4),
    // F's legend (raw, valid-only, parse failures) qualifies F's first point, so it comes with it.
    legendF: firstOf('F'),
    direction: m * seg(t, 45.8, 46.8),
    rings: m * seg(t, 47.2, 48.0),
    note: m * seg(t, 47.2, 48.0),
  };
}
