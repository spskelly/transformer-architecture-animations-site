// Verified primary-source facts for Series 4 (across) and Series 5 (up).
// Source of truth: docs/storyboards/series45-facts.md (fifth pass, 2026-12-03).
// Every number here comes from rows tagged series1, code, config-raw, paper-full, derived, or standard.
// Rows tagged secondary or unverified are deliberately omitted.
// Pure frozen data: no I/O, no DOM, no randomness.

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

export const SERIES45_FACTS = deepFreeze({
  // F1: Qwen3-4B baseline (Series 1)
  qwen3_4b: {
    name: 'Qwen3-4B',
    layers: 36,
    hiddenSize: 2560,
    mlpNeuronsPerLayer: 9728,
    mlpNeuronsTotal: 350208,
    queryHeads: 32,
    kvHeads: 8,
    headDim: 128,
    kvNumbersPerLayerPerTok: 2048,        // F1.5: 8 * 128 * 2
    kvNumbersUnsharedPerLayerPerTok: 8192, // F1.5: 32 * 128 * 2
    kvKbPerTok: 144,                       // F1.4: 2048 * 36 * 2 / 1024
    kvGbAt100k: 14.7,                      // F1.4: 144 * 1024 * 100000 / 1e9 = 14.7456
    kvKbUnsharedPerTok: 576,               // F1.4
    kvGbUnsharedAt100k: 59,                // F1.4
    attnOpsPerHeadPerLayerAt100k: 5e9,     // F1.6
    paramsB: 4,                            // F16.8 (rounded)
  },

  // F2: Multi-head latent attention (DeepSeek-V3, 2024)
  deepseek_v3: {
    name: 'DeepSeek-V3',
    year: 2024,
    layers: 61,
    denseLayers: 3,
    attentionHeads: 128,
    kvLoraRank: 512,
    qkRopeHeadDim: 64,
    qkNopeHeadDim: 128,
    vHeadDim: 128,
    mlaNumbersPerLayerPerTok: 576,         // F2.3: 512 + 64
    fullKvNumbersPerLayerPerTok: 40960,    // F2.4: 128 * (128 + 64 + 128)
    mlaCompressionRatio: 40960 / 576,      // F2.4: ~71.1x
    kvKbPerTokDesigned: 68.625,            // F2.5: 576 * 61 * 2 / 1024 (printed 69 KB)
    kvKbPerTokDisplay: 69,
    kvGbAt100kDesigned: 7.03,              // F2.5: printed 7.0 GB
    kvGbAt100kDisplay: 7.0,
    paramsB: 671,                          // F2.6 (main model; 685B includes MTP)
    activeParamsB: 37,                     // F2.6
  },

  // F3 & F15: Gemma 4 (2026) and Gemma 3 ratio
  gemma4_e4b: {
    name: 'Gemma 4 E4B',
    year: 2026,
    layers: 42,
    slidingRatio: 5,                       // F15.1, F15.8: 5 sliding then 1 full
    fullRatio: 1,
    windowTokens: 512,                     // F15.8
    cacheProducingLayers: 24,              // F15.2: layers 1..24
    kvSharedLayers: 18,                    // F15.2: last 18 layers have no K/V projections
    slidingProducerLayer: 23,              // F15.2 (1-based)
    slidingConsumerCount: 15,              // F15.2: 25-29, 31-35, 37-41
    fullProducerLayer: 24,                 // F15.2 (1-based)
    fullConsumerLayers: [30, 36, 42],      // F15.2 (1-based)
    pleParamsM: 2820,                      // F15.4
    effectiveParamsB: 4.5,                 // F15.4
    totalParamsB: 8,                       // F15.4
  },

  gemma4_drafter: {
    name: 'Gemma 4',
    year: 2026,
    layers: 4,                             // F15.7 (3 local, 1 global)
    minParamsM: 76,                        // F15.7 (E2B)
    maxParamsM: 500,                       // F15.7 (31B)
  },

  gemma4_31b: {
    name: 'Gemma 4 31B',
    year: 2026,
    layers: 60,
    slidingLayers: 50,                     // F15.1, F15.8
    fullLayers: 10,                        // F15.1, F15.8
    windowTokens: 1024,                    // F15.8
    fullKvHeads: 4,                        // F15.3
    fullHeadDim: 512,                      // F15.3
    fullKvKbPerTok: 80.0,                  // F15.10: 10 * 4 * 512 * 2 * 2 / 1024
    slidingKvKbPerTokCapped: 800.0,        // F15.10: capped by 1,024 window (only inside window)
  },

  // F4: DeepSeek-V3.2 (2025) & DeepSeek-V4 (2026)
  deepseek_v32: {
    name: 'DeepSeek-V3.2',
    year: 2025,
    indexTopK: 2048,                       // F4.2
    indexHeads: 64,                        // F4.2
    indexKeyDim: 128,                      // F4.2, F4.7
    pctAt100k: 2.048,                      // F4.4: ~2%
  },

  deepseek_v4: {
    name: 'DeepSeek-V4',
    year: 2026,
    sharedKvHeads: 1,                      // F4.9: single list read as K and V
    sharedKvDim: 512,                      // F4.9
    hcStreams: 4,                          // F7.3
    hcSinkhornIters: 20,                   // F7.3
  },

  // F16: Qwen3.8-27B (2026, dense 3:1 Gated DeltaNet hybrid)
  qwen38_27b: {
    name: 'Qwen3.8-27B',
    year: 2026,
    layers: 64,                            // F16.1
    hiddenSize: 5120,                      // F16.1
    linearLayers: 48,                      // F16.1: Gated DeltaNet
    attentionLayers: 16,                   // F16.1: every 4th (4, 8, ..., 64)
    ratioLinearToAttn: 3,                  // F16.1: 3:1
    attnQueryHeads: 24,                    // F16.2
    attnKvHeads: 4,                        // F16.2
    attnHeadDim: 256,                      // F16.2
    kvNumbersPerAttnLayerPerTok: 2048,     // F16.3: 4 * 256 * 2
    kvKbPerTok: 64,                        // F16.3: 16 * 2048 * 2 / 1024
    kvGbAt100k: 6.55,                      // F16.3: printed 6.6 GB
    kvGbAt100kDisplay: 6.6,
    allAttnKvKbPerTok: 256,                // F16.3
    allAttnKvGbAt100k: 26.2,               // F16.3
    stateValueHeads: 48,                   // F16.2, F10.19
    stateKeyDim: 128,                      // F16.2
    stateValDim: 128,                      // F16.2
    stateNumbersPerLayer: 786432,          // F16.4: 48 * 128 * 128
    stateNumbersTotal: 37748736,           // F16.4: 786432 * 48 (~37.7M)
    paramsB: 27,                           // F16.8 (rounded; ~7x Qwen3-4B)
    cacheRatioVsQwen3_4b: 6.55 / 14.7456,  // F16.5: 0.44
  },

  // F10: Qwen3.8-Flash-Next (August 2026)
  qwen38_flash_next: {
    name: 'Qwen3.8-Flash-Next',
    year: 2026,
    layers: 48,                            // F10.2
    hiddenSize: 2560,                      // F10.2
    linearLayers: 36,                      // F10.2
    attentionLayers: 12,                   // F10.2 (all QSA)
    qsaBlockSize: 4,                       // F10.5
    qsaBlockTopK: 512,                     // F10.5
    qsaTokenBudget: 2048,                  // F10.5
    kvKbPerTok: 24,                        // F10.14: 12 * 2 * 256 * 2 * 2 / 1024
    kvGbAt100k: 2.46,                      // F10.14
    indexerKbPerTokBf16Ref: 3.0,           // F10.22 (transformers reference)
    indexerKbPerTokBf16Vllm: 0.75,         // F10.22 (vLLM compressed)
    numExperts: 512,                       // F10.7
    routedExpertsPerTok: 10,               // F10.7
    sharedExperts: 1,                      // F10.7
    expertIntermediate: 640,               // F10.7
    expertNeuronsPerLayer: 328320,         // F10.16: 512 * 640 + 640
    activeNeuronsPerLayer: 7040,           // F10.16: 10 * 640 + 640
    activeNeuronPct: (7040 / 328320) * 100,// F10.16: ~2.14%
    paramsB: 125,                          // F10.8
    activeParamsB: 6,                      // F10.8
    ngramParamsB: 51,                      // F10.8
    ngramLayer1Based: 2,                   // F10.20
    hcStreams: 4,                          // F10.9
    hcLowrank: 320,                        // F10.9
  },

  // F11: Kimi K3 (2026) & Kimi K3.1 Pro (2026)
  kimi_k3: {
    name: 'Kimi K3',
    proName: 'Kimi K3.1 Pro',
    year: 2026,
    layers: 93,                            // F11.1, F11.2
    kdaLayers: 69,                         // F11.2
    attentionLayers: 24,                   // F11.2 (MLA in K3, DSA in K3.1 Pro)
    mlaNumbersPerLayerPerTok: 576,         // F11.11, F11.14
    mlaKbPerTokServed: 27.0,               // F11.11: 576 * 2 * 24 / 1024
    mlaGbAt100kServed: 2.8,                // F11.11: 2.7648 GB
    dsaTopK: 2048,                         // F11.9
    dsaIndexerKeyDim: 128,                 // F11.20
    dsaIndexerKbPerTokBf16: 6.0,           // F11.12: 128 * 2 * 24 / 1024
    dsaIndexerKbPerTokVllmFp8: 3.09,       // F11.12: 132 * 24 / 1024
    proTotalKbPerTokBf16: 33.0,            // F11.12: 27.0 + 6.0
    proTotalKbPerTokVllmFp8: 30.1,         // F11.12: 27.0 + 3.09
    paramsT: 2.8,                          // F11.1 (model card)
    activeParamsB: 104,                    // F11.1
    hiddenSize: 7168,                      // F11.1
    latentMoeDim: 3584,                    // F11.5
    expertIntermediate: 3072,              // F11.5
    numExperts: 896,                       // F11.5
    routedExpertsPerTok: 16,               // F11.5
    routedShareInv: 56,                    // F11.10: 896 / 16 = 56
    sharedExperts: 2,                      // F11.5
    attnResBlockSize: 12,                  // F11.16
    attnResMaxSources: 9,                  // F11.16
    attnResQueries: 187,                   // F11.17: 93 * 2 + 1
    attnResTrainOverheadMaxPct: 4,         // F12.4
    attnResInferLatencyMaxPct: 2,          // F12.4
  },

  // F13: Nemotron 3 Super (LatentMoE 4x compression)
  nemotron3_super: {
    name: 'Nemotron 3 Super',
    hiddenSize: 4096,                      // F13.3, F13.5
    latentDim: 1024,                       // F13.3, F13.5
    compression: 4,                        // F13.3
    numExperts: 512,                       // F13.5
    activeExperts: 22,                     // F13.5
  },

  // F14: SenseNova-Loop-9B (2026)
  sensenova_loop: {
    name: 'SenseNova-Loop-9B',
    year: 2026,
    physicalLayers: 32,                    // F14.1
    loopStart: 4,                          // F14.1 (0-based)
    loopEnd: 28,                           // F14.1 (0-based exclusive -> 1-based 5..28)
    loopCount: 24,                         // F14.1
    executedLayers: 56,                    // F14.1: 4 + 24*2 + 4
    storedParamsB: 9,                      // F14.2
    equivParamsB: 14.6,                    // F14.2 (model card)
    kvExecLayers: 14,                      // F14.7, F14.9
    kvSharedLayers: 8,                     // F14.7, F14.9
    kvKbPerTokExec: 56,                    // F14.9: 14 * 4 KB
    kvKbPerTokShared: 32,                  // F14.9: 8 * 4 KB
    mhcStreams: 2,                         // F14.5
  },
});
