// S5-07: Rows that repeat (Series 5, scene 7).
// Beats and camera keyframes match docs/storyboards/s5-07-rows-that-repeat.md verbatim.
export default {
  id: 's5-07-rows-that-repeat',
  series: 5,
  number: 7,
  title: 'Rows that repeat',
  kind: 'teaching',
  duration: 54,
  beats: [
    {
      t: 0.8,
      end: 9.2,
      tag: '01 · EACH ROW ONCE',
      plain: 'In Series 1, a word climbs every layer once, and each layer has its own weights.',
      caption: 'Qwen3-4B: 36 layers, each run once per forward pass, so 36 layer executions.',
    },
    {
      t: 9.6,
      end: 18.0,
      tag: '02 · SOME ROWS TWICE',
      plain: 'A newer model sends each word through a block of layers, then through that block again.',
      caption: 'SenseNova-Loop-9B (2026) stores 32 layers; <em>24 of them run twice</em> with the same weights.',
      terms: ['layer-execution'],
    },
    {
      t: 18.4,
      end: 26.8,
      tag: '03 · FIFTY-SIX STEPS',
      plain: 'So a word takes fifty-six steps through only thirty-two layers of weights.',
      caption: 'Counting from 1, rows 5 to 28 repeat; one pass is 56 layer <em>executions</em>.',
    },
    {
      t: 27.2,
      end: 35.6,
      tag: '04 · NOTHING ADDED',
      plain: "The second pass starts from the first pass's result. Nothing else is fed in.",
      caption: "Pass 2 takes pass 1's output as its input. The code injects nothing else.",
    },
    {
      t: 36.0,
      end: 44.4,
      tag: '05 · SAME WEIGHTS, MORE MEMORY',
      plain: 'Each pass keeps its own memory of earlier words, so the repeat costs extra memory.',
      caption: 'As coded: 14 <em class="a">attention caches</em>, not 8; 56 KB per token against 32 KB if shared.',
    },
    {
      t: 44.8,
      end: 53.0,
      tag: '06 · ONE LAYER, TWO DEPTHS',
      plain: "One layer's weights now do their work at two different depths.",
      caption: 'Looped layers: one set of weights, two executions, so two sets of activations per word.',
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 9.6, pos: [-4, 0, 22], target: [-2.2, 0, 0] },
    { t: 18.4, pos: [-5, 0, 24], target: [-2.2, 0, 0] },
    { t: 27.2, pos: [-4, 0.5, 18], target: [-2.2, 1.5, 0] },
    { t: 36.0, pos: [3, 0, 24], target: [1.5, 0, 0] },
    { t: 44.8, pos: [-4, 0, 22], target: [-2.2, 0, 0] },
    { t: 54, pos: [-4, 0, 22], target: [-2.2, 0, 0] },
  ],
};
