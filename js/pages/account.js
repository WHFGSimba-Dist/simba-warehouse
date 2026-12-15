// Akun Saya: profil, ganti password, pasang ke layar utama, keluar
import { h, fmtDateTime, initials, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { session } from '../store.js';
import { dialog, confirmBox } from '../ui/feedback.js';
import { passwordForm } from './password.js';
import { net } from '../api.js';

export function render(ctx) {
  const u = session.user();
  const row = (k, v) => h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderBottom: '1px solid var(--border)' } }, h('span', { class: 'muted' }, k), h('b', { style: { textAlign: 'right' } }, v || '—'));
  const avg = () => { const t = net.timings.slice(-20); return t.length ? Math.round(t.reduce((a, b) => a + b.total, 0) / t.length) + ' ms (rata-rata ' + t.length + ' permintaan terakhir)' : 'Belum ada data'; };
  add(ctx.el, 
    h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Akun Saya'), h('p', null, 'Informasi akun dan keamanan.'))),
    h('div', { style: { display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))' } },
      h('div', { class: 'card pad' },
        h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '10px' } }, h('span', { class: 'avatar', style: { width: '52px', height: '52px', fontSize: '18px' } }, initials(u.full_name)),
          h('div', null, h('b', { style: { fontSize: '18px' } }, u.full_name), h('div', { class: 'muted' }, u.role_label))),
        row('Username', u.username), row('Email', u.email), u.expedition_name ? row('Ekspedisi', u.expedition_name) : null,
        row('Login Terakhir', fmtDateTime(u.last_login_at)), row('Kecepatan koneksi', avg())),
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('b', { style: { fontSize: '16px' } }, 'Keamanan'),
        h('button', { class: 'btn btn-outline', type: 'button', onclick: () => { const d = dialog({ title: 'Ganti Password', body: passwordForm(() => d.close(), false) }); } }, icon('key'), u.has_password ? 'Ganti Password' : 'Password diatur oleh Admin'),
        h('button', { class: 'btn btn-outline', type: 'button', onclick: async () => { if (await confirmBox({ title: 'Keluar dari SIMBA?', message: 'Pada HP yang dipakai bergantian, selalu tekan Keluar di akhir shift.', confirmLabel: 'Keluar' })) { session.clear(); location.hash = '#/masuk'; } } }, icon('logout'), 'Keluar'),
        h('b', { style: { fontSize: '16px', marginTop: '8px' } }, 'Pasang SIMBA di layar utama HP'),
        h('div', { class: 'note' }, icon('info'), h('span', null, 'Android (Chrome): menu ⋮ → Tambahkan ke layar utama. iPhone (Safari): tombol Bagikan → Tambahkan ke Layar Utama.'))))
  );
  if (u.has_password === false) ctx.el.querySelector('.card.pad button').disabled = true;
}
