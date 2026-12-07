// s2-10 framing: what the runner's camera shows at 1280x720, for the unit tests and camera tuning. Not imported
// by scene.js. Pure functions; no data values.
//
// Constants and where they come from (2026-10-20):
// - fov 38 and viewOffset 0.09: core/runner.js CAMERA_FOV and VIEW_OFFSET (the picture is shifted up by 9% of the
//   height, so the frame shows world y from target - 1.18 half to target + 0.82 half).
// - captionZone 0.28: the brief's caption zone, bottom 28%. At 1280x720 the two-line caption block's beat tag sits
//   at 27.9% from the bottom (shots-at/10-frontier/dark-34.5.png); the caption block is a fixed pixel size, so
//   at 1920x1080 the same tag sits at 18.6%. 1280x720 is the stricter case and the one tested.
// - tag: about 10 px per character plus padding, 12 px tall, measured from the same shots ("02 · PLATEAU" 118 px).
// - glyph 44 / 72: core/labels.js draws a 44 px font on a 72 px canvas, so a label's glyphs are 0.61 of its height.
// - caption lines (revision 2026-11-10): the caption wraps at about 59 characters at 1280x720, and each extra line
//   lifts the beat tag by one line, 42 px (5.85% of the height). Measured on the 2026-11-10 shoots: tag centre 477 px
//   from the top under three lines, 519 px under two. The caption zone grows by the same amount. Beats 03 and 05
//   have three-line captions (the revision brief's final text), so their framings are checked against the higher tag.
export const FRAME = Object.freeze({
  fov: 38, viewOffset: 0.09, aspect: 16 / 9, heightPx: 720, captionZone: 0.28, glyph: 44 / 72,
  tag: Object.freeze({ centre: 0.279, halfHeightPx: 9, pxPerChar: 10, padPx: 16 }),
  linePx: 42, baseLines: 2, charsPerLine: 59,
});

/** Caption lines at 1280x720 for a caption's text (markup removed): two up to 118 characters, then one per 59. */
export function captionLines(caption) {
  if (typeof caption !== 'string' || caption.length === 0) throw new TypeError('s2-10 captionLines: a caption string is required');
  const n = caption.replace(/<[^>]+>/g, '').length;
  return Math.max(FRAME.baseLines, Math.ceil(n / FRAME.charsPerLine));
}

/** How far (as a fraction of the height) the tag and the caption zone sit above their two-line places. */
function lift(lines) {
  if (!Number.isInteger(lines) || lines < 1 || lines > 4) throw new RangeError(`s2-10 framing: caption lines must be an integer 1..4, got ${String(lines)}`);
  return ((lines - FRAME.baseLines) * FRAME.linePx) / FRAME.heightPx;
}

/** The top of the caption zone in world units for a view rect and a caption of `lines` lines. */
export const zoneTop = (r, lines = FRAME.baseLines) => r.y0 + (FRAME.captionZone + lift(lines)) * 2 * r.half;

/** The world rectangle the camera shows, from a hermite camera value [px, py, pz, tx, ty, tz]. */
export function viewRect(v) {
  if (!Array.isArray(v) || v.length !== 6 || !v.every(Number.isFinite)) throw new TypeError('s2-10 viewRect: a camera value [px, py, pz, tx, ty, tz] is required');
  const dist = v[2] - v[5];
  if (!(dist > 0)) throw new RangeError(`s2-10 viewRect: the camera must be in front of the figure, got distance ${dist}`);
  const half = dist * Math.tan((FRAME.fov * Math.PI) / 360);
  const y0 = v[4] - half - FRAME.viewOffset * 2 * half;
  const hw = half * FRAME.aspect;
  return Object.freeze({ x0: v[3] - hw, x1: v[3] + hw, y0, y1: y0 + 2 * half, half, cx: v[3], zone: y0 + FRAME.captionZone * 2 * half });
}

/** World units per pixel at 1280x720 for a view rect. */
export const unitPerPx = (r) => (2 * r.half) / FRAME.heightPx;

/** A label's glyph height in pixels at 1280x720. */
export const glyphPx = (h, r) => (FRAME.glyph * h) / unitPerPx(r);

/** The beat tag's box in world units (centred, just above the caption text). */
export function tagBox(r, tag, lines = FRAME.baseLines) {
  const u = unitPerPx(r);
  const w = (String(tag).length * FRAME.tag.pxPerChar + FRAME.tag.padPx) * u;
  const cy = r.y0 + (FRAME.tag.centre + lift(lines)) * 2 * r.half;
  return Object.freeze({ x0: r.cx - w / 2, x1: r.cx + w / 2, y0: cy - FRAME.tag.halfHeightPx * u, y1: cy + FRAME.tag.halfHeightPx * u });
}

/** True when box b lies fully inside rect r. */
export const inside = (b, r) => b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1;

/** True when box b crosses one of r's edges (part in, part out). */
export const straddles = (b, r) => {
  const meets = b.x0 < r.x1 && b.x1 > r.x0 && b.y0 < r.y1 && b.y1 > r.y0;
  return meets && !inside(b, r);
};

/** Each beat's subject panels (null: all six). Storyboard camera intents: 02 panel A, 03 B and C, 04 E and F. */
export const SUBJECTS = Object.freeze([null, Object.freeze(['A']), Object.freeze(['B', 'C']), Object.freeze(['E', 'F']), null]);

/**
 * Beats whose beat tag must sit clear of every panel, including its k tick and tag rows (TAG_ROWS below the frame).
 * Beat 03 is the one push-in onto the top row; there the empty bottom row necessarily sits under the caption block,
 * and the camera is placed so the tag lands on panel F's empty body, right of its y tick labels (2026-11-10).
 * (Fix round 1, 2026-10-20: at the old beat 02 hold the tag sat on panel E's frame line.)
 */
export const TAG_CLEAR = Object.freeze([true, true, false, true, true]);
export const TAG_ROWS = 1.18; // the k tag row: ROW.tag 0.96 below the frame plus half its 0.44 height (cues.js)

/** The panel a label belongs to ('A'..'F'), or null for the caveat, note and other figure-wide labels. */
export function panelOf(name) {
  const m = /^(?:title|unit|k|y|r|pre|expl|end|legend):([A-F])\b/.exec(name);
  if (m) return m[1];
  if (/^parse:/.test(name)) return 'F';
  if (name === 'plateau') return 'A';
  if (/^counter-/.test(name)) return 'B';
  return null;
}

/** A label's alpha in a cue state (labelSpecs cue names; `pt:X:s:i` rides point i of panel X). */
export function alphaOf(spec, s) {
  const m = /^pt:([A-F]):\d+:(\d+)$/.exec(spec.cue);
  return m ? s.points[m[1]][Number(m[2])] : s[spec.cue];
}

/**
 * Everything wrong with one frame: subject panels and their labels out of frame or in the caption zone, figure-wide
 * labels (caveat, note, counterweight) out of frame, a lit label cut by a frame edge or under the beat tag, and lit
 * labels above the caption zone smaller than minGlyphPx. `margin` (world units) keeps needed items clear of the edges
 * and the zone, for the runner's camera sway (amplitude 0.25 of its base, chart frame). Returns strings (empty when
 * the frame is clean). `lines` is the beat's caption line count (captionLines); more lines lift the tag and the zone.
 */
export function frameFindings({ specs, boxOf, panels, state, beat, tag, v, minGlyphPx, margin = 0.12, lines = FRAME.baseLines }) {
  const r = viewRect(v);
  const rin = { x0: r.x0 + margin, x1: r.x1 - margin, y0: r.y0 + margin, y1: r.y1 - margin };
  const zone = zoneTop(r, lines) + margin;
  const tb = tagBox(r, tag, lines);
  const subj = SUBJECTS[beat] || panels.map((p) => p.id);
  const out = [];
  for (const p of panels) {
    const below = p.y0 - TAG_ROWS;
    if (TAG_CLEAR[beat] && tb.x0 < p.x1 && tb.x1 > p.x0 && tb.y0 < p.y1 && tb.y1 > below) out.push(`panel ${p.id} under the beat tag`);
    if (!subj.includes(p.id)) continue;
    const pr = { x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1 };
    if (!inside(pr, rin) || pr.y0 <= zone) out.push(`panel ${p.id} not fully in frame above the caption zone`);
  }
  for (const sp of specs) {
    if (!(alphaOf(sp, state) > 0.05)) continue;
    const b = boxOf(sp);
    const pid = panelOf(sp.name);
    const needed = pid ? subj.includes(pid) : true;
    if (needed && (!inside(b, rin) || b.y0 <= zone)) out.push(`${sp.name} not in frame above the caption zone`);
    if (straddles(b, r)) out.push(`${sp.name} cut by the frame edge`);
    if (b.x0 < tb.x1 && b.x1 > tb.x0 && b.y0 < tb.y1 && b.y1 > tb.y0) out.push(`${sp.name} under the beat tag`);
    if (inside(b, r) && b.y0 > zoneTop(r, lines) && glyphPx(sp.h, r) < minGlyphPx) out.push(`${sp.name} glyph ${glyphPx(sp.h, r).toFixed(1)} px`);
  }
  return out;
}
