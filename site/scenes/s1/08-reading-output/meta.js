// S1-08 meta: reading the output (the last cell, lm_head, about 152,000 scores, pick one). Plain data, no
// imports, deeply frozen. Beats and captions are the storyboard's (docs/storyboards/s1-08-reading-output.md),
// character for character; tests/unit/s1-08-reading-output-scene.test.mjs pins them. Camera keys are the
// storyboard's; any retune is marked on its line and listed in storyboard.md in this folder. Fix round 1
// (review 2026-10-20) retuned every key and added keys at 4.2 and 30.0; tests/unit/s1-08-reading-output-scene.test.mjs
// "on screen at 1280x720" projects through these keys and is what holds them in place.
//
// Deviations from the storyboard layout (also in storyboard.md, "Scene notes"):
//   - the candidate bars sit to the right of the grid (x 4.6 to 9.4) at z = 3, not over it, so they never
//     cover the grid top the beat-04 camera is meant to show;
//   - the probability step adds a stacked "shared total" column with a muted "all other tokens" remainder,
//     so the five bars visibly share one total without implying the top five hold all of it.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-08-reading-output',
  series: 1,
  number: 8,
  title: 'Reading the output',
  kind: 'teaching',
  duration: 39,
  beats: [
    { t: 0.8, end: 8.8, tag: '01 · THE LAST CELL', caption: 'The prediction is read from one place: the top cell of the last column, after all 36 layers.',
      plain: 'After all 36 layers, where is the guess? In one place: the top cell of the last column.' },
    { t: 9.2, end: 18.0, tag: '02 · UNEMBEDDING', caption: 'The unembedding, <em>lm_head</em>, turns those 2,560 numbers into a score for every token in the vocabulary.',
      plain: 'One last step, the unembedding, turns those 2,560 numbers into a score for every token the model knows.', terms: ['unembedding', 'vocabulary'] },
    { t: 18.4, end: 26.8, tag: '03 · ABOUT 152,000 SCORES', caption: 'That is about 152,000 scores, one per token. Most are low. A few stand out.',
      plain: 'That is about 152,000 scores, one per token. Most are low. A few stand out.' },   // no-break space keeps 'A' off the end of line 1 (review 2026-10-20, light serif wrap); words unchanged
    { t: 27.2, end: 38.0, tag: '04 · PICK ONE', caption: 'Scores become probabilities and one token is chosen. It becomes the next column, and the loop repeats.',
      plain: 'Scores become probabilities and one token is picked: here, "mat". It becomes a new column. What does the model keep?', terms: ['probability'] },
  ],
  camera: [
    { t: 0, pos: [-5.5, -4.4, 36], target: [4.0, -2.8, 0] },   // wide on 5 columns (retuned from [-9, -2, 30] / [-1, 0, 0]: grid left of the caption tag, tokens above the caption)
    { t: 4.2, pos: [-4.5, -3.2, 34], target: [4.0, -1.6, 0] },   // added: hold wide while the pulse climbs (1.2 to 5.0 s), so the grid stays out of the caption
    { t: 8.8, pos: [3.8, 4, 18], target: [3.9, 4.4, 0] },   // rise to the top of the last column (retuned x from 0 / -0.5: column 4 left of the tag)
    { t: 18.0, pos: [5.8, 7, 22], target: [4.3, 7.2, 0] },   // up to the score strip (retuned from [2, 7, 22] / [0, 7.5, 0]: column 4 left of the wider beat-3 tag)
    { t: 23, pos: [4.6, 8, 16], target: [3.3, 8, 0] },   // close on the tall end of the strip (retuned x from 4 / 2, same reason)
    { t: 27.2, pos: [4, 6.5, 21], target: [3.9, 5.4, 0] },   // back to see the strip, the candidate bars and the grid top (retuned from [0, 5, 24] / [0, 3, 0])
    { t: 30.0, pos: [2, 1.5, 30.5], target: [3.1, -0.4, 0] },   // added: wide on grid, candidates and stack before the chip travels down (30.5 s)
    { t: 36, pos: [1, 1, 32], target: [3.0, -0.5, 0] },
    { t: 39, pos: [1, 1, 32], target: [3.0, -0.5, 0] },   // added (narrative rewrite): hold the wide shot while beat 04's longer plain caption reads   // wide, with the new column added (retuned from [-9, -2, 30] / [-1, 0, 0]: labels at a 12 px floor, grid above the caption)
  ],
});
