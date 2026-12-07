// S5-01: Every neuron, once (Series 5, scene 1).
// Beats and camera keyframes match docs/storyboards/s5-01-two-costs-up.md verbatim.
export default {
  id: 's5-01-two-costs-up',
  series: 5,
  number: 1,
  title: 'Every neuron, once',
  kind: 'teaching',
  player: 'interactive',
  duration: 44,
  beats: [
    {
      t: 0.8,
      end: 7.6,
      tag: '01 · THE GRID, AGAIN',
      plain: 'Here is the Series 1 grid again, back to the way it started.',
      caption: 'Qwen3-4B: 36 layers, 2,560 numbers per cell, one column per token.',
    },
    {
      t: 8.0,
      end: 14.8,
      tag: '02 · EVERY NEURON',
      plain: "In every layer, every word uses all of the layer's neurons.",
      caption: "Each layer's MLP has 9,728 <em>neurons</em>, all run for every token.",
    },
    {
      t: 15.2,
      end: 21.6,
      tag: '03 · ONCE',
      plain: 'Each layer runs once: a word climbs the stack a single time.',
      caption: '36 layers, each run once per token: 350,208 neurons in all.',
    },
    {
      t: 22.0,
      end: 28.4,
      tag: '04 · ONE STREAM',
      plain: "Each layer adds its result into one stream for the word's column.",
      caption: 'Each layer adds its output into one <em>residual stream</em> per column.',
    },
    {
      t: 28.8,
      end: 36.0,
      tag: '05 · THREE THINGS',
      plain: 'This series changes those three things: every neuron, once, and one stream.',
      caption: 'Series 5 varies each: which neurons run, how often, and how the stream works.',
    },
    {
      t: 36.4,
      end: 42.8,
      tag: '06 · THE QUESTION',
      plain: 'What changes when that stops being true?',
      caption: 'Every neuron, once, one stream. What changes when that stops being true?',
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 8.0, pos: [-1, 0.6, 20], target: [1, 1.8, 0] },
    { t: 15.2, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 22.0, pos: [-3, -1, 24], target: [-2, 0, 0] },
    { t: 28.8, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 36.4, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 44, pos: [-9, -3, 31], target: [0, -1, 0] },
  ],
};
