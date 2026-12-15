// Daftar responsif: tabel di desktop, kartu (maks. 3–4 baris) di HP (§25.7.6)
import { h, add } from './dom.js';
import { icon } from './icons.js';
import { emptyState } from './feedback.js';

/**
 * dataList({ columns:[{label, render(row)|key, cls}], card(row)→{title, pill, lines:[..], actions:[Node]}, rows, actions(row)→[Node], empty })
 */
export function dataList({ columns, card, rows, actions, empty }) {
  const wrap = h('div', { class: 'dlist card' });
  if (!rows || !rows.length) { add(wrap, empty || emptyState()); return wrap; }
  const thead = h('thead', null, h('tr', null, columns.map((c) => h('th', { scope: 'col' }, c.label)), actions ? h('th', { class: 'act' }, h('span', { class: 'sr' }, 'Tindakan')) : null));
  const tbody = h('tbody', null, rows.map((r) => h('tr', null,
    columns.map((c) => h('td', { class: c.cls || null }, c.render ? c.render(r) : (r[c.key] === '' || r[c.key] === null || r[c.key] === undefined ? '—' : String(r[c.key])))),
    actions ? h('td', { class: 'act' }, actions(r)) : null)));
  add(wrap, h('table', { class: 'dtable' }, thead, tbody));
  add(wrap, h('div', { class: 'dcards' }, rows.map((r) => {
    const c = card(r);
    return h('div', { class: 'dcard' },
      h('div', { class: 'row1' }, h('b', null, c.title), c.pill || null),
      (c.lines || []).filter(Boolean).slice(0, 3).map((l) => h('div', { class: 'meta' }, l)),
      actions ? h('div', { class: 'acts' }, actions(r, true)) : null);
  })));
  return wrap;
}

export function pager({ page, pageSize, total }, onPage) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(total, page * pageSize);
  return h('div', { class: 'pager' },
    h('span', null, total ? from + '–' + to + ' dari ' + total.toLocaleString('id-ID') : '0 data'),
    h('span', { style: { display: 'flex', gap: '6px' } },
      h('button', { class: 'btn btn-outline', type: 'button', disabled: page <= 1, 'aria-label': 'Sebelumnya', onclick: () => onPage(page - 1) }, icon('chevronLeft')),
      h('button', { class: 'btn btn-outline', type: 'button', disabled: page >= pages, 'aria-label': 'Berikutnya', onclick: () => onPage(page + 1) }, icon('chevronRight'))));
}

export function activePill(active) {
  return h('span', { class: 'pill ' + (active ? 'ok' : 'off') }, active ? 'Aktif' : 'Nonaktif');
}

export function searchBox(placeholder, onInput, value) {
  const inp = h('input', { class: 'input', type: 'search', placeholder, value: value || '', 'aria-label': placeholder });
  inp.addEventListener('input', () => onInput(inp.value));
  return h('div', { class: 'search' }, icon('search'), inp);
}
