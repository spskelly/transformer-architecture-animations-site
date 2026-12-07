// S1-02 meta: one token, one column. Captions, tags and beat times are the storyboard's
// (docs/storyboards/s1-02-column.md), character for character (tests/unit/s1-02-column-meta.test.mjs).
// Plain data, no imports, deeply frozen. validateMeta (core/contract.js) checks it before anything is built.
//
// Camera keys: the storyboard's, with each key's stated intent kept. Values retuned after the visual loop
// are recorded in storyboard.md, Camera keyframes (and the reason).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-02-column',
  series: 1,
  number: 2,
  title: 'One token, one column',
  kind: 'teaching',
  duration: 36,
  beats: [
    { t: 0.8, end: 8.8, tag: '01 · ONE TOKEN', caption: 'Follow one token. Its 2,560 numbers sit in the bottom cell, fresh from the embedding table.', plain: "Follow one token's numbers up through the model. They start in the bottom box, called a cell.", terms: ['cell'] },
    { t: 9.2, end: 17.6, tag: '02 · 36 LAYERS', caption: 'Above it are 36 layers. Each layer reads the cell below it and produces the cell above.', plain: "Above it are 36 layers. Each layer reads the cell below it and makes the cell above.", terms: ['layer'] },
    { t: 18.0, end: 26.8, tag: '03 · ADDED, NOT REPLACED', caption: 'A layer does not overwrite the numbers. It computes a change and <em>adds</em> it back in.', plain: "A layer does not overwrite the numbers. It works out a change and adds it in." },
    { t: 27.2, end: 35.0, tag: '04 · RESIDUAL STREAM', caption: 'That running vector is the <em>residual stream</em>. Each cell is the stream at one layer.', plain: "That running total is the residual stream. Each cell is a snapshot of it. Next, every token.", terms: ['residual-stream'] },
  ],
  camera: [
    { t: 0, pos: [-3, -4, 14], target: [0, -4.5, 0] },     // close on the embedding cell
    { t: 8.8, pos: [-6, -2.5, 21.5], target: [0, -2.6, 0] },// ease back as the column starts to rise
    { t: 17.6, pos: [-7, -0.3, 27.6], target: [0, -0.8, 0] }, // the whole column in frame
    { t: 22, pos: [3, 0, 9], target: [0, -0.2, 0] },       // close on one mid-stack layer (row 5, y = -0.5) for the add
    { t: 27.2, pos: [4, -0.5, 25], target: [0, -1.2, 0] },// ease out of the close-up
    { t: 36, pos: [-6, 0.5, 29.5], target: [0, -0.6, 0] },   // wide, column centered
  ],
});
