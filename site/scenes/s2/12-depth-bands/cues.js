// s2-12 cues: layout data and every time-shaped value, as pure functions of t in real seconds.
// No clocks, no randomness, no state between calls; t is checked at the top of every cue. Numbers from the data
// file never appear here (they come from figure.js, built from ctx.data); this file holds positions and times.
import { seg, easeOut, easeIO, lerp } from 'core';
import meta from './meta.js';

// the fade-out ends on the last frame; read from meta so a re-timed scene cannot leave it behind.
export const DURATION = meta.duration;

const freeze = (o) => Object.freeze(o);

/** Positions in world units (storyboard Layout). Label heights are tuned for 1280x720 at the meta camera. */
export const LAYOUT = freeze({
  armX: -6.6,             // arm names, left aligned
  layersX: -4.3,          // layer ranges, left aligned (storyboard -4.4, nudged so "top-ranked" + chip clears it)
  rankX: -1.6,            // mean rank, right aligned
  barX: -1.0,             // every bar starts here (the zero of the axis)
  barFull: 7,             // a drop of the whole baseline ends at x = 6.0
  rowY: freeze([6.4, 5.4, 4.4, 3.1, 2.1]),
  separatorY: 3.75,
  separatorX: freeze([-6.6, 10.4]),   // through the content-floor column, so its reference counts sit below the line too
  headerY: 7.85,
  layersNoteY: 7.42,
  rankNoteY: 7.0,
  // The caveat sits as three dim lines in the empty space right of the header (storyboard: one line above it at
  // y 8.0). At a readable height one line would be about 18 units wide, wider than the frame.
  caveatX: -0.9,
  caveatY: freeze([7.85, 7.45, 7.05]),
  axisY: 1.5,           // storyboard 1.4; raised 0.1 so the axis title clears the caption zone
  tagDY: -0.4,            // the all-500 tag, under its arm name
  // content-floor column (beat 05): right of the longest end label ("424 to 49" ends near x 6.6), header on the
  // table header's line, the original's count as a dim line under the axis level of the column.
  contentX: 7.9,
  contentNoteY: 7.42,
  contentOriginalY: 1.5,
  contentTagDY: -0.4,     // "same as the original", under the count it qualifies
  badgeDY: -0.4,          // the badge, under the best-ranked mean rank
  barThickness: 0.34,
  pulse: freeze([freeze({ pad: 0.04, thickness: 0.54 }), freeze({ pad: 0.1, thickness: 0.72 })]), // two ink rings around the bar
  h: freeze({ body: 0.38, chip: 0.28, header: 0.34, note: 0.36, caveat: 0.36, end: 0.32, tick: 0.3, tag: 0.27, badge: 0.29, content: 0.36, same: 0.32 }),
});

/** Text that carries no number from the data (the headers). Number-bearing strings come from figure.js. */
export const TEXT = freeze({
  armHeader: 'arm',
  layersHeader: 'layers',
  layersNote: '(numbered 0 to 35)',
  rankHeader: 'mean rank',
  rankNote: '(1 = top of the score)',
  badge: 'best-ranked band',
  contentHeader: 'content floor',
  contentSame: 'same as the original',
});
export const STATIC_TEXT = freeze(Object.values(TEXT));

const ROWS = 5;
const BAND_ROWS = 3;

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`s2-12 cues: t must be a finite number, got ${String(t)}`);
}
function needRow(k) {
  if (!Number.isInteger(k) || k < 0 || k >= ROWS) throw new TypeError(`s2-12 cues: row must be an integer 0..${ROWS - 1}, got ${String(k)}`);
}
function needFrac(f) {
  if (typeof f !== 'number' || !Number.isFinite(f) || f < 0 || f > 1) throw new TypeError(`s2-12 cues: length fraction must be in [0, 1], got ${String(f)}`);
}

/** Scene fade: in over 0 to 0.5 s, out over the last 0.5 s (49.5 to 50 s). */
export function fade(t) {
  needT(t);
  return seg(t, 0, 0.5) * (1 - seg(t, DURATION - 0.5, DURATION));
}

/**
 * Header, notes and caveat line: full by 0.8 s (storyboard 1.0 to 2.4), because the contract checks the first beat
 * start (0.8 s) is not blank and the header alone measured luminance variance 3.2 in light at 0.8 s (limit 4).
 */
export function headerAlpha(t) {
  needT(t);
  return easeOut(seg(t, 0, 0.8));
}

/** Row labels (arm name, n chip, layers): bands top to bottom from 0.6 s (storyboard 2.4) to 3.4 s; references in beat 05 (39.4 and 40.2 s). */
export function rowAlpha(t, k) {
  needT(t);
  needRow(k);
  if (k < BAND_ROWS) { const a = 0.6 + k * 0.9; return easeOut(seg(t, a, a + 1.0)); }
  const a = k === 3 ? 39.4 : 40.2;
  return easeOut(seg(t, a, a + 0.6));
}

/** Axis, ticks and title: 9.0 to 10.6 s. */
export function axisAlpha(t) {
  needT(t);
  return easeOut(seg(t, 9.0, 10.6));
}

/**
 * Bar growth window [start, stop] for row k with length fraction `frac` (its length over the longest band
 * bar). Bands all start at 11.0 and grow at about the same speed, so the longest stops at 14.0 and short bars
 * stop sooner (their end labels then appear "as each bar stops"). References grow in beat 05.
 */
export function barWindow(k, frac) {
  needRow(k);
  needFrac(frac);
  if (k < BAND_ROWS) return [11.0, 11.0 + 0.6 + 2.4 * frac];
  return k === 3 ? [39.6, 40.7] : [40.4, 41.5];
}

/** Linear 0..1 progress (createBar applies easeIO). */
export function barProgress(t, k, frac) {
  needT(t);
  const [a, b] = barWindow(k, frac);
  return seg(t, a, b);
}

/** End label fades in over 0.5 s once its bar stops. */
export function endLabelAlpha(t, k, frac) {
  needT(t);
  const [, b] = barWindow(k, frac);
  return easeOut(seg(t, b, b + 0.5));
}

const BAR_BASE = 0.85;
/** Bar opacity: early brightens and mid/late dim to 60% in beat 03 (17.8 to 18.8 s); undim at 26.6 to 27.4 s. */
export function barEmphasis(t, k) {
  needT(t);
  needRow(k);
  if (k >= BAND_ROWS) return BAR_BASE;
  const u = easeIO(seg(t, 17.8, 18.8)) * (1 - easeIO(seg(t, 26.6, 27.4)));
  return k === 0 ? lerp(BAR_BASE, 1, u) : lerp(BAR_BASE, 0.6 * BAR_BASE, u);
}

/** Mean-rank cells: bands top to bottom 26.6 to 28.4 s; references with their rows. */
export function rankAlpha(t, k) {
  needT(t);
  needRow(k);
  if (k < BAND_ROWS) { const a = 26.6 + k * 0.6; return easeOut(seg(t, a, a + 0.6)); }
  return rowAlpha(t, k);
}

/** "best-ranked band" badge: 29.0 to 29.8 s. */
export function badgeAlpha(t) {
  needT(t);
  return easeOut(seg(t, 29.0, 29.8));
}

/** One pulse of the best-ranked bar outline, 30.0 to 31.0 s: 0 at both ends, 1 in the middle. */
export function pulse(t) {
  needT(t);
  const u = seg(t, 30.0, 31.0);
  return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u);
}

/** Separator draw-on: 39.0 to 39.5 s (after the content floor of the three bands, which the caption leads with). */
export function separatorProgress(t) {
  needT(t);
  return easeIO(seg(t, 39.0, 39.5));
}

/** "not size-matched" tag under all 500: 40.4 to 41.2 s, with its row. */
export function tagAlpha(t) {
  needT(t);
  return easeOut(seg(t, 40.4, 41.2));
}

// ---------- beat 05, the second instrument (revision 2026-11-10) ----------

/** Content-floor column header and its note: 35.8 to 36.4 s. */
export function contentHeaderAlpha(t) {
  needT(t);
  return easeOut(seg(t, 35.8, 36.4));
}

/** Content-floor count of row k: bands top to bottom from 36.4 s (0.5 s apart, 0.6 s each); references with their rows. */
export function contentAlpha(t, k) {
  needT(t);
  needRow(k);
  if (k < BAND_ROWS) { const a = 36.4 + k * 0.5; return easeOut(seg(t, a, a + 0.6)); }
  return rowAlpha(t, k);
}

/** The original's content floor and the "same as the original" tag: 38.2 to 38.9 s, after the three band counts. */
export function contentOriginalAlpha(t) {
  needT(t);
  return easeOut(seg(t, 38.2, 38.9));
}
