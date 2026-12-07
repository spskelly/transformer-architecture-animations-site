// S1-03 meta: many tokens, the grid. The reference scene, matching the approved spike
// (reference/spike-scene3.html) with its times doubled. Plain data, no imports, deeply frozen.
// Captions and tags are the spike's, except beats 02 and 03, whose captions were reworded in the narrative rewrite (tests/unit/s1-03-meta.test.mjs).
//
// Camera: the spike's KEYS with times doubled. Keys 10, 14 and 23 are retuned so the grid clears
// the caption at the beat midpoints (storyboard.md, Camera keyframes, has the values, the spike's
// originals and the measured clearances).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-03-grid',
  series: 1,
  number: 3,
  title: 'Many tokens, the grid',
  kind: 'teaching',
  duration: 32,
  beats: [
    { t: 0.8, end: 9.6, tag: '01 · THE GRID', caption: 'Every token gets its own <em>column</em>. Every layer is a row.', plain: "Now every token at once. Each gets its own column, and each layer is a row. This is the grid.", terms: ['column', 'grid'] },
    { t: 10.0, end: 18.8, tag: '02 · VERTICAL', caption: 'A token never moves to another <em>column</em>. Its numbers climb that column, layer by layer, from bottom to top.', plain: "A token never leaves its column. Its numbers climb that column from bottom to top." },
    { t: 19.6, end: 26.0, tag: '03 · HORIZONTAL', caption: 'Attention is the only thing that moves information <em class="a">across</em> columns, and only from earlier tokens to later ones.', plain: "Only attention moves information across columns, and only from earlier tokens to later ones.", terms: ['attention'] },
    { t: 26.4, end: 31.0, tag: '04 · TWO FLOWS', caption: 'Vertical is what a position <em>computes</em>. Horizontal is what it <em class="a">looks at</em>.', plain: "Two flows: up and across. What happens going up?" },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },      // wide, low, left
    { t: 10, pos: [-5, 1, 26], target: [0, -0.6, 0] },    // settle on the whole grid
    { t: 14, pos: [-5, -3, 26], target: [-2.2, -0.8, 0] }, // close on column 2 ("sat")
    { t: 19, pos: [0, 2, 28], target: [0, 0, 0] },        // pull back for attention
    { t: 23, pos: [6, 3, 27], target: [1, -0.5, 0] },     // swing right toward the attention source
    { t: 26, pos: [3, 3, 31], target: [0, 0, 0] },        // wide for the closing beat
    { t: 32, pos: [-9, -3, 31], target: [0, -1, 0] },     // back to the opening shot
  ],
});
