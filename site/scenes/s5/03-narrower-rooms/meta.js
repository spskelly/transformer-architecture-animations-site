// S5-03: Narrower rooms, more of them (Series 5, scene 3).
// Beats and camera keyframes match docs/storyboards/s5-03-narrower-rooms.md verbatim.
export default {
  id: 's5-03-narrower-rooms',
  series: 5,
  number: 3,
  title: 'Narrower rooms, more of them',
  kind: 'teaching',
  duration: 50,
  beats: [
    {
      t: 0.8,
      end: 8.4,
      tag: '01 · STILL FULL WIDTH',
      plain: "Experts save work, but each chosen expert still handles the word's full set of numbers.",
      caption: 'Standard MoE experts run at full width. Kimi K3 (2026) is 7,168 numbers wide.',
    },
    {
      t: 8.8,
      end: 16.4,
      tag: '02 · SQUEEZE FIRST',
      plain: "So the word's numbers are squeezed to half their length before the experts begin.",
      caption: 'Kimi K3, <em>LatentMoE</em>: a down-projection takes 7,168 numbers to 3,584 first.',
      terms: ['projection'],
    },
    {
      t: 16.8,
      end: 24.4,
      tag: '03 · WORK NARROW, WIDEN BACK',
      plain: 'The chosen experts work on the short version. Then the result is widened back.',
      caption: 'Experts run at width 3,584 (3,584 to 3,072 to 3,584). An up-projection restores 7,168.',
    },
    {
      t: 24.8,
      end: 32.4,
      tag: '04 · SOME PARTS STAY FULL',
      plain: 'The router and the shared experts, which every word uses, stay at full size.',
      caption: 'The router reads the full 7,168 numbers. The 2 shared experts stay full width.',
    },
    {
      t: 32.8,
      end: 40.4,
      tag: '05 · MORE ROOMS',
      plain: 'The saved work pays for more experts, and more of them chosen for each word.',
      caption: 'Kimi K3: 896 experts, 16 chosen per token, 1 in 56, plus 2 shared.',
    },
    {
      t: 40.8,
      end: 49.0,
      tag: '06 · THE COST',
      plain: 'The cost: every word now pays for one squeeze down and one stretch back up.',
      caption: 'Every token pays a down-projection and an up-projection. Nemotron 3 Super squeezes 4x: 4,096 to 1,024.',
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 8.8, pos: [2, 0.5, 15], target: [2.2, 0.5, 0] },
    { t: 16.8, pos: [1, 0.8, 14], target: [2.2, 0.5, 0] },
    { t: 24.8, pos: [1, 1.2, 15], target: [2.2, 0.5, 0] },
    { t: 32.8, pos: [-1, 0.8, 16], target: [2.2, 0.5, 0] },
    { t: 40.8, pos: [0, 0.8, 18], target: [2.2, 0.5, 0] },
    { t: 50, pos: [-9, -3, 31], target: [0, -1, 0] },
  ],
};
