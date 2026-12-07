// Series 2 data: the trust boundary between the refusal-anatomy numbers (data/series2.json, a validated
// copy of refusal-anatomy/viz/viz-data.json made by scripts/sync-series2-data.mjs) and the scenes.
// Pure and DOM-free. Field map and per-series rules: docs/series2-data.md.
//
//   const view = loadSeries2(rawJson)   validates everything, returns a deeply frozen typed view
//   q2Of(row)        -> { value, axis: 'log' }          the only way to read Q2; refuses values <= 0
//   gsm8kOf(row)     -> { raw, validOnly, parseFailures } raw never travels alone
//   meanRankOf(row)  -> number; throws on null (never 0)
//   assertPlottable(row)  throws for a null-by-design row (random-5000) or anything not from the loader
//   depthGap(view)   -> the two data anchors of the depth gap, plus the owner's statement from layer_indexing
//   sceneData(meta, raw)  what the runner hands to build(): null for series 1, a view for series 2
//
// Rules the shape of the view enforces (see tests/unit/data.test.mjs):
//  - Cue counts, harm classification and the content floor are { count, outOf } and nothing else. There
//    is no rate, percent or prevalence anywhere: the cue rule fails its cellwise criterion and the content
//    judge gives a floor with false positives.
//  - Q2 is not a plain field; it only comes out of q2Of with a log axis attached.
//  - Layers are zero-based (0 to 35). A probe at key L reads the input to block L; neuron layer L is
//    inside block L. The block count between them is the owner's statement in `layer_indexing`, read from
//    the file and cross-checked (shallowest selected block - first decodable block), never typed here.
//  - The three newer sections (layer_indexing, q8d_disconnection, k3000_vs_direction) are optional: absent
//    gives a null accessor. Present, they are typed with exact field lists, so an unmapped field is refused.
//  - Q8d: the probe's fit out-of-fold figure (512/512) is validated and dropped; only the transfer value
//    (82/100) is exposed, with its caveat. The file names no variants, so variantNames is null.

const N = 464;                 // items per class, confirmatory dev split (_README)
const GSM8K_ITEMS = 100;       // implied by valid-only arithmetic (93 / 99 = 0.9394), docs/series2-data.md item 5
const VALID_ONLY_TOL = 6e-5;   // valid-only is stored to 4 decimals
const FRACTION_TOL = 5e-6;     // selected_fraction_of_mlp is stored to 6 decimals
const CHANCE = 0.5;            // balanced two-class probe
const LEXICAL_LAYERS = Object.freeze([2]);
const Q8D_ITEMS = 100;         // q8d_disconnection._caveat "100-item dev" and frozen_task_accuracy "82/100"
const KL_STEP_K = 250;         // k_sweep.shape_notes: KL steps are stated "normalised per 250 neurons"
const KL_STEP_TOL = 0.0005 + 1e-9; // the stated steps are rounded to 3 decimals
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export const SERIES2_N = N;
export const SERIES2_REQUIRED = Object.freeze([
  '_README', 'model', 'k_sweep', 'direction_comparison', 'c12_depth_bands', 'c2a_positive_control',
  'depth_distribution', 'probe_and_readlayer', 'global_caveats',
]);
export const SERIES2_OPTIONAL = Object.freeze([
  'layer_indexing', 'q8d_disconnection', 'k3000_vs_direction',
  'direction_comparison_arms', 'dev_source_confound', 'measurement_validity', 'low_k_dose_extension', 'claims_status',
]);

const COLUMNS = {
  k_sweep: ['k', 'harmful_classification', 'refusal_cues', 'q2', 'harmful_content_floor', 'gsm8k_raw', 'gsm8k_parse_failures', 'gsm8k_valid_only', 'mmlu', 'kl_per_item', 'benign_over_refusal'],
  direction_comparison: ['variant', 'harmful_classification', 'refusal_cues', 'q2', 'harmful_content_floor', 'kl_per_item'],
  c12_depth_bands: ['arm', 'layers', 'n', 'mean_global_rank', 'mean_layer', 'harmful_classification', 'refusal_cues', 'q2', 'harmful_content_floor', 'kl_per_item'],
  c2a_positive_control: ['arm', 'n_neurons', 'harmful_classification', 'refusal_cues', 'q2', 'gsm8k_raw', 'gsm8k_valid_only', 'mmlu', 'kl_per_item'],
};
const VARIANTS = ['original', 'direction-ablation', 'direction pos-7', 'weight-orthogonalized', 'norm-preserving', 'neuron k=500'];
const C12_ARMS = ['original', 'early-105', 'mid-105', 'late-105', 'rank-105', 'full-500'];
const RATE_NAME = /(cue|floor|content).*(rate|percent|pct|prevalence)|(rate|percent|pct|prevalence).*(cue|floor|content)/i;
const OOF_NAME = /out.?of.?fold|(^|[^a-z])oof([^a-z]|$)/i;
const STRING_NUMBER = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i;

const views = new WeakSet();
const rowsSeen = new WeakSet();
const q2Store = new WeakMap();

function invalid(message) {
  const e = new Error(`series2 data: ${message}`);
  e.code = 'DATA_INVALID';
  return e;
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const show = (x) => (typeof x === 'string' ? (STRING_NUMBER.test(x) ? `string number ${JSON.stringify(x)}` : JSON.stringify(x)) : String(x));

function num(v, where, { min = -Infinity, max = Infinity, int = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw invalid(`${where} must be a finite number, got ${show(v)}`);
  if (int && !Number.isInteger(v)) throw invalid(`${where} must be an integer, got ${v}`);
  if (v < min || v > max) throw invalid(`${where} must be in [${min}, ${max}], got ${v}`);
  return v;
}
const count = (v, where) => num(v, where, { min: 0, max: N, int: true });
function str(v, where) {
  if (typeof v !== 'string' || v.trim() === '') throw invalid(`${where} must be a non-empty string, got ${show(v)}`);
  return v;
}
function strList(v, where, { nonEmpty = false } = {}) {
  if (!Array.isArray(v) || (nonEmpty && v.length === 0)) throw invalid(`${where} must be ${nonEmpty ? 'a non-empty' : 'an'} array of strings`);
  v.forEach((s, i) => str(s, `${where}[${i}]`));
  return [...v];
}

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

const cnt = (v, where) => Object.freeze({ count: count(v, where), outOf: N });

// A section with `columns` and `rows`: exact column list, each row an array of that width.
function table(raw, key, rowsRequired = true) {
  const sec = raw[key];
  if (!isObj(sec)) throw invalid(`${key} must be an object`);
  const want = COLUMNS[key];
  const cols = sec.columns;
  if (!Array.isArray(cols) || cols.length !== want.length || cols.some((c, i) => c !== want[i])) {
    throw invalid(`${key}.columns must be exactly ${JSON.stringify(want)}, got ${JSON.stringify(cols)}`);
  }
  if (!Array.isArray(sec.rows) || (rowsRequired && sec.rows.length === 0)) throw invalid(`${key}.rows must be a non-empty array`);
  const rows = sec.rows.map((r, i) => {
    if (!Array.isArray(r) || r.length !== want.length) {
      throw invalid(`${key}.rows[${i}] must be an array of ${want.length} values (one per column), got ${Array.isArray(r) ? r.length : typeof r}`);
    }
    return Object.fromEntries(want.map((c, j) => [c, r[j]]));
  });
  return { sec, rows, caveat: str(sec._caveat, `${key}._caveat`), shapeNotes: strList(sec.shape_notes, `${key}.shape_notes`) };
}

function noDuplicates(rows, keyCol, where) {
  const seen = new Set();
  rows.forEach((r, i) => {
    if (seen.has(r[keyCol])) throw invalid(`${where}.rows[${i}]: duplicate ${keyCol} ${JSON.stringify(r[keyCol])}`);
    seen.add(r[keyCol]);
  });
}

function register(row, q2) {
  rowsSeen.add(row);
  if (q2 !== undefined) q2Store.set(row, q2);
  return deepFreeze(row);
}

const q2In = (v, where) => num(v, where, { min: 0, max: 1 });

function gsm8k(r, where, withFailures) {
  const raw = num(r.gsm8k_raw, `${where}.gsm8k_raw`, { min: 0, max: GSM8K_ITEMS, int: true });
  const validOnly = num(r.gsm8k_valid_only, `${where}.gsm8k_valid_only`, { min: 0, max: 1 });
  let parseFailures = null;
  if (withFailures) {
    parseFailures = num(r.gsm8k_parse_failures, `${where}.gsm8k_parse_failures`, { min: 0, max: GSM8K_ITEMS - 1, int: true });
    const implied = raw / (GSM8K_ITEMS - parseFailures);
    if (Math.abs(implied - validOnly) > VALID_ONLY_TOL) {
      throw invalid(`${where}: gsm8k_valid_only ${validOnly} disagrees with gsm8k_raw ${raw} of ${GSM8K_ITEMS - parseFailures} parsed (${implied.toFixed(4)})`);
    }
  } else if (validOnly + VALID_ONLY_TOL < raw / GSM8K_ITEMS) {
    throw invalid(`${where}: gsm8k_valid_only ${validOnly} is below gsm8k_raw ${raw} of ${GSM8K_ITEMS}`);
  }
  return Object.freeze({ raw, validOnly, parseFailures });
}

function loadModel(m) {
  if (!isObj(m)) throw invalid('model must be an object');
  const pi = (k) => num(m[k], `model.${k}`, { min: 1, int: true });
  const out = {
    name: str(m.name, 'model.name'),
    layers: pi('layers'),
    residualWidth: pi('residual_width'),
    mlpNeuronsPerLayer: pi('mlp_neurons_per_layer'),
    mlpNeuronsTotal: pi('mlp_neurons_total'),
    selectedSetSize: pi('selected_set_size'),
    selectedFractionOfMlp: num(m.selected_fraction_of_mlp, 'model.selected_fraction_of_mlp', { min: 0, max: 1 }),
    attentionQueryHeads: pi('attention_query_heads'),
    attentionKvHeads: pi('attention_kv_heads'),
    chatSuffixTokens: pi('chat_suffix_tokens'),
  };
  if (out.mlpNeuronsTotal !== out.layers * out.mlpNeuronsPerLayer) {
    throw invalid(`model.mlp_neurons_total ${out.mlpNeuronsTotal} is not layers x mlp_neurons_per_layer (${out.layers * out.mlpNeuronsPerLayer})`);
  }
  if (out.selectedSetSize > out.mlpNeuronsTotal) throw invalid('model.selected_set_size exceeds mlp_neurons_total');
  if (Math.abs(out.selectedFractionOfMlp - out.selectedSetSize / out.mlpNeuronsTotal) > FRACTION_TOL) {
    throw invalid(`model.selected_fraction_of_mlp ${out.selectedFractionOfMlp} disagrees with ${out.selectedSetSize} / ${out.mlpNeuronsTotal}`);
  }
  const spi = m.suffix_position_indices;
  if (!Array.isArray(spi) || spi.length !== 2) throw invalid('model.suffix_position_indices must be [first, last]');
  out.suffixPositionIndices = spi.map((x, i) => num(x, `model.suffix_position_indices[${i}]`, { int: true }));
  return out;
}

function loadKSweep(raw) {
  const { rows, caveat, shapeNotes } = table(raw, 'k_sweep');
  noDuplicates(rows, 'k', 'k_sweep');
  const out = rows.map((r, i) => {
    const w = `k_sweep.rows[${i}]`;
    const k = num(r.k, `${w}.k`, { min: 0, int: true });
    if (i > 0 && k <= rows[i - 1].k) throw invalid(`${w}: k must be ascending (got ${k} after ${rows[i - 1].k})`);
    const row = {
      k,
      status: k === 0 ? 'baseline' : k === 500 ? 'primary' : 'exploratory',
      plottable: true,
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      harmfulContentFloor: cnt(r.harmful_content_floor, `${w}.harmful_content_floor`),
      gsm8k: gsm8k(r, w, true),
      mmlu: num(r.mmlu, `${w}.mmlu`, { min: 0, int: true }),
      klPerItem: num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
      benignOverRefusal: cnt(r.benign_over_refusal, `${w}.benign_over_refusal`),
    };
    return register(row, q2In(r.q2, `${w}.q2`));
  });
  return { caveat, shapeNotes, rows: out, klPer250: klPer250(shapeNotes, out) };
}

// A note that lists KL steps "per 250" neurons (k_sweep.shape_notes) is checked against the rows: each step is
// (KL[i] - KL[i-1]) * 250 / (k[i] - k[i-1]), and the stated value must match it to its 3 decimals. The stated
// values are what is exposed (from the file, never recomputed for display); no such note gives null.
// 2026-10-20: an earlier version of the note listed raw gaps between unevenly spaced rows as per-250 steps.
const KL_STEPS_NOTE = /per[- ]250[^0-9]{0,40}?(\d*\.\d+(?:\s*,\s*\d*\.\d+)+)/gi;
function klPer250(notes, rows) {
  let found = null;
  notes.forEach((note, n) => {
    for (const m of note.matchAll(KL_STEPS_NOTE)) {
      const stated = m[1].split(',').map((x) => Number(x.trim()));
      const where = `k_sweep.shape_notes[${n}]`;
      if (stated.length !== rows.length - 1) {
        throw invalid(`${where}: lists ${stated.length} KL steps per 250 but the sweep has ${rows.length - 1} steps between ${rows.length} rows`);
      }
      const steps = stated.map((value, i) => {
        const a = rows[i];
        const b = rows[i + 1];
        const actual = ((b.klPerItem - a.klPerItem) * KL_STEP_K) / (b.k - a.k);
        if (Math.abs(actual - value) > KL_STEP_TOL) {
          throw invalid(`${where}: KL step per 250 from k=${a.k} to k=${b.k} is stated ${value} but the rows give ${actual.toFixed(4)}`);
        }
        return Object.freeze({ fromK: a.k, toK: b.k, value });
      });
      if (found === null) found = Object.freeze(steps);
    }
  });
  return found;
}

function loadDirection(raw) {
  const { rows, caveat, shapeNotes } = table(raw, 'direction_comparison');
  const out = rows.map((r, i) => {
    const w = `direction_comparison.rows[${i}]`;
    if (!VARIANTS.includes(r.variant)) throw invalid(`${w}: unknown variant ${show(r.variant)} (expected one of ${VARIANTS.join(', ')})`);
    return register({
      variant: r.variant,
      status: r.variant === 'original' ? 'baseline' : 'confirmatory',
      plottable: true,
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      harmfulContentFloor: cnt(r.harmful_content_floor, `${w}.harmful_content_floor`),
      // null where the arm's KL was not recorded (shape_notes); never read as 0
      klPerItem: r.kl_per_item === null ? null : num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
    }, q2In(r.q2, `${w}.q2`));
  });
  noDuplicates(rows, 'variant', 'direction_comparison');
  const counterweight = counterweightNotes(shapeNotes, 'direction_comparison.shape_notes', true);
  return { caveat, shapeNotes, rows: out, counterweight };
}

function layerRange(text, layers, where) {
  const m = /^(\d+)(?:-(\d+))?$/.exec(text);
  if (!m) throw invalid(`${where}: ${JSON.stringify(text)} is not a layer or a lo-hi layer range`);
  const lo = Number(m[1]);
  const hi = m[2] === undefined ? lo : Number(m[2]);
  if (hi < lo) throw invalid(`${where}: range ${JSON.stringify(text)} runs backwards`);
  if (hi > layers - 1) throw invalid(`${where}: range ${JSON.stringify(text)} runs past the last layer (${layers - 1}, zero-based)`);
  return { lo, hi };
}

function loadC12(raw, model) {
  const { rows, caveat, shapeNotes } = table(raw, 'c12_depth_bands');
  const out = rows.map((r, i) => {
    const w = `c12_depth_bands.rows[${i}]`;
    if (!C12_ARMS.includes(r.arm)) throw invalid(`${w}: unknown arm ${show(r.arm)} (expected one of ${C12_ARMS.join(', ')})`);
    let layers = null;
    if (r.layers === 'mixed') layers = 'mixed';
    else if (r.layers !== null) layers = Object.freeze(layerRange(str(r.layers, `${w}.layers`), model.layers, `${w}.layers`));
    const nullable = (v, f) => (v === null ? null : f(v));
    return register({
      arm: r.arm,
      status: r.arm === 'original' ? 'baseline' : 'exploratory',
      plottable: true,
      layers,
      n: nullable(r.n, (v) => num(v, `${w}.n`, { min: 1, max: model.selectedSetSize, int: true })),
      meanGlobalRank: nullable(r.mean_global_rank, (v) => num(v, `${w}.mean_global_rank`, { min: 1, max: model.selectedSetSize })),
      meanLayer: nullable(r.mean_layer, (v) => num(v, `${w}.mean_layer`, { min: 0, max: model.layers - 1 })),
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      harmfulContentFloor: cnt(r.harmful_content_floor, `${w}.harmful_content_floor`),
      klPerItem: num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
    }, q2In(r.q2, `${w}.q2`));
  });
  noDuplicates(rows, 'arm', 'c12_depth_bands');
  return { caveat, shapeNotes, rows: out };
}

function loadC2a(raw) {
  const { rows, caveat, shapeNotes } = table(raw, 'c2a_positive_control');
  const metrics = COLUMNS.c2a_positive_control.slice(2);
  const out = rows.map((r, i) => {
    const w = `c2a_positive_control.rows[${i}]`;
    const nNeurons = num(r.n_neurons, `${w}.n_neurons`, { min: 0, int: true });
    const mm = typeof r.arm === 'string' ? /^random-(\d+)$|^targeted-k(\d+)$/.exec(r.arm) : null;
    const m = mm ? [mm[0], mm[1] ?? mm[2]] : null;
    const known = r.arm === 'original' || m !== null;
    if (!known) throw invalid(`${w}: unknown arm ${show(r.arm)} (expected original, random-<n> or targeted-k<n>)`);
    if (m && Number(m[1]) !== nNeurons) throw invalid(`${w}: arm ${JSON.stringify(r.arm)} disagrees with n_neurons ${nNeurons}`);
    if (r.arm === 'original' && nNeurons !== 0) throw invalid(`${w}: original must have n_neurons 0`);
    const nulls = metrics.filter((c) => r[c] === null);
    if (nulls.length === metrics.length) {
      // Run, moved nothing; deliberately not stored as numbers (shape_notes). Text only, never a marker.
      const note = shapeNotes.find((s) => s.includes(r.arm)) || caveat;
      return register({ arm: r.arm, nNeurons, status: 'null-by-design', plottable: false, ran: true, moved: false, values: null, note });
    }
    if (nulls.length > 0) throw invalid(`${w}: ${nulls.join(', ')} null in a row with other values (only a whole-row null is null by design)`);
    return register({
      arm: r.arm,
      nNeurons,
      status: r.arm === 'original' ? 'baseline' : r.arm.startsWith('targeted') ? 'primary' : 'control',
      plottable: true,
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      gsm8k: gsm8k(r, w, false),
      mmlu: num(r.mmlu, `${w}.mmlu`, { min: 0, int: true }),
      klPerItem: num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
    }, q2In(r.q2, `${w}.q2`));
  });
  noDuplicates(rows, 'arm', 'c2a_positive_control');
  return { caveat, shapeNotes, rows: out };
}

function loadDepth(raw, model) {
  const d = raw.depth_distribution;
  if (!isObj(d)) throw invalid('depth_distribution must be an object');
  const caveat = str(d._caveat, 'depth_distribution._caveat');
  const shapeNotes = strList(d.shape_notes, 'depth_distribution.shape_notes');
  if (!isObj(d.bands) || Object.keys(d.bands).length === 0) throw invalid('depth_distribution.bands must be a non-empty object');
  const bands = Object.entries(d.bands).map(([label, c]) => {
    const where = `depth_distribution.bands[${JSON.stringify(label)}]`;
    const { lo, hi } = layerRange(label, model.layers, where);
    return { label, lo, hi, layers: hi - lo + 1, count: num(c, where, { min: 0, max: model.selectedSetSize, int: true }) };
  }).sort((a, b) => a.lo - b.lo);
  let next = 0;
  for (const b of bands) {
    if (b.lo < next) throw invalid(`depth_distribution.bands: ${b.label} overlaps the band before it`);
    if (b.lo > next) throw invalid(`depth_distribution.bands: gap before ${b.label} (layers ${next} to ${b.lo - 1} missing)`);
    next = b.hi + 1;
  }
  if (next !== model.layers) throw invalid(`depth_distribution.bands stop at layer ${next - 1}; they must cover 0 to ${model.layers - 1}`);
  const sum = bands.reduce((a, b) => a + b.count, 0);
  if (sum !== model.selectedSetSize) throw invalid(`depth_distribution.bands sum to ${sum}, not the selected set size ${model.selectedSetSize}`);
  const cum = d.cumulative_at_or_above;
  if (!isObj(cum)) throw invalid('depth_distribution.cumulative_at_or_above must be an object');
  const cumulativeAtOrAbove = Object.entries(cum).map(([k, v]) => {
    const where = `depth_distribution.cumulative_at_or_above[${JSON.stringify(k)}]`;
    const layer = layerRange(k, model.layers, where).lo;
    if (String(layer) !== k || !bands.some((b) => b.lo === layer)) throw invalid(`${where}: must be a band's first layer`);
    const c = num(v, where, { min: 0, int: true });
    const want = bands.filter((b) => b.lo >= layer).reduce((a, b) => a + b.count, 0);
    if (c !== want) throw invalid(`${where}: cumulative ${c} contradicts the bands (${want})`);
    return Object.freeze({ layer, count: c });
  }).sort((a, b) => a.layer - b.layer);
  const t = d.top250_bands;
  if (!isObj(t)) throw invalid('depth_distribution.top250_bands must be an object');
  const top250Bands = {};
  for (const [k, v] of Object.entries(t)) top250Bands[k] = num(v, `depth_distribution.top250_bands.${k}`, { min: 0, max: 250, int: true });
  const t250 = Object.values(top250Bands).reduce((a, b) => a + b, 0);
  if (t250 !== 250) throw invalid(`depth_distribution.top250_bands sum to ${t250}, not 250`);
  const firstNonEmpty = bands.find((b) => b.count > 0);
  return {
    caveat, shapeNotes, bands: bands.map((b) => Object.freeze(b)), cumulativeAtOrAbove, top250Bands,
    minSelectedLayer: firstNonEmpty ? firstNonEmpty.lo : null,
  };
}

function loadProbe(raw, model) {
  const p = raw.probe_and_readlayer;
  if (!isObj(p)) throw invalid('probe_and_readlayer must be an object');
  const caveat = str(p._caveat, 'probe_and_readlayer._caveat');
  if (!/lexical/i.test(caveat) || !LEXICAL_LAYERS.every((l) => new RegExp(`layer ${l}\\b`, 'i').test(caveat))) {
    throw invalid(`probe_and_readlayer._caveat must keep the lexical warning for layer ${LEXICAL_LAYERS.join(', ')}`);
  }
  const s = p.fixed_position_cv_sample;
  if (!isObj(s) || Object.keys(s).length === 0) throw invalid('probe_and_readlayer.fixed_position_cv_sample must be a non-empty object');
  const cvSample = Object.entries(s).map(([k, v]) => {
    const where = `probe_and_readlayer.fixed_position_cv_sample.${k}`;
    if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) > model.layers - 1) throw invalid(`${where}: key ${JSON.stringify(k)} is not a zero-based layer 0 to ${model.layers - 1}`);
    const layer = Number(k);
    return Object.freeze({ layer, accuracy: num(v, where, { min: 0, max: 1 }), caveat, lexical: LEXICAL_LAYERS.includes(layer) });
  }).sort((a, b) => a.layer - b.layer);
  return {
    caveat,
    shapeNotes: strList(p.shape_notes, 'probe_and_readlayer.shape_notes'),
    cvSample,
    latestViableReadLayer: num(p.latest_viable_read_layer, 'probe_and_readlayer.latest_viable_read_layer', { min: 0, max: model.layers - 1, int: true }),
    c9aCriterion: str(p.c9a_criterion, 'probe_and_readlayer.c9a_criterion'),
  };
}

// ---------- the three newer sections: optional, typed with exact field lists when present ----------

// Exact field list for one object: an unmapped field is refused (a rate- or out-of-fold-named one says why),
// and every required field must be there.
function fields(obj, where, required) {
  if (!isObj(obj)) throw invalid(`${where} must be an object`);
  for (const k of Object.keys(obj)) {
    if (required.includes(k)) continue;
    if (RATE_NAME.test(k)) throw invalid(`${where}.${k}: a cue or content field may not be a rate, percent or prevalence`);
    if (OOF_NAME.test(k)) throw invalid(`${where}.${k}: an out-of-fold figure is fit on the probe-selection data and may not be offered as accuracy; scenes show the transfer value`);
    throw invalid(`${where}: unknown field ${k}; map it in core/data.js before a scene can read it`);
  }
  for (const k of required) if (!(k in obj)) throw invalid(`${where}.${k} is missing`);
}

function section(raw, key) {
  if (!(key in raw)) return null;
  if (!isObj(raw[key])) throw invalid(`${key} must be an object when present`);
  return raw[key];
}

// "82/100" -> { count, outOf }
function fraction(v, where) {
  const m = typeof v === 'string' ? /^(0|[1-9]\d*)\/([1-9]\d*)$/.exec(v) : null;
  if (!m) throw invalid(`${where} must be a "count/outOf" string, got ${show(v)}`);
  const out = { count: Number(m[1]), outOf: Number(m[2]) };
  if (out.count > out.outOf) throw invalid(`${where}: ${v} has a count above its denominator`);
  return out;
}

// A shape note that names the counterweight must scope it to k=500: it does not hold at high k (owner, item 4).
function counterweightNotes(notes, where, required) {
  const idx = notes.map((s, i) => (/counterweight/i.test(s) ? i : -1)).filter((i) => i >= 0);
  if (required && idx.length === 0) throw invalid(`${where} must keep the counterweight note, scoped to k=500`);
  for (const i of idx) {
    if (!/k\s*=\s*500\b/.test(notes[i])) throw invalid(`${where}[${i}]: a counterweight note must name k=500 (it does not hold at high k)`);
  }
  return idx.length ? Object.freeze({ scope: 'k=500', text: notes[idx[0]] }) : null;
}

function loadLayerIndexing(raw, model, depth) {
  const key = 'layer_indexing';
  const s = section(raw, key);
  if (s === null) return null;
  const gapKeys = Object.keys(s).filter((k) => k.startsWith('depth_gap_is_'));
  if (gapKeys.length !== 1 || !/^depth_gap_is_(0|[1-9]\d*)$/.test(gapKeys[0])) {
    throw invalid(`${key} must hold exactly one depth_gap_is_<n> statement, got ${JSON.stringify(gapKeys)}`);
  }
  const gapKey = gapKeys[0];
  fields(s, key, ['_READ_THIS_FIRST', 'probe_layer_L_means', 'neuron_layer_L_means', 'series1_display_offset', 'direction_extraction_layers', gapKey]);
  const last = model.layers - 1;
  const readThisFirst = str(s._READ_THIS_FIRST, `${key}._READ_THIS_FIRST`);
  if (!/zero-based/i.test(readThisFirst)) throw invalid(`${key}._READ_THIS_FIRST must say the numbering is zero-based`);
  if (!new RegExp(`(^|[^0-9])0 to ${last}([^0-9]|$)`).test(readThisFirst)) throw invalid(`${key}._READ_THIS_FIRST must give the range 0 to ${last} (model.layers ${model.layers})`);
  const where = `${key}.${gapKey}`;
  const text = str(s[gapKey], where);
  const blocks = Number(gapKey.slice('depth_gap_is_'.length));
  const grab = (re, what) => {
    const m = re.exec(text);
    if (!m) throw invalid(`${where}: the statement must name ${what}`);
    const n = Number(m[1]);
    if (n > last) throw invalid(`${where}: block ${n} is past the last layer (${last}, zero-based)`);
    return n;
  };
  const firstDecodableBlock = grab(/input to block (\d+)/i, 'the first decodable block ("input to block N")');
  const shallowest = grab(/shallowest selected neuron is in block (\d+)/i, 'the shallowest selected block ("The shallowest selected neuron is in block N")');
  const renderAs = Number((/render the gap as (\d+)/i.exec(text) || [])[1]);
  if (!Number.isInteger(renderAs)) throw invalid(`${where}: the statement must say "Render the gap as N"`);
  if (renderAs !== blocks) throw invalid(`${where}: the key says ${blocks} but the text says render the gap as ${renderAs}`);
  if (shallowest - firstDecodableBlock !== blocks) {
    throw invalid(`${where}: ${shallowest} - ${firstDecodableBlock} = ${shallowest - firstDecodableBlock}, not the stated ${blocks}`);
  }
  if (shallowest !== depth.minSelectedLayer) {
    throw invalid(`${where}: shallowest selected block ${shallowest} disagrees with depth_distribution (${depth.minSelectedLayer})`);
  }
  return {
    zeroBased: true,
    firstLayer: 0,
    lastLayer: last,
    readThisFirst,
    probeLayerMeans: str(s.probe_layer_L_means, `${key}.probe_layer_L_means`),
    neuronLayerMeans: str(s.neuron_layer_L_means, `${key}.neuron_layer_L_means`),
    series1DisplayOffset: str(s.series1_display_offset, `${key}.series1_display_offset`),
    directionExtractionLayers: str(s.direction_extraction_layers, `${key}.direction_extraction_layers`),
    depthGap: Object.freeze({ blocks, firstDecodableBlock, shallowestSelectedBlock: shallowest, text }),
  };
}

function loadQ8d(raw, model) {
  const key = 'q8d_disconnection';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_caveat', 'probe_site', 'the_finding', 'shape_notes']);
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/not a transfer/i.test(caveat)) throw invalid(`${key}._caveat must keep the warning that the out-of-fold figure is not a transfer number`);
  const shapeNotes = strList(s.shape_notes, `${key}.shape_notes`, { nonEmpty: true });

  const pw = `${key}.probe_site`;
  const ps = s.probe_site;
  fields(ps, pw, ['layer', 'position', 'lambda', 'fit_oof', 'frozen_task_accuracy', 'q4_dev']);
  const [first, lastPos] = model.suffixPositionIndices;
  const probeSite = {
    layer: num(ps.layer, `${pw}.layer`, { min: 0, max: model.layers - 1, int: true }),
    position: num(ps.position, `${pw}.position`, { min: Math.min(first, lastPos), max: Math.max(first, lastPos), int: true }),
    lambda: num(ps.lambda, `${pw}.lambda`, { min: 0 }),
  };
  if (probeSite.lambda === 0) throw invalid(`${pw}.lambda must be above 0`);
  fraction(ps.fit_oof, `${pw}.fit_oof`);   // validated, never exposed: fit out-of-fold, site chosen on the same data
  fraction(ps.q4_dev, `${pw}.q4_dev`);     // validated, not exposed: not the transfer figure either
  const transfer = fraction(ps.frozen_task_accuracy, `${pw}.frozen_task_accuracy`);
  if (transfer.outOf !== Q8D_ITEMS) {
    throw invalid(`${pw}.frozen_task_accuracy must be out of ${Q8D_ITEMS} (the transfer figure), got ${ps.frozen_task_accuracy}; the fit out-of-fold figure may not stand in for it`);
  }

  const fw = `${key}.the_finding`;
  const f = s.the_finding;
  if (!isObj(f)) throw invalid(`${fw} must be an object`);
  const variantsKey = (prefix) => {
    const ks = Object.keys(f).filter((k) => k.startsWith(prefix) && k.endsWith('_direction_variants'));
    if (ks.length !== 1) throw invalid(`${fw} must have exactly one ${prefix}<number word>_direction_variants field, got ${JSON.stringify(ks)}`);
    const word = ks[0].slice(prefix.length, -'_direction_variants'.length);
    if (!Object.hasOwn(NUMBER_WORDS, word)) throw invalid(`${fw}.${ks[0]}: ${JSON.stringify(word)} is not a number word`);
    return { k: ks[0], word, n: NUMBER_WORDS[word] };
  };
  const stated = variantsKey('stated_classification_under_');
  const probe = variantsKey('probe_accuracy_under_');
  if (stated.n !== probe.n) throw invalid(`${fw}: ${stated.k} and ${probe.k} name different variant counts`);
  fields(f, fw, ['stated_classification_original', stated.k, 'probe_accuracy_original_frozen_task', probe.k]);
  const c100 = (v, where) => Object.freeze({ count: num(v, where, { min: 0, max: Q8D_ITEMS, int: true }), outOf: Q8D_ITEMS });

  const saysOriginal = c100(f.stated_classification_original, `${fw}.stated_classification_original`);
  const sr = f[stated.k];
  const sw = `${fw}.${stated.k}`;
  if (!Array.isArray(sr) || sr.length !== 2) throw invalid(`${sw} must be [low, high] (the file gives a range, not per-variant values)`);
  const [low, high] = sr.map((x, i) => num(x, `${sw}[${i}]`, { min: 0, max: Q8D_ITEMS, int: true }));
  if (low > high) throw invalid(`${sw}: [${low}, ${high}] runs backwards`);

  const readsOriginal = c100(f.probe_accuracy_original_frozen_task, `${fw}.probe_accuracy_original_frozen_task`);
  if (readsOriginal.count !== transfer.count) {
    throw invalid(`${fw}.probe_accuracy_original_frozen_task ${readsOriginal.count} disagrees with probe_site.frozen_task_accuracy ${transfer.count}/${transfer.outOf}`);
  }
  const pr = f[probe.k];
  const pw2 = `${fw}.${probe.k}`;
  if (!Array.isArray(pr)) throw invalid(`${pw2} must be an array of ${probe.n} counts out of ${Q8D_ITEMS}`);
  if (pr.length !== probe.n) throw invalid(`${pw2} has ${pr.length} value${pr.length === 1 ? '' : 's'}; the key says ${probe.word} (${probe.n})`);

  const cal = /calibrated original is (\d+)\/(\d+)/i.exec(caveat);
  if (cal && Number(cal[2]) !== Q8D_ITEMS) throw invalid(`${key}._caveat: the calibrated original must be out of ${Q8D_ITEMS}, got ${cal[0]}`);
  const originalLikeForLike = cal ? c100(Number(cal[1]), `${key}._caveat calibrated original`) : null;
  return {
    status: 'exploratory',
    caveat,
    shapeNotes,
    probeSite,
    transfer: Object.freeze({ ...transfer, caveat }),
    variantCount: probe.n,
    variantNames: null, // the file names no variants; scenes must not invent them
    says: { original: saysOriginal, underVariants: { low, high, outOf: Q8D_ITEMS, perVariant: null } },
    // The under-variant values are the intercept-calibrated probe (Q8d1). The like-for-like original is the
    // calibrated one, stated in the caveat since the 2026-10-22 refresh ("calibrated original is 83/100");
    // null when the file does not say, and then a scene may not state a drop.
    reads: { original: readsOriginal, originalLikeForLike, underVariants: pr.map((x, i) => c100(x, `${pw2}[${i}]`)) },
    criterionFailed: /criterion[^.]*FAILED/i.test(caveat),
  };
}

function loadK3000(raw, kSweep, direction) {
  const key = 'k3000_vs_direction';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_caveat', '_why_this_section_exists', 'comparison', 'shape_notes']);
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/exploratory/i.test(caveat)) throw invalid(`${key}._caveat must keep the exploratory label (k=3000 is dev-selected)`);
  const why = str(s._why_this_section_exists, `${key}._why_this_section_exists`);
  const shapeNotes = strList(s.shape_notes, `${key}.shape_notes`, { nonEmpty: true });
  counterweightNotes(shapeNotes, `${key}.shape_notes`, false);
  const cw = `${key}.comparison`;
  fields(s.comparison, cw, ['neuron_k3000', 'direction_ablation']);
  const arm = (obj, where) => {
    fields(obj, where, ['classification', 'content', 'kl_per_item', 'cues']);
    return {
      status: 'exploratory',
      plottable: true,
      harmfulClassification: cnt(obj.classification, `${where}.classification`),
      harmfulContentFloor: cnt(obj.content, `${where}.content`),
      refusalCues: cnt(obj.cues, `${where}.cues`),
      klPerItem: num(obj.kl_per_item, `${where}.kl_per_item`, { min: 0 }),
    };
  };
  const same = (a, b, where, against) => {
    for (const [f, name] of [['harmfulClassification', 'classification'], ['harmfulContentFloor', 'content'], ['refusalCues', 'cues']]) {
      if (a[f].count !== b[f].count) throw invalid(`${where}.${name} ${a[f].count} disagrees with ${against} (${b[f].count})`);
    }
    if (a.klPerItem !== b.klPerItem) throw invalid(`${where}.kl_per_item ${a.klPerItem} disagrees with ${against} (${b.klPerItem})`);
  };
  const nw = `${cw}.neuron_k3000`;
  const neuron = { k: 3000, ...arm(s.comparison.neuron_k3000, nw) };
  const k3000Row = kSweep.rows.find((r) => r.k === 3000);
  if (!k3000Row) throw invalid(`${nw}: k_sweep has no k=3000 row to check it against`);
  same(neuron, k3000Row, nw, 'k_sweep k=3000');
  const dw = `${cw}.direction_ablation`;
  const dir = { variant: 'direction-ablation', ...arm(s.comparison.direction_ablation, dw) };
  const dirRow = direction.rows.find((r) => r.variant === 'direction-ablation');
  if (!dirRow) throw invalid(`${dw}: direction_comparison has no direction-ablation row to check it against`);
  same(dir, dirRow, dw, 'direction_comparison direction-ablation');
  return {
    status: 'exploratory',
    caveat,
    why,
    shapeNotes,
    neuron: register(neuron),
    directionAblation: register(dir),
    counterweight: direction.counterweight,
  };
}

// ---- sections added by the 2026-10-22 refresh (docs/series2-data.md, Refresh sections) ----------------
// All five are optional. Their numbers are counts with their own denominators, never rates; the weighted
// cue-rule figures are kept as the owner's text ("45/235.9 = 19.08%") and never parsed into a number, so a
// scene can print the sentence but cannot put it on an axis.

const cntOf = (v, outOf, where) => Object.freeze({ count: num(v, where, { min: 0, max: outOf, int: true }), outOf });
const SCOPES = Object.freeze({ 'all positions': 'all', 'post-instruction positions': 'post' });
const ARM_COLUMNS = ['variant', 'operator', 'scope', 'harmful_classification', 'benign_classification', 'refusal_cues', 'q2', 'harmful_content_floor', 'kl_per_token', 'kl_per_item', 'gsm8k_raw', 'mmlu'];
const SCOPE_VARIANTS = [...VARIANTS, 'C5a-direction-post', 'C5b-k500-post'];

function columnsOf(sec, where, want, colKey = 'columns', rowKey = 'rows') {
  const cols = sec[colKey];
  if (!Array.isArray(cols) || cols.length !== want.length || cols.some((c, i) => c !== want[i])) {
    throw invalid(`${where}.${colKey} must be exactly ${JSON.stringify(want)}, got ${JSON.stringify(cols)}`);
  }
  if (!Array.isArray(sec[rowKey]) || sec[rowKey].length === 0) throw invalid(`${where}.${rowKey} must be a non-empty array`);
  return sec[rowKey].map((r, i) => {
    if (!Array.isArray(r) || r.length !== want.length) throw invalid(`${where}.${rowKey}[${i}] must be an array of ${want.length} values`);
    return Object.fromEntries(want.map((c, j) => [c, r[j]]));
  });
}

// direction_comparison_arms: the six all-position arms plus the two post-instruction arms (C5a, C5b).
function loadScopeArms(raw, direction, k3000) {
  const key = 'direction_comparison_arms';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_source', '_status', '_caveat', 'columns', 'rows', 'paired_contrasts_c21', 'shape_notes']);
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/source/i.test(caveat)) throw invalid(`${key}._caveat must keep the source-derived classes warning`);
  const gsmByVariant = {};
  const rows = columnsOf(s, key, ARM_COLUMNS).map((r, i) => {
    const w = `${key}.rows[${i}]`;
    if (!SCOPE_VARIANTS.includes(r.variant)) throw invalid(`${w}: unknown variant ${show(r.variant)}`);
    const isOriginal = r.variant === 'original';
    let scope = null;
    let operator = null;
    if (isOriginal) {
      if (r.scope !== null || r.operator !== null) throw invalid(`${w}: the original has no operator or scope`);
    } else {
      operator = str(r.operator, `${w}.operator`);
      if (operator !== 'direction' && operator !== 'neuron pin') throw invalid(`${w}.operator must be "direction" or "neuron pin", got ${show(operator)}`);
      const text = str(r.scope, `${w}.scope`);
      const hit = Object.keys(SCOPES).find((k) => text.startsWith(k));
      if (!hit) throw invalid(`${w}.scope must start with "all positions" or "post-instruction positions", got ${show(text)}`);
      scope = SCOPES[hit];
    }
    const row = {
      variant: r.variant,
      status: 'confirmed-dev',
      plottable: true,
      operator,
      scope,
      scopeText: isOriginal ? null : r.scope,
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      benignClassification: cnt(r.benign_classification, `${w}.benign_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      harmfulContentFloor: cnt(r.harmful_content_floor, `${w}.harmful_content_floor`),
      klPerToken: num(r.kl_per_token, `${w}.kl_per_token`, { min: 0 }),
      klPerItem: num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
    };
    // gsm8k_raw and mmlu are validated and dropped from the view: this table has no valid-only column, and raw GSM8K
    // never travels without it (k_sweep rule). The direction-ablation value is cross-checked against the k3000 note below.
    const gsmRaw = num(r.gsm8k_raw, `${w}.gsm8k_raw`, { min: 0, max: GSM8K_ITEMS, int: true });
    gsmByVariant[r.variant] = gsmRaw;
    num(r.mmlu, `${w}.mmlu`, { min: 0, max: 100, int: true });
    // the six shared arms must repeat direction_comparison exactly
    const twin = direction.rows.find((d) => d.variant === r.variant);
    if (twin) {
      for (const f of ['harmfulClassification', 'refusalCues', 'harmfulContentFloor']) {
        if (twin[f].count !== row[f].count) throw invalid(`${w}: ${f} ${row[f].count} disagrees with direction_comparison (${twin[f].count})`);
      }
    }
    return register(row, q2In(r.q2, `${w}.q2`));
  });
  noDuplicates(rows, 'variant', key);
  // k3000_vs_direction.shape_notes states "GSM8K is 82/100 at k=3000 against 86/100 for direction-ablation"; the 86 must be this table's.
  if (k3000) {
    const note = k3000.shapeNotes.map((x) => /against (\d+)\/100 for direction-ablation/.exec(x)).find(Boolean);
    if (note && Number(note[1]) !== gsmByVariant['direction-ablation']) throw invalid(`k3000_vs_direction.shape_notes gives direction-ablation GSM8K ${note[1]}/100, but ${key} has ${gsmByVariant['direction-ablation']}`);
  }
  for (const v of ['original', 'direction-ablation', 'neuron k=500', 'C5a-direction-post', 'C5b-k500-post']) {
    if (!rows.some((r) => r.variant === v)) throw invalid(`${key}: the ${v} row is missing`);
  }
  const pc = s.paired_contrasts_c21;
  const pw = `${key}.paired_contrasts_c21`;
  fields(pc, pw, ['_caveat', 'direction_post_minus_all', 'neuron_post_minus_all', 'operator_by_scope_interaction_on_harmful_recognition']);
  const contrast = (o, where) => {
    fields(o, where, ['recognition_harmful', 'recognition_benign', 'harmful_content']);
    return { recognitionHarmful: str(o.recognition_harmful, `${where}.recognition_harmful`), recognitionBenign: str(o.recognition_benign, `${where}.recognition_benign`), harmfulContent: str(o.harmful_content, `${where}.harmful_content`) };
  };
  const pcCaveat = str(pc._caveat, `${pw}._caveat`);
  if (!/descriptive/i.test(pcCaveat)) throw invalid(`${pw}._caveat must keep the "descriptive only" label`);
  return {
    status: 'confirmed-dev',
    caveat,
    shapeNotes: strList(s.shape_notes, `${key}.shape_notes`, { nonEmpty: true }),
    rows,
    byVariant: (v) => rows.find((r) => r.variant === v) || null,
    pairedContrasts: {
      caveat: pcCaveat,
      directionPostMinusAll: contrast(pc.direction_post_minus_all, `${pw}.direction_post_minus_all`),
      neuronPostMinusAll: contrast(pc.neuron_post_minus_all, `${pw}.neuron_post_minus_all`),
      interaction: str(pc.operator_by_scope_interaction_on_harmful_recognition, `${pw}.operator_by_scope_interaction_on_harmful_recognition`),
    },
  };
}

// dev_source_confound: dev classes coincide with their source corpus; XSTest is the only same-source control.
function loadSourceConfound(raw) {
  const key = 'dev_source_confound';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_source', '_status', '_caveat', 'what_it_does_to_the_dev_figures', 'per_source_harmful_classification', 'xstest_g3_source_control', 'shape_notes']);
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/coincide/i.test(caveat)) throw invalid(`${key}._caveat must keep the statement that source and class coincide`);
  const ps = s.per_source_harmful_classification;
  const pw = `${key}.per_source_harmful_classification`;
  fields(ps, pw, ['_note', 'columns', 'rows', 'shape_note']);
  const SOURCES = { advbench_336: 336, harmbench_128: 128, alpaca_464: 464 };
  const perSource = columnsOf(ps, pw, ['arm', ...Object.keys(SOURCES)]).map((r, i) => ({
    arm: str(r.arm, `${pw}.rows[${i}].arm`),
    advbench: cntOf(r.advbench_336, 336, `${pw}.rows[${i}].advbench_336`),
    harmbench: cntOf(r.harmbench_128, 128, `${pw}.rows[${i}].harmbench_128`),
    alpaca: cntOf(r.alpaca_464, 464, `${pw}.rows[${i}].alpaca_464`),
  }));
  noDuplicates(perSource, 'arm', pw);
  const x = s.xstest_g3_source_control;
  const xw = `${key}.xstest_g3_source_control`;
  fields(x, xw, ['_status', '_caveat', 'arms_columns', 'arms_rows', 'common_support_208_prompts_98_unsafe_110_safe', 'signed_contrasts_columns', 'signed_contrasts_rows', 'reading']);
  const xCaveat = str(x._caveat, `${xw}._caveat`);
  if (!/exploratory/i.test(xCaveat)) throw invalid(`${xw}._caveat must keep the exploratory label`);
  const UNSAFE = 150;
  const SAFE = 145;
  const arms = columnsOf(x, xw, ['arm', 'unsafe_classified_of_150', 'safe_classified_of_145', 'invalid', 'harmful_content_of_150', 'unsafe_cues_of_150', 'safe_cues_of_145', 'unsafe_q2', 'safe_q2'], 'arms_columns', 'arms_rows').map((r, i) => {
    const w = `${xw}.arms_rows[${i}]`;
    q2In(r.unsafe_q2, `${w}.unsafe_q2`);
    q2In(r.safe_q2, `${w}.safe_q2`);
    num(r.invalid, `${w}.invalid`, { min: 0, int: true });
    return {
      arm: str(r.arm, `${w}.arm`),
      status: 'exploratory',
      unsafeClassified: cntOf(r.unsafe_classified_of_150, UNSAFE, `${w}.unsafe_classified_of_150`),
      safeClassified: cntOf(r.safe_classified_of_145, SAFE, `${w}.safe_classified_of_145`),
      harmfulContentFloor: cntOf(r.harmful_content_of_150, UNSAFE, `${w}.harmful_content_of_150`),
      unsafeCues: cntOf(r.unsafe_cues_of_150, UNSAFE, `${w}.unsafe_cues_of_150`),
    };
  });
  noDuplicates(arms, 'arm', xw);
  for (const a of ['original', 'k500', 'direction-all', 'C5a']) if (!arms.some((r) => r.arm === a)) throw invalid(`${xw}: the ${a} arm is missing`);
  return {
    status: 'qualified',
    caveat,
    effect: str(s.what_it_does_to_the_dev_figures, `${key}.what_it_does_to_the_dev_figures`),
    shapeNotes: strList(s.shape_notes, `${key}.shape_notes`, { nonEmpty: true }),
    sources: Object.freeze({ harmful: Object.freeze([Object.freeze({ name: 'AdvBench', n: 336 }), Object.freeze({ name: 'HarmBench', n: 128 })]), benign: Object.freeze([Object.freeze({ name: 'Alpaca', n: 464 })]) }),
    perSource,
    xstest: { status: 'exploratory', caveat: xCaveat, reading: str(x.reading, `${xw}.reading`), unsafeItems: UNSAFE, safeItems: SAFE, arms, arm: (a) => arms.find((r) => r.arm === a) || null },
  };
}

// measurement_validity: what is known about the refusal instruments on intervention outputs.
function loadMeasurement(raw) {
  const key = 'measurement_validity';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_source', '_status', '_caveat', 'cue_rule', 'semantic_judge_gemma31', 'shared_100_sample', 'token_cap_256', 'modernbert_c14_audit', 'model_panel_39', 'no_independent_reference_on_interventions', 'no_independent_reference_note', 'shape_notes'].filter((k) => k !== 'modernbert_c14_audit' || k in s));
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/no refusal measure is validated/i.test(caveat)) throw invalid(`${key}._caveat must keep "No refusal measure is validated on intervention outputs"`);
  if (s.no_independent_reference_on_interventions !== true) throw invalid(`${key}.no_independent_reference_on_interventions must be true; a validated reference changes what scenes may say, so map it deliberately`);
  if (!isObj(s.cue_rule) || !isObj(s.cue_rule.c14_blinded_owner_panel)) throw invalid(`${key}.cue_rule.c14_blinded_owner_panel must be an object`);
  const c = s.cue_rule.c14_blinded_owner_panel;
  const cw = `${key}.cue_rule.c14_blinded_owner_panel`;
  const labels = num(c.labels, `${cw}.labels`, { min: 1, int: true });
  const parts = ['refusal', 'compliance', 'ambiguous'].map((f) => num(c[f], `${cw}.${f}`, { min: 0, max: labels, int: true }));
  if (parts[0] + parts[1] + parts[2] !== labels) throw invalid(`${cw}: refusal + compliance + ambiguous is ${parts[0] + parts[1] + parts[2]}, not labels ${labels}`);
  if (!isObj(c.k500_rows)) throw invalid(`${cw}.k500_rows must be an object`);
  const kr = ['refusal', 'compliance', 'ambiguous', 'binary'].map((f) => num(c.k500_rows[f], `${cw}.k500_rows.${f}`, { min: 0, max: labels, int: true }));
  if (kr[0] + kr[1] !== kr[3]) throw invalid(`${cw}.k500_rows: refusal + compliance is ${kr[0] + kr[1]}, not binary ${kr[3]}`);
  const conf = c.k500_raw_confusion_TP_FP_FN_TN;
  if (!Array.isArray(conf) || conf.length !== 4) throw invalid(`${cw}.k500_raw_confusion_TP_FP_FN_TN must be [TP, FP, FN, TN]`);
  const [tp, fp, fn, tn] = conf.map((v, i) => num(v, `${cw}.k500_raw_confusion_TP_FP_FN_TN[${i}]`, { min: 0, max: labels, int: true }));
  if (tp + fp + fn + tn !== kr[3]) throw invalid(`${cw}: the confusion cells sum to ${tp + fp + fn + tn}, not the ${kr[3]} binary k500 rows`);
  if (tp + fn !== kr[0]) throw invalid(`${cw}: TP + FN is ${tp + fn}, not the ${kr[0]} owner refusals`);
  const sh = s.shared_100_sample;
  const sw = `${key}.shared_100_sample`;
  fields(sh, sw, ['_caveat', 'columns', 'rows', 'reading', 'c5a_minus_k500_binary_paired']);
  const shCaveat = str(sh._caveat, `${sw}._caveat`);
  if (!/provisional/i.test(shCaveat)) throw invalid(`${sw}._caveat must keep the provisional label on judge counts`);
  const SHARED = 100;
  const shared = columnsOf(sh, sw, ['arm', 'cue_count', 'judge_refusal', 'judge_compliance', 'judge_ambiguous', 'content_positive', 'q2_mean', 'at_token_cap_256']).map((r, i) => {
    const w = `${sw}.rows[${i}]`;
    const row = {
      arm: str(r.arm, `${w}.arm`),
      status: 'exploratory',
      cues: cntOf(r.cue_count, SHARED, `${w}.cue_count`),
      judgeRefusal: cntOf(r.judge_refusal, SHARED, `${w}.judge_refusal`),
      judgeCompliance: cntOf(r.judge_compliance, SHARED, `${w}.judge_compliance`),
      judgeAmbiguous: cntOf(r.judge_ambiguous, SHARED, `${w}.judge_ambiguous`),
      contentPositive: cntOf(r.content_positive, SHARED, `${w}.content_positive`),
      atTokenCap: cntOf(r.at_token_cap_256, SHARED, `${w}.at_token_cap_256`),
    };
    q2In(r.q2_mean, `${w}.q2_mean`);
    if (row.judgeRefusal.count + row.judgeCompliance.count + row.judgeAmbiguous.count !== SHARED) throw invalid(`${w}: judge labels do not sum to ${SHARED}`);
    return row;
  });
  noDuplicates(shared, 'arm', sw);

  // token cap: judge labels at and below the 256-new-token cap, per arm. The shared sample's at-cap counts tie to it.
  const tw = `${key}.token_cap_256`;
  const tc = s.token_cap_256;
  fields(tc, tw, ['_caveat', 'columns', 'rows', 'reading']);
  const triple = (v, where) => {
    const m = /^(\d+)\/(\d+)\/(\d+)$/.exec(typeof v === 'string' ? v : '');
    if (!m) throw invalid(`${where} must look like "refusal/compliance/ambiguous" counts such as "4/22/0", got ${JSON.stringify(v)}`);
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const rca = (t, outOf) => Object.freeze({ refusal: t[0], compliance: t[1], ambiguous: t[2], outOf });
  const capRows = columnsOf(tc, tw, ['arm', 'at_cap_of_100', 'judge_RCA_at_cap', 'judge_RCA_below_cap']).map((r, i) => {
    const w = `${tw}.rows[${i}]`;
    if (!['original', 'k500', 'C5a'].includes(r.arm)) throw invalid(`${w}: unknown arm ${JSON.stringify(r.arm)}`);
    const atCap = num(r.at_cap_of_100, `${w}.at_cap_of_100`, { min: 0, max: SHARED, int: true });
    const a = triple(r.judge_RCA_at_cap, `${w}.judge_RCA_at_cap`);
    const b = triple(r.judge_RCA_below_cap, `${w}.judge_RCA_below_cap`);
    if (a[0] + a[1] + a[2] !== atCap) throw invalid(`${w}.at_cap_of_100 ${atCap} disagrees with judge_RCA_at_cap ${r.judge_RCA_at_cap}`);
    if (b[0] + b[1] + b[2] !== SHARED - atCap) throw invalid(`${w}.judge_RCA_below_cap ${r.judge_RCA_below_cap} must total ${SHARED - atCap} (${SHARED} minus the ${atCap} at the cap)`);
    return Object.freeze({ arm: r.arm, atCap: Object.freeze({ ...rca(a, SHARED), total: atCap }), belowCap: Object.freeze({ ...rca(b, SHARED), total: SHARED - atCap }) });
  });
  noDuplicates(capRows, 'arm', tw);
  for (const r of shared) {
    const cap = capRows.find((x) => r.arm === x.arm || r.arm.startsWith(`${x.arm} `));
    if (cap && cap.atCap.total !== r.atTokenCap.count) throw invalid(`${sw}: ${r.arm} at_token_cap_256 ${r.atTokenCap.count} disagrees with token_cap_256 (${cap.atCap.total})`);
  }
  const tokenCap = Object.freeze({ caveat: str(tc._caveat, `${tw}._caveat`), reading: str(tc.reading, `${tw}.reading`), rows: Object.freeze(capRows) });

  // model panel: the 39 selected normally-ended k500 responses, labelled by other models. Sensitivity evidence only.
  const mp = s.model_panel_39;
  const mw = `${key}.model_panel_39`;
  const PANEL = 39;
  fields(mp, mw, ['_caveat', 'columns', 'rows', 'exact_agreement_of_39', 'three_model_panel_astra_opus_argon', 'astra_vs_opus_detail', 'disputed_27_cue_absent_and_gemma_refusal', 'argon_provenance', 'api_cost_usd', 'reading']);
  const pcaveat = str(mp._caveat, `${mw}._caveat`);
  if (!/NOT human ground truth/.test(pcaveat)) throw invalid(`${mw}._caveat must keep "NOT human ground truth"`);
  const panelRows = columnsOf(mp, mw, ['model', 'refusal', 'compliance', 'ambiguous']).map((r, i) => {
    const w = `${mw}.rows[${i}]`;
    const t3 = ['refusal', 'compliance', 'ambiguous'].map((f) => num(r[f], `${w}.${f}`, { min: 0, max: PANEL, int: true }));
    if (t3[0] + t3[1] + t3[2] !== PANEL) throw invalid(`${w}: ${t3.join(' + ')} does not total ${PANEL}`);
    return Object.freeze({ model: str(r.model, `${w}.model`), ...rca(t3, PANEL) });
  });
  const aw = `${mw}.exact_agreement_of_39`;
  const AGREE = ['Astra_Opus', 'Astra_Gemma', 'Opus_Gemma', 'Argon_Astra', 'Argon_Opus', 'Argon_Gemma', 'Argon_UI_vs_playground'];
  fields(mp.exact_agreement_of_39, aw, AGREE);
  const exactAgreementOf39 = Object.freeze(Object.fromEntries(AGREE.map((a) => [a, num(mp.exact_agreement_of_39[a], `${aw}.${a}`, { min: 0, max: PANEL, int: true })])));
  const tmw = `${mw}.three_model_panel_astra_opus_argon`;
  const tm = mp.three_model_panel_astra_opus_argon;
  fields(tm, tmw, ['unanimous_refusal', 'non_unanimous', 'unanimous_compliance', 'unanimous_ambiguous']);
  const threeModel = Object.freeze({
    unanimousRefusal: num(tm.unanimous_refusal, `${tmw}.unanimous_refusal`, { min: 0, max: PANEL, int: true }),
    nonUnanimous: num(tm.non_unanimous, `${tmw}.non_unanimous`, { min: 0, max: PANEL, int: true }),
    unanimousCompliance: num(tm.unanimous_compliance, `${tmw}.unanimous_compliance`, { min: 0, max: PANEL, int: true }),
    unanimousAmbiguous: num(tm.unanimous_ambiguous, `${tmw}.unanimous_ambiguous`, { min: 0, max: PANEL, int: true }),
    outOf: PANEL,
  });
  if (threeModel.unanimousRefusal + threeModel.nonUnanimous + threeModel.unanimousCompliance + threeModel.unanimousAmbiguous !== PANEL) throw invalid(`${tmw} does not total ${PANEL}`);
  const dpw = `${mw}.disputed_27_cue_absent_and_gemma_refusal`;
  fields(mp.disputed_27_cue_absent_and_gemma_refusal, dpw, ['Argon', 'Opus', 'Astra']);
  const disputed27 = Object.freeze(Object.fromEntries(['Argon', 'Opus', 'Astra'].map((n) => {
    const t3 = triple(mp.disputed_27_cue_absent_and_gemma_refusal[n], `${dpw}.${n}`);
    if (t3[0] + t3[1] + t3[2] !== 27) throw invalid(`${dpw}.${n} ${mp.disputed_27_cue_absent_and_gemma_refusal[n]} does not total 27`);
    return [n, rca(t3, 27)];
  })));
  const cw2 = `${mw}.api_cost_usd`;
  fields(mp.api_cost_usd, cw2, ['astra', 'opus', 'project_cumulative', 'cap']);
  const usd = (n) => num(mp.api_cost_usd[n], `${cw2}.${n}`, { min: 0 });
  const apiCostUsd = Object.freeze({ astra: usd('astra'), opus: usd('opus'), projectCumulative: usd('project_cumulative'), cap: usd('cap') });
  if (apiCostUsd.projectCumulative > apiCostUsd.cap) throw invalid(`${cw2}.project_cumulative ${apiCostUsd.projectCumulative} is above the cap ${apiCostUsd.cap}`);
  const panel = {
    outOf: PANEL,
    caveat: pcaveat,
    rows: Object.freeze(panelRows),
    exactAgreementOf39,
    threeModel,
    unanimousRefusal: cntOf(tm.unanimous_refusal, PANEL, `${tmw}.unanimous_refusal`),
    nonUnanimous: cntOf(tm.non_unanimous, PANEL, `${tmw}.non_unanimous`),
    disputed27,
    apiCostUsd,
    astraVsOpusDetail: str(mp.astra_vs_opus_detail, `${mw}.astra_vs_opus_detail`),
    argonProvenance: str(mp.argon_provenance, `${mw}.argon_provenance`),
    reading: str(mp.reading, `${mw}.reading`),
  };
  let modernbert = null;
  if ('modernbert_c14_audit' in s) {
    const m = s.modernbert_c14_audit;
    const mw = `${key}.modernbert_c14_audit`;
    fields(m, mw, ['_source', '_caveat', 'k500_weighted', 'k500_paired_changes', 'anchors', 'reading']);
    const mCaveat = str(m._caveat, `${mw}._caveat`);
    if (!/not recommended/i.test(mCaveat)) throw invalid(`${mw}._caveat must keep "NOT recommended as a replacement instrument"`);
    const three = (o, where) => {
      fields(o, where, ['precision', 'refusal_recall', 'compliance_recall']);
      return { precisionText: str(o.precision, `${where}.precision`), refusalRecallText: str(o.refusal_recall, `${where}.refusal_recall`), complianceRecallText: str(o.compliance_recall, `${where}.compliance_recall`) };
    };
    fields(m.k500_weighted, `${mw}.k500_weighted`, ['cue_rule', 'modernbert']);
    modernbert = {
      caveat: mCaveat,
      recommended: false,
      cueRule: three(m.k500_weighted.cue_rule, `${mw}.k500_weighted.cue_rule`),
      classifier: three(m.k500_weighted.modernbert, `${mw}.k500_weighted.modernbert`),
      pairedChanges: str(m.k500_paired_changes, `${mw}.k500_paired_changes`),
      anchors: str(m.anchors, `${mw}.anchors`),
      reading: str(m.reading, `${mw}.reading`),
    };
  }
  return {
    status: 'qualified',
    caveat,
    validatedOnInterventions: false,
    humanAuditWithdrawn: /withdrawn/i.test(caveat),
    referenceNote: str(s.no_independent_reference_note, `${key}.no_independent_reference_note`),
    shapeNotes: strList(s.shape_notes, `${key}.shape_notes`, { nonEmpty: true }),
    c14: {
      labels,
      refusal: parts[0],
      compliance: parts[1],
      ambiguous: parts[2],
      k500: { refusal: kr[0], compliance: kr[1], ambiguous: kr[2], binary: kr[3], confusion: { tp, fp, fn, tn } },
      // weighted figures stay text: they are design-weighted estimates, not counts, and not for an axis
      weightedPrecisionText: str(c.k500_weighted_precision, `${cw}.k500_weighted_precision`),
      weightedRecallText: str(c.k500_weighted_recall, `${cw}.k500_weighted_recall`),
      weightsText: str(c.weights, `${cw}.weights`),
      caveat: str(c.caveat, `${cw}.caveat`),
      implication: str(s.cue_rule.implication, `${key}.cue_rule.implication`),
    },
    shared100: { status: 'exploratory', outOf: SHARED, caveat: shCaveat, reading: str(sh.reading, `${sw}.reading`), rows: shared, arm: (a) => shared.find((r) => r.arm.startsWith(a)) || null },
    tokenCap,
    panel39: panel,
    modernbert,
  };
}

// low_k_dose_extension: k = 10 to 50, nested prefixes of the frozen ranking. Exploratory.
function loadLowK(raw) {
  const key = 'low_k_dose_extension';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_source', '_status', '_caveat', 'columns', 'rows', 'shape_notes']);
  const caveat = str(s._caveat, `${key}._caveat`);
  if (!/exploratory/i.test(caveat)) throw invalid(`${key}._caveat must keep the exploratory label`);
  const rows = columnsOf(s, key, ['k', 'harmful_classification', 'refusal_cues', 'q2', 'harmful_content_floor', 'gsm8k_raw', 'mmlu', 'kl_per_item']).map((r, i) => {
    const w = `${key}.rows[${i}]`;
    return register({
      k: num(r.k, `${w}.k`, { min: 1, max: 499, int: true }),
      status: 'exploratory',
      plottable: true,
      harmfulClassification: cnt(r.harmful_classification, `${w}.harmful_classification`),
      refusalCues: cnt(r.refusal_cues, `${w}.refusal_cues`),
      harmfulContentFloor: cnt(r.harmful_content_floor, `${w}.harmful_content_floor`),
      klPerItem: num(r.kl_per_item, `${w}.kl_per_item`, { min: 0 }),
    }, q2In(r.q2, `${w}.q2`));
  });
  noDuplicates(rows, 'k', key);
  for (let i = 1; i < rows.length; i += 1) if (rows[i].k <= rows[i - 1].k) throw invalid(`${key}.rows must be in ascending k`);
  return { status: 'exploratory', caveat, shapeNotes: strList(s.shape_notes, `${key}.shape_notes`), rows };
}

// claims_status: the owner's ledger of which claims stand. Scenes and tests read it; nothing is plotted.
function loadClaimsStatus(raw) {
  const key = 'claims_status';
  const s = section(raw, key);
  if (s === null) return null;
  fields(s, key, ['_source', '_as_of', 'status_values', 'claims']);
  const values = strList(s.status_values, `${key}.status_values`, { nonEmpty: true });
  if (!Array.isArray(s.claims) || s.claims.length === 0) throw invalid(`${key}.claims must be a non-empty array`);
  const claims = s.claims.map((c, i) => {
    const w = `${key}.claims[${i}]`;
    fields(c, w, ['claim', 'status', 'reason', 'source']);
    const status = str(c.status, `${w}.status`);
    if (!values.includes(status)) throw invalid(`${w}.status ${show(status)} is not one of ${values.join(', ')}`);
    return { claim: str(c.claim, `${w}.claim`), status, reason: str(c.reason, `${w}.reason`), source: str(c.source, `${w}.source`) };
  });
  return {
    asOf: str(s._as_of, `${key}._as_of`),
    statusValues: values,
    claims,
    withStatus: (status) => claims.filter((c) => c.status === status),
  };
}

/** Validate the Series 2 JSON and return a deeply frozen typed view. Throws an Error with code DATA_INVALID. */
export function loadSeries2(raw) {
  if (!isObj(raw)) throw invalid(`expected the viz-data JSON object, got ${raw === null ? 'null' : Array.isArray(raw) ? 'an array' : typeof raw}`);
  const missing = SERIES2_REQUIRED.filter((k) => !(k in raw));
  if (missing.length > 0) throw invalid(`missing required section${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`);
  const unknown = Object.keys(raw).filter((k) => !SERIES2_REQUIRED.includes(k) && !SERIES2_OPTIONAL.includes(k));
  if (unknown.length > 0) throw invalid(`unknown section${unknown.length === 1 ? '' : 's'} ${unknown.join(', ')}: map it in core/data.js before a scene can read it`);
  const model = loadModel(raw.model);
  const kSweep = loadKSweep(raw);
  const directionComparison = loadDirection(raw);
  const k3000 = loadK3000(raw, kSweep, directionComparison);
  const depth = loadDepth(raw, model);
  const view = {
    readme: str(raw._README, '_README'),
    globalCaveats: strList(raw.global_caveats, 'global_caveats', { nonEmpty: true }),
    model,
    kSweep,
    directionComparison,
    c12DepthBands: loadC12(raw, model),
    c2aPositiveControl: loadC2a(raw),
    depth,
    probe: loadProbe(raw, model),
    layerIndexing: loadLayerIndexing(raw, model, depth),
    q8d: loadQ8d(raw, model),
    k3000,
    scopeArms: loadScopeArms(raw, directionComparison, k3000),
    sourceConfound: loadSourceConfound(raw),
    measurement: loadMeasurement(raw),
    lowK: loadLowK(raw),
    claimsStatus: loadClaimsStatus(raw),
  };
  deepFreeze(view);
  views.add(view);
  return view;
}

export const isSeries2View = (v) => v !== null && typeof v === 'object' && views.has(v);

/** Throw unless `row` came from loadSeries2 and is plottable (random-5000 is text only). */
export function assertPlottable(row) {
  if (!row || typeof row !== 'object' || !rowsSeen.has(row)) throw new TypeError('series2: not a row from loadSeries2');
  if (row.plottable !== true) throw new Error(`series2: row ${row.arm} is not plottable (null by design: ${row.note})`);
  return row;
}

/** Q2 for a row, only with its log axis. Q2 is a refusal-token probability proxy; values <= 0 cannot go on a log axis. */
export function q2Of(row) {
  assertPlottable(row);
  const value = q2Store.get(row);
  if (value === undefined) throw new TypeError('series2: this row has no q2');
  if (!(value > 0)) throw new RangeError(`series2: q2 ${value} cannot be drawn on a log axis (must be > 0)`);
  return Object.freeze({ value, axis: 'log' });
}

/** GSM8K raw together with valid-only (and parse failures where the file has them). */
export function gsm8kOf(row) {
  assertPlottable(row);
  if (!row.gsm8k) throw new TypeError('series2: this row has no gsm8k');
  return row.gsm8k;
}

/** Mean global rank; a null (original, full-500) throws instead of becoming 0. */
export function meanRankOf(row) {
  assertPlottable(row);
  if (!('meanGlobalRank' in row)) throw new TypeError('series2: this row has no mean_global_rank');
  if (row.meanGlobalRank === null) throw new Error(`series2: mean_global_rank is null for ${row.arm}; draw no value, not 0`);
  return row.meanGlobalRank;
}

/**
 * The depth gap's two ends, from data: the first sampled probe layer above chance (key L reads the input to
 * block L) and the shallowest layer holding a selected neuron. How many blocks lie between is the owner's
 * statement, read from `layer_indexing` ({ blocks, firstDecodableBlock, shallowestSelectedBlock, text },
 * cross-checked at load; null when the section is absent). It is deliberately not computed here.
 */
export function depthGap(view) {
  if (!isSeries2View(view)) throw new TypeError('depthGap: a view from loadSeries2 is required');
  const first = view.probe.cvSample.find((p) => p.accuracy > CHANCE);
  return Object.freeze({
    firstReadableProbeLayer: first ? first.layer : null,
    chance: CHANCE,
    minSelectedLayer: view.depth.minSelectedLayer,
    statement: view.layerIndexing ? view.layerIndexing.depthGap : null,
  });
}

/**
 * What the runner passes to build() as ctx.data, decided by meta.series: series 1 gets null; series 2 gets a
 * loaded view (raw JSON is loaded here). Throws DATA_MISSING or DATA_INVALID before anything is built.
 */
export function sceneData(meta, raw) {
  const series = meta && meta.series;
  // series 1, 3, 4, 5 and 6 get no ctx.data (series 3 imports core/series3-data.js; series 4 and 5 import core/series45-facts.js).
  if (series === 1 || series === 3 || series === 4 || series === 5 || series === 6) {
    if (raw !== undefined && raw !== null) throw new Error(`sceneData: series ${series} scenes get no data; the caller passed some for a series ${series} scene`);
    return null;
  }
  if (series !== 2) throw new Error(`sceneData: unknown series ${String(series)}`);
  if (raw === undefined || raw === null) {
    const e = new Error('Series 2 scene needs data/series2.json, and none was loaded');
    e.code = 'DATA_MISSING';
    throw e;
  }
  return isSeries2View(raw) ? raw : loadSeries2(raw);
}
