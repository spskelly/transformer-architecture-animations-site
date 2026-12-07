// s3-10 meta: what is not known yet. Plain data, no imports, deeply frozen.
// Beats and camera are copied from docs/storyboards/s3-10-open.md (captions verbatim). The one number in a caption
// ("127") is typed here as the storyboard gives it; tests/unit/s3-10-open-meta.test.mjs checks it against
// core/series3-data.js (pairBytes - 1).

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

const F = { pos: [0, 3, 23], target: [0, 3, 0] };   // frame F: the whole figure above the caption zone

export default deepFreeze({
  id: 's3-10-open',
  series: 3,
  number: 10,
  title: 'What is not known yet',
  kind: 'teaching',
  duration: 60,
  claims: [],
  cameraSway: 0.25,                 // series3-plan.md: small text, so the camera stays nearly still
  beats: [
    { t: 0.8, end: 7.4, tag: '01 · ONLY BEHAVIOUR', caption: 'So far, only behaviour. Looking inside the model is underway, with no results yet.', plain: 'So far, everything is behaviour. Looking inside the model has begun, with no results yet.' },
    { t: 7.8, end: 17.3, tag: '02 · THE QUESTION', caption: 'Does it form an internal feature for <em>replicator</em>, readable from its cells, that the raw bytes alone do not give?', plain: 'Part two asks: is there a feature for replicators inside the model, one a probe could read out?', terms: ['feature', 'probe'] },
    { t: 17.7, end: 27.6, tag: '03 · A PREDICTION', caption: 'One prediction to test: an attention head that attends from output byte i to input byte 127 minus i, the mirror copy.', plain: 'A prediction to check: an attention head linking each output byte to the input byte it mirrors, as a replicator copies.', terms: ['attention-head'] },
    { t: 28.0, end: 37.5, tag: '04 · CONTROLS', caption: 'Each probe will be compared with an untrained model and with the raw bytes, and each claim needs an ablation; patching is planned too.', plain: 'Probes will be checked against an untrained model and raw bytes. Claims must survive switching parts off. Patching is planned too.', terms: ['ablation', 'patching'] },
    { t: 37.9, end: 48.0, tag: '05 · A SECOND MODEL', caption: 'As a control, a second single-step model (not converged) gets 78.4% of single steps exactly right, against 28.6% for doing nothing.', plain: 'As a control, a second model predicts one program step at a time: still not converged, 78.4% right against 28.6% for doing nothing.', terms: ['not-converged'] },
    { t: 48.4, end: 58.6, tag: '06 · HALFWAY', caption: 'Halfway: part one measured behaviour. Part two looks inside; because the soup\'s rules are known exactly, findings can be checked against them.', plain: 'That is the halfway point. The soup\'s workings are known exactly, so what part two finds inside can be checked against them.' },
  ],
  camera: [
    { t: 0, ...F },
    { t: 60, ...F },
  ],
});
