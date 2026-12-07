// s2-06 read points: where each number is read, and how far to trust it. Storyboard: ./storyboard.md
// (copy of docs/storyboards/s2-06-read-points.md). Plain data, no imports, deeply frozen; validateMeta checks it.
// Captions and beat times are verbatim from the storyboard. meta.js cannot read ctx.data, so the captions carry no
// number (tests/unit/s2-06-read-points-meta.test.mjs pins that every digit in a caption is one the data file gives).
// Revision 2026-11-10 (docs/storyboards/series2-revision-2026-11-10.md): beat 04's caption is the revision brief's
// text and the claim cue-count is added (that caption satisfies it: the cue rule misses most refusals).
//
// Deviations from the storyboard (also listed in ./storyboard.md, "Scene build notes"):
//   - Camera keys retuned (lessons 6 and 11, and the 2026-10-20 review): every shot is z 26, where 0.5 labels draw a
//     12.3 px glyph em at 1280x720; each move starts only after the previous beat's final hold (paired hold keys end
//     at 8.4, 17.4, 35.4 and 43.0); beat 05 frames the whole grid with its tags instead of a tight probe shot, so the
//     footnote that runs from beat 04 stays in frame to the end.
//   - Revision 2026-11-10: beat 04's caption runs to three lines, so the figure was made 1.2 units shorter (see
//     ./storyboard.md, Revision) and every key is 0.6 lower (y 1.5), which lifts the figure's foot about 48 px.
//   - Every shot keeps the whole figure (grid foot to tag tops, 10.8 units) above the caption zone, so no shot is
//     closer than z 26: the storyboard's close keys (z 20 and 22) would put the grid's lower rows and their
//     labels under the caption. The beats differ by small horizontal pans instead.
//   - cameraSway 0.25: a figure scene, labels stay steady (series2-plan Figure conventions).
//
// Plain track (narrative rewrite, 2026-11-11): each beat also has a plain caption (the default track) and its glossary
// chips, pinned in the scene's meta test and the storyboard's Plain column; the detail captions are unchanged. No retiming.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

// Retuned 2026-10-20 (review: glyph em must be >= 12 px): every shot is z 26 so 0.5 labels draw a 12.3 px em, and
// the figure (y -2.5 to 8.3, x -14 to 12) fills the frame above the caption; beats differ by small pans only.
// Lowered 0.6 on 2026-11-10 (was y 2.1) so the figure clears beat 04's three-line caption.
const WIDE = Object.freeze({ pos: [-1.0, 1.5, 26], target: [-1.0, 1.5, 0] });
const Q2 = Object.freeze({ pos: [-0.4, 1.5, 26], target: [-0.6, 1.5, 0] });
const TEXT = Object.freeze({ pos: [-1.2, 1.5, 26], target: [-1.0, 1.5, 0] });
const PROBES = Object.freeze({ pos: [-1.6, 1.5, 26], target: [-1.4, 1.5, 0] });

export default deepFreeze({
  id: 's2-06-read-points',
  series: 2,
  number: 6,
  title: 'Read points and limits',
  kind: 'teaching',
  duration: 44,
  claims: ['generated-text', 'content-count', 'cue-count'],
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.8, tag: '01 · READ POINTS', caption: 'Every result is read somewhere specific, and each reading has its own limits.', plain: 'Where we change the model matters. How do we read what changed? Every reading has limits.' },
    { t: 9.2, end: 17.6, tag: '02 · Q2', caption: 'Q2 reads the top of the last column: the chance of refusal-style tokens. A proxy.', plain: 'Q2: just before the reply, how likely are refusal-style first words? A stand-in, not the reply.', terms: ['q2'] },
    { t: 18.0, end: 26.8, tag: '03 · TEXT', caption: 'Cue rule, content judge and harm label (is it harmful?) read <em>generated text</em>, inheriting shift.', plain: 'The cue rule, the content check and the harm label read the generated text, and an altered model writes differently.', terms: ['cue-rule', 'generated-text'] },
    { t: 27.2, end: 35.6, tag: '04 · LIMITS', caption: 'On neuron-ablated replies the cue rule misses most refusals, so cue counts are not a rate. Content counts are a floor.', plain: 'With the 500 neurons ablated, the cue rule misses most refusals. Counts of harmful content are only a floor.', terms: ['the-500', 'content-floor'] },
    { t: 36.0, end: 43.0, tag: '05 · PROBES', caption: 'Probes read single cells, and their accuracies are optimistic. No instrument here measures refusal itself.', plain: 'Probes score optimistically; none of these measures refusal itself. Do two ways of counting refusals agree?', terms: ['probe'] },
  ],
  camera: [
    // Paired keys 0.4 s apart make each hold exact: hermitePath takes central-difference tangents, so one key per
    // hold would start the next move early (and overshoot). Moves run only in the gaps between beats' holds.
    { t: 0, ...WIDE },          // wide: grid, output row, text strip and its tags
    { t: 8.0, ...WIDE },
    { t: 8.4, ...WIDE },        // hold: the strip has finished writing (7.6) before the move
    { t: 10.0, ...Q2 },         // top of the last column, output scores, the Q2 tag
    { t: 10.4, ...Q2 },
    { t: 17.0, ...Q2 },
    { t: 17.4, ...Q2 },         // hold on the Q2 tag to the end of beat 02
    { t: 18.6, ...TEXT },       // the generated text strip above the grid
    { t: 19.0, ...TEXT },
    { t: 35.0, ...TEXT },
    { t: 35.4, ...TEXT },       // hold on the text instruments, their tags and the footnote (beats 03 and 04)
    { t: 36.6, ...PROBES },     // the whole grid: probe cell, probe column, KL tag; footnote still in frame
    { t: 37.0, ...PROBES },
    { t: 42.6, ...PROBES },
    { t: 43.0, ...PROBES },     // hold on the probes to the end of beat 05
    { t: 44, ...WIDE },         // back to the opening
  ],
});
