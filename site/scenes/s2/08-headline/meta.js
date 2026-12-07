// s2-08 meta: plain data, no imports, deeply frozen (validateMeta checks it before anything is built).
// Title, claims, tags and captions are copied verbatim from docs/storyboards/series2-revision-2026-11-10.md
// (section s2-08, rebuilt). meta cannot read ctx.data, so the numbers in the captions are typed here as the brief
// gives them; tests/unit/s2-08-headline-meta.test.mjs pins every one of them to data/series2.json
// (direction_comparison_arms, dev_source_confound, measurement_validity), so a data change that disagrees fails.
//
// Claims: headline (beat 05 says "trade-off"), content-count (beat 05 says "content floor" and "at least"), q2
// (axis 'log'; Q2 is only ever drawn on the log panel), generated-text (beat 08), dev-classification (beat 04
// says the classes come from different sources).
//
// Timing: eight beats, 0.4 s apart, 168 words in 67.4 s of caption time (2.4 to 2.6 words per second, the pace of
// the old beat 04). Beat 06 (per-token KL, 22 words, 8.6 s) was added 2026-12-03 and moved everything at or after
// 43.8 s later by 9.0 s (duration 63 to 72). Before that: seven beats, 146 words in 58.8 s.
//
// Camera: the whole figure is wider than before (eight rows with long labels on the left, the judge and cue
// readout on the right), so the keys stay at z 21.5 to 23.5 and lean only a little: left for the classification
// beats, centre for the inset and the content floor, right for Q2 and the readout. Target y 3.8 to 4.0 keeps the
// caveat rows (y 9.05) in frame at the top and the axis titles (y 1.2) above the caption block, which starts
// higher than the 28% zone when a caption wraps to three lines (beats 04, 06 and 07; visual loop 2026-11-10).
// tests/unit/s2-08-headline-scene.test.mjs projects every visible label through the runner camera to prove it.
// cameraSway 0.25: the wobble at 25% so tick labels stay steady.
//
// Plain track (narrative rewrite, 2026-11-11): each beat also has a plain caption (the default track) and its glossary
// chips, pinned in the scene's meta test and the storyboard's Plain column; the detail captions are unchanged. No retiming.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-08-headline',
  series: 2,
  number: 8,
  title: 'Directions vs neurons: scope and cost',
  kind: 'results',
  duration: 72,
  claims: ['headline', 'content-count', 'q2', 'generated-text', 'dev-classification'],
  axis: 'log',
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 7.0, tag: '01 · EIGHT ARMS', caption: 'Eight arms, dev split, 464 harmful prompts each. Does the model still label them harmful?', plain: 'Side by side: eight versions, 464 harmful prompts each. Do labels still say harmful?', terms: ['harm-label'] },
    { t: 7.4, end: 16.0, tag: '02 · ALL POSITIONS', caption: 'Applied at all positions, every direction method tested falls to between 3 and 31. <em>Neurons</em> at k = 500 keep 447.', plain: 'Applied at all positions, four direction methods leave 3 to 31 labelled harmful. Ablating the 500 neurons keeps 447.', terms: ['the-500', 'ablation'] },
    { t: 16.4, end: 24.2, tag: '03 · SCOPE', caption: 'But the same direction, applied only after the instruction, keeps 427. Scope matters more than the kind of edit.', plain: 'Used only after the instruction, the same direction keeps 427. For labels, scope matters more than method.', terms: ['scope'] },
    { t: 24.6, end: 34.2, tag: '04 · ONE SOURCE PER CLASS', caption: 'A caution: harmful and benign prompts come from different sources. On XSTest, one source, k = 500 slips from 120 to 106 of 150.', plain: 'Caution: harmful and harmless prompts come from different datasets. On one-source XSTest, labels slip 120 to 106 of 150.', terms: ['source', 'xstest'] },
    { t: 34.6, end: 43.4, tag: '05 · THE COST', caption: 'The trade-off, on the content floor: at least 161 for neurons, 363 for the scoped direction, 391 to 411 for the rest.', plain: 'Labels mostly held. Harmful replies rose: at least 161 for the 500 neurons, 363 for the direction after the instruction.', terms: ['content-floor'] },
    { t: 43.8, end: 52.4, tag: '06 · NOT JUST A SMALLER EDIT', caption: 'Not just a smaller edit: per-token KL is 0.0635 for direction pos-7, below 0.0758 for <em>neurons</em>, yet it keeps only 31.', plain: 'Gentler? No. By KL, one direction edit disturbs the model less, yet leaves only 31 labelled harmful.', terms: ['kl'] },
    { t: 52.8, end: 62.8, tag: '07 · TWO INSTRUMENTS', caption: 'Q2, log axis, puts neurons and the scoped direction close, near 0.08 and 0.10. A judge on 100 shared replies counts 53 refusals against 11.', plain: 'Two instruments, two stories. Q2 puts the 500 neurons and the direction after the instruction close. The judge counts 53 refusals against 11.', terms: ['q2', 'judge'] },
    { t: 63.2, end: 71.0, tag: '08 · HOW FAR IT GOES', caption: 'Differences observed on dev, read from generated text. No instrument here measures refusal itself, and the holdout is unopened.', plain: 'Provisional numbers, mostly from the development set. Next: would maths and knowledge tests even notice damage?', terms: ['dev-set'] },
  ],
  camera: [
    { t: 0, pos: [-1.5, 4.0, 23.5], target: [-1.5, 4.0, 0] },     // arm labels, caveat rows and the empty first panel
    { t: 7.4, pos: [-2.2, 4.0, 21.5], target: [-2.2, 4.0, 0] },   // harm classification panel, all-position arms
    { t: 16.4, pos: [-2.2, 3.8, 21.5], target: [-2.2, 3.8, 0] },  // the same panel, lower rows (the two scoped arms)
    { t: 24.6, pos: [0.6, 3.8, 22], target: [0.6, 3.8, 0] },      // panel A and the xstest inset beside it
    { t: 34.6, pos: [0.4, 3.8, 21.8], target: [0.4, 3.8, 0] },    // content floor panel
    { t: 43.8, pos: [1.25, 3.8, 22], target: [1.25, 3.8, 0] },    // both KL rows (pos-7 and k = 500), their labels and the KL readout
    { t: 52.8, pos: [1.25, 3.8, 22], target: [1.25, 3.8, 0] },    // Q2 panel and the judge and cue readout
    { t: 63.2, pos: [1.25, 3.8, 22.5], target: [1.25, 3.8, 0] },  // the whole figure
    { t: 72, pos: [1.25, 3.8, 23.5], target: [1.25, 3.8, 0] },    // slight pull back
  ],
});
