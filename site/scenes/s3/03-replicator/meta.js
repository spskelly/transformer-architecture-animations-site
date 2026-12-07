// s3-03-replicator meta: beats and camera from docs/storyboards/s3-03-replicator.md (captions and plain track verbatim).
// Plain data, no imports, deeply frozen. validateMeta (core/contract.js) checks it before anything is built.
// Beats are { t, end, tag, caption } in real seconds as played. Camera: frame F of series3-plan.md, held.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-03-replicator',
  series: 3,
  number: 3,
  title: 'A program that copies itself',
  kind: 'teaching',
  duration: 53,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.7, tag: '01 · A SHORT PROGRAM', caption: 'This 32-byte program is a <em>replicator</em> that can copy itself. It reads the same forward and backward.',
      plain: 'This 32-byte program, a replicator, can copy itself. Notice that it reads the same forward and backward.', terms: ['replicator'] },
    { t: 9.1, end: 19.0, tag: '02 · THE LOOP', caption: 'Its loop copies the byte under tape head 0 to tape head 1, steps head 0 right and head 1 left, and repeats.',
      plain: 'Its loop copies the byte under tape head 0 to head 1, moves head 0 right and head 1 left, and repeats.' },
    { t: 19.4, end: 29.3, tag: '03 · MIRROR', caption: 'So when it is the first tape, it is written <em>backward</em> onto the second. A program that reads the same both ways survives the mirror.',
      plain: 'As the first tape, it is written backward onto the second. Reading the same both ways, it survives the mirror.' },
    { t: 29.7, end: 38.8, tag: '04 · TWO COPIES', caption: 'After the run, both halves hold the program. Split them, and the soup has two where it had one.',
      plain: 'After the run, both halves hold the program. Split them, and the soup has two copies where it had one.' },
    { t: 39.2, end: 52.0, tag: '05 · TAKEOVER', caption: 'No one wrote it. In 6 of 10 soups of 131,072 tapes, a self-copying program appeared by chance and took over.',
      plain: 'Nobody has to write one. In 6 of 10 soups of 131,072 tapes, a self-copying program appeared by chance and took over. A model will watch soups like these.', terms: ['takeover'] },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 53, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
