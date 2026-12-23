// DOM for site/design.html, the 2017 design: the grid drawing, the paper figure, the parts list and a panel
// for the selected part. It checks the data, builds the page once, then on every selection only updates flags
// (on, lit, opacity, aria-pressed) and refills the panel, so focus stays on the control that was used. All text
// goes in through textContent and SVG is built with createElementNS. Logic lives in field-guide.js
// (designPart, designPanel, view); the shapes in field-guide-drawing.js. The hash is read only through designPart.
//
// How it behaves:
//   - checkData() runs first. If it reports problems they are listed and nothing is drawn; body[data-state]
//     becomes 'problems'. A module that throws or does not parse shows the same block.
//   - Only parts are selectable. #part=<id> selects one; any other key, and an unknown value, selects nothing,
//     and the hash is rewritten to its canonical form (history.replaceState, so no history entries).
//   - Selecting never scrolls the page. Escape clears.
//   - At narrow widths the grid opens scrolled to its right edge, where the part labels are.

let view, toggle, checkData, designPart, designPanel, designCaptions, catalogNote, countText, UNCATALOGED;
let gridShapes, figureShapes, GRID_BOX, FIGURE_BOX;
let PARTS;

const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'style') Object.assign(n.style, v);
    else if (k === 'vars') for (const [name, value] of Object.entries(v)) n.style.setProperty(name, value);
    else if (k === 'click') n.addEventListener('click', v);
    else n.setAttribute(k, v);
  }
  kids.flat().forEach((c) => c !== null && c !== undefined && c !== false && n.append(c));
  return n;
};
const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, String(v));
  return n;
};

let part = null;
const refs = { shapes: [], hits: [], partButtons: new Map() };

// ---- state ----

function writeHash() {
  history.replaceState(null, '', part ? `#part=${part}` : location.pathname + location.search);
}

function select(id) {
  part = toggle({ part }, 'part', id).part;
  writeHash();
  apply();
}

function clearSelection() {
  part = null;
  writeHash();
  apply();
}

function fromHash() {
  part = designPart(location.hash);
  writeHash();
  apply();
}

// ---- build: once ----

// buttons: the hit rects become focusable buttons (the grid). Without it (the small figure) the drawing is a
// picture whose parts still respond to a click; its hit rects would be under 24 px tall at its size.
function drawShapes(host, shapes, box, label, prefix, { buttons }) {
  const svg = svgEl('svg', { viewBox: `0 0 ${box.w} ${box.h}`, role: buttons ? 'group' : 'img', 'aria-label': label });
  const defs = svgEl('defs');
  svg.append(defs);
  const hits = [];
  for (const s of shapes) {
    if (!Object.hasOwn(PARTS, s.part)) continue;
    const color = PARTS[s.part].color;
    if (s.role === 'hit') { hits.push(s); continue; }
    if (s.opaque && s.kind === 'rect') {
      svg.append(svgEl('rect', { class: 'under', x: s.x, y: s.y, width: s.w, height: s.h, rx: s.r || null, 'aria-hidden': buttons ? null : 'true' }));
    }
    let n;
    if (s.kind === 'rect') n = svgEl('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: s.r || null });
    else if (s.kind === 'circle') n = svgEl('circle', { cx: s.cx, cy: s.cy, r: s.r });
    else if (s.kind === 'path') {
      n = svgEl('path', { d: s.d });
      if (/z\s*$/i.test(s.d)) n.classList.add('closed');
      if (s.arrow) {
        const id = `${prefix}-arrow-${s.part}`;
        if (!defs.querySelector(`#${id}`)) {
          const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 7.5, markerHeight: 7.5, markerUnits: 'userSpaceOnUse', orient: 'auto' });
          m.append(svgEl('path', { d: 'M0 1.2L9.5 5L0 8.8L2.2 5Z', fill: color }));
          defs.append(m);
        }
        n.setAttribute('marker-end', `url(#${id})`);
      }
    } else if (s.kind === 'text') {
      n = svgEl('text', { x: s.x, y: s.y, 'text-anchor': s.anchor || 'middle',
        transform: s.rotate ? `rotate(${s.rotate} ${s.x} ${s.y})` : null });
      n.textContent = s.text;
      if (s.small) n.classList.add('small');
    } else continue;
    if (!buttons) n.setAttribute('aria-hidden', 'true'); // the figure is one picture: no parts offered to assistive technology
    if (s.kind !== 'text') n.classList.add('mk');
    if (s.dashed) n.classList.add('dashed');
    n.dataset.part = s.part;
    n.style.setProperty('--c', color);
    svg.append(n);
    refs.shapes.push({ n, part: s.part, base: typeof s.opacity === 'number' ? s.opacity : 1 });
  }
  // hit rects last, in part order, so they sit on top and tab in the order of the parts list
  const order = Object.keys(PARTS);
  hits.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part));
  for (const s of hits) {
    const n = buttons
      ? svgEl('rect', { class: 'hit', x: s.x, y: s.y, width: s.w, height: s.h, tabindex: 0, role: 'button', 'aria-pressed': 'false', 'aria-label': PARTS[s.part].name })
      : svgEl('rect', { class: 'hit', x: s.x, y: s.y, width: s.w, height: s.h, 'aria-hidden': 'true' });
    n.dataset.part = s.part;
    n.style.setProperty('--c', PARTS[s.part].color);
    svg.append(n);
    refs.hits.push({ n, part: s.part, buttons });
  }
  // a click on any mark selects its part; only the grid's hit rects are focusable buttons
  svg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-part]');
    if (t) select(t.dataset.part);
  });
  host.append(svg);
}

function build(v) {
  drawShapes(document.getElementById('grid'), gridShapes(), GRID_BOX, 'The 2017 design drawn as a grid: a column per token, a row per layer', 'g', { buttons: true });
  drawShapes(document.getElementById('figure'), figureShapes(), FIGURE_BOX, 'The 2017 paper figure, redrawn; its parts light up with the grid', 'f', { buttons: false });
  const list = document.getElementById('parts');
  v.parts.forEach((p) => {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', vars: { '--c': p.color }, click: () => select(p.id) },
      el('span', { class: 'sw', style: { background: p.color } }), el('span', { text: p.name }),
      el('span', { class: 'n mono', text: p.count === null ? UNCATALOGED.short : countText(p.count) }));
    refs.partButtons.set(p.id, b);
    list.append(el('li', {}, b));
  });
  // why most parts have no count: built from the data, so it stays true when a part goes live (owner feedback, 2026-12-04)
  const note = catalogNote();
  const noteEl = document.getElementById('catalog-note');
  noteEl.textContent = note ?? '';
  noteEl.hidden = note === null;
  // which drawing is which: an h2 on each box, the paper's original and the owner's interpretation (2026-12-04 18:1x)
  const c = designCaptions();
  document.getElementById('figure-h').textContent = c.paper.heading;
  document.getElementById('grid-h').textContent = c.grid.heading;
  document.getElementById('grid').setAttribute('aria-label', `${c.grid.heading}: the grid drawing; scrolls sideways on narrow screens`);
  document.getElementById('figure-caption').replaceChildren(
    el('span', { text: [c.paper.text, c.paper.extra].filter(Boolean).join(' ') }),
    c.paper.link ? el('a', { class: 'mono', href: c.paper.link.href, rel: 'noopener', text: c.paper.link.text }) : null,
    c.paper.facts ? el('span', { class: 'mono dim', text: c.paper.facts }) : null);
  document.getElementById('grid-caption').replaceChildren(el('span', { text: c.grid.text }));
}

// ---- apply: on every selection ----

function fillPanel() {
  const host = document.getElementById('panel');
  const p = designPanel(part);
  if (!p) {
    host.style.removeProperty('--c');
    host.replaceChildren(el('p', { class: 'hint', text: 'Pick a part of either drawing, or of the list, to see what the 2017 paper said about it and how many changes to it are checked since.' }));
    return;
  }
  host.style.setProperty('--c', p.color);
  host.replaceChildren(
    el('h2', { text: p.name }),
    el('div', { class: `when mono${p.absent ? ' absent' : ''}`, text: p.absent ? '2017: not in the paper' : '2017' }),
    el('p', { text: p.text }),
    el('div', { class: 'meta-row' },
      el('span', { class: 'tag mono', text: p.tag, style: { background: p.bg, color: p.fg } }),
      el('span', { class: 'mono', text: `facts ${p.facts}` }),
      el('span', { class: 'count', text: p.countText })),
    el('a', { href: p.href, text: 'Open in the field guide' }));
}

function apply() {
  const v = view({ part });
  const parts = new Map(v.parts.map((p) => [p.id, p]));
  for (const { n, part: id, base } of refs.shapes) {
    const p = parts.get(id);
    n.classList.toggle('on', p.on);
    n.classList.toggle('lit', p.lit);
    n.style.opacity = String(base * p.opacity);
  }
  for (const { n, part: id, buttons } of refs.hits) {
    const p = parts.get(id);
    n.classList.toggle('sel', p.on);
    if (!buttons) continue;
    n.setAttribute('aria-pressed', String(p.on));
    n.setAttribute('aria-label', p.count === null ? p.name : `${p.name}, ${countText(p.count)}`);
  }
  for (const p of v.parts) {
    const b = refs.partButtons.get(p.id);
    b.setAttribute('aria-pressed', String(p.on));
    b.style.opacity = p.opacity;
  }
  fillPanel();
}

// ---- keys ----

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (part) { clearSelection(); e.preventDefault(); }
    return;
  }
  const t = e.target;
  if ((e.key === 'Enter' || e.key === ' ') && t instanceof Element && t.getAttribute('role') === 'button' && !(t instanceof HTMLButtonElement)) {
    e.preventDefault();
    if (t.dataset.part) select(t.dataset.part);
  }
});

// ---- start ----

function showProblems(problems) {
  document.getElementById('problem-list').replaceChildren(...problems.map((p) => el('li', { text: p })));
  document.getElementById('problems-title').textContent = 'The data failed its check, so the drawings are not shown';
  document.getElementById('problems').hidden = false;
  document.getElementById('layout').hidden = true;
  for (const id of ['grid', 'figure', 'parts', 'panel', 'grid-caption', 'figure-caption']) document.getElementById(id).replaceChildren();
  document.body.dataset.state = 'problems';
}

async function load() {
  ({ view, toggle, checkData, designPart, designPanel, designCaptions, catalogNote, countText, UNCATALOGED } = await import('./field-guide.js'));
  ({ gridShapes, figureShapes, GRID_BOX, FIGURE_BOX } = await import('./field-guide-drawing.js'));
  ({ PARTS } = await import('./field-guide-data.js'));
}

function start() {
  const problems = checkData();
  if (problems.length) return showProblems(problems);
  part = designPart(location.hash);
  build(view({ part }));
  writeHash();
  apply();
  // narrow screens: the grid scrolls in its box; open it at the right edge, where the labels name the parts
  const grid = document.getElementById('grid');
  if (grid.scrollWidth > grid.clientWidth) grid.scrollLeft = grid.scrollWidth;
  addEventListener('hashchange', fromHash);
  document.body.dataset.state = 'ready';
}

try {
  await load();
  start();
} catch (e) {
  showProblems([`The page could not start: ${e && e.message ? e.message : String(e)}`]);
}
