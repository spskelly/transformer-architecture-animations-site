// Modular state-driven 3D Transformer Rig for Series 4, 5, and 6 interactive scenes.
// Reuses core/theme.js, core/grid.js, core/paths.js, and core/timeline.js so every
// structural representation stays visually consistent with Series 1-3 while decoupling
// visual state from burned-in subtitles and supporting Explore, Watch, and Studio modes.

import * as THREE from '../vendor/three/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { getTheme, createMaterials, bloomEnabled } from './theme.js';
import { createGrid, CELL } from './grid.js';
import { arcPoints } from './paths.js';
import { clamp, lerp, easeIO, seededRng } from './timeline.js';

export const TOKENS = Object.freeze(['The', 'cat', 'sat', 'on', 'the', 'mat', '.']);

const ROW_SETS = Object.freeze({
  '32': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '32'],
  '36': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '36'],
  '42': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '42'],
  '48': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '48'],
  '60': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '60'],
  '64': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '64'],
  '93': ['emb', '1', '2', '3', '4', '5', '6', '7', '8', '9', '...', '93'],
  hidden: ['', '', '', '', '', '', '', '', '', '', '', ''],
});

export const DEFAULT_STATE = Object.freeze({
  camPos: [-6, 1.5, 27],
  camTarget: [0, 0.2, 0],
  gridOpacity: 1,
  gridDim: 0,
  focusRow: -1,            // 0..11 or -1 for none
  focusCol: -1,            // 0..6 or -1 for none
  focusQueryCol: -1,       // -1 (all cols) or 0..6 (single query col)
  dualQuery: 0,            // 0..1: compare cols 4 & 6 choosing different sparse sets
  rowSet: '36',            // '36' | '42' | '48' | '60' | '64' | '93' | 'hidden'
  rowPattern: 'uniform',   // 'uniform' | 'gemma-5-1' | 'hybrid-3-1'

  // Attention & Indexer (Series 4)
  attentionOpacity: 0,
  attentionMode: 'dense',  // 'dense' | 'sliding' | 'sparse' | 'sparse-blocks' | 'linear'
  attentionRow: 7,
  windowSize: 2,
  indexerFan: 0,           // 0..1: thin scan fan + score ticks above every earlier column
  indexerBlocks: 0,        // 0..1: group columns into 4-token blocks (QSA)
  indexerCacheStrip: 0,    // 0..1: thin muted 128-dim indexer key strip under main cache
  relayPath: 0,            // 0..1: ascending windowed relay ribbon + direct full-row arc
  nopeTicks: 0,            // 0..1: position ticks on key tabs (fading 1 -> 0 for NoPE)

  // KV Cache Stack, MLA, Shared Cache, Single-list K=V (Series 4)
  cacheVisible: 0,         // 0..1: cache stack behind grid
  cacheScale: 1,           // width scale: 4 = unshared MHA ghost, 1 = GQA, 0.28 = MLA
  cacheGhost: 0,           // 0..1: unshared 4x ghost slab
  cachePull: 0,            // 0..1: pulls focusRow slab forward to z = 0.2
  mlaSplit: 0,             // 0..1: splits pulled slab into latent + 64-dim position key
  headRays: 0,             // 0..1: 8 illustrative up-projection rays + ephemeral K/V pairs
  cacheShared: 0,          // 0..1: upper rows drop own slabs and point down to earlier producer strips
  cacheCapped: 0,          // 0..1: sliding rows cap at short 2-slab width, full rows stay full
  kvSingleList: 0,         // 0..1: single stored list read via two arrows as Key and Value (V4)

  // Linear-Attention Running State & KDA (Series 4)
  stateBars: 0,            // 0..1: fixed-thickness running memory bars on linear rows + write pulses
  stateMatrix: 0,          // 0..1: floating 6x6 illustrative state matrix (delta-rule overwrite)
  kdaLanes: 0,             // 0..1: 6 channel lanes fading at distinct per-channel decay rates

  // Series 5 (MoE, LatentMoE, Lookup Memory, Residual Lanes, Depth Arcs, Looped Depth, MTP)
  moeSplit: 0,             // 0..1: splits cells into 16 vertical expert slots + 1 shared slot
  moeActive: 0,            // 0..1: lights seeded routed slots + shared slot
  moeMemoryGhost: 0,       // 0..1: shows all idle expert slots faintly loaded in memory
  moeRouter: 0,            // 0..1: router funnel & score ticks above focus cell
  moeActiveCount: 2,       // 1..4 illustrative lit routed slots (plus shared)
  streamPulse: 0,          // 0..1: vertical residual stream spine + single-pass climb pulse
  latentPinch: 0,          // 0..1: pinches routed expert slots into narrower waist (shared/router stay full)
  latentRatio: 0.5,        // 0.5 for Kimi K3 (2x), 0.25 for Nemotron (4x)
  lookupTable: 0,          // 0..1: external n-gram lookup block left of grid + side arrow into row 2
  lookupSecondary: 0,      // 0..1: smaller secondary lookup table block (Gemma 4 E4B)
  laneSplit: 0,            // 0..1: splits focus column into 4 parallel equal-width residual lanes
  laneMix: 0,              // 0..1: mHC 4x4 mixing ribbons between adjacent rows
  laneGated: 0,            // 0..1: Gated Residual parallel lanes with gate collar & 4 write dials
  depthArcs: 0,            // 0..1: Attention Residuals downward arcs inside one column
  depthBlocks: 0,          // 0..1: 12-layer block brackets and block-sum landing nodes
  loopBand: 0,             // 0..1: looped depth bracket (rows 3..8) + return arrow + 2-pass climb pulse
  mtpLayer: 0,             // 0..1: extra MTP cell above newest column + dimmer draft token
  mtpTraining: 0,          // 0..1: ghost MTP cells above every column (training picture)
  mtpDrafter: 0,           // 0..1: separate 4-layer drafter block right of grid reading cache
});

const lerpArr = (a, b, u) => a.map((v, i) => lerp(v, b[i], u));

/** Smoothly interpolate between two declarative rig states (u in 0..1). */
export function blendState(a, b, rawU) {
  const u = easeIO(clamp(rawU));
  const A = { ...DEFAULT_STATE, ...a };
  const B = { ...DEFAULT_STATE, ...b };
  return {
    camPos: lerpArr(A.camPos, B.camPos, u),
    camTarget: lerpArr(A.camTarget, B.camTarget, u),
    gridOpacity: lerp(A.gridOpacity, B.gridOpacity, u),
    gridDim: lerp(A.gridDim, B.gridDim, u),
    focusRow: u < 0.5 ? A.focusRow : B.focusRow,
    focusCol: u < 0.5 ? A.focusCol : B.focusCol,
    focusQueryCol: u < 0.5 ? A.focusQueryCol : B.focusQueryCol,
    dualQuery: lerp(A.dualQuery, B.dualQuery, u),
    rowSet: u < 0.5 ? A.rowSet : B.rowSet,
    rowPattern: u < 0.5 ? A.rowPattern : B.rowPattern,
    attentionOpacity: lerp(A.attentionOpacity, B.attentionOpacity, u),
    attentionMode: u < 0.5 ? A.attentionMode : B.attentionMode,
    attentionRow: u < 0.5 ? A.attentionRow : B.attentionRow,
    windowSize: lerp(A.windowSize, B.windowSize, u),
    indexerFan: lerp(A.indexerFan, B.indexerFan, u),
    indexerBlocks: lerp(A.indexerBlocks, B.indexerBlocks, u),
    indexerCacheStrip: lerp(A.indexerCacheStrip, B.indexerCacheStrip, u),
    relayPath: lerp(A.relayPath, B.relayPath, u),
    nopeTicks: lerp(A.nopeTicks, B.nopeTicks, u),
    cacheVisible: lerp(A.cacheVisible, B.cacheVisible, u),
    cacheScale: lerp(A.cacheScale, B.cacheScale, u),
    cacheGhost: lerp(A.cacheGhost, B.cacheGhost, u),
    cachePull: lerp(A.cachePull, B.cachePull, u),
    mlaSplit: lerp(A.mlaSplit, B.mlaSplit, u),
    headRays: lerp(A.headRays, B.headRays, u),
    cacheShared: lerp(A.cacheShared, B.cacheShared, u),
    cacheCapped: lerp(A.cacheCapped, B.cacheCapped, u),
    kvSingleList: lerp(A.kvSingleList, B.kvSingleList, u),
    stateBars: lerp(A.stateBars, B.stateBars, u),
    stateMatrix: lerp(A.stateMatrix, B.stateMatrix, u),
    kdaLanes: lerp(A.kdaLanes, B.kdaLanes, u),
    moeSplit: lerp(A.moeSplit, B.moeSplit, u),
    moeActive: lerp(A.moeActive, B.moeActive, u),
    moeMemoryGhost: lerp(A.moeMemoryGhost, B.moeMemoryGhost, u),
    moeRouter: lerp(A.moeRouter, B.moeRouter, u),
    moeActiveCount: Math.round(lerp(A.moeActiveCount, B.moeActiveCount, u)),
    streamPulse: lerp(A.streamPulse, B.streamPulse, u),
    latentPinch: lerp(A.latentPinch, B.latentPinch, u),
    latentRatio: lerp(A.latentRatio, B.latentRatio, u),
    lookupTable: lerp(A.lookupTable, B.lookupTable, u),
    lookupSecondary: lerp(A.lookupSecondary, B.lookupSecondary, u),
    laneSplit: lerp(A.laneSplit, B.laneSplit, u),
    laneMix: lerp(A.laneMix, B.laneMix, u),
    laneGated: lerp(A.laneGated, B.laneGated, u),
    depthArcs: lerp(A.depthArcs, B.depthArcs, u),
    depthBlocks: lerp(A.depthBlocks, B.depthBlocks, u),
    loopBand: lerp(A.loopBand, B.loopBand, u),
    mtpLayer: lerp(A.mtpLayer, B.mtpLayer, u),
    mtpTraining: lerp(A.mtpTraining, B.mtpTraining, u),
    mtpDrafter: lerp(A.mtpDrafter, B.mtpDrafter, u),
  };
}

/** Generate clean external .srt subtitles from a beat list (plain or detail track). */
export function buildSRT(beats, track = 'plain') {
  const fmt = (sec) => {
    const ms = Math.max(0, Math.round(sec * 1000));
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const r = ms % 1000;
    const p2 = (n) => String(n).padStart(2, '0');
    const p3 = (n) => String(n).padStart(3, '0');
    return `${p2(h)}:${p2(m)}:${p2(s)},${p3(r)}`;
  };
  let cursor = 0;
  return beats.map((b, i) => {
    const start = b.t ?? cursor;
    const dur = b.duration ?? 7;
    const end = b.end ?? (start + dur - 0.3);
    cursor = start + dur;
    const raw = (track === 'detail' ? (b.caption || b.detail) : b.plain) || b.plain || b.caption || '';
    return `${i + 1}\n${fmt(start)} --> ${fmt(end)}\n${raw.replace(/<[^>]*>/g, '')}\n`;
  }).join('\n');
}

function makeGlowTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function rowKindOf(pattern, r) {
  if (r === 0) return 'emb';
  if (pattern === 'gemma-5-1') return (r === 6 || r === 11) ? 'full' : 'sliding';
  if (pattern === 'hybrid-3-1') return (r === 4 || r === 8 || r === 11) ? 'full' : 'linear';
  return 'full';
}

/**
 * Mount a modular 3D Transformer Rig into `container`.
 * Clean canvas by default (no burned-in subtitles). Supports dark/light theme switching,
 * interactive orbit drag (when enabled), deterministic `render(state, animT)`, and PNG export.
 */
export function createRig(container, { themeName = 'dark', orbit = false, rowSet = '36' } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);

  let theme = getTheme(themeName);
  let activeRowSet = ROW_SETS[rowSet] ? rowSet : '36';
  let materials = null;
  let composer = null;
  let bloomPass = null;
  let root = null;
  let grid = null;
  let dust = null;
  let glowTex = null;

  // Sub-rigs built per theme
  let attnGroup = null;
  let attnLines = [];
  let attnPackets = [];
  let indexerGroup = null;
  let indexerLines = [];
  let indexerTicks = [];
  let blockBrackets = [];
  let nopeGroup = null;
  let nopeMarkers = [];
  let relayGroup = null;
  let relayRibbonMat = null;
  let relayDirectMat = null;
  let relayDirectPkt = null;
  let relayDirectPts = [];

  let cacheGroup = null;
  let cacheSlabs = [];
  let indexerStripMesh = null;
  let sharePointers = [];
  let pulledSlab = null;
  let posKeyBlock = null;
  let ghostSlab = null;
  let kvSplitGroup = null;
  let kvSplitItems = [];
  let headGroup = null;
  let headRays = [];
  let headGlyphs = [];
  let headKvPairs = [];

  let stateBarGroup = null;
  let stateBars = [];
  let stateMatrixGroup = null;
  let stateMatrixCells = [];
  let kdaGroup = null;
  let kdaLanes = [];

  let moeGroup = null;
  let moeSlotMesh = null;
  let moeSharedMesh = null;
  let moeRouterGroup = null;
  let moeRouterTicks = [];
  let streamGroup = null;
  let streamLineMat = null;
  let streamPulseSprite = null;
  let streamPulseMat = null;
  let streamTicks = [];

  // Series 5 extended sub-rigs
  let latentCollarGroup = null;
  let latentCollars = [];
  let lookupGroup = null;
  let lookupMain = null;
  let lookupSec = null;
  let lookupArrows = [];
  let lookupPulse = null;
  let laneGroup = null;
  let laneLines = [];
  let laneMixRibbons = [];
  let laneGatedDials = [];
  let depthGroup = null;
  let depthArcItems = [];
  let depthBlockNodes = [];
  let loopGroup = null;
  let loopBracketMat = null;
  let loopReturnMat = null;
  let loopReturnPts = [];
  let loopPulse = null;
  let mtpGroup = null;
  let mtpMainCell = null;
  let mtpDraftBlock = null;
  let mtpGhostCells = [];
  let mtpDrafterCells = [];
  let mtpDrafterLines = [];

  const COLS = 7;
  const ROWS = 12;
  const SLOTS = 16;
  const moeSeeds = new Map();
  const rng = seededRng(2026);
  for (let c = 0; c < COLS; c += 1) {
    for (let r = 1; r < ROWS; r += 1) {
      const picks = [];
      while (picks.length < 4) {
        const s = Math.floor(rng() * SLOTS);
        if (!picks.includes(s)) picks.push(s);
      }
      moeSeeds.set(`${c}:${r}`, picks);
    }
  }

  // Deterministic sparse chosen columns for query 6 (cols 1, 2, 6 -> storyboard s4-05) and query 4 (cols 0, 3, 4)
  const SPARSE_Q6 = new Set([1, 2, 6]);
  const SPARSE_Q4 = new Set([0, 3, 4]);
  const INDEXER_SCORES = [0.26, 0.94, 0.88, 0.34, 0.42, 0.22, 0.97];

  // Optional user orbit offset
  let orbitEnabled = orbit;
  let orbitYaw = 0;
  let orbitPitch = 0;
  let orbitZoom = 1;
  let dragging = false;
  let lastPtr = null;

  const onDown = (ev) => {
    if (!orbitEnabled) return;
    dragging = true;
    lastPtr = [ev.clientX, ev.clientY];
    renderer.domElement.setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev) => {
    if (!dragging || !lastPtr) return;
    const dx = ev.clientX - lastPtr[0];
    const dy = ev.clientY - lastPtr[1];
    lastPtr = [ev.clientX, ev.clientY];
    orbitYaw -= dx * 0.006;
    orbitPitch = clamp(orbitPitch + dy * 0.006, -0.7, 0.7);
  };
  const onUp = () => { dragging = false; lastPtr = null; };
  const onWheel = (ev) => {
    if (!orbitEnabled) return;
    ev.preventDefault();
    orbitZoom = clamp(orbitZoom * (1 + Math.sign(ev.deltaY) * 0.08), 0.45, 2.2);
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  function teardownScene() {
    if (grid) { grid.dispose(); grid = null; }
    if (root) {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      scene.remove(root);
      root = null;
    }
    if (glowTex) { glowTex.dispose(); glowTex = null; }
    if (materials) { materials.dispose(); materials = null; }
    attnLines = []; attnPackets = []; indexerLines = []; indexerTicks = []; blockBrackets = [];
    nopeMarkers = []; cacheSlabs = []; sharePointers = []; kvSplitItems = [];
    headRays = []; headGlyphs = []; headKvPairs = []; stateBars = []; stateMatrixCells = [];
    kdaLanes = []; moeRouterTicks = []; streamTicks = [];
    latentCollars = []; lookupArrows = []; laneLines = []; laneMixRibbons = []; laneGatedDials = [];
    depthArcItems = []; depthBlockNodes = []; mtpGhostCells = []; mtpDrafterCells = []; mtpDrafterLines = [];
  }

  function buildScene(nextThemeName, nextRowSet = activeRowSet) {
    teardownScene();
    theme = getTheme(nextThemeName);
    activeRowSet = ROW_SETS[nextRowSet] ? nextRowSet : '36';
    scene.background = new THREE.Color(theme.bg);
    materials = createMaterials(THREE, theme);
    glowTex = makeGlowTex();
    root = new THREE.Group();
    scene.add(root);

    // Subtle atmospheric dust (dark theme only)
    if (theme.name === 'dark') {
      const dustPts = new Float32Array(260 * 3);
      const dr = seededRng(91);
      for (let i = 0; i < 260; i += 1) {
        dustPts[i * 3] = (dr() - 0.5) * 34;
        dustPts[i * 3 + 1] = (dr() - 0.5) * 20;
        dustPts[i * 3 + 2] = (dr() - 0.5) * 18 - 3;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPts, 3));
      dust = new THREE.Points(dustGeo, materials.points({ size: theme.dust.size }));
      root.add(dust);
    } else {
      dust = null;
    }

    const gridRoot = new THREE.Group();
    gridRoot.position.y = -5.5;
    root.add(gridRoot);
    const labels = activeRowSet === 'hidden' ? ROW_SETS['36'] : ROW_SETS[activeRowSet];
    const rowLabelMap = Object.fromEntries(labels.map((label, idx) => [idx, label]));
    grid = createGrid({
      THREE, parent: gridRoot, materials, theme,
      columns: COLS, rows: ROWS,
      tokens: TOKENS,
      rowLabels: rowLabelMap,
      cellMode: 'barcode',
      seed: 103,
    });

    const addBlend = theme.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;

    // ---- 1. Attention Arcs Sub-Rig ----
    attnGroup = new THREE.Group();
    gridRoot.add(attnGroup);
    for (let src = 1; src < COLS; src += 1) {
      for (let dst = 0; dst < src; dst += 1) {
        const y = grid.layout.rowY(7);
        const pts = arcPoints([grid.layout.colX(src), y, 0.3], [grid.layout.colX(dst), y, 0.3], { lift: 0.45 + (src - dst) * 0.28, n: 24 });
        const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, py, z]) => new THREE.Vector3(x, py, z)));
        const mat = materials.line('attention');
        const line = new THREE.Line(geo, mat);
        attnGroup.add(line);
        attnLines.push({ src, dst, line, mat, pts });

        const pMat = materials.packet(glowTex);
        const pMesh = new THREE.Sprite(pMat);
        pMesh.scale.set(0.42, 0.42, 1);
        attnGroup.add(pMesh);
        attnPackets.push({ src, dst, mesh: pMesh, mat: pMat, pts });
      }
    }

    // ---- 2. Indexer Fan, Score Ticks & 4-Token Block Brackets (s4-05 / s4-07) ----
    indexerGroup = new THREE.Group();
    gridRoot.add(indexerGroup);
    const idxY = grid.layout.rowY(7);
    for (let dst = 0; dst < COLS; dst += 1) {
      const pts = arcPoints([grid.layout.colX(6), idxY + 0.12, 0.2], [grid.layout.colX(dst), idxY + 0.12, 0.2], { lift: 0.25 + (6 - dst) * 0.16, n: 18 });
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, py, z]) => new THREE.Vector3(x, py, z)));
      const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.dim), transparent: true, opacity: 0 });
      const line = new THREE.Line(geo, mat);
      indexerGroup.add(line);
      indexerLines.push({ dst, line, mat });

      const tMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.ink), transparent: true, opacity: 0, depthWrite: false });
      const tMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.08), tMat);
      tMesh.position.set(grid.layout.colX(dst), idxY + 0.6, 0.35);
      indexerGroup.add(tMesh);
      indexerTicks.push({ dst, mesh: tMesh, mat: tMat, score: INDEXER_SCORES[dst] });
    }
    // Two block brackets grouping cols [0..3] and [4..6] for QSA 4-token blocks
    for (const [c0, c1] of [[0, 3], [4, 6]]) {
      const x0 = grid.layout.colX(c0) - CELL.w * 0.55;
      const x1 = grid.layout.colX(c1) + CELL.w * 0.55;
      const yB = idxY - CELL.h * 0.58;
      const bGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x0, yB + 0.22, 0.3),
        new THREE.Vector3(x0, yB, 0.3),
        new THREE.Vector3(x1, yB, 0.3),
        new THREE.Vector3(x1, yB + 0.22, 0.3),
      ]);
      const bMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
      const bLine = new THREE.Line(bGeo, bMat);
      indexerGroup.add(bLine);
      blockBrackets.push({ line: bLine, mat: bMat, c0, c1 });
    }

    // ---- 3. NoPE Position Ticks on Key Tabs (s4-06 beat 08) ----
    nopeGroup = new THREE.Group();
    gridRoot.add(nopeGroup);
    for (let c = 0; c < COLS; c += 1) {
      const mMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
      const mMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.1), mMat);
      mMesh.position.set(grid.layout.colX(c), grid.layout.rowY(8) + CELL.h * 0.48, 0.28);
      nopeGroup.add(mMesh);
      nopeMarkers.push({ col: c, mesh: mMesh, mat: mMat });
    }

    // ---- 4. Relay Ribbon + Direct Full-Row Arc (s4-04 beat 05) ----
    relayGroup = new THREE.Group();
    gridRoot.add(relayGroup);
    const ribbonPts = [];
    for (let step = 0; step < COLS; step += 1) {
      const row = Math.min(10, 1 + step);
      ribbonPts.push(new THREE.Vector3(grid.layout.colX(step), grid.layout.rowY(row), 0.35));
    }
    const ribbonCurve = new THREE.CatmullRomCurve3(ribbonPts);
    relayRibbonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
    relayGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ribbonCurve, 48, 0.065, 8, false), relayRibbonMat));

    const directY = grid.layout.rowY(6);
    relayDirectPts = arcPoints([grid.layout.colX(6), directY, 0.38], [grid.layout.colX(0), directY, 0.38], { lift: 2.1, n: 32 });
    const dGeo = new THREE.BufferGeometry().setFromPoints(relayDirectPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    relayDirectMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
    relayGroup.add(new THREE.Line(dGeo, relayDirectMat));
    relayDirectPkt = new THREE.Sprite(materials.packet(glowTex));
    relayDirectPkt.scale.set(0.5, 0.5, 1);
    relayGroup.add(relayDirectPkt);

    // ---- 5. Cache Stack, MLA, Shared Cache Pointers & Single-List K=V ----
    cacheGroup = new THREE.Group();
    root.add(cacheGroup);
    const slabGeo = new THREE.BoxGeometry(4.0, 0.48, 0.36);
    for (let r = 1; r < ROWS; r += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(theme.attention),
        transparent: true, opacity: 0, blending: addBlend, depthWrite: false,
      });
      const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
      const mesh = new THREE.Mesh(slabGeo.clone(), mat);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(slabGeo), edgeMat));
      mesh.position.set(0, grid.layout.rowY(r) - 5.5, -3.2);
      cacheGroup.add(mesh);
      cacheSlabs.push({ row: r, mesh, mat, edgeMat });
    }

    // Thin muted indexer key strip behind row 7 (s4-05 beat 04)
    const isMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.dim), transparent: true, opacity: 0, depthWrite: false });
    const isEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    indexerStripMesh = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.14, 0.24), isMat);
    indexerStripMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(4.0, 0.14, 0.24)), isEdge));
    indexerStripMesh.position.set(0, grid.layout.rowY(7) - 5.5 - 0.36, -3.2);
    indexerStripMesh.userData = { mat: isMat, edgeMat: isEdge };
    cacheGroup.add(indexerStripMesh);

    // Shared-cache pointers (s4-03): rows 8,9,10 (sliding) -> row 7; row 11 (full) -> row 6
    const ptrSpecs = [
      { from: 8, to: 7, x: -2.4, kind: 'sliding' },
      { from: 9, to: 7, x: -2.85, kind: 'sliding' },
      { from: 10, to: 7, x: -3.3, kind: 'sliding' },
      { from: 11, to: 6, x: 2.8, kind: 'full' },
    ];
    for (const ps of ptrSpecs) {
      const yFrom = grid.layout.rowY(ps.from) - 5.5;
      const yTo = grid.layout.rowY(ps.to) - 5.5;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ps.x * 0.45, yFrom, -2.5),
        new THREE.Vector3(ps.x, (yFrom + yTo) * 0.5, -3.0),
        new THREE.Vector3(ps.x * 0.55, yTo, -3.2),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(ps.kind === 'full' ? theme.flow : theme.attention),
        transparent: true, opacity: 0,
      });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)), mat);
      cacheGroup.add(line);
      sharePointers.push({ ...ps, line, mat });
    }

    // Pulled focus slab + separate 64-dim position key + 4x unshared ghost
    const pMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(theme.attention), transparent: true, opacity: 0, blending: addBlend, depthWrite: false,
    });
    const pEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
    pulledSlab = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.72, 0.56), pMat);
    pulledSlab.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(4.0, 0.72, 0.56)), pEdge));
    pulledSlab.userData = { mat: pMat, edgeMat: pEdge };
    cacheGroup.add(pulledSlab);

    const pkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
    const pkEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    posKeyBlock = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 0.56), pkMat);
    posKeyBlock.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.45, 0.72, 0.56)), pkEdge));
    posKeyBlock.userData = { mat: pkMat, edgeMat: pkEdge };
    cacheGroup.add(posKeyBlock);

    const gEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.dim), transparent: true, opacity: 0 });
    ghostSlab = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(14.8, 0.84, 0.62)), gEdge);
    ghostSlab.userData = { edgeMat: gEdge };
    cacheGroup.add(ghostSlab);

    // Single-list K=V split arrows & glyphs (DeepSeek-V4, s4-03 beat 05)
    kvSplitGroup = new THREE.Group();
    cacheGroup.add(kvSplitGroup);
    for (const [sign, col] of [[-1, theme.attention], [1, theme.flow]]) {
      const aGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.0, 0.2),
        new THREE.Vector3(sign * 1.4, 1.3, 0.2),
        new THREE.Vector3(sign * 2.2, 2.2, 0.2),
      ]);
      const aMat = new THREE.LineBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: 0 });
      kvSplitGroup.add(new THREE.Line(aGeo, aMat));
      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: 0, depthWrite: false });
      const geMat = new THREE.LineBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: 0 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.35), gMat);
      box.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.5, 0.65, 0.35)), geMat));
      box.position.set(sign * 2.2, 2.55, 0.2);
      kvSplitGroup.add(box);
      kvSplitItems.push({ aMat, gMat, geMat });
    }

    // 8 illustrative up-projection rays + ephemeral K/V head glyphs (s4-02 beat 04)
    headGroup = new THREE.Group();
    cacheGroup.add(headGroup);
    const glyphGeo = new THREE.BoxGeometry(0.65, 0.42, 0.22);
    const kvGeo = new THREE.BoxGeometry(0.28, 0.24, 0.16);
    for (let h = 0; h < 8; h += 1) {
      const hx = (h - 3.5) * 1.45;
      const hy = 3.2;
      const rGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.5, 0.2),
        new THREE.Vector3(hx * 0.5, 1.3, 0.2),
        new THREE.Vector3(hx, hy - 0.25, 0.2),
      ]);
      const rMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
      headGroup.add(new THREE.Line(rGeo, rMat));
      headRays.push({ mat: rMat });

      const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
      const geMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
      const gMesh = new THREE.Mesh(glyphGeo.clone(), gMat);
      gMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(glyphGeo), geMat));
      gMesh.position.set(hx, hy, 0.2);
      headGroup.add(gMesh);
      headGlyphs.push({ mat: gMat, edgeMat: geMat });

      const kvMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const kvMesh = new THREE.Mesh(kvGeo.clone(), kvMat);
      kvMesh.position.set(hx, hy + 0.52, 0.2);
      headGroup.add(kvMesh);
      headKvPairs.push({ mat: kvMat });
    }

    // ---- 6. Linear-Attention State Bars, 6x6 Delta Matrix & KDA Channel Lanes (s4-06 / s4-07) ----
    stateBarGroup = new THREE.Group();
    gridRoot.add(stateBarGroup);
    const barW = grid.layout.colX(COLS - 1) - grid.layout.colX(0) + CELL.w * 1.1;
    const barGeo = new THREE.BoxGeometry(barW, 0.22, 0.16);
    for (let r = 1; r < ROWS; r += 1) {
      const bMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(theme.flow), transparent: true, opacity: 0, blending: addBlend, depthWrite: false,
      });
      const bEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
      const bMesh = new THREE.Mesh(barGeo.clone(), bMat);
      bMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(barGeo), bEdge));
      bMesh.position.set(0, grid.layout.rowY(r), -0.45);
      stateBarGroup.add(bMesh);

      const pSprite = new THREE.Sprite(materials.packet(glowTex));
      pSprite.scale.set(0.55, 0.38, 1);
      pSprite.position.set(0, grid.layout.rowY(r), -0.25);
      stateBarGroup.add(pSprite);
      stateBars.push({ row: r, mesh: bMesh, mat: bMat, edgeMat: bEdge, pulse: pSprite });
    }

    // Floating 6x6 illustrative state matrix above row 2 (s4-06 beat 03)
    stateMatrixGroup = new THREE.Group();
    stateMatrixGroup.position.set(0, grid.layout.rowY(2) + 1.4, 1.4);
    gridRoot.add(stateMatrixGroup);
    const cellGeo = new THREE.BoxGeometry(0.34, 0.34, 0.08);
    for (let mr = 0; mr < 6; mr += 1) {
      for (let mc = 0; mc < 6; mc += 1) {
        const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
        const ce = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.ink), transparent: true, opacity: 0 });
        const m = new THREE.Mesh(cellGeo.clone(), cm);
        m.add(new THREE.LineSegments(new THREE.EdgesGeometry(cellGeo), ce));
        m.position.set((mc - 2.5) * 0.4, (mr - 2.5) * 0.4, 0);
        stateMatrixGroup.add(m);
        stateMatrixCells.push({ mr, mc, mat: cm, edgeMat: ce });
      }
    }

    // KDA 6 channel lanes fading at different per-channel decay rates (s4-06 beat 07)
    kdaGroup = new THREE.Group();
    kdaGroup.position.set(0, grid.layout.rowY(2), 0.45);
    gridRoot.add(kdaGroup);
    const kdaRates = [0.4, 0.85, 1.5, 2.2, 3.1, 4.4];
    for (let l = 0; l < 6; l += 1) {
      const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(l % 2 === 0 ? theme.flow : theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const lMesh = new THREE.Mesh(new THREE.BoxGeometry(barW * 0.92, 0.09, 0.08), lm);
      lMesh.position.set(0, (l - 2.5) * 0.16, 0);
      kdaGroup.add(lMesh);
      kdaLanes.push({ idx: l, mesh: lMesh, mat: lm, rate: kdaRates[l] });
    }

    // ---- 7. MoE Expert Slots + Router Ticks Sub-Rig (Series 5) ----
    moeGroup = new THREE.Group();
    gridRoot.add(moeGroup);
    const slotW = (CELL.w * 0.88) / SLOTS;
    const slotGeo = new THREE.BoxGeometry(slotW * 0.68, CELL.h * 0.56, 0.14);
    const slotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: addBlend, depthWrite: false });
    moeSlotMesh = new THREE.InstancedMesh(slotGeo, slotMat, COLS * (ROWS - 1) * SLOTS);
    moeGroup.add(moeSlotMesh);

    const sharedGeo = new THREE.BoxGeometry(CELL.w * 0.88, CELL.h * 0.16, 0.14);
    const sharedMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: addBlend, depthWrite: false });
    moeSharedMesh = new THREE.InstancedMesh(sharedGeo, sharedMat, COLS * (ROWS - 1));
    moeGroup.add(moeSharedMesh);

    moeRouterGroup = new THREE.Group();
    gridRoot.add(moeRouterGroup);
    for (let k = 0; k < SLOTS; k += 1) {
      const tMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const tMesh = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.65, 0.7, 0.08), tMat);
      moeRouterGroup.add(tMesh);
      moeRouterTicks.push({ mesh: tMesh, mat: tMat });
    }

    // ---- 8. Vertical Residual Stream Spine (Series 5 / s4-07 handoff) ----
    streamGroup = new THREE.Group();
    gridRoot.add(streamGroup);
    const spineY0 = grid.layout.rowY(0) - CELL.h * 0.5;
    const spineY1 = grid.layout.rowY(ROWS - 1) + CELL.h * 0.5;
    const spineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, spineY0, 0.22),
      new THREE.Vector3(0, spineY1, 0.22),
    ]);
    streamLineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    streamGroup.add(new THREE.Line(spineGeo, streamLineMat));

    streamPulseMat = new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color(theme.attention), transparent: true, opacity: 0, blending: addBlend, depthWrite: false,
    });
    streamPulseSprite = new THREE.Sprite(streamPulseMat);
    streamPulseSprite.scale.set(1.15, 1.15, 1);
    streamGroup.add(streamPulseSprite);

    for (let r = 1; r < ROWS; r += 1) {
      const tkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
      const tkMesh = new THREE.Mesh(new THREE.BoxGeometry(CELL.w * 0.22, 0.07, 0.08), tkMat);
      tkMesh.position.set(0, grid.layout.rowY(r), 0.24);
      streamGroup.add(tkMesh);
      streamTicks.push({ row: r, mesh: tkMesh, mat: tkMat });
    }

    // ---- 9. LatentMoE Projection Collars (s5-03) ----
    latentCollarGroup = new THREE.Group();
    gridRoot.add(latentCollarGroup);
    for (const dy of [-CELL.h * 0.25, CELL.h * 0.42]) {
      const cMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(CELL.w * 0.92, 0.08, 0.16), cMat);
      cMesh.position.set(0, dy, 0.18);
      latentCollarGroup.add(cMesh);
      latentCollars.push({ mesh: cMesh, mat: cMat });
    }

    // ---- 10. External N-Gram Lookup Memory Table (s5-04) ----
    lookupGroup = new THREE.Group();
    gridRoot.add(lookupGroup);
    const tblX = grid.layout.colX(0) - 4.4;
    const tblY = grid.layout.rowY(4);
    const tblMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.dim), transparent: true, opacity: 0, depthWrite: false });
    const tblEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    lookupMain = new THREE.Mesh(new THREE.BoxGeometry(2.8, 6.2, 0.6), tblMat);
    lookupMain.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.8, 6.2, 0.6)), tblEdge));
    lookupMain.position.set(tblX, tblY, 0);
    lookupMain.userData = { mat: tblMat, edgeMat: tblEdge };
    lookupGroup.add(lookupMain);

    // Lit row inside main lookup table + side entry arrows into row 2
    const row2Y = grid.layout.rowY(2);
    for (let c = 0; c < COLS; c += 1) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tblX + 1.4, tblY - 1.6 + c * 0.45, 0.22),
        new THREE.Vector3(tblX + 2.8, row2Y, 0.28),
        new THREE.Vector3(grid.layout.colX(c) - CELL.w * 0.45, row2Y, 0.28),
      ]);
      const aMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)), aMat);
      lookupGroup.add(line);
      lookupArrows.push({ col: c, line, mat: aMat, pts: curve.getPoints(24) });
    }
    lookupPulse = new THREE.Sprite(materials.packet(glowTex));
    lookupPulse.scale.set(0.55, 0.55, 1);
    lookupGroup.add(lookupPulse);

    const secMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
    const secEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
    lookupSec = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.0, 0.45), secMat);
    lookupSec.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 3.0, 0.45)), secEdge));
    lookupSec.position.set(tblX, grid.layout.rowY(2), 0.7);
    lookupSec.userData = { mat: secMat, edgeMat: secEdge };
    lookupGroup.add(lookupSec);

    // ---- 11. Multi-Lane Residual Column: mHC & Gated Residual (s5-05) ----
    laneGroup = new THREE.Group();
    gridRoot.add(laneGroup);
    const laneOffsets = [-0.63, -0.21, 0.21, 0.63];
    const laneY0 = grid.layout.rowY(0);
    const laneY1 = grid.layout.rowY(ROWS - 1);
    for (let l = 0; l < 4; l += 1) {
      const lMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(l % 2 === 0 ? theme.flow : theme.attention),
        transparent: true, opacity: 0, blending: addBlend, depthWrite: false,
      });
      const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, laneY1 - laneY0 + 0.6, 0.14), lMat);
      lMesh.position.set(laneOffsets[l], (laneY0 + laneY1) * 0.5, 0.26);
      laneGroup.add(lMesh);
      laneLines.push({ idx: l, mesh: lMesh, mat: lMat });

      // Gated residual write dial per lane at row 5
      const dMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const dMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.18), dMat);
      dMesh.position.set(laneOffsets[l], grid.layout.rowY(5), 0.42);
      laneGroup.add(dMesh);
      laneGatedDials.push({ idx: l, mesh: dMesh, mat: dMat });
    }
    // 4x4 mHC mixing ribbons between rows 3->4, 4->5, 5->6
    for (const r of [3, 4, 5]) {
      const yA = grid.layout.rowY(r);
      const yB = grid.layout.rowY(r + 1);
      for (let i = 0; i < 4; i += 1) {
        for (let j = 0; j < 4; j += 1) {
          const rGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(laneOffsets[i], yA, 0.34),
            new THREE.Vector3((laneOffsets[i] + laneOffsets[j]) * 0.5, (yA + yB) * 0.5, 0.44),
            new THREE.Vector3(laneOffsets[j], yB, 0.34),
          ]);
          const w = i === j ? 0.55 : (0.14 + ((i * 7 + j * 13 + r * 3) % 5) * 0.06);
          const rMat = new THREE.LineBasicMaterial({ color: new THREE.Color(i === j ? theme.flow : theme.attention), transparent: true, opacity: 0 });
          const line = new THREE.Line(rGeo, rMat);
          laneGroup.add(line);
          laneMixRibbons.push({ line, mat: rMat, w });
        }
      }
    }

    // ---- 12. Attention Residuals: Vertical Depth Arcs & Block Nodes (s5-06) ----
    depthGroup = new THREE.Group();
    gridRoot.add(depthGroup);
    const depthSrcRow = 10;
    const depthTargets = [0, 2, 4, 6, 8, 9];
    const depthWeights = [0.55, 0.32, 0.95, 0.48, 0.85, 0.65];
    for (let i = 0; i < depthTargets.length; i += 1) {
      const tr = depthTargets[i];
      const ySrc = grid.layout.rowY(depthSrcRow);
      const yDst = grid.layout.rowY(tr);
      const span = depthSrcRow - tr;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.2, ySrc, 0.35),
        new THREE.Vector3(-0.9 - span * 0.24, (ySrc + yDst) * 0.5, 0.55),
        new THREE.Vector3(-0.2, yDst, 0.35),
      ]);
      const pts = curve.getPoints(28);
      const aMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
      depthGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), aMat));
      const pkt = new THREE.Sprite(materials.packet(glowTex));
      pkt.scale.set(0.32 + depthWeights[i] * 0.26, 0.32 + depthWeights[i] * 0.26, 1);
      depthGroup.add(pkt);
      depthArcItems.push({ target: tr, w: depthWeights[i], mat: aMat, pkt, pts });

      const nMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
      const nMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.22), nMat);
      nMesh.position.set(-0.95, yDst, 0.35);
      depthGroup.add(nMesh);
      depthBlockNodes.push({ row: tr, mesh: nMesh, mat: nMat });
    }

    // ---- 13. Looped Depth Band & Return Arrow (s5-07) ----
    loopGroup = new THREE.Group();
    gridRoot.add(loopGroup);
    const lY0 = grid.layout.rowY(3) - 0.35;
    const lY1 = grid.layout.rowY(8) + 0.35;
    const bGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1.15, lY0, 0.35),
      new THREE.Vector3(-1.55, lY0, 0.35),
      new THREE.Vector3(-1.55, lY1, 0.35),
      new THREE.Vector3(-1.15, lY1, 0.35),
    ]);
    loopBracketMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    loopGroup.add(new THREE.Line(bGeo, loopBracketMat));

    const retCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.15, lY1, 0.38),
      new THREE.Vector3(-2.65, (lY0 + lY1) * 0.5 + 0.8, 0.52),
      new THREE.Vector3(-2.65, (lY0 + lY1) * 0.5 - 0.8, 0.52),
      new THREE.Vector3(-1.15, lY0, 0.38),
    ]);
    loopReturnPts = retCurve.getPoints(32);
    loopReturnMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
    loopGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(loopReturnPts), loopReturnMat));
    loopPulse = new THREE.Sprite(materials.packet(glowTex));
    loopPulse.scale.set(0.85, 0.85, 1);
    loopGroup.add(loopPulse);

    // ---- 14. Multi-Token Prediction (MTP) & Separate Drafter (s5-08) ----
    mtpGroup = new THREE.Group();
    gridRoot.add(mtpGroup);
    const topY = grid.layout.rowY(ROWS - 1) + 1.05;
    const newestX = grid.layout.colX(4);
    const mMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, blending: addBlend, depthWrite: false });
    const mEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
    mtpMainCell = new THREE.Mesh(new THREE.BoxGeometry(CELL.w * 0.95, 0.52, 0.24), mMat);
    mtpMainCell.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL.w * 0.95, 0.52, 0.24)), mEdge));
    mtpMainCell.position.set(newestX, topY, 0.2);
    mtpMainCell.userData = { mat: mMat, edgeMat: mEdge };
    mtpGroup.add(mtpMainCell);

    const drMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0, depthWrite: false });
    const drEdge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
    mtpDraftBlock = new THREE.Mesh(new THREE.BoxGeometry(CELL.w * 0.82, 0.44, 0.2), drMat);
    mtpDraftBlock.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL.w * 0.82, 0.44, 0.2)), drEdge));
    mtpDraftBlock.position.set(grid.layout.colX(5), topY + 0.12, 0.2);
    mtpDraftBlock.userData = { mat: drMat, edgeMat: drEdge };
    mtpGroup.add(mtpDraftBlock);

    for (let c = 0; c < COLS; c += 1) {
      const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0, depthWrite: false });
      const ge = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.flow), transparent: true, opacity: 0 });
      const gBox = new THREE.Mesh(new THREE.BoxGeometry(CELL.w * 0.85, 0.42, 0.18), gm);
      gBox.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL.w * 0.85, 0.42, 0.18)), ge));
      gBox.position.set(grid.layout.colX(c), topY, 0.18);
      mtpGroup.add(gBox);
      mtpGhostCells.push({ mesh: gBox, mat: gm, edgeMat: ge });
    }

    const drafterX = grid.layout.colX(COLS - 1) + 3.4;
    for (let d = 0; d < 4; d += 1) {
      const dy = grid.layout.rowY(4 + d * 1.5);
      const dm = new THREE.MeshBasicMaterial({ color: new THREE.Color(d === 3 ? theme.flow : theme.attention), transparent: true, opacity: 0, depthWrite: false });
      const de = new THREE.LineBasicMaterial({ color: new THREE.Color(d === 3 ? theme.flow : theme.attention), transparent: true, opacity: 0 });
      const dBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.56, 0.34), dm);
      dBox.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 0.56, 0.34)), de));
      dBox.position.set(drafterX, dy, 0.2);
      mtpGroup.add(dBox);
      mtpDrafterCells.push({ mesh: dBox, mat: dm, edgeMat: de });

      const dlGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(2.0, dy, -3.0),
        new THREE.Vector3(drafterX - 0.9, dy, 0.2),
      ]);
      const dlMat = new THREE.LineBasicMaterial({ color: new THREE.Color(theme.attention), transparent: true, opacity: 0 });
      mtpGroup.add(new THREE.Line(dlGeo, dlMat));
      mtpDrafterLines.push({ mat: dlMat });
    }

    // Bloom composer (dark theme only, matching core/runner.js)
    if (bloomEnabled(theme)) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(960, 540), theme.bloom.strength, theme.bloom.radius, theme.bloom.threshold);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } else {
      composer = null;
      bloomPass = null;
    }
    resize();
  }

  function resize(w, h) {
    const width = Math.max(1, Math.floor(w || container.clientWidth || 640));
    const height = Math.max(1, Math.floor(h || container.clientHeight || 360));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (composer) composer.setSize(width, height);
    if (bloomPass) bloomPass.resolution.set(width, height);
  }

  const dummy = new THREE.Object3D();
  const colorLit = new THREE.Color();
  const colorIdle = new THREE.Color();
  const colorTmp = new THREE.Color();

  function render(rawState = {}, animT = 0) {
    const s = { ...DEFAULT_STATE, ...rawState };

    if (s.rowSet && s.rowSet !== activeRowSet && ROW_SETS[s.rowSet]) {
      buildScene(theme.name, s.rowSet);
    }

    // Camera with optional user orbit delta + automatic framing pull-back on narrow aspect ratios
    const tx = s.camTarget[0];
    const ty = s.camTarget[1];
    const tz = s.camTarget[2];
    const aspectBoost = camera.aspect < 1.25 ? Math.min(2.15, ((16 / 9) / Math.max(camera.aspect, 0.5)) * 0.62) : 1;
    const zoomFactor = orbitZoom * aspectBoost;
    const dx = (s.camPos[0] - tx) * zoomFactor;
    const dy = (s.camPos[1] - ty) * zoomFactor;
    const dz = (s.camPos[2] - tz) * zoomFactor;
    const rXZ = Math.hypot(dx, dz);
    const baseYaw = Math.atan2(dx, dz) + orbitYaw;
    const basePitch = Math.atan2(dy, rXZ) + orbitPitch;
    const dist = Math.hypot(dx, dy, dz);
    const cy = Math.sin(clamp(basePitch, -1.2, 1.2)) * dist;
    const cXZ = Math.cos(clamp(basePitch, -1.2, 1.2)) * dist;
    camera.position.set(tx + Math.sin(baseYaw) * cXZ, ty + cy, tz + Math.cos(baseYaw) * cXZ);
    camera.lookAt(tx, ty, tz);

    if (!orbitEnabled) {
      camera.position.x += Math.sin(animT * 0.25) * 0.16;
      camera.position.y += Math.cos(animT * 0.2) * 0.09;
      camera.lookAt(tx, ty, tz);
    }

    // Core grid update
    const sp = clamp(s.streamPulse);
    const climbRaw = (animT * 0.28) % 1.25;
    const climbU = clamp(climbRaw, 0, 1);
    const climbRow = climbU * (ROWS - 1);
    const moeHideCells = s.moeSplit * 0.94;
    const lightFade = theme.name === 'light' ? (1 - clamp(s.gridDim) * 0.68) : 1;
    grid.update(animT, {
      build: (c, r) => clamp(s.gridOpacity * lightFade * (r === 0 ? 1 : (1 - moeHideCells))),
      dim: (c) => {
        if (s.focusCol >= 0 && c !== s.focusCol) return Math.max(s.gridDim, 0.78);
        return s.gridDim;
      },
      glow: (c, r) => {
        if (s.moeSplit > 0.3) return 0;
        let g = 0;
        const kind = rowKindOf(s.rowPattern, r);
        if (s.rowPattern === 'gemma-5-1' && kind === 'full') g = Math.max(g, 0.55);
        if (s.rowPattern === 'hybrid-3-1' && kind === 'full') g = Math.max(g, 0.62);
        if (s.focusRow >= 0 && r === s.focusRow) g = Math.max(g, 0.85);
        if (s.focusCol >= 0 && c === s.focusCol) {
          g = Math.max(g, 0.45);
          if (sp > 0.05) {
            const distRow = Math.abs(r - climbRow);
            g = Math.max(g, clamp(1 - distRow * 0.8, 0, 1) * sp);
          }
        }
        return g;
      },
      tokenOpacity: () => clamp(s.gridOpacity),
      rowLabelOpacity: () => (activeRowSet === 'hidden' ? 0 : clamp(s.gridOpacity * lightFade)),
    });

    // Vertical residual stream spine
    if (streamGroup) {
      streamGroup.visible = sp > 0.005 && s.focusCol >= 0;
      if (streamGroup.visible) {
        streamGroup.position.x = grid.layout.colX(s.focusCol);
        const yBot = grid.layout.rowY(0);
        const yTop = grid.layout.rowY(ROWS - 1);
        const fadeTail = climbRaw <= 1.0 ? 1 : clamp(1 - (climbRaw - 1.0) * 4, 0, 1);
        streamLineMat.opacity = sp * (theme.name === 'dark' ? 0.82 : 0.88);
        streamPulseSprite.position.set(0, lerp(yBot, yTop, climbU), 0.34);
        streamPulseMat.opacity = sp * fadeTail * 0.95;
        for (const tk of streamTicks) {
          const passed = climbRow >= tk.row - 0.35;
          const near = clamp(1 - Math.abs(climbRow - tk.row) * 1.1, 0, 1);
          tk.mat.opacity = sp * (passed ? (0.32 + 0.68 * near) : 0.14) * fadeTail;
          tk.mesh.scale.set(0.7 + 0.55 * near, 1, 1);
        }
      }
    }

    // Attention arcs
    const aOp = clamp(s.attentionOpacity);
    attnGroup.visible = aOp > 0.005;
    if (attnGroup.visible) {
      const yShift = grid.layout.rowY(s.attentionRow) - grid.layout.rowY(7);
      attnGroup.position.y = yShift;
      const win = Math.max(1, s.windowSize);
      const fq = s.focusQueryCol;
      const dual = clamp(s.dualQuery);
      for (let i = 0; i < attnLines.length; i += 1) {
        const { src, dst, mat, pts } = attnLines[i];
        const pkt = attnPackets[i];
        const span = src - dst;
        let keep = 1;
        if (dual > 0.5) {
          if (src === 6) keep = SPARSE_Q6.has(dst) ? 1 : 0.04;
          else if (src === 4) keep = SPARSE_Q4.has(dst) ? 0.92 : 0.04;
          else keep = 0;
        } else {
          if (fq >= 0 && src !== fq) keep = 0;
          else if (s.attentionMode === 'sliding') keep = span <= win ? 1 : 0.06;
          else if (s.attentionMode === 'sparse') keep = SPARSE_Q6.has(dst) ? 1 : 0.05;
          else if (s.attentionMode === 'sparse-blocks') keep = dst <= 3 ? 1 : 0.06;
          else if (s.attentionMode === 'linear') keep = span === 1 ? 0.85 : 0;
        }
        mat.opacity = aOp * theme.strokes.arc * keep;
        const u = ((animT * 0.45 + src * 0.17 + dst * 0.11) % 1);
        const idx = Math.min(pts.length - 1, Math.floor(u * (pts.length - 1)));
        pkt.mesh.position.set(pts[idx][0], pts[idx][1], pts[idx][2] + 0.05);
        pkt.mat.opacity = aOp * keep * (keep > 0.5 ? 0.9 : 0);
      }
    }

    // Indexer fan, score ticks & 4-token blocks
    const iFan = clamp(s.indexerFan);
    const iBlk = clamp(s.indexerBlocks);
    indexerGroup.visible = iFan > 0.005 || iBlk > 0.005;
    if (indexerGroup.visible) {
      indexerGroup.position.y = grid.layout.rowY(s.attentionRow) - grid.layout.rowY(7);
      for (const il of indexerLines) {
        il.mat.opacity = iFan * 0.42;
      }
      for (const tk of indexerTicks) {
        const chosen = iBlk > 0.5 ? tk.dst <= 3 : SPARSE_Q6.has(tk.dst);
        tk.mat.color.set(chosen ? theme.attention : theme.dim);
        tk.mat.opacity = iFan * (chosen ? 0.95 : 0.35);
        tk.mesh.scale.set(1, Math.max(0.08, tk.score * iFan), 1);
      }
      for (const br of blockBrackets) {
        br.mat.color.set(br.c0 === 0 ? theme.attention : theme.dim);
        br.mat.opacity = iBlk * (br.c0 === 0 ? 0.92 : 0.45);
      }
    }

    // NoPE key position ticks
    const np = clamp(s.nopeTicks);
    nopeGroup.visible = np > 0.005;
    if (nopeGroup.visible) {
      for (const mk of nopeMarkers) {
        mk.mat.opacity = np * 0.9;
      }
    }

    // Relay ribbon & direct full-row arc
    const rp = clamp(s.relayPath);
    relayGroup.visible = rp > 0.005;
    if (relayGroup.visible) {
      relayRibbonMat.opacity = rp * 0.88;
      relayDirectMat.opacity = rp * 0.9;
      const du = (animT * 0.35) % 1;
      const di = Math.min(relayDirectPts.length - 1, Math.floor(du * (relayDirectPts.length - 1)));
      relayDirectPkt.position.set(relayDirectPts[di][0], relayDirectPts[di][1], relayDirectPts[di][2] + 0.05);
      relayDirectPkt.material.opacity = rp * 0.95;
    }

    // Cache stack, MLA, Shared Cache, Capped Strips & Single-list K=V
    const cVis = clamp(s.cacheVisible);
    const cShr = clamp(s.cacheShared);
    const cCap = clamp(s.cacheCapped);
    const kvS = clamp(s.kvSingleList);
    const idxStrip = clamp(s.indexerCacheStrip);
    cacheGroup.visible = cVis > 0.005 || s.cachePull > 0.005 || s.headRays > 0.005 || kvS > 0.005;
    if (cacheGroup.visible) {
      const fRow = s.focusRow >= 1 ? s.focusRow : 5;
      for (const slab of cacheSlabs) {
        const kind = rowKindOf(s.rowPattern, slab.row);
        const isFocus = slab.row === fRow;
        const hideForPull = isFocus ? (1 - s.cachePull) : 1;
        const hideForLinear = s.rowPattern === 'hybrid-3-1' && kind === 'linear' ? 0 : 1;
        const hideForShared = slab.row >= 8 ? (1 - cShr) : 1;
        let sx = Math.max(0.12, s.cacheScale);
        let shiftX = 0;
        if (cCap > 0.01 && kind === 'sliding') {
          sx = lerp(sx, 0.28, cCap);
          shiftX = lerp(0, 1.35, cCap);
        }
        slab.mesh.scale.x = sx;
        slab.mesh.position.x = shiftX;
        const alpha = cVis * hideForPull * hideForLinear * hideForShared;
        slab.mat.opacity = alpha * (isFocus || (cShr > 0.5 && (slab.row === 6 || slab.row === 7)) ? 0.34 : 0.15);
        slab.edgeMat.opacity = alpha * (isFocus || (cShr > 0.5 && (slab.row === 6 || slab.row === 7)) ? 0.92 : 0.48);
      }

      indexerStripMesh.visible = idxStrip > 0.005;
      if (indexerStripMesh.visible) {
        indexerStripMesh.userData.mat.opacity = idxStrip * 0.35;
        indexerStripMesh.userData.edgeMat.opacity = idxStrip * 0.85;
      }

      for (const ptr of sharePointers) {
        ptr.line.visible = cShr > 0.01;
        ptr.mat.opacity = cShr * 0.88;
      }

      const pull = clamp(s.cachePull);
      pulledSlab.visible = pull > 0.005;
      if (pulledSlab.visible) {
        const baseY = grid.layout.rowY(fRow) - 5.5;
        const targetY = lerp(baseY, -0.4, pull);
        const targetZ = lerp(-3.2, 0.2, pull);
        const sx = Math.max(0.14, s.cacheScale);
        pulledSlab.scale.set(sx, 1, 1);
        pulledSlab.position.set(-s.mlaSplit * 0.45, targetY, targetZ);
        pulledSlab.userData.mat.opacity = pull * 0.34;
        pulledSlab.userData.edgeMat.opacity = pull * 0.95;

        const split = clamp(s.mlaSplit);
        posKeyBlock.visible = split > 0.005;
        posKeyBlock.position.set(pulledSlab.position.x + sx * 2.0 + 0.42 + split * 0.2, targetY, targetZ);
        posKeyBlock.userData.mat.opacity = split * 0.42;
        posKeyBlock.userData.edgeMat.opacity = split * 0.95;

        const gh = clamp(s.cacheGhost);
        ghostSlab.visible = gh > 0.005;
        ghostSlab.position.set(0, targetY, targetZ - 0.15);
        ghostSlab.userData.edgeMat.opacity = gh * 0.6;
      } else {
        posKeyBlock.visible = false;
        ghostSlab.visible = false;
      }

      kvSplitGroup.visible = kvS > 0.005;
      if (kvSplitGroup.visible) {
        for (const it of kvSplitItems) {
          it.aMat.opacity = kvS * 0.9;
          it.gMat.opacity = kvS * 0.28;
          it.geMat.opacity = kvS * 0.92;
        }
      }

      const hr = clamp(s.headRays);
      headGroup.visible = hr > 0.005;
      if (headGroup.visible) {
        for (let h = 0; h < headRays.length; h += 1) {
          const wave = 0.5 + 0.5 * Math.sin(animT * 2.2 - h * 0.65);
          headRays[h].mat.opacity = hr * (0.28 + 0.55 * wave);
          headGlyphs[h].mat.opacity = hr * (0.15 + 0.25 * wave);
          headGlyphs[h].edgeMat.opacity = hr * 0.85;
          headKvPairs[h].mat.opacity = hr * Math.pow(wave, 2) * 0.85;
        }
      }
    }

    // Linear-attention state bars, 6x6 delta matrix & KDA channel lanes
    const sb = clamp(s.stateBars);
    stateBarGroup.visible = sb > 0.005;
    if (stateBarGroup.visible) {
      for (const bar of stateBars) {
        const isLin = rowKindOf(s.rowPattern, bar.row) === 'linear';
        bar.mesh.visible = isLin;
        bar.pulse.visible = isLin;
        if (isLin) {
          const focusBoost = (s.focusRow === bar.row || s.focusRow < 0) ? 1 : 0.35;
          bar.mat.opacity = sb * 0.26 * focusBoost;
          bar.edgeMat.opacity = sb * 0.72 * focusBoost;
          const pu = ((animT * 0.32 + bar.row * 0.13) % 1);
          const x0 = grid.layout.colX(0);
          const x1 = grid.layout.colX(COLS - 1);
          bar.pulse.position.x = lerp(x0, x1, pu);
          bar.pulse.material.opacity = sb * 0.85 * focusBoost;
        }
      }
    }

    const sm = clamp(s.stateMatrix);
    stateMatrixGroup.visible = sm > 0.005;
    if (stateMatrixGroup.visible) {
      const activeRow = Math.floor(animT * 1.1) % 6;
      for (const cell of stateMatrixCells) {
        const isOverwritten = cell.mr === activeRow;
        const decay = 0.28 + 0.5 * Math.exp(-((activeRow - cell.mr + 6) % 6) * 0.45);
        cell.mat.color.set(isOverwritten ? theme.attention : theme.flow);
        cell.mat.opacity = sm * (isOverwritten ? 0.82 : decay * 0.45);
        cell.edgeMat.opacity = sm * 0.55;
      }
    }

    const kd = clamp(s.kdaLanes);
    kdaGroup.visible = kd > 0.005;
    if (kdaGroup.visible) {
      const cycle = (animT * 0.45) % 1;
      for (const lane of kdaLanes) {
        const fade = Math.exp(-cycle * lane.rate);
        lane.mat.opacity = kd * (0.14 + 0.82 * fade);
      }
    }

    // MoE Expert slots (Series 5)
    const mSplit = clamp(s.moeSplit);
    moeGroup.visible = mSplit > 0.005;
    if (moeGroup.visible) {
      colorLit.set(theme.flow);
      colorIdle.set(theme.dim);
      const colorShared = new THREE.Color(theme.attention);
      const colorPaper = new THREE.Color(theme.bg);
      const baseAlpha = mSplit * (0.18 + 0.32 * clamp(s.moeMemoryGhost) + 0.48 * clamp(s.moeActive));
      moeSlotMesh.material.opacity = clamp(baseAlpha, 0, 0.92);
      moeSharedMesh.material.opacity = mSplit * (0.28 + 0.62 * clamp(s.moeActive));

      let idx = 0;
      let sIdx = 0;
      for (let c = 0; c < COLS; c += 1) {
        const cx = grid.layout.colX(c);
        const colDim = (s.focusCol >= 0 && c !== s.focusCol) ? 0.22 : 1;
        for (let r = 1; r < ROWS; r += 1) {
          const cy = grid.layout.rowY(r);
          const rowDim = (s.focusRow >= 0 && r !== s.focusRow) ? 0.28 : 1;
          const picks = moeSeeds.get(`${c}:${r}`);
          const activePicks = picks.slice(0, clamp(s.moeActiveCount, 1, 4));
          const pulse = 0.72 + 0.28 * Math.sin(animT * 2.6 - c * 0.7 - r * 0.35);

          const focusStrength = colDim * rowDim;
          dummy.position.set(cx, cy - CELL.h * 0.34, 0.04);
          dummy.scale.set(mSplit, mSplit, 1);
          dummy.updateMatrix();
          moeSharedMesh.setMatrixAt(sIdx, dummy.matrix);
          if (theme.blending === 'additive') {
            colorTmp.copy(colorShared).multiplyScalar(clamp(focusStrength * (0.35 + 0.65 * clamp(s.moeActive)), 0.08, 1));
          } else {
            colorTmp.copy(colorPaper).lerp(colorShared, clamp(focusStrength * (0.35 + 0.65 * clamp(s.moeActive)), 0.14, 1));
          }
          moeSharedMesh.setColorAt(sIdx, colorTmp);
          sIdx += 1;

          const spanW = CELL.w * 0.88 * lerp(1, clamp(s.latentRatio, 0.2, 1), clamp(s.latentPinch));
          for (let k = 0; k < SLOTS; k += 1) {
            const sx = cx - spanW * 0.5 + ((k + 0.5) / SLOTS) * spanW;
            const isPicked = activePicks.includes(k);
            const litAmt = isPicked ? clamp(s.moeActive) * pulse : 0;
            const ghostAmt = clamp(s.moeMemoryGhost) * 0.42 + 0.14;
            const hScale = mSplit * (isPicked ? (0.85 + 0.25 * litAmt) : (0.55 + 0.35 * clamp(s.moeMemoryGhost)));
            dummy.position.set(sx, cy + CELL.h * 0.08, isPicked ? 0.12 * litAmt : 0);
            dummy.scale.set(lerp(1, clamp(s.latentRatio, 0.25, 1), clamp(s.latentPinch)), hScale, 1);
            dummy.updateMatrix();
            moeSlotMesh.setMatrixAt(idx, dummy.matrix);

            const strength = clamp((isPicked ? Math.max(ghostAmt, litAmt) : ghostAmt) * focusStrength, 0.06, 1);
            colorTmp.copy(colorIdle).lerp(colorLit, isPicked ? clamp(s.moeActive) : 0);
            if (theme.blending === 'additive') {
              colorTmp.multiplyScalar(strength * (isPicked ? 1.3 : 0.55));
            } else {
              colorTmp.lerp(colorPaper, 1 - clamp(focusStrength * (isPicked ? 1 : 0.45), 0.12, 1));
            }
            moeSlotMesh.setColorAt(idx, colorTmp);
            idx += 1;
          }
        }
      }
      moeSlotMesh.instanceMatrix.needsUpdate = true;
      if (moeSlotMesh.instanceColor) moeSlotMesh.instanceColor.needsUpdate = true;
      moeSharedMesh.instanceMatrix.needsUpdate = true;
      if (moeSharedMesh.instanceColor) moeSharedMesh.instanceColor.needsUpdate = true;

      const rt = clamp(s.moeRouter);
      moeRouterGroup.visible = rt > 0.005;
      if (moeRouterGroup.visible) {
        const fc = s.focusCol >= 0 ? s.focusCol : 4;
        const fr = s.focusRow >= 1 ? s.focusRow : 6;
        const fcx = grid.layout.colX(fc);
        const fcy = grid.layout.rowY(fr) + CELL.h * 0.62;
        const picks = moeSeeds.get(`${fc}:${fr}`) || [2, 11];
        const activePicks = picks.slice(0, clamp(s.moeActiveCount, 1, 4));
        const spanW = CELL.w * 0.88;
        for (let k = 0; k < SLOTS; k += 1) {
          const isWin = activePicks.includes(k);
          const score = isWin ? 1.0 : (0.20 + ((k * 37) % 11) / 24);
          const tk = moeRouterTicks[k];
          tk.mesh.position.set(fcx - spanW * 0.5 + ((k + 0.5) / SLOTS) * spanW, fcy + score * 0.44, 0.45);
          tk.mesh.scale.set(1, score * rt, 1);
          tk.mat.color.set(isWin ? theme.attention : theme.dim);
          tk.mat.opacity = rt * (isWin ? 1.0 : 0.48);
        }
      }
    }

    // LatentMoE projection collars (s5-03)
    const lp = clamp(s.latentPinch);
    latentCollarGroup.visible = lp > 0.01;
    if (latentCollarGroup.visible) {
      const fc = s.focusCol >= 0 ? s.focusCol : 4;
      const fr = s.focusRow >= 1 ? s.focusRow : 6;
      latentCollarGroup.position.set(grid.layout.colX(fc), grid.layout.rowY(fr), 0);
      for (const col of latentCollars) {
        col.mat.opacity = lp * 0.85;
      }
    }

    // External N-Gram Lookup Table (s5-04)
    const lt = clamp(s.lookupTable);
    const lSec = clamp(s.lookupSecondary);
    lookupGroup.visible = lt > 0.005 || lSec > 0.005;
    if (lookupGroup.visible) {
      lookupMain.visible = lt > 0.005;
      lookupMain.userData.mat.opacity = lt * 0.24 * (1 - lSec * 0.65);
      lookupMain.userData.edgeMat.opacity = lt * 0.88 * (1 - lSec * 0.65);
      for (const a of lookupArrows) {
        a.line.visible = lt > 0.01 && lSec < 0.5;
        a.mat.opacity = lt * (1 - lSec) * 0.72;
      }
      lookupPulse.visible = lt > 0.1 && lSec < 0.5;
      if (lookupPulse.visible) {
        const a = lookupArrows[3];
        const pu = (animT * 0.5) % 1;
        const pt = a.pts[Math.min(a.pts.length - 1, Math.floor(pu * (a.pts.length - 1)))];
        lookupPulse.position.set(pt.x, pt.y, pt.z + 0.06);
        lookupPulse.material.opacity = lt * (1 - lSec) * 0.95;
      }
      lookupSec.visible = lSec > 0.005;
      lookupSec.userData.mat.opacity = lSec * 0.3;
      lookupSec.userData.edgeMat.opacity = lSec * 0.92;
    }

    // Multi-Lane Residual Column (s5-05)
    const ls = clamp(s.laneSplit);
    laneGroup.visible = ls > 0.005;
    if (laneGroup.visible) {
      const fc = s.focusCol >= 0 ? s.focusCol : 3;
      laneGroup.position.x = grid.layout.colX(fc);
      for (const ln of laneLines) {
        ln.mat.opacity = ls * 0.52;
      }
      const lm = clamp(s.laneMix);
      for (const rb of laneMixRibbons) {
        rb.line.visible = lm > 0.01;
        rb.mat.opacity = lm * rb.w * 1.25;
      }
      const lg = clamp(s.laneGated);
      for (const dl of laneGatedDials) {
        dl.mesh.visible = lg > 0.01;
        const wave = 0.55 + 0.45 * Math.sin(animT * 2.0 + dl.idx * 1.4);
        dl.mesh.scale.set(1, 0.5 + wave * 1.1, 1);
        dl.mat.opacity = lg * 0.9;
      }
    }

    // Attention Residuals vertical depth arcs (s5-06)
    const da = clamp(s.depthArcs);
    const db = clamp(s.depthBlocks);
    depthGroup.visible = da > 0.005 || db > 0.005;
    if (depthGroup.visible) {
      const fc = s.focusCol >= 0 ? s.focusCol : 3;
      depthGroup.position.x = grid.layout.colX(fc);
      for (let i = 0; i < depthArcItems.length; i += 1) {
        const it = depthArcItems[i];
        it.mat.opacity = da * (0.28 + 0.7 * it.w);
        const u = (animT * 0.42 + i * 0.17) % 1;
        const pt = it.pts[Math.min(it.pts.length - 1, Math.floor(u * (it.pts.length - 1)))];
        it.pkt.position.set(pt.x, pt.y, pt.z + 0.06);
        it.pkt.material.opacity = da * (0.4 + 0.6 * it.w);
      }
      for (const nd of depthBlockNodes) {
        nd.mesh.visible = db > 0.01;
        nd.mat.opacity = db * 0.85;
      }
    }

    // Looped Depth Band (s5-07)
    const lb = clamp(s.loopBand);
    loopGroup.visible = lb > 0.005;
    if (loopGroup.visible) {
      const fc = s.focusCol >= 0 ? s.focusCol : 3;
      loopGroup.position.x = grid.layout.colX(fc);
      loopBracketMat.opacity = lb * 0.9;
      loopReturnMat.opacity = lb * 0.92;
      // 4-phase cycle: climb 1..8 -> return loop 8..3 -> climb 3..8 again -> exit 8..11
      const phase = (animT * 0.22) % 1;
      let px = 0;
      let py = grid.layout.rowY(1);
      if (phase < 0.35) {
        py = lerp(grid.layout.rowY(1), grid.layout.rowY(8), phase / 0.35);
      } else if (phase < 0.55) {
        const u = (phase - 0.35) / 0.2;
        const pt = loopReturnPts[Math.min(loopReturnPts.length - 1, Math.floor(u * (loopReturnPts.length - 1)))];
        px = pt.x;
        py = pt.y;
      } else if (phase < 0.82) {
        py = lerp(grid.layout.rowY(3), grid.layout.rowY(8), (phase - 0.55) / 0.27);
      } else {
        py = lerp(grid.layout.rowY(8), grid.layout.rowY(11), (phase - 0.82) / 0.18);
      }
      loopPulse.position.set(px, py, 0.48);
      loopPulse.material.opacity = lb * 0.95;
    }

    // Multi-Token Prediction & Separate Drafter (s5-08)
    const ml = clamp(s.mtpLayer);
    const mt = clamp(s.mtpTraining);
    const md = clamp(s.mtpDrafter);
    mtpGroup.visible = ml > 0.005 || mt > 0.005 || md > 0.005;
    if (mtpGroup.visible) {
      mtpMainCell.visible = ml > 0.005 && mt < 0.5;
      mtpMainCell.userData.mat.opacity = ml * 0.35;
      mtpMainCell.userData.edgeMat.opacity = ml * 0.95;
      mtpDraftBlock.visible = ml > 0.005 && mt < 0.5;
      const draftPulse = 0.5 + 0.4 * Math.sin(animT * 2.2);
      mtpDraftBlock.userData.mat.opacity = ml * 0.26 * draftPulse;
      mtpDraftBlock.userData.edgeMat.opacity = ml * 0.78;
      for (const gc of mtpGhostCells) {
        gc.mesh.visible = mt > 0.01;
        gc.mat.opacity = mt * 0.25;
        gc.edgeMat.opacity = mt * 0.85;
      }
      for (const dc of mtpDrafterCells) {
        dc.mesh.visible = md > 0.01;
        dc.mat.opacity = md * 0.32;
        dc.edgeMat.opacity = md * 0.92;
      }
      for (const dl of mtpDrafterLines) {
        dl.mat.opacity = md * 0.82;
      }
    }

    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function capturePNG({ width = 1280, height = 720, state = {}, animT = 0, overlay = null } = {}) {
    const prevW = container.clientWidth || 960;
    const prevH = container.clientHeight || 540;
    const prevPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    resize(width, height);
    render(state, animT);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    ctx.drawImage(renderer.domElement, 0, 0, width, height);

    if (overlay && (overlay.title || overlay.badge || overlay.subtitle)) {
      const dark = theme.name === 'dark';
      const unit = Math.min(width, height);
      const pad = Math.round(width * 0.055);
      const maxTextW = Math.max(160, width - pad * 2);
      const wrapLines = (text, maxW) => {
        const words = String(text || '').trim().split(/\s+/).filter(Boolean);
        const lines = [];
        let cur = '';
        for (const w of words) {
          const next = cur ? `${cur} ${w}` : w;
          if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = w; }
          else cur = next;
        }
        if (cur) lines.push(cur);
        return lines;
      };

      const scrimH = Math.round(height * (height > width ? 0.34 : 0.44));
      const grad = ctx.createLinearGradient(0, 0, 0, scrimH);
      grad.addColorStop(0, dark ? 'rgba(5,8,12,0.92)' : 'rgba(246,241,231,0.95)');
      grad.addColorStop(0.55, dark ? 'rgba(5,8,12,0.58)' : 'rgba(246,241,231,0.62)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, scrimH);

      let y = Math.round(pad + unit * 0.055);
      if (overlay.badge) {
        const bSize = Math.round(unit * 0.032);
        ctx.font = `600 ${bSize}px 'JetBrains Mono', monospace`;
        const bText = String(overlay.badge).slice(0, 48);
        const bw = Math.min(maxTextW, ctx.measureText(bText).width + Math.round(unit * 0.04));
        const bh = Math.round(unit * 0.058);
        ctx.fillStyle = dark ? 'rgba(255,179,71,0.18)' : 'rgba(43,76,126,0.14)';
        ctx.strokeStyle = theme.attention;
        ctx.lineWidth = Math.max(2, Math.round(unit * 0.003));
        ctx.beginPath();
        ctx.roundRect(pad, y - bh * 0.72, bw, bh, Math.round(unit * 0.01));
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.attention;
        ctx.fillText(bText, pad + Math.round(unit * 0.02), y, maxTextW - Math.round(unit * 0.04));
        y += Math.round(unit * 0.105);
      }
      if (overlay.title) {
        const tSize = Math.round(unit * 0.072);
        const tLine = Math.round(tSize * 1.15);
        ctx.font = `700 ${tSize}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = theme.ink;
        for (const line of wrapLines(overlay.title, maxTextW).slice(0, 3)) {
          ctx.fillText(line, pad, y);
          y += tLine;
        }
        y += Math.round(unit * 0.012);
      }
      if (overlay.subtitle) {
        const sSize = Math.round(unit * 0.033);
        const sLine = Math.round(sSize * 1.35);
        ctx.font = `500 ${sSize}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = dark ? 'rgba(220,236,245,0.88)' : 'rgba(29,29,27,0.84)';
        for (const line of wrapLines(overlay.subtitle, maxTextW).slice(0, 3)) {
          ctx.fillText(line, pad, y);
          y += sLine;
        }
      }
    }

    renderer.setPixelRatio(prevPR);
    resize(prevW, prevH);
    render(state, animT);
    return out.toDataURL('image/png');
  }

  buildScene(themeName, activeRowSet);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(container);

  return {
    render,
    resize,
    setTheme(name) { buildScene(name, activeRowSet); },
    setOrbit(on) {
      orbitEnabled = Boolean(on);
      renderer.domElement.style.cursor = orbitEnabled ? 'grab' : 'default';
    },
    resetOrbit() { orbitYaw = 0; orbitPitch = 0; orbitZoom = 1; },
    capturePNG,
    dispose() {
      if (ro) ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      teardownScene();
      renderer.dispose();
    },
  };
}
