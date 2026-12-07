// Timing and layout cues for S1-01 (tokens become numbers). Pure functions of t, in real seconds as played.
// Kept apart from scene.js so the timing can be tested in Node without a canvas
// (tests/unit/s1-01-tokens-scene.test.mjs). Rules, as in the template:
//   - no clocks, no Math.random, no state kept between calls: the same t gives the same value;
//   - t is checked at the top of every cue, and per-index cues check the index;
//   - layout data is frozen.
// Storyboard: docs/storyboards/s1-01-tokens.md (beat times, layout, "Looks wrong if").
import { seg, easeIO, easeOut, clamp, lerp, gridLayout, CELL } from 'core';

const WHO = 's1-01 cues';

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
}
function needIndex(i, n, what) {
  if (!Number.isInteger(i) || i < 0 || i >= n) throw new RangeError(`${WHO}: ${what} must be an integer in 0..${n - 1}, got ${String(i)}`);
}

// ---------- layout data ----------

/** Word-level split, illustrative (a real subword tokenizer splits differently). "The" and "the" are different tokens. */
export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
/**
 * Token IDs. Illustrative, except 4821 for "cat", the context doc's example (not claimed to be the real ID).
 * All differ, and all fall in the upper half of the vocabulary so every lit row stays above the caption zone.
 */
export const IDS = Object.freeze([17850, 4821, 66172, 30915, 9254, 52340, 41006]);
export const EXAMPLE = 1;
/** "about 152,000": only decides where an ID's row sits on the slab; never shown as an exact count. */
export const VOCAB = 152000;
export const SENTENCE = TOKENS.join(' ');

const COLS = gridLayout({ columns: NX, rows: 1 });
/** Column centre of token i: the standard 7-column grid (x = -6.6 to 6.6). */
export const colX = (i) => COLS.colX(i);

/** Text glyphs in the mono font: height in world units; advance is about 0.6 em of the label canvas glyph. */
export const TEXT = Object.freeze({ h: 0.7, adv: 0.7 * 0.6 * (44 / 72), labelScale: 0.55 / 0.7 });
export const SENT_Y = 3.5;
/** Token chips: centre y, the beat 2 rise, box size, and where the text, ID and "(example ID)" sit. */
export const CHIP = Object.freeze({ y: 2.5, rise: 0.4, w: 1.8, h: 1.2, d: 0.14, textDy: 0.2, textDz: 0.09, idDy: -0.3, idH: 0.34, exDy: -0.86, exH: 0.27 });
/** A fetched strip settles this far below its chip, a little in front. */
export const STRIP = Object.freeze({ dy: -1.5, z: 0.35, rowSy: 0.35 });
/** Embedding table slab: centre, size (taller than wide), drawn row lines (illustrative density). */
export const SLAB = Object.freeze({ y: 0.5, z: -5, w: 10, h: 14, d: 0.3, lines: 240, groups: 3, top: 0.5 + 14 / 2 });
/** The standard grid's embedding row and token label row (scene 2 and 3 frame). */
export const EMB_Y = -5.5;
export const LABEL_Y = -6.45;
/** Faint outline rows above the embedding row: layers 1 to 9, the elided band, layer 36. */
export const UP = Object.freeze({ rows: 11, labels: Object.freeze({ 0: '1', 1: '2', 2: '3', 9: '…', 10: '36' }) });
export const DUST = Object.freeze({ count: 380, seed: 7, spread: Object.freeze([40, 26, 22]), z0: -16 });

/**
 * Glyph table for a token list joined by single spaces: one entry per character, with its token, its
 * place in the token (c of len) and in the sentence (s of sLen). Refuses empty tokens and whitespace.
 */
export function layoutGlyphs(tokens) {
  if (!Array.isArray(tokens)) throw new TypeError(`${WHO}: layoutGlyphs needs an array of tokens, got ${String(tokens)}`);
  for (const tok of tokens) {
    if (typeof tok !== 'string' || tok.length === 0 || /\s/.test(tok)) {
      throw new TypeError(`${WHO}: every token must be a non-empty string without spaces, got ${JSON.stringify(tok)}`);
    }
  }
  const chars = tokens.map((tok) => Array.from(tok));
  const sLen = chars.reduce((n, cs) => n + cs.length, 0) + Math.max(0, tokens.length - 1);
  const out = [];
  let s = 0;
  chars.forEach((cs, token) => {
    cs.forEach((ch, c) => out.push(Object.freeze({ ch, token, c, len: cs.length, s: s + c, sLen })));
    s += cs.length + 1;
  });
  return Object.freeze(out);
}
export const GLYPHS = layoutGlyphs(TOKENS);

/** The values an ID readout counts through: k strings from 0 up to the ID (k = 1: just the ID). */
export function idSteps(id, k) {
  if (!Number.isInteger(id) || id < 0) throw new TypeError(`${WHO}: idSteps id must be a non-negative integer, got ${String(id)}`);
  if (!Number.isInteger(k) || k < 1) throw new TypeError(`${WHO}: idSteps k must be a positive integer, got ${String(k)}`);
  if (k === 1) return Object.freeze([String(id)]);
  return Object.freeze(Array.from({ length: k }, (_, q) => String(Math.round(id * easeOut(q / (k - 1))))));
}
export const K_STEPS = 6;
export const ID_STEPS = Object.freeze(IDS.map((id) => idSteps(id, K_STEPS)));

/** y of the slab row for a token ID: ID 0 at the top edge, the last ID at the bottom. */
export function slabRowY(id) {
  if (!Number.isInteger(id) || id < 0 || id > VOCAB) throw new TypeError(`${WHO}: slabRowY id must be an integer in 0..${VOCAB}, got ${String(id)}`);
  return SLAB.top - (id / VOCAB) * SLAB.h;
}

const r3 = (x) => Math.round(x * 1000) / 1000;
/**
 * Lookup schedule per token: fly to the slab [fly0, fly1], the row lights at `light`, chip and strip come
 * back [ret0, ret1]. "cat" goes first (18.4 to 22.4), then the other six in a 0.3 s stagger (23.0 to 26.0).
 */
export const LOOKUPS = Object.freeze(TOKENS.map((_, i) => {
  if (i === EXAMPLE) return Object.freeze({ fly0: 18.4, fly1: 20.0, light: 20.0, ret0: 20.4, ret1: 22.4 });
  const k = i < EXAMPLE ? i : i - 1;
  const b = 23.0 + 0.3 * k;
  return Object.freeze({ fly0: r3(b), fly1: r3(b + 0.55), light: r3(b + 0.55), ret0: r3(b + 0.7), ret1: r3(b + 1.5) });
}));

/** Beat 4: when strip i lands on the embedding row. */
export function arrive(i) {
  needIndex(i, NX, 'token index');
  return r3(28.6 + 0.2 * i);
}
const descend0 = (i) => r3(27.2 + 0.2 * i);
const glyphDown = (i) => [r3(27.6 + 0.2 * i), r3(29.0 + 0.2 * i)];

const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const bump = (u) => Math.sin(Math.PI * u);

// ---------- beat 1: sentence, chips, IDs ----------

const typeAt = (s, sLen) => 0.8 + s * (1.6 / Math.max(1, sLen - 1));

/** Typing caret: follows the last typed glyph, blinks once typing is done, gone when the sentence splits. */
export function caret(t) {
  needT(t);
  const sLen = SENTENCE.length;
  const q = clamp((t - 0.8) / 1.6) * (sLen - 1);
  const blink = t < 2.5 ? 1 : clamp(0.5 + 2 * Math.cos(2 * Math.PI * 1.4 * (t - 2.5)));
  return {
    x: (q - (sLen - 1) / 2) * TEXT.adv + TEXT.adv * 0.62,
    y: SENT_Y,
    opacity: easeOut(seg(t, 0.5, 0.8)) * (1 - seg(t, 3.1, 3.5)) * blink,
  };
}

const rise = (t) => CHIP.rise * easeIO(seg(t, 9.0, 10.2));
const chipHomeY = (t) => CHIP.y + rise(t);
// Each chip docks in front of the slab at its own row, near its own column (squeezed onto the slab face),
// so the seven flights never cross each other (the 2026-10-20 first shots docked them all at the left edge
// and the staggered flights tangled over the cat chip).
const dock = (i) => [clamp(colX(i) * 0.75, -SLAB.w / 2 + 0.8, SLAB.w / 2 - 0.8), slabRowY(IDS[i]), SLAB.z + 0.7];

/**
 * Chip i: position, frame (outline and backing), text and ID opacity, and `lit` while docked at the slab.
 * Beat 2 dims the chips until each one's lookup; beat 4 fades the frame as its glyphs become token labels.
 */
export function chip(t, i) {
  needT(t);
  needIndex(i, NX, 'token index');
  const L = LOOKUPS[i];
  const home = [colX(i), chipHomeY(t), 0];
  let p = home;
  const u = easeIO(seg(t, L.fly0, L.fly1));
  const v = easeIO(seg(t, L.ret0, L.ret1));
  if (u > 0 && v < 1) {
    const D = dock(i);
    const w = v > 0 ? v : u;
    p = v > 0 ? lerp3(D, home, v) : lerp3(home, D, u);
    p[1] += 0.5 * bump(w);
    p[2] += 1.4 * bump(w);
  }
  const appear = easeOut(seg(t, 4.6, 5.6));
  const dimAmt = easeIO(seg(t, 9.0, 10.2)) * (1 - easeIO(seg(t, L.fly0 - 0.4, L.fly0)));
  const text = 1 - 0.45 * dimAmt;
  const out = easeIO(seg(t, 27.4 + 0.2 * i, 28.2 + 0.2 * i));
  p[1] += 0.035 * Math.sin(t * 1.3 + i * 0.9) * appear - 0.3 * out;
  const w0 = 5.5 + 0.07 * i;
  return {
    x: p[0], y: p[1], z: p[2],
    frame: appear * text * (1 - out),
    text,
    id: easeOut(seg(t, w0, w0 + 0.25)) * text * (1 - out),
    lit: seg(t, L.fly1 - 0.15, L.fly1) * (1 - seg(t, L.ret0, L.ret0 + 0.6)),
  };
}

/** Which counting step the ID readout of chip i shows (0 .. K_STEPS - 1); the last is the ID. */
export function idIndex(t, i) {
  needT(t);
  needIndex(i, NX, 'token index');
  const u = seg(t, 5.5 + 0.07 * i, 6.6 + 0.06 * i);
  return Math.min(K_STEPS - 1, Math.floor(u * (K_STEPS - 1) + 1e-9));
}

/** "(example ID)" under the cat chip: with the IDs, and dimmed with the chip. */
export function exampleAlpha(t) {
  needT(t);
  const c = chip(t, EXAMPLE);
  return easeOut(seg(t, 5.4, 5.8)) * c.text * (1 - easeIO(seg(t, 27.0, 27.8)));
}

/** "word split and IDs are illustrative" above the chips: up whenever IDs are readable. */
export function footnoteAlpha(t) {
  needT(t);
  return easeOut(seg(t, 5.4, 5.8)) * (1 - easeIO(seg(t, 27.0, 27.8)));
}
// Beat 1: centred below the chips. From the slab's arrival (beats 2 and 3) it moves off the slab face to the
// lower right, clear of the "." strip. History, 2026-10-20: at chipHomeY + 1.0 the beat 3 strips crossed it
// (light 24.6); at chipHomeY - 2.5 it sat on the slab face, low contrast over the row lines beside a lit-row
// halo (review, dark 24.6). halfW is the widest look (dark, mono) measured from the beat shots.
/**
 * Opacity levels per look, from the theme's own tokens (dark: glow on black; light: ink on paper).
 * Light lit rows (review 2026-10-20: "nearly invisible"): normal blending gives no glow to carry the row, so
 * light gets a full-strength, thicker bar, a visible halo, and a gamma (litGamma 0.5) that keeps the resting
 * row (strength 0.25 after its strip leaves) at half strength instead of a quarter. Dark is unchanged.
 * Outline grid (review: too strong in dark, where additive edges stack): upFaint 0.18 dark, 0.28 light.
 */
export function lookFor(theme) {
  const additive = theme.blending === 'additive';
  const [back0] = theme.cell.back;
  return Object.freeze({
    additive,
    chipBack: Math.min(1, back0 * 2.2),     // dark 0.35, light 1 (a printed card)
    chipEdge: additive ? 0.55 : 0.75,
    slabBack: Math.min(0.92, back0 * 2.6),  // dark 0.42, light 0.92
    slabEdge: additive ? 0.5 : 0.8,
    lines: additive ? 0.2 : 0.3,            // "accent row lines at low strength"
    rowLit: additive ? 0.95 : 1,
    rowHalo: additive ? 0.28 : 0.3,
    rowBarH: additive ? 0.07 : 0.12,
    litGamma: additive ? 1 : 0.5,
    bracket: additive ? 0.45 : 0.6,
    upFaint: additive ? 0.18 : 0.28,
  });
}

/** Opacity of a lit-row layer ('rowLit' or 'rowHalo') at a rowLight strength in 0..1. */
export function litOpacity(look, layer, strength) {
  if (layer !== 'rowLit' && layer !== 'rowHalo') throw new RangeError(`litOpacity: unknown layer ${String(layer)}`);
  if (typeof strength !== 'number' || !Number.isFinite(strength)) throw new TypeError(`litOpacity: strength must be finite, got ${String(strength)}`);
  const s = clamp(strength);
  return Math.min(1, look[layer] * (s > 0 ? Math.pow(s, look.litGamma) : 0));
}

export const FOOT = Object.freeze({ halfW: 2.6, x: 8.2, y: 0.3, z: 0.5, below: 2.5 });
const footSide = (t) => easeIO(seg(t, 8.2, 9.2));
export const footnoteX = (t) => (needT(t), lerp(0, FOOT.x, footSide(t)));
export const footnoteY = (t) => (needT(t), lerp(chipHomeY(t) - FOOT.below, FOOT.y, footSide(t)));

/**
 * Glyph g: types on (0.8 to 2.5 s), splits at token boundaries into its chip (3.5 to about 5.2 s),
 * rides the chip, then in beat 4 drops to the token label row and hands over to the grid's label.
 */
export function glyph(t, g) {
  needT(t);
  needIndex(g, GLYPHS.length, 'glyph index');
  const G = GLYPHS[g];
  const i = G.token;
  const a = typeAt(G.s, G.sLen);
  const typed = easeOut(seg(t, a, a + 0.1));
  const S = [(G.s - (G.sLen - 1) / 2) * TEXT.adv, SENT_Y + 0.18 * (1 - typed), 0];
  const c = chip(t, i);
  const off = (G.c - (G.len - 1) / 2) * TEXT.adv;
  const C = [c.x + off, c.y + CHIP.textDy, c.z + CHIP.textDz];
  const d = Math.abs(i - (NX - 1) / 2);
  const u = easeIO(seg(t, 3.5 + 0.07 * d, 5.0 + 0.07 * d));
  let p = lerp3(S, C, u);
  p[1] += 0.25 * bump(u);
  p[2] += 0.9 * bump(u);
  const [d0, d1] = glyphDown(i);
  const w = easeIO(seg(t, d0, d1));
  const T = [colX(i) + off * TEXT.labelScale, LABEL_Y, 0.3];
  p = lerp3(p, T, w);
  p[2] += 1.2 * bump(w);
  return { x: p[0], y: p[1], z: p[2], scale: lerp(1, TEXT.labelScale, w), opacity: typed * c.text * (1 - seg(w, 0.8, 1)) };
}

// ---------- beat 2: the table ----------

const slabFade = (t) => 1 - easeIO(seg(t, 28.2, 30.6));

/** Slab: opacity, grown height fraction (top edge fixed), z (comes forward, later recedes), labels, line shimmer. */
export function slab(t) {
  needT(t);
  const fade = slabFade(t);
  return {
    alpha: easeOut(seg(t, 9.2, 10.0)) * fade,
    grow: 1 - 0.9 * (1 - easeIO(seg(t, 9.2, 12.5))),
    z: SLAB.z - 1.5 * (1 - easeOut(seg(t, 9.2, 12.5))) - 3 * easeIO(seg(t, 28.2, 30.6)),
    labels: easeOut(seg(t, 12.5, 13.5)) * fade,
    shimmer: Array.from({ length: SLAB.groups }, (_, g) => 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.7 + g * 2.1))),
  };
}

// ---------- beat 3: lookup ----------

/** Row of token i on the slab: a left-to-right light sweep at its light time, then a faint residue. */
export function rowLight(t, i) {
  needT(t);
  needIndex(i, NX, 'token index');
  const L = LOOKUPS[i];
  const sd = Math.min(0.3, L.ret0 - L.light - 0.02);
  const sweep = easeOut(seg(t, L.light, L.light + sd));
  return { sweep, strength: sweep * (1 - 0.75 * easeIO(seg(t, L.ret0 + 0.3, L.ret0 + 1.1))) * slabFade(t) };
}

/** "row 4821" beside the cat's row. */
export function rowTagAlpha(t) {
  needT(t);
  return easeOut(seg(t, 20.1, 20.6)) * (1 - seg(t, 26.0, 26.8)) * slabFade(t);
}

/**
 * Strip i: the lit row pulled out of the slab (slab-wide, thin), carried to its chip and narrowed to one
 * cell (beat 3), then dropped onto the embedding row (beat 4), where the grid's own cell takes over.
 */
export function strip(t, i) {
  needT(t);
  needIndex(i, NX, 'token index');
  const L = LOOKUPS[i];
  const sd = Math.min(0.3, L.ret0 - L.light - 0.02);
  const sxRow = (SLAB.w - 0.3) / CELL.w;
  const pull = easeOut(seg(t, L.light, L.ret0));
  const R = [0, slabRowY(IDS[i]), SLAB.z + SLAB.d / 2 + 0.05 + 0.45 * pull];
  const settle = [colX(i), chipHomeY(t) + STRIP.dy, STRIP.z];
  const E = [colX(i), EMB_Y, 0];
  const v = easeIO(seg(t, L.ret0, L.ret1));
  let p = lerp3(R, settle, v);
  p[2] += 1.0 * bump(v);
  const w = easeIO(seg(t, descend0(i), arrive(i)));
  p = lerp3(p, E, w);
  p[2] += 0.6 * bump(w);
  const lit = clamp(lerp(lerp(1, 0.55, v), 1, w * w * w));
  return {
    x: p[0], y: p[1], z: p[2],
    sx: lerp(sxRow, 1, easeOut(v)),
    sy: lerp(STRIP.rowSy, 1, easeIO(v)),
    opacity: easeOut(seg(t, L.light, L.light + sd)) * (1 - seg(t, arrive(i), arrive(i) + 0.3)),
    lit,
  };
}

// ---------- beat 4: the embedding row and the grid ----------

export function embBuild(t, i) {
  needT(t);
  const a = arrive(i);
  return easeOut(seg(t, a - 0.25, a));
}

/** Flash as the strip lands, settling to a steady accent. */
export function embGlow(t, i) {
  needT(t);
  const a = arrive(i);
  const decay = t > a ? Math.exp(-(t - a) * 1.6) : 1;
  return seg(t, a - 0.15, a) * (0.3 + 0.7 * decay);
}

export function embToken(t, i) {
  needT(t);
  needIndex(i, NX, 'token index');
  const d1 = glyphDown(i)[1];
  return easeOut(seg(t, d1 - 0.3, d1 + 0.2));
}

export function embRowLabel(t) {
  needT(t);
  return 0.9 * easeOut(seg(t, 30.0, 31.0));
}

/** "2,560" on the cat's cell. */
export function readoutAlpha(t) {
  needT(t);
  return easeOut(seg(t, 30.2, 31.0));
}

/** Outline rows above (31.0 to 34.0 s): row by row upward, a small left-to-right lag. */
export function upBuild(t, i, j) {
  needT(t);
  needIndex(i, NX, 'token index');
  needIndex(j, UP.rows, 'outline row');
  const a = 31.0 + j * 0.18 + i * 0.04;
  return easeOut(seg(t, a, a + 0.9));
}

export function upRowLabel(t) {
  needT(t);
  return 0.7 * easeOut(seg(t, 31.2, 32.6));
}

/** Background dust drift: slow turn and bob. */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.006, y: Math.sin(t * 0.15) * 0.3 };
}
