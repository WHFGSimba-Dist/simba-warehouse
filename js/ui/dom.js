// Pembuat elemen aman (teks selalu sebagai textContent, tidak pernah innerHTML dari data server)
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  append(el, kids);
  return el;
}

export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function wib(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d)) return null;
  return new Date(d.getTime() + 7 * 3600000); // tampilkan dalam WIB apa pun zona HP
}
const p2 = (n) => String(n).padStart(2, '0');
export function fmtDate(iso) { const d = wib(iso); return d ? d.getUTCDate() + ' ' + BULAN[d.getUTCMonth()] + ' ' + d.getUTCFullYear() : '—'; }
export function fmtTime(iso) { const d = wib(iso); return d ? p2(d.getUTCHours()) + '.' + p2(d.getUTCMinutes()) : '—'; }
export function fmtDateTime(iso) { return iso ? fmtDate(iso) + ', ' + fmtTime(iso) : '—'; }
export function fmtNum(n) { return n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('id-ID'); }
export function fmtDuration(min) {
  if (min === null || min === undefined || isNaN(min)) return '—';
  const m = Math.max(0, Math.round(min)); const hh = Math.floor(m / 60);
  return hh ? hh + ' j ' + p2(m % 60) + ' m' : m + ' m';
}
export function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join('').toUpperCase(); }
export function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/** Kosongkan lalu isi elemen; null/false diabaikan (berbeda dengan Element.append bawaan). */
export function fill(el, ...kids) { clear(el); return append(el, kids); }
/** Tambah anak; null/false diabaikan. */
export function add(el, ...kids) { return append(el, kids); }
