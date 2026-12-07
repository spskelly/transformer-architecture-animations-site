// Figure marks for Series 2 charts: scatter marker with trail (s2-09), horizontal bar (s2-12), dot plot and
// brackets (s2-13). Shared rules in core/figure-kit.js (validation first, rollback on a failed build,
// theme tokens only, update is a pure function of state).

import { easeIO, easeOut } from './timeline.js';
import { checkCommon, finite, positive, vec2, text, token, oneOf, buildWith, primitive, fail, setLinePoints } from './figure-kit.js';

const MAX_DOTS = 64;
const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

/**
 * createScatterMarker({ THREE, parent, materials, theme, at: [x, y], from?: [x, y], style: 'filled'|'hollow',
 *   token?: 'ink'|'dim'|'flow'|'attention', radius? }) -> { group, update(t, { progress, opacity }), dispose() }
 * With `from`, the marker travels from `from` to `at` as easeOut(progress) and leaves a straight trail behind it.
 * Without `from` it sits at `at` and progress is ignored. Hollow is a ring (the "did not move" mark).
 */
export function createScatterMarker(o) {
  const who = 'createScatterMarker';
  checkCommon(o, who);
  const at = vec2(o.at, 'at', who);
  const from = o.from === undefined ? null : vec2(o.from, 'from', who);
  const style = oneOf(o.style, ['filled', 'hollow'], 'style', who);
  const tok = token(o.token ?? 'attention', 'token', who);
  const r = positive(o.radius ?? 0.09, 'radius', who);
  const { THREE } = o;
  return buildWith(o, (kit) => {
    const trail = from ? kit.line([from, from], 'dim') : null;
    const geo = style === 'filled' ? new THREE.CircleGeometry(r, 24) : new THREE.RingGeometry(r * 0.62, r, 24);
    const dot = kit.mesh(geo, tok);
    dot.position.set(at[0], at[1], 0.01);
    return primitive(kit, who, (read) => {
      const a = read('opacity', 1);
      kit.setOpacity(a);
      if (!from) return;
      const p = lerp(from, at, easeOut(read('progress', 1)));
      dot.position.set(p[0], p[1], 0.01);
      setLinePoints(trail, [from, p]);
    }, { hasTrail: Boolean(from) });
  });
}

/**
 * createBar({ THREE, parent, materials, theme, origin: [x, y], length, thickness?, variant: 'fill'|'outline',
 *   token?, label?, labelHeight?, createCanvas? }) -> { group, update(t, { progress, opacity }), dispose() }
 * A horizontal bar from origin to origin + length, grown as easeIO(progress). length 0 is allowed (a zero
 * effect is a real value) and draws nothing visible. The optional end label rides the bar's tip.
 */
export function createBar(o) {
  const who = 'createBar';
  checkCommon(o, who);
  const origin = vec2(o.origin, 'origin', who);
  const length = finite(o.length, 'length', who);
  if (length < 0) throw fail(who, `length must not be negative, got ${length}`, RangeError);
  const th = positive(o.thickness ?? 0.28, 'thickness', who);
  const variant = oneOf(o.variant, ['fill', 'outline'], 'variant', who);
  const tok = token(o.token ?? 'flow', 'token', who);
  if (o.label !== undefined) text(o.label, 'label', who);
  const lh = positive(o.labelHeight ?? 0.2, 'labelHeight', who);
  const { THREE } = o;
  const [x0, y0] = origin;
  const box = (w) => [[x0, y0 - th / 2], [x0 + w, y0 - th / 2], [x0 + w, y0 + th / 2], [x0, y0 + th / 2]];
  return buildWith(o, (kit) => {
    let fill = null;
    let outline = null;
    if (variant === 'fill') {
      fill = kit.mesh(new THREE.PlaneGeometry(1, th), tok);
    } else {
      outline = kit.line(box(0), tok, 'LineLoop');
    }
    const label = o.label === undefined ? null : kit.label(o.label, { height: lh, color: o.theme.ink });
    const place = (w) => {
      if (fill) {
        fill.scale.x = Math.max(w, 1e-6);
        fill.position.set(x0 + w / 2, y0, 0);
        fill.visible = w > 0;
      } else {
        setLinePoints(outline, box(w));
        outline.visible = w > 0;
      }
      if (label) label.position.set(x0 + w + 0.12 + label.scale.x / 2, y0, 0);
    };
    place(length);
    return primitive(kit, who, (read) => {
      kit.setOpacity(read('opacity', 1));
      place(length * easeIO(read('progress', 1)));
    });
  });
}

/**
 * createDotPlot({ THREE, parent, materials, theme, points: [[x, y], ...], token?, radius? })
 * -> { group, count, update(t, { reveal, opacity }), dispose() }
 * Points only, never a connecting line (s2-13: the layers between probe points were not measured).
 * Dot i shows once reveal * count > i, so reveal 0 shows none and reveal 1 shows all. 0 to 64 points.
 */
export function createDotPlot(o) {
  const who = 'createDotPlot';
  checkCommon(o, who);
  if (!Array.isArray(o.points) || o.points.length > MAX_DOTS) throw fail(who, `points must be an array of at most ${MAX_DOTS}`);
  const pts = o.points.map((p, i) => vec2(p, `points[${i}]`, who));
  const tok = token(o.token ?? 'flow', 'token', who);
  const r = positive(o.radius ?? 0.07, 'radius', who);
  const { THREE } = o;
  return buildWith(o, (kit) => {
    const dots = pts.map((p) => {
      const m = kit.mesh(new THREE.CircleGeometry(r, 20), tok);
      m.position.set(p[0], p[1], 0.01);
      return m;
    });
    return primitive(kit, who, (read) => {
      kit.setOpacity(read('opacity', 1));
      const shown = read('reveal', 1) * dots.length;
      dots.forEach((d, i) => { d.visible = shown > i; });
    }, { count: dots.length });
  });
}

/**
 * createBracket({ THREE, parent, materials, theme, from: [x, y], to: [x, y], heads: 'single'|'double', token?,
 *   head?, label?, labelHeight?, createCanvas? }) -> { group, update(t, { progress, opacity }), dispose() }
 * A straight bracket drawn on from `from` to `to` as easeIO(progress). The head at `to` appears when the line
 * arrives (progress 1); a double bracket also has a head at `from` from the start. The label sits at the middle,
 * offset to the left of the direction of travel. from and to must differ.
 */
export function createBracket(o) {
  const who = 'createBracket';
  checkCommon(o, who);
  const a = vec2(o.from, 'from', who);
  const b = vec2(o.to, 'to', who);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) throw fail(who, 'from and to must differ', RangeError);
  const heads = oneOf(o.heads, ['single', 'double'], 'heads', who);
  const tok = token(o.token ?? 'ink', 'token', who);
  const hs = positive(o.head ?? 0.12, 'head', who);
  if (o.label !== undefined) text(o.label, 'label', who);
  const lh = positive(o.labelHeight ?? 0.2, 'labelHeight', who);
  const ux = dx / len;
  const uy = dy / len;
  const headAt = (p, s) => [[p[0] - s * hs * ux - hs * 0.6 * uy, p[1] - s * hs * uy + hs * 0.6 * ux], p, p,
    [p[0] - s * hs * ux + hs * 0.6 * uy, p[1] - s * hs * uy - hs * 0.6 * ux]];
  return buildWith(o, (kit) => {
    const shaft = kit.line([a, a], tok);
    const endHead = kit.line(headAt(b, 1), tok, 'LineSegments');
    const startHead = heads === 'double' ? kit.line(headAt(a, -1), tok, 'LineSegments') : null;
    let label = null;
    if (o.label !== undefined) {
      label = kit.label(o.label, { height: lh, color: o.theme.ink });
      label.position.set((a[0] + b[0]) / 2 - uy * (lh + label.scale.x / 2), (a[1] + b[1]) / 2 + ux * lh, 0);
    }
    const apply = (read) => {
      kit.setOpacity(read('opacity', 1));
      const u = easeIO(read('progress', 1));
      setLinePoints(shaft, [a, lerp(a, b, u)]);
      endHead.visible = u >= 1;
      if (startHead) startHead.visible = u > 0;
      if (label) label.visible = u >= 1;
    };
    return primitive(kit, who, apply, { heads });
  });
}
