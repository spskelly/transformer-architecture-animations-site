// s3-05 meta: the model (littlepond's small transformer). Plain data, no imports, deeply frozen. Beats,
// captions, the plain track and camera keys are copied from docs/storyboards/s3-05-model.md. meta.js cannot import the data
// module, so the numbers in the captions and plain text are typed here as the storyboard gives them;
// tests/unit/s3-05-model-meta.test.mjs checks every one of them against core/series3-data.js.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-05-model',
  series: 3,
  number: 5,
  title: 'A small transformer',
  kind: 'teaching',
  duration: 51,
  cameraSway: 0.25,                 // series3-plan.md: small text, labels stay steady
  beats: [
    { t: 0.8, end: 9.1, tag: '01 · BYTES AS TOKENS', caption: 'The model is a small transformer. Each byte is one token: 256 byte values plus two markers.',
      plain: 'The model is a small transformer. It reads each byte as one token: 256 byte values plus two markers.', terms: ['transformer', 'token'] },
    { t: 9.5, end: 19.9, tag: '02 · THE SEQUENCE', caption: 'It reads a start marker, the 128 input bytes and a separator, then writes the 128 output bytes one at a time.',
      plain: 'It reads a start marker, the 128 bytes before, and a separator. Then it guesses the 128 after, one byte at a time.' },
    { t: 20.3, end: 29.8, tag: '03 · THE GRID', caption: 'Same anatomy as before, smaller: 6 layers, 384 numbers per cell, 6 attention heads per layer, about 10.9 million weights.',
      plain: 'Inside, it is small: 6 layers and about 10.9 million weights, the numbers that training adjusts.', terms: ['layer', 'weights'] },
    { t: 30.2, end: 38.1, tag: '04 · LOOKING BACK', caption: 'Each output byte can <em class="a">attend</em> to every input byte and to the output bytes already written.',
      plain: 'For each byte it writes, it can look back at all input and earlier output. That is attention.', terms: ['attention'] },
    { t: 38.5, end: 48.9, tag: '05 · NO INTERPRETER', caption: 'It is never given the rules. Six layers cannot run 8,192 steps, so it has to learn what programs tend to do.',
      plain: 'It is never told the rules. Six layers cannot run 8,192 steps. Can it still learn what programs do?' },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 51, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
