// Pure DOM/SVG helpers for 2D Field Guide inspectors in interactive scenes (Series 4, 5, 6).
// Zero innerHTML; builds clean themed SVG bar charts, layer-pattern strips, and KPI cards.

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svgEl(tag, attrs = {}, text = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  }
  if (text !== null) el.textContent = String(text);
  return el;
}

export function kpiRow(items) {
  const grid = document.createElement('div');
  grid.className = 'insp-grid';
  for (const it of items) {
    const card = document.createElement('div');
    card.className = 'kpi';
    const lab = document.createElement('span');
    lab.className = 'kpi-label';
    lab.textContent = it.label;
    const val = document.createElement('span');
    val.className = `kpi-val${it.tone ? ` ${it.tone}` : ''}`;
    val.textContent = it.value;
    card.append(lab, val);
    if (it.sub) {
      const sub = document.createElement('span');
      sub.className = 'kpi-sub';
      sub.textContent = it.sub;
      card.append(sub);
    }
    grid.append(card);
  }
  return grid;
}

/**
 * Horizontal to-scale bar chart from zero, with labels and right-aligned value readouts.
 * bars: [{ label, value, valueText, color, outline?, note? }]
 */
export function barChart({ bars, maxValue, title = '', width = 640, rowH = 24 }) {
  const max = Math.max(maxValue || 0, ...bars.map((b) => b.value), 1e-6);
  const topPad = title ? 20 : 4;
  const labelW = 206;
  const valW = 148;
  const barArea = width - labelW - valW - 16;
  const height = topPad + bars.length * rowH + 4;

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'insp-svg', role: 'img', 'aria-label': title || 'Comparison chart' });
  if (title) {
    svg.append(svgEl('text', { x: 0, y: 13, fill: 'var(--dim)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, title));
  }

  bars.forEach((b, i) => {
    const y = topPad + i * rowH;
    svg.append(svgEl('text', { x: 0, y: y + 14, fill: 'var(--ink2)', 'font-size': 11.5 }, b.label));
    // Track background
    svg.append(svgEl('rect', {
      x: labelW, y: y + 3, width: barArea, height: 14, rx: 3,
      fill: 'var(--bg)', stroke: 'var(--line)', 'stroke-width': 1,
    }));
    // Filled or outlined bar from zero
    const bw = Math.max(2, (b.value / max) * barArea);
    svg.append(svgEl('rect', {
      x: labelW, y: y + 3, width: bw, height: 14, rx: 3,
      fill: b.outline ? 'none' : (b.color || 'var(--flow)'),
      'fill-opacity': b.outline ? 0 : 0.85,
      stroke: b.color || 'var(--flow)',
      'stroke-width': b.outline ? 1.5 : 0,
      'stroke-dasharray': b.outline ? '4 2' : null,
    }));
    svg.append(svgEl('text', {
      x: width - 2, y: y + 14, 'text-anchor': 'end',
      fill: 'var(--ink)', 'font-size': 11.5, 'font-family': 'var(--mono)',
    }, b.valueText));
    if (b.note) {
      svg.append(svgEl('text', {
        x: labelW, y: y + 26, fill: 'var(--dim)', 'font-size': 9.5, 'font-family': 'var(--mono)',
      }, b.note));
    }
  });
  return svg;
}

/**
 * Layer-pattern tick strip (e.g. 64 layers of Qwen3.8-27B, 93 layers of Kimi K3.1 Pro, 60 layers of Gemma 4 31B).
 * ticks: array of { color, opacity?, title? }
 */
export function layerStrip({ ticks, caption = '', width = 560 }) {
  const n = Math.max(1, ticks.length);
  const gap = n > 64 ? 1.5 : 2;
  const tw = Math.max(2.5, (width - gap * (n - 1)) / n);
  const h = caption ? 40 : 22;
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${h}`, class: 'insp-svg', role: 'img', 'aria-label': caption || 'Layer strip' });
  if (caption) {
    svg.append(svgEl('text', { x: 0, y: 12, fill: 'var(--dim)', 'font-size': 10.5, 'font-family': 'var(--mono)' }, caption));
  }
  const y0 = caption ? 19 : 2;
  ticks.forEach((tk, i) => {
    const r = svgEl('rect', {
      x: i * (tw + gap), y: y0, width: tw, height: 16, rx: 1.5,
      fill: tk.color, 'fill-opacity': tk.opacity ?? 0.9,
    });
    if (tk.title) {
      const t = svgEl('title', {}, tk.title);
      r.append(t);
    }
    svg.append(r);
  });
  return svg;
}

export function noteText(text) {
  const p = document.createElement('div');
  p.className = 'insp-note mono';
  p.textContent = text;
  return p;
}
