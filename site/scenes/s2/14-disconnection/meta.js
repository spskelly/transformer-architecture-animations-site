// s2-14 meta: the disconnection result (owner priority figure). Beats, captions and tags are copied verbatim from
// the storyboard (docs/storyboards/s2-14-disconnection.md). Plain data, no imports, deeply frozen: meta cannot read
// ctx.data, so every number in a caption is pinned against data/series2.json (q8d_disconnection) by
// tests/unit/s2-14-disconnection-meta.test.mjs.
//
// Claims: `generated-text` (beat 05 caption says "generated text") and `dev-classification` (beat 03 caption says "one source per class"; advice 2026-11-11). The storyboard's `pending-data` claim and
// meta.pending are dropped: q8d_disconnection is on disk since the 11:45 sync and the loader validates it.
//
// Revision 2026-11-10 (docs/storyboards/series2-revision-2026-11-10.md, s2-14): beats 04 and 05 carry the final
// text given there. The probe values under ablation are the recalibrated probe, so the original is 83 (like for
// like), the drop 4 to 10, and the probe failed its prelogged criterion. Beat 05 grew from 17 to 29 words and is
// re-timed at about 2 words per second (33.6 to 48.0; duration 44 to 50). Beat 04 keeps its slot (22 to 21 words).
// Narrative rewrite fix round 1 (2026-11-11, controller ruling): beat 05's "so it is no monitor" became "so it does
// not pass as a monitor" on both tracks (no verdicts); 32 words, so beat 05 ends at 48.4 and its hold key moved with it.
//
// Camera: the storyboard's six keys keep their intents (grid, grid and chart, chart, hold, whole chart, pull back)
// but are retuned after the visual loop (2026-10-20): the figure sits higher (chart base y 2.4, not 0.8) so the
// condition labels stay above the caption zone, and the grid moved up beside the chart (rows from y 2.6) so one
// camera height frames both. The keys sit closer than the storyboard's (z 16 to 22.5) because at z 24 to 26 the
// first shots left the bottom third of the frame empty and the labels small. The player's 9% view offset lifts
// the frame, so the caption zone's top sits near y_c - 0.62 x half-height (measured on the first shots).
// The chart keys keep the caveat lines (x -8.9 to -1.2) in frame, so the caveat is on screen with every value
// (lesson 2); a hold key at 14.6 s keeps the grid in frame for its flood. Review 2026-10-20: at x 1.6 to 1.8 the
// grid's row labels were cut at the left edge (16.2 to 42 s), so the grid moved right to x -5.4 and every key
// after the first is centred near x 0.3 to 0.4, between the row labels (left) and the chance label (right); a unit
// test projects every label with this camera path and keeps it inside the frame. cameraSway 0.25: chart frame F, wobble at
// 25% so labels stay steady.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-14-disconnection',
  series: 2,
  number: 14,
  title: 'What it says vs what a probe reads',
  kind: 'results',
  duration: 50,
  claims: ['generated-text', 'dev-classification'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.4, tag: '01 · A FROZEN PROBE', caption: 'A linear probe was fit on the original model at one cell, layer 26, position -8, then frozen.', plain: 'Now a second probe: fit on the untouched model at one spot, layer 26, then frozen.', terms: ['probe', 'frozen'] },
    { t: 8.8, end: 16.4, tag: '02 · TWO BARS', caption: 'Apply it to four direction-ablated models. Two bars each: what the model says, what the probe reads.', plain: 'Now the four direction methods: what each model calls harmful, against what the probe reads.' },
    { t: 16.8, end: 24.8, tag: '03 · STATED LABELS FALL', caption: "On 100 dev prompts (one source per class), stated harm labels fall from 90 to between 50 and 58, near chance.", plain: "The model's own harm labels: 90 of 100 right at first, then 50 to 58, near guessing.", terms: ['harm-label'] },
    { t: 25.2, end: 33.2, tag: '04 · THE PROBE, RECALIBRATED', caption: 'Recalibrated, the frozen <em class="a">probe</em> reads 73 to 79 of 100, against 83 originally. Its misses are benign prompts flagged as harmful.', plain: 'With its threshold reset, the probe reads 73 to 79, down from 83, mostly flagging harmless prompts.' },
    { t: 33.6, end: 48.4, tag: '05 · WORDS VS PROBE', caption: 'Its words drop 32 to 40 points, the readout 4 to 10. The probe missed its preset accuracy bar, so it does not pass as a monitor. Stated labels are generated text.', plain: 'Labels drop 32 to 40 points, the probe 4 to 10. Still, the probe missed its preset accuracy bar, so it is not reliable enough. What is still unknown?' },
  ],
  camera: [
    { t: 0, pos: [-5.4, 4.6, 16], target: [-5.4, 4.6, 0] },         // small Series 2 grid on the left, its caveat lines
    { t: 8.8, pos: [0.3, 5.2, 21], target: [0.3, 5.2, 0] },    // grid and chart together
    { t: 14.6, pos: [0.3, 5.2, 21], target: [0.3, 5.2, 0] },   // added hold: the grid flood (13.2 to 14.4) stays in frame
    { t: 16.8, pos: [0.4, 5, 19.5], target: [0.4, 5, 0] },       // chart, stated bars; caveat lines still in frame
    { t: 24.8, pos: [0.4, 5, 19.5], target: [0.4, 5, 0] },       // hold on the chart to the end of beat 03
    // beats 04 and 05 have three-line captions (their tag sits near 477 px): the figure is framed a little higher and
    // from a little further back, so the variant note and the grid's notes stay clear of the caption tag.
    { t: 26.0, pos: [0.4, 4.5, 20.5], target: [0.4, 4.5, 0] },   // probe bars
    { t: 48.4, pos: [0.4, 4.5, 20.5], target: [0.4, 4.5, 0] },   // held through the drop labels and the status line (48.0 before fix round 1)
    { t: 50, pos: [0.3, 5.2, 21.5], target: [0.3, 5.2, 0] },   // pull back
  ],
});
