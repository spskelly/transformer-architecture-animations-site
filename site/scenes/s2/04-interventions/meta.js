// s2-04 meta: three kinds of intervention (teaching). Beats and captions are copied verbatim from the storyboard
// (docs/storyboards/s2-04-interventions.md). Plain data, no imports, deeply frozen: meta cannot read ctx.data, so
// every number in a caption is pinned against data/series2.json by tests/unit/s2-04-interventions-meta.test.mjs.
//
// Deviations from the storyboard (also listed in the scene copy of the storyboard):
//   - Camera: a hold key closes every beat, so the move to the next beat starts only at the beat's end, after its
//     final hold (lesson 11). Positions retuned after the screenshot loop so every label draws at least 12 px of
//     glyph at 1280x720 and the figure stays above the caption zone; each key keeps its stated intent.
//     Beat 02 is not a close shot: a near-whole-grid view (distance about 26) so the row labels, the inset and
//     its notes all fit. Beats 01 to 04 sit at z 25 to 26.5 so every label keeps a 40 px side margin at its hold
//     (review round 2). Beat 05 sits at z 22, not 34, and holds there (the storyboard drifts 34 to 35).
//   - Beat 05's tag sits under the left mini grid, with an accent outline on that grid's 18 to 25 row.
//   - Neuron field: the true band counts over the 18 real layers 18 to 35, drawn in ONE column (column 4) as 1 in 2
//     neurons (instance budget: 7 full columns were 1.2M quads), tagged "picture: 1 in 2 neurons drawn"; the
//     other columns are plain cells, "same set in every column". Passes assertSparse un-loosened. The per-layer
//     split inside a band and the positions are illustrative and say so on screen.
//   - Magnifier: drawn as a local inset (NEEDS-CORE.md item 2), because a one-layer field of layer 34 at its true
//     69 of 9,728 is over assertSparse's global bound; it is checked against the row's own bound (allowedRowLit).
// cameraSway 0.3: labels and the inset stay steady in the close shot.
// Narrative rewrite (2026-11-11): each beat has a plain caption (the default track) and glossary terms. Timings are
// unchanged. The depth counterweight stays in the beat 05 detail caption; plain beat 05 makes no depth claim.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-04-interventions',
  series: 2,
  number: 4,
  title: 'Three kinds of intervention',
  kind: 'teaching',
  duration: 45,
  claims: ['sparsity'],
  cameraSway: 0.3,
  beats: [
    {
      t: 0.8, end: 8.8, tag: '01 · SAME GRID', caption: 'Three ways to intervene, on the same grid. First, the 500 neurons: specific units, pinned.',
      plain: 'Three ways to intervene, on one grid. First, the one we just saw: ablating the 500 neurons.',
      terms: ['the-500'],
    },
    {
      t: 9.2, end: 18.0, tag: '02 · 500 DOTS', caption: 'They sit only in layers 18 to 35, the same indices in every column. About <em>1 in 700</em> neurons.',
      plain: 'They sit only in layers 18 to 35, the same ones in every column: about 1 in 700 neurons.',
      terms: ['layer', 'column'],
    },
    {
      t: 18.4, end: 26.8, tag: '03 · THE FLOOD', caption: 'Direction ablation is not dots. It subtracts the direction from <em>every cell</em>, every layer, every position.',
      plain: 'The second way is a flood: subtract the direction from every cell, every layer, every position.',
      terms: ['cell'],
    },
    {
      t: 27.2, end: 35.6, tag: '04 · THE EDGES', caption: 'Weight edits change no cells. They alter the 72 matrices that write into the stream, so the edit is permanent.',
      plain: 'The third way, a weight edit, changes no cells. It permanently rewrites 72 tables of the model\'s weights.',
      terms: ['weight-edit'],
    },
    {
      t: 36.0, end: 44.0, tag: '05 · SIDE BY SIDE', caption: 'More of the 500 sit high, but the low layers carry the effect. Side by side: dots, flood, edges.',
      plain: 'Side by side: dots, flood, edges. One more choice: where to read, and where to change.',
    },
  ],
  camera: [
    { t: 0, pos: [-6, -0.3, 26.5], target: [0, -0.3, 0] },      // wide on the Series 2 grid
    { t: 8.8, pos: [-6, -0.3, 26.5], target: [0, -0.3, 0] },    // hold: the fields have faded in (4.4 to 6.4 s)
    { t: 10.2, pos: [1.4, 1.2, 26.3], target: [0.6, 0.6, 0] }, // on the band rows and the magnifier above them
    { t: 18.0, pos: [1.4, 1.2, 26.3], target: [0.6, 0.6, 0] }, // hold: the link across all 7 columns has shown
    { t: 19.4, pos: [0, 0.6, 25], target: [0, -0.2, 0] },     // whole grid for the flood
    { t: 26.8, pos: [0, 0.6, 25], target: [0, -0.2, 0] },     // hold: the flood has reached the top row
    { t: 28.2, pos: [-3.5, 0, 26], target: [0.2, -0.5, 0] },  // angled so the strokes between rows read as lines
    { t: 35.6, pos: [-3.5, 0, 26], target: [0.2, -0.5, 0] },  // hold: every stroke and count label has drawn
    { t: 37.0, pos: [0, 1.6, 22], target: [0, 1.4, 0] },      // wide: three mini grids
    { t: 45, pos: [0, 1.6, 22], target: [0, 1.4, 0] },        // hold
  ],
});
