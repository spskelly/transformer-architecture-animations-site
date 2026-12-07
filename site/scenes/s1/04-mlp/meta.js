// S1-04 meta: vertical flow, the MLP. Plain data, no imports, deeply frozen.
// Beats, captions and camera keys are the storyboard's (storyboard.md), copied verbatim;
// tests/unit/s1-04-mlp-meta.test.mjs pins them.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-04-mlp',
  series: 1,
  number: 4,
  title: 'Vertical flow, the MLP',
  kind: 'teaching',
  duration: 38,
  beats: [
    { t: 0.8, end: 9.0, tag: '01 · THE MLP', caption: 'Each layer has an <em>MLP</em>. It works on one cell at a time and never looks at other columns.', plain: "First, the way up. Each layer has an MLP. It works on one cell and never looks across.", terms: ['mlp'] },
    { t: 9.4, end: 18.6, tag: '02 · 9,728 NEURONS', caption: 'It widens the cell\'s 2,560 numbers into 9,728 <em>neurons</em>, then narrows back to 2,560 and adds the result.', plain: "It spreads the cell's 2,560 numbers out into 9,728 values called neurons, then squeezes them back down and adds the result.", terms: ['neuron'] },
    { t: 19.0, end: 27.8, tag: '03 · EVERY COLUMN', caption: 'Every column in a layer runs the same 9,728 neurons, each on its own input, so each lights up differently.', plain: "Each column in a layer uses the same neurons on its own numbers, so each lights up differently." },
    { t: 28.2, end: 37.0, tag: '04 · 350,208', caption: '36 layers of 9,728 neurons: 350,208 in total. None of them moves information between tokens.', plain: "350,208 neurons across 36 layers, and none moves information between tokens. So what does?" },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },      // same opening as scene 3, for continuity
    { t: 9.4, pos: [-3, 1.5, 15], target: [0, 0.2, 0] },  // close on row 6, column 3 as the cell opens
    { t: 18.6, pos: [0, 2.5, 17], target: [0, 0.2, 0] },  // straight on, wide enough for the exploded field
    { t: 23, pos: [4, 3.5, 25], target: [0, -0.6, 0] },   // along the row so all 7 fields show (retuned: storyboard [4, 3.5, 22] -> [0, 0.3, 0] put the tokens under the caption)
    { t: 28.2, pos: [-10, 2, 29], target: [0, 0, 0] },    // wide: full stack
    { t: 38, pos: [-9, -3, 31], target: [0, -1, 0] },     // back to the opening shot
  ],
});
