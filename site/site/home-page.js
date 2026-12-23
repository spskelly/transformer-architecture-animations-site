// DOM for site/index.html, the home page. Forwards a field guide hash to field-guide.html, fills the paper
// line, and builds one card per series from scenes/manifest.json with seriesCards (site/home.js). All text goes
// in through textContent. The hash is read only through forwardTarget.
//
// How it behaves:
//   - A hash with any field guide key (part, mech, model, tag, by) is sent on with location.replace before
//     anything is drawn; any other hash (such as a scene id) is left alone.
//   - The modules load through import() inside a try: a field guide data file that fails costs only the
//     paper line and the forwarding, not the series cards.
//   - Each series card has id series-<n>, opens its first scene's page and lists every scene with a link to
//     its own page (site/scene.html?id=<id>).
//   - A manifest that does not load or parse shows #series-note and no series cards; the two large cards are
//     static and always there. body[data-series] becomes ready or failed.
//   - The series cards are drawn after the load, so a #series-<n> link from a scene page scrolls once they
//     are in place.

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  kids.flat().forEach((c) => c !== null && c !== undefined && c !== false && n.append(c));
  return n;
};

import { PAPER, formatPaperLine } from './paper.js';

const GUIDE_HASH = /(?:^|[#&])(?:part|mech|model|tag|by)=/;
// a local wrapper: only loads field-guide.js when the hash actually carries a field guide key
async function forwardTarget(hash) {
  if (typeof hash !== 'string' || !GUIDE_HASH.test(hash)) return null;
  try {
    const guide = await import('./field-guide.js');
    return guide.forwardTarget(hash);
  } catch {
    return null;
  }
}

function paperLine() {
  try {
    const p = formatPaperLine(PAPER);
    document.getElementById('paper').append(el('span', { text: p.authorsText }), el('span', { text: p.whenText }),
      el('a', { href: `https://arxiv.org/abs/${encodeURIComponent(p.arxiv)}`, text: `arXiv ${p.arxiv}` }),
      el('span', { class: 'facts', text: `facts ${p.facts}` }));
  } catch {
    // no paper line; the title is static
  }
}

// one link per scene: number, title, and the runtime when the manifest gives a usable one
function sceneItem(s) {
  return el('li', {}, el('a', { href: s.href },
    el('span', { class: 'num mono', text: s.number }), el('span', { class: 't', text: s.title }),
    s.runtime ? el('span', { class: 'rt mono', text: s.runtime }) : null));
}

function card(c) {
  const media = c.still ? el('img', { src: c.still, alt: c.alt, width: 640, height: 360 }) : el('div', { class: 'noimg', 'aria-hidden': 'true' });
  return el('article', { class: 'card', id: c.anchor },
    el('a', { href: c.href }, media, el('h3', { text: c.title })),
    c.summary ? el('p', { class: 'summary', text: c.summary }) : null,
    el('p', { class: 'facts mono', text: `${c.countText} · ${c.runtimeText}` }),
    el('ol', { class: 'scenes', 'aria-label': `Scenes in ${c.title}` }, c.scenes.map(sceneItem)));
}

async function seriesSection() {
  let result = { ok: false, cards: [] };
  let seriesAnchor = () => null;
  try {
    const [{ seriesCards, seriesAnchor: anchorOf }, { SERIES_INFO }] = await Promise.all([import('./home.js'), import('./series-info.js')]);
    const res = await fetch(new URL('../scenes/manifest.json', import.meta.url).href, { cache: 'no-store' });
    seriesAnchor = anchorOf;
    if (res.ok) result = seriesCards(JSON.parse(await res.text()), SERIES_INFO);
  } catch {
    result = { ok: false, cards: [] };
  }
  document.getElementById('series').replaceChildren(...result.cards.map(card));
  const seriesNote = document.getElementById('series-note');
  seriesNote.textContent = result.ok ? '' : 'The scene list did not load, so the series cannot be shown.';
  seriesNote.hidden = result.ok;
  document.body.dataset.series = result.ok ? 'ready' : 'failed';
  // the cards did not exist when the browser looked for the #series-<n> target: scroll to it now. The hash
  // only picks among the anchors just drawn (seriesAnchor, site/home.js), never used as a selector.
  const anchor = seriesAnchor(location.hash, result.cards);
  if (anchor) document.getElementById(anchor).scrollIntoView();
}

const target = await forwardTarget(location.hash);
if (target) {
  location.replace(target);
} else {
  paperLine();
  await seriesSection();
}
