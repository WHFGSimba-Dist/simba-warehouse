// Halaman untuk modul yang dibangun di tahap berikutnya (bukan fitur final)
import { h, add } from '../ui/dom.js';
import { session } from '../store.js';

export function render(ctx) {
  const u = session.user();
  const isDash = ctx.path === '/dashboard';
  const truck = h('div', { class: 'truck', 'aria-hidden': 'true' });
  truck.innerHTML = '<svg viewBox="0 0 220 90"><line x1="0" y1="80" x2="220" y2="80" stroke="#E4E4F2" stroke-width="3"/><g><animateTransform attributeName="transform" type="translate" values="-150 0;230 0" dur="5s" repeatCount="indefinite"/><rect x="0" y="34" width="96" height="40" rx="6" fill="#5B3CC4"/><rect x="10" y="46" width="50" height="6" rx="3" fill="#FFC21A"/><rect x="96" y="44" width="34" height="30" rx="6" fill="#E8202A"/><rect x="112" y="50" width="12" height="9" rx="2" fill="#fff" fill-opacity=".85"/><circle cx="24" cy="78" r="8" fill="#0F1E4A"/><circle cx="112" cy="78" r="8" fill="#0F1E4A"/></g></svg>';
  add(ctx.el, h('div', { class: 'card soon-card' }, truck,
    h('h2', { style: { fontSize: '22px', fontWeight: 800 } }, isDash ? 'Selamat datang, ' + u.full_name : 'Modul sedang dibangun'),
    h('p', { class: 'muted', style: { maxWidth: '520px' } }, isDash
      ? 'Dashboard lengkap (KPI, Live Gudang 10 Pintu Loading, alur status) dibangun pada Tahap 7 setelah modul operasional selesai.'
      : 'Halaman ini termasuk modul yang dikerjakan pada tahap berikutnya sesuai rencana Desain Teknis. Seluruh modul go-live bersamaan.'),
    h('a', { class: 'btn btn-outline', href: '#/akun' }, 'Buka Akun Saya')));
}
