// DOM for site/field-guide.html, the field guide. The only DOM code of the guide: it checks the data, builds
// the page once from view(), then on every selection only updates flags (on, opacity, borders, aria-pressed,
// hidden, the status bar) and redraws the timeline, so focus stays on the control that was used. All text goes
// in through textContent. Logic lives in field-guide.js (view, timeline, partMechs); the page adds no facts and
// recomputes no lit or dim flag. The hash is read only through parseHash.
//
// How it behaves:
//   - checkData() runs first. If it reports problems they are listed at the top and view() is never
//     called (it assumes clean data); body[data-state] becomes 'problems'.
//   - The part chips pick one part at a time, and only a chip sets the part filter. A picked part filters the
//     timeline and the index to partMechs(part) and shows that part's lineage between the chips and the
//     timeline; with no part, no lineage is shown. A mechanism or model pick only highlights: the chips light
//     the parts it changes and dim the rest, and no row, lane or lineage appears or goes. Picking never moves
//     the clicked control. '#part=attention&mech=gqa' is the chip plus the mechanism; '#mech=gqa' alone filters
//     nothing.
//   - The timeline shows #timeline-cue whenever it is wider than its box.
//   - A selected mechanism that is on the timeline gets a detail card (#timeline-detail) under the lane that holds
//     it, pinned to the visible width of the timeline box; however it was selected. It closes with the selection
//     (the same item again, its close button, Escape, Clear selection). Tab from the picked button goes into it.
//   - A hash that names both a mechanism and a model keeps the mechanism: the model is toggled off and
//     the hash rewritten, so a page never shows two selections that dim each other.
//   - The hash is rewritten to its canonical form on load (unknown values dropped).
//   - Escape (and the bar's Clear button) toggles off the mechanism, the model and the part; the
//     evidence filter and the coloring stay.
//   - The modules load through import() inside a try, so a data file that throws or does not parse, or a
//     view() that throws, shows the problems block instead of a blank page.
//   - Scene links come from sceneRefs() against scenes/manifest.json, loaded after the page is drawn; a scene
//     the manifest lacks gets no link, and a manifest that fails links none and shows #scenes-note
//     (body[data-scenes] ready|failed).
//   - An opened link with a mechanism (such as an old #mech=gqa) scrolls once, on load, to the first shown of
//     its lineage entry, its timeline entry and its index row.

let view, toggle, parseHash, toHash, checkData, sortIndex, sceneRefs, timeline, partMechs, countText, UNCATALOGED, modelTile, timelineDetail, layerFilters, layerMatch, filterNote, filterSelection, matchMechanism, cardFilters, filterCards, normalizeCards, parseCards;
let PARTS, SERIES, STRIP, MODELS;
let loadManifest;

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
const chip = (tag, bg, fg) => el('span', { class: 'tag mono', text: tag, style: { background: bg, color: fg } });
// the origin paper link: text and href come from view(), which builds both from the validated arXiv id only
const paperLink = (p) => (p ? el('a', { class: 'paper mono', href: p.href, target: '_blank', rel: 'noopener', text: p.text }) : null);
// the non-arXiv origin link (a commit, a blog post, a standard): text and href come from view(), which takes both from
// the validated origin only (originLink: https, no credentials). view() never gives both a paper and an origin.
const originLink = (o) => (o ? el('a', { class: 'origin mono', href: o.href, target: '_blank', rel: 'noopener', text: o.text }) : null);
const sourceLink = (x) => paperLink(x.paper) || originLink(x.origin);

let state = null;
let sortKey = null;
let searchQuery = '';
let lastTimelineSig = null;
const sceneHosts = [];
let sceneList = null; // the manifest's scenes once loaded ([] when it failed); null before
const refs = {
  legend: new Map(), chips: new Map(), lineages: new Map(), entries: new Map(),
  families: new Map(), refButtons: [], cards: [], rows: [], index: new Map(), byButtons: {}, tileMechs: [],
  timelineButtons: new Map(),
};

// ---- state ----

// one selection at a time between a mechanism and a model: the mechanism wins (see the header)
const single = (s) => (s.mech && s.model ? toggle(s, 'model', s.model) : s);

function writeHash() {
  history.replaceState(null, '', toHash({ ...state, cards: cardSel }) || location.pathname + location.search);
}

function render() {
  apply(view(state));
}

// a selection never moves the page: the reader stays at what they clicked (owner, 2026-12-04). Only a chip
// changes the part filter, so a mechanism or model pick changes no row or lane; it can still open the family
// of the selected entry in a lineage above, so the clicked control is measured before and put back after
// (review of the site split, 2026-12-04). The timeline is redrawn, so its button is found again by id.
function select(kind, id, anchor = null) {
  const top0 = anchor ? anchor.getBoundingClientRect().top : null;
  state = single(toggle(state, kind, id));
  writeHash();
  render();
  if (top0 === null) return;
  const now = anchor.isConnected ? anchor
    : [...document.querySelectorAll('#timeline button.ev')].find((b) => b.dataset.mech === anchor.dataset.mech);
  if (now) {
    const dy = now.getBoundingClientRect().top - top0;
    if (Math.abs(dy) >= 1) scrollBy(0, dy);
  }
}

function clearSelection() {
  let s = state;
  if (s.mech) s = toggle(s, 'mech', s.mech);
  if (s.model) s = toggle(s, 'model', s.model);
  if (s.part) s = toggle(s, 'part', s.part);
  state = s;
  writeHash();
  render();
}

function fromHash() {
  state = single(parseHash(location.hash));
  cardSel = parseCards(location.hash);
  applyCardVisibility();
  writeHash();
  render();
}

// ---- build: once ----

function buildHeader(v) {
  const legend = document.getElementById('legend');
  v.legend.forEach((l) => {
    // the meaning hides at narrow widths (CSS); the accessible name always carries it
    const b = el('button', { type: 'button', 'aria-pressed': 'false', 'aria-label': `${l.tag}: ${l.meaning}`, 'data-tag': l.tag,
      style: { background: l.bg, color: l.fg }, click: () => select('tag', l.tag) },
    el('span', { text: l.tag }), el('span', { class: 'meaning', text: ` · ${l.meaning}` }));
    refs.legend.set(l.tag, b);
    legend.append(b);
  });
  refs.byButtons.part = document.getElementById('by-part');
  refs.byButtons.series = document.getElementById('by-series');
  refs.byButtons.part.addEventListener('click', () => select('by', 'part'));
  refs.byButtons.series.addEventListener('click', () => select('by', 'series'));
  const key = document.getElementById('serieskey');
  for (const sr of Object.values(SERIES)) key.append(el('span', {}, el('span', { class: 'sw', style: { background: sr.color } }), sr.name));
}

// The layer kind filters above the model cards (owner feedback, 2026-12-04 18:04). Local state: not in the hash, not
// the page selection, and Escape does not clear it. Cards that do not match are hidden; the model-name dimming
// still applies to the cards that remain. One choice; the active one again, or All, clears it.
let layerKind = '';
function buildFilters() {
  const host = document.getElementById('model-filters');
  const all = el('button', { type: 'button', 'data-kind': '', 'aria-pressed': 'true', 'aria-label': `All models: ${MODELS.length}`, click: () => setLayerKind('') },
    'All', el('span', { class: 'k mono', text: String(MODELS.length) }));
  const kinds = layerFilters(MODELS, STRIP).map((f) => el('button', { type: 'button', 'data-kind': f.code, 'aria-pressed': 'false',
    'aria-label': `${f.name}: ${f.count} model${f.count === 1 ? '' : 's'}`, click: () => setLayerKind(layerKind === f.code ? '' : f.code) },
  el('i', { 'aria-hidden': 'true', style: { background: f.bg, borderColor: f.border } }), f.name, el('span', { class: 'k mono', text: String(f.count) })));
  host.replaceChildren(all, ...kinds);
}
function setLayerKind(code) {
  layerKind = code;
  for (const b of document.querySelectorAll('#model-filters button')) b.setAttribute('aria-pressed', String(b.dataset.kind === code));
  applyCardVisibility();
}

// The card filters (owner, 2026-12-22): When and Design buttons derived from the cards. State in the hash as
// cards=<ids>. A card shows when the layer kind filter and the card filters both keep it; the reference card is
// kept by the card filters, never hidden by them. Filtering never moves the page.
let cardSel = [];
let cardButtons = [];
function buildCardFilters() {
  const host = document.getElementById('card-filters');
  cardButtons = cardFilters(MODELS);
  const groups = [['when', 'When'], ['design', 'Design']];
  const all = el('button', { type: 'button', 'data-card-filter': '', 'aria-pressed': 'true', 'aria-label': `All models: ${MODELS.length}`, click: (ev) => setCardSel([], ev.currentTarget) },
    'All', el('span', { class: 'k mono', text: String(MODELS.length) }));
  const kids = [el('div', { class: 'fgroup' }, all)];
  for (const [g, label] of groups) {
    kids.push(el('div', { class: 'fgroup', role: 'group', 'aria-label': label }, el('span', { class: 'flabel mono', text: label }),
      cardButtons.filter((b) => b.group === g).map((b) => el('button', { type: 'button', 'data-card-filter': b.id, 'aria-pressed': 'false',
        'aria-label': `${b.label}: ${b.count} model${b.count === 1 ? '' : 's'}`, disabled: b.count === 0 ? '' : null,
        click: (ev) => setCardSel(cardSel.includes(b.id) ? cardSel.filter((x) => x !== b.id) : [...cardSel, b.id], ev.currentTarget) },
      b.label, el('span', { class: 'k mono', text: String(b.count) })))));
  }
  host.replaceChildren(...kids);
}
function setCardSel(ids, anchor = null) {
  const top0 = anchor ? anchor.getBoundingClientRect().top : null;
  cardSel = normalizeCards(ids, cardButtons);
  applyCardVisibility();
  writeHash();
  if (top0 === null) return;
  const dy = anchor.getBoundingClientRect().top - top0;
  if (Math.abs(dy) >= 1) scrollBy(0, dy);
}
function applyCardVisibility() {
  for (const b of document.querySelectorAll('#card-filters button')) {
    const id = b.dataset.cardFilter;
    b.setAttribute('aria-pressed', String(id === '' ? cardSel.length === 0 : cardSel.includes(id)));
  }
  const keep = new Set(filterCards(MODELS, cardSel));
  let shown = 0;
  for (const { a, model } of refs.cards) {
    a.hidden = !layerMatch(model, layerKind, STRIP) || !keep.has(model);
    if (!a.hidden) shown += 1;
  }
  const active = layerKind !== '' || cardSel.length > 0;
  const note = document.getElementById('model-count');
  note.textContent = active ? filterNote(shown, refs.cards.length) || '' : '';
  note.hidden = !active;
  const reference = refs.cards.filter(({ model }) => model.reference === true);
  const empty = document.getElementById('card-empty');
  empty.hidden = !(active && shown - reference.filter(({ a }) => !a.hidden).length === 0);
  // a selected model whose card is now hidden is cleared, so the bar never names a hidden card; the filters stay
  if (state && state.model) {
    const i = view(state).models.findIndex((m) => m.on);
    if (i >= 0 && refs.cards[i].a.hidden) {
      state = toggle(state, 'model', state.model);
      writeHash();
      render();
    }
  }
}

function buildChips(v) {
  const host = document.getElementById('chips');
  v.parts.forEach((p) => {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', 'data-part': p.id, vars: { '--c': p.color },
      'aria-label': `${p.name}, ${p.count === null ? UNCATALOGED.long.toLowerCase() : countText(p.count)}`, click: () => select('part', p.id) },
    el('span', { class: 'sw', 'aria-hidden': 'true' }), p.name);
    refs.chips.set(p.id, b);
    host.append(b);
  });
}

// a placeholder filled once the scene manifest has loaded (fillScenes); stays empty when it fails
const sceneLinks = (scene, scenes) => sceneRefs(scene, scenes).map((r) => el('a', { class: 'mono', href: r.href, text: `scene ${r.id}` }));
const sceneSlot = (scene) => {
  const n = el('span', { class: 'scenes' });
  if (typeof scene === 'string' && scene.trim()) {
    if (sceneList === null) sceneHosts.push({ n, scene });
    else n.replaceChildren(...sceneLinks(scene, sceneList));
  }
  return n;
};

async function fillScenes() {
  let scenes = [];
  try {
    const m = await loadManifest(new URL('../scenes/manifest.json', import.meta.url).href);
    scenes = m.ok ? m.scenes : [];
    document.body.dataset.scenes = m.ok ? 'ready' : 'failed';
  } catch {
    document.body.dataset.scenes = 'failed';
  }
  if (document.body.dataset.scenes === 'failed') {
    const note = document.getElementById('scenes-note');
    note.textContent = 'Scene links are unavailable: the scene list did not load.';
    note.hidden = false;
  }
  sceneList = scenes;
  for (const { n, scene } of sceneHosts) n.replaceChildren(...sceneLinks(scene, scenes));
  sceneHosts.length = 0;
}

// what an entry changes and its effect / trade-off: the same lines in the lineage entry and in the timeline's detail card
const entryText = (e) => [el('p', { text: e.cuts }), e.cost ? el('p', { class: 'cost', text: `Effect / trade-off: ${e.cost}` }) : null];

function buildEntry(e) {
  const btn = el('button', { type: 'button', class: 'ename', 'aria-pressed': 'false', click: (ev) => select('mech', e.id, ev.currentTarget) },
    el('b', { text: e.name }), el('span', { class: 'mono', text: e.whenText }));
  const meta = el('div', { class: 'meta-row' },
    chip(e.tag, e.bg, e.fg),
    e.state === 'research' ? el('span', { class: 'chip2 research', text: e.stateText }) : null,
    e.state === 'deployed' ? el('span', { class: 'chip2 deployed', text: e.stateText }) : null,
    e.state === 'shipped' && e.modelName ? el('span', { text: `ships in ${e.modelName}` }) : null,
    e.revertsName ? el('span', { class: 'chip2 reverses', text: `reverses ${e.revertsName}` }) : null,
    sourceLink(e),
    el('span', { class: 'mono', text: `facts ${e.facts}` }),
    sceneSlot(e.scene));
  const note = e.note ? el('details', { class: 'cite' }, el('summary', { text: 'provenance and notes' }), el('p', { class: 'note', text: e.note })) : null;
  const li = el('li', { class: 'entry', id: `mech-${e.id}` }, btn, entryText(e), note, meta);
  refs.entries.set(e.id, { li, btn });
  return li;
}

function buildLineages(v) {
  const host = document.getElementById('lineage');
  v.lineages.forEach((l) => {
    const p = v.parts.find((x) => x.id === l.part);
    const tag = v.legend.find((x) => x.tag === l.card.tag);
    const head = el('div', { class: 'head' }, el('h3', { id: `h-part-${l.part}`, text: l.name }),
      el('span', { class: 'count mono', text: p.count === null ? '' : countText(p.count) }));
    const card = el('div', { class: `card17${l.card.absent ? ' absent' : ''}` },
      el('div', { class: 'when mono', text: l.card.absent ? '2017: not in the paper' : '2017' }),
      el('p', { text: l.card.text }),
      el('div', { class: 'meta-row' }, chip(l.card.tag, tag.bg, tag.fg),
        el('span', { class: 'mono', text: `facts ${l.card.facts}` }),
        l.card.baseline.length ? el('span', { text: `starting point: ${l.card.baseline.join(', ')}` }) : null));
    const families = l.families.map((f) => {
      const d = el('details', { class: 'family' },
        el('summary', {}, el('span', { class: 'fname', text: f.name }), el('span', { class: 'idea', text: f.idea }),
          el('span', { class: 'span mono', text: `${f.span} · ${f.size} ${f.size === 1 ? 'entry' : 'entries'}` })),
        el('ol', { class: 'entries' }, f.entries.map(buildEntry)));
      refs.families.set(f.id, d);
      return d;
    });
    // one-line references to entries whose primary part is another one: collapsed, like a family
    const refsRow = l.refs.length ? el('details', { class: 'family refs-box' },
      el('summary', {}, el('span', { class: 'fname', text: 'Also changes this part' }),
        el('span', { class: 'idea', text: `listed in full under ${[...new Set(l.refs.map((r) => r.fromPartName))].join(', ')}` }),
        el('span', { class: 'span mono', text: `${l.refs.length} ${l.refs.length === 1 ? 'entry' : 'entries'}` })),
      el('div', { class: 'refs' }, l.refs.map((r) => {
        const b = el('button', { type: 'button', 'aria-pressed': 'false', text: `${r.name}, from ${r.fromPartName}`, click: (ev) => select('mech', r.id, ev.currentTarget) });
        refs.refButtons.push({ b, id: r.id, box: null });
        return b;
      }))) : null;
    if (refsRow) refs.refButtons.filter((x) => x.box === null).forEach((x) => { x.box = refsRow; });
    const section = el('section', { class: 'lineage', id: `part-${l.part}`, 'aria-labelledby': `h-part-${l.part}`, vars: { '--c': p.color }, hidden: '' },
      head, card, l.note ? el('p', { class: 'unverified-note', text: l.note }) : null, families, refsRow);
    refs.lineages.set(l.part, section);
    host.append(section);
  });
}

// A card's part tiles (owner feedback, 2026-12-04): each tile is a button that opens a section under the tiles of
// that card, with the model's mechanisms in that part (modelTile) or the part's 2017 line when it is unchanged. One
// open tile per card; the same tile again closes it. This is the card's own state: no hash, no page selection.
function openTile(card, tiles, detail, model, part) {
  const was = detail.dataset.part === part && !detail.hidden;
  for (const t of tiles) t.setAttribute('aria-expanded', 'false');
  detail.dataset.part = '';
  detail.replaceChildren();
  detail.hidden = true;
  refs.tileMechs = refs.tileMechs.filter((x) => x.detail !== detail);
  if (was) return;
  const t = modelTile(model, part);
  if (!t) return;
  tiles.find((b) => b.dataset.part === part).setAttribute('aria-expanded', 'true');
  detail.dataset.part = part;
  detail.style.setProperty('--c', t.color);
  const kids = [el('h4', { text: t.name })];
  if (t.lit) {
    if (t.absent) kids.push(el('p', { class: 'tlead', text: `${cap(t.text)}.` }));
    kids.push(el('p', { class: 'tlead', text: `${model.name} changes this part with:` }),
      el('div', { class: 'tmechs' }, t.mechs.map((x) => {
        const b = el('button', { type: 'button', class: 'tmech', 'aria-pressed': String(state.mech === x.id), text: x.name, click: (ev) => select('mech', x.id, ev.currentTarget) });
        refs.tileMechs.push({ b, id: x.id, detail });
        return b;
      })),
      el('button', { type: 'button', class: 'lineage-link', text: `See the ${t.name} lineage`, click: () => showLineage(part) }));
  } else {
    // a part not in the paper has no 2017 line to show (review fix round 1, 2026-12-04)
    kids.push(el('p', { class: 'tlead', text: `${cap(t.text)}.` }), t.y2017 ? el('p', { class: 'y2017', text: `2017: ${t.y2017}` }) : null);
  }
  detail.replaceChildren(...kids.filter(Boolean));
  detail.hidden = false;
}

const cap = (x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}`;

// "See the <part> lineage": picks the part chip (never toggles it off) and goes to the lineage. An explicit
// navigation, so it scrolls.
function showLineage(part) {
  if (state.part !== part) select('part', part);
  const section = document.getElementById(`part-${part}`);
  if (section) section.scrollIntoView({ block: 'start' });
}

function closeTiles() {
  let closed = false;
  for (const { tiles, detail } of refs.cards) {
    if (!detail.hidden) {
      const back = detail.contains(document.activeElement) ? tiles.find((b) => b.dataset.part === detail.dataset.part) : null;
      for (const t of tiles) t.setAttribute('aria-expanded', 'false');
      detail.hidden = true;
      detail.replaceChildren();
      detail.dataset.part = '';
      closed = true;
      if (back) back.focus({ preventScroll: true });
    }
  }
  refs.tileMechs = [];
  return closed;
}

function buildCards(v) {
  const host = document.getElementById('cards');
  v.models.forEach((m) => {
    const litNames = m.parts.filter((c) => c.lit).map((c) => PARTS[c.id].name);
    const rows = m.rows.map((r) => {
      const d = el('div', {}, el('dt', { text: r.k }), el('dd', { text: r.v }), chip(r.tag, r.bg, r.fg));
      refs.rows.push(d);
      return d;
    });
    const btn = el('button', { type: 'button', 'aria-pressed': 'false', text: m.name, click: (ev) => select('model', m.slug, ev.currentTarget) });
    const detail = el('div', { class: 'tile-detail', hidden: '' });
    const tiles = m.parts.map((c) => el('button', { type: 'button', class: c.lit ? 'tile lit' : 'tile', 'data-part': c.id, 'aria-expanded': 'false',
      'aria-label': `${PARTS[c.id].name}: ${c.lit ? 'changed' : PARTS[c.id].absent === true ? 'not in the 2017 paper, not changed' : 'unchanged'}`, vars: { '--c': PARTS[c.id].color },
      click: () => openTile(a, tiles, detail, m, c.id) }, el('span', { class: 'tip', 'aria-hidden': 'true', text: PARTS[c.id].name })));
    // the layer pattern: a visible label, the squares with their kind, and the pattern in words (owner feedback, 2026-12-04)
    const p = m.pattern;
    const pattern = p ? [
      el('div', { class: 'strip', role: 'img', 'aria-label': p.label },
        el('span', { class: 'plabel', text: 'Layer pattern' }),
        p.cells.map((c, i) => el('i', { title: c.name, style: { background: m.strip[i].bg, borderColor: m.strip[i].border } })),
        p.note ? el('span', { class: 'snote mono', text: p.note }) : null),
      // the strip's label already carries the reading for a screen reader; the paragraph is for the eye (review fix round 1)
      el('p', { class: 'reading', 'aria-hidden': 'true', text: p.text })] : [];
    const a = el('article', {},
      el('div', { class: 'top' },
        el('div', {}, el('h3', {}, btn), el('div', { class: 'meta', text: m.meta }), m.reference ? el('span', { class: 'chip2 reference', text: 'reference: the 2017 design' }) : null),
        el('span', { class: 'role mono', text: m.role, style: { color: m.roleColor, borderColor: m.roleColor } })),
      el('div', { class: 'mini', role: 'group', 'aria-label': `Parts: ${litNames.length ? `changes ${litNames.join(', ')}` : 'changes none of the nine parts'}` },
        tiles, el('span', { class: 'count mono', text: `${litNames.length} of ${m.parts.length} parts changed` })),
      detail,
      pattern,
      el('dl', {}, rows),
      el('div', { class: 'src mono', text: `facts: ${m.facts}` }));
    refs.cards.push({ a, btn, tiles, detail, model: MODELS.find((x) => x.name === m.name) });
    host.append(a);
  });
}

function buildIndex(v) {
  v.index.forEach((x) => {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', text: x.name, click: (ev) => select('mech', x.id, ev.currentTarget) });
    const tr = el('tr', { 'data-mech': x.id },
      el('td', { class: 'm' }, b), el('td', { text: x.partName }), el('td', { class: 'f mono', text: x.whenText }),
      el('td', { class: 'c', text: x.cuts }), el('td', { class: x.exampleNote ? 'x state' : 'x', text: x.example }),
      el('td', { class: 's' }, sceneSlot(x.scene)),
      // the source: the paper link when there is one, then always the evidence tag and the fact rows the entry rests on
      el('td', { class: 'src' }, sourceLink(x), el('span', { class: 'rows' }, chip(x.tag, x.bg, x.fg), el('span', { class: 'mono', text: x.facts }))));
    refs.index.set(x.id, { tr, b });
  });
  for (const btn of document.querySelectorAll('th button[data-sort]')) {
    btn.addEventListener('click', () => {
      sortKey = sortKey === btn.dataset.sort ? null : btn.dataset.sort;
      orderIndex(view(state).index);
    });
  }
  const input = document.getElementById('index-search');
  const clearBtn = document.getElementById('index-search-clear');
  if (input) {
    const syncSearch = () => {
      searchQuery = input.value;
      if (clearBtn) clearBtn.hidden = searchQuery.trim() === '';
      applyIndexFilter(view(state));
    };
    input.addEventListener('input', syncSearch);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        input.value = '';
        syncSearch();
        input.focus();
      });
    }
  }
  orderIndex(v.index);
}

function applyIndexFilter(v) {
  const shown = v.state.part ? new Set(partMechs(v.state.part)) : null;
  let totalInPart = 0;
  let visible = 0;
  for (const x of v.index) {
    const { tr, b } = refs.index.get(x.id);
    const inPart = shown === null || shown.has(x.id);
    if (inPart) totalInPart += 1;
    const match = inPart && matchMechanism(x, searchQuery);
    if (match) visible += 1;
    tr.dataset.on = String(x.on);
    tr.style.opacity = x.opacity;
    tr.hidden = !match;
    b.setAttribute('aria-pressed', String(x.on));
  }
  const countEl = document.getElementById('index-count');
  if (countEl) {
    countEl.textContent = searchQuery.trim()
      ? `Showing ${visible} of ${totalInPart} mechanism${totalInPart === 1 ? '' : 's'}`
      : '';
  }
}

function orderIndex(rows) {
  const tbody = document.getElementById('index');
  for (const x of sortIndex(rows, sortKey)) tbody.append(refs.index.get(x.id).tr);
  for (const th of document.querySelectorAll('th[id^="th-"]')) {
    if (th.id === `th-${sortKey}`) th.setAttribute('aria-sort', 'ascending');
    else th.removeAttribute('aria-sort');
  }
}

// ---- apply: on every selection ----

// The detail card for the selected mechanism (owner feedback, 2026-12-04): the lineage entry's view data
// (timelineDetail), laid out as a card, with the citations in a closed disclosure. It spans the grid row under its
// lane and is sticky at the left of the timeline box, as wide as the box, so it reads in full when the timeline is
// scrolled sideways.
function buildDetail(d) {
  const e = d.entry;
  const head = el('div', { class: 'dhead' },
    el('h3', { text: e.name, style: { color: e.color } }), el('span', { class: 'mono w', text: e.whenText }),
    el('button', { type: 'button', class: 'close', 'aria-label': `Close the details of ${e.name}`, text: 'Close', click: () => {
      const id = e.id;
      select('mech', id);
      const b = [...document.querySelectorAll('#timeline button.ev')].find((x) => x.dataset.mech === id);
      if (b) b.focus({ preventScroll: true });
    } }));
  const facts = el('div', { class: 'meta-row' },
    el('span', { text: e.partName }),
    el('span', { class: e.state === 'research' ? 'chip2 research' : e.state === 'deployed' ? 'chip2 deployed' : 'chip2', text: e.stateText }),
    chip(e.tag, e.bg, e.fg), sourceLink(e));
  const example = el('p', { class: e.exampleNote ? 'ex state' : 'ex', text: e.exampleNote ? e.example : `Example: ${e.example}` });
  const cite = el('details', { class: 'cite' }, el('summary', { text: 'details and citations' }),
    e.note ? el('p', { class: 'note', text: e.note }) : null,
    el('div', { class: 'meta-row' }, el('span', { class: 'mono', text: `facts ${e.facts}` }), sceneSlot(e.scene)));
  const actions = el('div', { class: 'dactions' }, el('button', { type: 'button', class: 'to-index', text: 'Show in the index', click: () => {
    const row = refs.index.get(e.id);
    if (!row) return;
    row.tr.scrollIntoView({ block: 'center' });
    row.b.focus({ preventScroll: true });
  } }));
  return el('div', { class: 'detail', id: 'timeline-detail', 'data-mech': e.id, role: 'region', 'aria-label': `${e.name}, details`,
    vars: { '--c': e.color }, style: { gridColumn: '1 / -1' } }, head, facts, entryText(e), example, cite, actions);
}

// the card follows the picked button in tab order: Tab from the button goes into the card, Shift+Tab from the card's
// first stop comes back, Tab from its last stop goes on to the item after the picked one, and Shift+Tab from that
// item comes back to the card's last stop
const FOCUSABLE = 'a[href], button, summary';
function detailKeys(e) {
  if (e.key !== 'Tab') return;
  const card = document.getElementById('timeline-detail');
  if (!card || !state || !state.mech) return;
  const picked = [...document.querySelectorAll('#timeline button.ev')].find((b) => b.dataset.mech === state.mech);
  if (!picked) return;
  const stops = [...card.querySelectorAll(FOCUSABLE)].filter((n) => n.getClientRects().length > 0);
  if (!stops.length) return;
  const t = e.target;
  const all = [...document.querySelectorAll('#timeline button.ev')];
  const next = all[all.indexOf(picked) + 1];
  if (t === picked && !e.shiftKey) { e.preventDefault(); stops[0].focus(); return; }
  if (t === stops[0] && e.shiftKey) { e.preventDefault(); picked.focus(); return; }
  if (t === stops[stops.length - 1] && !e.shiftKey && next) { e.preventDefault(); next.focus(); return; }
  // and back: Shift+Tab from the item after the picked one goes to the card's last stop (review fix round 1)
  if (t === next && e.shiftKey) { e.preventDefault(); stops[stops.length - 1].focus(); }
}

// the timeline's lanes and years follow the part filter, so it is redrawn only when structure changes;
// highlight-only updates (model pick, tag filter without detail-card change) patch existing buttons in place
function drawTimeline() {
  const t = timeline(state);
  const detail = timelineDetail(state);
  const host = document.getElementById('timeline');
  const narrow = matchMedia('(max-width: 600px)').matches;
  const sig = `${state.part ?? ''}|${detail ? `${detail.lane}:${detail.entry.id}:${state.by}` : ''}|${narrow ? 1 : 0}`;
  if (sig === lastTimelineSig && refs.timelineButtons.size > 0) {
    for (const lane of t.lanes) {
      for (const cell of lane.cells) {
        for (const e of cell) {
          const b = refs.timelineButtons.get(e.id);
          if (!b) continue;
          b.setAttribute('aria-pressed', String(e.on));
          b.style.setProperty('--c', e.color);
          b.style.opacity = String(e.opacity);
        }
      }
    }
    document.getElementById('timeline-note').textContent = t.note;
    return;
  }
  lastTimelineSig = sig;
  refs.timelineButtons.clear();
  // focus inside a card that this redraw removes (Escape, Clear selection) goes to the item that was picked, not to
  // <body> (review fix round 1, 2026-12-04); focus in a card that stays goes back to the same stop
  const oldCard = document.getElementById('timeline-detail');
  const inCard = oldCard && oldCard.contains(document.activeElement)
    ? { mech: oldCard.dataset.mech, stop: [...oldCard.querySelectorAll(FOCUSABLE)].indexOf(document.activeElement) } : null;
  const focused = inCard ? inCard.mech
    : document.activeElement && host.contains(document.activeElement) ? document.activeElement.dataset.mech : null;
  // a busy year gets a wider column, so its entries sit side by side instead of in one tall stack:
  // k = entries per row in that year's busiest cell, 1 to 4 (one per 6 entries), each slot 136 px
  const head = narrow ? 104 : 140;
  const ks = t.years.map((_, i) => Math.min(4, Math.max(1, ...t.lanes.map((l) => Math.ceil(l.cells[i].length / 6)))));
  host.style.gridTemplateColumns = t.lanes.length ? `${head}px ${ks.map((k) => `minmax(${k * 136}px, ${k}fr)`).join(' ')}` : '1fr';
  host.style.minWidth = t.lanes.length ? `${head + ks.reduce((n, k) => n + k * 136, 0)}px` : '';
  const kids = [];
  if (t.lanes.length === 0) {
    kids.push(el('div', { class: 'timeline-empty', style: { gridColumn: '1 / -1' }, text: 'No entry here has a checked date.' }));
  } else {
    kids.push(el('div', {}), ...t.years.map((y) => el('div', { class: 'year mono', text: y })));
    for (const lane of t.lanes) {
      kids.push(el('div', { class: 'lane', 'data-part': lane.part, vars: { '--c': lane.color }, text: lane.name }));
      for (const cell of lane.cells) {
        kids.push(el('div', { class: 'cell' }, cell.map((e) => {
          const btn = el('button', { type: 'button', class: 'ev', 'data-mech': e.id, 'aria-pressed': String(e.on),
            vars: { '--c': e.color }, style: { opacity: String(e.opacity) }, click: (ev) => select('mech', e.id, ev.currentTarget) },
          el('span', { class: 'n', text: e.name }), el('span', { class: 'w mono', text: e.whenText }));
          refs.timelineButtons.set(e.id, btn);
          return btn;
        })));
      }
      if (detail && detail.lane === lane.part) kids.push(buildDetail(detail));
    }
  }
  host.replaceChildren(...kids);
  splitLane(host);
  document.getElementById('timeline-note').textContent = t.note;
  updateCue();
  pinDetail();
  const card = document.getElementById('timeline-detail');
  const stop = inCard && card && card.dataset.mech === inCard.mech ? card.querySelectorAll(FOCUSABLE)[inCard.stop] : null;
  if (stop) stop.focus({ preventScroll: true });
  else if (focused) {
    const again = [...host.querySelectorAll('button.ev')].find((b) => b.dataset.mech === focused);
    if (again) again.focus({ preventScroll: true });
  }
}

// A lane can be far taller than a screen (Attention at 1280: about 490 px), so a card under the whole lane can land
// out of view. The picked lane is split at the picked item's row: the items that start below it move to a
// continuation row after the card. Nothing above the card moves, and the card sits right under the picked item.
function splitLane(host) {
  const card = document.getElementById('timeline-detail');
  if (!card || !state.mech) return;
  const picked = [...host.querySelectorAll('button.ev')].find((b) => b.dataset.mech === state.mech);
  if (!picked) return;
  const cells = [];
  for (let n = card.previousElementSibling; n && n.classList.contains('cell'); n = n.previousElementSibling) cells.unshift(n);
  const lane = cells.length ? cells[0].previousElementSibling : null;
  const cut = picked.getBoundingClientRect().bottom - 0.5;
  const later = cells.map((c) => [...c.querySelectorAll('button.ev')].filter((b) => b.getBoundingClientRect().top >= cut));
  if (!lane || later.every((list) => list.length === 0)) return;
  const label = el('div', { class: 'lane-cont', 'aria-hidden': 'true', vars: { '--c': lane.style.getPropertyValue('--c') } });
  const conts = later.map((list) => el('div', { class: 'cell' }, list));
  card.after(label, ...conts);
}

// The detail card is at most CARD_MAX px wide (the visible box width below that) and sits under the picked item:
// its left edge at the button's when the card fits in the visible part of the box from there, otherwise moved left
// just enough (owner feedback, 2026-12-04 18:04: "maybe we can make it not so wide"). It is placed again when the
// timeline scrolls sideways, so it never leaves the visible box.
const CARD_MAX = 560;
function pinDetail() {
  const host = document.getElementById('timeline');
  const box = host.parentElement;
  const card = document.getElementById('timeline-detail');
  if (!card) return;
  const picked = state && state.mech ? [...host.querySelectorAll('button.ev')].find((b) => b.dataset.mech === state.mech) : null;
  const w = Math.min(CARD_MAX, box.clientWidth);
  card.style.width = `${w}px`;
  card.style.marginLeft = '0px';
  // all in viewport x: the grid area's left, the visible part of the box, the picked button
  const origin = card.getBoundingClientRect().left;
  const lo = box.getBoundingClientRect().left + box.clientLeft;
  const hi = lo + box.clientWidth - w;
  const want = picked ? picked.getBoundingClientRect().left : lo;
  const x = Math.max(lo, Math.min(hi, want));
  card.style.marginLeft = `${Math.max(0, x - origin)}px`;
}

// the sideways cue shows whenever the timeline is wider than its box, at any width
function updateCue() {
  const box = document.getElementById('timeline').parentElement;
  document.getElementById('timeline-cue').hidden = !(box.scrollWidth > box.clientWidth + 1);
}

function applyBar(v) {
  const bar = document.getElementById('bar');
  bar.replaceChildren();
  const s = v.status;
  if (s.idle) bar.append(el('span', { class: 'hint', text: 'Pick a part, a mechanism or a model. Escape clears the selection.' }));
  if (s.part) bar.append(el('span', {}, el('span', { class: 'sw', style: { background: s.part.color } }), el('b', { text: s.part.name }), ` · ${s.part.text}`));
  if (s.mech) bar.append(el('span', {}, el('b', { text: s.mech.name, style: { color: s.mech.color } }), ` · ${s.mech.text}`,
    s.mech.paper || s.mech.origin ? ' · ' : null, sourceLink(s.mech)));
  if (s.model) bar.append(el('span', {}, el('b', { text: s.model.name }), ` · ${s.model.text}`));
  if (s.tag) bar.append(el('span', {}, 'Evidence ', el('span', { class: 'chip mono', text: s.tag.tag, style: { background: s.tag.bg, color: s.tag.fg } }), ` · ${s.tag.text}`));
  if (s.part || s.mech || s.model) bar.append(el('button', { type: 'button', class: 'clear', text: 'Clear selection', click: clearSelection }));
  document.documentElement.style.setProperty('--bar-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
}

function apply(v) {
  v.legend.forEach((l) => {
    const b = refs.legend.get(l.tag);
    b.setAttribute('aria-pressed', String(l.on));
    b.style.borderColor = l.on ? l.fg : 'transparent';
    b.style.opacity = l.opacity;
  });
  // a selected mechanism or model lights the parts it changes and dims the rest (view().parts lit, opacity)
  for (const p of v.parts) {
    const b = refs.chips.get(p.id);
    b.setAttribute('aria-pressed', String(p.on));
    b.classList.toggle('lit', p.lit);
    b.style.opacity = p.opacity;
  }
  refs.byButtons.part.setAttribute('aria-pressed', String(v.state.by === 'part'));
  refs.byButtons.series.setAttribute('aria-pressed', String(v.state.by === 'series'));
  document.getElementById('serieskey').hidden = v.state.by !== 'series';

  let anyOpen = false;
  for (const l of v.lineages) {
    refs.lineages.get(l.part).hidden = !l.open;
    anyOpen = anyOpen || l.open;
    for (const f of l.families) {
      if (f.open) refs.families.get(f.id).open = true; // open the family of the selected entry; never close one the reader opened
      for (const e of f.entries) {
        const { li, btn } = refs.entries.get(e.id);
        btn.setAttribute('aria-pressed', String(e.on));
        li.classList.toggle('on', e.on);
        li.style.opacity = e.opacity;
        li.style.setProperty('--c', e.color);
      }
    }
  }
  document.getElementById('lineage').hidden = !anyOpen;
  for (const { b, id, box } of refs.refButtons) {
    b.setAttribute('aria-pressed', String(v.state.mech === id));
    if (v.state.mech === id) box.open = true; // as with families: opened for the selection, never closed for the reader
  }

  for (const { b, id } of refs.tileMechs) b.setAttribute('aria-pressed', String(v.state.mech === id));
  let row = 0;
  v.models.forEach((m, i) => {
    const { a, btn } = refs.cards[i];
    btn.setAttribute('aria-pressed', String(m.on));
    a.style.opacity = m.opacity;
    a.style.borderColor = m.border || (m.on ? 'var(--accent)' : '');
    a.style.boxShadow = m.border ? `0 0 0 1px ${m.border}` : '';
    m.rows.forEach((r) => { refs.rows[row].style.opacity = r.opacity; row += 1; });
  });

  applyIndexFilter(v);
  drawTimeline();
  applyBar(v);
}

// ---- keys ----

document.addEventListener('keydown', (e) => {
  const input = document.getElementById('index-search');
  if (e.key === 'Escape' && input && document.activeElement === input && input.value) {
    input.value = '';
    searchQuery = '';
    const clearBtn = document.getElementById('index-search-clear');
    if (clearBtn) clearBtn.hidden = true;
    applyIndexFilter(view(state));
    e.preventDefault();
    return;
  }
  // an open part tile closes first; the next Escape clears the selection
  if (e.key === 'Escape' && closeTiles()) { e.preventDefault(); return; }
  if (e.key === 'Escape' && state && (state.part || state.mech || state.model)) {
    clearSelection();
    e.preventDefault();
  }
});

// ---- start ----

function showProblems(problems) {
  const list = document.getElementById('problem-list');
  list.replaceChildren(...problems.map((p) => el('li', { text: p })));
  document.getElementById('problems-title').textContent = 'The guide’s data failed its check, so the guide is not drawn';
  document.getElementById('problems').hidden = false;
  document.getElementById('bar').hidden = true;
  for (const s of document.querySelectorAll('section')) s.hidden = true;
  for (const id of ['lineage', 'chips', 'timeline', 'cards', 'index', 'legend']) document.getElementById(id).replaceChildren();
  document.body.dataset.state = 'problems';
}

async function load() {
  ({ view, toggle, parseHash, toHash, checkData, sortIndex, sceneRefs, timeline, partMechs, countText, UNCATALOGED, modelTile, timelineDetail, layerFilters, layerMatch, filterNote, filterSelection, matchMechanism, cardFilters, filterCards, normalizeCards, parseCards } = await import('./field-guide.js'));
  ({ PARTS, SERIES, STRIP, MODELS } = await import('./field-guide-data.js'));
  ({ loadManifest } = await import('./browser.js'));
}

function start() {
  const problems = checkData();
  if (problems.length) return showProblems(problems);
  state = single(parseHash(location.hash));
  cardSel = parseCards(location.hash);
  const first = view(state);
  buildHeader(first);
  buildChips(first);
  buildLineages(first);
  buildCards(first);
  buildFilters();
  buildCardFilters();
  buildIndex(first);
  applyCardVisibility();
  writeHash();
  apply(first);
  addEventListener('hashchange', fromHash);
  addEventListener('resize', () => { updateCue(); pinDetail(); });
  document.getElementById('timeline').parentElement.addEventListener('scroll', pinDetail, { passive: true });
  document.getElementById('timeline').addEventListener('keydown', detailKeys);
  document.body.dataset.state = 'ready';
  fillScenes();
  // an opened link with a mechanism (such as an old #mech=gqa) lands on its entry
  // the first of its places that is shown: the lineage entry (a chip picked), the timeline, the index row
  const places = state.mech ? [document.getElementById(`mech-${state.mech}`),
    [...document.querySelectorAll('#timeline button.ev')].find((b) => b.dataset.mech === state.mech),
    [...document.querySelectorAll('#index tr')].find((r) => r.dataset.mech === state.mech)] : [];
  const target = places.find((n) => n && n.getClientRects().length > 0);
  if (target) target.scrollIntoView({ block: 'center' });
}

try {
  await load();
  start();
} catch (e) {
  showProblems([`The guide could not start: ${e && e.message ? e.message : String(e)}`]);
}
