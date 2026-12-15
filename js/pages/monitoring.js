// Delivery Monitoring: papan kendaraan (chip status + jumlah) dan detail kendaraan dengan aksi sesuai status
import { h, fill, add, debounce, fmtDateTime, fmtNum, fmtDuration } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { swr, session } from '../store.js';
import { searchBox } from '../ui/list.js';
import { skeletonRows, emptyState } from '../ui/feedback.js';
import { vehicleCard, statusPill, flagPill, timeline, actionsFor, FLOW } from '../ops.js';

const CHIPS = [['', 'Semua'], ['REGISTERED', 'Registered'], ['WAITING VERIFICATION', 'Waiting'], ['ARRIVED', 'Arrived'], ['READY PL', 'Ready PL'], ['LOADING', 'Loading'], ['LOADING COMPLETED', 'Completed'], ['SPB ISSUED', 'SPB Issued'], ['RELEASED', 'Released'], ['CANCELLED', 'Dibatalkan']];
const FLAGS = [['PENDING', 'Pending'], ['PAUSED', 'Paused'], ['MULTI-DROP', 'Multi-Drop'], ['NEEDS_REVIEW', 'Perlu Dicek']];

export function render(ctx) {
  if (ctx.params.id) return detail(ctx);
  const st = { status: ctx.query.status || '', flag: '', q: '' };
  const chipsEl = h('div', { class: 'chips' });
  const flagsEl = h('div', { class: 'chips' });
  const grid = h('div');
  const updated = h('span', { class: 'muted', style: { fontSize: '12px' } });
  ctx.el.append(
    h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Delivery Monitoring'), h('p', null, 'Kendaraan aktif dari registrasi sampai Truck Release. Ketuk kartu untuk detail dan tindakan.')), updated),
    h('div', { class: 'toolbar' }, searchBox('Cari No. Polisi, Arrival ID, ekspedisi, tujuan', debounce((v) => { st.q = v; draw(); }, 250))),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' } }, chipsEl, flagsEl), grid);
  let data = null;
  function draw() {
    if (!data) return;
    const c = data.counts;
    fill(chipsEl, CHIPS.map(([k, l]) => h('button', { class: 'chip-f' + (st.status === k ? ' on' : ''), type: 'button', onclick: () => { st.status = k; draw(); } }, l + ' ' + (k ? c[k] || 0 : c.ALL))));
    fill(flagsEl, FLAGS.map(([k, l]) => h('button', { class: 'chip-f' + (st.flag === k ? ' on' : ''), type: 'button', onclick: () => { st.flag = st.flag === k ? '' : k; draw(); } }, l + ' ' + (c[k] || 0))));
    const q = st.q.trim().toUpperCase();
    const rows = data.rows.filter((v) => (!st.status || v.status === st.status) && (!st.flag || v.flags.includes(st.flag)) &&
      (!q || [v.id, v.plate_no, v.expedition_name, v.destination_text, v.driver_name, v.container_no].some((x) => String(x || '').toUpperCase().includes(q))));
    if (!rows.length) { fill(grid, h('div', { class: 'card' }, emptyState({ title: 'Tidak ada kendaraan', text: st.status || st.flag || q ? 'Coba ubah Filter atau kata kunci.' : 'Kendaraan dari Google Form akan muncul di sini.' }))); return; }
    fill(grid, h('div', { class: 'vgrid' }, rows.map((v) => vehicleCard(v, () => { location.hash = '#/monitoring/' + v.id; }))));
  }
  async function load(force) {
    if (!swr.peek('delivery.board')) fill(grid, h('div', { class: 'card' }, skeletonRows(6)));
    try {
      await swr.load('delivery.board', () => call('delivery.board', { pageSize: 200 }), (d, m) => { data = d; updated.textContent = 'Terakhir diperbarui ' + fmtDateTime(d.serverNow).split(', ')[1]; draw(); }, { maxAge: 20000, force });
    } catch (e) { fill(grid, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); }
  }
  load();
  const sec = Number((session.boot().settings || {}).refresh_visible_sec || 60) * 1000;
  const timer = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, sec);
  return () => clearInterval(timer);
}

function detail(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(8)));
  ctx.el.append(h('a', { href: '#/monitoring', class: 'btn btn-ghost', style: { marginBottom: '8px', paddingLeft: 0 } }, icon('chevronLeft'), 'Kembali ke Monitoring'), box);
  async function load() {
    let v;
    try { v = await call('delivery.get', { id: ctx.params.id }); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Kendaraan tidak ditemukan', text: e.message }))); return; }
    ctx.setTitle(v.plate_no);
    const acts = actionsFor(v, load);
    const dl = (pairs) => h('dl', { class: 'kv' }, pairs.filter((p) => p[1] !== undefined).map(([k, val]) => [h('dt', null, k), h('dd', null, val === '' || val === null ? '—' : val)]));
    fill(box,
      h('div', { class: 'card pad', style: { marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { class: 'vhead' }, h('span', { class: 'plate' }, v.plate_no), statusPill(v.status), v.loading_activity === 'PAUSED' ? flagPill('PAUSED') : null, (v.flags || []).filter((f) => f !== 'PAUSED').map(flagPill)),
        h('div', { class: 'muted' }, h('span', { class: 'mono' }, v.id), ' · ', v.expedition_name, ' · ', v.vehicle_type),
        v.pending ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Menunggu Proses Loading: ' + v.pending.reason + (v.pending.est_load_date ? ' · Perkiraan muat ' + v.pending.est_load_date : '') + (v.pending.notes ? ' · ' + v.pending.notes : ''))) : null,
        v.status === 'REGISTERED' && v.match_note ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, v.match_note + '. Tertulis di Form: ' + (v.expedition_raw || '') + ' · ' + (v.vehicle_type_raw || ''))) : null,
        v.status !== 'CANCELLED' ? timeline(v) : h('div', { class: 'note' }, icon('info'), h('span', null, 'Dibatalkan ' + fmtDateTime(v.cancelled_at) + ' dari status ' + v.status_before_cancel + '. Alasan: ' + v.cancel_reason)),
        acts.main.length || acts.more.length ? h('div', { class: 'actbar' + (acts.main.length ? ' sticky' : '') }, acts.main, acts.more) : null),
      h('div', { class: 'cols' },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
          h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('truck'), 'Data Kendaraan'), dl([
            ['Ekspedisi', v.expedition_name], ['Tipe Kendaraan', v.vehicle_type], ['Nomor Polisi', h('span', { class: 'plate' }, v.plate_no)], ['Nama Pengemudi', v.driver_name],
            ['Nomor Telepon Pengemudi', v.driver_phone ? h('a', { href: 'tel:' + v.driver_phone, class: 'mono' }, v.driver_phone) : '—'], ['Nomor Kontainer', v.container_no],
            ['Jenis Pengiriman', v.delivery_type], ['Volume Aktual', v.volume_actual_m3 !== null ? fmtNum(v.volume_actual_m3) + ' m³' + (v.volume_corrected_m3 !== null ? ' (koreksi)' : '') : '—'],
            ['Tanggal Registrasi', fmtDateTime(v.registered_at)], ['Waktu Kedatangan Aktual', fmtDateTime(v.arrived_at)], ['Checker', v.checker_name], ['Pintu Loading', v.door_code ? v.door_code.replace('DOOR_', 'Pintu ') : ''],
            v.spb_number !== undefined ? ['SPB', v.spb_number ? h('b', { class: 'mono' }, v.spb_number) : '—'] : [undefined, undefined]
          ])),
          h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('inapan'), 'Tujuan'), h('ol', { style: { paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px' } }, (v.destinations || []).map((d) => h('li', null, h('b', null, d.name), d.destination_id ? null : h('span', { class: 'muted', style: { fontSize: '12px' } }, ' (belum ada di Master Tujuan)'))))),
          v.sessions.length ? h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('door'), 'Loading'), v.sessions.map((s) => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px' } },
            h('div', null, h('b', null, s.door_code.replace('DOOR_', 'Pintu ')), ' · ', s.checker_name, ' · ', h('span', { class: 'pill ' + (s.session_status === 'FINISHED' ? 'ok' : s.session_status === 'OPEN' ? 'info' : 'off') }, { OPEN: 'Berjalan', FINISHED: 'Selesai', ABANDONED: 'Dihentikan' }[s.session_status])),
            h('div', { class: 'durs' }, h('div', null, h('b', null, fmtDuration(s.active_min)), h('span', null, 'Durasi Loading')), h('div', null, h('b', null, fmtDuration(s.pause_min)), h('span', null, 'Durasi Pause')), h('div', null, h('b', null, fmtDuration(s.total_min)), h('span', null, 'Total'))),
            s.pauses.length ? h('div', { class: 'muted', style: { fontSize: '13px' } }, s.pauses.map((p) => h('div', null, '⏸ ' + p.category.replace(/_/g, ' ').toLowerCase() + ' · ' + fmtDateTime(p.paused_at) + ' → ' + (p.resumed_at ? fmtDateTime(p.resumed_at) : 'sekarang') + (p.reason_detail ? ' · ' + p.reason_detail : '')))) : null))) : null),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
          v.notes && v.notes.length ? h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('clipboard'), 'Catatan Loading'), v.notes.map((n) => h('div', { style: { padding: '6px 0', borderBottom: '1px solid var(--border)' } }, h('div', null, n.note), h('small', { class: 'muted' }, n.by + ' · ' + fmtDateTime(n.at))))) : null,
          h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('history'), 'Riwayat Status'), h('div', { class: 'hist' }, v.timeline.slice().reverse().map((t) => h('div', { class: 'it' },
            h('time', null, fmtDateTime(t.at)), h('div', null, h('b', null, t.to + (t.to_activity && t.to === t.from ? ' · ' + t.to_activity : '')), h('div', { class: 'muted' }, t.by + (t.on_behalf_of ? ' mewakili ' + t.on_behalf_of : '') + (t.reason ? ' · ' + t.reason : ''))))))))));
  }
  load();
}
