// S1-10 meta: generation (prefill, decode, the quadratic cost). Plain data, no imports, deeply frozen.
// Beats and captions are the storyboard's (docs/storyboards/s1-10-generation.md), character for character;
// tests/unit/s1-10-generation-scene.test.mjs pins them. Camera keys are the storyboard's (see storyboard.md
// in this folder for any retune and the reason).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-10-generation',
  series: 1,
  number: 10,
  title: 'Generation',
  kind: 'teaching',
  duration: 70,
  beats: [
    { t: 0.8, end: 9.0, tag: '01 · PREFILL', caption: 'First the whole prompt runs through the model together, filling the cache. This is <em>prefill</em>.',
      plain: 'Put it together. First the whole text runs through at once, filling the cache. This is called prefill.', terms: ['prefill'] },
    { t: 9.4, end: 18.2, tag: '02 · ONE NEW COLUMN', caption: 'The top of the last column picks the next token. It joins as a new column, 36 layers deep.',
      plain: 'The top of the last column picks the next token. It joins as a new column, 36 layers deep.' },
    { t: 18.6, end: 27.4, tag: '03 · DECODE', caption: 'Nothing earlier is recomputed. Each new column attends back over the cache. This is <em>decode</em>.',
      plain: 'Nothing earlier is redone. Each new column looks back over the cache. This is called decode.', terms: ['decode'] },
    { t: 27.8, end: 35.8, tag: '04 · THE SQUARE', caption: 'Each position attends to every position before it, so attention work grows with the square of the length.',
      plain: 'But each token looks back at every token before it. Double the length, and that work roughly quadruples.' },
    { t: 36.2, end: 45.0, tag: '05 · THE REAL WALL', caption: 'At 100,000 tokens: about 5 billion query-key pairs per head, per layer. Long-context work is mostly attention tricks.',
      plain: 'At 100,000 tokens: about 5 billion query-key pairs per head, per layer. This is the real wall for long texts.' },
    // Closing beats (narrative rewrite, Task 6): the S1 takeaway, verbatim, split at its sentence boundary
    // (one sentence is 18 words, the pace rule allows about 19 in 8.6 s), then the hand-off to Series 2.
    { t: 45.4, end: 54.0, tag: '06 · ONE GRID', caption: 'The grid: one column per token, an embedding row plus 36 layer rows, 2,560 numbers in every cell.',
      plain: 'A model turns your words into a grid of numbers: one column per token, one row per layer.', terms: ['grid'] },
    { t: 54.4, end: 63.0, tag: '07 · UP AND ACROSS', caption: 'The MLP works up each column, attention moves information from earlier columns, and both add into the stream.',
      plain: 'Information moves up through layers and across between tokens, and everything the model does passes through that grid.' },
    { t: 63.4, end: 69.0, tag: '08 · NEXT: SERIES 2', caption: 'Series 2 looks inside Qwen3-4B\'s grid at what happens when it refuses.',
      plain: 'Next, in Series 2, we go looking in that grid for refusal.' },
  ],
  camera: [
    { t: 0, pos: [-9, -2, 30], target: [-1, -1, 0] },     // wide on 5 prompt columns
    { t: 9.4, pos: [-2, 0, 29.5], target: [1, -0.5, 0] }, // shift right as column 5 appears (retuned: z 25 -> 29.5, target y 0 -> -0.5)
    { t: 18.6, pos: [5, 1, 29], target: [3, -0.4, 0] },  // toward the right edge where columns are added (retuned: x 6 -> 5, z 22 -> 29, target y -0.4)
    { t: 27.8, pos: [10, 1, 28.5], target: [6, -0.3, 0] }, // swing right to the attention triangle (retuned: z 26 -> 28.5, target y -0.3)
    { t: 36.2, pos: [8, 2, 30], target: [4, -0.3, 0] },  // wide on grid and triangle together (target y 0 -> -0.3)
    { t: 45, pos: [-9, -2, 30], target: [-1, -1, 0] },    // wide
    { t: 70, pos: [-9, -2, 30], target: [-1, -1, 0] },    // added (narrative rewrite): hold wide on the grid through the closing beats
  ],
});
