// S4-01: The cost of looking back (Series 4, scene 1).
// Beats and camera keyframes match docs/storyboards/s4-01-two-costs-across.md verbatim.
export default {
  id: 's4-01-two-costs-across',
  series: 4,
  number: 1,
  title: 'The cost of looking back',
  kind: 'teaching',
  player: 'interactive',
  duration: 44,
  beats: [
    {
      t: 0.8,
      end: 8.4,
      tag: '01 · THE SAME GRID',
      plain: 'This is the grid from Series 1: one column per word, one row per layer.',
      caption: 'Qwen3-4B, from Series 1: 36 layers, 2,560 numbers per cell, one column per token.',
    },
    {
      t: 8.8,
      end: 17.8,
      tag: '02 · COST ONE: MEMORY',
      plain: 'First cost: memory. Each layer keeps a key and a value for every word so far.',
      caption: 'Memory: the <em class="a">KV cache</em> costs 144 KB per token, 14.7 GB at 100,000 tokens.',
    },
    {
      t: 18.2,
      end: 26.6,
      tag: '03 · IT GROWS WITH EVERY WORD',
      plain: 'Each new word adds one more key and value at every layer. The growth is steady.',
      caption: 'Per layer per token, Qwen3-4B caches 2,048 numbers; without head sharing, 8,192.',
    },
    {
      t: 27.0,
      end: 36.0,
      tag: '04 · COST TWO: COMPUTE',
      plain: 'Second cost: compute. Every word scores every earlier word, so work grows with length squared.',
      caption: 'Compute: about 5 billion operations per head per layer at 100,000 tokens; grows with length squared.',
    },
    {
      t: 36.4,
      end: 43.0,
      tag: '05 · THE QUESTION',
      plain: 'So how do newer models make looking back cheaper?',
      caption: 'Series 4 starts with the cache: keep less of it per word.',
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 8.8, pos: [-12, 0, 33], target: [3, 0, -2] },
    { t: 18.2, pos: [-10, 0, 30], target: [3, 0, -2] },
    { t: 27.0, pos: [-2, 3.5, 21], target: [0, 1.2, 0] },
    { t: 36.4, pos: [0, 0.5, 28], target: [2, 0.5, 0] },
    { t: 44, pos: [0, 0.5, 28], target: [2, 0.5, 0] },
  ],
};
