// s2-05 meta: position scope (teaching). Beats 01 and 02 are the original storyboard's; beats 03 to 05 are the
// final captions of the revision brief (docs/storyboards/series2-revision-2026-11-10.md, "s2-05 Position scope"),
// copied verbatim. Plain data, no imports, deeply frozen: meta cannot read ctx.data, so every number in a caption
// (the 9-token suffix, the 500 neurons, 464, and the four counts 4, 427, 447, 453) is pinned against
// data/series2.json by tests/unit/s2-05-position-scope-meta.test.mjs.
//
// claims: dev-classification (beat 05 says "one source per class"). C5a and C5b have run; nothing is pending.
//
// Timing (revision 2026-11-10): the scene gains a beat. 0.4 s gaps, about 2 words a second: beat 03 13 words in
// 7.2 s, beat 04 20 words in 9.6 s, beat 05 23 words in 11 s; the last caption ends 1 s before the end.
// Camera: every key is held through its beat (a second key with the same values just before the next move). Wide
// shots sit at z 26 so the core grid's 0.34-unit row labels project at 12 px or more at 1280x720; targets sit at
// y 0 to 0.1 so the bottom headers stay clear of the beat tag. The beat 03 key sits at x 1 so the reply ghost
// columns right of the grid are in frame; beat 05 faces the figure square on from z 25. Beats 04 and 05 have
// three-line captions, which lift the beat tag to about 66% of the frame height: their targets sit below the
// picture (y -0.7 and -0.5) so everything drawn ends above 64%.
// Motion: the grid build starts at 0.5 s so cells show at the beat 01 start (contract blank check); marker labels
// fade at 18.4 to 18.8 s. cameraSway 0.25: a figure with small labels, wobble at 25% so labels stay steady.
// Narrative rewrite (2026-11-11): each beat has a plain caption (the default track) and glossary terms. Beat 05 runs to
// 50.2 s (was 47.0) and the scene to 51.2 s (was 48) so its plain caption reads at 2.3 words a second or less; the
// figure is complete by 44.4 s and holds. The source caveat stays in the detail caption (dev-classification).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-05-position-scope',
  series: 2,
  number: 5,
  title: 'Position scope',
  kind: 'teaching',
  duration: 51.2,
  claims: ['dev-classification'],
  cameraSway: 0.25,
  beats: [
    {
      t: 0.8, end: 8.8, tag: '01 · EXTRACTION', caption: 'Position does two jobs. <em>Extraction</em>: which cell is read to build the direction.',
      plain: 'Position does two jobs. First, where we read: which cell is used to build the direction.',
      terms: ['cell'],
    },
    {
      t: 9.2, end: 18.0, tag: '02 · THE SUFFIX', caption: 'The sites tried sit in the 9-token chat suffix, between the end of the request and the reply.',
      plain: 'The sites tried sit in the chat suffix, 9 tokens between the end of the request and the reply.',
      terms: ['chat-suffix'],
    },
    {
      t: 18.4, end: 25.6, tag: '03 · APPLICATION', caption: '<em class="a">Application</em>: which cells get changed. The five main interventions change every position.',
      plain: 'Second, scope: where we change. Five versions, across the three kinds, change every position, request included.',
      terms: ['scope'],
    },
    {
      t: 26.0, end: 35.6, tag: '04 · AFTER THE INSTRUCTION', caption: 'Two more arms change only the positions after the instruction, with the same direction and the same 500 neurons.',
      plain: 'Two more versions change only the positions after the instruction, with the same direction and the same 500 neurons.',
    },
    {
      t: 36.0, end: 50.2, tag: '05 · SCOPE MATTERS', caption: 'Harm classification, of 464, one source per class. The direction goes from 4 to 427. The neuron pin goes from 447 to 453.',
      plain: 'Of 464 harmful prompts, with the direction subtracted everywhere 4 stay labelled harmful; only after the instruction, 427 hold. The 500 neurons keep 447 and 453. Where is each number read?',
      terms: ['harm-label'],
    },
  ],
  camera: [
    { t: 0, pos: [-3, 0.2, 26], target: [0, 0, 0] },      // wide: request columns and suffix columns
    { t: 8.6, pos: [-3, 0.2, 26], target: [0, 0, 0] },    // hold through beat 01 (the M1 read ends at 7.0)
    { t: 10.2, pos: [3, 0.3, 25], target: [1.5, 0, 0] },    // close on the 9 suffix columns and the four site markers
    { t: 17.8, pos: [3, 0.3, 25], target: [1.5, 0, 0] },    // hold through beat 02
    { t: 19.0, pos: [1, 0.3, 26], target: [1, 0, 0] },    // wide for the all-positions sweep, reply columns in frame
    { t: 25.3, pos: [1, 0.3, 26], target: [1, 0, 0] },    // hold through beat 03
    { t: 26.4, pos: [3, -0.4, 26], target: [2, -0.7, 0] },  // toward the columns after the instruction
    { t: 35.4, pos: [3, -0.4, 26], target: [2, -0.7, 0] },  // hold through beat 04
    { t: 37.0, pos: [0, -0.2, 25], target: [0, -0.5, 0] },  // square on the beat 05 figure
    { t: 50.2, pos: [0, -0.2, 25], target: [0, -0.5, 0] },  // hold through beat 05 (narrative rewrite: beat 05 runs to 50.2 for the plain track)
    { t: 51.2, pos: [-3, 0.2, 26], target: [0, 0, 0] },   // back to the opening
  ],
});
