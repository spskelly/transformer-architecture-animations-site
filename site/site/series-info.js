// Per-series summary and still for the home page cards (site/index.html, logic in site/home.js).
// Keys are series numbers as in scenes/manifest.json. A series in the manifest with no entry here still gets
// a card, with no summary and no image; an entry here with no scenes in the manifest gets no card.
// Each summary is one sentence written from the storyboards under docs/storyboards/ and claims nothing the
// series does not show. Each still is one beat of one scene, shot with scripts/shoot-beats.mjs (dark theme)
// and scaled to 640 px wide: docs/field-guide/README.md (Home page stills) records scene, beat and commands.

export const SERIES_INFO = Object.freeze({
  1: Object.freeze({
    summary: 'How Qwen3-4B picks the next token, drawn as a grid: a column per token, a row per layer, and attention moving information across columns.',
    still: './img/series-1.png',
    alt: 'The grid of cells, a column per token and a row per layer, with flows climbing the columns and attention arcs crossing them.',
  }),
  2: Object.freeze({
    summary: 'Inside one model when it refuses: ablating a refusal direction against pinning 500 neurons, what changes, what it costs, and where real-world instruments disagree.',
    still: './img/series-2.png',
    alt: 'Bar charts comparing eight edited versions of the model: harmful labels kept and harmful replies, for the direction and neuron edits.',
  }),
  3: Object.freeze({
    summary: 'A synthetic world with exact rules: 64-byte tapes pair up as self-rewriting programs, testing whether a small transformer learns what a run will do.',
    still: './img/series-3.png',
    alt: 'Bar charts of written bytes right on the test set: the model against copying the input and the nearest training example.',
  }),
  4: Object.freeze({
    summary: 'How newer models make looking back cheaper: compressed MLA caches, shared strips across layers, sliding windows, sparse indexers, and fixed-size running-memory rows.',
    still: './img/series-4.png',
    alt: 'The 3D transformer grid in a 3-to-1 hybrid layout with cyan running-memory bars on linear rows and amber sparse attention arcs and compressed cache slabs on attention rows.',
  }),
  5: Object.freeze({
    summary: 'How newer models change cells and columns: routed experts and LatentMoE, external n-gram tables, multi-lane streams, attention over depth, looped rows, and multi-token prediction.',
    still: './img/series-5.png',
    alt: 'The 3D transformer grid with cells split into routed expert slots and a bright shared expert strip along the bottom, highlighting sparse routing across columns.',
  }),
});
