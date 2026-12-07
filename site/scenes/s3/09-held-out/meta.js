// s3-09 meta: a rule it was never shown (held-out head start). Plain data, no imports, deeply frozen.
// Beats, captions and times are copied verbatim from docs/storyboards/s3-09-held-out.md. meta.js cannot import
// the data module, so the numbers in the captions are typed here as the storyboard gives them; the meta test
// checks every one of them against SERIES3.heldout (core/series3-data.js).
// Camera: chart frame F of series3-plan.md, held for the whole scene so the small labels stay steady.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-09-held-out',
  series: 3,
  number: 9,
  title: 'A rule it was never shown',
  kind: 'results',
  duration: 48,
  cameraSway: 0.25,                 // series3-plan.md: charts and small text
  beats: [
    { t: 0.8, end: 10.3, tag: '01 · A CHANGED RULE', caption: 'One more test. In these 150,000 interactions the second tape head starts at byte 40 or 48, not at byte 0.', plain: 'One more test. In these 150,000 interactions, the second tape head starts at byte 40 or 48, not at 0.', terms: ['tape-head'] },
    { t: 10.7, end: 19.4, tag: '02 · NOTHING SAYS SO', caption: 'The input bytes look the same to the model. Nothing in its sequence says the rule has changed.', plain: 'The model is not told. Its input looks the same, and nothing in it says the tape head moved.' },
    { t: 19.8, end: 27.3, tag: '03 · IT FAILS', caption: 'It gets 0.7% of written bytes, below the 3.1% and 7.0% of two simple baselines.', plain: 'It fails: 0.7% of written bytes, below even the nearest training example\'s 7.0%.', terms: ['nearest-example'] },
    { t: 27.7, end: 37.6, tag: '04 · WHY', caption: 'It predicts the edits the usual rule would make. That is the expected result, not a finding about what it learned.', plain: 'As a sanity check, it predicts the usual edits. Nothing in its input showed the move, so failure was expected.' },
    { t: 38.0, end: 45.9, tag: '05 · A FAIR TEST', caption: 'A fair transfer test would put the rule in the input. That has not been run.', plain: 'A fair test would put the tape head\'s start in the input; not run yet. Next: looking inside.' },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 48, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
