// Figure axes: a value axis built from a scale (ticks, tick labels, title) and the Series 2 vertical layer
// axis (all 36 layers, zero-based labels, no elision). Browser canvas for labels (tests inject createCanvas).
// Shared rules in core/figure-kit.js.

import { linearScale, logScale, formatSci } from './charts.js';
import { checkCommon, finite, positive, vec2, text, oneOf, buildWith, primitive, fail } from './figure-kit.js';

const MAX_TICKS = 32;

/**
 * createAxis({ THREE, parent, materials, theme, scale: { type: 'linear'|'log', min, max }, length, orientation: 'x'|'y',
 *   origin?: [x, y], ticks: number[], format?: (v) => string, title, tickSize?, labelHeight?, createCanvas? })
 * -> { group, pos(v), update(t, { opacity }), dispose() }
 * pos(v) is the world coordinate along the axis (x for 'x', y for 'y'), from the same scale, so out-of-range values
 * throw instead of being clamped. Ticks must lie in [min, max] and be strictly ascending (no duplicates); zero ticks
 * draws the line and title only. Log axes default to formatSci labels.
 */
export function createAxis(o) {
  const who = 'createAxis';
  checkCommon(o, who);
  const { scale, ticks, title, format } = o;
  if (!scale || typeof scale !== 'object') throw fail(who, 'scale must be { type, min, max }');
  oneOf(scale.type, ['linear', 'log'], 'scale.type', who);
  const length = positive(o.length, 'length', who);
  const orientation = oneOf(o.orientation, ['x', 'y'], 'orientation', who);
  const origin = vec2(o.origin ?? [0, 0], 'origin', who);
  const tickSize = positive(o.tickSize ?? 0.12, 'tickSize', who);
  const labelHeight = positive(o.labelHeight ?? 0.22, 'labelHeight', who);
  text(title, 'title', who);
  let map;
  try {
    map = (scale.type === 'log' ? logScale : linearScale)({ min: scale.min, max: scale.max, size: length });
  } catch (e) { throw fail(who, e.message, RangeError); }
  if (!Array.isArray(ticks) || ticks.length > MAX_TICKS) throw fail(who, `ticks must be an array of at most ${MAX_TICKS} numbers`);
  ticks.forEach((v, i) => {
    finite(v, `ticks[${i}]`, who);
    if (i > 0 && v <= ticks[i - 1]) throw fail(who, `ticks must be strictly ascending (ticks[${i}] = ${v} after ${ticks[i - 1]})`, RangeError);
    if (v < scale.min || v > scale.max) throw fail(who, `ticks[${i}] = ${v} is outside [${scale.min}, ${scale.max}]`, RangeError);
  });
  const fmt = format ?? (scale.type === 'log' ? formatSci : (v) => String(v));
  if (typeof fmt !== 'function') throw fail(who, 'format must be a function');
  const tickText = ticks.map((v, i) => {
    const s = fmt(v);
    if (typeof s !== 'string' || s === '') throw fail(who, `format(ticks[${i}]) must return a non-empty string, got ${JSON.stringify(s)}`);
    return s;
  });

  const at = (u, off = 0) => (orientation === 'x' ? [origin[0] + u, origin[1] + off] : [origin[0] + off, origin[1] + u]);
  return buildWith(o, (kit) => {
    kit.line([at(0), at(length)], 'dim');
    if (ticks.length > 0) kit.line(ticks.flatMap((v) => [at(map(v)), at(map(v), -tickSize)]), 'dim', 'LineSegments');
    ticks.forEach((v, i) => {
      const s = kit.label(tickText[i], { height: labelHeight, color: o.theme.dim });
      const gap = tickSize + labelHeight * 0.9;
      const p = orientation === 'x' ? at(map(v), -gap) : at(map(v), -(tickSize + 0.12 + s.scale.x / 2));
      s.position.set(p[0], p[1], 0);
    });
    const t = kit.label(title, { height: labelHeight * 1.1, color: o.theme.ink });
    const tp = orientation === 'x' ? at(length / 2, -(tickSize + labelHeight * 2.4)) : at(length + labelHeight * 1.4, 0);
    t.position.set(tp[0], tp[1], 0);
    const pos = (v) => (orientation === 'x' ? origin[0] : origin[1]) + map(v);
    return primitive(kit, who, (read) => kit.setOpacity(read('opacity', 1)), { pos, tickCount: ticks.length });
  });
}

/**
 * createLayerAxis({ THREE, parent, materials, theme, layers? = 36, length, origin?, direction? = 'up', title?,
 *   labelHeight?, createCanvas? }) -> { group, layerY(L), labelCount, update(t, { opacity }), dispose() }
 * A vertical axis with one label per layer, zero-based ("0" to "35"), every layer labelled (no elision option
 * exists, by design: s2-13 must show the empty layers 0 to 17). layerY(L) is the centre of layer L's band;
 * L must be an integer layer.
 */
export function createLayerAxis(o) {
  const who = 'createLayerAxis';
  checkCommon(o, who);
  const layers = o.layers ?? 36;
  if (!Number.isInteger(layers) || layers < 1 || layers > 36) throw fail(who, `layers must be an integer 1..36, got ${String(layers)}`, RangeError);
  const length = positive(o.length, 'length', who);
  const origin = vec2(o.origin ?? [0, 0], 'origin', who);
  const direction = oneOf(o.direction ?? 'up', ['up', 'down'], 'direction', who);
  const labelHeight = positive(o.labelHeight ?? 0.18, 'labelHeight', who);
  if (o.title !== undefined) text(o.title, 'title', who);
  if ('every' in o || 'elide' in o) throw fail(who, 'every layer is labelled; there is no elision option');
  const pitch = length / layers;
  const sign = direction === 'up' ? 1 : -1;
  const layerY = (L) => {
    if (!Number.isInteger(L) || L < 0 || L >= layers) throw fail(who, `layer must be an integer 0..${layers - 1}, got ${String(L)}`, RangeError);
    return origin[1] + sign * (L + 0.5) * pitch;
  };
  return buildWith(o, (kit) => {
    kit.line([origin, [origin[0], origin[1] + sign * length]], 'dim');
    const ticks = [];
    for (let L = 0; L < layers; L++) ticks.push([origin[0], layerY(L)], [origin[0] - 0.08, layerY(L)]);
    kit.line(ticks, 'dim', 'LineSegments');
    for (let L = 0; L < layers; L++) {
      const s = kit.label(String(L), { height: labelHeight, color: o.theme.dim });
      s.position.set(origin[0] - 0.14 - s.scale.x / 2, layerY(L), 0);
    }
    if (o.title !== undefined) {
      const t = kit.label(o.title, { height: labelHeight * 1.2, color: o.theme.ink });
      t.position.set(origin[0], origin[1] + sign * (length + labelHeight * 1.6), 0);
    }
    return primitive(kit, who, (read) => kit.setOpacity(read('opacity', 1)), { layerY, labelCount: layers });
  });
}
