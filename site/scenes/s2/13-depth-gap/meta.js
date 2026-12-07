// s2-13 meta: the depth gap (owner priority figure 3). Beats, captions and camera keys are copied from the
// scene storyboard (storyboard.md; revised 2026-11-10 per docs/storyboards/series2-revision-2026-11-10.md: the
// title and beat 05 no longer name a gate or treat recognition as a place, and beat 05 is longer, so 46 s). Plain data, no imports, deeply frozen: meta cannot read
// ctx.data, so every number in a caption is pinned against data/series2.json by
// tests/unit/s2-13-depth-gap-meta.test.mjs.
//
// cameraSway 0.25: chart frame F, wobble at 25% so labels stay steady (series2-plan.md, owner review).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-13-depth-gap',
  series: 2,
  number: 13,
  title: 'Readable early, selected late: the depth gap',
  kind: 'results',
  duration: 46,
  claims: ['sparsity'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.4, tag: '01 · ONE DEPTH AXIS', caption: 'Layers numbered 0 to 35 on one axis. Where is harm readable, and where do the 500 neurons sit?', plain: 'Two things on one layer axis: where harm can be read, and where the 500 neurons sit.', terms: ['layer'] },
    { t: 8.8, end: 16.8, tag: '02 · THE PROBE', caption: 'A linear <em class="a">probe</em> on the input to each layer: chance at 0, the embedding, then readable from layer 1.', plain: "A probe at each layer reads its input. Layer 0: guessing. From layer 1, harm is readable.", terms: ['probe'] },
    { t: 17.2, end: 25.2, tag: '03 · CAREFUL', caption: 'These are optimistic. This early, the probe may be spotting words like bomb, not judging harm.', plain: 'Careful: these scores are optimistic. This early, the probe may spot words like bomb, not judge harm.' },
    { t: 25.6, end: 33.6, tag: '04 · THE 500', caption: 'The shallowest selected <em>neuron</em> sits in layer 18. None of the 500, about 1 in 700 neurons, is lower.', plain: 'As we saw, the 500 neurons begin at layer 18. Not one sits lower.' },
    { t: 34.0, end: 44.6, tag: '05 · THE GAP', caption: 'Readable from layer 1, selected from layer 18: 17 layers apart. Readable does not mean used, so this locates no gate.', plain: "Readable at layer 1, selected from layer 18: 17 layers apart. Readable does not mean used. Next: do the model's words match a probe?" },
  ],
  camera: [
    { t: 0, pos: [0, 4.3, 26], target: [0, 4.3, 0] },         // wide: empty depth axis
    { t: 8.8, pos: [-2.5, 3.55, 22.5], target: [-2.5, 3.55, 0] }, // toward the probe panel; panel title and axis title stay in frame (fix round 1)
    { t: 17.2, pos: [-3, 3.55, 22], target: [-3, 3.55, 0] },       // on the probe panel and both caveats; z 19 clipped the titles (fix round 1)
    { t: 25.6, pos: [2.5, 3.6, 22.5], target: [2.5, 3.6, 0] },  // toward the neuron column; titles in frame, accuracy title clear of the caption tag
    // revision 2026-11-10: the beat-05 caption wraps to three lines in dark, which lifts the tag to about 477 px;
    // at z 23 it sat on the accuracy scale. z 26 and y 3.2 keep the whole figure (words to accuracy title) above it.
    { t: 34.0, pos: [0, 3.2, 26], target: [0, 3.2, 0] },      // whole figure for the gap
    { t: 46, pos: [0, 3.2, 26.5], target: [0, 3.2, 0] },      // slight pull back
  ],
});
