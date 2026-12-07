// A single barcode cell (backing box, barcode face, edges) built from ctx.THREE and ctx.materials, with the
// look of core/grid.js. Local workaround for NEEDS-CORE 2: createGrid makes its own barcode textures, so a
// scene cannot give one column related patterns, scroll a face, or redraw a face as a change merges.
// The look below repeats createGrid's per-cell formula (theme.cell, theme.bars, theme.flow, no attention
// tint: this scene has no attention colour). Delete this file when createGrid takes face patterns.
import { CELL } from 'core';
import { TEX_H } from './bars.js';

/**
 * Shared geometries for every cell. `own(fn)` registers a disposer with the caller.
 */
export function cellGeometries(THREE, own) {
  const box = new THREE.BoxGeometry(CELL.w, CELL.h, CELL.d);
  own(() => box.dispose());
  const edge = new THREE.EdgesGeometry(box);
  own(() => edge.dispose());
  const face = new THREE.PlaneGeometry(CELL.w * 0.92, CELL.h * 0.7);
  own(() => face.dispose());
  return { box, edge, face };
}

/** An RGBA DataTexture over `pixels` (width px x TEX_H). `repeat` < 1 shows a window of a long strip. */
export function barTexture(THREE, pixels, width, own, repeat = 1) {
  const map = new THREE.DataTexture(pixels, width, TEX_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  own(() => map.dispose());
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  if (repeat !== 1) {
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.set(repeat, 1);
  }
  map.needsUpdate = true;
  return map;
}

/** One cell group: backing, face (with `map`) and edges. Materials come from the registry; `own` frees them. */
export function makeCell(THREE, materials, geos, map, own) {
  const g = new THREE.Group();
  const backMat = materials.cellBack();
  own(() => backMat.dispose());
  const back = new THREE.Mesh(geos.box, backMat);
  g.add(back);
  const faceMat = materials.cellBars(map);
  own(() => faceMat.dispose());
  const face = new THREE.Mesh(geos.face, faceMat);
  face.position.z = CELL.d / 2 + 0.01;
  g.add(face);
  const edgeMat = materials.edge();
  own(() => edgeMat.dispose());
  const edges = new THREE.LineSegments(geos.edge, edgeMat);
  g.add(edges);
  return { g, back, face, edges };
}

/** Theme colours the look needs, made once per build. */
export function cellHues(THREE, theme) {
  return {
    flow: new THREE.Color(theme.flow),
    edge: new THREE.Color(theme.edge),
    bars: new THREE.Color(theme.bars),
    fill: new THREE.Color(theme.cellFill),
    tmp: new THREE.Color(),
    acc: new THREE.Color(),
  };
}

const RISE = 0.55;                          // createGrid's rise distance

/**
 * Apply createGrid's cell look: build b (0..1, rise and scale), glow (0..1), and a strength (0..1) that
 * scales every opacity (1 for column cells; the change card draws fainter). Inputs are assumed checked.
 */
export function applyCellLook(cell, theme, hues, { b, glow, strength = 1, baseY = 0 }) {
  const { back: BACK, edge: EDGE, face: FACE, gain: GAIN, heat: HEAT, tint: TINT } = theme.cell;
  const lit = Math.min(1, glow);
  cell.g.visible = b > 0.001;
  cell.g.position.y = baseY - (1 - b) * RISE;
  cell.g.scale.setScalar(0.86 + 0.14 * b);
  const gain = 1 + lit * GAIN;
  const heat = Math.min(1, lit * HEAT);
  cell.back.material.opacity = strength * (BACK[0] * b + BACK[1] * lit);
  if (TINT > 0) cell.back.material.color.copy(hues.fill).lerp(hues.flow, Math.min(1, lit * TINT));
  hues.tmp.copy(hues.edge);
  if (HEAT > 0) hues.tmp.lerp(hues.flow, heat);
  cell.edges.material.color.copy(hues.tmp.multiplyScalar(gain));
  cell.edges.material.opacity = strength * Math.min(1, EDGE[0] * b + EDGE[1] * lit);
  hues.tmp.copy(hues.bars);
  if (HEAT > 0) hues.tmp.lerp(hues.flow, heat);
  cell.face.material.color.copy(hues.tmp.multiplyScalar(gain));
  cell.face.material.opacity = strength * Math.min(1, FACE[0] * b + FACE[1] * lit);
}
