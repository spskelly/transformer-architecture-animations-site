// S1-09 meta: what is stored. Plain data, no imports, deeply frozen. validateMeta (core/contract.js)
// checks it before anything is built, including lintCaption on every caption.
// Beats and captions are the storyboard's (storyboard.md), character for character.
//
// Camera: the storyboard's six keys, each kept at its time and intent, plus hold keys (marked "hold")
// so the shot settles during a beat and moves between beats. hermitePath is Catmull-Rom, so without the
// holds the camera would drift toward the next beat's view through the whole beat. The 18.0, 26.8
// and 36.0 keys are moved (same intent) so the content fits above the caption zone (bottom 28%); the
// values and the reasons are in storyboard.md, "Camera keyframes (as built)".

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-09-what-is-stored',
  series: 1,
  number: 9,
  title: 'What is stored',
  kind: 'teaching',
  duration: 48,
  beats: [
    { t: 0.8, end: 8.6, tag: '01 · COMPUTED, THEN GONE', caption: 'Almost every cell is computed and thrown away microseconds later. The grid is never stored.',
      plain: 'Does the model keep the grid for the next token? No. Almost every cell is thrown away.' },
    { t: 9.0, end: 17.6, tag: '02 · AT 100,000 TOKENS', caption: 'Kept whole, a 100,000-token grid would be 36 x 2,560 x 100,000: 9.2 billion numbers, 18.4 GB.',
      plain: 'Kept whole, the grid for 100,000 tokens would be 18.4 gigabytes. Later tokens never need those cells again.' },
    { t: 18.0, end: 26.4, tag: '03 · THE KV CACHE', caption: 'What is kept is the <em class="a">KV cache</em>: the keys and values attention needs to look back.',
      plain: "What is kept is the KV cache: each token's keys and values, at every layer, for looking back.", terms: ['kv-cache'] },
    { t: 26.8, end: 35.6, tag: '04 · SHARED KEYS AND VALUES', caption: "Qwen3-4B's 32 query heads share 8 key/value heads. The cache is about 147 kB per token instead of 590 kB.",
      plain: "The model's 32 heads share 8 sets of keys and values: about 147 kilobytes per token, not 590.", terms: ['head'] },
    { t: 36.0, end: 47.0, tag: '05 · FOUR TIMES SMALLER', caption: 'At 100,000 tokens: 14.7 GB, not 59 GB. A large part of why long context is affordable.',
      plain: 'At 100,000 tokens: 14.7 gigabytes instead of 59. A large part of why long texts are affordable. So how is the cache used?' },
  ],
  camera: [
    { t: 0, pos: [-8, -2, 30], target: [0, -1, 0] },          // wide on the grid
    { t: 6.8, pos: [-7, -1.6, 28.4], target: [0, -1, 0] },     // hold: a slow push-in during the wave
    { t: 9.0, pos: [-14, 1, 34], target: [6, 0, 0] },        // pull back and left as the grid stretches right
    { t: 15.8, pos: [-13.4, 1.2, 33.2], target: [6.4, 0, 0] }, // hold while the readout writes
    { t: 18.0, pos: [8, 3, 26], target: [-0.5, -0.7, -2.5] }, // angle to see K and V slivers peel off behind the grid
    { t: 25.0, pos: [9, 3.4, 27], target: [-0.5, -0.7, -2.5] }, // hold, drifting a little right and up
    { t: 26.8, pos: [0, 1.4, 21], target: [0, 0.3, 0] },       // front-on for the head grouping diagram
    { t: 34.6, pos: [0, 1.2, 20.4], target: [0, 0.3, 0] },   // hold, a slow push-in
    { t: 36.0, pos: [-1, 0.6, 19.5], target: [1.2, 2.2, 0] }, // front-on for the two bars
    { t: 46.2, pos: [-0.8, 0.7, 18.9], target: [1.2, 2.2, 0] }, // hold (was 43.2; the scene runs 3 s longer for the plain hand-off)
    { t: 48, pos: [-8, -2, 30], target: [0, -1, 0] },         // wide (was 45)
  ],
});
