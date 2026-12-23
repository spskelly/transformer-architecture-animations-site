// View logic for the design page, the field guide and the home page's forwarding. Pure functions, no DOM, so
// Node can test them (tests/unit/site-field-guide.test.mjs, tests/unit/site-split.test.mjs).
//
//   normalizeState(raw)        -> { part, mech, model, tag, by }; ids are known or null, by is 'part' or 'series'
//   parseHash(location.hash)   -> state from '#part=..&mech=..&model=..&tag=..&by=..' (any subset, first 300 chars)
//   toHash(state)              -> the hash for a state ('' when nothing is selected)
//   toggle(state, kind, id)    -> the next state after clicking a part, mechanism, model, tag or grouping
//                                 (clearing is toggling each selected kind off; there is no 'clear' kind)
//   sortIndex(rows, key)       -> view().index rows sorted by 'name', 'part' or 'date' (page-only state)
//   forwardTarget(hash)        -> './field-guide.html' plus the sanitized hash when the hash has any field guide
//                                 key, else null (a scene id or an empty hash stays on the home page)
//   designPart(hash)           -> the part id of '#part=..' for the design page; every other key is ignored
//   designPanel(part)          -> the design page's panel for one part (null for an unknown id)
//   partMechs(part)            -> the mechanism ids that change a part (primary or second part, baselines included)
//   timeline(state)            -> the field guide's timeline: years, one lane per part, dated entries per year
//   modelUses(model, mech)     -> whether a model card lights for a mechanism
//   modelParts(model)          -> the part ids a model card lights
//   view(state)                -> everything the page draws: parts, lineages, models, index, status
//   checkData(data)            -> list of problems in the registries (empty when consistent)
//   countText(count)           -> '3 changes since 2017', or UNCATALOGED.long when the part's changes are not cataloged
//   catalogNote(data)          -> one line naming the parts with a checked change list, or null when all have one
//   designCaptions(data)       -> the design page's two headings and captions: the paper's figure and the owner's grid
//   stripReading(strip, note)  -> a model card's layer pattern in words ({ cells, text, note, label }), or null
//   modelPartMechs(model, part)-> the mechanisms a card uses in one part ([{ id, name }])
//   modelTile(model, part)     -> what a card's part tile opens: lit, its mechanisms, or the 2017 line
//   timelineDetail(state)      -> the timeline's detail card for the selected mechanism: its lane and entry, or null
//   paperId(mech)              -> the mechanism's validated arXiv id, or null; the only source of a paper link's href
//   originLink(mech)           -> the mechanism's validated { label, url } origin, or null; the only source of an origin link
//
// Trust: the hash is untrusted text. It only ever resolves to an id taken from the registries.

import * as registries from './field-guide-data.js';

const { TAGS, CHECKED_TAGS, MECHANISMS, UNIVERSAL, PARTS, FAMILIES, MODELS } = registries;

const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

// slug(name): lowercase, runs of non-alphanumerics become '-'. A model is named in the hash by its slug.
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const MODEL_SLUGS = new Set(MODELS.map((m) => slug(m.name)));

const HASH_KEYS = ['part', 'mech', 'model', 'tag', 'by', 'cards'];
const HASH_LIMIT = 300;

// a mechanism's primary part: through its family, or directly for the baseline mechanisms
function partIn(data, mech) {
  const m = data.MECHANISMS[mech];
  return has(data.FAMILIES, m.family) ? data.FAMILIES[m.family].part : m.part;
}

// the same rules against any registry set (view takes one so tests can pass small ones)
function normalizeIn(raw, data) {
  const s = raw && typeof raw === 'object' ? raw : {};
  // only a part chip sets the part: a mechanism never implies one (review of the site split, 2026-12-04). A
  // mechanism the picked part does not hold could not be seen under that filter, so it is dropped.
  const part = has(data.PARTS, s.part) ? s.part : null;
  const known = has(data.MECHANISMS, s.mech) ? s.mech : null;
  const mech = known && part && !partMechs(part, data).includes(known) ? null : known;
  const slugs = data === registries ? MODEL_SLUGS : new Set(data.MODELS.map((m) => slug(m.name)));
  return {
    part,
    mech,
    model: typeof s.model === 'string' && slugs.has(s.model) ? s.model : null,
    // only the checked tags are a filter: secondary and unverified are not on the page (fix round 1)
    tag: has(data.TAGS, s.tag) && Array.isArray(data.CHECKED_TAGS) && data.CHECKED_TAGS.includes(s.tag) ? s.tag : null,
    by: s.by === 'series' ? 'series' : 'part',
  };
}

export function normalizeState(raw) {
  return normalizeIn(raw, registries);
}

// the raw values of the known keys in the first HASH_LIMIT characters; the first of a repeated key wins
function hashPairs(hash) {
  const text = typeof hash === 'string' ? hash.slice(0, HASH_LIMIT).replace(/^#/, '') : '';
  const out = {};
  for (const pair of text.split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const k = pair.slice(0, eq);
    if (HASH_KEYS.includes(k) && !Object.hasOwn(out, k)) out[k] = pair.slice(eq + 1);
  }
  return out;
}

export function parseHash(hash) {
  return normalizeState(hashPairs(hash));
}

// designPart(location.hash): the part named by '#part=<id>' on the design page, or null. Only parts are
// selectable there, so every other key is ignored.
export function designPart(hash) {
  return normalizeState({ part: hashPairs(hash).part }).part;
}

export function toHash(state) {
  const s = normalizeState(state);
  const cards = normalizeCards(state && state.cards);
  const parts = [];
  if (s.part) parts.push(`part=${s.part}`);
  if (s.mech) parts.push(`mech=${s.mech}`);
  if (s.model) parts.push(`model=${s.model}`);
  if (s.tag) parts.push(`tag=${s.tag}`);
  if (s.by !== 'part') parts.push(`by=${s.by}`);
  if (cards.length) parts.push(`cards=${cards.join(',')}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

const KIND_KNOWN = {
  part: (id) => has(PARTS, id),
  mech: (id) => has(MECHANISMS, id),
  model: (id) => typeof id === 'string' && MODEL_SLUGS.has(id),
  tag: (id) => has(TAGS, id) && CHECKED_TAGS.includes(id),
  by: (id) => id === 'part' || id === 'series',
};

export function toggle(state, kind, id) {
  const s = normalizeState(state);
  if (typeof kind !== 'string' || !Object.hasOwn(KIND_KNOWN, kind) || !KIND_KNOWN[kind](id)) return s;
  const next = { ...s };
  if (kind === 'by') {
    next.by = s.by === id ? 'part' : id;
  } else if (kind === 'part') {
    next.part = s.part === id ? null : id; // normalizeState drops a mech the new part does not hold
  } else if (kind === 'mech') {
    next.mech = s.mech === id ? null : id;
    if (next.mech) next.model = null;
  } else if (kind === 'model') {
    next.model = s.model === id ? null : id;
    if (next.model) next.mech = null;
  } else {
    next.tag = s.tag === id ? null : id;
  }
  return normalizeState(next);
}

// index.html opened with a field guide hash (any of its keys, read as parseHash reads them) goes on to
// field-guide.html; only registry ids survive. null when the hash names no field guide key.
export function forwardTarget(hash) {
  if (Object.keys(hashPairs(hash)).length === 0) return null;
  return './field-guide.html' + toHash({ ...parseHash(hash), cards: parseCards(hash) });
}

// a card's `lacks` lists the universal mechanisms it does not have (the 2017 card lacks kvcache); absent means none.
const lacksOf = (model) => (model && Array.isArray(model.lacks) ? model.lacks : []);
const usesIn = (universal, model, mech) => !!mech
  && ((Array.isArray(model.uses) && model.uses.includes(mech)) || (universal.includes(mech) && !lacksOf(model).includes(mech)));

export function modelUses(model, mech) {
  return usesIn(UNIVERSAL, model, mech);
}

// ---- view ----
// Dim levels: opacity of what a selection or filter leaves out.
const DIM = { part: 0.35, entry: 0.35, card: 0.3, row: 0.28, index: 0.35, legend: 0.45 };
const NEUTRAL_INK = '#c9d3dd'; // entries with no series, when colored by series
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NO_DATE = 'no checked date';

// A part whose change list is not checked yet (PARTS[id].verified is not true) has no count. Its 2017 description is
// checked like every part's; what is missing is the catalog of changes since. The old label, "not yet verified",
// read as if the part itself were unchecked (owner feedback, 2026-12-04).
export const UNCATALOGED = Object.freeze({ short: 'changes not cataloged yet', long: 'Changes since 2017 not cataloged yet' });
export function countText(count) {
  return Number.isInteger(count) && count >= 0 ? `${count} ${count === 1 ? 'change' : 'changes'} since 2017` : UNCATALOGED.long;
}
const LINEAGE_NOTE = `${UNCATALOGED.long} for this part; the entries below come from the animation series' fact sheets.`;
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const listText = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// catalogNote(data): one line for the design page saying which parts have a checked change list, built from the
// data so it stays true when a part goes live. null when every part has one.
export function catalogNote(data = registries) {
  const { PARTS: P, PART_ORDER: ORDER } = data;
  const done = ORDER.filter((id) => has(P, id) && isObject(P[id]) && P[id].verified === true);
  if (done.length === ORDER.length) return null;
  if (done.length === 0) return 'No part has a checked change list yet; every part shows its 2017 description only.';
  const rest = ORDER.length - done.length;
  const restText = rest === 1 ? 'the other part shows its' : `the other ${NUMBER_WORDS[rest] ?? rest} parts show their`;
  return `Change lists are checked for ${listText(done.map((id) => P[id].name))} so far; ${restText} 2017 description only.`;
}

// 'YYYY-MM' -> 'May 2023' (or 'May' spelled out when long); anything else, including null, has no checked date
const monthText = (when, names = MONTHS) => (typeof when === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(when) ? `${names[Number(when.slice(5)) - 1]} ${when.slice(0, 4)}` : NO_DATE);

// lineage order: dated entries by month, ties by name, undated last
const byDateUndatedLast = (a, b) => {
  const x = a.when ?? null, y = b.when ?? null;
  if (x !== y) {
    if (x === null) return 1;
    if (y === null) return -1;
    return x < y ? -1 : 1;
  }
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
};

// modelParts(model, data): the parts a model card lights: primary and secondary part of each mechanism in
// model.uses, leaving out baselines and universal mechanisms, in PART_ORDER. No uses lights nothing.
export function modelParts(model, data = registries) {
  const { MECHANISMS: M, PARTS: P, PART_ORDER: ORDER, UNIVERSAL: U } = data;
  const lit = new Set();
  const uses = model && Array.isArray(model.uses) ? model.uses : [];
  for (const id of uses) {
    if (!has(M, id) || !isObject(M[id]) || M[id].baseline || U.includes(id)) continue;
    lit.add(partIn(data, id));
    if (has(P, M[id].part2)) lit.add(M[id].part2);
  }
  return ORDER.filter((id) => lit.has(id));
}

// view(rawState, data): everything the page draws. `data` defaults to the shipped registries.
// what a deployed entry is checked as used in (use.what, owner ruling 2026-12-07); checkData refuses a deployed entry
// without it, so the fallback only shows on bad data.
function useText(m) {
  return isObject(m.use) && filled(m.use.what) ? `used in ${m.use.what.trim()}` : 'deployed: no use named in the checked sources';
}

export function view(rawState, data = registries) {
  const { PARTS: P, PART_ORDER: ORDER, FAMILIES: F, MECHANISMS: M, MODELS: MS, TAGS: T, TAG_ORDER: TO, STRIP: ST, SERIES: SE, UNIVERSAL: U, PAPER: PP } = data;
  const CT = Array.isArray(data.CHECKED_TAGS) ? data.CHECKED_TAGS : [];
  const s = normalizeIn(rawState, data);
  const used = (model, id) => usesIn(U, model, id);
  const ids = Object.keys(M);
  const entryIds = ids.filter((id) => !M[id].baseline);
  const sortedIds = (list) => [...list].sort((a, b) => byDateUndatedLast(M[a], M[b]));
  const selModel = s.model ? MS.find((m) => slug(m.name) === s.model) : null;
  const colorOf = (id) => (s.by === 'series'
    ? (has(SE, String(M[id].series)) ? SE[String(M[id].series)].color : NEUTRAL_INK)
    : P[partIn(data, id)].color);

  const usedTags = new Set([
    ...ORDER.map((id) => P[id]?.tag),
    ...ids.map((id) => M[id]?.tag),
    ...MS.flatMap((m) => (Array.isArray(m.rows) ? m.rows.map((r) => r.tag) : [])),
  ].filter(Boolean));
  const legend = TO.filter((t) => CT.includes(t) && usedTags.has(t)).map((t) => ({ tag: t, meaning: T[t].meaning, bg: T[t].bg, fg: T[t].fg, on: s.tag === t, opacity: s.tag && s.tag !== t ? DIM.legend : 1 }));

  // which parts light up
  const lit = new Set();
  if (s.mech) {
    lit.add(partIn(data, s.mech));
    if (has(P, M[s.mech].part2)) lit.add(M[s.mech].part2);
  }
  if (selModel) modelParts(selModel, data).forEach((id) => lit.add(id));

  // the selected mechanism itself is never dimmed, whatever the tag filter or model selection says
  const dimmed = (id) => s.mech !== id && !!((s.mech && s.mech !== id) || (selModel && !used(selModel, id)) || (s.tag && s.tag !== M[id].tag));

  // full strength: what a mechanism or model lights, plus the picked part; the rest dims. A model that lights
  // nothing (the 2017 card) dims nothing.
  const focus = new Set(lit);
  if (s.part) focus.add(s.part);
  const parts = ORDER.map((id) => {
    const p = P[id];
    const count = p.verified === true ? entryIds.filter((e) => partIn(data, e) === id).length : null;
    return { id, name: p.name, y2017: p.y2017, absent: p.absent, verified: p.verified, count, on: s.part === id, lit: lit.has(id),
      opacity: focus.size && !focus.has(id) ? DIM.part : 1, color: p.color };
  });

  // the origin paper as a link, built from the validated id only (paperId), or null
  const paperOf = (m) => {
    const arxiv = paperId(m);
    return arxiv === null ? null : { arxiv, text: `arXiv ${arxiv}`, href: `https://arxiv.org/abs/${arxiv}` };
  };
  // a non-arXiv origin as a link, from the validated value only (originLink), or null. A paper wins: never both.
  const originOf = (m) => {
    const o = paperId(m) === null ? originLink(m) : null;
    return o === null ? null : { text: o.label, href: o.url };
  };
  // what the example column shows: the example, else the model's name, else the state in words (exampleNote true)
  const exampleOf = (m) => {
    if (typeof m.example === 'string' && m.example.trim() !== '') return { example: m.example, exampleNote: false };
    if (m.model && typeof m.model.name === 'string' && m.model.name.trim() !== '') return { example: m.model.name, exampleNote: false };
    if (m.state === 'deployed') return { example: useText(m), exampleNote: true };
    return { example: m.state === 'research' ? 'no released model checked in these sources'
      : 'shipped: no model named in the checked sources', exampleNote: true };
  };
  // the citation list a reader can open: the entry's facts, then its use.facts rows (deployed), each id once
  const citeText = (m) => {
    if (!isObject(m.use) || !filled(m.use.facts)) return m.facts;
    const seen = [];
    for (const x of `${m.facts ?? ''},${m.use.facts}`.split(',').map((t) => t.trim())) if (x !== '' && !seen.includes(x)) seen.push(x);
    return seen.join(', ');
  };
  const stateLabel = (st) => (st === 'research' ? 'no released model checked' : st === 'deployed' ? 'deployed tool' : st);

  const entry = (id) => {
    const m = M[id];
    const on = s.mech === id;
    return { id, name: m.name, whenText: monthText(m.when), cuts: m.cuts, cost: m.cost, note: m.note ?? null, state: m.state,
      partName: has(P, partIn(data, id)) ? P[partIn(data, id)].name : '', ...exampleOf(m),
      stateText: stateLabel(m.state), tag: m.tag, bg: T[m.tag].bg, fg: T[m.tag].fg, facts: citeText(m),
      modelName: m.model && m.model.name ? m.model.name : null, onPage: MS.some((md) => used(md, id)),
      revertsName: m.reverts && has(M, m.reverts) ? M[m.reverts].name : null, paper: paperOf(m), origin: originOf(m), scene: m.scene, on, opacity: dimmed(id) ? DIM.entry : 1, color: colorOf(id) };
  };

  const lineages = ORDER.map((pid) => {
    const p = P[pid];
    const families = Object.keys(F).filter((fid) => F[fid].part === pid).map((fid) => {
      const list = sortedIds(entryIds.filter((id) => M[id].family === fid));
      if (list.length === 0) return null;
      const dated = list.filter((id) => M[id].when !== null);
      const first = dated.length ? monthText(M[dated[0]].when) : NO_DATE;
      const last = dated.length ? monthText(M[dated[dated.length - 1]].when) : NO_DATE;
      return { id: fid, name: F[fid].name, idea: F[fid].idea, open: list.includes(s.mech), span: first === last ? first : `${first} to ${last}`,
        size: list.length, entries: list.map(entry), earliest: dated.length ? M[dated[0]].when : null };
    }).filter(Boolean)
      // by the earliest dated entry; a family with no dated entry goes last; ties by name
      .sort((a, b) => byDateUndatedLast({ when: a.earliest, name: a.name }, { when: b.earliest, name: b.name }))
      .map(({ earliest, ...f }) => f);
    const refs = sortedIds(entryIds.filter((id) => M[id].part2 === pid)).map((id) => ({ id, name: M[id].name,
      fromPartName: has(P, partIn(data, id)) ? P[partIn(data, id)].name : '' }));
    return { part: pid, name: p.name, open: s.part === pid,
      card: { text: p.y2017, absent: p.absent, tag: p.tag, facts: p.facts,
        baseline: ids.filter((id) => M[id].baseline && M[id].part === pid).map((id) => M[id].name) },
      verified: p.verified, note: p.verified === true ? null : LINEAGE_NOTE, families, refs };
  });

  let tagCount = 0;
  const models = orderModels(MS).map((m) => {
    const hit = !!s.mech && used(m, s.mech);
    const lights = modelParts(m, data);
    const rows = (Array.isArray(m.rows) ? m.rows : []).map((row) => {
      if (s.tag && row.tag === s.tag) tagCount += 1;
      return { ...row, bg: T[row.tag].bg, fg: T[row.tag].fg, opacity: s.tag && row.tag !== s.tag ? DIM.row : 1 };
    });
    return { ...m, slug: slug(m.name), hit, on: s.model === slug(m.name), parts: ORDER.map((id) => ({ id, lit: lights.includes(id) })),
      border: hit ? colorOf(s.mech) : null, opacity: (s.mech && !hit) || (selModel && s.model !== slug(m.name)) ? DIM.card : 1, rows, strip: [...String(m.strip ?? '')].map((c) => ST[c]),
      pattern: stripReading(m.strip, m.stripNote, ST, m) };
  });

  const index = ids.map((id) => {
    const m = M[id];
    if (s.tag && m.tag === s.tag) tagCount += 1;
    return { id, name: m.name, partName: P[partIn(data, id)].name, whenText: monthText(m.when), cuts: m.cuts, note: m.note ?? null,
      ...exampleOf(m), paper: paperOf(m), origin: originOf(m), facts: citeText(m),
      scene: m.scene, hasScene: typeof m.scene === 'string' && m.scene !== '', tag: m.tag, bg: T[m.tag].bg, fg: T[m.tag].fg,
      on: s.mech === id, opacity: dimmed(id) ? DIM.index : 1 };
  });

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  let mechStatus = null;
  if (s.mech) {
    const m = M[s.mech];
    const n = models.filter((x) => x.hit).length;
    const text = m.state === 'research' ? 'no released model checked'
      : m.state === 'deployed' ? (n > 0 ? `used by ${n} of ${MS.length} models on this page` : useText(m))
        : n === 0 && m.state === 'shipped' && m.model && m.model.name ? `shipped in ${m.model.name}, which has no card on this page`
          : `used by ${n} of ${MS.length} models on this page`;
    mechStatus = { name: m.name, color: colorOf(s.mech), text, paper: paperOf(m), origin: originOf(m) };
  }
  const partStatus = s.part ? (() => {
    const pv = parts.find((x) => x.id === s.part);
    const t = countText(pv.count);
    return { id: s.part, name: pv.name, color: pv.color, text: pv.count === null ? t.charAt(0).toLowerCase() + t.slice(1) : t };
  })() : null;

  const status = {
    idle: !s.part && !s.mech && !s.model && !s.tag,
    part: partStatus,
    mech: mechStatus,
    model: selModel ? { name: selModel.name, text: modelParts(selModel, data).length === 0
      ? `changes none of the ${ORDER.length} parts: this is the 2017 design itself`
      : `changes ${modelParts(selModel, data).length} of ${ORDER.length} parts of the 2017 design` } : null,
    tag: s.tag ? { tag: s.tag, bg: T[s.tag].bg, fg: T[s.tag].fg, text: `${plural(tagCount, 'row')} across the cards and the index` } : null,
  };

  const paper = { title: PP.title, authorsText: plural(PP.authors, 'author'), whenText: monthText(PP.when, MONTHS_LONG), arxiv: PP.arxiv, facts: PP.facts };
  return { state: s, legend, paper, parts, lineages, models, index, status };
}

// sortIndex(rows, key, data): a sorted copy of view().index rows. key 'name' (case-insensitive),
// 'date' (undated first, ties by name) or 'part' (PART_ORDER, then date); any other key keeps the order.
// Rows whose id is not a mechanism sort last for 'date' and 'part'. Not a list gives [].
const SORT_KEYS = ['name', 'part', 'date'];
export function sortIndex(rows, key, data = registries) {
  if (!Array.isArray(rows)) return [];
  const out = [...rows];
  if (!SORT_KEYS.includes(key)) return out;
  const M = data.MECHANISMS;
  const known = (r) => has(M, r && r.id) && isObject(M[r.id]);
  const nameOf = (r) => String(r && r.name).toLowerCase();
  const byName = (a, b) => (nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : 0);
  const whenOf = (r) => M[r.id].when ?? '';
  const partPos = (r) => {
    const i = data.PART_ORDER.indexOf(partIn(data, r.id));
    return i < 0 ? data.PART_ORDER.length : i;
  };
  const cmp = (a, b) => {
    if (key === 'name') return byName(a, b);
    const ka = known(a), kb = known(b);
    if (ka !== kb) return ka ? -1 : 1;
    if (!ka) return byName(a, b);
    if (key === 'part' && partPos(a) !== partPos(b)) return partPos(a) - partPos(b);
    if (whenOf(a) !== whenOf(b)) return whenOf(a) < whenOf(b) ? -1 : 1;
    return byName(a, b);
  };
  return out.sort(cmp);
}

// partMechs(part, data): ids of the mechanisms (baselines included) whose primary part or second part is
// `part`, in registry order. The part filter of the field guide's timeline and index. Unknown part: [].
export function partMechs(part, data = registries) {
  const { MECHANISMS: M, PARTS: P } = data;
  if (!has(P, part)) return [];
  return Object.keys(M).filter((id) => isObject(M[id]) && (M[id].part2 === part || partIn(data, id) === part));
}

// designPanel(part, data): what the design page's panel shows for a selected part, or null for an unknown one.
export function designPanel(part, data = registries) {
  const { PARTS: P, TAGS: T } = data;
  if (!has(P, part) || !isObject(P[part])) return null;
  const p = P[part];
  const pv = view({ part }, data).parts.find((x) => x.id === part);
  const tag = has(T, p.tag) ? T[p.tag] : { bg: null, fg: null };
  return { id: part, name: p.name, color: p.color, text: p.y2017, absent: p.absent, tag: p.tag, bg: tag.bg, fg: tag.fg, facts: p.facts,
    countText: countText(pv.count),
    href: `./field-guide.html#part=${part}` };
}

// designCaptions(data): the design page's two captions, so a reader can tell the paper's figure from this site's
// grid at a glance (owner feedback, 2026-12-04). The dashed boxes are the absent parts, named from the data; the
// fact range runs from the paper row to the last part row. The link is built from the validated arXiv id only.
export function designCaptions(data = registries) {
  const { PARTS: P, PART_ORDER: ORDER, PAPER: PP } = data;
  const absent = ORDER.filter((id) => has(P, id) && P[id].absent === true).map((id) => P[id].name);
  const extra = absent.length === 0 ? null : absent.length === 1
    ? `The dashed ${absent[0]} box is an addition: it is not in the paper's figure.`
    : `The dashed ${listText(absent)} boxes are additions: they are not in the paper's figure.`;
  const arxiv = paperId({ paper: { arxiv: PP.arxiv } });
  const ids = (text) => (typeof text === 'string' ? text.split(',').map((x) => x.trim()).filter(Boolean) : []);
  const last = ORDER.map((id) => (has(P, id) ? ids(P[id].facts) : [])).filter((x) => x.length).pop();
  const first = ids(PP.facts)[0];
  const year = typeof PP.when === 'string' ? PP.when.slice(0, 4) : '';
  return {
    // the headings are the owner's words (2026-12-04 18:1x): "this is the original from the paper, this is my interpretation"
    paper: { heading: 'The original, from the paper', text: `Figure 1 of "${PP.title}" (${year}), redrawn.`, extra,
      link: arxiv === null ? null : { href: `https://arxiv.org/abs/${arxiv}`, text: `arXiv ${arxiv}` },
      facts: first && last ? `facts ${first} to ${last[last.length - 1]}` : null },
    grid: { heading: 'My interpretation', text: 'Not from the paper: a single causal decoder stack during next-token generation, one column per token and one row per layer, with Memory (cache) and Precision overlaid where they act.' },
  };
}

// stripReading(strip, note, kinds): a model card's layer pattern in words, from the STRIP names. Runs of one kind are
// counted in order; the card's note is turned into words where a rule exists ('×16' -> repeated 16 times; '69 + 24'
// with two kinds -> the totals; 'all ...' when every layer is one kind) and otherwise kept as written. A strip
// that is empty or holds an unknown code gives null, never a half reading.
const REPEAT = /^×\s*(\d{1,3}(?:,\d{3})*|\d+)$/;
const TOTALS = /^(\d[\d,]*)\s*\+\s*(\d[\d,]*)$/;
// layerFacts(card, kinds): the card's structured layer fields (brief 2, 2026-12-04), each checked for its shape:
// window (tokens a windowed layer sees; the pattern must hold a kind marked windowed), layers (the card's layer
// count), loop ({ first, last, runs }: zero-indexed layers inside the count, first <= last, runs >= 2; needs
// layers; stripReading prints them counting from 1), stacks ({ encoder, decoder }). Returns the valid values (null where absent or bad) and the problems.
const posInt = (n) => Number.isInteger(n) && n > 0;
const NUMBER_TIMES = { 2: 'twice', 3: 'three times' };
export function layerFacts(card, kinds = registries.STRIP) {
  const c = isObject(card) ? card : {};
  const out = { window: null, loop: null, stacks: null, problems: [] };
  const bad = (msg) => out.problems.push(msg);
  if (c.window !== undefined) {
    const windowed = typeof c.strip === 'string' && [...c.strip].some((k) => isObject(kinds) && has(kinds, k) && isObject(kinds[k]) && kinds[k].windowed === true);
    if (!posInt(c.window)) bad('window must be a positive whole number of tokens');
    else if (!windowed) bad('window given, but its pattern has no windowed layer');
    else out.window = c.window;
  }
  const layersOk = c.layers === undefined || posInt(c.layers);
  if (!layersOk) bad('layers must be a positive whole number');
  if (c.loop !== undefined) {
    const l = c.loop;
    if (!isObject(l) || Array.isArray(l)) bad('loop must be { first, last, runs }');
    else if (c.layers === undefined) bad('loop given without layers');
    else if (layersOk) {
      const inside = Number.isInteger(l.first) && Number.isInteger(l.last) && l.first >= 0 && l.first <= l.last && l.last < c.layers;
      if (!inside) bad(`loop must be inside its ${c.layers} layers, first before last`);
      else if (!(Number.isInteger(l.runs) && l.runs >= 2)) bad('loop runs must be a whole number of at least 2');
      else out.loop = { first: l.first, last: l.last, runs: l.runs };
    }
  }
  if (c.stacks !== undefined) {
    const st = c.stacks;
    if (!isObject(st) || !posInt(st.encoder) || !posInt(st.decoder)) bad('stacks must be { encoder, decoder }, positive whole numbers');
    else out.stacks = { encoder: st.encoder, decoder: st.decoder };
  }
  return out;
}

// groupRuns(runs): walks the runs left to right; where a group of 2 or more runs repeats at least MIN_REPEATS times
// in a row, it becomes one { runs, times } entry (the longest stretch wins, the shorter group on a tie); every
// other run is { runs: [run], times: 1 }. Runs match on kind and length.
const LONG_RUNS = 8;
const MIN_REPEATS = 3;
function groupRuns(runs) {
  const same = (a, b) => a.code === b.code && a.n === b.n;
  const out = [];
  let i = 0;
  while (i < runs.length) {
    let best = null;
    for (let u = 2; i + u * MIN_REPEATS <= runs.length; u += 1) {
      let k = 1;
      while (i + (k + 1) * u <= runs.length && runs.slice(i + k * u, i + (k + 1) * u).every((r, j) => same(r, runs[i + j]))) k += 1;
      if (k >= MIN_REPEATS && (!best || u * k > best.u * best.k)) best = { u, k };
    }
    if (best) { out.push({ runs: runs.slice(i, i + best.u), times: best.k }); i += best.u * best.k; }
    else { out.push({ runs: [runs[i]], times: 1 }); i += 1; }
  }
  return out;
}

export function stripReading(strip, note, kinds = registries.STRIP, card = null) {
  if (typeof strip !== 'string' || strip === '' || !isObject(kinds)) return null;
  const codes = [...strip];
  if (!codes.every((c) => has(kinds, c) && isObject(kinds[c]) && filled(kinds[c].name))) return null;
  const nameOf = (c) => kinds[c].name;
  const runs = [];
  for (const c of codes) {
    if (runs.length && runs[runs.length - 1].code === c) runs[runs.length - 1].n += 1;
    else runs.push({ code: c, n: 1 });
  }
  const lf = layerFacts(isObject(card) ? { ...card, strip } : { strip }, kinds);
  // the window size goes after a windowed run (brief 2: from F15.8 on the Gemma 4 cards)
  const seen = (r) => (lf.window !== null && kinds[r.code].windowed === true
    ? ` (each sees the last ${lf.window.toLocaleString('en-US')} token${lf.window === 1 ? '' : 's'})` : '');
  let text = runs.length === 1 ? `every layer is ${nameOf(runs[0].code)}${seen(runs[0])}`
    : runs.map((r) => `${r.n} ${nameOf(r.code)} layer${r.n === 1 ? '' : 's'}${seen(r)}`).join(', then ');
  let left = typeof note === 'string' && note.trim() !== '' ? note.trim() : null;
  // a long pattern with no note says each repeating group once, then the totals (owner feedback 2026-12-22: the
  // INTELLECT-4 and LFM3 cards read run by run, over 800 characters)
  if (left === null && runs.length >= LONG_RUNS) {
    const said = (r) => `${r.n} ${nameOf(r.code)} layer${r.n === 1 ? '' : 's'}${seen(r)}`;
    const groups = groupRuns(runs);
    if (groups.some((g) => g.times > 1)) {
      text = groups.map((g) => (g.times > 1 ? `${g.times} times (${g.runs.map(said).join(', then ')})` : said(g.runs[0]))).join(', then ');
      const kinds = [...new Set(codes)].map((c) => `${codes.filter((x) => x === c).length} ${nameOf(c)}`);
      text += `; ${kinds.slice(0, -1).join(', ')} and ${kinds.at(-1)} layers in all`;
    }
  }
  const kindsInOrder = [...new Set(codes)];
  const rep = left && REPEAT.exec(left);
  const tot = left && TOTALS.exec(left);
  const times = rep ? Number(rep[1].replace(/,/g, '')) : 0;
  // one kind repeated is still every layer: give the count, not "repeated N times" (review fix round 1, 2026-12-04)
  if (times >= 2 && runs.length === 1) { text += ` (${(codes.length * times).toLocaleString('en-US')} layers)`; left = null; }
  else if (times >= 2) { text += `, repeated ${rep[1]} times`; left = null; }
  else if (tot && kindsInOrder.length === 2) {
    text += `; ${tot[1]} ${nameOf(kindsInOrder[0])} and ${tot[2]} ${nameOf(kindsInOrder[1])} layers in all`;
    left = null;
  } else if (left && runs.length === 1 && /^all\b/i.test(left)) left = null;
  if (lf.loop) {
    const { first, last, runs: n } = lf.loop;
    const said = NUMBER_TIMES[n] ?? `${n} times`;
    // the data is zero-indexed, as the source code counts (F14.1: range [4, 28)); the words count layers from 1,
    // as the screen and the storyboards do (review of brief 2, 2026-12-04)
    text += first === last ? `; layer ${first + 1} runs ${said}` : `; layers ${first + 1} to ${last + 1} run ${said}`;
  }
  if (lf.stacks) {
    const { encoder: e, decoder: d } = lf.stacks;
    text = `${e} encoder layer${e === 1 ? '' : 's'} and ${d} decoder layer${d === 1 ? '' : 's'}; ${text}`;
  }
  return { cells: codes.map((code) => ({ code, name: nameOf(code) })), text, note: left, label: `Layer pattern: ${text}${left ? `; ${left}` : ''}` };
}

// orderModels(models): the reference card (the paper's base model, `reference: true`) first, the rest in data order
// (owner feedback, 2026-12-04 18:04: "the transformer base should be the first one"). A new list; the input is
// not reordered. Anything that is not a list gives [].
export function orderModels(models) {
  if (!Array.isArray(models)) return [];
  const ref = (m) => isObject(m) && m.reference === true;
  return [...models.filter(ref), ...models.filter((m) => !ref(m))];
}

// The layer kind filters above the model cards (owner feedback, 2026-12-04 18:04: "some filter buttons above the
// model cards"). layerFilters(models, kinds): one entry per STRIP kind that some card's pattern holds, in STRIP order,
// with its swatch and the number of cards holding it. layerMatch(model, code, kinds): the card's pattern holds that
// kind; no code (All) matches every card; a code that is not a kind matches none. filterNote(shown, total).
const knownKind = (kinds, c) => isObject(kinds) && has(kinds, c) && isObject(kinds[c]) && filled(kinds[c].name);
const kindsOf = (m, kinds) => (isObject(m) && typeof m.strip === 'string' ? new Set([...m.strip].filter((c) => knownKind(kinds, c))) : new Set());
export function layerFilters(models, kinds = registries.STRIP) {
  if (!Array.isArray(models) || !isObject(kinds)) return [];
  const held = models.map((m) => kindsOf(m, kinds));
  return Object.keys(kinds).filter((c) => knownKind(kinds, c))
    .map((code) => ({ code, name: kinds[code].name, bg: kinds[code].bg, border: kinds[code].border, count: held.filter((h) => h.has(code)).length }))
    .filter((f) => f.count > 0);
}
export function layerMatch(model, code, kinds = registries.STRIP) {
  if (!isObject(model)) return false;
  if (code === null || code === undefined || code === '') return true;
  return typeof code === 'string' && knownKind(kinds, code) && kindsOf(model, kinds).has(code);
}
// filterSelection(state, code): the state after the layer kind filter `code` is turned on. A selected model whose
// card the filter hides is cleared (review of brief 2, 2026-12-04: the bar kept naming a hidden card); everything
// else, and the filter itself, is left alone. Junk state comes back normalized.
export function filterSelection(state, code, models = registries.MODELS, kinds = registries.STRIP) {
  const s = normalizeState(state);
  if (!s.model) return s;
  const m = Array.isArray(models) ? models.find((x) => isObject(x) && slug(x.name) === s.model) : null;
  return m && layerMatch(m, code, kinds) ? s : normalizeState({ ...s, model: null });
}
// ---- model card filters (owner, 2026-12-22) ----
// Two groups of toggle buttons, all derived from the cards, never from a list of names. When: one button per year
// found in the meta lines, plus 'recent' (dated within 2 months of the newest dated card). Design: dense, moe,
// running, windowed, sparse, looped, lowbit. OR inside a group, AND across groups; the reference card always stays.
// cardDate(card): { year, month } from the meta line ('Apr 2025 ...'; month is null for a year alone), or null.
const CARD_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function cardDate(card) {
  const meta = isObject(card) && typeof card.meta === 'string' ? card.meta : '';
  const ym = /\b(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? )?(20\d\d|19\d\d)\b/i.exec(meta);
  if (!ym) return null;
  return { year: Number(ym[2]), month: ym[1] ? CARD_MONTHS.indexOf(ym[1].toLowerCase()) : null };
}
const monthIndex = (d) => (d && d.month !== null ? d.year * 12 + d.month : null);
// newestDate(cards): the latest month found in any card's meta line, as a month count; null when no card has one.
export function newestDate(cards) {
  const all = (Array.isArray(cards) ? cards : []).map((c) => monthIndex(cardDate(c))).filter((n) => n !== null);
  return all.length ? Math.max(...all) : null;
}
export const RECENT_MONTHS = 2; // 'Last 2 months': a card is recent when its month is 0 to 2 months before the newest card's
// Low-bit rule: the card uses a mechanism whose family is low-bit-weights, low-bit-training, ternary-weights or
// rounding-after-training (the 4-bit and ternary families of Precision).
const LOW_BIT_FAMILIES = ['low-bit-weights', 'low-bit-training', 'ternary-weights', 'rounding-after-training'];
export const DESIGN_FILTERS = Object.freeze([
  ['dense', 'Dense'], ['moe', 'MoE'], ['running', 'Running state'], ['windowed', 'Windowed attention'],
  ['sparse', 'Sparse attention'], ['looped', 'Looped'], ['lowbit', 'Low-bit'],
]);
export const RECENT_ID = 'recent';
// cardFacets(card, newest, mechanisms): the filter ids the card matches, years and recent first. Junk gives [].
export function cardFacets(card, newest = null, mechanisms = registries.MECHANISMS) {
  if (!isObject(card)) return [];
  const out = [];
  const date = cardDate(card);
  if (date) out.push(String(date.year));
  const idx = monthIndex(date);
  if (idx !== null && Number.isInteger(newest) && newest - idx >= 0 && newest - idx <= RECENT_MONTHS) out.push(RECENT_ID);
  const uses = Array.isArray(card.uses) ? card.uses.filter((u) => typeof u === 'string') : [];
  const strip = typeof card.strip === 'string' ? card.strip : '';
  const moe = uses.includes('moe') || /\bMoE\b/.test(typeof card.meta === 'string' ? card.meta : '');
  const famOf = (u) => (isObject(mechanisms) && has(mechanisms, u) && isObject(mechanisms[u]) ? mechanisms[u].family : null);
  if (!moe) out.push('dense');
  if (moe) out.push('moe');
  if (/[LP]/.test(strip)) out.push('running');
  if (strip.includes('W')) out.push('windowed');
  if (strip.includes('S')) out.push('sparse');
  if ((isObject(card.loop)) || uses.includes('loop')) out.push('looped');
  if (uses.some((u) => LOW_BIT_FAMILIES.includes(famOf(u)))) out.push('lowbit');
  return out;
}
const isRef = (c) => isObject(c) && c.reference === true;
// cardFilters(cards): the buttons: { id, group: 'when' | 'design', label, count }. Years oldest first, then recent;
// the count is over the cards other than the reference. A year found only on the reference card gets no button.
export function cardFilters(cards, mechanisms = registries.MECHANISMS) {
  const list = (Array.isArray(cards) ? cards : []).filter(isObject);
  const newest = newestDate(list);
  const rest = list.filter((c) => !isRef(c));
  const held = rest.map((c) => cardFacets(c, newest, mechanisms));
  const count = (id) => held.filter((h) => h.includes(id)).length;
  const years = [...new Set(held.flatMap((h) => h.filter((id) => /^\d{4}$/.test(id))))].sort();
  const button = (group, id, label) => ({ id, group, label, count: count(id) });
  return [...years.map((y) => button('when', y, y)), button('when', RECENT_ID, `Last ${RECENT_MONTHS} months`),
    ...DESIGN_FILTERS.map(([id, label]) => button('design', id, label))];
}
// normalizeCards(ids, buttons): the ids that name a button with at least one card, once each, in button order.
// Anything that is not a list, and any unknown id, is dropped.
export function normalizeCards(ids, buttons = cardFilters(MODELS)) {
  if (!Array.isArray(ids)) return [];
  const want = new Set(ids.filter((x) => typeof x === 'string'));
  return buttons.filter((b) => b.count > 0 && want.has(b.id)).map((b) => b.id);
}
// parseCards(hash): the 'cards=a,b' value of a hash, normalized against the registry cards.
export function parseCards(hash) {
  const raw = hashPairs(hash).cards;
  return normalizeCards(typeof raw === 'string' ? raw.split(',') : []);
}
// filterCards(cards, selection, mechanisms): the cards that stay. No selection keeps every card; the reference card
// always stays. Inside a group the choices are OR, across the two groups AND; a card with no date matches no When button.
export function filterCards(cards, selection, mechanisms = registries.MECHANISMS) {
  const list = (Array.isArray(cards) ? cards : []).filter(isObject);
  const sel = Array.isArray(selection) ? selection.filter((x) => typeof x === 'string') : [];
  const designIds = DESIGN_FILTERS.map(([id]) => id);
  const design = sel.filter((id) => designIds.includes(id));
  const when = sel.filter((id) => id === RECENT_ID || /^\d{4}$/.test(id));
  const newest = newestDate(list);
  return list.filter((c) => {
    if (isRef(c)) return true;
    const f = cardFacets(c, newest, mechanisms);
    return (!when.length || when.some((id) => f.includes(id))) && (!design.length || design.some((id) => f.includes(id)));
  });
}
export function filterNote(shown, total) {
  const ok = (n) => Number.isInteger(n) && n >= 0;
  if (!ok(shown) || !ok(total) || total === 0 || shown > total) return null;
  return `Showing ${shown} of ${total} model${total === 1 ? '' : 's'}`;
}

// modelPartMechs(model, part, data): the mechanisms in model.uses whose primary or second part is `part`, in uses
// order, once each; baselines and universal mechanisms are left out, as in modelParts. Unknown part or model: [].
export function modelPartMechs(model, part, data = registries) {
  const { MECHANISMS: M, PARTS: P, UNIVERSAL: U } = data;
  if (!has(P, part) || !model || !Array.isArray(model.uses)) return [];
  const out = [];
  for (const id of model.uses) {
    if (!has(M, id) || !isObject(M[id]) || M[id].baseline || U.includes(id) || out.some((x) => x.id === id)) continue;
    if (partIn(data, id) === part || M[id].part2 === part) out.push({ id, name: M[id].name });
  }
  return out;
}

// modelTile(model, part, data): what a card's part tile opens. Lit: the card's mechanisms in that part. Unlit: the
// part is unchanged from the 2017 design, with its 2017 line; for a part not in the paper (absent), it says so and
// gives no 2017 line. null for an unknown part.
export function modelTile(model, part, data = registries) {
  const { PARTS: P } = data;
  if (!has(P, part) || !isObject(P[part])) return null;
  const mechs = modelPartMechs(model, part, data);
  const lit = mechs.length > 0;
  // a part the paper does not have (Memory, Precision) cannot be "unchanged from 2017", and its 2017 line only says
  // the paper does not describe it (review fix round 1, 2026-12-04)
  const absent = P[part].absent === true;
  const text = absent ? (lit ? 'not in the 2017 paper' : 'not in the 2017 paper; this model does not change it either')
    : lit ? null : 'unchanged from the 2017 design here';
  return { part, name: P[part].name, color: P[part].color, lit, absent, mechs, text, y2017: absent ? null : P[part].y2017 };
}

// timelineDetail(rawState, data): the detail card under the timeline lane that holds the selected mechanism. The
// entry is the lineage entry's view data (view().lineages), so the card and the lineage never disagree. null when
// nothing is selected or the mechanism is not on the timeline (undated, a baseline, outside the picked part).
export function timelineDetail(rawState, data = registries) {
  const s = normalizeIn(rawState, data);
  if (!s.mech) return null;
  const lane = timeline(s, data).lanes.find((l) => l.cells.some((c) => c.some((e) => e.id === s.mech)));
  if (!lane) return null;
  const entry = view(s, data).lineages.flatMap((l) => l.families.flatMap((f) => f.entries)).find((e) => e.id === s.mech);
  return entry ? { lane: lane.part, entry } : null;
}

// timeline(rawState, data): the field guide's timeline. Dated lineage entries only (baselines are the 2017
// starting point, not changes), placed in a lane per part and a column per year from the earliest to the
// latest year shown; in a cell by month, ties by name. A picked part keeps only its own lane, holding the
// entries partMechs gives for it. on, opacity and color are the index's and the lineages' flags.
//   -> { years: ['2019', ...], lanes: [{ part, name, color, cells: [[{ id, name, whenText, on, opacity, color }]] }], undated, note }
export function timeline(rawState, data = registries) {
  const { MECHANISMS: M, PARTS: P, PART_ORDER: ORDER } = data;
  const v = view(rawState, data);
  const s = v.state;
  const rows = new Map(v.index.map((r) => [r.id, r]));
  const colors = new Map(v.lineages.flatMap((l) => l.families.flatMap((f) => f.entries)).map((e) => [e.id, e.color]));
  const pool = (s.part ? partMechs(s.part, data) : Object.keys(M)).filter((id) => !M[id].baseline);
  const dated = pool.filter((id) => typeof M[id].when === 'string' && DATE_OK.test(M[id].when));
  const undated = pool.length - dated.length;
  const note = undated === 0 ? 'Every entry here has a checked date.'
    : undated === 1 ? '1 entry has no checked date; it is in the index.' : `${undated} entries have no checked date; they are in the index.`;
  if (dated.length === 0) return { years: [], lanes: [], undated, note };
  const yearOf = (id) => Number(M[id].when.slice(0, 4));
  const lo = Math.min(...dated.map(yearOf));
  const hi = Math.max(...dated.map(yearOf));
  const years = Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
  const laneOf = (id) => (s.part ? s.part : partIn(data, id));
  const lanes = ORDER.filter((pid) => dated.some((id) => laneOf(id) === pid)).map((pid) => {
    const cells = years.map((y) => dated.filter((id) => laneOf(id) === pid && M[id].when.startsWith(`${y}-`))
      .sort((a, b) => byDateUndatedLast(M[a], M[b]))
      .map((id) => ({ id, name: M[id].name, whenText: monthText(M[id].when), on: rows.get(id).on, opacity: rows.get(id).opacity,
        color: colors.has(id) ? colors.get(id) : P[pid].color })));
    return { part: pid, name: P[pid].name, color: P[pid].color, cells };
  });
  return { years, lanes, undated, note };
}

// sceneRefs(scene, scenes): links for a mechanism's `scene` field ('s1-09' or 's1-09, s1-10'), kept only when the
// scene manifest (parsed by browser.js) has that series and number, so no link is dead. Each is
// { id, href } with href './scene.html?id=<the manifest id>' (its own page). Junk in either argument links nothing.
const SCENE_REF = /^s(\d{1,2})-(\d{1,3})$/;
const MANIFEST_ID = /^s\d{1,2}-\d{1,3}-[a-z0-9-]+$/;
export function sceneRefs(scene, scenes) {
  if (typeof scene !== 'string' || !Array.isArray(scenes)) return [];
  const out = [];
  for (const id of scene.split(',').map((x) => x.trim())) {
    const m = SCENE_REF.exec(id);
    if (!m || out.some((r) => r.id === id)) continue;
    const hit = scenes.find((x) => isObject(x) && x.series === Number(m[1]) && x.number === Number(m[2])
      && typeof x.id === 'string' && MANIFEST_ID.test(x.id));
    if (hit) out.push({ id, href: `./scene.html?id=${hit.id}` });
  }
  return out;
}

const ID_OK = /^[a-z0-9-]+$/;
const DATE_OK = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_IN_TEXT = /(?<![\w.])(19|20)\d{2}(?![\w.])/; // '2025', 'Nov 2026'; not '20250', 'x2025' or '2.8T'
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const filled = (v) => typeof v === 'string' && v.trim() !== '';
// a mechanism's origin paper: the arXiv id when `paper` is exactly { arxiv: id }, else null. arXiv's scheme: YYMM, a
// dot, then 4 digits for 0704 to 1412 and 5 digits from 1501 on. The page builds an arxiv.org link from this id only,
// so nothing else from the data reaches an href.
const ARXIV_OK = /^(0[7-9]|1[0-4])(0[1-9]|1[0-2])\.\d{4}$|^(1[5-9]|[2-9]\d)(0[1-9]|1[0-2])\.\d{5}$/;
export function paperId(m) {
  const p = isObject(m) ? m.paper : undefined;
  if (!isObject(p) || Object.keys(p).length !== 1 || typeof p.arxiv !== 'string' || !ARXIV_OK.test(p.arxiv)) return null;
  return p.arxiv;
}

// a mechanism's non-arXiv origin (a code commit, a blog post, a standard): { label, url } when `origin` is exactly that,
// else null. label: plain text, 1 to 48 characters, no surrounding spaces, no control characters or angle brackets.
// url: at most 300 characters, https, no user name or password, and written exactly as the URL parser writes it back
// (so no spaces, no stray case in the scheme). The page builds the origin link from this value only. Origin research
// pass, 2026-12-04.
const LABEL_BAD = /[\u0000-\u001f\u007f<>]/;
export function originLink(m) {
  const o = isObject(m) ? m.origin : undefined;
  if (!isObject(o) || Object.keys(o).length !== 2 || typeof o.label !== 'string' || typeof o.url !== 'string') return null;
  const { label, url } = o;
  if (label.length === 0 || label.length > 48 || label.trim() !== label || LABEL_BAD.test(label)) return null;
  if (url.length > 300) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.href !== url) return null;
  return { label, url };
}

// structural checks on the registries. `data` defaults to the shipped data; tests pass broken copies.
// One message per problem. Fact ids are checked against the fact sheets by a Node test, not here.
export function checkData(data = registries) {
  const { PARTS, PART_ORDER, FAMILIES, MECHANISMS: mechs, SERIES, MODELS, TAGS: tags, STRIP, CHECKED_TAGS } = data;
  const universal = Array.isArray(data.UNIVERSAL) ? data.UNIVERSAL : [];
  const problems = [];
  const bad = (msg) => problems.push(msg);
  const known = (reg, id) => has(reg, id) && isObject(reg[id]);

  // registry keys: lowercase, digits, hyphens; never __proto__ or constructor.
  const keyCheck = (reg, label) => {
    for (const id of Object.keys(reg)) {
      if (id === '__proto__' || id === 'constructor' || !ID_OK.test(id)) bad(`${label} ${id}: bad id`);
      else if (!isObject(reg[id])) bad(`${label} ${id}: not an object`);
    }
  };
  keyCheck(PARTS, 'part');
  keyCheck(FAMILIES, 'family');
  keyCheck(mechs, 'mechanism');

  // parts
  PART_ORDER.forEach((id, i) => {
    if (PART_ORDER.indexOf(id) !== i) bad(`part ${id}: listed twice in PART_ORDER`);
    if (!has(PARTS, id)) bad(`part ${id}: not in PARTS`);
  });
  for (const id of Object.keys(PARTS)) {
    if (!PART_ORDER.includes(id)) bad(`part ${id}: not in PART_ORDER`);
    const p = PARTS[id];
    if (!isObject(p)) continue;
    if (!filled(p.y2017)) bad(`part ${id}: no 2017 statement`);
    if (!filled(p.facts)) bad(`part ${id}: no fact id`);
    if (!CHECKED_TAGS.includes(p.tag)) bad(`part ${id}: tag ${p.tag} is not a checked tag`);
  }

  // families
  for (const [id, f] of Object.entries(FAMILIES)) {
    if (isObject(f) && !known(PARTS, f.part)) bad(`family ${id}: unknown part ${f.part}`);
  }

  // mechanisms
  // the primary part id, or undefined when it cannot be resolved to a known part
  const partOf = (m) => {
    const id = known(FAMILIES, m.family) ? FAMILIES[m.family].part : m.baseline ? m.part : undefined;
    return known(PARTS, id) ? id : undefined;
  };
  for (const [id, m] of Object.entries(mechs)) {
    if (!isObject(m)) continue;
    const at = `mechanism ${id}`;
    if (m.family !== null && m.family !== undefined && !known(FAMILIES, m.family)) bad(`${at}: unknown family ${m.family}`);
    else if ((m.family === null || m.family === undefined) && !m.baseline) bad(`${at}: unknown family ${m.family}`);
    else if ((m.family === null || m.family === undefined) && m.baseline && !known(PARTS, m.part)) bad(`${at}: unknown part ${m.part}`);
    if (!m.baseline && m.part !== null && m.part !== undefined) bad(`${at}: only a baseline carries its own part`);
    if (m.example !== null && m.example !== undefined && typeof m.example !== 'string') bad(`${at}: example must be a string`);
    if (m.note !== null && m.note !== undefined && typeof m.note !== 'string') bad(`${at}: note must be a string`);
    if (!filled(m.facts)) bad(`${at}: no fact id`);
    if (m.paper !== undefined && paperId(m) === null) bad(`${at}: bad paper ${JSON.stringify(m.paper)}`);
    if (m.origin !== undefined && originLink(m) === null) bad(`${at}: bad origin ${JSON.stringify(m.origin)}`);
    else if (m.origin !== undefined && m.paper !== undefined) bad(`${at}: paper and origin together`);
    if (!CHECKED_TAGS.includes(m.tag)) bad(`${at}: tag ${m.tag} is not a checked tag`);
    if (m.when !== null && !(typeof m.when === 'string' && DATE_OK.test(m.when))) bad(`${at}: bad date ${m.when}`);
    // a date rests on a row: the facts test checks that the row exists, is checked and states or implies the month
    if (m.when !== null && !filled(m.dateFacts)) bad(`${at}: dated with no date fact id`);
    if (m.state !== 'shipped' && m.state !== 'deployed' && m.state !== 'research') bad(`${at}: bad state ${m.state}`);
    if (m.state === 'shipped') {
      if (!isObject(m.model) || !filled(m.model.facts)) bad(`${at}: shipped with no model fact id`);
      else if (!filled(m.model.name)) bad(`${at}: model has no name`);
    } else if (m.state === 'deployed' && m.model !== null && m.model !== undefined) {
      if (!isObject(m.model) || !filled(m.model.facts)) bad(`${at}: deployed model has no fact id`);
      else if (!filled(m.model.name)) bad(`${at}: model has no name`);
    } else if (m.state === 'research' && m.model !== null && m.model !== undefined) {
      bad(`${at}: research with a model`);
    }
    // deployed needs evidence the way shipped does (owner ruling 2026-12-07): where it is used and the rows that show it.
    // The facts test checks that a cited row is quoted and tagged code, config, doc or standard.
    if (m.state === 'deployed') {
      if (!isObject(m.use)) bad(`${at}: deployed with no use`);
      else if (!filled(m.use.what)) bad(`${at}: use has no what`);
      else if (!filled(m.use.facts)) bad(`${at}: use has no fact id`);
    } else if ((m.state === 'shipped' || m.state === 'research') && m.use !== null && m.use !== undefined) {
      bad(`${at}: use on a ${m.state} entry`);
    }
    const primary = partOf(m);
    if (m.part2 !== null && m.part2 !== undefined) {
      if (!known(PARTS, m.part2)) bad(`${at}: unknown part2 ${m.part2}`);
      else if (m.part2 === primary) bad(`${at}: part2 ${m.part2} is its primary part`);
    }
    if (m.reverts !== null && m.reverts !== undefined) {
      const t = m.reverts;
      if (!known(mechs, t)) bad(`${at}: reverts ${t}, which is unknown`);
      else if (primary === undefined || partOf(mechs[t]) === undefined) bad(`${at}: reverts ${t}, whose part cannot be resolved`);
      else if (partOf(mechs[t]) !== primary) bad(`${at}: reverts ${t}, which is in a different part`);
      else if (m.when === null || mechs[t].when === null || typeof m.when !== 'string' || typeof mechs[t].when !== 'string') bad(`${at}: reverts ${t}, which has no date to compare`);
      else if (!(mechs[t].when < m.when)) bad(`${at}: reverts ${t}, which is not earlier`);
    }
    if (m.series !== null && m.series !== undefined && !(typeof m.series === 'number' && has(SERIES, String(m.series)))) bad(`${at}: unknown series ${m.series}`);
  }

  // models
  MODELS.forEach((m, i) => {
    if (!isObject(m)) { bad(`model ${i}: not an object`); return; }
    if (!filled(m.name)) bad(`model ${i}: no name`);
    const at = `model ${filled(m.name) ? m.name : i}`;
    if (!Array.isArray(m.uses)) bad(`${at}: uses must be a list`);
    else m.uses.forEach((id) => { if (!known(mechs, id)) bad(`${at}: unknown mechanism ${id}`); });
    if (m.lacks !== undefined) {
      if (!Array.isArray(m.lacks)) bad(`${at}: lacks must be a list`);
      else {
        const seen = new Set();
        m.lacks.forEach((id) => {
          if (!universal.includes(id)) bad(`${at}: lacks ${id}, which is not a universal mechanism`);
          else if (seen.has(id)) bad(`${at}: lacks ${id} twice`);
          else if (Array.isArray(m.uses) && m.uses.includes(id)) bad(`${at}: ${id} is in both uses and lacks`);
          seen.add(id);
        });
      }
    }
    // a year in the meta line is a date, and a date rests on a row (dateFacts), as for mechanisms
    if (m.dateFacts !== undefined && typeof m.dateFacts !== 'string') bad(`${at}: dateFacts must be a string`);
    else if (typeof m.meta === 'string' && YEAR_IN_TEXT.test(m.meta) && !filled(m.dateFacts)) bad(`${at}: meta has a date with no date fact id`);
    if (!Array.isArray(m.rows)) bad(`${at}: rows must be a list`);
    else if (m.rows.length === 0) bad(`${at}: no rows`); // a card with no checked row is unchecked content (fix round 2)
    else {
      m.rows.forEach((row) => {
        if (!isObject(row)) bad(`${at}: a row is not an object`);
        else if (!has(tags, row.tag) || !CHECKED_TAGS.includes(row.tag)) bad(`${at} ${row.k}: tag ${row.tag} is not a checked tag`);
      });
    }
    if (m.reference !== undefined && m.reference !== true) bad(`${at}: reference must be true when given`);
    layerFacts(m, STRIP).problems.forEach((msg) => bad(`${at}: ${msg}`));
    if (typeof m.strip !== 'string') bad(`${at}: strip must be a string`);
    else [...m.strip].forEach((c) => { if (!has(STRIP, c)) bad(`${at}: unknown strip cell ${c}`); });
  });
  const refs = MODELS.filter((m) => isObject(m) && m.reference === true).length;
  if (refs > 1) bad(`models: ${refs} cards are marked reference; at most one may be`);
  // the strip key reads its names from the data (fix round 2)
  for (const [k, c] of Object.entries(isObject(STRIP) ? STRIP : {})) {
    if (!isObject(c) || typeof c.name !== 'string' || !c.name.trim()) bad(`strip cell ${k} has no name`);
  }
  return problems;
}

/**
 * Pure case-insensitive multi-term search matcher for index rows. Every whitespace-separated token in
 * `query` must appear in at least one searchable field (id, name, partName, whenText, cuts, example,
 * facts, tag). Empty or non-string queries match every row.
 */
export function matchMechanism(row, query) {
  if (typeof query !== 'string') return true;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  if (!isObject(row)) return false;
  const hay = [row.id, row.name, row.partName, row.whenText, row.cuts, row.note, row.example, row.facts, row.tag]
    .filter((v) => typeof v === 'string')
    .join(' ')
    .toLowerCase();
  return terms.every((t) => hay.includes(t));
}
