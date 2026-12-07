// S4-05: Chosen arcs (Series 4, scene 5).
// Beats and camera keyframes match docs/storyboards/s4-05-chosen-arcs.md verbatim.
export default {
  id: 's4-05-chosen-arcs',
  series: 4,
  number: 5,
  title: 'Chosen arcs',
  kind: 'teaching',
  duration: 54,
  beats: [
    {
      t: 0.8,
      end: 9.6,
      tag: '01 · LOOK EVERYWHERE, CHEAPLY',
      plain: 'A different idea: take a quick, cheap glance back at every earlier word first.',
      caption: 'Origin: DeepSeek-V3.2 (2025). A lightning <em class="a">indexer</em> scores every earlier token, with few heads and low precision.',
      terms: ['indexer'],
    },
    {
      t: 10.0,
      end: 19.2,
      tag: '02 · ONLY THE TOP SCORES',
      plain: 'Only the highest-scoring words get full attention. All the others are skipped for this word.',
      caption: 'Kimi K3.1 Pro (2026) does this on its 24 attention layers: up to 2,048 keys per query.',
    },
    {
      t: 19.6,
      end: 28.0,
      tag: '03 · TWO PERCENT',
      plain: 'In a text of 100,000 words, that is about two thousand words, roughly two percent.',
      caption: 'At 100,000 tokens, 2,048 is about 2% of earlier tokens. Each query chooses its own set.',
    },
    {
      t: 28.4,
      end: 37.6,
      tag: '04 · THE CACHE STAYS',
      plain: 'The memory does not shrink: every word stays stored, since any might be picked later.',
      caption: 'Nothing leaves the cache; the indexer adds a 128-number key per token per layer, as served by vLLM.',
    },
    {
      t: 38.0,
      end: 46.4,
      tag: '05 · WHAT SHRINKS',
      plain: 'What shrinks is the work: each new word reads and computes over far fewer words.',
      caption: 'The saving is in what each new token reads and computes, not in cache size.',
    },
    {
      t: 46.8,
      end: 53.0,
      tag: '06 · CHOOSING BLOCKS',
      plain: 'Another design picks groups of four words instead of single words.',
      caption: 'Qwen3.8-Flash-Next chooses whole blocks of 4 tokens, up to 512 blocks.',
    },
  ],
  camera: [
    { t: 0, pos: [-2, 3.5, 21], target: [0, 1.2, 0] },
    { t: 10.0, pos: [2, 4, 18], target: [1, 1.4, 0] },
    { t: 19.6, pos: [-12, 2, 34], target: [8, 1.2, 0] },
    { t: 28.4, pos: [7, 2.5, 25], target: [0, -0.5, -3] },
    { t: 38.0, pos: [-2, 3, 23], target: [0, 1.2, 0] },
    { t: 46.8, pos: [-2, 3.5, 21], target: [0, 1.2, 0] },
    { t: 54, pos: [-9, -3, 31], target: [0, -1, 0] },
  ],
};
