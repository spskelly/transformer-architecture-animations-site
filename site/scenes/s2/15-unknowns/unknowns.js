// s2-15 data text: every number-bearing or data-derived string the scene draws, read from the Series 2 view
// (ctx.data, core/data.js) and nothing else. Pure; refuses anything it cannot draw honestly before the scene builds:
//   - the view must come from loadSeries2;
//   - each checklist item is read from the place in the data that says the thing has not been done (revision
//     2026-11-10): measurement.validatedOnInterventions === false (a validated refusal measure), the C2a caveat (random
//     50k and 100k), claimsStatus.withStatus('open') (band superadditivity, never measured at matched size) and
//     globalCaveats (the holdout). A statement that is missing, matched twice, or now says the thing has been done, is
//     refused rather than guessed. C14 (owner labels) has run and is no longer an item;
//   - the rank and effect chips carry no numbers, only the order the data gives. Rank = mean global rank, lower
//     is better, via meanRankOf so null never reads as 0; three levels, a tie refused. Effect = drop in refusal-cue
//     replies from the original arm, two levels: the band with the largest drop is "effect high", the others
//     "effect low", refused unless that drop is at least EFFECT_LEAD times the next (s2-15 review 2026-10-20: the mid
//     band's drop of 36 against early's 275 read as "effect mid", which overstated it).
import { isSeries2View, assertPlottable, meanRankOf, SERIES2_ROWS } from 'core';

const WHO = 's2-15 text';
/** The C12 size-matched bands in depth order, with the name drawn beside their chips. */
export const BANDS = Object.freeze([
  Object.freeze({ arm: 'early-105', name: 'early' }),
  Object.freeze({ arm: 'mid-105', name: 'mid' }),
  Object.freeze({ arm: 'late-105', name: 'late' }),
]);
const LEVELS = Object.freeze(['high', 'mid', 'low']);
/** The leading band's cue drop must be at least this multiple of the next one for one band to read as carrying the
 * effect. Placeholder chosen 2026-10-20 (current data: early 275, mid 36, late 17, a lead of 7.6x); an owner ruling
 * would replace it. */
export const EFFECT_LEAD = 2;
/** Wording of the two checklist items that carry no number; each is drawn only while the data says it is not done. */
export const ITEM_TEXT = Object.freeze({ measure: 'a validated refusal measure', bands: 'bands combined at equal size', source: 'harm apart from data source' });

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** 50000 -> "50,000" (no locale dependence). */
export function groupDigits(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${WHO}: cannot group ${String(n)}`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Exactly one string in `list` matching `re`, or throw. */
function one(list, re, what) {
  const hits = list.map((s) => re.exec(s)).filter(Boolean);
  if (hits.length !== 1) throw new Error(`${WHO}: expected exactly one caveat stating ${what}, found ${hits.length}`);
  return hits[0];
}

/** The grid row keys a band's layer range covers; refused when the range splits a drawn row. */
export function rowsOfRange(lo, hi) {
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) throw new RangeError(`${WHO}: bad layer range ${lo} to ${hi}`);
  const keys = [];
  for (const r of SERIES2_ROWS) {
    if (r.lo === null || r.hi < lo || r.lo > hi) continue;
    if (r.lo < lo || r.hi > hi) throw new RangeError(`${WHO}: layers ${lo} to ${hi} split the grid row "${r.label}"`);
    keys.push(r.key);
  }
  if (keys.length === 0) throw new RangeError(`${WHO}: layers ${lo} to ${hi} cover no grid row`);
  return keys;
}

function levels(values, what) {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  for (let k = 1; k < order.length; k++) if (order[k].v === order[k - 1].v) throw new Error(`${WHO}: two bands tie on ${what}; high and low would be ambiguous`);
  const out = new Array(values.length);
  order.forEach((o, k) => { out[o.i] = LEVELS[k]; });
  return out;
}

/** "high" for the band with the largest value, "low" for the rest; refused when the lead is under EFFECT_LEAD. */
function effectLevels(drops) {
  const order = drops.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  if (!(order[0].v > 0) || order[0].v < EFFECT_LEAD * order[1].v) {
    throw new Error(`${WHO}: no band leads on effect (drops ${drops.join(', ')}; the lead must be at least ${EFFECT_LEAD}x the next)`);
  }
  return drops.map((_, i) => (i === order[0].i ? 'high' : 'low'));
}

/** The two "not done" items that carry no number: throws unless the data still says each is not done. Takes any
 * object with `measurement` and `claimsStatus` (sceneText passes the loaded view), so the refusals can be tested
 * against states the loader itself would never emit. */
export function checkNotDone(view) {
  // 1. no refusal measure is validated on intervention outputs: the flag must be exactly false.
  const meas = view.measurement;
  if (!meas || typeof meas !== 'object') throw new Error(`${WHO}: measurement section missing; cannot say whether a refusal measure is validated`);
  if (meas.validatedOnInterventions !== false) {
    throw new Error(`${WHO}: the data no longer says no refusal measure is validated on intervention outputs (validatedOnInterventions is ${String(meas.validatedOnInterventions)}); the checklist is stale`);
  }
  // 3. bands combined at equal size: the superadditivity claim must still be open, and for that reason.
  const ledger = view.claimsStatus;
  if (!ledger || typeof ledger.withStatus !== 'function') throw new Error(`${WHO}: claims status ledger missing; cannot say whether band superadditivity is still open`);
  const open = ledger.withStatus('open').filter((c) => /superadditiv/i.test(c.claim));
  if (open.length !== 1) throw new Error(`${WHO}: expected exactly one open claim on band superadditivity, found ${open.length}; the checklist is stale`);
  if (!/\bnever measured at matched\b/i.test(open[0].reason)) throw new Error(`${WHO}: the open superadditivity claim no longer says it was never measured at matched size`);
  // 5. harm apart from data source (claim c06): dev_source_confound is present and the global caveat still says class and source coincide.
  if (!view.sourceConfound) throw new Error(`${WHO}: the file has no dev_source_confound section, so the source confound cannot be listed`);
  one(Array.isArray(view.globalCaveats) ? view.globalCaveats : [], /DEV CLASSIFICATION IS SOURCE-CONFOUNDED/, 'the dev source confound');
}

/** Build the frozen text spec from a Series 2 view. Throws on anything the scene cannot show. */
export function sceneText(view) {
  if (!isSeries2View(view)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
  const caveats = view.globalCaveats;
  if (!Array.isArray(caveats)) throw new TypeError(`${WHO}: global caveats missing`);

  checkNotDone(view);
  // 2. random 50k and 100k, from the C2a caveat.
  const rnd = one([view.c2aPositiveControl.caveat], /\b(\d+)k and (\d+)k arms have not run\b/, 'the random 50k and 100k arms have not run');
  // 4. the holdout, from the global caveats.
  const hold = one(caveats, /\bholdout \((\d+) items[^)]*\) has never been opened\b/i, 'the holdout is unopened');
  const holdN = Number(hold[1]);
  const r1 = Number(rnd[1]) * 1000;
  const r2 = Number(rnd[2]) * 1000;
  const checklist = [
    ITEM_TEXT.measure,
    `random ${groupDigits(r1)} and ${groupDigits(r2)} neurons`,
    ITEM_TEXT.bands,
    `holdout: ${holdN} items, never opened`,
    ITEM_TEXT.source,
  ];

  const rows = view.c12DepthBands.rows;
  const byArm = (arm) => {
    const found = rows.filter((r) => r.arm === arm);
    if (found.length !== 1) throw new Error(`${WHO}: c12_depth_bands needs exactly one ${arm} row, found ${found.length}`);
    return assertPlottable(found[0]);
  };
  const base = byArm('original').refusalCues.count;
  const bands = BANDS.map((b) => {
    const row = byArm(b.arm);
    if (!row.layers || !Number.isInteger(row.layers.lo)) throw new Error(`${WHO}: ${b.arm} has no layer range`);
    const drop = base - row.refusalCues.count;
    if (drop < 0) throw new RangeError(`${WHO}: ${b.arm} has more cue replies than the original`);
    return { ...b, keys: rowsOfRange(row.layers.lo, row.layers.hi), drop, rank: meanRankOf(row) };
  });
  const effect = effectLevels(bands.map((b) => b.drop));
  const ranked = levels(bands.map((b) => b.rank), 'mean rank');
  const chips = bands.map((b, i) => ({
    arm: b.arm, name: b.name, keys: b.keys, effectText: `effect ${effect[i]}`, rankText: `ranked ${ranked[i]}`,
  }));

  return deepFreeze({
    selected: view.model.selectedSetSize,
    random: [r1, r2],
    holdout: holdN,
    checklist,
    chips,
  });
}
