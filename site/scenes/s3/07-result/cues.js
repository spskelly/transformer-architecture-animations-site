// s3-07 cues: layout data and every time-shaped value, as pure functions of t in real seconds. No clocks, no
// randomness, no state between calls; t is checked at the top of every cue. No number from the data module
// appears here (those come from figure.js); this file holds positions and times only.
import { seg, easeOut } from 'core';

const freeze = (o) => Object.freeze(o);

/** Positions in world units, chart frame F (camera [0, 3, 23]). Label heights are tuned for 1280x720. */
export const LAYOUT = freeze({
  // measured at 1280x720 on frame F: about 45.6 px per unit, frame top near y = 9.4, caption zone top near y = -1.9.
  caveatX: -11.4,
  caveatY: freeze([8.6, 8.0]),
  card: freeze({ origin: freeze([3.6, 9.0]), width: 6.4 }),
  left: freeze({
    x0: -11.4,                // the zero of the written-byte axis
    full: 11.4,               // 100% ends at x = 0
    titleY: 6.75,
    rowY: freeze({ copy: 5.15, nn: 3.35, model: 1.55 }),
    axisY: 0.25,
    ticks: freeze([0, 25, 50, 75, 100]),
  }),
  right: freeze({
    x0: 3.6,                  // the zero of both right-hand groups
    full: 5.6,                // 100% ends at x = 9.2
    exactTitleY: 6.35,
    keptTitleY: 2.9,
    rowY: freeze({ exactModel: 5.1, exactCopy: 3.8, keptModel: 1.65 }),
    noteY: 0.95,
    axisY: 0.25,
    ticks: freeze([0, 50, 100]),
  }),
  labelDY: 0.62,              // a row's name sits this far above its bar
  barThickness: 0.44,
  zeroCapWidth: 0.07,         // the end cap of a zero-length bar, centred on the zero line (about 3 px)
  endGap: 0.18,               // gap between a bar's tip and its value
  h: freeze({ caveat: 0.5, card: 0.48, title: 0.6, name: 0.54, value: 0.62, tag: 0.48, tick: 0.48 }),
});

/** Row keys, and which panel each belongs to. */
export const ROW_KEYS = freeze(['copy', 'nn', 'model', 'exactModel', 'exactCopy', 'keptModel']);

/** Per row: when its name fades in, and the window its bar grows in. The value fades in as the bar stops. */
export const ROW_TIMES = freeze({
  copy: freeze({ name: 8.0, bar: freeze([8.4, 8.9]) }),             // beat 02: a zero-length bar, drawn at zero
  nn: freeze({ name: 9.8, bar: freeze([10.2, 11.2]) }),
  model: freeze({ name: 16.3, bar: freeze([16.7, 18.6]) }),         // beat 03
  exactModel: freeze({ name: 23.5, bar: freeze([23.9, 25.0]) }),    // beat 04
  exactCopy: freeze({ name: 25.0, bar: freeze([25.3, 25.9]) }),
  keptModel: freeze({ name: 30.6, bar: freeze([31.0, 32.4]) }),     // beat 05
});

const DURATION = 40;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s3-07 cues: t must be a finite number, got ${String(t)}`);
}
function needRow(key) {
  if (typeof key !== 'string' || !Object.hasOwn(ROW_TIMES, key)) throw new TypeError(`s3-07 cues: unknown row ${String(key)}`);
}
function needPanel(p) {
  if (p !== 'left' && p !== 'right') throw new TypeError(`s3-07 cues: panel must be 'left' or 'right', got ${String(p)}`);
}

/** Scene fade: in over 0 to 0.5 s, out over 39.5 to 40 s. */
export function fade(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, DURATION - 0.5, DURATION));
}

/** Caveat lines and the left panel title: full by 0.8 s, so the first beat start is not a blank frame. */
export function headerAlpha(t) {
  needT(t);
  return easeOut(seg(t, 0, 0.8));
}

/** Axis, ticks and title: the empty left axis in beat 01 (0.6 to 1.8 s); the right one with beat 04 (23.2 to 24.0 s). */
export function axisAlpha(t, panel) {
  needT(t);
  needPanel(panel);
  return panel === 'left' ? easeOut(seg(t, 0.6, 1.8)) : easeOut(seg(t, 23.2, 24.0));
}

/** The count readout card: 2.4 to 3.4 s. */
export function cardAlpha(t) {
  needT(t);
  return easeOut(seg(t, 2.4, 3.4));
}

/** Row name fade-in, 0.6 s from its start time. */
export function rowAlpha(t, key) {
  needT(t);
  needRow(key);
  const a = ROW_TIMES[key].name;
  return easeOut(seg(t, a, a + 0.6));
}

/** Linear 0..1 bar progress (createBar applies easeIO). */
export function barProgress(t, key) {
  needT(t);
  needRow(key);
  const [a, b] = ROW_TIMES[key].bar;
  return seg(t, a, b);
}

/** A bar's value fades in over 0.5 s once the bar stops. */
export function valueAlpha(t, key) {
  needT(t);
  needRow(key);
  const b = ROW_TIMES[key].bar[1];
  return easeOut(seg(t, b, b + 0.5));
}

/** The "by definition" tag beside the copy-input zero: 9.0 to 9.6 s. */
export function tagAlpha(t) {
  needT(t);
  return easeOut(seg(t, 9.0, 9.6));
}

/** Right-hand group titles: exact match with beat 04, unchanged bytes with beat 05. */
export function groupAlpha(t, group) {
  needT(t);
  if (group !== 'exact' && group !== 'kept') throw new TypeError(`s3-07 cues: group must be 'exact' or 'kept', got ${String(group)}`);
  const a = group === 'exact' ? 23.2 : 30.2;
  return easeOut(seg(t, a, a + 0.6));
}

/** The muted copy-input note under the unchanged-byte bar: 32.8 to 33.6 s. */
export function noteAlpha(t) {
  needT(t);
  return easeOut(seg(t, 32.8, 33.6));
}
