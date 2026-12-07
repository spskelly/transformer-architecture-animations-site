// S1-07 meta: inside one layer. Plain data, no imports, deeply frozen.
// Beats and captions are the storyboard's (storyboard.md), copied verbatim; the scene test pins them
// against the storyboard copy's beat table.
// Camera keys keep each storyboard key's intent; retuned after the first shot loop so the content sits
// above the caption zone (bottom 28 percent of the frame). Deviations from the storyboard keys are noted
// per key below and in the report.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's1-07-inside-a-layer',
  series: 1,
  number: 7,
  title: 'Inside one layer',
  kind: 'teaching',
  duration: 48,
  beats: [
    { t: 0.8, end: 8.8, tag: '01 · ONE LAYER, OPENED', caption: 'Open one layer of one column. Inside are two blocks, <em class="a">attention</em> then the <em>MLP</em>.',
      plain: 'Open one layer to see its weights. Inside are two blocks you know: attention, then the MLP.' },
    { t: 9.2, end: 18.4, tag: '02 · QUERIES, KEYS, VALUES', caption: '<em class="a">W_q</em>, <em class="a">W_k</em> and <em class="a">W_v</em> turn the stream into a query, a key and a value. Attention mixes values across columns.',
      plain: 'Three sets of weights turn the stream into a query, a key and a value. Attention mixes the values across columns.', terms: ['w-qkv', 'residual-stream'] },
    { t: 18.8, end: 26.8, tag: '03 · O_PROJ', caption: '<em class="a">o_proj</em> projects the attention result back into the residual stream, where it is added.',
      plain: 'A fourth set, o_proj, turns the attention result into 2,560 numbers and adds them to the stream.', terms: ['o-proj'] },
    { t: 27.2, end: 36.4, tag: '04 · GATE_PROJ AND UP_PROJ', caption: '<em>gate_proj</em> and <em>up_proj</em> widen the 2,560 numbers to 9,728. Those 9,728 values are the neurons.',
      plain: 'In the MLP, two more sets, gate_proj and up_proj, widen the 2,560 numbers to 9,728. Those are the neurons.', terms: ['gate-up-proj', 'neuron'] },
    { t: 36.8, end: 47.0, tag: '05 · DOWN_PROJ', caption: '<em>down_proj</em> narrows them back to 2,560. Only it and o_proj write into the stream.',
      plain: 'down_proj narrows them back to 2,560. Only it and o_proj write into the stream. After 36 layers of this, what comes out?', terms: ['down-proj'] },
  ],
  camera: [
    // Opening shot: the opened layer whole, as tight as it fits (storyboard [-6, 0, 27] -> [-0.5, 0, 0]; fix round 1
    // brought it from distance 27 to 24.5 so beat 01 labels reach 12 px; the runner lifts the target to 41 percent
    // from the top, so y -0.85 puts the input barcode above the caption and the output barcode inside the top edge).
    { t: 0, pos: [-3.4, -1.1, 24.5], target: [0.6, -0.85, 0] },
    { t: 8.2, pos: [-3.4, -1.1, 24.5], target: [0.6, -0.85, 0] },  // hold through beat 01 (added: without it the push began mid-beat and cut the diagram top)
    { t: 9.2, pos: [0, -2.8, 16], target: [0.2, -2.6, 0] },    // attention block, lower half, gate_proj and up_proj whole at the top edge (storyboard [0, -2.5, 16] -> [0.5, -2.8, 0])
    { t: 18.8, pos: [-4, -2.4, 15], target: [-2.0, -2.3, 0] }, // o_proj joining the stream (storyboard [-4, -1.5, 14] -> [-2.5, -1.8, 0])
    { t: 27.2, pos: [2.2, 1.35, 17], target: [1.2, 1.2, 0] },  // MLP block, upper half, wide enough for the 9,728 band (storyboard [2, 2.5, 18] -> [1, 2.2, 0])
    // Beat 05: both writers and the column label in one close shot, held to the end (storyboard [-3, 3.5, 15] -> [-1.5, 3.2, 0]
    // then a pull-back to the whole layer at 45; fix round 1 replaced the pull-back with a hold, because the pull-back
    // shrank the beat 05 labels to 8 px; 38.5 and 45 repeat this key so the camera is still from 38.5).
    { t: 36.8, pos: [0.4, 1.2, 18], target: [1.45, 0.9, 0] },
    { t: 38.5, pos: [0.4, 1.2, 18], target: [1.45, 0.9, 0] },
    { t: 48, pos: [0.4, 1.2, 18], target: [1.45, 0.9, 0] },   // was 45: the scene runs 3 s longer for the plain hand-off (narrative rewrite)
  ],
});
