// User Management (ADMIN) dan Akun Ekspedisi (ADMIN/WAREHOUSE_ADMIN/SUPERVISOR) — §20.7, §5.3
import { h, clear, fmtDateTime, debounce, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call, saver } from '../api.js';
import { swr } from '../store.js';
import { dataList, pager, activePill, searchBox } from '../ui/list.js';
import { buildForm } from '../ui/form.js';
import { dialog, toast, confirmBox, skeletonRows, emptyState } from '../ui/feedback.js';

const ROLE_OPTS = [
  ['ADMIN', 'Admin'], ['WAREHOUSE_ADMIN', 'Warehouse Admin'], ['SUPERVISOR', 'Supervisor'], ['MANAGER', 'Manager'],
  ['CHECKER', 'Checker'], ['OPERATOR_STFG', 'Operator STFG'], ['EXPEDITION', 'Ekspedisi']
];

export function render(ctx) {
  const expMode = ctx.path === '/akun-ekspedisi';
  const ns = expMode ? 'expAccount' : 'user';
  const st = { q: '', role: '', page: 1, active: null };
  let expeditions = [];
  const listBox = h('div');

  const roleChips = expMode ? null : h('div', { class: 'chips', role: 'tablist', 'aria-label': 'Filter peran' },
    [['', 'Semua']].concat(ROLE_OPTS).map(([v, l]) => h('button', { class: 'chip-f' + (v === '' ? ' on' : ''), type: 'button', dataset: { v }, onclick: (e) => {
      st.role = v; st.page = 1; roleChips.querySelectorAll('.chip-f').forEach((c) => c.classList.toggle('on', c.dataset.v === v)); load();
    } }, l)));

  add(ctx.el, 
    h('div', { class: 'page-head' },
      h('div', { class: 't' }, h('h2', null, expMode ? 'Akun Ekspedisi' : 'User Management'),
        h('p', null, expMode ? 'Akun mitra ekspedisi untuk Portal Ekspedisi. Setiap akun hanya melihat data perusahaannya.' : 'Kelola pengguna, peran, dan status akun. Akun tidak dihapus, cukup dinonaktifkan.')),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openForm(null) }, icon('plus'), expMode ? 'Tambah Akun Mitra' : 'Tambah Pengguna')),
    h('div', { class: 'toolbar' }, searchBox('Cari nama, username, atau email', debounce((v) => { st.q = v; st.page = 1; load(); }, 300))),
    roleChips ? h('div', { style: { marginBottom: '14px' } }, roleChips) : null,
    listBox);

  async function load() {
    const payload = { q: st.q, role: st.role || undefined, page: st.page, pageSize: 25 };
    const key = ns + '.list:' + JSON.stringify(payload);
    if (!swr.peek(key)) fill(listBox, h('div', { class: 'card' }, skeletonRows(6)));
    try {
      await swr.load(key, () => call(ns + '.list', payload), (d) => draw(d), { maxAge: 15000 });
    } catch (e) { fill(listBox, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat data', text: e.message }))); }
  }

  function draw(d) {
    const actions = (u, mobile) => [
      h('button', { class: 'btn btn-outline', type: 'button', onclick: () => openForm(u), 'aria-label': 'Ubah ' + u.full_name }, icon('edit'), mobile ? 'Ubah' : null),
      h('button', { class: 'btn btn-outline', type: 'button', onclick: () => resetPw(u), 'aria-label': 'Reset password ' + u.full_name }, icon('key'), mobile ? 'Reset' : null),
      h('button', { class: 'btn ' + (u.is_active ? 'btn-outline' : 'btn-secondary'), type: 'button', onclick: () => toggle(u) }, icon('power'), u.is_active ? 'Nonaktifkan' : 'Aktifkan')
    ];
    fill(listBox, dataList({
      rows: d.rows,
      columns: [
        { label: 'Nama', render: (u) => h('div', null, h('b', null, u.full_name), h('div', { class: 'muted mono', style: { fontSize: '12px' } }, u.username)) },
        { label: expMode ? 'Ekspedisi' : 'Peran', render: (u) => expMode ? (u.expedition_name || '—') : h('span', { class: 'pill violet' }, u.role_label) },
        expMode ? null : { label: 'Email', render: (u) => u.email || '—' },
        { label: 'Status', render: (u) => activePill(u.is_active) },
        { label: 'Login Terakhir', render: (u) => fmtDateTime(u.last_login_at) }
      ].filter(Boolean),
      card: (u) => ({ title: u.full_name, pill: activePill(u.is_active), lines: [u.username + ' · ' + (expMode ? u.expedition_name : u.role_label), 'Login terakhir: ' + fmtDateTime(u.last_login_at)] }),
      actions,
      empty: emptyState({ title: 'Belum ada pengguna', text: 'Tekan Tambah untuk membuat akun.' })
    }));
    if (d.total > d.pageSize) add(listBox.firstChild, pager(d, (p) => { st.page = p; load(); }));
  }

  async function ensureExpeditions() {
    if (!expeditions.length) expeditions = (await call('master.list', { type: 'expedition', active: true, all: true })).rows;
    return expeditions;
  }

  async function openForm(u) {
    const exps = await ensureExpeditions().catch(() => []);
    const spec = [
      { name: 'full_name', label: 'Nama', required: true, max: 120, full: true },
      { name: 'username', label: 'Username', required: true, max: 64, help: 'Huruf kecil, angka, titik, garis bawah, atau tanda hubung.' },
      expMode ? null : { name: 'email', label: 'Email Google', type: 'email', max: 120, help: 'Dipakai untuk Masuk dengan Google.' },
      expMode ? null : { name: 'role', label: 'Peran', type: 'select', required: true, options: ROLE_OPTS.map(([v, l]) => ({ value: v, label: l })) },
      { name: 'expedition_id', label: 'Ekspedisi', type: 'select', required: expMode, options: exps.map((e) => ({ value: e.id, label: e.canonical_name })), help: expMode ? null : 'Wajib bila peran Ekspedisi.' },
      { name: 'setPassword', label: u ? 'Buat password sementara baru' : 'Buat password sementara (untuk login dengan username)', type: 'checkbox', full: true }
    ].filter(Boolean);
    const form = buildForm(spec, u ? Object.assign({}, u) : { role: expMode ? 'EXPEDITION' : '', setPassword: expMode });
    const save = saver(ns + '.save');
    const d = dialog({
      title: u ? 'Ubah ' + (expMode ? 'Akun Mitra' : 'Pengguna') : (expMode ? 'Tambah Akun Mitra' : 'Tambah Pengguna'),
      body: form.el,
      actions: [
        { label: 'Batal' },
        {
          label: 'Simpan', kind: 'btn-primary', onClick: async (close) => {
            if (form.validateRequired()) return false;
            const v = form.get();
            if (u) { v.id = u.id; v.version = u.version; }
            try {
              const res = await save(v);
              toast('Data berhasil disimpan.');
              swr.invalidate(ns + '.list');
              load();
              if (res.tempPassword) showTemp(res.user, res.tempPassword);
              return true;
            } catch (e) { if (!form.setErrors(e.fields)) toast(e.message, 'err'); return false; }
          }
        }
      ]
    });
    return d;
  }

  function showTemp(user, pw) {
    dialog({
      title: 'Password Sementara',
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('p', null, 'Berikan password ini kepada ', h('b', null, user.full_name), ' (username ', h('span', { class: 'mono' }, user.username), ').'),
        h('div', { class: 'secret' }, pw),
        h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Password ini hanya tampil sekali. Pengguna wajib menggantinya saat login pertama.'))),
      actions: [{ label: 'Salin', kind: 'btn-outline', autoClose: false, onClick: async () => { try { await navigator.clipboard.writeText(pw); toast('Password disalin.', 'info'); } catch (e) { toast('Salin manual dari layar.', 'warn'); } } }, { label: 'Selesai', kind: 'btn-primary' }]
    });
  }

  async function resetPw(u) {
    const ok = await confirmBox({ title: 'Reset password ' + u.full_name + '?', message: 'Password lama tidak berlaku lagi dan pengguna keluar dari semua perangkat.', confirmLabel: 'Reset Password' });
    if (!ok) return;
    try { const r = await call(ns + '.resetPassword', { id: u.id }, { write: true }); showTemp(r.user, r.tempPassword); swr.invalidate(ns + '.list'); load(); }
    catch (e) { toast(e.message, 'err'); }
  }

  async function toggle(u) {
    const turnOff = u.is_active;
    const ok = await confirmBox({
      title: (turnOff ? 'Nonaktifkan ' : 'Aktifkan ') + u.full_name + '?',
      message: turnOff ? 'Akun tidak bisa login dan sesi yang sedang berjalan langsung berakhir.' : 'Akun bisa login kembali.',
      confirmLabel: turnOff ? 'Nonaktifkan' : 'Aktifkan', danger: turnOff
    });
    if (!ok) return;
    try { await call(ns + '.setActive', { id: u.id, active: !turnOff, version: u.version }, { write: true }); toast('Status akun diperbarui.'); swr.invalidate(ns + '.list'); load(); }
    catch (e) { toast(e.message, 'err'); }
  }

  load();
}
