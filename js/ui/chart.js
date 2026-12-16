// Grafik SVG ringan tanpa library: garis (tren), batang vertikal (per tanggal), batang horizontal (perbandingan).
// Satu sumbu, garis 2px, ujung batang membulat, grid samar, tooltip saat disentuh/hover, dan tabel data untuk aksesibilitas.
import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
const fmt = (n, dec) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: dec == null ? 1 : dec });
const dayLbl = (d) => { const [, m, dd] = d.split('-'); return +dd + '/' + +m; };

function niceMax(v) {
  if (v <= 0) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Tabel data di bawah grafik (dibuka bila perlu). */
function dataTable(labels, values, unit) {
  return h('details', { class: 'ch-data' }, h('summary', null, 'Lihat data'),
    h('table', null, h('tbody', null, labels.map((l, i) => h('tr', null, h('td', null, l), h('td', null, fmt(values[i]) + (unit ? ' ' + unit : '')))))));
}

/**
 * Grafik harian. type: 'line' | 'bar'. days = ['yyyy-MM-dd'...], values = angka per hari.
 * opts: { unit, color, label }
 */
export function dailyChart(days, values, opts) {
  opts = opts || {};
  const W = 560, H = 200, L = 40, R = 12, T = 12, B = 26, iw = W - L - R, ih = H - T - B;
  const raw = Math.max(0, ...values);
  const max = opts.int ? Math.max(4, Math.ceil(raw / 4) * 4) : niceMax(raw); // bilangan bulat: garis bantu tetap bulat
  const n = days.length, step = iw / Math.max(1, n), x = (i) => L + step * i + step / 2, y = (v) => T + ih - (v / max) * ih;
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': (opts.label || 'Grafik') + ', ' + dayLbl(days[0]) + '–' + dayLbl(days[n - 1]) });
  for (let g = 0; g <= 4; g++) {
    const gv = max * g / 4, gy = y(gv);
    svg.append(sv('line', { x1: L, x2: W - R, y1: gy, y2: gy, class: 'ch-grid' }));
    const t = sv('text', { x: L - 6, y: gy + 4, 'text-anchor': 'end', class: 'ch-ax' }); t.textContent = fmt(gv, 1); svg.append(t);
  }
  const every = Math.max(1, Math.ceil(n / 8));
  days.forEach((d, i) => { if (i % every === 0 || i === n - 1) { const t = sv('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'ch-ax' }); t.textContent = dayLbl(d); svg.append(t); } });
  const col = opts.color || 'var(--c-blue)';
  if (opts.type === 'bar') {
    const bw = Math.max(3, Math.min(22, step * 0.62));
    values.forEach((v, i) => {
      if (!v) return;
      const top = y(v), hh = T + ih - top;
      svg.append(sv('path', { d: `M${x(i) - bw / 2} ${T + ih}V${top + Math.min(4, hh)}q0 -4 4 -4h${bw - 8}q4 0 4 4V${T + ih}Z`, fill: col, class: 'ch-bar' }));
    });
  } else {
    const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    svg.append(sv('polygon', { points: `${x(0)},${T + ih} ${pts} ${x(n - 1)},${T + ih}`, fill: col, 'fill-opacity': '.08' }));
    svg.append(sv('polyline', { points: pts, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (n <= 31) values.forEach((v, i) => svg.append(sv('circle', { cx: x(i), cy: y(v), r: 3, fill: '#fff', stroke: col, 'stroke-width': 2 })));
  }
  // lapisan hover: garis bantu + tooltip
  const cross = sv('line', { y1: T, y2: T + ih, class: 'ch-cross', visibility: 'hidden' });
  svg.append(cross);
  const tip = h('div', { class: 'ch-tip', hidden: true });
  const hit = sv('rect', { x: L, y: T, width: iw, height: ih, fill: 'transparent' });
  const move = (ev) => {
    const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(n - 1, Math.floor((px - L) / step)));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    tip.textContent = ''; tip.append(h('b', null, fmt(values[i]) + (opts.unit ? ' ' + opts.unit : '')), h('span', null, dayLbl(days[i])));
    tip.hidden = false; tip.style.left = (x(i) / W * 100) + '%'; tip.style.top = (y(values[i]) / H * 100) + '%';
  };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  svg.append(hit);
  const total = values.reduce((a, b) => a + Number(b || 0), 0);
  return h('div', { class: 'ch-wrap' }, total ? null : h('div', { class: 'ch-empty' }, 'Belum ada data pada rentang ini'), h('div', { class: 'ch-box' }, svg, tip), dataTable(days.map(dayLbl), values, opts.unit));
}

/** Batang horizontal untuk perbandingan (mis. per Checker). rows: [{label, value}] */
export function hbarChart(rows, opts) {
  opts = opts || {};
  if (!rows.length) return h('div', { class: 'ch-empty static' }, 'Belum ada data pada rentang ini');
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('div', { class: 'ch-h' }, rows.map((r) => h('div', { class: 'ch-hr', title: r.label + ': ' + fmt(r.value) + (opts.unit ? ' ' + opts.unit : '') },
    h('span', { class: 'l' }, r.label),
    h('span', { class: 'track' }, h('span', { class: 'fill', style: { width: Math.max(2, r.value / max * 100) + '%', background: opts.color || 'var(--c-navy)' } })),
    h('b', null, fmt(r.value) + (opts.unit ? ' ' + opts.unit : '')))));
}
