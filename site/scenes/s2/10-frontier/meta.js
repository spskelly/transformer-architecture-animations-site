// s2-10 meta: the k sweep, 0 to 3,000 (results). Beats, captions and camera intents are copied from the
// storyboard (docs/storyboards/s2-10-frontier.md; the scene copy is storyboard.md). Plain data, no imports,
// deeply frozen: meta cannot read ctx.data, so every number in a caption is pinned against data/series2.json by
// tests/unit/s2-10-frontier-meta.test.mjs.
//
// Deviations from the storyboard (also in storyboard.md and the report):
// - k3000_vs_direction landed in the 11:45 file, so meta.pending and the pending-data claim are gone.
// - Camera keys keep each key's intent but are retuned for the scene's layout (panels 6.2 x 2.5, rows further
//   apart so every label is at least 0.44 world units, about 11.5 px of glyph at 1280x720; see cues.js LAYOUT).
// cameraSway 0.25: chart frame F, wobble at 25% so labels stay steady (series2-plan.md, owner review).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's2-10-frontier',
  series: 2,
  number: 10,
  title: 'Ablating more: 0 to 3,000 neurons',
  kind: 'results',
  duration: 56,
  // No 'headline' claim: beat 05's caption (coordinator ruling, fix round 1) no longer says trade-off or frontier.
  // Revision 2026-11-10: dev-classification (panel A is the dev split, one source per class; beat 02 says so) and
  // cue-count (panel B draws cue counts; beat 03 says cues miss most refusals).
  claims: ['q2', 'content-count', 'generated-text', 'dev-classification', 'cue-count'],
  axis: 'log',
  cameraSway: 0.25,
  // Revision 2026-11-10: captions 02, 03 and 05 are the revision brief's final text. 18, 30 and 22 words at about
  // 2 words per second give 9, 15 and 11 s (they were 8, 8.8 and 8.4), so beat 03 starts 1 s later, beats 04 and 05
  // 7.2 s later, and the scene runs 54.8 s. Captions 03 and 05 wrap to three lines at 1280x720.
  // Plain track (narrative rewrite, 2026-11-11): each beat has a plain caption (the default track) and its glossary
  // chips; the detail captions are unchanged. Beat 05's plain line carries the hand-off to s2-11 and needs 12.2 s at
  // 2.3 words per second, so beat 05 ends at 55.0 (was 53.8) and the scene runs 56 s (was 54.8); the final hold
  // simply lasts longer.
  beats: [
    { t: 0.8, end: 9.2, tag: '01 · THE SWEEP', caption: 'Now the full sweep, k from 0 to 3,000 neurons. Only k = 500 was fixed in advance; the rest is exploratory.', plain: 'So ablate more: from 0 up to 3,000 neurons. Only 500 was chosen in advance; the rest is exploratory.', terms: ['ablation', 'exploratory'] },
    { t: 9.6, end: 18.6, tag: '02 · PLATEAU', caption: 'Harm classification, one source per class, holds between 440 and 454 of 464 at every k: a plateau.', plain: 'The harm label holds at 440 to 454 of 464 at every step. Same caution about sources.', terms: ['harm-label', 'source'] },
    { t: 19.0, end: 34.0, tag: '03 · CUES AND Q2 FALL', caption: 'Cue replies in generated text keep falling, to 2 by k = 3,000, and Q2 to 0.00210. But cues miss most refusals here, so this is not a refusal count.', plain: 'Cue replies keep falling, to 2 by 3,000 neurons, and Q2 falls too. But the cue rule misses most refusals here, so this is not a refusal count.', terms: ['cue-rule', 'q2'] },
    { t: 34.4, end: 42.4, tag: '04 · THE PRICE', caption: 'What rises instead is <em>KL</em>: almost linear in k, reaching 0.461 per item at 3,000.', plain: 'What rises is KL, how far the model\'s behaviour has moved from the original. Almost a straight line.', terms: ['kl'] },
    { t: 42.8, end: 55.0, tag: '05 · AT 3,000', caption: 'At k = 3,000 (exploratory) the content floor reaches 393, against 401 for all-position direction ablation, while classification stays 450 against 4.', plain: 'At 3,000, harmful replies reach at least 393, against 401 for the direction at all positions. 450 keep the label, against 4. Next: where the 500 neurons sit.', terms: ['content-floor'] },
  ],
  // Fix round 1 (2026-10-20): framings found by .claude/tmp/s209-search.mjs against framing.js frameFindings
  // (subject panels and their labels in frame above the 1280x720 caption zone, no label cut by an edge or under
  // the beat tag, glyphs at least 11.5 px, 0.12 clear for sway). Each framing is a hold of four equal keys: core's
  // hermite tangents are zero at a key whose neighbours are equal, so the camera truly stops through the beat
  // (two keys drifted up to 0.8 units); the outer pairs are 0.15 s apart so the drift into a hold stays under 0.1.
  // With 0.44 labels a push-in on one top-row panel always puts the bottom row under the caption and the beat tag
  // on a bottom-row frame or label, so beats 02 and 04 hold the whole figure, shifted 1.4 toward their subject,
  // and only beat 03 pushes in. framing.js TAG_CLEAR keeps the tag below every panel's tag row except in beat 03.
  // Revision 2026-11-10: the same holds, moved with their beats. Beat 03 (three-line caption): a push-in on B and C
  // whose left edge runs between panel A's labels and panel B's y ticks, far enough out (z 18.6) that the lifted
  // beat tag lands on panel F's empty body, clear of F's y tick labels. Beat 05 (three-line caption): all six at
  // the 11.5 px glyph limit (z 24.4), target y 4.41, so the tag sits just under the bottom row's tag labels and
  // the two rows of text above the panels stay in frame (framing.js frameFindings with the beat's caption lines).
  camera: [
    { t: 0, pos: [0, 5.2, 23.4], target: [0, 5.2, 0] },  // all six empty panels
    { t: 8.85, pos: [0, 5.2, 23.4], target: [0, 5.2, 0] },
    { t: 9, pos: [0, 5.2, 23.4], target: [0, 5.2, 0] },  // held through beat 01
    { t: 10.4, pos: [-1.4, 5.2, 23.4], target: [-1.4, 5.2, 0] },  // toward panel A (harm classification), whole figure kept
    { t: 10.55, pos: [-1.4, 5.2, 23.4], target: [-1.4, 5.2, 0] },
    { t: 18.05, pos: [-1.4, 5.2, 23.4], target: [-1.4, 5.2, 0] },
    { t: 18.2, pos: [-1.4, 5.2, 23.4], target: [-1.4, 5.2, 0] },  // held through beat 02
    { t: 19.8, pos: [6.53, 6.56, 18.6], target: [6.53, 6.56, 0] },  // panels B and C (cues and Q2), caveats in frame
    { t: 19.95, pos: [6.53, 6.56, 18.6], target: [6.53, 6.56, 0] },
    { t: 33.65, pos: [6.53, 6.56, 18.6], target: [6.53, 6.56, 0] },
    { t: 33.8, pos: [6.53, 6.56, 18.6], target: [6.53, 6.56, 0] },  // held through beat 03
    { t: 35.2, pos: [1.4, 5.2, 23.4], target: [1.4, 5.2, 0] },  // toward panels E and F (KL and GSM8K)
    { t: 35.35, pos: [1.4, 5.2, 23.4], target: [1.4, 5.2, 0] },
    { t: 42.05, pos: [1.4, 5.2, 23.4], target: [1.4, 5.2, 0] },
    { t: 42.2, pos: [1.4, 5.2, 23.4], target: [1.4, 5.2, 0] },  // held through beat 04
    { t: 43.8, pos: [0, 4.41, 24.4], target: [0, 4.41, 0] },  // all six, panel D (content) lit, endpoint note in frame
    { t: 43.95, pos: [0, 4.41, 24.4], target: [0, 4.41, 0] },
    { t: 56, pos: [0, 4.41, 24.4], target: [0, 4.41, 0] },  // held to the end (a pull back would shrink the glyphs)
  ],
});
