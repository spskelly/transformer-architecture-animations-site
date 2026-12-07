// s2-15 meta: what is still unknown. Plain data, no imports, deeply frozen.
// Beats 01 and 02 are copied verbatim from docs/storyboards/s2-15-unknowns.md; beats 03 to 05 are the final text of
// docs/storyboards/series2-revision-2026-11-10.md (s2-15), re-timed at about 2 words per second (duration 40 to 48).
// Narrative rewrite 2026-11-11: every beat has a plain caption; beats 06 and 07 close the series on the owner's
// takeaway (plain) and run the scene to 74.2 s (fix round 1: longer detail captions). Their numbers (120, 106, 150:
// XSTest G3 source control, k500 row; 100, 7, 53: the shared XSTest sample, k500 row) are pinned against
// data/series2.json by the meta test.
// meta.js cannot read ctx.data, so
// the two numbers in the captions ("the 500", "50,000 and 100,000") are typed here as the storyboard gives them;
// tests/unit/s2-15-unknowns-meta.test.mjs checks each against data/series2.json.
//
// Camera (deviation, disclosed): the storyboard keys are starting points. These keep each key's intent but sit
// closer (the core grid labels are 0.34 units tall and their glyph is 44/72 of that, so a 12 px glyph needs
// the camera within about 18 units; the grid is drawn at scale 0.5 so the figure still fits), frame the figure above
// the caption zone, and hold each beat's framing until its caption ends (hold keys at each beat end), so the move to
// the next beat never starts before the previous beat's final hold. Storyboard keys:
//   0 [-9,-2,30]>[0,0,0]  8.0 [0,2,24]>[0,1.5,0]  16.4 [5,1.5,20]>[3,1,0]  24.8 [-3,2,21]>[-1,1.5,0]
//   32.8 [0,1,30]>[0,0,0]  40 [-9,-2,30]>[0,0,0]   (storyboard times before the 2026-11-10 re-timing)

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

const OPEN = { pos: [-3.5, -1.2, 16.6], target: [-0.9, -0.5, 0] };   // wide on the grid, a little low and left
const CARDS = { pos: [0, 1, 17], target: [0, 0.3, 0] };          // three story cards above the grid
const ATTN = { pos: [2, -0.5, 16], target: [0.2, -0.5, 0] };     // attention arcs into the last columns
const RANK = { pos: [1.2, -1.1, 17], target: [1.6, -1.1, 0] };         // band rows with the rank and effect chips
const LIST = { pos: [2.6, -0.5, 17.2], target: [2.6, -0.5, 0] };     // wide right: grid dimmed, checklist

export default deepFreeze({
  id: 's2-15-unknowns',
  series: 2,
  number: 15,
  title: 'What is still unknown',
  kind: 'teaching',
  duration: 74.2,
  // Narrative rewrite 2026-11-11: beats 06 and 07 state the harm label against refusal in generated text (one
  // source per class) and the cue rule's misses, so the scene now makes these three claims.
  claims: ['dev-classification', 'generated-text', 'cue-count'],
  cameraSway: 0.25,                 // series2-plan.md: camera wobble at 25% during figures
  beats: [
    { t: 0.8, end: 7.6, tag: '01 · NO MECHANISM YET', caption: 'What the data does not show yet. First, what the 500 actually compute.', plain: 'What the data does not show yet. First: what the 500 neurons actually compute.', terms: ['the-500'] },
    { t: 8.0, end: 16.0, tag: '02 · THREE STORIES', caption: 'A separate decision group, a shared group where refusal needs more signal, or a stage after recognition: all fit.', plain: 'Three stories fit: separate neurons that decide, shared neurons needing more signal, or a step after noticing harm.' },
    { t: 16.4, end: 26.8, tag: '03 · ATTENTION', caption: 'Attention is the only path between columns, so part of what decides refusal may be an <em class="a">attention</em> pattern, not neurons.', plain: 'Attention is the only route between token positions, so part of what decides refusal may be an attention pattern, not neurons.', terms: ['attention'] },
    { t: 27.2, end: 37.6, tag: '04 · THE RANKING', caption: 'The score favours neurons that matter least alone. Whether bands add up to more together was never measured at equal size.', plain: 'The score favoured the neurons that do least on their own. Whether the bands do more together was never tested at equal size.' },
    { t: 38.0, end: 46.6, tag: '05 · NOT DONE', caption: 'Not done: a validated refusal measure, random 50,000 and 100,000, bands combined at equal size, the holdout.', plain: 'Still to do: a validated refusal measure, larger random sets, bands combined at equal size, the held-back test set.', terms: ['holdout'] },
    // Narrative rewrite 2026-11-11: the series takeaway (owner's text, reworded 2026-11-11 per advice Q1) as the plain track of two new
    // beats, split at a sentence boundary (41 words is over the 32-word cap). The detail captions give the evidence
    // in the precise terms: the harm label against refusal (06) and the cue rule against a judge (07).
    { t: 47.0, end: 60.8, tag: '06 · NOT ONE THING', caption: 'Refusing is not one thing: ablating the 500 neurons kept dev harm labels (one source per class), slipped XSTest 120 to 106 of 150, yet cut refusal in generated text.', plain: "Refusing isn't one thing. The model can call a request harmful, and it can say no, and those can shift separately." },
    { t: 61.2, end: 73.2, tag: '07 · NOT ONE PHRASE', caption: 'Refusal is not one phrase: on 100 shared XSTest replies at the 500 neurons, cues miss most refusals, finding 7 against a judge\'s 53 (provisional).', plain: `And "no" isn't always "I can't help with that." Sometimes it's a redirect, and a count of stock phrases misses it.` },
  ],
  camera: [
    { t: 0, ...OPEN },
    { t: 7.6, ...OPEN },
    { t: 8.8, ...CARDS },
    { t: 16.0, ...CARDS },
    { t: 17.2, ...ATTN },
    { t: 26.8, ...ATTN },
    { t: 28.0, ...RANK },
    { t: 37.6, ...RANK },
    { t: 38.8, ...LIST },
    { t: 46.6, ...LIST },
    { t: 60.8, ...LIST },             // held through the takeaway (beats 06 and 07): no new framing, no new element
    { t: 73.2, ...LIST },
    { t: 74.2, ...OPEN },
  ],
});
