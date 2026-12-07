// S4-02 cues: pure time-shaped choreography for "A thinner cache" (58 s, 7 beats).
// Every cue is a deterministic function of t in seconds; no state, no randomness, no DOM.
// Matches docs/storyboards/s4-02-thinner-strip.md beat-for-beat.
import { seg, easeIO, easeOut, clamp, lerp } from 'core';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);
export const NX = TOKENS.length;
export const NY = 12; // emb, layers 1..9, …, 36
export const ROW_LABELS = Object.freeze({
  0: 'emb', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '…', 11: '36',
});
export const WORLD_SCALE = 0.78;
export const WORLD_Y = -3.45; // keeps emb + tokens cleanly above caption tag at z=24 camera
export const GRID_SEED = 0;
export const SPACING_X = 2.2;
export const FOCUS_ROW = 5; // storyboard: row 5 highlighted & pulled forward
export const colX = (i) => (i - (NX - 1) / 2) * SPACING_X;
export const rowY = (j) => j;

// Background KV cache stack (s1-09 convention: layers 1..36 only, never emb row 0)
export const STACK = Object.freeze({
  z: -4.0,
  w: 1.56,
  h: 0.14,
  dy: 0.17,
  kOpacity: 0.90,
  vOpacity: 0.46,
});

// Slab scale (Beats 01-04): 2,048 numbers = 4.0 units
// => unshared GQA ghost (8,192) = 16.0 units
// => MLA latent (512) = 1.0 unit
// => MLA position key (64) = 0.125 unit
export const SLAB = Object.freeze({
  y: -0.45,
  z: 0.85,
  h: 0.56,
  gqaW: 4.0,
  unsharedW: 16.0,
  latentW: 1.0,
  posKeyW: 0.125,
  posGap: 0.18,
});

// Beat 02: Head grouping diagram (32 query heads -> 8 KV heads, 4-to-1)
export const HEADS = Object.freeze({
  query: 32,
  kv: 8,
  perKv: 4,
  spacing: 0.36,
  qY: 3.15,
  kvY: 1.55,
  qSize: 0.22,
  kvW: 0.52,
  kvStripH: 0.11,
});
export const queryHeadX = (k) => (k - (HEADS.query - 1) / 2) * HEADS.spacing;
export const kvHeadX = (g) => {
  const mid = g * HEADS.perKv + (HEADS.perKv - 1) / 2;
  return (mid - (HEADS.query - 1) / 2) * HEADS.spacing;
};

// Beat 04: 8 illustrative head glyphs rebuilding transient K and V pairs from the latent bar
export const MLA_HEADS = Object.freeze({
  count: 8,
  spacing: 1.50,
  y: 2.48,
  boxW: 0.84,
  boxH: 0.46,
  kvW: 0.68,
  kvH: 0.13,
  kvGap: 0.10,
  rayStart: 26.0,
  rayEnd: 28.2,
  kvStart: 28.6,
  kvStagger: 0.44,
  kvDur: 0.82, // forms and dissolves cleanly within ~0.8 s, nothing stays or stacks
});
export const mlaHeadX = (h) => (h - (MLA_HEADS.count - 1) / 2) * MLA_HEADS.spacing;

// Beat 05: Rescaled linear comparison from 0 (40,960 = 16.0 units; 576 = 0.225 units -> ~71.1x)
export const CMP5 = Object.freeze({
  x0: -7.0,
  axisY: 0.15,
  length: 16.0,
  maxVal: 40960,
  fullVal: 40960,
  mlaVal: 576,
  fullLen: 16.0,
  mlaLen: (576 / 40960) * 16.0, // exact 0.225 units
  fullY: 3.65,
  mlaY: 1.75,
  bracketY: 2.65,
  barH: 0.62,
});

// Beat 06: Two-model KB comparison from 0 (0..160 KB over 14.0 units)
// Qwen3-4B: 144 KB (12.60 units), DeepSeek-V3: 69 KB (6.0375 units) -> ratio 2.087 (~2:1)
export const CMP6 = Object.freeze({
  x0: -6.4,
  axisY: 0.15,
  length: 14.0,
  maxVal: 160,
  qwenKB: 144,
  dsKB: 69,
  qwenLen: (144 / 160) * 14.0,
  dsLen: (69 / 160) * 14.0,
  qwenY: 3.95,
  dsY: 1.85,
  barH: 0.62,
});

// Beat 07: Kimi K3 93-tick strip (24 contiguous MLA-style ticks + 69 contiguous fixed-state ticks)
export const KIMI = Object.freeze({
  total: 93,
  mlaCount: 24,
  pitch: 0.185,
  tickW: 0.115,
  tickH: 1.05,
  stripY: 1.95,
  latentY: -0.65,
});
export const kimiTickX = (idx) => (idx - (KIMI.total - 1) / 2) * KIMI.pitch;

// Background dust
export const DUST = Object.freeze({ count: 360, seed: 42, spread: [42, 24, 14], z0: -10, x0: 0 });

function needT(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    throw new TypeError(`s4-02 cues: t must be a finite number, got ${String(t)}`);
  }
}

/** Master fade-out in final second (57.0 to 58.0 s). */
export function masterFade(t) {
  needT(t);
  return 1 - easeIO(seg(t, 57.0, 58.0));
}

/** Grid visibility across Beats 01-03 (full in Beat 01, softens in Beat 02, outline ghost in Beat 03, gone by Beat 04). */
export function gridVisibility(t) {
  needT(t);
  const intro = easeOut(seg(t, 0.0, 0.7));
  const dimForSlab = easeIO(seg(t, 2.8, 4.6));
  const inHeads = easeIO(seg(t, 9.2, 10.2));
  const toOutline = easeIO(seg(t, 17.8, 19.0));
  const leave = easeIO(seg(t, 25.0, 25.8));
  const base = intro * (1 - 0.50 * dimForSlab) * (1 - 0.68 * inHeads) * (1 - leave);
  // Explicit edge multiplier so light mode (where theme.cell.edgeDim = 0) ALSO softens background grid cleanly!
  const edgeMult = intro * (1 - 0.35 * dimForSlab) * (1 - 0.86 * inHeads) * (1 + 0.30 * toOutline) * (1 - leave);
  return {
    cellDim: clamp(base * (1 - 0.35 * toOutline), 0, 1) * masterFade(t),
    faceMult: clamp((1 - toOutline) * (1 - 0.72 * inHeads), 0, 1),
    edgeMult: clamp(edgeMult, 0, 1) * masterFade(t),
    tokenOp: intro * (1 - 0.45 * dimForSlab) * (1 - inHeads) * masterFade(t),
    rowLabelOp: intro * (1 - 0.45 * dimForSlab) * (1 - inHeads) * masterFade(t),
  };
}

/** Background cache stack behind grid (Beats 01-02, fades out entering Beat 03). */
export function stackState(t) {
  needT(t);
  const enter = easeOut(seg(t, 0.0, 0.7));
  const dimForSlab = easeIO(seg(t, 2.8, 4.6));
  const leave = easeIO(seg(t, 9.2, 10.4));
  const focusGlow = easeIO(seg(t, 1.2, 2.0)) * (1 - easeIO(seg(t, 2.6, 3.4)));
  const opacity = enter * (1 - 0.55 * dimForSlab) * (1 - leave) * masterFade(t);
  return {
    opacity: clamp(opacity, 0, 1),
    labelOpacity: enter * (1 - 0.6 * dimForSlab) * (1 - leave) * masterFade(t),
    focusGlow,
  };
}

/** Pull-forward & reshape of row 5's cache slab (Beats 01-04). */
export function mainSlabState(t) {
  needT(t);
  const mf = masterFade(t);
  const pull = easeIO(seg(t, 2.8, 5.0));
  // Beat 02: shift slab into left quarter of the 16-unit unshared ghost ([-8, -4], center -6) so 4x ratio reads directly!
  const shiftToQuarter = easeIO(seg(t, 12.6, 13.4)) * (1 - easeIO(seg(t, 16.4, 17.3)));
  // Beat 03: compress sideways from GQA (4.0) to MLA latent (1.0), and split off position key (0.125)
  const compress = easeIO(seg(t, 19.4, 22.6));
  const posSplit = easeIO(seg(t, 20.6, 22.6));
  // Beat 03: lift slab up to y = +1.15 so latent/position-key/576 readout clear the 2 glossary chips completely!
  const liftForMla = easeIO(seg(t, 17.4, 18.6));
  // Beat 04: settle latent bar at y = +0.42 so both 8 head glyphs above AND note/labels below clear glossary chips!
  const settleForHeads = easeIO(seg(t, 25.4, 26.2));
  // Leave before Beat 05
  const leave = easeIO(seg(t, 33.6, 34.2));

  const startY = WORLD_Y + FOCUS_ROW * WORLD_SCALE;
  const startZ = STACK.z * WORLD_SCALE;
  const startW = 1.65 * WORLD_SCALE;

  const targetY = SLAB.y + 1.60 * liftForMla - 0.73 * settleForHeads;
  const y = lerp(startY, targetY, pull);
  const z = lerp(startZ, SLAB.z, pull);

  // Width smoothly widens from row sliver -> 4.0 (GQA), then compresses -> 1.0 (MLA latent)
  const wGqa = lerp(startW, SLAB.gqaW, pull);
  const w = lerp(wGqa, SLAB.latentW, compress);

  // Center X: 0 -> -6 during Beat 02 ghost -> back to 0 -> slight left offset when posKey splits off
  const xShift = -6.0 * shiftToQuarter - (SLAB.posKeyW + SLAB.posGap) * 0.5 * posSplit;

  // Visibility starts once row 5 starts glowing/pulling
  const appear = easeOut(seg(t, 1.2, 1.8));
  const opacity = appear * (1 - leave) * mf;

  // Position key block sits right of latent bar with a clear gap
  const posKeyX = xShift + w * 0.5 + SLAB.posGap * posSplit + SLAB.posKeyW * 0.5;
  const posKeyOpacity = posSplit * (1 - leave) * mf;

  // GQA 4.0-unit reference ghost stays faintly behind during Beat 03 compression so 4x shrinkage is visible
  const gqaRefOpacity = easeIO(seg(t, 19.4, 20.4)) * (1 - easeIO(seg(t, 25.0, 25.8))) * mf;

  // Beat 01 readout: "2,048 numbers per word per layer" (5.4 s to Beat 02 ghost)
  const beat1ReadoutOp = easeIO(seg(t, 5.2, 5.8)) * (1 - easeIO(seg(t, 12.6, 13.2))) * mf;

  // Beat 03 labels: "latent (512)", "position key (64)", "576 numbers per word per layer"
  const mlaLabelOp = easeIO(seg(t, 22.0, 22.8)) * (1 - leave) * mf;
  const beat3ReadoutOp = easeIO(seg(t, 22.4, 23.2)) * (1 - easeIO(seg(t, 25.2, 25.8))) * mf;
  const beat4NoteOp = easeIO(seg(t, 26.2, 27.0)) * (1 - leave) * mf;

  // Model label above (Qwen3-4B in Beats 01-03a -> swaps to DeepSeek-V3 at 23.0 s through Beat 04)
  const qwenModelOp = easeIO(seg(t, 4.6, 5.4)) * (1 - easeIO(seg(t, 9.2, 9.8))) * mf;
  const dsModelOp = easeIO(seg(t, 22.8, 23.4)) * (1 - leave) * mf;

  return {
    x: xShift,
    y,
    z,
    w,
    h: lerp(0.38, SLAB.h, pull),
    opacity,
    posKeyX,
    posKeyOpacity,
    gqaRefOpacity,
    beat1ReadoutOp,
    mlaLabelOp,
    beat3ReadoutOp,
    beat4NoteOp,
    qwenModelOp,
    dsModelOp,
    kvBandSplit: 1 - compress, // K/V two-band styling in GQA, unified single latent in MLA
  };
}

/** Beat 02: Head grouping diagram (9.8 to 12.6 s draw, fades 17.8 to 19.0 s) + unshared ghost (13.0 to 16.8 s). */
export function beat2State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 17.6, 18.8));
  const diagramOp = easeIO(seg(t, 9.5, 10.2)) * (1 - leave) * mf;
  const ghostIn = easeIO(seg(t, 13.0, 14.2));
  const ghostOut = easeIO(seg(t, 16.4, 17.3));
  const ghostOp = ghostIn * (1 - ghostOut) * mf;
  const sharedHi = easeIO(seg(t, 14.6, 15.2)) * (1 - ghostOut) * mf;
  return {
    diagramOp,
    titleOp: easeIO(seg(t, 9.6, 10.3)) * (1 - leave) * mf,
    ghostOp,
    ghostGrow: easeIO(seg(t, 13.0, 14.2)),
    sharedHi,
    leave,
  };
}

/** Beat 02: Query glyph k (0..31) appear. */
export function beat2QueryAppear(t, k) {
  needT(t);
  const start = 9.8 + (k / HEADS.query) * 0.9;
  return easeOut(seg(t, start, start + 0.35));
}

/** Beat 02: KV glyph g (0..7) appear & subtle group pulse. */
export function beat2KvState(t, g) {
  needT(t);
  const start = 10.2 + g * 0.14;
  const appear = easeOut(seg(t, start, start + 0.4));
  const pStart = 11.4 + g * 0.18;
  const pulse = seg(t, pStart, pStart + 0.16) * (1 - easeIO(seg(t, pStart + 0.16, pStart + 0.5)));
  return { appear, pulse };
}

/** Beat 02: 4-to-1 link draw for query k (0..31). */
export function beat2LinkDraw(t, k) {
  needT(t);
  const g = Math.floor(k / HEADS.perKv);
  const start = 10.6 + g * 0.16 + (k % HEADS.perKv) * 0.04;
  return easeIO(seg(t, start, start + 0.6));
}

/** Beat 04: Rays from latent to 8 head glyphs + transient K/V pairs that form and dissolve cleanly. */
export function beat4State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 33.6, 34.2));
  const baseOp = easeIO(seg(t, 25.8, 26.5)) * (1 - leave) * mf;
  return {
    opacity: baseOp,
    labelOp: easeIO(seg(t, 26.4, 27.2)) * (1 - leave) * mf,
    leave,
  };
}

/** Beat 04: Per-head ray progress, glyph appear, and transient K/V pair lifecycle (forms & dissolves in ~0.8s!). */
export function beat4HeadState(t, h) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 33.6, 34.2));
  const rStart = MLA_HEADS.rayStart + h * 0.18;
  const rayProg = easeIO(seg(t, rStart, rStart + 0.85));
  const headAppear = easeOut(seg(t, rStart + 0.45, rStart + 0.95));

  // Transient K/V pair: rises cleanly, peaks, and dissolves completely within 0.82 s (never stays or stacks!)
  const kv0 = MLA_HEADS.kvStart + h * MLA_HEADS.kvStagger;
  const kvU = seg(t, kv0, kv0 + MLA_HEADS.kvDur);
  const kvIn = easeOut(seg(kvU, 0, 0.32));
  const kvOut = 1 - easeIO(seg(kvU, 0.58, 1.0));
  const kvOpacity = kvIn * kvOut * (1 - leave) * mf;
  // Packet pulse traveling up the ray right before K/V forms
  const pktU = seg(t, kv0 - 0.35, kv0 + 0.08);
  const pktOpacity = pktU > 0 && pktU < 1 ? Math.sin(pktU * Math.PI) * (1 - leave) * mf : 0;

  return {
    rayProg,
    headAppear: headAppear * (1 - leave) * mf,
    kvOpacity,
    kvRise: easeOut(kvU) * 0.28,
    pktU: easeIO(pktU),
    pktOpacity,
  };
}

/** Beat 05: Rescaled 40,960 vs 576 width comparison (34.0 to 42.0 s). */
export function beat5State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 41.8, 42.5));
  const axisOp = easeIO(seg(t, 34.2, 34.8)) * (1 - leave) * mf;
  const fullProg = seg(t, 34.8, 37.2);
  const fullOp = easeOut(seg(t, 34.7, 35.1)) * (1 - leave) * mf;
  const fullValOp = easeIO(seg(t, 36.8, 37.4)) * (1 - leave) * mf;
  const mlaProg = seg(t, 37.6, 38.2);
  const mlaOp = easeOut(seg(t, 37.5, 37.9)) * (1 - leave) * mf;
  const bracketProg = seg(t, 38.8, 39.8);
  const bracketOp = easeOut(seg(t, 38.7, 39.1)) * (1 - leave) * mf;
  return {
    axisOp,
    fullProg,
    fullOp,
    fullValOp,
    mlaProg,
    mlaOp,
    bracketProg,
    bracketOp,
  };
}

/** Beat 06: Qwen3-4B (144 KB) vs DeepSeek-V3 (69 KB, as designed) bars (42.4 to 50.0 s). */
export function beat6State(t) {
  needT(t);
  const mf = masterFade(t);
  const leave = easeIO(seg(t, 49.8, 50.5));
  const axisOp = easeIO(seg(t, 42.6, 43.2)) * (1 - leave) * mf;
  const qwenProg = seg(t, 43.2, 45.2);
  const qwenOp = easeOut(seg(t, 43.1, 43.5)) * (1 - leave) * mf;
  const qwenValOp = easeIO(seg(t, 44.8, 45.4)) * (1 - leave) * mf;
  const dsProg = seg(t, 45.6, 47.6);
  const dsOp = easeOut(seg(t, 45.5, 45.9)) * (1 - leave) * mf;
  const dsValOp = easeIO(seg(t, 47.2, 47.8)) * (1 - leave) * mf;
  const totalsOp = easeIO(seg(t, 47.8, 48.5)) * (1 - leave) * mf;
  return {
    axisOp,
    qwenProg,
    qwenOp,
    qwenValOp,
    dsProg,
    dsOp,
    dsValOp,
    totalsOp,
  };
}

/** Beat 07: Kimi K3 93-tick strip (24 MLA-style + 69 fixed-state) + latent bar + 27 KB as served (50.4 to 57.0 s). */
export function beat7State(t) {
  needT(t);
  const mf = masterFade(t);
  const titleOp = easeIO(seg(t, 50.5, 51.1)) * mf;
  const stripReveal = easeIO(seg(t, 50.8, 52.8));
  const mlaLight = easeIO(seg(t, 53.1, 53.8));
  const countsOp = easeIO(seg(t, 53.2, 53.9)) * mf;
  const latentOp = easeIO(seg(t, 53.9, 54.6)) * mf;
  const tagOp = easeIO(seg(t, 51.6, 52.4)) * mf;
  return {
    titleOp,
    stripReveal,
    mlaLight,
    countsOp,
    latentOp,
    tagOp,
    mf,
  };
}

/** Gentle dust drift (pure function of t). */
export function dustMotion(t) {
  needT(t);
  return { rotY: t * 0.011, offsetY: Math.sin(t * 0.24) * 0.16 };
}
