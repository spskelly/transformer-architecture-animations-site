// s3-07 meta: written bytes, against the baselines (littlepond M11, test split). Plain data, no imports,
// deeply frozen. Beats, captions and camera keys are copied from docs/storyboards/s3-07-result.md. meta.js
// cannot import the data module, so the numbers in the captions are typed here as the storyboard gives them;
// tests/unit/s3-07-result-meta.test.mjs checks every one of them against core/series3-data.js.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-07-result',
  series: 3,
  number: 7,
  title: 'Written bytes against the baselines',
  kind: 'results',
  duration: 40,
  cameraSway: 0.25,                 // series3-plan.md: chart frame F, labels stay steady
  beats: [
    { t: 0.8, end: 7.4, tag: '01 · TEST SET', caption: 'The test set: 68,628 interactions from soups the model never saw. The checkpoint was chosen on validation.', plain: 'Now the test: 68,628 interactions from soups the model never saw.', terms: ['interaction'] },
    { t: 7.8, end: 15.7, tag: '02 · BASELINES', caption: 'Copying the input gets 0% of written bytes by definition. The nearest training example gets 23.8%.', plain: 'Two simple baselines: copying the input gets 0%, as it changes nothing. The nearest training example gets 23.8%.', terms: ['baseline', 'nearest-example'] },
    { t: 16.1, end: 22.7, tag: '03 · THE MODEL', caption: 'The 10-epoch model gets <em>87.1%</em> of written bytes right, decoding greedily.', plain: 'The 10-epoch model gets 87.1% of written bytes right, building on its own guesses.', terms: ['written-bytes'] },
    { t: 23.1, end: 29.7, tag: '04 · WHOLE TAPES', caption: 'All 128 bytes right: 71.7% of interactions, against 19.6% for copying the input.', plain: 'All 128 bytes right: 71.7% of interactions, against 19.6% for copying the input.' },
    { t: 30.1, end: 38.4, tag: '05 · WHAT STAYS', caption: 'And it leaves unchanged bytes alone 99.7% of the time, so it rarely breaks what should stay.', plain: 'It leaves unchanged bytes alone 99.7% of the time. Is it this good on every kind of soup?' },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 40, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
