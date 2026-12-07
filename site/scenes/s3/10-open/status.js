// s3-10 status check: the scene shows no results because four pieces of littlepond are not there yet: the
// interpretability pass (in progress, no results) and three runs that have not been done (the 30-epoch outcome
// run, the 10-epoch step model, the swapped-semantics retrain). This reads the four status strings of
// SERIES3.pending and refuses anything that no longer says so, so the scene fails loudly (in build, before
// anything is created) when the research moves on and the scene must be rewritten.
// Pure: no imports, no state.

const WHO = 's3-10-open status';

/** What each pending entry must still say. A string passes when it is exactly this, or this followed by " (...". */
export const EXPECTED = Object.freeze({
  interpretability: 'in progress, no results',
  outcome30Epoch: 'not run',
  stepModel10Epoch: 'not run',
  swappedSemantics: 'not run',
});

/**
 * pendingStatus(pending) -> frozen { interpretability, outcome30Epoch, stepModel10Epoch, swappedSemantics } (the words drawn
 * on screen). Throws TypeError for a malformed argument and Error (code PENDING_MOVED) when a status has changed.
 */
export function pendingStatus(pending) {
  if (!pending || typeof pending !== 'object' || Array.isArray(pending)) {
    throw new TypeError(`${WHO}: SERIES3.pending must be an object, got ${pending === null ? 'null' : typeof pending}`);
  }
  const out = {};
  for (const [key, want] of Object.entries(EXPECTED)) {
    const s = pending[key];
    if (typeof s !== 'string') throw new TypeError(`${WHO}: pending.${key} must be a string, got ${s === null ? 'null' : typeof s}`);
    if (s !== want && !s.startsWith(`${want} (`)) {
      const e = new Error(`${WHO}: pending.${key} no longer says "${want}" (it says ${JSON.stringify(s)}). The research has moved on: this scene names it as not examined and must be rewritten, not shown.`);
      e.code = 'PENDING_MOVED';
      throw e;
    }
    out[key] = want;
  }
  return Object.freeze(out);
}
