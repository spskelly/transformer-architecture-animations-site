// s3-06 meta: training, and two ways to score. beats, captions and camera keys are copied from the scene
// storyboard (storyboard.md). plain data, no imports, deeply frozen: meta cannot read core/series3-data.js, so
// every number in a caption is pinned against SERIES3 by tests/unit/s3-06-training-meta.test.mjs.
//
// cameraSway 0.25: a chart with small text, wobble at 25% so labels stay steady (series3-plan.md).
// camera: the storyboard's frame F is pos [0, 3, 23], target [0, 3, 0]. tuned after looking at frames (the storyboard
// allows it): at z 23 the figure filled under half the frame and labels were small at 1280x720, so the same
// straight-on, held shot sits closer (z 21.5) and 0.6 right, centred on the chart plus its bracket label.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-06-training',
  series: 3,
  number: 6,
  title: 'Training, and two ways to score',
  kind: 'results',
  duration: 52,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 9.5, tag: '01 · TEACHER FORCED', caption: 'In training the model predicts each output byte given the true bytes before it. This is <em>teacher forcing</em>.', plain: 'Now train it. It guesses each output byte while shown the true bytes before it. That is teacher forcing.', terms: ['teacher-forcing'] },
    { t: 9.9, end: 21.5, tag: '02 · GREEDY', caption: 'In use it must build on its own guesses, so one early error can spoil the rest. That is <em>greedy</em> decoding, the score used here.', plain: 'In use it builds on its own guesses, so one early mistake can spoil the rest. This greedy decoding is the score used here.', terms: ['greedy-decoding'] },
    { t: 21.9, end: 30.6, tag: '03 · THE CURVE', caption: 'Written-byte accuracy on validation over 14,280 steps, 10 epochs: from 0.2% untrained to 90.5% at step 13,250, the checkpoint kept.', plain: 'On validation soups, kept out of training, it climbs from 0.2% of written bytes to 90.5%, the checkpoint kept.', terms: ['validation', 'checkpoint'] },
    { t: 31.0, end: 39.3, tag: '04 · THE GAP', caption: 'Teacher forced it reaches about 97%: an upper bound. The gap is the cost of compounding errors.', plain: 'Teacher forced, it gets about 97%, an upper bound. The gap is what its own early mistakes cost.', terms: ['upper-bound'] },
    { t: 39.7, end: 50.1, tag: '05 · LONGER RUN', caption: 'The 3-epoch run kept step 3,750 at 81.0%. Training went on: the score sat near 80% for about 4,000 steps, then rose again.', plain: 'A 3-epoch run kept 81.0%. Trained on, it sat near 80% for 4,000 training steps, then rose. Next: unseen soups.', terms: ['epoch', 'step'] },
  ],
  camera: [
    { t: 0, pos: [0.6, 2.8, 21.5], target: [0.6, 2.8, 0] },    // frame F, moved in: the whole figure above the caption zone
    { t: 52, pos: [0.6, 2.8, 21.5], target: [0.6, 2.8, 0] },   // hold
  ],
});
