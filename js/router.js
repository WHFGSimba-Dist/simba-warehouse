// Router hash + penjaga peran. Keamanan tetap di backend; penjaga ini hanya untuk tampilan.
import { session } from './store.js';
import { mountShell, shellMounted, setTitle, setActive, contentEl, resetShell } from './ui/shell.js';
import { HOME, MENU } from './menu.js';
import { h, clear, add } from './ui/dom.js';
import { skeletonRows } from './ui/feedback.js';

const ROUTES = [
  { path: '/masuk', public: true, load: () => import('./pages/login.js') },
  { path: '/ganti-password', bare: true, load: () => import('./pages/password.js') },
  { path: '/akun', id: 'akun', title: 'Akun Saya', load: () => import('./pages/account.js') },
  { path: '/dashboard', id: 'dashboard', title: 'Dashboard', perm: 'dashboard.view', load: () => import('./pages/insight.js') },
  { path: '/reports', id: 'reports', title: 'Reports & Ekspor', perm: 'report.export', load: () => import('./pages/insight.js') },
  { path: '/audit', id: 'audit', title: 'Audit Log', perm: 'audit.view', load: () => import('./pages/insight.js') },
  { path: '/status-sistem', id: 'status-sistem', title: 'Status Sistem', perm: 'system.admin', load: () => import('./pages/insight.js') },
  { path: '/users', id: 'users', title: 'User Management', perm: 'user.manage', load: () => import('./pages/users.js') },
  { path: '/akun-ekspedisi', id: 'akun-ekspedisi', title: 'Akun Ekspedisi', perm: 'expAccount.manage', load: () => import('./pages/users.js') },
  { path: '/master/pengajuan', id: 'pengajuan', title: 'Pengajuan Perubahan', perm: ['master.propose', 'master.approve'], load: () => import('./pages/proposals.js') },
  { path: '/master/impor', id: 'impor', title: 'Impor Excel', perm: 'master.import', load: () => import('./pages/import.js') },
  { path: '/master', id: 'master', title: 'Master Data', perm: ['master.view', 'master.write', 'tariff.view'], load: () => import('./pages/master.js') },
  { path: '/master/:type', id: 'master', title: 'Master Data', perm: ['master.view', 'master.write', 'tariff.view'], load: () => import('./pages/master.js') },
  { path: '/monitoring', id: 'monitoring', title: 'Delivery Monitoring', perm: 'delivery.view', load: () => import('./pages/monitoring.js') },
  { path: '/monitoring/:id', id: 'monitoring', title: 'Detail Kendaraan', perm: 'delivery.view', load: () => import('./pages/monitoring.js') },
  { path: '/registrasi', id: 'registrasi', title: 'Kotak Masuk Registrasi', perm: 'intake.manage', load: () => import('./pages/outbound.js') },
  { path: '/planning', id: 'planning', title: 'Delivery Planning', perm: ['plan.view', 'plan.write'], load: () => import('./pages/outbound.js') },
  { path: '/tugas-checker', id: 'tugas-checker', title: 'Tugas Checker', perm: 'checker.assign', load: () => import('./pages/outbound.js') },
  { path: '/loading', id: 'loading', title: 'Loading Management', perm: 'loading.viewSummary', load: () => import('./pages/outbound.js') },
  { path: '/loading-complete', id: 'loading-complete', title: 'Loading Complete', perm: 'loading.viewSummary', load: () => import('./pages/outbound.js') },
  { path: '/spb', id: 'spb', title: 'SPB / Nomor Pengiriman', perm: ['spb.write', 'spb.view'], load: () => import('./pages/outbound.js') },
  { path: '/release', id: 'release', title: 'Truck Release', perm: 'release.do', load: () => import('./pages/outbound.js') },
  { path: '/c/tugas', id: 'c-tugas', title: 'Tugas Saya', perm: 'checker.selfTake', load: () => import('./pages/checker.js') },
  { path: '/c/antrean', id: 'c-antrean', title: 'Antrean READY PL', perm: 'checker.selfTake', load: () => import('./pages/checker.js') },
  { path: '/c/handover', id: 'c-handover', title: 'Handover', perm: 'handover.use', load: () => import('./pages/checker.js') },
  { path: '/c/loading/:id', id: 'c-tugas', title: 'Loading', perm: 'checker.selfTake', load: () => import('./pages/checker.js') },
  { path: '/inapan', id: 'inapan', title: 'Inapan / Bongkaran', perm: 'inapan.view', load: () => import('./pages/postrelease.js') },
  { path: '/inapan/manual', id: 'inapan-manual', nav: 'inapan', title: 'Inapan Manual', perm: 'inapan.manual', load: () => import('./pages/postrelease.js') },
  { path: '/inapan/container', id: 'container', title: 'Container Monitoring', perm: 'container.view', load: () => import('./pages/postrelease.js') },
  { path: '/inapan/container/:id', id: 'container-detail', nav: 'container', title: 'Detail Container', perm: 'container.view', load: () => import('./pages/postrelease.js') },
  { path: '/inapan/:id', id: 'inapan-detail', nav: 'inapan', title: 'Detail Inapan', perm: 'inapan.view', load: () => import('./pages/postrelease.js') },
  { path: '/p/kendaraan', id: 'p-kendaraan', title: 'Kendaraan', perm: 'inapan.view', load: () => import('./pages/postrelease.js') },
  { path: '/p/kendaraan/:id', id: 'p-kendaraan-detail', nav: 'p-kendaraan', title: 'Detail Kendaraan', perm: 'inapan.view', load: () => import('./pages/postrelease.js') },
  { path: '/p/kontainer', id: 'p-kontainer', title: 'Kontainer', perm: 'container.view', load: () => import('./pages/postrelease.js') },
  { path: '/p/kontainer/:id', id: 'p-kontainer-detail', nav: 'p-kontainer', title: 'Detail Kontainer', perm: 'container.view', load: () => import('./pages/postrelease.js') },
  { path: '/receiving/baru', id: 'receiving', title: 'Receiving', perm: 'receiving.write', load: () => import('./pages/inbound.js') },
  { path: '/receiving', id: 'receiving-list', title: 'Riwayat Receiving', perm: ['receiving.view', 'receiving.write'], load: () => import('./pages/inbound.js') },
  { path: '/receiving/:id', id: 'receiving-detail', nav: 'receiving-list', title: 'Detail Receiving', perm: ['receiving.view', 'receiving.write'], load: () => import('./pages/inbound.js') },
  { path: '/putaway', id: 'putaway', title: 'Putaway', perm: ['putaway.write', 'receiving.view'], load: () => import('./pages/inbound.js') },
  { path: '/master/special/baru', id: 'special-new', nav: 'receiving', title: 'Registrasi Special / Export', perm: 'special.register', load: () => import('./pages/inbound.js') },
  { path: '/settings', id: 'settings', title: 'System Settings', perm: ['settings.write', 'settings.view'], load: () => import('./pages/settings.js') },
  { path: '*', title: 'Segera', load: () => import('./pages/placeholder.js') }
];

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const r of ROUTES) {
    if (r.path === '*') continue;
    const rp = r.path.split('/').filter(Boolean);
    if (rp.length !== parts.length) continue;
    const params = {};
    if (rp.every((s, i) => (s.startsWith(':') ? ((params[s.slice(1)] = decodeURIComponent(parts[i])), true) : s === parts[i]))) return { r, params };
  }
  return { r: ROUTES[ROUTES.length - 1], params: {} };
}

function homeOf(boot) { return HOME[boot.user.role] || '/dashboard'; }

let cleanup = null;
let navSeq = 0;

export async function navigate() {
  const seq = ++navSeq;
  const raw = (location.hash || '#/').slice(1) || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  const boot = session.boot();
  if (!boot && path !== '/masuk') { location.replace('#/masuk'); return; }
  if (boot && path === '/masuk') { location.replace('#' + homeOf(boot)); return; }
  if (boot && boot.user.must_change_password && path !== '/ganti-password') { location.replace('#/ganti-password'); return; }
  if (boot && (path === '/' || path === '')) { location.replace('#' + homeOf(boot)); return; }
  const { r, params } = match(path);
  if (cleanup) { try { cleanup(); } catch (e) { /* abaikan */ } cleanup = null; }
  document.querySelectorAll('.overlay').forEach((o) => o.remove()); // dialog tidak ikut pindah halaman
  const app = document.getElementById('app');
  let mountEl;
  if (r.public || r.bare) { resetShell(); mountEl = clear(app); }
  else {
    if (!shellMounted()) mountShell(app);
    mountEl = clear(contentEl());
    let mi = null;
    MENU.forEach((g) => g.items.forEach((it) => { if (it.route === path) mi = it; }));
    setActive(r.nav || r.id || (mi && mi.id) || '');
    setTitle(r.path === '*' && mi ? mi.label : (r.title || 'SIMBA'));
    if (r.perm && !session.can(r.perm)) { add(mountEl, forbidden()); return; }
    add(mountEl, skeletonRows(6));
  }
  const mod = await r.load();
  if (seq !== navSeq) return;
  if (!(r.public || r.bare)) clear(mountEl);
  const ctx = { params, query, path, el: mountEl, setTitle, boot, route: r };
  cleanup = (await mod.render(ctx)) || null;
  if (!(r.public || r.bare)) { decorateHead(mountEl, path); window.scrollTo(0, 0); }
}

// v1.3: gambar 3D di kepala halaman (dekoratif) sesuai menu; detail/sub-halaman memakai gambar induknya
const HEAD_ART = { '/planning': 'rute', '/monitoring': 'ic_delivery', '/registrasi': 'checklist', '/tugas-checker': 'petugas', '/c/tugas': 'petugas', '/c/antrean': 'ic_loading', '/c/handover': 'petugas2',
  '/loading': 'dock', '/loading-complete': 'ic_picking', '/spb': 'checklist', '/release': 'truk_dist', '/receiving/baru': 'scan_check', '/receiving': 'ic_receiving', '/putaway': 'forklift',
  '/inapan': 'ic_inapan', '/inapan/container': 'kontainer', '/p/kendaraan': 'truk_dist', '/p/kontainer': 'kontainer_simba', '/master': 'rak', '/master/pengajuan': 'checklist', '/master/impor': 'karton',
  '/reports': 'monitor', '/audit': 'checklist', '/users': 'petugas2', '/akun-ekspedisi': 'truk_kota', '/status-sistem': 'monitor', '/settings': 'ic_warehouse', '/akun': 'petugas2' };
function decorateHead(el, path) {
  const ph = el.querySelector('.page-head'); if (!ph || ph.querySelector('.ph-art')) return;
  const key = Object.keys(HEAD_ART).filter((k) => path === k || path.startsWith(k + '/')).sort((a, b) => b.length - a.length)[0];
  if (!key) return;
  ph.classList.add('has-art');
  ph.prepend(h('img', { class: 'ph-art art-float', src: 'assets/3d/' + HEAD_ART[key] + '.webp', alt: '', 'aria-hidden': 'true' }));
}

function forbidden() {
  return h('div', { class: 'card pad empty' }, h('b', null, 'Akses Ditolak'), h('div', null, 'Anda tidak memiliki akses ke halaman ini.'),
    h('a', { class: 'btn btn-outline', href: '#/' }, 'Kembali ke Beranda'));
}

export function startRouter() {
  window.addEventListener('hashchange', navigate);
  session.onChange((s) => { if (!s) resetShell(); });
  navigate();
}
