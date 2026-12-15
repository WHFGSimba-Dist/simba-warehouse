// Pengajuan Perubahan Master oleh Manager; persetujuan oleh ADMIN (§20.8)
import { h, clear, fmtDateTime, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session, swr } from '../store.js';
import { dataList } from '../ui/list.js';
import { dialog, toast, confirmBox, skeletonRows, emptyState } from '../ui/feedback.js';

const ST = { PENDING: ['Menunggu', 'warn'], APPROVED: ['Disetujui', 'ok'], REJECTED: ['Ditolak', 'bad'], CANCELLED: ['Dibatalkan', 'off'] };
const CT = { CREATE: 'Data Baru', UPDATE: 'Ubah Data', DEACTIVATE: 'Nonaktifkan' };

export function render(ctx) {
  const admin = session.can('master.approve');
  let status = 'PENDING';
  const box = h('div');
  const chips = h('div', { class: 'chips', style: { marginBottom: '14px' } }, [['PENDING', 'Menunggu'], ['APPROVED', 'Disetujui'], ['REJECTED', 'Ditolak'], ['', 'Semua']].map(([v, l]) =>
    h('button', { class: 'chip-f' + (v === status ? ' on' : ''), type: 'button', dataset: { v }, onclick: () => { status = v; chips.querySelectorAll('.chip-f').forEach((c) => c.classList.toggle('on', c.dataset.v === v)); load(); } }, l)));
  add(ctx.el, h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Pengajuan Perubahan'),
    h('p', null, admin ? 'Tinjau pengajuan perubahan Master Data dari Manager. Data lama tetap berlaku sampai disetujui.' : 'Pengajuan Anda. Ajukan perubahan dari halaman Master Data.'))), chips, box);

  const valuesView = (o) => h('div', { style: { display: 'grid', gap: '4px' } }, Object.entries(o || {}).filter(([k]) => !/^(id|version|created_|updated_|_)/.test(k)).map(([k, v]) => h('div', null, h('span', { class: 'muted' }, k + ': '), h('b', null, typeof v === 'boolean' ? (v ? 'Ya' : 'Tidak') : String(v ?? '—')))));

  async function load() {
    const key = 'proposal.list:' + status;
    if (!swr.peek(key)) fill(box, h('div', { class: 'card' }, skeletonRows(4)));
    try { await swr.load(key, () => call('proposal.list', { status: status || undefined, pageSize: 100 }), draw, { maxAge: 10000 }); }
    catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat data', text: e.message }))); }
  }

  function draw(d) {
    fill(box, dataList({
      rows: d.rows,
      columns: [
        { label: 'Master', render: (r) => h('b', null, r.master_label) },
        { label: 'Jenis', render: (r) => CT[r.change_type] },
        { label: 'Alasan', key: 'reason' },
        { label: 'Diajukan', render: (r) => h('div', null, r.created_by_name, h('div', { class: 'muted', style: { fontSize: '12px' } }, fmtDateTime(r.created_at))) },
        { label: 'Status', render: (r) => h('span', { class: 'pill ' + ST[r.status][1] }, ST[r.status][0]) }
      ],
      card: (r) => ({ title: r.master_label + ' · ' + CT[r.change_type], pill: h('span', { class: 'pill ' + ST[r.status][1] }, ST[r.status][0]), lines: [r.reason, r.created_by_name + ' · ' + fmtDateTime(r.created_at)] }),
      actions: (r) => [h('button', { class: 'btn btn-outline', type: 'button', onclick: () => detail(r) }, icon('clipboard'), 'Lihat Detail')],
      empty: emptyState({ title: 'Tidak ada pengajuan', text: status === 'PENDING' ? 'Semua pengajuan sudah diputuskan.' : '' })
    }));
  }

  function detail(r) {
    const acts = [{ label: 'Tutup' }];
    if (r.status === 'PENDING' && admin) {
      acts.push({ label: 'Tolak', kind: 'btn-outline', onClick: async () => decide(r, 'REJECTED') });
      acts.push({ label: 'Setujui', kind: 'btn-primary', onClick: async () => decide(r, 'APPROVED') });
    }
    if (r.status === 'PENDING' && !admin) acts.push({ label: 'Batalkan Pengajuan', kind: 'btn-danger', onClick: async () => { try { await call('proposal.cancel', { id: r.id, version: r.version }, { write: true }); toast('Pengajuan dibatalkan.'); swr.invalidate('proposal.list'); load(); } catch (e) { toast(e.message, 'err'); return false; } } });
    dialog({
      title: r.master_label + ' — ' + CT[r.change_type], wide: true,
      body: h('div', { style: { display: 'grid', gap: '14px', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,260px),1fr))' } },
        h('div', { class: 'card pad' }, h('b', null, 'Nilai saat diajukan'), r.current_values ? valuesView(r.current_values) : h('p', { class: 'muted' }, '— (data baru)')),
        h('div', { class: 'card pad' }, h('b', null, 'Nilai yang diajukan'), r.change_type === 'DEACTIVATE' ? h('p', null, 'Data dinonaktifkan') : valuesView(r.proposed_values)),
        h('div', { class: 'card pad', style: { gridColumn: '1/-1' } }, h('b', null, 'Alasan'), h('p', null, r.reason), r.decision_note ? [h('b', null, 'Catatan keputusan'), h('p', null, r.decision_note)] : null)),
      actions: acts
    });
  }

  async function decide(r, decision, ack) {
    const res = decision === 'REJECTED' ? await confirmBox({ title: 'Tolak pengajuan?', message: 'Berikan alasan agar Manager mengetahui keputusan Anda.', confirmLabel: 'Tolak', danger: true, reason: { min: 5, label: 'Catatan' } }) : { reason: '' };
    if (!res) return false;
    try {
      await call('proposal.decide', { id: r.id, decision, note: res.reason, version: r.version, acknowledgeChanged: !!ack }, { write: true });
      toast(decision === 'APPROVED' ? 'Pengajuan disetujui dan diterapkan.' : 'Pengajuan ditolak.'); swr.invalidate('proposal.list'); swr.invalidate('master.list'); load(); return true;
    } catch (e) {
      if (e.code === 'CONFLICT' && e.data) {
        const ok = await confirmBox({ title: 'Data sudah berubah', message: 'Data yang diajukan sudah diubah sejak pengajuan dibuat. Nilai yang diajukan akan menimpa nilai terbaru. Tetap setujui?', confirmLabel: 'Tetap Setujui' });
        if (ok) return decide(r, decision, true);
        return false;
      }
      toast(e.message, 'err'); return false;
    }
  }

  load();
}
