// Public API of the pure core modules, for scenes: `import { createGrid, seg } from 'core'`
// (site/player.html maps "core" to this file). Explicit names on purpose: `export *` silently
// drops a name that two modules both export, so a collision would vanish instead of failing.
// tests/unit/core-index.test.mjs checks this list against the modules and fails on a new
// collision, so any future clash gets resolved here by hand (rename with `as`).
//
// Not re-exported: runner.js and player.js. They need a browser and WebGL, and the player page
// imports them directly; scenes never call them.

export { clamp, seg, easeIO, easeOut, lerp, hermitePath, captionState, seededRng } from './timeline.js';
export { ID_PATTERN, KINDS, AXES, MAX_DURATION, MAX_BEAT_TERMS, validateMeta, defineScene } from './contract.js';
export { GLOSSARY, lookupTerm } from './glossary.js';
export { THEMES, FIGURE_TOKENS, getTheme, contrast, createMaterials, bloomEnabled } from './theme.js';
export { CELL, BARCODE_W, BARCODE_H, MAX_CELLS, gridLayout, barcodePixels, createGrid } from './grid.js';
export { ARC_Y, ARC_Z, arcPoints, createAttentionBundle, createBlockedArc } from './paths.js';
export { makeLabel, disposeLabel } from './labels.js';
export {
  NEURON_SPEC, MAX_MARKER_RATIO, DEFAULT_MARKER_RATIO, SPARSE_REF, SPARSE_TOLERANCE,
  selectionLayout, allowedLitCount, allowedRowLit, minCellsFor, assertSparse, litAreaFraction, buildFieldData, createNeuronField,
} from './neurons.js';
export { logScale, linearScale, wilson, pct, formatSci } from './charts.js';
export { RULES, lintCaption, CLAIM_PATTERNS, requireCaveats } from './guardrails.js';
export {
  SERIES2_N, SERIES2_REQUIRED, SERIES2_OPTIONAL, loadSeries2, isSeries2View, assertPlottable, q2Of, gsm8kOf, meanRankOf, depthGap, sceneData,
} from './data.js';
export { createAxis, createLayerAxis } from './axis.js';
export { createScatterMarker, createBar, createDotPlot, createBracket } from './marks.js';
export { tableLayout, createTable, createReadoutCard } from './cards.js';
export {
  SERIES2_ROWS, SERIES2_GRID, series2RowOfLayer, series2GridLayout, series2RowCounts, createSeries2Grid,
} from './series2-grid.js';
