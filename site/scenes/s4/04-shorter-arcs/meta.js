// S4-04: Shorter arcs (Series 4, scene 4).
// Beats and camera keyframes match docs/storyboards/s4-04-shorter-arcs.md verbatim.
export default {
  id: 's4-04-shorter-arcs',
  series: 4,
  number: 4,
  title: 'Shorter arcs',
  kind: 'teaching',
  duration: 50,
  beats: [
    {
      t: 0.8,
      end: 8.4,
      tag: '01 · LOOK ONLY NEARBY',
      plain: 'Another fix: in most layers, let each word look back only a short distance.',
      caption: 'Sliding-window attention: each token attends only to the most recent tokens in a <em class="a">window</em>.',
      terms: ['window'],
    },
    {
      t: 8.8,
      end: 16.6,
      tag: '02 · FIVE SLIDING, ONE FULL',
      plain: 'Here five layers in six look only nearby. The sixth looks all the way back.',
      caption: 'Gemma 4 31B (2026): 60 layers, five sliding then one full, window 1,024 tokens.',
    },
    {
      t: 17.0,
      end: 24.8,
      tag: '03 · A CAPPED STRIP',
      plain: 'A sliding layer only needs the last stretch of words, so its memory stops growing.',
      caption: 'Sliding layers cache at most 1,024 tokens. Only the 10 full layers keep growing.',
    },
    {
      t: 25.2,
      end: 32.8,
      tag: '04 · WHAT STILL GROWS',
      plain: 'Past the window, only the full layers add to the cache as the text grows.',
      caption: 'Past the window, the 10 full layers add 80 KB per token at bf16.',
    },
    {
      t: 33.2,
      end: 41.2,
      tag: '05 · PASSED ALONG',
      plain: 'Distant words can still connect: layers pass along what they gathered, a window further each time.',
      caption: 'After L layers a token can influence positions up to L times 1,024 tokens away.',
    },
    {
      t: 41.6,
      end: 49.0,
      tag: '06 · WHAT IT GIVES UP',
      plain: 'The trade: a sliding layer cannot look straight past its window.',
      caption: 'Only full layers see far back directly. Gemma 3 used the same ratio.',
    },
  ],
  camera: [
    { t: 0, pos: [-9, -3, 31], target: [0, -1, 0] },
    { t: 8.8, pos: [-3, 1, 26], target: [0, 0, 0] },
    { t: 17.0, pos: [7, 2.5, 25], target: [0, -0.5, -3] },
    { t: 25.2, pos: [7, 2.5, 25], target: [0, -0.5, -3] },
    { t: 33.2, pos: [-2, 1.5, 22], target: [0, 0.5, 0] },
    { t: 41.6, pos: [0, 0.5, 26], target: [0, 0.5, 0] },
    { t: 50, pos: [-9, -3, 31], target: [0, -1, 0] },
  ],
};
