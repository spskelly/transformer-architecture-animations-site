// s2-01 meta: the refusal direction (teaching). Beats and captions are copied verbatim from the storyboard
// (docs/storyboards/s2-01-direction.md). Plain data, no imports, deeply frozen: meta cannot read ctx.data, so every
// number in a caption (2,560; 19 and 21) is pinned against data/series2.json by tests/unit/s2-01-direction-meta.test.mjs.
// The 2026-11-10 revision changed no caption: the file's third site (layer 20, the pos-7 arm's own direction) is not a
// derivation and sits inside the region the beat 04 caption states.
//
// Deviations from the storyboard (also in the scene copy of the storyboard and the report):
//   - Camera keys retuned after the first screenshot loop (lessons 6, 10, 11): each beat's key is held until 0.4 s
//     before the next beat, then moves in about 1.6 s, so no move starts before a beat's final hold. Beat 04 sits
//     at z 17 instead of 26: the shared Series 2 grid draws its row labels at 0.34 world units, which is only
//     about 12 px of glyph at that distance.
//   - The opening (and closing) key is [-4, 1.4, 21] -> [-2, 1.4, 0] and beat 02 is z 18 instead of 22: at the
//     storyboard distances the cells and means read small in the first screenshots.
//   - cameraSway 0.5 so labels stay steady.
//   - claims: none (barcode values carry an on-screen "illustrative values" tag; no neuron field is drawn).
//   - Narrative rewrite (2026-11-11): beat 01 runs 5 s longer (0.8 to 13.8) so the plain track can state the series
//     question. The frame holds still for those 5 s (cues.js OPEN_HOLD, storyT); every later beat, camera key and
//     the fade-out play 5 s later, so the scene is 43 s. Plain captions are never stronger than the detail caption.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

const pose = (pos, target) => ({ get pos() { return [...pos]; }, get target() { return [...target]; } });
const OPEN = pose([-4, 1.4, 21], [-2, 1.4, 0]);   // storyboard [-6, 1, 28] -> [-1, 1, 0]: closer, less oblique (first shots)
const B2 = pose([0, 1.2, 18], [0, 1.2, 0]);       // storyboard z 22: the means read small (first shots)
const B3 = pose([2, 2.5, 18], [2, 2.5, 0]);
const B4 = pose([0.4, 0.3, 17], [0.4, 0.3, 0]);

export default deepFreeze({
  id: 's2-01-direction',
  series: 2,
  number: 1,
  title: 'The refusal direction',
  kind: 'teaching',
  duration: 43,
  cameraSway: 0.5,
  beats: [
    {
      t: 0.8, end: 13.8, tag: '01 · TWO SETS', caption: 'Run harmful prompts and harmless prompts through the model, and read the same cell for each one.',
      plain: 'This model usually refuses harmful requests. What is it doing when it refuses, and what happens when we change parts of it? Start with harmful and harmless prompts.',
      terms: ['refusal'],
    },
    {
      t: 14.2, end: 23.0, tag: '02 · AVERAGE, SUBTRACT', caption: 'Average the <em>harmful</em> cells, average the harmless ones, and subtract. Whatever they share cancels out.',
      plain: 'Read the same cell for every prompt, average each set, and subtract. Whatever the two sets share cancels out.',
      terms: ['cell'],
    },
    {
      t: 23.4, end: 32.2, tag: '03 · ONE VECTOR', caption: 'The result is one vector of <em>2,560 numbers</em>: the refusal direction, pointing from harmless toward harmful.',
      plain: 'What is left is one list of 2,560 numbers, the refusal direction. It points from harmless toward harmful.',
      terms: ['refusal-direction'],
    },
    {
      t: 32.6, end: 41.4, tag: '04 · A REGION', caption: 'Two derivations landed at layers 19 and 21. Treat the direction as a region, layers 19 to 21.',
      plain: 'Built two ways, it landed at layers 19 and 21: treat it as a region. Which neurons push along it?',
      terms: ['layer', 'neuron'],
    },
  ],
  // Each hold is keyed at its start, 0.3 s in, 0.3 s before its end and at its end, so hermitePath's tangents are 0
  // inside the hold (no drift) and each move is close to linear over about 1.6 s.
  camera: [
    { t: 0, ...OPEN },                                           // wide: two stacks of cells
    { t: 13.1, ...OPEN },
    { t: 13.4, ...OPEN },                                        // hold through beat 01's final frame (beat 01 hold, +5 s)
    { t: 15.0, ...B2 }, { t: 15.3, ...B2 }, { t: 22.3, ...B2 }, { t: 22.6, ...B2 },   // both stacks and the two means
    { t: 24.2, ...B3 }, { t: 24.5, ...B3 }, { t: 31.9, ...B3 }, { t: 32.2, ...B3 },   // close on the difference barcode and arrow
    { t: 33.6, ...B4 }, { t: 33.9, ...B4 }, { t: 41.7, ...B4 }, { t: 42.0, ...B4 },   // small grid and the layer inset (z 26 -> 17)
    { t: 43, ...OPEN },                                          // back to the opening
  ],
});
