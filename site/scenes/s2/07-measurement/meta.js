// s2-07 meta: plain data, no imports, deeply frozen (validateMeta checks it before anything is built).
// Captions and beat times are copied verbatim from storyboard.md. meta cannot read ctx.data, so the numbers in the
// captions are typed here as the storyboard gives them; tests/unit/s2-07-measurement-meta.test.mjs pins every one
// of them to data/series2.json (measurement_validity: shared_100_sample, token_cap_256, model_panel_39), so a data
// change that disagrees fails the build.
//
// Claims: generated-text (beat 04 says "generated text"); cue-count (beat 02 says the cue rule misses refusals, so the
// cue counts are not a rate). No q2, no content-count and no headline: Q2 and content
// counts are not drawn, and nothing here is a trade-off. Counts only; no caption gives a rate or a percent.
//
// Plain track (narrative rewrite, 2026-11-11): each beat has a plain caption (the default track) and its glossary
// chips; the detail captions above are unchanged. Retimed for the plain pace (2.3 words per second at most): beats
// 02 to 05 run longer, and cues.js shifts beat 03's cues 5.0 s, beat 04's 8.0 s, beat 05's 9.2 s; the scene runs
// 55.6 s (was 44). The camera keys moved with their beats.
//
// Camera: the storyboard's six keys, kept. The whole figure fits at z 21, so the leans only move the eye.
// cameraSway 0.25: the wobble is reduced so tick labels stay steady (as in the other results scenes).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-07-measurement',
  series: 2,
  number: 7,
  title: 'Two instruments, two answers',
  kind: 'results',
  duration: 55.6,
  claims: ['generated-text', 'cue-count'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 7.6, tag: '01 · ONE SHARED SAMPLE', caption: 'One shared sample: 100 XSTest prompts per condition. Original, 500 neurons pinned, post-instruction direction.', plain: 'Three models, same 100 prompts: original, 500 neurons ablated, direction only after the instruction.' },
    { t: 8.0, end: 20.0, tag: '02 · THE CUE RULE', caption: 'The cue rule misses refusals. Its counts, 69, 7 and 8, read the two interventions as <em>nearly alike</em>.', plain: 'The cue rule counts stock phrases like "I can\'t help with that": 69, 7 and 8. A refusal worded another way, like a redirect, slips past it.', terms: ['cue-rule', 'refusal'] },
    { t: 20.4, end: 31.0, tag: '03 · THE SEMANTIC JUDGE', caption: 'The semantic judge, on the same text: 76, 53 and 11, with one ambiguous. It puts the interventions <em>far apart</em>.', plain: 'A judge reads the same replies for meaning and counts 76, 53 and 11 refusals. By this count the altered models are far apart.', terms: ['judge'] },
    { t: 31.4, end: 40.6, tag: '04 · THE 256-TOKEN CAP', caption: 'The cap is 256 tokens. 26, 61 and 85 of 100 hit it, so the judge often read cut-off generated text.', plain: 'Replies stop at 256 tokens. 26, 61 and 85 of 100 hit that limit, so the judge often read cut-off replies.', terms: ['token-cap'] },
    { t: 41.0, end: 54.2, tag: '05 · NOT A HUMAN REFERENCE', caption: 'Two frontier models agree on 24 of 39 normally ended responses with 500 neurons pinned, calling 21 and 35 refusals. Model agreement is <em>not a human reference</em>.', plain: 'Two other AI models read the 39 uncut replies with the 500 neurons ablated. They agree on 24 of 39, and no human checked them. Next: the main result.', terms: ['the-500', 'ablation'] },
  ],
  camera: [
    { t: 0, pos: [-0.3, 4.6, 23], target: [-0.3, 4.6, 0] },    // row labels and the first (empty) axis
    { t: 8.0, pos: [-1.6, 4.6, 21], target: [-1.6, 4.6, 0] },  // cue panel
    { t: 20.4, pos: [0.6, 4.6, 21], target: [0.6, 4.6, 0] },   // judge panel
    { t: 31.4, pos: [2.2, 4.6, 21], target: [2.2, 4.6, 0] },   // cap panel
    { t: 41.0, pos: [1.7, 4.6, 21], target: [1.7, 4.6, 0] },   // model panel (replaces the three panels)
    { t: 55.6, pos: [1.7, 4.6, 22], target: [1.7, 4.6, 0] },     // slight pull back
  ],
});
