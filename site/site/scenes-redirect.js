// The old scene browser address, site/scenes.html#<scene id>, now goes to that scene's own page,
// site/scene.html?id=<scene id>, when the id is well formed, and to the home page otherwise
// (redirectTarget in site/browser.js; owner feedback 2026-12-04: each scene on its own page).
// The scene page itself resolves old renumbered ids (site/aliases.js) and refuses unknown ones.
import { redirectTarget } from './browser.js';

location.replace(redirectTarget(location.hash));
