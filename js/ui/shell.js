// Kerangka staf: sidebar (desktop) / laci + navigasi bawah (HP), topbar, banner sinyal
import { h, clear, initials, fill, add } from './dom.js';
import { icon } from './icons.js';
import { visibleMenu, BOTTOM, findItem, TONE } from '../menu.js';
import { session } from '../store.js';
import { net } from '../api.js';
import { CONFIG } from '../config.js';
import { dialog } from './feedback.js';

let els = null;

export function mountShell(root) {
  const boot = session.boot();
  const u = boot.user;
  const side = h('aside', { class: 'side', 'aria-label': 'Menu utama' });
  const drawerBg = h('div', { class: 'drawer-bg', onclick: closeDrawer });
  const title = h('h1', null, 'SIMBA');
  const banner = h('div', { class: 'netbanner', hidden: true, role: 'status' }, icon('wifiOff'), h('span', null, 'Sinyal lemah — data yang tampil mungkin belum terbaru.'));
  const content = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  const bottom = h('nav', { class: 'bottomnav', 'aria-label': 'Navigasi bawah' });
  const env = boot.env && boot.env !== 'PRODUCTION' ? h('span', { class: 'envbadge' }, boot.env === 'STAGING' ? 'STAGING' : CONFIG.ENV) : null;
  const userChip = h('button', { class: 'userchip', type: 'button', 'aria-label': 'Akun Saya', onclick: () => { location.hash = '#/akun'; } },
    h('span', { class: 'avatar' }, initials(u.full_name)), h('span', { style: { textAlign: 'left' } }, h('b', null, u.full_name), h('small', null, u.role_label)));
  const top = h('header', { class: 'top' },
    h('button', { class: 'iconbtn menu-btn', type: 'button', 'aria-label': 'Buka menu', onclick: openDrawer, style: { display: 'none' } }, icon('menu')),
    title, h('div', { class: 'sp' }), env, userChip);
  const main = h('div', { class: 'main' }, top, banner, content, bottom);
  fill(root, h('div', { class: 'shell' }, side, drawerBg, main));

  // side
  add(side, h('div', { class: 'brand' },
    h('span', { class: 'chip' }, h('img', { src: 'assets/logo/simba-logo.webp', alt: 'Simba' })),
    h('span', null, h('b', null, 'SIMBA'), h('small', null, 'Warehouse'))));
  visibleMenu(boot).forEach((g) => {
    if (g.group) add(side, h('div', { class: 'nav-group' }, g.group));
    g.items.forEach((it) => add(side, h('a', { class: 'nav-item tone-' + (TONE[g.group] || 'purple') + (it.soon ? ' is-soon' : ''), href: '#' + it.route, dataset: { id: it.id }, title: it.soon ? it.label + ' — sedang dibangun' : null, onclick: closeDrawer },
      h('span', { class: 'ni' }, icon(it.icon, null, { duo: true })), h('span', null, it.label), it.soon ? h('span', { class: 'soon', 'aria-label': 'sedang dibangun' }) : null)));
  });
  add(side, h('a', { class: 'nav-item tone-purple', href: '#/akun', dataset: { id: 'akun' }, onclick: closeDrawer }, h('span', { class: 'ni' }, icon('user', null, { duo: true })), h('span', null, 'Akun Saya')));
  add(side, h('div', { class: 'foot' }, 'SIMBA Warehouse · ' + (boot.version || '')));

  // bottom nav (HP)
  (BOTTOM[u.role] || []).forEach((id) => {
    if (!id) { add(bottom, h('span')); return; }
    if (id === 'more') { add(bottom, h('a', { href: 'javascript:void 0', onclick: (e) => { e.preventDefault(); openDrawer(); } }, icon('menu'), 'Lainnya')); return; }
    if (id === 'akun') { add(bottom, h('a', { href: '#/akun', dataset: { id: 'akun' } }, icon('user'), 'Akun')); return; }
    const it = findItem(id);
    if (!it) return;
    const short = { dashboard: 'Dashboard', monitoring: 'Monitoring', loading: 'Loading', release: 'Release', reports: 'Reports', 'c-tugas': 'Tugas', 'c-antrean': 'Antrean', 'c-handover': 'Handover', receiving: 'Receiving', 'receiving-list': 'Riwayat', putaway: 'Putaway', 'p-kendaraan': 'Kendaraan', 'p-kontainer': 'Kontainer' }[id] || it.label;
    add(bottom, h('a', { href: '#' + it.route, dataset: { id } }, icon(it.icon), short));
  });

  const mq = window.matchMedia('(max-width: 767px)');
  const applyMq = () => { top.querySelector('.menu-btn').style.display = mq.matches ? 'grid' : 'none'; };
  mq.addEventListener('change', applyMq); applyMq();
  net.on((ok) => { banner.hidden = ok; });

  els = { side, drawerBg, title, content, bottom };
  return els;
}

export function shellMounted() { return !!(els && document.body.contains(els.content)); }
export function setTitle(t) { if (els) els.title.textContent = t; document.title = t + ' — SIMBA Warehouse'; }
export function setActive(id) {
  if (!els) return;
  [...els.side.querySelectorAll('.nav-item'), ...els.bottom.querySelectorAll('a')].forEach((a) => a.classList.toggle('on', a.dataset.id === id));
}
export function contentEl() { return els && els.content; }
function openDrawer() { if (els) { els.side.classList.add('open'); els.drawerBg.classList.add('open'); } }
function closeDrawer() { if (els) { els.side.classList.remove('open'); els.drawerBg.classList.remove('open'); } }
export function resetShell() { els = null; }
export { dialog };
