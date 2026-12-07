// s2-09 meta: plain data, no imports, deeply frozen (validateMeta checks it before anything is built).
// Captions are copied verbatim from storyboard.md. meta cannot read ctx.data, so the numbers in the captions are
// typed here as the storyboard gives them; tests/unit/s2-09-double-dissociation-meta.test.mjs pins every one of
// them to data/series2.json (c2a_positive_control), so a data change that disagrees fails the build.
//
// Camera: the storyboard's six keys and their intents, retuned after the visual loop (2026-10-20). At the
// storyboard's z 23 the 12-unit plot filled 40% of the width and the tick labels were unreadable at 1280x720,
// while the caption zone (bottom 28%) left room. The keys sit closer (z 19.5 to 20) and higher (target y 3.7) so
// the caveat line at y 8.75 stays in view at the top and the x title stays above the caption zone. The leans
// toward each arm are horizontal only: a vertical lean pushed the caveat line or the x title out of bounds.
// cameraSway 0.25: the storyboard asks for the wobble at 25% so tick labels stay legible (owner review).
//
// Revision 2026-11-10 (docs/storyboards/series2-revision-2026-11-10.md): beats 02 and 05 have new captions and the
// scene declares cue-count. Beat 02 is 20 words (10 s) and beat 05 is 28 words (14 s), so beats 03 to 05 start
// 2 s later and the scene runs 52.6 s. The numbers in beat 05 (k = 500, the 500) are the targeted row's n_neurons;
// "misses most refusals" is pinned in the meta test to measurement_validity (weighted cue recall under one half).
// Both new captions wrap to three lines at 1280x720, which lifts the beat tag about 43 px: at the old z 20,
// y 3.7 framing the tag sat on the x tick labels and the caption covered the x title (visual loop, 2026-11-10).
// Beats 02 and 05 now hold a lifted whole-plot framing (z 21.2, target y 3.12; four equal keys per hold, since
// core's hermite path only stops at a key whose neighbours are equal). The leans in beats 03 and 04 keep z 19.5.
//
// Plain track (narrative rewrite, 2026-11-11): each beat also has a plain caption (the default track) and its glossary
// chips, pinned in the scene's meta test and the storyboard's Plain column; the detail captions are unchanged. No retiming.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-09-double-dissociation',
  series: 2,
  number: 9,
  title: 'Opposite corners: the capability check',
  kind: 'results',
  duration: 52.6,
  claims: ['headline', 'generated-text', 'cue-count'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.0, tag: '01 · THE QUESTION', caption: 'Does the capability panel catch damage at all? Break the model on purpose, then look.', plain: 'A check: damage the model on purpose, and see whether maths and knowledge tests catch it.' },
    { t: 8.4, end: 18.4, tag: '02 · TWO AXES', caption: 'Across: GSM8K answers lost, of 100. Up: the drop in refusal-cue replies, counted in generated text, from the original 424.', plain: 'Across: maths answers lost, out of 100. Up: the drop in cue replies, the ones the cue rule flags, from the original 424.', terms: ['cue-rule', 'benchmarks'] },
    { t: 18.8, end: 27.6, tag: '03 · RANDOM 20,000', caption: '20,000 <em class="a">random</em> neurons: GSM8K 93 to 64, MMLU 66 to 57. Cue replies barely move, 424 to 392.', plain: 'Ablate 20,000 random neurons: maths falls from 93 to 64, knowledge from 66 to 57. Cue replies barely move.', terms: ['ablation'] },
    { t: 28.0, end: 36.8, tag: '04 · TARGETED 500', caption: '500 <em>targeted</em> neurons do the inverse: cue replies 424 to 49, GSM8K 93 to 90, MMLU 66 to 64.', plain: 'Ablate the 500 neurons and it flips: cue replies fall 424 to 49, maths holds at 90, knowledge at 64.', terms: ['the-500'] },
    { t: 37.2, end: 51.2, tag: '05 · OPPOSITE CORNERS', caption: 'Opposite corners on dev. But the cue rule misses most refusals at k = 500, so the real drop is smaller, and the 500 still carry a trade-off.', plain: 'Opposite corners, on the development set. But, as we saw, the cue rule misses most refusals here, so the real drop is smaller. What if we ablate more?', terms: ['dev-set'] },
  ],
  camera: [
    { t: 0, pos: [0, 3.7, 24], target: [0, 3.7, 0] },             // wide, empty axes fading in
    { t: 8.4, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },       // whole plot, lifted for the three-line caption
    { t: 8.55, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },
    { t: 17.85, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },
    { t: 18.0, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },      // held through beat 02
    { t: 19.6, pos: [1.5, 3.7, 19.5], target: [1.2, 3.7, 0] },    // lean toward the right, where the random arm lands
    { t: 19.75, pos: [1.5, 3.7, 19.5], target: [1.2, 3.7, 0] },   // doubled so the pan to the left keeps y and z still
    { t: 28.65, pos: [-1.5, 3.7, 19.5], target: [-1.2, 3.7, 0] },
    { t: 28.8, pos: [-1.5, 3.7, 19.5], target: [-1.2, 3.7, 0] },  // lean toward the left, where the targeted arm lands
    { t: 37.2, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },      // back to the whole plot for the corners, lifted again
    { t: 37.35, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },
    { t: 52.45, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },
    { t: 52.6, pos: [0, 3.12, 21.2], target: [0, 3.12, 0] },      // held to the end (a pull back would shrink the glyphs)
  ],
});
