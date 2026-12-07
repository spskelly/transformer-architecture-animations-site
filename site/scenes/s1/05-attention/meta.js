// S1-05 meta: horizontal flow, attention. Plain data, no imports, deeply frozen. Captions, tags and beat
// times are the storyboard's (storyboard.md), character for character; tests/unit/s1-05-attention-scene.test.mjs
// pins them.
//
// Camera: the storyboard keys are the starting points. Retuned after the first screenshot loop so the focus
// row (row 7) clears the caption zone (bottom 28%) at every beat midpoint and final hold; each key keeps its
// stated intent. Values and reasons are in storyboard.md, Camera keyframes.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-05-attention',
  series: 1,
  number: 5,
  title: 'Horizontal flow, attention',
  kind: 'teaching',
  duration: 44,
  beats: [
    { t: 0.8, end: 9.2, tag: '01 · LOOKING BACK', caption: 'At every layer, each position can pull in information from earlier columns. This is <em class="a">attention</em>.', plain: "Now the flow across. At every layer, each token can pull in information from earlier columns. This is attention.", terms: ['attention'] },
    { t: 9.6, end: 18.8, tag: '02 · QUERY AND KEYS', caption: 'The position sends out a <em class="a">query</em>. It and every earlier position offer a <em class="a">key</em>. Better matches get more weight.', plain: "A token asks with a query. It and each earlier token answer with a key. Better matches get more weight.", terms: ['query', 'key'] },
    { t: 19.2, end: 28.0, tag: '03 · PULLING VALUES', caption: 'It then takes a weighted mix of their <em class="a">values</em> and adds that mix to its own stream.', plain: "Those tokens also offer values. The asking token takes a weighted mix and adds it to its own stream.", terms: ['value'] },
    { t: 28.4, end: 35.4, tag: '04 · NEVER AHEAD', caption: 'Later positions are masked out. Information moves from earlier tokens to later ones, never back.', plain: "Later tokens are hidden from it. Information moves from earlier tokens to later ones, never back." },
    { t: 35.8, end: 43.4, tag: '05 · MANY HEADS', caption: 'Each layer runs 32 heads, each with its own pattern. Nothing else moves information between columns.', plain: "Each layer has 32 heads, each looking back its own way. Which numbers are the model itself?", terms: ['head'] },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },       // same opening as scene 3
    { t: 9.6, pos: [-2, 3.5, 19], target: [0, 1.2, 0] },   // row 7 (y = 1.5) across columns 0 to 5
    { t: 19.2, pos: [1.5, 3.2, 18.5], target: [-1.2, 1.5, 0] }, // lower and closer, arcs in depth (retuned twice: column 0 cut off)
    { t: 28.4, pos: [7, 3, 18], target: [3, 1.2, 0] },     // toward columns 5 and 6 for the blocked arc (retuned: wider, so beat 03's hold keeps column 0)
    { t: 35.8, pos: [3, 5.5, 24], target: [2, 1.2, 0] },    // wide for many heads and rows (retuned: closer, higher, right of centre for the heads label)
    { t: 44, pos: [-9, -3, 31], target: [0, -1, 0] },      // back to the opening shot
  ],
});
