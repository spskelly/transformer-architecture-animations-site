// S5-08: Two tokens out (Series 5, scene 8).
// Beats and camera keyframes match docs/storyboards/s5-08-two-tokens-out.md verbatim.
export default {
  id: 's5-08-two-tokens-out',
  series: 5,
  number: 8,
  title: 'Two tokens out',
  kind: 'teaching',
  player: 'interactive',
  duration: 40,
  beats: [
    {
      t: 0.8,
      end: 6.4,
      tag: '01 · ONE WORD AT A TIME',
      plain: 'In Series 1, each step produced one next word.',
      caption: 'Standard decoding: one forward pass, one new column, one token.',
    },
    {
      t: 6.8,
      end: 14.4,
      tag: '02 · AN EXTRA LAYER',
      plain: 'Some models add one extra layer on top, built to guess one word further ahead.',
      caption: 'Qwen3.8-27B (2026) has one <em>multi-token prediction</em> layer, its config shows. DeepSeek-V3 has one too.',
      terms: ['multi-token-prediction'],
    },
    {
      t: 14.8,
      end: 23.6,
      tag: '03 · AS DEEPSEEK-V3 DESCRIBES IT',
      plain: "In training, the extra guess is meant to improve the main model, as DeepSeek's report describes.",
      caption: 'DeepSeek-V3 report: the module predicts one more token ahead in training, aiming to improve the main model.',
    },
    {
      t: 24.0,
      end: 32.6,
      tag: '04 · DROPPED, OR USED AS A DRAFT',
      plain: 'That report says it can be dropped when writing, or its guess checked by the main model.',
      caption: 'Per the report: dropped, or repurposed for <em>speculative decoding</em>, where the main model verifies a drafted token.',
      terms: ['speculative-decoding'],
    },
    {
      t: 33.0,
      end: 39.0,
      tag: '05 · A SEPARATE DRAFTER',
      plain: 'Another model drafts with a separate four-layer block instead.',
      caption: "Gemma 4 (2026): a separate 4-layer drafter reads the main model's cache.",
    },
  ],
  camera: [
    { t: 0, pos: [6, 2, 22], target: [4.4, 2, 0] },
    { t: 6.8, pos: [6, 4, 20], target: [4.4, 4, 0] },
    { t: 14.8, pos: [0, 3, 24], target: [0, 3, 0] },
    { t: 24.0, pos: [7, 3.5, 20], target: [5.5, 3.5, 0] },
    { t: 33.0, pos: [9, 3.5, 22], target: [7.5, 3.5, 0] },
    { t: 40, pos: [9, 3.5, 22], target: [7.5, 3.5, 0] },
  ],
};
