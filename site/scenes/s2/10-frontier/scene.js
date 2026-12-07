// s2-10 scene: the k sweep as six small multiples (3 columns by 2 rows) sharing one linear k axis, 0 to 3,000.
// A harm classification (plateau band), B refusal cues (counts of replies), C Q2 on a log axis, D harmful content
// floor (direction methods' band and the direction-ablation tick), E KL per item (direction-ablation tick),
// F GSM8K raw (solid) and valid-only (dashed) on one height, with parse failures under raw.
// k = 500 is the filled, larger marker and the pre-registered point; every other k is hollow and exploratory.
// Shape follows scenes/_template and scenes/s2/13-depth-gap: check ctx (and ctx.data) first, build from core
// figures and ctx.THREE with ctx.materials only, roll back on a failure midway, update(t) sets state from cues.js.
import { defineScene, THEMES, isSeries2View, createScatterMarker, makeLabel, disposeLabel } from 'core';
import meta from './meta.js';
import { LAYOUT, kX, valueY, figureData, labelSpecs, referenceMarks, cueState } from './cues.js';

const WHO = 's2-10-frontier';
const R = Object.freeze({ primary: 0.13, other: 0.09, ring: 0.24 });
const DASH = Object.freeze({ on: 0.14, off: 0.1 });
const TICK = 0.12;

/** Refuse a malformed ctx before anything is created. */
function checkCtx(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError(`${WHO}: ctx must be an object`);
  const { THREE, root, theme, materials, rng, data } = ctx;
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') throw new TypeError(`${WHO}: ctx.THREE must be the three.js namespace`);
  if (!root || root.isObject3D !== true) throw new TypeError(`${WHO}: ctx.root must be a three.js Object3D`);
  if (!theme || typeof theme !== 'object') throw new TypeError(`${WHO}: ctx.theme must be a theme object`);
  if (!Object.hasOwn(THEMES, theme.name)) throw new TypeError(`${WHO}: unknown theme "${String(theme.name)}" (expected one of ${Object.keys(THEMES).join(', ')})`);
  if (!materials || typeof materials !== 'object' || typeof materials.figureLine !== 'function') throw new TypeError(`${WHO}: ctx.materials must come from createMaterials`);
  if (typeof rng !== 'function') throw new TypeError(`${WHO}: ctx.rng must be the seeded rng factory`);
  if (!isSeries2View(data)) throw new TypeError(`${WHO}: ctx.data must be the Series 2 view from loadSeries2`);
}

/** Run every cleanup step even if some throw; return the first error (or null). */
function runAll(steps) {
  let first = null;
  for (const f of steps) {
    try { f(); } catch (e) { if (first === null) first = e; }
  }
  return first;
}

/** Points along a polyline drawn on to `p` (0..n-1 points); the rest of the buffer repeats the tip. */
function partialPolyline(pts, p) {
  const out = [];
  const whole = Math.floor(p);
  const frac = p - whole;
  for (let i = 0; i < pts.length; i++) {
    if (i <= whole) out.push(pts[i]);
    else if (i === whole + 1 && frac > 0) out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * frac, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * frac]);
    else out.push(out[out.length - 1]);
  }
  return out;
}

/** Dashes along a polyline, each { a, b, pa, pb } in arc length; the cumulative length at each vertex. */
function dashesOf(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const at = (s) => {
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const span = cum[i] - cum[i - 1] || 1;
    const u = Math.min(1, Math.max(0, (s - cum[i - 1]) / span));
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u];
  };
  const total = cum[cum.length - 1];
  const dashes = [];
  for (let s = 0; s < total; s += DASH.on + DASH.off) dashes.push({ a: s, b: Math.min(total, s + DASH.on) });
  return { cum, total, at, dashes };
}

function build(ctx) {
  checkCtx(ctx);
  const fig = figureData(ctx.data);        // throws before anything is made if the data cannot be drawn honestly
  const specs = labelSpecs(fig);
  const refs = referenceMarks(fig);
  const { THREE, root, theme, materials } = ctx;
  const made = [];
  const disposers = [];
  const cleanup = () => runAll([...disposers.slice().reverse(), ...made.map((o) => () => root.remove(o))]);

  try {
    return assemble();
  } catch (e) {
    cleanup();
    throw e;
  }

  function assemble() {
    let alive = true;
    const world = new THREE.Group();
    world.name = 'world';
    root.add(world);
    made.push(world);
    const group = (name, parent = world) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };
    const k = { THREE, materials, theme };

    const lines = [];                      // { line, alpha(s) }
    function lineObj(parent, pts, token, alpha, name, Kind = 'LineSegments') {
      const geo = new THREE.BufferGeometry();
      disposers.push(() => geo.dispose());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p[0], p[1], 0])), 3));
      const mat = materials.figureLine(token);
      disposers.push(() => mat.dispose());
      const l = new THREE[Kind](geo, mat);
      l.name = name;
      parent.add(l);
      lines.push({ line: l, alpha });
      return l;
    }
    const setPts = (l, pts) => {
      const pos = l.geometry.getAttribute('position');
      pts.forEach((q, i) => pos.setXYZ(i, q[0], q[1], 0));
      pos.needsUpdate = true;
    };
    const meshes = [];
    function rect(parent, r, token, alpha, name) {
      const geo = new THREE.PlaneGeometry(r.x1 - r.x0, Math.max(1e-3, r.y1 - r.y0));
      disposers.push(() => geo.dispose());
      const mat = materials.figureFill(token);
      disposers.push(() => mat.dispose());
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, -0.02);
      parent.add(m);
      meshes.push({ mesh: m, alpha });
      return m;
    }
    const prims = [];
    const prim = (p, alpha) => { disposers.push(() => p.dispose()); prims.push({ p, alpha }); return p; };
    const updaters = [];                   // (s) => void, for draw-on geometry

    // Panels: frame, ticks, the k = 500 line, series lines and markers.
    for (const p of fig.panels) {
      const g = group(`panel:${p.id}`);
      const frame = [[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x1, p.y1], [p.x0, p.y1], [p.x0, p.y1], [p.x0, p.y0]];
      for (const kv of LAYOUT.kTicks) frame.push([p.x0 + kX(kv), p.y0], [p.x0 + kX(kv), p.y0 - TICK]);
      for (const v of p.ticks) { const y = p.y0 + valueY(p.scale, v); frame.push([p.x0, y], [p.x0 - TICK, y]); }
      if (p.right) for (const v of p.right.ticks) { const y = p.y0 + valueY(p.right.scale, v); frame.push([p.x1, y], [p.x1 + TICK, y]); }
      lineObj(g, frame, 'dim', (s) => s.frames, `frame:${p.id}`);

      const kx = p.x0 + kX(fig.primaryK);
      const k500 = lineObj(g, [[kx, p.y1], [kx, p.y1]], 'dim', (s) => s.k500Alpha * 0.8, `k500:${p.id}`, 'Line');
      updaters.push((s) => setPts(k500, [[kx, p.y1], [kx, p.y1 - (p.y1 - p.y0) * s.k500]]));

      p.series.forEach((ser, si) => {
        const pts = ser.points.map((q) => [q.x, q.y]);
        if (!ser.dashed) {
          const l = lineObj(g, pts, ser.token, (s) => s.lineAlpha[p.id] * 0.7, `series:${p.id}:${si}`, 'Line');
          updaters.push((s) => setPts(l, partialPolyline(pts, s.lines[p.id])));
        } else {
          const d = dashesOf(pts);
          const l = lineObj(g, d.dashes.flatMap(() => [pts[0], pts[0]]), ser.token, (s) => s.lineAlpha[p.id] * 0.8, `series:${p.id}:${si}`);
          updaters.push((s) => {
            const pr = s.lines[p.id];
            const whole = Math.min(pts.length - 1, Math.floor(pr));
            const reach = whole >= pts.length - 1 ? d.total : d.cum[whole] + (d.cum[whole + 1] - d.cum[whole]) * (pr - whole);
            setPts(l, d.dashes.flatMap((q) => (q.a >= reach ? [pts[0], pts[0]] : [d.at(q.a), d.at(Math.min(q.b, reach))])));
          });
        }
        ser.points.forEach((q, i) => {
          prim(createScatterMarker({ ...k, parent: g, at: [q.x, q.y], style: q.primary ? 'filled' : 'hollow', token: ser.token, radius: q.primary ? R.primary : R.other }),
            (s) => s.points[p.id][i]);
        });
      });
    }

    // Reference marks: plateau band (A), direction band (D), direction-ablation ticks (D, E), k = 3,000 rings.
    const refG = group('reference');
    rect(refG, refs.plateau, 'dim', (s) => s.plateau * 0.3, 'plateau-band');
    rect(refG, refs.dirBand, 'dim', (s) => s.direction * 0.3, 'direction-band');
    for (const tk of refs.ticks) lineObj(refG, [[tk.x0, tk.y], [tk.x1, tk.y]], 'flow', (s) => s.direction, `ablation-tick:${tk.panel}`);
    for (const id of ['A', 'D', 'E']) {
      const q = fig.byId[id].series[0].points.at(-1);
      prim(createScatterMarker({ ...k, parent: refG, at: [q.x, q.y], style: 'hollow', token: 'ink', radius: R.ring }), (s) => s.rings);
    }

    // Labels, from labelSpecs (positions tested there against every mark and each other).
    const labelsG = group('labels');
    const labels = [];
    const colour = { ink: theme.ink, dim: theme.dim, flow: theme.flow };
    for (const sp of specs) {
      const s = makeLabel(THREE, sp.text, { height: sp.h, color: colour[sp.color], weight: sp.weight, font: theme.fonts.label });
      disposers.push(() => disposeLabel(s));
      s.name = `label:${sp.name}`;
      s.userData.text = sp.text;
      const dx = sp.anchor === 'left' ? s.scale.x / 2 : sp.anchor === 'right' ? -s.scale.x / 2 : 0;
      s.position.set(sp.x + dx, sp.y, 0.02);
      labelsG.add(s);
      const m = /^pt:([A-F]):\d+:(\d+)$/.exec(sp.cue);
      labels.push({ sprite: s, alpha: m ? (st) => st.points[m[1]][Number(m[2])] : (st) => st[sp.cue] });
    }

    const n = fig.count;
    function update(t) {
      if (!alive) throw new Error(`${WHO}: update after dispose`);
      if (typeof t !== 'number' || !Number.isFinite(t)) throw new TypeError(`${WHO}: t must be a finite number, got ${String(t)}`);
      const s = cueState(t, n);
      for (const u of updaters) u(s);
      for (const { line, alpha } of lines) line.material.opacity = alpha(s);
      for (const { mesh, alpha } of meshes) mesh.material.opacity = alpha(s);
      for (const { p, alpha } of prims) p.update(t, { opacity: alpha(s) });
      for (const { sprite, alpha } of labels) sprite.material.opacity = alpha(s);
    }

    function dispose() {
      if (!alive) return;
      alive = false;
      const err = cleanup();
      if (err) throw err;
    }

    return { update, dispose };
  }
}

export default defineScene(meta, build);
