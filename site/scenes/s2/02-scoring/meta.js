// s2-02 meta: scoring the neurons. Beats, captions and camera keys are copied from the storyboard
// (docs/storyboards/s2-02-scoring.md). Plain data, no imports, deeply frozen: meta cannot read ctx.data, so
// every number in a caption is pinned against data/series2.json by tests/unit/s2-02-scoring-meta.test.mjs.
//
// Deviations from the storyboard (also in the scene's storyboard.md, "Deviations"):
//   - cameraSway 0.4 (not set in the storyboard): beats 02 to 05 are labelled figures, so the wobble is
//     reduced to keep the labels steady (series2-plan.md asks 25% for chart frames; this teaching scene
//     keeps a little more motion).
//   - Camera keys are retuned after the screenshot loop, intent kept (see comments on each key).
//   - Beat 05 caption reworded by the owner's ruling (orphan "0.14%."), see the beat.
// Narrative rewrite (2026-11-11): each beat has a plain caption (the default track) and glossary terms. Timings are
// unchanged. Plain is never stronger than the detail caption; the numbers in it are pinned by the meta test too.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-02-scoring',
  series: 2,
  number: 2,
  title: 'Scoring the neurons',
  kind: 'teaching',
  duration: 40,
  claims: ['sparsity'],
  cameraSway: 0.4,
  beats: [
    {
      t: 0.8, end: 7.6, tag: '01 · EVERY NEURON', caption: 'Every MLP neuron gets a score: 350,208 of them, 9,728 in each of 36 layers.',
      plain: 'Which neurons push along the direction? Give every one of the 350,208 a score.',
      terms: ['neuron'],
    },
    {
      t: 8.0, end: 15.2, tag: '02 · FACTOR ONE', caption: 'Factor one: how much more it <em>fires</em> on harmful prompts than on harmless ones.',
      plain: 'First factor: how much more a neuron fires on harmful prompts than on harmless ones.',
      terms: ['fires'],
    },
    {
      t: 15.6, end: 23.6, tag: '03 · FACTOR TWO', caption: 'Factor two: how strongly it <em>writes</em> along the refusal direction. One factor from activity, one from weights.',
      plain: 'Second factor: how strongly its output pushes along the refusal direction. One comes from activity, one from wiring.',
      terms: ['refusal-direction'],
    },
    {
      t: 24.0, end: 31.2, tag: '04 · A FILTER', caption: "Each neuron's gate and value multiply, so two negatives can look positive. A filter drops those.",
      plain: 'Inside each neuron two numbers multiply; two negatives can mimic firing. A filter drops those.',
    },
    // Caption reworded by the owner's ruling (review round 1, 2026-10-20): the storyboard's "Rank all 350,208 and
    // keep the top 500: about 1 in 700, or 0.14%." left "0.14%." alone on line 2 at 1280x720. Same claim and numbers.
    {
      t: 31.6, end: 39.0, tag: '05 · TOP 500', caption: 'Rank all 350,208 neurons by score and keep only the top 500, about <em>1 in 700</em>, or 0.14%.',
      plain: 'Keep the top 500, about 1 in 700: the 500 neurons. How do we test them?',
      terms: ['the-500'],
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },      // Series 1 opening shot, for continuity
    // Added (screenshot loop): hold near the opening shot to the end of beat 01. With the storyboard's
    // 0 -> 8.0 move the camera was already closing in at the 7.2 s hold, cropping row 35 and putting row 0
    // on the beat tag (lesson 11).
    { t: 6.9, pos: [-8.6, -2.7, 30.4], target: [0, -0.8, 0] },
    // Storyboard t 8.0 -> 9.2: the close-up lands as the neuron finishes lifting out (8.2 to 9.4 s).
    { t: 9.2, pos: [-2, 1.5, 17], target: [-1, 1, 0] },   // close on one neuron and its two factor bars
    { t: 24.0, pos: [0, 1.5, 19], target: [0, 1, 0] },    // the gate and value glyph
    // Storyboard [0, 2, 25] / [0, 1.5, 0] -> closer: at z 26 the strip labels were about 12 px at 1280x720.
    // Review round 1 (2026-10-20): hold beat 04's frame to its final hold, then move during the strip draw.
    { t: 30.9, pos: [0, 1.5, 19], target: [0, 1, 0] },    // hold: beat 04's frame through 30.8 s
    // Storyboard t 31.6 -> 33.0, so the move starts after beat 04's hold.
    { t: 33.0, pos: [0, 1.8, 22], target: [0, 1.4, 0] },  // the long rank strip with its magnified top
    { t: 40, pos: [0, 1.8, 23], target: [0, 1.4, 0] },    // slight pull back
  ],
});
