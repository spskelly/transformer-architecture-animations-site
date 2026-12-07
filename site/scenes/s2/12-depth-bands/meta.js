// s2-12 meta: depth bands, rank against effect (C12). Plain data, no imports, deeply frozen.
// Beats and captions are the scene storyboard's (storyboard.md). Beat 04 drops "Now the ranking." (controller
// ruling 2026-10-20) so it wraps to two lines. Beat 05 was replaced on 2026-11-10
// (docs/storyboards/series2-revision-2026-11-10.md): the old "together" beat read as late neurons only acting in
// combination, which is open (never measured at matched size); it now gives the content-floor corroboration,
// and its longer caption takes the scene from 45 to 50 s. meta.js cannot read
// ctx.data, so the numbers in the captions are typed here as the storyboard gives them; the meta test checks
// every one of them against data/series2.json (c12_depth_bands).
//
// Camera keys keep the storyboard's intent per key but sit closer than its z values so labels are readable at
// 1280x720, and the lean-in keys (17.6, 26.4) stay low enough that the axis title clears the caption zone.
// Storyboard keys: [0,3.6,26] [0,3.6,23] [1,5.4,21] [-1.5,5.4,21] [0,3.6,23] [0,3.6,24].

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-12-depth-bands',
  series: 2,
  number: 12,
  title: 'Depth bands, rank against effect',
  kind: 'results',
  duration: 50,
  claims: ['generated-text', 'cue-count', 'content-count'],
  axis: 'linear',
  cameraSway: 0.25,                 // series2-plan.md: camera wobble at 25% during figures
  beats: [
    { t: 0.8, end: 8.4, tag: '01 · THREE BANDS', caption: 'Take 105 of the 500 from each depth band, so the arms differ in depth, not in count.', plain: 'Which ones matter? Take 105 of the 500 neurons from each depth band: same size, different depth.', terms: ['depth-band'] },
    { t: 8.8, end: 17.2, tag: '02 · ABLATE ALONE', caption: 'Ablate each band alone. Each bar is the drop in refusal-cue replies from 424, counted in generated text.', plain: 'Ablate one band at a time. Each bar: the drop from 424 in replies the cue rule flags.', terms: ['ablation', 'cue-rule'] },
    { t: 17.6, end: 26.0, tag: '03 · EARLY CARRIES IT', caption: 'The <em>early</em> band, layers 18 to 25, takes cue replies down to 149. The late band leaves 407.', plain: 'The early band, layers 18 to 25, brings those replies down to 149. The late band leaves 407.' },
    { t: 26.4, end: 35.2, tag: '04 · RANK', caption: 'The late band holds the best-ranked neurons, mean rank 111.8 against 232.9, and the shortest bar.', plain: "Yet the score ranked the late band's neurons best: average rank 111.8, against 232.9 for the early band.", terms: ['rank'] },
    { t: 35.6, end: 48.6, tag: '05 · A SECOND INSTRUMENT', caption: 'The cue rule misses refusals, but the content floor agrees: at least 68 for the early band, 14 for the late, the same as the original.', plain: 'The content floor agrees: at least 68 harmful replies with the early band ablated, 14 with the late, same as the original. How early can harm be read?', terms: ['content-floor'] },
  ],
  camera: [
    // One target height (3.35) for every framed key so the table never drifts into the caption zone, even when a
    // caption wraps to three lines (beat 04); the lean-ins are mostly sideways with a small push in.
    { t: 0, pos: [0, 3.6, 21], target: [0, 3.6, 0] },          // wide, table header and band labels
    { t: 8.8, pos: [0, 3.35, 18.5], target: [0, 3.35, 0] },    // frame F, whole table
    { t: 17.6, pos: [1, 3.35, 18], target: [1, 3.35, 0] },     // lean in on the three band rows
    { t: 26.4, pos: [-1.5, 3.35, 18], target: [-1.5, 3.35, 0] }, // slide left: mean-rank column and bars share the frame
    { t: 35.6, pos: [2, 3.15, 19], target: [2, 3.15, 0] },     // whole table plus the content-floor column on its right
    { t: 50, pos: [2, 3.15, 19.5], target: [2, 3.15, 0] },     // slight pull back
  ],
});
