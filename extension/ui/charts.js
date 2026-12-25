// Small SVG charts: one line series, and signed monthly bars. Colours come from CSS variables.
import { el, fmt } from './common.js';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

// Drawn at the host's real width, so text keeps its size in a narrow window.
function frame(host, height, label) {
  const W = host.clientWidth || 760;
  const root = svg('svg', { viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': label });
  const tip = el('div', 'tip');
  tip.hidden = true;
  host.replaceChildren(root, tip);
  const show = (x, text) => {
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max((x / W) * 100, 12), 88)}%`;
  };
  return { root, tip, show, W };
}

function niceTicks(min, max, count = 4) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw);
  const ticks = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) ticks.push(v);
  return ticks;
}

export function lineChart(host, rows, label) {
  const H = 260, left = 48, right = 8, top = 10, bottom = 24;
  const { root, tip, show, W } = frame(host, H, label);
  const every = Math.max(1, Math.ceil(rows.length / 700));
  const points = rows.filter((_, i) => i % every === 0 || i === rows.length - 1);
  const closes = points.map((r) => r.close);
  const ticks = niceTicks(Math.min(...closes), Math.max(...closes));
  const x = (i) => left + (i / Math.max(points.length - 1, 1)) * (W - left - right);
  const y = (v) => top + (1 - (v - ticks[0]) / (ticks.at(-1) - ticks[0] || 1)) * (H - top - bottom);

  for (const v of ticks) {
    root.append(svg('line', { x1: left, x2: W - right, y1: y(v), y2: y(v), class: 'grid' }),
      svg('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt.price(v)));
  }
  for (const [i, anchor] of [[0, 'start'], [Math.floor((points.length - 1) / 2), 'middle'], [points.length - 1, 'end']]) {
    root.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': anchor }, fmt.date(points[i].date)));
  }
  root.append(svg('path', { class: 'line', d: points.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.close).toFixed(1)}`).join('') }));
  const cross = svg('line', { class: 'cross', y1: top, y2: H - bottom, visibility: 'hidden' });
  const dot = svg('circle', { class: 'dot', r: 4, visibility: 'hidden' });
  root.append(cross, dot);
  root.addEventListener('pointermove', (event) => {
    const box = root.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const i = Math.min(points.length - 1, Math.max(0, Math.round(((px - left) / (W - left - right)) * (points.length - 1))));
    for (const [node, attrs] of [[cross, { x1: x(i), x2: x(i) }], [dot, { cx: x(i), cy: y(points[i].close) }]]) {
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      node.setAttribute('visibility', 'visible');
    }
    show(x(i), `${fmt.date(points[i].date)}: ${fmt.price(points[i].close)}`);
  });
  root.addEventListener('pointerleave', () => {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
  });
}

export function monthBars(host, phases, label, describe) {
  const H = 190, left = 48, right = 8, top = 16, bottom = 24;
  const { root, tip, show, W } = frame(host, H, label);
  const max = Math.max(...phases.map((p) => Math.abs(p.typical)), 0.01);
  const zero = top + (H - top - bottom) / 2;
  const scale = (H - top - bottom) / 2 / max;
  const slot = (W - left - right) / 12;
  for (const v of [max, 0, -max]) {
    root.append(svg('line', { x1: left, x2: W - right, y1: zero - v * scale, y2: zero - v * scale, class: 'grid' }),
      svg('text', { x: left - 6, y: zero - v * scale + 4, 'text-anchor': 'end' }, fmt.percent(v)));
  }
  phases.forEach((p, i) => {
    const gap = Math.min(6, slot / 6), x = left + i * slot + gap, w = slot - 2 * gap, h = Math.abs(p.typical) * scale, r = Math.min(4, h);
    // Rounded at the data end, square on the baseline.
    const d = p.typical >= 0
      ? `M${x} ${zero}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`
      : `M${x} ${zero}v${h - r}q0 ${r} ${r} ${r}h${w - 2 * r}q${r} 0 ${r} ${-r}v${-(h - r)}z`;
    const bar = svg('path', { d, class: p.typical >= 0 ? 'pos' : 'neg' });
    const hit = svg('rect', { x: left + i * slot, y: top, width: slot, height: H - top - bottom, fill: 'transparent' });
    hit.addEventListener('pointerenter', () => show(x + w / 2, describe(p)));
    hit.addEventListener('pointerleave', () => { tip.hidden = true; });
    root.append(bar, hit, svg('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle' }, slot < 44 ? String(p.month) : fmt.month(p.month)));
  });
}

// A bare line for list rows. The text beside it carries the numbers.
export function sparkline(closes, label) {
  const W = 96, H = 28;
  const min = Math.min(...closes), span = Math.max(...closes) - min || 1;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': label });
  root.append(svg('polyline', {
    class: 'spark',
    points: closes.map((c, i) => `${(2 + (i / (closes.length - 1)) * (W - 4)).toFixed(1)},${(H - 2 - ((c - min) / span) * (H - 4)).toFixed(1)}`).join(' '),
  }));
  return root;
}
