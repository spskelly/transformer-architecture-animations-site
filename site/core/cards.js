// Text figures for Series 2: a readout card (s2-09, s2-13) and a table (s2-12). tableLayout is pure and
// testable without three.js; createTable draws it. Shared rules in core/figure-kit.js.

import { checkCommon, finite, positive, vec2, text, oneOf, buildWith, primitive, fail } from './figure-kit.js';

const MAX_LINES = 8;
const MAX_COLS = 8;
const MAX_ROWS = 40;

/**
 * tableLayout({ columns: [{ width, align: 'left'|'right' }], header?: string[], rows: string[][], rowHeight?,
 *   origin?: [x, y], separators?: 'header'|'all' })
 * -> { cells: [{ row, col, text, x, y, align, header }], separators: [{ y, x0, x1 }], width, height }
 * Pure. row is -1 for the header. x is the cell's anchor: its left edge for 'left', its right edge for 'right'.
 * y is the row centre, rows going down from origin (the table's top-left). Cells must be strings (numbers are
 * formatted by the caller, so the table never decides precision); empty strings are allowed (a blank cell).
 */
export function tableLayout(spec) {
  const who = 'tableLayout';
  if (!spec || typeof spec !== 'object') throw fail(who, 'a spec object is required');
  const { columns, header, rows } = spec;
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > MAX_COLS) throw fail(who, `columns must list 1 to ${MAX_COLS} columns`);
  columns.forEach((c, i) => {
    if (!c || typeof c !== 'object') throw fail(who, `columns[${i}] must be an object`);
    positive(c.width, `columns[${i}].width`, who);
    oneOf(c.align, ['left', 'right'], `columns[${i}].align`, who);
  });
  const checkRow = (r, name) => {
    if (!Array.isArray(r) || r.length !== columns.length) throw fail(who, `${name} must have ${columns.length} cells, got ${Array.isArray(r) ? r.length : typeof r}`);
    r.forEach((s, j) => { if (typeof s !== 'string') throw fail(who, `${name}[${j}] must be a string, got ${typeof s}`); });
  };
  if (header !== undefined) checkRow(header, 'header');
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw fail(who, `rows must be an array of at most ${MAX_ROWS}`);
  rows.forEach((r, i) => checkRow(r, `rows[${i}]`));
  const rh = positive(spec.rowHeight ?? 0.4, 'rowHeight', who);
  const [ox, oy] = vec2(spec.origin ?? [0, 0], 'origin', who);
  const sepMode = oneOf(spec.separators ?? 'header', ['header', 'all'], 'separators', who);

  const lefts = [];
  let x = ox;
  for (const c of columns) { lefts.push(x); x += c.width; }
  const width = x - ox;
  const all = header === undefined ? rows.map((r, i) => [i, r]) : [[-1, header], ...rows.map((r, i) => [i, r])];
  const cells = [];
  const separators = [];
  all.forEach(([row, r], k) => {
    const y = oy - (k + 0.5) * rh;
    r.forEach((s, col) => {
      if (s === '') return;
      const c = columns[col];
      cells.push({ row, col, text: s, x: c.align === 'left' ? lefts[col] : lefts[col] + c.width, y, align: c.align, header: row === -1 });
    });
    const last = k === all.length - 1;
    if (!last && ((row === -1) || sepMode === 'all')) separators.push({ y: oy - (k + 1) * rh, x0: ox, x1: ox + width });
  });
  return { cells, separators, width, height: all.length * rh };
}

/**
 * createTable({ THREE, parent, materials, theme, ...tableLayout spec, labelHeight?, createCanvas? })
 * -> { group, layout, update(t, { opacity }), dispose() }
 * Header cells in theme.ink, body cells in theme.ink, separators in the dim token.
 */
export function createTable(o) {
  const who = 'createTable';
  checkCommon(o, who);
  let layout;
  try { layout = tableLayout(o); } catch (e) { throw new e.constructor(`${who}: ${e.message}`); }
  const lh = positive(o.labelHeight ?? 0.2, 'labelHeight', who);
  return buildWith(o, (kit) => {
    if (layout.separators.length > 0) kit.line(layout.separators.flatMap((s) => [[s.x0, s.y], [s.x1, s.y]]), 'dim', 'LineSegments');
    for (const c of layout.cells) {
      const s = kit.label(c.text, { height: lh, color: o.theme.ink, weight: c.header ? 600 : 500 });
      s.position.set(c.align === 'left' ? c.x + s.scale.x / 2 : c.x - s.scale.x / 2, c.y, 0);
    }
    return primitive(kit, who, (read) => kit.setOpacity(read('opacity', 1)), { layout });
  });
}

/**
 * createReadoutCard({ THREE, parent, materials, theme, lines: string[] (1 to 8), origin?: [x, y] (top-left),
 *   width, labelHeight?, createCanvas? }) -> { group, update(t, { opacity }), dispose() }
 * A muted dim frame around left-aligned lines; the first line in theme.ink, the rest in theme.dim.
 */
export function createReadoutCard(o) {
  const who = 'createReadoutCard';
  checkCommon(o, who);
  if (!Array.isArray(o.lines) || o.lines.length < 1 || o.lines.length > MAX_LINES) throw fail(who, `lines must list 1 to ${MAX_LINES} strings`);
  const lines = o.lines.map((s, i) => text(s, `lines[${i}]`, who));
  const [x0, y0] = vec2(o.origin ?? [0, 0], 'origin', who);
  const w = positive(o.width, 'width', who);
  const lh = positive(o.labelHeight ?? 0.2, 'labelHeight', who);
  finite(lh, 'labelHeight', who);
  const pad = lh * 0.8;
  const pitch = lh * 1.5;
  const h = pad * 2 + pitch * lines.length;
  return buildWith(o, (kit) => {
    kit.line([[x0, y0], [x0 + w, y0], [x0 + w, y0 - h], [x0, y0 - h]], 'dim', 'LineLoop');
    lines.forEach((s, i) => {
      const l = kit.label(s, { height: lh, color: i === 0 ? o.theme.ink : o.theme.dim, weight: i === 0 ? 600 : 500 });
      l.position.set(x0 + pad + l.scale.x / 2, y0 - pad - (i + 0.5) * pitch, 0);
    });
    return primitive(kit, who, (read) => kit.setOpacity(read('opacity', 1)), { height: h });
  });
}
