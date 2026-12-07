// s2-03 meta: what ablation means (teaching). Beats and captions are copied verbatim from the storyboard
// (docs/storyboards/s2-03-ablation.md). Plain data, no imports, deeply frozen: meta cannot read ctx.data, so every
// number in a caption is pinned against data/series2.json by tests/unit/s2-03-ablation-meta.test.mjs.
//
// Deviations from the storyboard (also listed in the scene copy of the storyboard):
//   - Camera: hold keys added at the end of each beat so the move to the next beat starts only after the beat's
//     final hold has shown its subject (lesson 11). Targets raised to y 1.8 for beats 01 and 02 because the
//     exploded field sits above its cell (y 3.0); beat 02 looks a little right to keep the pin dial in frame; beat 03
//     looks square on the row (no oblique pan) so the shrunk fields do not cover the row and count labels; beat 04 is
//     closer than the storyboard's [-6, 1, 28] so every label draws at least 12 px of text (LABEL_H in cues.js).
//   - Grid: only the highlighted row ("18 to 25") is built in beats 01 to 03; the rest of the grid builds in beat 04
//     with the fold-back. The lower rows would otherwise sit in the caption zone of the close shots.
//   - Review round (2026-10-20): no beat-03 link line (owner ruling: nothing crosses columns), generic prompt labels,
//     larger shrunk rings, beat 04 keeps dimmed fields and their rings so the caption's dots are on screen. Beats 02
//     and 04 look 0.4 and 1.0 units further right so every label keeps a 40 px side margin.
// cameraSway 0.35: labels and the pin dial stay steady in the close shots.
// Narrative rewrite (2026-11-11): each beat has a plain caption (the default track) and glossary terms. Timings are
// unchanged. Plain beat 04 keeps the illustrative caveat; the numbers in plain are pinned by the meta test too.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-03-ablation',
  series: 2,
  number: 3,
  title: 'What ablation means',
  kind: 'teaching',
  duration: 36,
  claims: ['illustrative', 'sparsity'],
  cameraSway: 0.35,
  beats: [
    {
      t: 0.8, end: 8.4, tag: '01 · NOTHING DELETED', caption: 'Ablation deletes nothing. Each selected neuron is <em>pinned</em> to its average value on harmless prompts.',
      plain: 'To test the 500 neurons, ablation holds each at its average on harmless prompts. Nothing is deleted.',
      terms: ['ablation'],
    },
    {
      t: 8.8, end: 17.2, tag: '02 · AS IF HARMLESS', caption: 'Whatever the prompt says, those neurons behave as if they were reading a benign request.',
      plain: 'So whatever the prompt says, those neurons act as if they were reading a harmless request.',
    },
    {
      t: 17.6, end: 26.4, tag: '03 · EVERY COLUMN', caption: 'The pin applies at every position: the same neuron indices are pinned in every column of a layer.',
      plain: 'The hold applies at every position: the same neurons are ablated in every column of a layer.',
      terms: ['column'],
    },
    {
      t: 26.8, end: 34.8, tag: '04 · ILLUSTRATIVE', caption: 'Dot positions here are illustrative. The real set is 500 neurons, about 1 in 700, all in layers 18 to 35.',
      plain: 'Dots are illustrative; the 500 neurons sit in layers 18 to 35. Next: two other ways to intervene.',
      terms: ['illustrative'],
    },
  ],
  camera: [
    { t: 0, pos: [-3, 2.6, 16], target: [0, 1.8, 0] },     // close on the focus cell's neuron field, magnified
    { t: 8.4, pos: [-3, 2.6, 16], target: [0, 1.8, 0] },   // hold to the beat end: the dial has locked (5.0 to 7.0 s)
    { t: 9.6, pos: [0.6, 2.6, 16], target: [0.9, 1.9, 0] }, // the pin dial on one neuron
    { t: 17.2, pos: [0.6, 2.6, 16], target: [0.9, 1.9, 0] }, // hold: the third prompt switch (14.8 s) has shown
    { t: 18.6, pos: [0, 2.4, 18.5], target: [0, 1.3, 0] },       // square on the row so all 7 fields show without parallax
    { t: 26.4, pos: [0, 2.4, 18.5], target: [0, 1.3, 0] },       // hold: the link across all 7 has shown
    { t: 27.8, pos: [-3.5, 0.8, 24], target: [1.3, 0.7, 0] },      // wide: whole Series 2 grid, row highlighted
    { t: 36, pos: [-3.5, 0.8, 24], target: [1.3, 0.7, 0] },        // hold
  ],
});
