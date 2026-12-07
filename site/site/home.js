// Home page logic for site/index.html: one card per series from scenes/manifest.json and site/series-info.js.
// Pure functions, no DOM, so Node can test them (tests/unit/site-split.test.mjs).
//
//   seriesCards(raw, info)  -> { ok, error, cards }  raw is the parsed manifest JSON (untrusted); never throws
//   runtimeText(seconds)    -> '7 min', 'under 1 min', '0 min' or 'runtime not listed'
//   sceneCountText(n)       -> '1 scene', '10 scenes'
//   seriesAnchor(hash, cards) -> the card anchor (series-<n>) the hash names, else null
//
// A card: { series, title, summary, still, alt, count, countText, seconds, runtimeText, href, anchor, scenes }.
// href is the first scene's own page (./scene.html?id=<id>), anchor is 'series-<n>' (the card's id, the target
// of the scene page's link back), and scenes lists every scene: { id, number '01', title, href, runtime '0:36'
// or null when its duration is not usable }.
// Entries are checked by parseManifest (browser.js), so a bad entry is dropped and the rest still make cards.
// A series with no info entry gets a card with summary, still and alt null; an info entry with no scenes
// gets no card. seconds is null when any scene of the series has no usable duration (a finite number >= 0).

import { parseManifest, seriesTitle, scenePageHref, numberLabel, clockText } from './browser.js';

const STILL = /^\.\/img\/[a-z0-9-]+\.(png|jpg|webp)$/;
const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function runtimeText(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return 'runtime not listed';
  if (seconds === 0) return '0 min';
  if (seconds < 30) return 'under 1 min';
  return `${Math.round(seconds / 60)} min`;
}

export const sceneCountText = (n) => `${n} ${n === 1 ? 'scene' : 'scenes'}`;

export function seriesCards(raw, info) {
  const m = parseManifest(raw);
  if (!m.ok) return { ok: false, error: m.error, cards: [] };
  const durations = m.durations;
  const registry = isObject(info) ? info : {};
  const cards = m.groups.map((g) => {
    const entry = Object.hasOwn(registry, String(g.series)) && isObject(registry[String(g.series)]) ? registry[String(g.series)] : {};
    const alt = text(entry.alt);
    const still = typeof entry.still === 'string' && STILL.test(entry.still) && alt ? entry.still : null;
    let seconds = 0;
    for (const s of g.scenes) {
      const d = durations.get(s.id);
      if (seconds === null || d === null || d === undefined) seconds = null;
      else seconds += d;
    }
    return { series: g.series, title: g.title ?? seriesTitle(g.series), summary: text(entry.summary), still, alt: still ? alt : null,
      count: g.scenes.length, countText: sceneCountText(g.scenes.length), seconds, runtimeText: runtimeText(seconds),
      href: scenePageHref(g.scenes[0].id), anchor: `series-${g.series}`,
      scenes: g.scenes.map((s) => ({ id: s.id, number: numberLabel(s), title: s.title, href: scenePageHref(s.id), runtime: clockText(durations.get(s.id)) })) };
  });
  return { ok: true, error: null, cards };
}

/** The anchor ('series-<n>') of a drawn card that the hash names exactly, or null. */
export function seriesAnchor(hash, cards) {
  if (typeof hash !== 'string' || !hash.startsWith('#') || !Array.isArray(cards)) return null;
  const hit = cards.find((c) => isObject(c) && typeof c.anchor === 'string' && `#${c.anchor}` === hash);
  return hit ? hit.anchor : null;
}
