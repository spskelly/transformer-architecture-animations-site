// Caption tracks and glossary chips. Pure: no DOM, no I/O, so a frame stays a pure function of t.
//
//   captionText(beat, track)        the text a beat shows on 'plain' (default) or 'detail'
//   chipsAt(beats, index, series)   the glossary chips beat `index` shows: its terms that no earlier
//                                   beat names, at most MAX_CHIPS, as [{ key, label, def }]
//
// The plain track is what viewers see by default; `caption` is the detail track. validateMeta requires
// `plain` on every beat; the caption fallback below only guards hand-built beats that skip validation.
// core/runner.js draws both.

import { lookupTerm } from './glossary.js';
import { MAX_BEAT_TERMS } from './contract.js';

export const TRACKS = Object.freeze(['plain', 'detail']);
export const DEFAULT_TRACK = 'plain';
export const MAX_CHIPS = MAX_BEAT_TERMS; // one number for the contract and the chips

/** True only for the exact strings 'plain' and 'detail'. */
export function isTrack(x) {
  return typeof x === 'string' && TRACKS.includes(x);
}

/** The caption text of `beat` on `track`. Throws TypeError on an unknown track or a malformed beat. */
export function captionText(beat, track) {
  if (!isTrack(track)) throw new TypeError(`captionText: track must be one of ${TRACKS.join(', ')}, got ${JSON.stringify(track) ?? String(track)}`);
  if (beat === null || typeof beat !== 'object' || Array.isArray(beat)) throw new TypeError('captionText: beat must be an object');
  if (typeof beat.caption !== 'string') throw new TypeError('captionText: beat.caption must be a string');
  if (beat.plain !== undefined && typeof beat.plain !== 'string') throw new TypeError('captionText: beat.plain must be a string when present');
  return track === 'plain' && beat.plain !== undefined ? beat.plain : beat.caption;
}

const termsOf = (b) => (b && typeof b === 'object' && Array.isArray(b.terms) ? b.terms.filter((k) => typeof k === 'string') : []);

/**
 * Chips for beat `index`: the terms it names that no earlier beat names, deduplicated, looked up in
 * the series glossary (unknown keys are skipped), first MAX_CHIPS kept. An index outside the beats
 * gives []. Each chip is a fresh object, so callers cannot change the glossary through it.
 */
export function chipsAt(beats, index, series) {
  if (!Array.isArray(beats)) throw new TypeError('chipsAt: beats must be an array');
  if (!Number.isInteger(index) || index < 0 || index >= beats.length) return [];
  const seen = new Set();
  for (let i = 0; i < index; i++) for (const k of termsOf(beats[i])) seen.add(k);
  const out = [];
  for (const key of termsOf(beats[index])) {
    if (out.length >= MAX_CHIPS) break;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = lookupTerm(series, key);
    if (entry) out.push({ key, label: entry.label, def: entry.def });
  }
  return out;
}
