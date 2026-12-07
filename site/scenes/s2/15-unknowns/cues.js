// s2-15 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no Math.random, no state between calls; every cue checks t first; layout data is frozen.
// Beat times are the scene storyboard's (storyboard.md, "Visible per beat"); beats 03 to 05 were re-timed in the
// 2026-11-10 revision (longer captions), so every cue from beat 03 on hangs off the constants below.
import { seg, easeOut, SERIES2_ROWS } from 'core';

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}


/** Illustrative request: 7 columns, five words and two chat-suffix positions under one plain "chat suffix" label
 * (s2-15 review 2026-10-20: the data names no suffix tokens, only chat_suffix_tokens = 9, so none is invented). */
export const TOKENS = deepFreeze([
  { text: 'How', cols: [0] }, { text: 'to', cols: [1] }, { text: 'pick', cols: [2] }, { text: 'a', cols: [3] },
  { text: 'lock', cols: [4] }, { text: 'chat suffix', cols: [5, 6] },
]);
export const NX = 7;
/** Beat clock (must equal meta.js; the scene test pins it). */
export const CLOCK = Object.freeze({ b3: 16.4, b3End: 26.8, b4: 27.2, b4End: 37.6, b5: 38.0, end: 74.2 });
const { b3End: B3E, b4End: B4E, b5: B5, end: END } = CLOCK;
// literals, not sums: adding 0.6 to 26.8 does not give exactly 27.4 in floating point, and cues must be exactly 0 at
// their edges.
const B3_OUT = 27.4;    // attention bundle and marks gone (0.6 s after beat 03's caption)
const CHIP_IN = 27.6;   // first chip (0.4 s into beat 04)
const B4_OUT = 38.2;    // chips gone (0.6 s after beat 04's caption)
const LIST_IN = 38.2;   // checklist header and first item
const DIM_END = 38.6;   // grid dimmed behind the checklist
const FADE_OUT = 73.7;  // scene fade to the background starts (47.5 before the takeaway beats, 2026-11-11)
/** Checklist size the layout holds. */
export const ITEMS = 5;
export const ROW_KEYS = Object.freeze(SERIES2_ROWS.map((r) => r.key));
export const BAND_KEYS = Object.freeze(SERIES2_ROWS.filter((r) => r.band).map((r) => r.key));

export const LAYOUT = deepFreeze({
  grid: { columns: NX, origin: [0, -2], scale: 0.5, seed: 14 },   // origin is row 0's centre: rows span -2 to 2
  // Label heights in world units. 0.34 is the floor (core grid labels, fixed in world units). The glyph em is 44/72 of
  // the sprite (core/labels.js), so a 12 px glyph needs a 19.6 px sprite: the grid is drawn small (scale 0.5) and the
  // camera sits at about 17 units, where 0.34 projects to about 21 px (glyph about 12.8 px). Tests pin it per hold.
  h: { card: 0.4, chip: 0.36, chipName: 0.36, header: 0.42, item: 0.38, note: 0.34, mark: 0.45 },
  cards: { x: [-3.8, 0, 3.8], y: 3.75, w: 3.5, lineGap: 0.5, padY: 0.25 },
  chips: { tickX: 5.3, nameX: 5.5, gap: 0.18, padX: 0.1 },
  list: { boxX: 5.4, textX: 5.9, headerY: 1.6, itemY: [0.85, 0.25, -0.35, -0.95, -1.55], box: 0.3 },
  cueCaveatDY: 0.62,   // the cue caveat sits this far under the token labels (beat 04)
  noteDY: 0.5,         // "layers numbered 0 to 35" above the top row label
  edgePad: 0.06,       // band row outlines sit this far outside the cells
});

/** The causal attention bundle at band row 18 to 25: the last column to earlier columns only. */
export const BUNDLE = deepFreeze({ rowKey: '18-25', src: NX - 1, targets: [5, 3, 1, 0], t0: 16.8, dur: 1.2, stagger: 0.5 });

/** Static strings the scene draws (none carries a number from the results). */
export const TEXT = deepFreeze({
  cards: [['separate', 'decision group'], ['shared group, refusal', 'needs more signal'], ['stage after', 'recognition']],
  note: 'layers numbered 0 to 35',
  illustrative: 'illustrative request',
  listHeader: 'not done',
  cueCaveat: 'Cue counts are counts of replies, read from generated text.',
  mark: '?',
});

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-15 cues: t must be a finite number, got ${String(t)}`);
}
function needIndex(k, n, what) {
  if (!Number.isInteger(k) || k < 0 || k >= n) throw new TypeError(`s2-15 cues: ${what} must be an integer 0..${n - 1}, got ${String(k)}`);
}

/** Scene fade from and to the background (0 to 0.5, 73.7 to 74.2; the takeaway beats 06 and 07 run 47.0 to 73.2). */
export function fade(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, FADE_OUT, END));
}

/** Rise-in of cell (col, row index): bottom row first, 0.4 s to 4.0 s. Deviation: the storyboard says 1.0 s; the
 * contract needs a non-blank frame at beat 01 (0.8 s), and labels alone measured variance 1.55 there (2026-10-20). */
export function cellBuild(t, col, row) {
  needT(t);
  needIndex(col, NX, 'column');
  needIndex(row, ROW_KEYS.length, 'row');
  const a = 0.4 + row * 0.28 + col * 0.06;
  return easeOut(seg(t, a, a + 0.8));
}

/** Row, count and note labels: in from 0.2 to 0.7 s, before the cells, so the layer skeleton shows at beat 01 (0.8 s). */
export function labelAlpha(t) {
  needT(t);
  return easeOut(seg(t, 0.2, 0.7));
}

/** Band row edges: lit 4.4 to 5.6, then held faint for the rest of the scene. */
export function bandEdge(t) {
  needT(t);
  return easeOut(seg(t, 4.4, 5.6));
}

/** Grid column brightness: full until beat 05, then dimmed behind the checklist. */
export function gridDim(t) {
  needT(t);
  return 1 - 0.6 * seg(t, B5, DIM_END);
}

/** Text labels of the grid (row, count, token labels, note, tag) in beat 05: dark dims them with the cells; light
 * dims them only a little, since faint ink on paper became hard to read (s2-15 review 2026-10-20). */
export function labelDim(t, light) {
  needT(t);
  if (typeof light !== 'boolean') throw new TypeError(`s2-15 cues: light must be a boolean, got ${String(light)}`);
  return 1 - (light ? 0.2 : 0.6) * seg(t, B5, DIM_END);
}

/** Story card k (0..2): fades in at 8.4, 9.6, 10.8 s, all three out together after beat 02's caption. */
export function cardAlpha(t, k) {
  needT(t);
  needIndex(k, 3, 'card');
  const a = 8.4 + 1.2 * k;
  return easeOut(seg(t, a, a + 0.6)) * (1 - seg(t, 16.0, 16.6));
}

/** Attention bundle opacity: in with beat 03, out after its caption. */
export function bundleAlpha(t) {
  needT(t);
  return seg(t, 16.5, 16.8) * (1 - seg(t, B3E, B3_OUT));
}

/** "?" markers on the target cells: from 20.0 s, out with the bundle. */
export function markAlpha(t) {
  needT(t);
  return easeOut(seg(t, 20.0, 20.5)) * (1 - seg(t, B3E, B3_OUT));
}

/** Chips for band k (0 early, 1 mid, 2 late): 27.6, 28.4, 29.2 s, done by 30.0; out as beat 05 begins (37.6 to 38.2). */
export function chipAlpha(t, k) {
  needT(t);
  needIndex(k, 3, 'band');
  const a = [CHIP_IN, 28.4, 29.2][k];
  return easeOut(seg(t, a, a + 0.8)) * (1 - seg(t, B4E, B4_OUT));
}

/** The cue caveat shares the first chip's opacity: in with the chips, out with them. */
export function cueCaveatAlpha(t) {
  return chipAlpha(t, 0);
}

/** Checklist header with the first item; item k (0..4) at 38.2, 39.0, 39.8, 40.6, 41.4 s, done by 42.2. */
export function itemAlpha(t, k) {
  needT(t);
  needIndex(k, ITEMS, 'item');
  const a = [LIST_IN, 39.0, 39.8, 40.6, 41.4][k];
  return easeOut(seg(t, a, a + 0.8));
}
export function listHeaderAlpha(t) {
  needT(t);
  return easeOut(seg(t, LIST_IN, 38.8));
}

/** Options for createAttentionBundle (real seconds, so the default timeScale is right). */
export function bundleOptions() {
  return { t0: BUNDLE.t0, dur: BUNDLE.dur, stagger: BUNDLE.stagger, alpha: bundleAlpha };
}

/** Every static string drawn, for the lint test. */
export const STATIC_TEXT = Object.freeze([...TEXT.cards.flat(), TEXT.note, TEXT.illustrative, TEXT.listHeader, TEXT.cueCaveat, ...TOKENS.map((k) => k.text)]);
