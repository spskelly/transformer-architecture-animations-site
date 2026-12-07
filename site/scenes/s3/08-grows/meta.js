// s3-08 meta: simulation grows with training (littlepond M11, the 3-epoch and 10-epoch models by kind of soup).
// Plain data, no imports, deeply frozen. Beats and captions are copied verbatim from
// docs/storyboards/s3-08-grows.md. meta.js cannot read the data module, so the numbers in the captions are
// typed here as the storyboard gives them; the meta test checks every one against core/series3-data.js.
// Camera: chart frame F, held (series3-plan.md), raised from y 3 to y 4.5 because this figure has a caveat line
// and a reading card above two five-row panels (storyboard keys: [0, 3, 23] to [0, 3, 0]). Sway at 25%.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-08-grows',
  series: 3,
  number: 8,
  title: 'What more training changes',
  kind: 'results',
  duration: 44,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 7.4, tag: '01 · BY SOUP', caption: 'Split the test set by soup kind, comparing the model after 3 and 10 epochs.', plain: 'Split the test by kind of soup, after 3 epochs and after 10.', terms: ['epoch'] },
    { t: 7.8, end: 14.8, tag: '02 · WHERE REPLICATORS RUN', caption: 'Where replicators run (including seeded soups): 80 to 85% after 3 epochs, 85 to 92% after 10.', plain: 'In replicator and seeded soups: 80 to 85% after 3 epochs, 85 to 92% after 10.', terms: ['replicator', 'seeded'] },
    { t: 15.2, end: 21.8, tag: '03 · WHERE THEY DO NOT', caption: 'With no takeover it went from 6.1% to 47.5%, and in random soups from 1.7% to 52.6%.', plain: 'Elsewhere: no-takeover soups went from 6.1% to 47.5%, random soups from 1.7% to 52.6%.', terms: ['no-takeover', 'random'] },
    { t: 22.2, end: 32.1, tag: '04 · OVER TRAINING', caption: 'On validation, no takeover climbs from 6.7% at step 3,750 to 55.1% at step 14,280. It was still rising at the end.', plain: 'On validation, no-takeover soups climb from 6.7% at training step 3,750 to 55.1% when training stopped, still rising.', terms: ['validation'] },
    { t: 32.5, end: 42.0, tag: '05 · THE READING', caption: 'More training moves the model toward working out the one-off edits of short random programs. Where it stops is not known.', plain: 'More training moves it toward working out what short random programs change. Where that stops is not known. One test remains.' },
  ],
  camera: [
    { t: 0, pos: [0, 4.5, 23], target: [0, 4.5, 0] },   // frame F raised 1.5: caveat line and reading card sit above the panels
    { t: 44, pos: [0, 4.5, 23], target: [0, 4.5, 0] },  // hold
  ],
});
