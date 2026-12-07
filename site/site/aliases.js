// Old scene ids to current ids, for bookmarks made before the narrative-rewrite renumbering.
// site/browser.js (resolveScene, for site/scene.html?id=<id>) consults this only for an id that is not a live
// manifest id, follows one hop, and ignores an entry whose target is not in the manifest. Rules, enforced by
// tests/unit/site-browser.test.mjs: no key is a live id, every value is a live id, no chains.
// Ids carry the slug, so an old id whose number now belongs to another scene (old s2-08-double-dissociation,
// where s2-08 is now headline) is still not live and aliases cleanly.
export const ID_ALIASES = Object.freeze({
  // Series 1 order is now 10, 8, 9: reading the output comes before what is stored and generation.
  's1-08-what-is-stored': 's1-09-what-is-stored',
  's1-09-generation': 's1-10-generation',
  's1-10-reading-output': 's1-08-reading-output',
  // Series 2: measurement plays seventh, right after read points; headline to unknowns shift down one.
  's2-15-measurement': 's2-07-measurement',
  's2-07-headline': 's2-08-headline',
  's2-08-double-dissociation': 's2-09-double-dissociation',
  's2-09-frontier': 's2-10-frontier',
  's2-10-where-they-sit': 's2-11-where-they-sit',
  's2-11-depth-bands': 's2-12-depth-bands',
  's2-12-depth-gap': 's2-13-depth-gap',
  's2-13-disconnection': 's2-14-disconnection',
  's2-14-unknowns': 's2-15-unknowns',
});
