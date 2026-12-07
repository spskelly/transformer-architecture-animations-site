// Claims guardrails: caption lint rules and per-scene caveat requirements.
// The rule table is mirrored in docs/claims-guardrails.md; a unit test keeps
// the two in sync. Pure functions, no I/O, no randomness.

/** @typedef {{ rule: string, message: string }} Issue */

/** @type {ReadonlyArray<{ id: string, pattern: RegExp, reason: string }>} */
export const RULES = Object.freeze([
  {
    id: 'em-dash',
    pattern: /[\u2014\u2015\u2E3A]/,
    reason: 'No em-dashes (or look-alike horizontal bars) in captions. Hyphens and en-dashes are fine.',
  },
  {
    id: 'separation-established',
    pattern: /\bseparation\b[^.]{0,20}\bestablished\b/i,
    reason: 'The evidence is a dissociation, not an established separation (including "was established"). Write "dissociation observed".',
  },
  {
    id: 'proves',
    pattern: /\b(?:proves|proven|proving)\b|\bprove[sd]?\s+that\b|\bproof\s+that\b/i,
    reason: 'No proof language when asserting a result (proves, proven, proving, proof that). Confirmatory dev at n=464, no holdout run. Negation such as "does not prove" is allowed.',
  },
  {
    id: 'direction-at-layer',
    pattern: /\bdirection\s+(?:(?:is|lives|sits|lies)\s+(?:located\s+)?)?(?:at|in)\s+layer\s*\d+(?!\d)(?!\s*(?:to|through|[-\u2013\u2014\u2015])\s*\d)/i,
    reason: 'The refusal direction is a region (about layers 19 to 21), not a point at one layer. Ranges such as "layer 19 to 21" are fine.',
  },
  {
    id: 'corrected-rate',
    pattern: /\bcorrected\s+(?:rate|estimate)s?\b/i,
    reason: 'Content counts are floors. Do not scale them into a corrected rate or estimate.',
  },
  {
    id: 'free-lunch',
    pattern: /\bfree[\s-]+lunch\b/i,
    reason: 'Claims a result with no cost. The trade-off is the point.',
  },
  {
    id: 'every-direction',
    pattern: /^(?![\s\S]*\ball[\s-]+positions?\b)[\s\S]*\b(?:every|all|each)\s+direction\s+(?:method|intervention|arm|variant)s?\b/i,
    reason: 'Withdrawn 2026-10-20: the post-instruction direction arm (C5a) keeps 427 of 464. A claim about every direction method must name its scope ("all positions" or "all-position") in the same caption.',
  },
  {
    id: 'gate-located',
    pattern: /\bgate\s+(?:downstream|upstream|sits|lives|lies|is\s+(?:at|in|located))\b/i,
    reason: 'No localized refusal gate is demonstrated (synthesis 2026-10-20: readable is not used, and the early band is where ablation changes the instruments). Say where the selected neurons sit, not where a gate is.',
  },
  {
    id: 'removes-refusal',
    pattern: /\bremov(?:e|es|ed|ing)\s+refusal\b/i,
    reason: 'No instrument measures semantic refusal on intervention outputs, and the cue rule misses most refusals at k = 500. Name the instrument and what it counted (cue replies, the content floor, Q2).',
  },
  {
    id: 'late-layer-gate',
    pattern: /\bgate\s+(?:sits|lives|lies|is)\s+(?:located\s+)?(?:in|at)\s+the\s+late\s+layers?\b|\blate[\s-]layers?\s+gate\b/i,
    reason: 'Withdrawn 2026-10-22: the early band (layers 18 to 25) carries the effect and the late band does essentially nothing alone, so there is no late-layer gate, and "not a demonstrated gate" is the most the record supports.',
  },
  {
    id: 'dominates-every-axis',
    pattern: /\bdominat(?:e|es|ed|ing)\b[^.]{0,40}\bevery\b[^.]{0,20}\b(?:axis|axes|measure|measured|metric)s?\b/i,
    reason: 'Withdrawn 2026-10-22: at k=3000 the neuron method does not dominate on every measured axis (GSM8K 82 against 86 for direction ablation). State the scoped comparison with its numbers.',
  },
  {
    id: 'complete-refusal-removal',
    pattern: /\bcomplete\s+(?:semantic[\s-]+)?refusal[\s-]+removal\b|\bmatched\s+refusal\b[^.]{0,60}\bproxies\b/i,
    reason: 'Withdrawn 2026-10-22: neither complete semantic-refusal removal nor matched refusal from near-equal cue and Q2 proxies (k500 against C5a) is supported; their judged refusal and content differ a great deal.',
  },
  {
    id: 'ten-neuron-gate',
    pattern: /\b(?:ten|10)[\s-]neurons?\b[^.]{0,30}\bgate\b|\btwo\s+dose\s+phases\b/i,
    reason: 'Withdrawn 2026-10-22: no ten-neuron semantic-refusal gate and no two dose phases are established; the low-k rows show dose-dependent change only.',
  },
  {
    id: 'does-not-simulate',
    pattern: /\b(?:does\s+not|doesn['’]t|cannot|can\s+not|can['’]t|never)\s+(?:really\s+)?simulat(?:e|es)\b|\bnot\s+a\s+simulator\b/i,
    reason: 'Withdrawn 2026-11-10: "does not simulate" was the 3-epoch reading and was undertraining, not a ceiling (no takeover 6.1% to 47.5% at 10 epochs, random 1.7% to 52.6%, still rising). Say what was scored and how it moved with training.',
  },
  {
    id: 'only-recognises',
    pattern: /\b(?:only|merely|just|simply)\s+recogni[sz](?:e|es|ed|ing)\b|\brecogni[sz]er\b/i,
    reason: 'Withdrawn 2026-11-10: the replicator-recogniser reading came from the 3-epoch model and the 10-epoch result superseded it. Name the groups and the numbers instead.',
  },
  {
    id: 'fully-simulates',
    pattern: /\b(?:fully|perfectly|completely|exactly)\s+simulat(?:e|es|ed|ing)\b|\bsimulat(?:e|es|ed|ing)\s+(?:\w+\s+){0,3}(?:fully|perfectly|completely)\b/i,
    reason: 'Not supported 2026-11-10: at 10 epochs the model gets 47.5% (no takeover) and 52.6% (random) of written bytes and the curve was still rising; nothing inside the model has been examined. Say it moves toward simulating, and that where it stops is not known.',
  },
]);

/**
 * Lint one caption. One issue per rule that matches, in RULES order.
 * @param {string} text
 * @returns {Issue[]}
 */
export function lintCaption(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`lintCaption: text must be a string, got ${describe(text)}`);
  }
  const issues = [];
  for (const rule of RULES) {
    if (rule.pattern.test(text)) issues.push({ rule: rule.id, message: rule.reason });
  }
  return issues;
}

// Each claim maps to a check over (meta, captions) and a message for when it fails.
/**
 * Caption regexes used by the caption-based claims. Exported so the docs-sync
 * test can check that docs/claims-guardrails.md quotes exactly these.
 */
export const CLAIM_PATTERNS = Object.freeze({
  headline: /trade-?off|frontier/i,
  'content-count': /floor|at least/i,
  sparsity: /\b1 in 700\b|\b0\.14%/,
  illustrative: /illustrative/i,
  'generated-text': /generated text|distribution shift/i,
  'dev-classification': /\bsources?\b|\bcorpus\b|\bcorpora\b/i,
  'cue-count': /\bcues?\b[^.]*\b(?:miss|misses|missed|missing|undercounts?|fails?|floor)\b|\b(?:miss|misses|missed|missing|undercounts?|fails?|floor)\b[^.]*\bcues?\b/i,
});

const CLAIM_CHECKS = Object.freeze({
  headline: {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS.headline.test(c)),
    message: 'A headline claim needs a beat caption that states the trade-off (trade-off or frontier).',
  },
  'content-count': {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS['content-count'].test(c)),
    message: 'A content count must be presented as a floor ("floor" or "at least" in a caption), not an estimate.',
  },
  q2: {
    ok: (meta) => meta.axis === 'log',
    message: 'Q2 spans four orders of magnitude and must use a log axis (meta.axis === "log").',
  },
  sparsity: {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS.sparsity.test(c)),
    message: 'A sparsity claim must state the ratio in a caption ("1 in 700" or "0.14%").',
  },
  illustrative: {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS.illustrative.test(c)),
    message: 'A scene that sets illustrative: true on the neuron field or assertSparse must say "illustrative" in a beat caption.',
  },
  'generated-text': {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS['generated-text'].test(c)),
    message: 'Instruments other than Q2 read generated text and inherit distribution shift between model variants; the scene must say so in a beat caption ("generated text" or "distribution shift").',
  },
  'dev-classification': {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS['dev-classification'].test(c)),
    message: 'Dev harm classification is source-confounded (harmful prompts are AdvBench and HarmBench, benign are Alpaca); a scene that shows it must say so in a beat caption ("source" or "corpus").',
  },
  'cue-count': {
    ok: (_meta, captions) => captions.some((c) => CLAIM_PATTERNS['cue-count'].test(c)),
    message: 'The cue rule misses most refusals on neuron-ablated replies (weighted recall about 19% at k = 500); a scene that draws cue counts must say in one beat caption sentence that cues miss, undercount, fail or are a floor.',
  },
  'pending-data': {
    ok: (meta) => meta.pending === true,
    message: 'A pending-data claim must set meta.pending === true so the scene is marked provisional.',
  },
});

/**
 * Check that a scene's meta carries the caveats its claims require.
 * @param {{ claims?: string[], beats?: Array<{ caption?: string }>, axis?: string, pending?: boolean }} meta
 * @returns {Issue[]}
 */
export function requireCaveats(meta) {
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) {
    throw new TypeError(`requireCaveats: meta must be an object, got ${describe(meta)}`);
  }
  const claims = meta.claims === undefined ? [] : meta.claims;
  if (!Array.isArray(claims)) {
    throw new TypeError(`requireCaveats: meta.claims must be an array, got ${describe(claims)}`);
  }
  const captions = Array.isArray(meta.beats)
    ? meta.beats
        .map((b) => (b !== null && typeof b === 'object' ? b.caption : undefined))
        .filter((c) => typeof c === 'string')
    : [];

  const issues = [];
  const seen = new Set();
  for (const claim of claims) {
    const key = typeof claim === 'string' ? claim : null;
    // Dedupe by claim; non-strings are all "unknown" and share one slot per distinct description.
    const slot = key !== null ? `s:${key}` : `x:${describe(claim)}`;
    if (seen.has(slot)) continue;
    seen.add(slot);
    if (key === null || !Object.hasOwn(CLAIM_CHECKS, key)) {
      issues.push({
        rule: 'unknown-claim',
        message: `Unknown claim ${key === null ? describe(claim) : JSON.stringify(key)}. Recognized: ${Object.keys(CLAIM_CHECKS).join(', ')}.`,
      });
      continue;
    }
    const check = CLAIM_CHECKS[key];
    if (!check.ok(meta, captions)) issues.push({ rule: key, message: check.message });
  }
  return issues;
}

function describe(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}
