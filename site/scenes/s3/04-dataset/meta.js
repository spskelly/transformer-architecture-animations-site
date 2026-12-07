// s3-04-dataset meta: one million interactions. Beats, captions and the plain track are the storyboard table
// (storyboard.md) verbatim; times in real seconds as played. Plain data, no imports, deeply frozen.
// The numbers in the captions are fixed text; tests/unit/s3-04-dataset-meta.test.mjs checks each one
// against core/series3-data.js.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-04-dataset',
  series: 3,
  number: 4,
  title: 'One million interactions',
  kind: 'teaching',
  duration: 52,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 9.1, tag: '01 · ONE INTERACTION', caption: 'One training example is one interaction: the 128 bytes before the run, and the 128 bytes after.',
      plain: 'To train a model, one example is one interaction: the 128 bytes before a run, and the 128 after.', terms: ['interaction'] },
    { t: 9.5, end: 18.2, tag: '02 · ONE MILLION', caption: 'One million of them, drawn from 967 soups in groups: random, no takeover, during a takeover, and after one.',
      plain: 'One million of them, from 967 soups, in groups: random, no takeover, during a takeover, and after one.', terms: ['no-takeover'] },
    { t: 18.6, end: 28.1, tag: '03 · MOST BYTES STAY', caption: 'Most bytes do not change: 87.3% of output bytes equal the input. So just copying the input already looks good.',
      plain: 'Most bytes do not change: 87.3% of output bytes equal the input. So just copying the input looks good.' },
    { t: 28.5, end: 37.6, tag: '04 · WRITTEN BYTES', caption: 'The test that matters is the <em>written</em> bytes, the ones that changed. Copying the input scores 0% on those.',
      plain: 'The main score counts the written bytes, the ones the run changed. Copying the input scores 0% on those.', terms: ['written-bytes'] },
    { t: 38.0, end: 51.0, tag: '05 · HELD OUT', caption: 'Whole soups are kept out of training for testing, and 150,000 interactions where tape head 1 starts at a different byte are held out entirely.',
      plain: 'Whole soups are kept out of training for testing. Another 150,000 interactions, where the second tape head starts elsewhere, are held out for later. Next: the model.', terms: ['held-out'] },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 52, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
