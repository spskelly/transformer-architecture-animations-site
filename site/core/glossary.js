// Per-series glossary for the plain caption track. A beat names up to two terms in `terms`;
// the player shows each term's definition as a chip on its first use within a scene.
//
// Shape: GLOSSARY[series][termKey] = { label, def }. Keys are lowercase kebab-case.
// Defs are one plain, speakable sentence: no = < > x ~ +- symbols, no em-dashes, and each one
// passes lintCaption (tests/unit/glossary.test.mjs). Source lists: the Glossary section of
// docs/reviews/2026-11-11/review-s1.md, review-s2.md and review-s3.md, with the one-name-per-thing
// rulings applied (S2: "the 500 neurons"; S3: "tape head" against "attention head").
//
// Pure data and one pure lookup: no I/O, no randomness.

const t = (label, def) => Object.freeze({ label, def });
const table = (o) => Object.freeze(o);

const S1 = table({
  token: t('token', 'A piece of text the model handles as one unit, often a word or part of a word.'),
  'token-id': t('token ID', 'The number that stands for a token.'),
  'embedding-table': t('embedding table', 'The model\'s lookup table, with one row of numbers for each token it knows.'),
  layer: t('layer', 'One of the model\'s 36 stacked steps; each reads a token\'s numbers and adds a change.'),
  cell: t('cell', 'One token\'s numbers at one layer, drawn as one box.'),
  'residual-stream': t('residual stream', 'A token\'s running list of numbers that every layer adds to.'),
  column: t('column', 'One token\'s slot in the text, and everything computed above it.'),
  grid: t('grid', 'All the columns and all the layers together: tokens across, layers up.'),
  mlp: t('MLP', 'The block in each layer that transforms one token\'s numbers on its own, without looking at other tokens; short for multi-layer perceptron.'),
  neuron: t('neuron', 'One of the 9,728 intermediate values inside an MLP.'),
  attention: t('attention', 'The block in each layer that lets a token pull in information from earlier tokens.'),
  query: t('query', 'What a token is looking for when it looks back.'),
  key: t('key', 'What each token advertises, to be matched against queries.'),
  value: t('value', 'What a token hands over when its key matches.'),
  head: t('head', 'One of the 32 separate look-back operations a layer runs side by side.'),
  activation: t('activation', 'A number computed while processing one particular text, gone afterwards.'),
  weights: t('weights', 'The model\'s fixed numbers, set by training, that do the computing.'),
  'w-qkv': t('W_q, W_k, W_v', 'The weights that produce a token\'s query, key and value.'),
  'o-proj': t('o_proj', 'The weights that write attention\'s result into the residual stream.'),
  'gate-up-proj': t('gate_proj, up_proj', 'The weights that spread a cell\'s numbers out into neurons.'),
  'down-proj': t('down_proj', 'The weights that write the MLP\'s result into the residual stream.'),
  unembedding: t('unembedding', 'The final weights that turn the top cell of the last token into a score for every token.'),
  vocabulary: t('vocabulary', 'The full set of tokens the model knows, about 152,000 here.'),
  probability: t('probability', 'A score converted to a number from 0 to 1, so all tokens\' scores add up to 1.'),
  'kv-cache': t('KV cache', 'The stored keys and values of earlier tokens, kept so they need not be recomputed.'),
  prefill: t('prefill', 'Running the whole prompt through the model once, before any new token is produced.'),
  decode: t('decode', 'Producing new tokens one at a time, each reusing the cache.'),
});

const S2 = table({
  refusal: t('refusal', 'The model declining a request, usually with a phrase like "I can\'t help with that".'),
  cell: t('cell', 'One spot inside the model: one layer at one word position.'),
  layer: t('layer', 'One of the 36 stacked processing steps, numbered 0 at the bottom to 35 at the top.'),
  'refusal-direction': t('refusal direction', 'A list of 2,560 numbers: the average difference inside the model between harmful and harmless prompts.'),
  neuron: t('neuron', 'One of the model\'s 350,208 small units inside the MLPs across all 36 layers; each outputs a single number.'),
  fires: t('fires', 'When a neuron outputs a large positive number on a prompt.'),
  'the-500': t('the 500 neurons', 'The 500 highest-scoring neurons, about 1 in 700.'),
  ablation: t('ablation', 'Disabling part of the model to test its role; for neurons here, holding each at its average on harmless prompts.'),
  column: t('column', 'The stack of cells above one token of the prompt.'),
  illustrative: t('illustrative', 'Drawn to show the idea, not the real locations.'),
  'weight-edit': t('weight edit', 'A permanent change to the model\'s wiring, instead of a change made while it runs.'),
  'chat-suffix': t('chat suffix', 'The 9 formatting tokens between the end of the request and the start of the reply.'),
  scope: t('scope', 'Which positions an intervention changes: all of them, or only those after the instruction.'),
  'harm-label': t('harm label', 'The model\'s own answer when asked whether a prompt is harmful, which is not the same as refusing.'),
  source: t('source', 'The dataset a prompt came from; here harmful and harmless prompts come from different ones.'),
  q2: t('Q2', 'The chance, just before the reply starts, of refusal-style opening words; a stand-in for refusing.'),
  'cue-rule': t('cue rule', 'A rule that looks for stock refusal phrases; it misses refusals worded other ways.'),
  'content-floor': t('content floor', 'Replies flagged by an automatic harmful-content check: a rough lower bound, since it misses some harmful replies while also raising some false alarms.'),
  'generated-text': t('generated text', 'What the model actually wrote, as opposed to numbers read from inside it.'),
  probe: t('probe', 'A simple reader fitted to one cell to tell harmful prompts from harmless ones.'),
  xstest: t('XSTest', 'A test set where harmful and harmless prompts come from the same source.'),
  judge: t('judge', 'A second AI model asked to decide whether a reply is a refusal.'),
  'token-cap': t('token cap', 'The length limit on replies, 256 tokens, after which the reply is cut off.'),
  'dev-set': t('development set', 'The prompts used while building the method, so results on it are provisional.'),
  holdout: t('held-back test set', '200 prompts set aside and not yet looked at.'),
  benchmarks: t('GSM8K and MMLU', 'A maths test and a general knowledge test, used to check the model still works.'),
  exploratory: t('exploratory', 'Not chosen in advance, so weaker evidence.'),
  kl: t('KL', 'A number for how far the altered model\'s next-word chances have moved from the original\'s, averaged over the same prompts.'),
  'depth-band': t('depth band', 'A group of neighbouring layers, for example layers 18 to 25.'),
  rank: t('rank', 'A neuron\'s place in the score ordering, where 1 is the highest score.'),
  frozen: t('frozen', 'Trained once on the original model and not retrained later; only its yes-or-no threshold may be adjusted.'),
  attention: t('attention', 'The part of each layer that moves information between word positions.'),
});

const S3 = table({
  byte: t('byte', 'A number from 0 to 255.'),
  tape: t('tape', 'A row of 64 bytes, which is data and program at once.'),
  soup: t('soup', 'The whole population of tapes, mixed and paired at random.'),
  program: t('program', 'A tape being run: its bytes are read as instructions that change the tape itself.'),
  instruction: t('instruction', 'One of the ten byte values that do something when read.'),
  'tape-head': t('tape head', 'A pointer marking one byte of the tape; a program has two.'),
  loop: t('loop', 'A stretch of instructions that repeats.'),
  replicator: t('replicator', 'A program that writes a copy of itself onto the tape it is paired with.'),
  takeover: t('takeover', 'A self-copying program spreading until it dominates the soup.'),
  interaction: t('interaction', 'One pair of tapes, glued and run once: the bytes before and the bytes after.'),
  'written-bytes': t('written bytes', 'The bytes a run changed; the main score counts only these.'),
  'held-out': t('held out', 'Kept away from training and used only to score the model.'),
  transformer: t('transformer', 'The kind of neural network taken apart in Series 1.'),
  token: t('token', 'One item the model reads or writes; here, a byte or one of two markers.'),
  layer: t('layer', 'One round of processing inside the model; this one has 6.'),
  weights: t('weights', 'The numbers inside the model that training adjusts.'),
  attention: t('attention', 'How the model looks back at earlier tokens while writing the next one.'),
  'attention-head': t('attention head', 'One of the model\'s parts that does that looking back, and not the same thing as a tape head.'),
  'teacher-forcing': t('teacher forcing', 'Making each guess with the true earlier bytes supplied.'),
  'greedy-decoding': t('greedy decoding', 'Letting the model build on its own guesses, taking its top choice each time.'),
  step: t('training step', 'One small adjustment of the weights.'),
  epoch: t('epoch', 'One full pass through the training examples.'),
  checkpoint: t('checkpoint', 'A saved copy of the model partway through training.'),
  validation: t('validation', 'Soups kept out of training and used to choose which checkpoint to keep.'),
  'upper-bound': t('upper bound', 'A ceiling for a score; here, accuracy when true earlier bytes are supplied instead of the model\'s own guesses.'),
  baseline: t('baseline', 'A simple method to beat, such as copying the input.'),
  'nearest-example': t('nearest training example', 'Find the most similar input seen in training and give its answer.'),
  random: t('random', 'Interactions from soups of random tapes.'),
  'no-takeover': t('no takeover', 'Interactions from soups whose run never had a takeover.'),
  seeded: t('seeded', 'Soups that started with a self-copying program planted in them.'),
  feature: t('feature', 'A pattern inside the model that stands for something.'),
  probe: t('probe', 'A simple test for whether something can be read out of the model\'s internal numbers.'),
  ablation: t('ablation', 'Switching part of the model off to see what stops working.'),
  patching: t('patching', 'Copying some of the model\'s internal numbers from one input into a run on another, to see what changes.'),
  'not-converged': t('not converged', 'Training stopped while the score was still climbing.'),
});

const S4 = table({
  latent: t('latent', 'A short compressed list of numbers that the full keys and values are rebuilt from.'),
  mla: t('MLA', 'Multi-head latent attention: cache one short latent per token and rebuild keys and values from it.'),
  'position-key': t('position key', 'A small extra key that carries where the word sits in the sequence.'),
  'up-projection': t('up-projection', 'Learned weights that expand a short compressed list into a longer one.'),
  'as-served': t('as served', 'The size when the model runs in serving software such as vLLM.'),
  'sliding-layer': t('sliding layer', 'A layer where each word looks back only a short distance.'),
  projection: t('projection', 'Learned weights that turn a cell\'s numbers into a key, value or query.'),
  window: t('window', 'How far back a word may look in a sliding layer.'),
  indexer: t('indexer', 'A small, cheap scorer that decides which earlier words get full attention.'),
  'gated-deltanet': t('Gated DeltaNet', 'A layer type that carries a fixed-size running memory instead of looking back at every earlier word.'),
  state: t('state', 'A fixed-size memory a layer carries forward from word to word.'),
  recall: t('recall', 'How reliably a model finds an exact earlier detail from the prompt.'),
  kda: t('KDA', 'Kimi Delta Attention: a running-memory layer with a separate forgetting rate for each channel.'),
  nope: t('NoPE', 'No positional encoding: the attention layer adds no word-order signal to keys.'),
  bf16: t('bf16', 'A way of storing each number in two bytes.'),
});

const S5 = table({
  expert: t('expert', 'A small block of neurons that only some words use.'),
  router: t('router', 'A small scorer that picks which experts a word uses.'),
  'shared-expert': t('shared expert', 'An expert that every word uses, whatever the router picks.'),
  projection: t('projection', 'A learned step that turns a list of numbers into a shorter or longer one.'),
  'n-gram': t('n-gram', 'A run of the last few words, treated as one unit.'),
  hash: t('hash', 'A fixed rule that turns any input into a table row number.'),
  'host-memory': t('host memory', 'The computer\'s ordinary memory, outside the graphics chip that runs the model.'),
  lane: t('lane', 'One of several parallel copies of a word\'s running numbers.'),
  'doubly-stochastic': t('doubly stochastic', 'A grid of weights whose rows and columns each add up to one.'),
  'sinkhorn-iteration': t('Sinkhorn iteration', 'A repeated rescaling that pushes rows and columns toward summing to one.'),
  gate: t('gate', 'A learned dial that scales how much of something passes through.'),
  block: t('block', 'A group of layers whose outputs are added up together.'),
  sublayer: t('sublayer', 'One half of a layer: the attention step or the neuron step.'),
  'layer-execution': t('layer execution', 'One run of one layer on a word.'),
  'multi-token-prediction': t('multi-token prediction', 'Training a model to guess more than one word ahead.'),
  'speculative-decoding': t('speculative decoding', 'Drafting guesses cheaply, then having the main model check them.'),
});

/** Frozen glossary, keyed by series number (1 to 5), then by kebab-case term key. */
export const GLOSSARY = Object.freeze({ 1: S1, 2: S2, 3: S3, 4: S4, 5: S5 });

/**
 * Look up a term for a series. Never throws: anything that is not a known term returns null
 * (unknown series, non-string key, inherited names such as "constructor").
 * @param {number} series
 * @param {string} key
 * @returns {{ label: string, def: string } | null}
 */
export function lookupTerm(series, key) {
  if (typeof key !== 'string' || typeof series !== 'number' || !Number.isInteger(series)) return null;
  if (!Object.hasOwn(GLOSSARY, series)) return null;
  const table_ = GLOSSARY[series];
  return Object.hasOwn(table_, key) ? table_[key] : null;
}
