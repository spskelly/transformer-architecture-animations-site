// S1-01 meta: tokens become numbers. Plain data, no imports, deeply frozen.
// Captions, tags and beat times are the storyboard's (docs/storyboards/s1-01-tokens.md), character for
// character; tests/unit/s1-01-tokens-meta.test.mjs parses the storyboard table and compares.
// Camera: the storyboard's keys (same times and intent); any retuned value is listed in storyboard.md.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-01-tokens',
  series: 1,
  number: 1,
  title: 'Tokens become numbers',
  kind: 'teaching',
  duration: 36,
  beats: [
    { t: 0.8, end: 8.6, tag: '01 · TOKENS', caption: 'A model picks the next token. It never reads letters: text is cut into <em>tokens</em>, each with an ID number.', plain: "How does a model guess the next word? First, the text is cut into pieces called tokens.", terms: ['token'] },
    { t: 9.0, end: 17.6, tag: '02 · THE TABLE', caption: 'Qwen3-4B, the model in this series, has a table with one row for each of about 152,000 tokens.', plain: "Our model keeps a table, the embedding table, with a row for each of about 152,000 tokens.", terms: ['embedding-table'] },
    { t: 18.0, end: 26.6, tag: '03 · LOOKUP', caption: "A token's ID picks its row. Row 4821 for ID 4821. Nothing is calculated, it is only a lookup.", plain: "Each token's ID picks its row: row 4821 for ID 4821. Nothing is calculated. It is only a lookup.", terms: ['token-id'] },
    { t: 27.0, end: 35.0, tag: '04 · 2,560 NUMBERS', caption: 'Each token now holds 2,560 numbers. These rows become the bottom row of the grid.', plain: "Each token now holds 2,560 numbers. Next question: what does the model do with one token's numbers?" },
  ],
  camera: [
    { t: 0, pos: [0, 3, 20], target: [0, 2.5, 0] },       // front-on to the sentence
    { t: 8.6, pos: [-3, 3.5, 18], target: [0, 2.5, 0] },  // slight drift left as chips separate
    { t: 17, pos: [9, 5.5, 24], target: [0, 2.6, -5] },   // swing right to show the table slab in depth (retuned: storyboard [9, 4, 22] -> [0, 0.5, -5] put the slab top and its label out of frame)
    { t: 24, pos: [4, 4, 19], target: [1, 3.2, -3] },     // closer on the highlighted rows sliding out (retuned: storyboard [4, 1, 16] -> [1, 0, -3] lost the upper rows above the frame)
    { t: 30, pos: [-4, -2, 22], target: [0, -3.5, 0] },   // down to the assembled embedding row
    { t: 36, pos: [-8, 0, 34], target: [0, -0.3, 0] },    // wide, grid outline faintly above, hands off to scene 2 (retuned: storyboard [-8, -2, 28] -> [0, -2, 0] clipped the top outline row and its "36" label)
  ],
});
