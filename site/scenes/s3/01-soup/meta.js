// S3-01 meta: the soup. Beats and camera from docs/storyboards/s3-01-soup.md (captions and plain track verbatim).
// Plain data, no imports, deeply frozen. The numbers in the captions and plain text (64, 128, 8,192, 4,096) are
// fixed text; tests/unit/s3-01-soup-meta.test.mjs checks each against SERIES3.soup.
// Beats 01 and 02 (narrative rewrite, 2026-11-11) open the series: the frame and the part-one question, over the
// still field. The soup beats follow, each at its original time plus OPEN (cues.js, 23 s).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-01-soup',
  series: 3,
  number: 1,
  title: 'The soup',
  kind: 'teaching',
  duration: 71,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 12.6, tag: '01 · TWO PARTS', caption: 'This series has two parts, in a world whose rules are known exactly: whatever a model learns there can be checked against the truth.',
      plain: 'This series has two parts, set in a world whose rules we know exactly. So whatever a model learns here can be checked against the truth.' },
    { t: 13.0, end: 23.4, tag: '02 · THE QUESTION', caption: 'Part one: can a small model learn what a program will do from before-and-after examples alone, never shown the rules?',
      plain: 'Part one asks: can a small model learn what a program does from before-and-after examples alone, never told the rules?' },
    { t: 23.8, end: 31.7, tag: '03 · TAPES', caption: 'Start with thousands of <em>tapes</em>. Each is 64 random bytes. Nothing in them means anything yet.',
      plain: 'First, the world: thousands of tapes, each 64 random bytes. Nothing in them means anything yet.', terms: ['tape', 'byte'] },
    { t: 32.1, end: 41.6, tag: '04 · PAIR AND GLUE', caption: 'Each round, tapes pair up at random. A pair is glued end to end into one tape of 128 bytes.',
      plain: 'Each round, tapes pair up at random. Each pair is glued end to end into one tape of 128 bytes.' },
    { t: 42.0, end: 51.1, tag: '05 · RUN', caption: 'The glued tape runs as a <em>program</em> that reads and rewrites its own bytes, for at most 8,192 steps.',
      plain: 'The glued tape runs as a program: it reads and rewrites its own bytes, for at most 8,192 steps.', terms: ['program'] },
    { t: 51.5, end: 59.4, tag: '06 · SPLIT', caption: 'Then it is cut back into two tapes and returned to the soup. Nothing rewards copying, or anything else.',
      plain: 'Then it is cut in two and returned to the soup. Nothing rewards copying, or anything else.', terms: ['soup'] },
    { t: 59.8, end: 69.6, tag: '07 · NOISE', caption: 'A little noise: before each run, each byte has a 1 in 4,096 chance of being replaced.',
      plain: 'Before each run, each byte also has a 1 in 4,096 chance of being replaced. So what can a running tape do?' },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 71, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
