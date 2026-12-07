// Shapes of the field guide's two drawings, as plain data. No DOM access: a later task turns
// these shapes into SVG and turns each part's `hit` rect into its button.
//
// Shape = { part, kind: 'rect' | 'circle' | 'path' | 'text', role: 'mark' | 'label' | 'hit', ...geometry }
//   rect:   x, y, w, h, r        circle: cx, cy, r        path: d (absolute M L H V Q T Z only)
//   text:   x, y, text, anchor ('start' | 'middle' | 'end')
// Optional fields the page reads when present: dashed (dashed outline), small (small text),
// rotate (degrees about the text anchor), arrow (arrowhead at the end of a path), opacity, opaque
// (draw over a background-colored fill, because the shape sits on lines it must hide).
//
// Colors are not here: the page colors every shape by PARTS[part].color. Draw order is list order
// (later shapes sit on top), so the Precision tag, which hides the column lines behind it, comes last.
//
// Both drawings use a 520 by 660 box (the viewBox). Each part has exactly one `hit` rect per drawing.
// A hit rect is where the part's button sits; it is at least 24 by 24 and never overlaps another
// part's, so it does not always cover every mark of the part (an MLP cell exists in every row).
// The geometry comes from the sketch the owner approved (.claude/tmp/design/drawing-options.html).

import { PARTS } from './field-guide-data.js';

export const GRID_BOX = Object.freeze({ w: 520, h: 660 });
export const FIGURE_BOX = Object.freeze({ w: 520, h: 660 });

const name = (id) => PARTS[id].name;

function builder() {
  const out = [];
  const add = (shape) => { out.push(shape); return shape; };
  return {
    out,
    rect: (part, x, y, w, h, r = 0, extra = {}) => add({ part, kind: 'rect', role: 'mark', x, y, w, h, r, ...extra }),
    hit: (part, x, y, w, h) => add({ part, kind: 'rect', role: 'hit', x, y, w, h, r: 0 }),
    circle: (part, cx, cy, r, extra = {}) => add({ part, kind: 'circle', role: 'mark', cx, cy, r, ...extra }),
    path: (part, d, extra = {}) => add({ part, kind: 'path', role: 'mark', d, ...extra }),
    text: (part, x, y, text, anchor = 'middle', extra = {}) => add({ part, kind: 'text', role: 'label', x, y, text, anchor, ...extra }),
  };
}

// ---- the grid: a column per token, a row per layer ---------------------------------------------

const COL_X = [110, 190, 270, 350, 430];
const ROW_Y = [520, 450, 380, 310, 240, 170]; // layer 1 at the bottom, layer 6 at the top
const MEMORY_ROW = 3; // the row with the attention arcs, index into ROW_Y (layer 4)

export function gridShapes() {
  const b = builder();
  const { rect, circle, path, text, hit } = b;

  // Shape: a bracket on the left and the layer lines.
  path('shape', 'M52 168V542M52 168H60M52 542H60');
  path('shape', ROW_Y.map((y) => `M80 ${y}H442`).join(''));
  text('shape', 44, 352, '6 layers, one stack drawn', 'middle', { rotate: -90 });
  text('shape', 76, 524, 'L1', 'end', { small: true });
  text('shape', 76, 174, 'L6', 'end', { small: true });
  hit('shape', 36, 168, 28, 374);

  // The column: one line per token, with an arrow on the last one.
  for (const x of COL_X) path('column', `M${x} 556V${x === COL_X[4] ? 134 : 150}`, { opacity: 0.75 });
  path('column', 'M430 128L425 137L435 137Z');
  text('column', 446, 142, name('column'), 'start', { small: true });
  hit('column', 418, 125, 24, 24);

  // MLP cells, one per token per row.
  for (const y of ROW_Y) for (const x of COL_X) rect('mlp', x - 10, y - 21, 20, 13, 2);
  text('mlp', 446, 509, name('mlp'), 'start', { small: true });
  hit('mlp', 98, 494, 344, 24);

  // Attention cells, plus arcs from the earlier columns into the last one on the memory row.
  for (const y of ROW_Y) for (const x of COL_X) rect('attention', x - 10, y - 2, 20, 13, 2);
  const ay = ROW_Y[MEMORY_ROW] + 12;
  path('attention', `M110 ${ay}Q270 ${ay + 34} 420 ${ay - 4}`, { opacity: 0.5 });
  path('attention', `M190 ${ay}Q310 ${ay + 28} 420 ${ay - 4}`, { opacity: 0.7 });
  path('attention', `M270 ${ay}Q350 ${ay + 22} 420 ${ay - 4}`);
  path('attention', `M350 ${ay}Q386 ${ay + 12} 420 ${ay - 4}`, { opacity: 0.85 });
  text('attention', 446, 528, 'attention', 'start', { small: true });
  text('attention', 446, 350, 'attention', 'start', { small: true });
  hit('attention', 98, 518, 344, 24);

  // Memory: dashed key and value marks beside the earlier columns on the same row. The label sits in
  // the right margin, where no column line runs.
  const my = ROW_Y[MEMORY_ROW] - 4;
  for (const x of COL_X.slice(0, 4)) {
    rect('memory', x + 14, my, 24, 17, 2, { dashed: true, opaque: true });
    text('memory', x + 26, my + 12, 'k v', 'middle', { small: true });
  }
  text('memory', 446, 306, 'keys and', 'start', { small: true });
  text('memory', 446, 318, 'values kept', 'start', { small: true });
  hit('memory', 124, 300, 24, 25);

  // Tokens in: a box per column under the grid.
  const words = ['The', 'cat', 'sat', 'on', 'the'];
  COL_X.forEach((x, i) => {
    rect('tokens-in', x - 24, 586, 48, 24, 4);
    text('tokens-in', x, 603, words[i]);
  });
  text('tokens-in', 260, 632, name('tokens-in'), 'middle', { small: true });
  hit('tokens-in', 80, 584, 380, 28);

  // Position: a numbered mark on each column, between the grid and the token boxes.
  COL_X.forEach((x, i) => {
    circle('position', x, 566, 9);
    text('position', x, 570, String(i), 'middle', { small: true });
  });
  text('position', 66, 570, 'pos', 'middle', { small: true });
  hit('position', 46, 555, 414, 26);

  // Tokens out: next-token bars above the last column.
  rect('tokens-out', 368, 76, 74, 9, 2);
  rect('tokens-out', 368, 92, 30, 9, 2, { opacity: 0.6 });
  rect('tokens-out', 368, 108, 14, 9, 2, { opacity: 0.4 });
  text('tokens-out', 362, 85, 'mat', 'end');
  text('tokens-out', 362, 101, 'rug', 'end', { small: true });
  text('tokens-out', 362, 117, 'bed', 'end', { small: true });
  text('tokens-out', 405, 60, 'Tokens out: next-token odds', 'middle', { small: true });
  hit('tokens-out', 300, 50, 150, 72);

  // Precision: a number-format tag with a stem down to the grid. Last, so it sits on the column lines.
  rect('precision', 84, 193, 150, 24, 4, { opaque: true });
  text('precision', 159, 209, 'number format'); // O9.1: the paper states no format, so the tag names none
  path('precision', 'M150 217V240');
  hit('precision', 80, 189, 158, 32);

  return b.out;
}

// ---- the figure: the layout of Figure 1 of "Attention Is All You Need" --------------------------

export function figureShapes() {
  const b = builder();
  const { rect, circle, path, text, hit } = b;

  // Frames of the two stacks, the repeat counts, and the encoder output branching into K and V of decoder cross-attention.
  rect('shape', 62, 266, 172, 232, 12);
  rect('shape', 286, 158, 172, 340, 12);
  text('shape', 32, 378, 'N×');
  text('shape', 32, 396, 'encoder', 'middle', { small: true });
  text('shape', 488, 324, 'N×');
  text('shape', 488, 342, 'decoder', 'middle', { small: true });
  // Encoder output -> 2-way split (keys & values) into the bottom-left and bottom-center of decoder cross-attention.
  path('shape', 'M152 278V256Q152 250 158 250H254Q260 250 260 256V366Q260 372 266 372H322Q330 372 330 364V348', { arrow: true });
  path('shape', 'M316 372H360Q368 372 368 364V348', { arrow: true });
  hit('shape', 14, 362, 54, 44);

  // The column: directional spines, 3-way Q/K/V splits into self-attention, residual skip arrows, and Add & Norm boxes.
  // Inputs -> Embedding -> (+) and Outputs -> Embedding -> (+)
  path('column', 'M152 618V592', { arrow: true });
  path('column', 'M152 556V532', { arrow: true });
  path('column', 'M368 618V592', { arrow: true });
  path('column', 'M368 556V532', { arrow: true });
  // Encoder self-attention: 3-way Q/K/V split arrows + residual skip around attention
  path('column', 'M152 508V456', { arrow: true });
  path('column', 'M152 478H122Q114 478 114 470V456', { arrow: true });
  path('column', 'M152 478H182Q190 478 190 470V456', { arrow: true });
  path('column', 'M152 488H78Q72 488 72 482V405Q72 399 78 399H84', { arrow: true });
  path('column', 'M152 418V412');
  // Encoder Feed Forward spine + residual skip
  path('column', 'M152 386V348', { arrow: true });
  path('column', 'M152 370H78Q72 370 72 364V297Q72 291 78 291H84', { arrow: true });
  path('column', 'M152 310V304');
  // Decoder Masked self-attention: 3-way Q/K/V split arrows + residual skip around attention
  path('column', 'M368 508V456', { arrow: true });
  path('column', 'M368 478H338Q330 478 330 470V456', { arrow: true });
  path('column', 'M368 478H398Q406 478 406 470V456', { arrow: true });
  path('column', 'M368 488H442Q448 488 448 482V405Q448 399 442 399H436', { arrow: true });
  path('column', 'M368 418V412');
  // Decoder query arrow into cross-attention + residual skip around cross-attention
  path('column', 'M368 386V382Q368 380 374 380H398Q406 380 406 372V348', { arrow: true });
  path('column', 'M396 380H442Q448 380 448 374V297Q448 291 442 291H436', { arrow: true });
  path('column', 'M368 310V304');
  // Decoder Feed Forward spine + residual skip
  path('column', 'M368 278V242', { arrow: true });
  path('column', 'M368 262H442Q448 262 448 256V191Q448 185 442 185H436', { arrow: true });
  path('column', 'M368 204V198');
  // Decoder output -> Linear -> Softmax -> Output Probabilities
  path('column', 'M368 172V142', { arrow: true });
  path('column', 'M368 114V92', { arrow: true });
  path('column', 'M368 64V40', { arrow: true });
  for (const [x, y] of [[84, 386], [84, 278], [300, 386], [300, 278], [300, 172]]) {
    rect('column', x, y, 136, 26, 6);
    text('column', x + 68, y + 17, 'Add & Norm');
  }
  hit('column', 84, 386, 352, 26);

  // MLP: one feed-forward box in each stack.
  rect('mlp', 84, 310, 136, 38, 6);
  text('mlp', 152, 333, 'Feed Forward');
  rect('mlp', 300, 204, 136, 38, 6);
  text('mlp', 368, 227, 'Feed Forward');
  hit('mlp', 84, 310, 136, 38);

  // Attention: the encoder's, the decoder's masked one and the decoder's cross-attention.
  rect('attention', 84, 418, 136, 38, 6);
  text('attention', 152, 441, 'Multi-Head Attn');
  rect('attention', 300, 418, 136, 38, 6);
  text('attention', 368, 434, 'Masked');
  text('attention', 368, 448, 'Multi-Head Attn');
  rect('attention', 300, 310, 136, 38, 6);
  text('attention', 368, 333, 'Multi-Head Attn');
  hit('attention', 84, 418, 352, 38);

  // Tokens in: the two embeddings and the words fed into them.
  rect('tokens-in', 84, 556, 136, 36, 6);
  text('tokens-in', 152, 579, 'Input Embedding');
  rect('tokens-in', 300, 556, 136, 36, 6);
  text('tokens-in', 368, 579, 'Output Embedding');
  text('tokens-in', 152, 634, 'Inputs');
  text('tokens-in', 368, 634, 'Outputs');
  text('tokens-in', 368, 649, '(shifted right)', 'middle', { small: true });
  hit('tokens-in', 84, 556, 352, 36);

  // Position: a plus on each spine and the wave that feeds it, labeled in the side gutters.
  for (const x of [152, 368]) {
    circle('position', x, 520, 12);
    path('position', `M${x - 6} 520H${x + 6}M${x} 514V526`);
  }
  circle('position', 98, 520, 14);
  path('position', 'M88 520Q93 509 98 520T108 520');
  path('position', 'M112 520H140');
  circle('position', 422, 520, 14);
  path('position', 'M412 520Q417 509 422 520T432 520');
  path('position', 'M408 520H380');
  text('position', 40, 516, 'Positional', 'middle', { small: true });
  text('position', 40, 529, 'Encoding', 'middle', { small: true });
  text('position', 480, 516, 'Positional', 'middle', { small: true });
  text('position', 480, 529, 'Encoding', 'middle', { small: true });
  hit('position', 4, 504, 512, 32);

  // Tokens out: Linear, Softmax and the probabilities.
  rect('tokens-out', 300, 114, 136, 28, 6);
  text('tokens-out', 368, 132, 'Linear');
  rect('tokens-out', 300, 64, 136, 28, 6);
  text('tokens-out', 368, 82, 'Softmax');
  text('tokens-out', 368, 28, 'Output Probabilities');
  hit('tokens-out', 300, 16, 136, 126);

  // Parts the paper's figure does not draw: dashed tags.
  rect('memory', 34, 84, 194, 48, 6, { dashed: true });
  text('memory', 131, 105, name('memory'));
  text('memory', 131, 121, 'not in the figure', 'middle', { small: true });
  hit('memory', 34, 84, 194, 48);
  rect('precision', 34, 148, 194, 48, 6, { dashed: true });
  text('precision', 131, 169, name('precision'));
  text('precision', 131, 185, 'not in the figure', 'middle', { small: true });
  hit('precision', 34, 148, 194, 48);

  return b.out;
}
