// s3-02-instructions meta: beats and camera from docs/storyboards/s3-02-instructions.md (captions and plain track verbatim).
// plain data, no imports, deeply frozen. validateMeta (core/contract.js) checks it before anything is built.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export default deepFreeze({
  id: 's3-02-instructions',
  series: 3,
  number: 2,
  title: 'Ten instructions, two tape heads',
  kind: 'teaching',
  duration: 45,
  cameraSway: 0.25,
  beats: [
    { t: 0.8, end: 8.7, tag: '01 · BYTES AS CODE', caption: 'Only ten of the 256 byte values are <em>instructions</em>. Every other byte does nothing when read.',
      plain: 'When a tape runs, only ten of the 256 byte values are instructions. Every other byte does nothing.', terms: ['instruction'] },
    { t: 9.1, end: 17.8, tag: '02 · TWO TAPE HEADS', caption: 'The program has two <em class="a">tape heads</em>, each pointing at a byte of the same tape. Four instructions move them.',
      plain: 'The program has two tape heads: pointers that each mark a byte of the tape. Four instructions move them.', terms: ['tape-head'] },
    { t: 18.2, end: 24.8, tag: '03 · CHANGE', caption: 'Two more add or subtract 1 from the byte under tape head 0.',
      plain: 'Two more add or subtract 1 from the byte under tape head 0.' },
    { t: 25.2, end: 32.7, tag: '04 · COPY', caption: 'Two <em>copy</em> a byte from one tape head to the other. Nothing else moves bytes around.',
      plain: 'Two copy a byte from one tape head to the other. Nothing else moves bytes.' },
    { t: 33.1, end: 44.0, tag: '05 · LOOPS', caption: 'Two brackets make loops, tested on the byte under tape head 0. Loops plus copying can copy a whole tape.',
      plain: 'The last two make loops. Put a copy instruction inside a loop, and a program can copy a whole tape. Could it copy itself?', terms: ['loop'] },
  ],
  camera: [
    { t: 0, pos: [0, 3, 23], target: [0, 3, 0] },    // frame F: the whole figure above the caption zone
    { t: 45, pos: [0, 3, 23], target: [0, 3, 0] },   // hold
  ],
});
