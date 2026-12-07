// S1-06 meta: cells vs weights. Plain data, no imports, deeply frozen. validateMeta (core/contract.js)
// checks it before anything is built, including lintCaption on every caption.
// Beats and captions are the storyboard's, character for character (docs/storyboards/s1-06-cells-vs-weights.md),
// except beat 02's caption, reworded by the owner's ruling in fix round 1 (2026-10-20): the draft "every cell
// changes" overstated it, since a repeated token ("the", ".") gives an identical embedding cell.
//
// Deviations from the storyboard (also in storyboard.md, Camera keyframes, and the scene report):
//   - Camera keys keep their times and intent but are retuned so the token labels and both slabs clear
//     the caption zone (bottom 28% of the frame; FOV 38 and the runner's 9% VIEW_OFFSET put the target
//     41% from the top). The storyboard's keys put the token row under the caption at 9.4 and 27.6 s,
//     rows emb and 1 under it at 18.4 s, and the readout above the frame once the slab is kept in view
//     at 23 s. Keys 0 and 36 move back about 2 units so both slabs and the prompt tag fit at the end.
//     Keys at 15.6 and 17.9 s (added) hold the whole-grid shot through the beat-02 wave and its final hold,
//     and the close-up key moves from 18.4 to 19.4 s (fix round 1: at 18.4 the push-in started during
//     beat 02's hold, cropping the top rows and the prompt tag). It lands as the first arrows finish (19.6 s).
//     Measured at 1280x720 (the binding size: the caption block is 28% of the height there).
//   - The "about 4 billion weights" readout is anchored by its left edge at (8.5, 3, 0), so it does not
//     overlap the grid's last column (a centred sprite there would start at about x = 6).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-06-cells-vs-weights',
  series: 1,
  number: 6,
  title: 'Cells vs weights',
  kind: 'teaching',
  duration: 36,
  beats: [
    { t: 0.8, end: 9.0, tag: '01 · ACTIVATIONS', caption: 'Every cell so far is an <em>activation</em>: what the model is computing about this one prompt.',
      plain: 'Up and across fill the grid. Every number in it is an activation, worked out for this text.', terms: ['activation'] },
    { t: 9.4, end: 18.0, tag: '02 · NEW PROMPT', caption: 'Change the prompt and the activations change. They are temporary and specific to that input.',
      plain: 'Change the text and the activations change. They are temporary, and they belong to that one input.' },
    { t: 18.4, end: 27.2, tag: '03 · THE WEIGHTS', caption: 'The model itself is its <em>weights</em>: about 4 billion fixed numbers that turn each cell into the next.',
      plain: 'So where is the model? In its weights: about 4 billion fixed numbers that turn each cell into the next.', terms: ['weights'] },
    { t: 27.6, end: 35.0, tag: '04 · SAME FOR EVERY PROMPT', caption: 'Weights do not change while the model runs. They stay fixed until someone retrains or edits them.',
      plain: 'Weights stay fixed while the model runs, until someone retrains or edits them. Next: where they sit.' },
  ],
  camera: [
    { t: 0, pos: [-8, -2.2, 32.2], target: [0, -1.2, 0] },     // wide (storyboard [-8, -2, 30] -> [0, -1, 0])
    { t: 9.4, pos: [-4, 0, 31], target: [0, -0.7, 0] },        // whole grid for the prompt swap (storyboard [-4, 0, 25] -> [0, -0.5, 0])
    { t: 15.6, pos: [-2.5, 0.3, 30.6], target: [0, -0.75, 0] }, // added: hold the whole grid until the wave ends (15.5 s)
    { t: 17.9, pos: [-2.5, 0.3, 30.6], target: [0, -0.75, 0] }, // added: hold through beat 02's end, tag in frame
    { t: 19.4, pos: [-3.6, -4.0, 16.8], target: [-2.6, -4.5, 0] }, // close on rows emb to 4, columns 0 to 3 (storyboard 18.4 s, [-2, -1.5, 15] -> [-1, -2, 0])
    { t: 23, pos: [4.5, -2.1, 24.5], target: [2.5, -2.75, 0] }, // drift right along the same rows, readout in frame (storyboard [3, -0.5, 16] -> [0, -1.5, 0])
    { t: 27.6, pos: [5, 1, 32.4], target: [0, -1.1, 0] },      // pull back for the second swap (storyboard [5, 2, 24] -> [0, -0.5, 0])
    { t: 36, pos: [-8, -2.2, 32.2], target: [0, -1.2, 0] },     // wide (storyboard [-8, -2, 30] -> [0, -1, 0])
  ],
});
