// s2-11 meta: where the 500 sit (Series 2 results figure). Beats, tags and captions are copied verbatim from the
// storyboard (docs/storyboards/s2-11-where-they-sit.md). Plain data, no imports, deeply frozen: meta cannot read
// ctx.data, so every number in a caption is pinned against data/series2.json by
// tests/unit/s2-11-where-they-sit-meta.test.mjs.
//
// cameraSway 0.25: chart frame F, wobble at 25% so labels stay steady (series2-plan.md).
//
// Deviations from the storyboard (also in the scene's storyboard copy, "Build notes"):
// - Camera: each storyboard key is held from its beat start to the beat end, and the move to the next key runs
//   in the first 1.2 s of the next beat (lesson 11: no move before the previous beat's final hold). Targets
//   moved right (x 4) for the whole-figure keys because the readout table and the importance tags sit right of
//   the bars; the beat-03 key's y is 4.3 (storyboard 5.6) so the axis bottom stays well above the beat tag.
// - Late importance tag ("fewest effects when ablated alone (scene 12)") fades in 19.6 to 20.0 s with the first
//   count row, not at 26.4 s (review fix round 1, 2026-10-20, lesson 2: the qualifier is up whenever a count is).
//   "carries the effect" and the 60% late-bar dim stay at 26.4 s. Key C moved x 3 -> 4.6 so the tag is in frame.
// - Axis draws 0.2 to 2.6 s (storyboard 1.0 to 3.4) so the beat-01 start (0.8 s) is not blank (contract).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

const A = { pos: [0, 4.3, 24], target: [0, 4.3, 0] };    // empty depth axis
const B = { pos: [-1, 3.6, 21], target: [-1, 3.6, 0] };  // lower half: the empty layers (y 3 -> 3.6: axis title in frame)
const C = { pos: [4.6, 4.3, 21], target: [4.6, 4.3, 0] };    // upper half: the bands (y 5.6 -> 4.3: axis clear of the beat tag; x 3 -> 4.6: late tag in frame)
const D = { pos: [5.5, 4.3, 23], target: [5.5, 4.3, 0] };    // whole figure for the importance tag
const E = { pos: [5.5, 4.3, 24], target: [5.5, 4.3, 0] };    // pull back with the 1 in 700 note

export default deepFreeze({
  id: 's2-11-where-they-sit',
  series: 2,
  number: 11,
  title: 'Where the 500 sit',
  kind: 'results',
  duration: 40,
  claims: ['sparsity'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.4, tag: '01 · DEPTH', caption: 'Where do the 500 sit? Layers numbered 0 to 35, from the bottom of the model to the top.', plain: 'We have seen what the 500 neurons change. Now: in which layers do they sit?', terms: ['the-500', 'layer'] },
    { t: 8.8, end: 16.8, tag: '02 · NONE BELOW 18', caption: 'Not one of them is below layer 18. Layers 0 to 17 hold <em>none</em>.', plain: 'Not one of them sits below layer 18. Layers 0 to 17 hold none.' },
    { t: 17.2, end: 25.6, tag: '03 · DENSER HIGHER', caption: 'From layer 18 up they get denser. Over half, 252, sit in the top five layers, 31 to 35.', plain: 'From layer 18 up they get denser. Over half, 252, sit in the top five layers, 31 to 35.' },
    { t: 26.0, end: 34.4, tag: '04 · COUNT IS NOT IMPORTANCE', caption: 'Count is not importance. Ablated alone, the top layers do essentially nothing (exploratory).', plain: "But a count is not importance. Ablated alone, a sample of the top-layer neurons does essentially nothing.", terms: ['ablation'] },
    { t: 34.8, end: 39.6, tag: '05 · 1 IN 700', caption: '500 of 350,208 neurons: about <em>1 in 700</em>.', plain: 'The 500 are about 1 in 700 neurons. Which ones matter?' },
  ],
  camera: [
    { t: 0, ...A },
    { t: 8.4, ...A },
    { t: 10.0, ...B },
    { t: 16.8, ...B },
    { t: 18.4, ...C },
    { t: 25.6, ...C },
    { t: 27.2, ...D },
    { t: 34.4, ...D },
    { t: 40, ...E },
  ],
});
