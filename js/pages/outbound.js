// Halaman Outbound ringkas: Kotak Masuk Registrasi, Delivery Planning, Tugas Checker, Loading Management,
// Loading Complete, SPB / Nomor Pengiriman, Truck Release. Dipilih berdasarkan route.
import { h, fill, add, fmtDateTime, fmtTime, fmtNum, fmtDuration, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session, swr } from '../store.js';
import { dataList, searchBox } from '../ui/list.js';
import { buildForm } from '../ui/form.js';
import { dialog, toast, confirmBox, busy, skeletonRows, emptyState } from '../ui/feedback.js';
import { vehicleCard, statusPill, actConfirmRegistration, actAssign, actSpb, actRelease } from '../ops.js';

const head = (t, p, ...right) => h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, t), h('p', null, p)), right);
const open = (v) => () => { location.hash = '#/monitoring/' + v.id; };
const loadInto = async (box, fn) => { fill(box, h('div', { class: 'card' }, skeletonRows(5))); try { await fn(); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); } };
function poll(fn) { const t = setInterval(() => { if (document.visibilityState === 'visible') fn(); }, Number((session.boot().settings || {}).refresh_visible_sec || 60) * 1000); return () => clearInterval(t); }

export function render(ctx) {
  const map = { '/registrasi': registrasi, '/planning': planning, '/tugas-checker': tugasChecker, '/loading': loading, '/loading-complete': loadingComplete, '/spb': spbPage, '/release': release };
  return map[ctx.path](ctx);
}

/* ---------- Kotak Masuk Registrasi ---------- */
function registrasi(ctx) {
  let status = '';
  const box = h('div'), chips = h('div', { class: 'chips', style: { marginBottom: '14px' } }), info = h('div', { class: 'muted', style: { fontSize: '13px' } });
  const syncBtn = h('button', { class: 'btn btn-primary', type: 'button' }, icon('refresh'), 'Sinkron Sekarang');
  ctx.el.append(head('Kotak Masuk Registrasi', 'Data dari Google Form (sheet GForm, hanya dibaca). Kendaraan yang belum cocok dengan Master perlu dikonfirmasi.', info, syncBtn), chips, box);
  syncBtn.addEventListener('click', () => busy(syncBtn, async () => {
    try { const r = await call('intake.syncNow', {}, { write: true }); toast(`Sinkron selesai: ${r.created} kendaraan baru, ${r.duplicate} duplikat, ${r.error} error` + (r.beforeStart ? `, ${r.beforeStart} dilewati (sebelum tanggal mulai)` : '') + '.'); swr.invalidate('delivery.'); load(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  const ST = { CREATED: ['Dibuat', 'ok'], DUPLICATE: ['Duplikat', 'warn'], ERROR: ['Error', 'bad'], NEW: ['Baru', 'info'] };
  async function load() {
    await loadInto(box, async () => {
      const d = await call('intake.list', { status: status || undefined, pageSize: 100 });
      info.textContent = d.sourceReady ? 'Sinkron terakhir: ' + (d.lastSync ? fmtDateTime(d.lastSync) : 'belum pernah') : 'Sumber Google Form belum disiapkan (lihat panduan deploy).';
      fill(chips, [['', 'Semua'], ['CREATED', 'Dibuat'], ['DUPLICATE', 'Duplikat'], ['ERROR', 'Error']].map(([k, l]) => h('button', { class: 'chip-f' + (status === k ? ' on' : ''), type: 'button', onclick: () => { status = k; load(); } }, l + (k ? ' ' + (d.counts[k] || 0) : ''))),
        h('span', { class: 'pill violet', style: { alignSelf: 'center' } }, 'Perlu konfirmasi: ' + d.counts.NEEDS_REVIEW));
      fill(box, dataList({
        rows: d.rows,
        columns: [
          { label: 'Waktu Form', render: (r) => h('span', { class: 'mono' }, fmtDateTime(r.form_timestamp)) },
          { label: 'Nomor Polisi', render: (r) => h('b', { class: 'plate' }, r.raw['NOMOR POLISI'] || '—') },
          { label: 'Ekspedisi · Tipe', render: (r) => h('div', null, r.raw['Nama Expedisi'], h('div', { class: 'muted', style: { fontSize: '12px' } }, r.raw['TYPE UNIT (JENIS ARMADA)'])) },
          { label: 'Tujuan', render: (r) => r.raw['TUJUAN (ROUTE)'] },
          { label: 'Hasil', render: (r) => h('div', null, h('span', { class: 'pill ' + ST[r.status][1] }, ST[r.status][0]), r.vehicle && r.vehicle.status === 'REGISTERED' ? [' ', h('span', { class: 'st st-REVIEW' }, 'PERLU DICEK')] : null, r.message ? h('div', { class: 'muted', style: { fontSize: '12px' } }, r.message) : null) }
        ],
        card: (r) => ({ title: r.raw['NOMOR POLISI'] || '—', pill: h('span', { class: 'pill ' + ST[r.status][1] }, ST[r.status][0]), lines: [r.raw['Nama Expedisi'] + ' · ' + r.raw['TYPE UNIT (JENIS ARMADA)'], r.raw['TUJUAN (ROUTE)'], r.message] }),
        actions: (r) => [
          r.vehicle && r.vehicle.status === 'REGISTERED' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { const v = await call('delivery.get', { id: r.vehicle.id }); actConfirmRegistration(v, load); } }, 'Konfirmasi Data') : null,
          r.status === 'DUPLICATE' && r.delivery_id ? h('a', { class: 'btn btn-outline', href: '#/monitoring/' + r.delivery_id }, 'Lihat') : null,
          r.status === 'DUPLICATE' ? h('button', { class: 'btn btn-outline', type: 'button', onclick: async () => { const x = await confirmBox({ title: 'Proses sebagai kendaraan baru?', message: 'Pakai bila ini memang trip berbeda dari kendaraan yang masih aktif.', reason: { min: 5 } }); if (!x) return; try { await call('intake.createAsNew', { id: r.id, reason: x.reason }, { write: true }); toast('Kendaraan baru dibuat.'); load(); } catch (e) { toast(e.message, 'err'); } } }, 'Proses sebagai Baru') : null,
          r.status === 'ERROR' ? h('button', { class: 'btn btn-outline', type: 'button', onclick: async () => { try { const x = await call('intake.reprocess', { id: r.id }, { write: true }); toast('Hasil proses ulang: ' + x.status); load(); } catch (e) { toast(e.message, 'err'); } } }, 'Proses Ulang') : null,
          r.status === 'CREATED' && r.delivery_id ? h('a', { class: 'btn btn-outline', href: '#/monitoring/' + r.delivery_id }, 'Lihat') : null
        ],
        empty: emptyState({ title: 'Belum ada data Form', text: 'Tekan Sinkron Sekarang atau tunggu sinkron otomatis.' })
      }));
    });
  }
  load();
  return poll(load);
}

/* ---------- Delivery Planning ---------- */
function planning(ctx) {
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const st = { from: today, to: today };
  const canWrite = session.can('plan.write');
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Tanggal Mulai' }), to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Tanggal Selesai' });
  const box = h('div'), cmp = h('div', { style: { marginBottom: '14px' } });
  let exps = null;
  ctx.el.append(head('Delivery Planning', 'Rencana kendaraan per tanggal. Satu baris = satu kendaraan rencana.', canWrite ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => edit(null) }, icon('plus'), 'Tambah Rencana') : null),
    h('div', { class: 'toolbar' }, h('label', { class: 'field' }, h('span', null, 'Tanggal Mulai'), from), h('label', { class: 'field' }, h('span', null, 'Tanggal Selesai'), to)), cmp, box);
  [from, to].forEach((i) => i.addEventListener('change', () => { st.from = from.value; st.to = to.value || from.value; load(); }));
  async function load() {
    await loadInto(box, async () => {
      const [list, c] = await Promise.all([call('plan.list', { dateFrom: st.from, dateTo: st.to }), call('plan.compare', { dateFrom: st.from, dateTo: st.to })]);
      fill(cmp, h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('b', null, String(c.rows.reduce((a, r) => a + r.planned_vehicles, 0))), h('span', null, 'Kendaraan Rencana')),
        h('div', { class: 'kpi' }, h('b', null, String(c.rows.reduce((a, r) => a + r.actual_vehicles, 0))), h('span', null, 'Kendaraan Aktual')),
        h('div', { class: 'kpi' }, h('b', null, fmtNum(Math.round(c.rows.reduce((a, r) => a + r.planned_volume_m3, 0)))), h('span', null, 'Volume Rencana (m³)')),
        h('div', { class: 'kpi' }, h('b', null, fmtNum(Math.round(c.rows.reduce((a, r) => a + r.actual_volume_m3, 0)))), h('span', null, 'Volume Aktual (m³)'))));
      fill(box, dataList({
        rows: list.rows,
        columns: [{ label: 'Tanggal Pengiriman', render: (r) => h('span', { class: 'mono' }, r.planning_date) }, { label: 'Tujuan', render: (r) => h('b', null, r.destination_text) }, { label: 'Nama Ekspedisi', key: 'expedition_name' }, { label: 'Tipe Kendaraan', key: 'vehicle_type' },
          { label: 'Jumlah Rencana', render: (r) => fmtNum(r.planned_qty) }, { label: 'Volume Rencana (m³)', render: (r) => fmtNum(r.planned_volume_m3) }, { label: 'Jenis Pengiriman', key: 'delivery_type' }],
        card: (r) => ({ title: r.destination_text, pill: h('span', { class: 'pill info' }, r.delivery_type), lines: [r.planning_date + ' · ' + r.expedition_name, r.vehicle_type + (r.planned_volume_m3 ? ' · ' + r.planned_volume_m3 + ' m³' : '')] }),
        actions: canWrite ? (r, m) => [h('button', { class: 'btn btn-outline', type: 'button', onclick: () => edit(r) }, icon('edit'), m ? 'Ubah' : null)] : null,
        empty: emptyState({ title: 'Belum ada rencana', text: 'Tambah rencana untuk tanggal ini.' })
      }));
    });
  }
  async function edit(r) {
    if (!exps) exps = (await call('master.list', { type: 'expedition', active: true, all: true })).rows.map((e) => ({ value: e.id, label: e.canonical_name }));
    const f = buildForm([
      { name: 'planning_date', label: 'Tanggal Pengiriman', type: 'date', required: true }, { name: 'expedition_id', label: 'Nama Ekspedisi', type: 'select', required: true, options: exps },
      { name: 'destination_text', label: 'Tujuan', required: true, full: true, help: 'Beberapa tujuan dipisah tanda + untuk MULTI-DROP.' }, { name: 'vehicle_type', label: 'Tipe Kendaraan', required: true },
      { name: 'delivery_type', label: 'Jenis Pengiriman', type: 'select', options: [{ value: 'REGULER', label: 'REGULER' }, { value: 'MULTI-DROP', label: 'MULTI-DROP' }] },
      { name: 'planned_qty', label: 'Jumlah Rencana', type: 'number' }, { name: 'planned_volume_m3', label: 'Volume Rencana (m³)', type: 'number' }, { name: 'notes', label: 'Catatan', type: 'textarea', full: true }
    ], r || { planning_date: st.from });
    dialog({ title: r ? 'Ubah Rencana' : 'Tambah Rencana', body: f.el, actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      if (f.validateRequired()) return false;
      try { await call('plan.save', Object.assign(f.get(), r ? { id: r.id, version: r.version } : {}), { write: true }); toast('Data berhasil disimpan.'); load(); return true; } catch (e) { if (!f.setErrors(e.fields)) toast(e.message, 'err'); return false; }
    } }] });
  }
  load();
}

/* ---------- Tugas Checker (ADMIN/WAREHOUSE_ADMIN/SUPERVISOR) ---------- */
function tugasChecker(ctx) {
  const box = h('div');
  ctx.el.append(head('Tugas Checker', 'Tugaskan Checker ke kendaraan READY PL, atau tugaskan ulang bila perlu.'), box);
  async function load() {
    await loadInto(box, async () => {
      const d = await call('checker.board', {});
      fill(box,
        h('div', { class: 'card pad', style: { marginBottom: '16px' } }, h('div', { class: 'sec-t' }, icon('checker'), 'Checker'),
          h('div', { class: 'chips', style: { flexWrap: 'wrap' } }, d.checkers.length ? d.checkers.map((c) => h('span', { class: 'pill ' + (c.on_duty ? 'ok' : 'off') }, c.full_name + ' · ' + c.active_tasks + ' tugas')) : h('span', { class: 'muted' }, 'Belum ada akun Checker.'))),
        h('div', { class: 'sec-t' }, 'Menunggu Checker (' + d.unassigned.length + ')'),
        d.unassigned.length ? h('div', { class: 'vgrid', style: { marginBottom: '20px' } }, d.unassigned.map((v) => { const c = vehicleCard(v, open(v)); add(c, h('button', { class: 'btn btn-primary', type: 'button', onclick: (e) => { e.stopPropagation(); actAssign(v, load, false); } }, 'Tugaskan Checker')); return c; }))
          : h('div', { class: 'card', style: { marginBottom: '20px' } }, emptyState({ title: 'Tidak ada kendaraan menunggu', text: 'Kendaraan READY PL tanpa Checker muncul di sini.' })),
        h('div', { class: 'sec-t' }, 'Sudah Ditugaskan (' + d.assigned.length + ')'),
        d.assigned.length ? h('div', { class: 'vgrid' }, d.assigned.map((v) => { const c = vehicleCard(v, open(v)); add(c, h('button', { class: 'btn btn-outline', type: 'button', onclick: (e) => { e.stopPropagation(); actAssign(v, load, true); } }, 'Penugasan Ulang Paksa')); return c; })) : null);
    });
  }
  load();
  return poll(load);
}

/* ---------- Loading Management: Live Gudang ---------- */
export function doorGrid(doors, canManage, reload) {
  return h('div', { class: 'doors' }, doors.map((d) => {
    const paused = d.vehicle && d.vehicle.loading_activity === 'PAUSED';
    const el = h('div', { class: 'door' + (d.status === 'OCCUPIED' ? ' occ' : '') + (paused ? ' paused' : '') + (!d.is_active ? ' off' : '') },
      h('div', { class: 'no' }, h('span', { class: 'lamp' }), d.label.toUpperCase()),
      d.vehicle ? [h('span', { class: 'plate' }, d.vehicle.plate_no), h('div', { class: 'meta' }, d.checker_name || ''), h('div', { class: 'meta' }, (paused ? 'PAUSED · ' : 'Aktif ') + fmtDuration(d.active_min) + (d.pause_min ? ' · jeda ' + fmtDuration(d.pause_min) : '')), h('span', { class: 'box' })]
        : h('div', { class: 'free' }, d.is_active ? 'TERSEDIA' : 'NONAKTIF'));
    if (d.vehicle) { el.style.cursor = 'pointer'; el.addEventListener('click', () => { location.hash = '#/monitoring/' + d.vehicle.id; }); }
    else if (canManage) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', async () => {
        const off = d.is_active;
        if (!(await confirmBox({ title: (off ? 'Nonaktifkan ' : 'Aktifkan ') + d.label + '?', message: off ? 'Pintu tidak bisa dipilih untuk Loading.' : 'Pintu bisa dipilih kembali.', confirmLabel: off ? 'Nonaktifkan' : 'Aktifkan' }))) return;
        try { await call('door.setActive', { doorCode: d.door_code, active: !off, version: d.version }, { write: true }); toast('Status pintu diperbarui.'); reload(); } catch (e) { toast(e.message, 'err'); }
      });
    }
    return el;
  }));
}

function loading(ctx) {
  const box = h('div');
  const upd = h('span', { class: 'muted', style: { fontSize: '12px' } });
  ctx.el.append(head('Loading Management', 'Live Gudang 10 Pintu Loading. Ketuk pintu terisi untuk detail kendaraan.', upd), box);
  async function load() {
    try {
      const d = await call('loading.live', {});
      upd.textContent = 'Terakhir diperbarui ' + fmtTime(d.serverNow);
      const act = d.sessions.filter((s) => s.activity === 'ACTIVE').length, pau = d.sessions.length - act;
      fill(box,
        h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('b', null, String(d.doors.filter((x) => x.status === 'AVAILABLE' && x.is_active).length)), h('span', null, 'Pintu Tersedia')),
          h('div', { class: 'kpi' }, h('b', null, String(act)), h('span', null, 'Loading Aktif')), h('div', { class: 'kpi' }, h('b', null, String(pau)), h('span', null, 'Paused'))),
        h('div', { class: 'card pad', style: { marginBottom: '16px' } }, doorGrid(d.doors, session.can('door.manage'), load),
          session.can('door.manage') ? h('p', { class: 'muted', style: { fontSize: '12px', marginTop: '10px' } }, 'Ketuk pintu kosong untuk mengaktifkan atau menonaktifkan.') : null),
        d.sessions.length ? dataList({
          rows: d.sessions,
          columns: [{ label: 'Pintu', render: (s) => h('b', null, s.door_code.replace('DOOR_', 'Pintu ')) }, { label: 'Nomor Polisi', render: (s) => h('span', { class: 'plate' }, s.vehicle ? s.vehicle.plate_no : '—') }, { label: 'Checker', key: 'checker_name' },
            { label: 'Waktu Mulai', render: (s) => fmtTime(s.started_at) }, { label: 'Durasi Loading', render: (s) => fmtDuration(s.active_min) }, { label: 'Durasi Pause', render: (s) => fmtDuration(s.pause_min) },
            { label: 'Aktivitas', render: (s) => h('span', { class: 'st st-' + (s.activity === 'PAUSED' ? 'PAUSED' : 'LOADING') }, s.activity + (s.pause_category ? ' · ' + s.pause_category.replace(/_/g, ' ') : '')) }],
          card: (s) => ({ title: (s.vehicle ? s.vehicle.plate_no : '') + ' · ' + s.door_code.replace('DOOR_', 'Pintu '), pill: h('span', { class: 'st st-' + (s.activity === 'PAUSED' ? 'PAUSED' : 'LOADING') }, s.activity), lines: [s.checker_name, 'Aktif ' + fmtDuration(s.active_min) + ' · Pause ' + fmtDuration(s.pause_min)] }),
          actions: (s) => [h('a', { class: 'btn btn-outline', href: '#/monitoring/' + (s.vehicle ? s.vehicle.id : '') }, 'Detail')]
        }) : null);
    } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); }
  }
  fill(box, h('div', { class: 'card' }, skeletonRows(5))); load();
  return poll(load);
}

/* ---------- Loading Complete ---------- */
function loadingComplete(ctx) {
  const box = h('div');
  ctx.el.append(head('Loading Complete', 'Kendaraan selesai Loading dan menunggu SPB.'), box);
  async function load() {
    await loadInto(box, async () => {
      const d = await call('loading.completedList', {});
      fill(box, dataList({
        rows: d.rows,
        columns: [{ label: 'Nomor Polisi', render: (v) => h('b', { class: 'plate' }, v.plate_no) }, { label: 'Ekspedisi', key: 'expedition_name' }, { label: 'Tujuan', key: 'destination_text' },
          { label: 'Waktu Selesai', render: (v) => fmtDateTime(v.loading_finished_at) }, { label: 'Durasi Loading', render: (v) => fmtDuration(v.active_min) }, { label: 'Durasi Pause', render: (v) => fmtDuration(v.pause_min) }, { label: 'Status', render: (v) => statusPill(v.status) }],
        card: (v) => ({ title: v.plate_no, pill: statusPill(v.status), lines: [v.expedition_name + ' · ' + v.destination_text, 'Selesai ' + fmtDateTime(v.loading_finished_at) + ' · aktif ' + fmtDuration(v.active_min)] }),
        actions: (v) => [v.status === 'LOADING COMPLETED' && session.can('spb.write') ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => actSpb(v, load, false) }, icon('spb'), 'Input SPB') : null, h('a', { class: 'btn btn-outline', href: '#/monitoring/' + v.id }, 'Detail')],
        empty: emptyState({ title: 'Tidak ada kendaraan', text: 'Kendaraan yang selesai Loading muncul di sini.' })
      }));
    });
  }
  load();
  return poll(load);
}

/* ---------- SPB / Nomor Pengiriman ---------- */
function spbPage(ctx) {
  const box = h('div'); let q = '';
  const canWrite = session.can('spb.write');
  ctx.el.append(head('SPB / Nomor Pengiriman', canWrite ? 'Daftar Induk Nomor Pengiriman. Nomor yang pernah dipakai tetap tercatat.' : 'Ringkasan SPB.'),
    canWrite ? h('div', { class: 'toolbar' }, searchBox('Cari nomor SPB (persis)', debounce((v) => { q = v; load(); }, 400))) : null, box);
  async function load() {
    await loadInto(box, async () => {
      if (!canWrite) { const d = await call('loading.completedList', {}); fill(box, dataList({ rows: d.rows.filter((v) => v.spb_number), columns: [{ label: 'Nomor Polisi', render: (v) => h('b', { class: 'plate' }, v.plate_no) }, { label: 'SPB', render: (v) => h('span', { class: 'mono' }, v.spb_number) }, { label: 'Waktu', render: (v) => fmtDateTime(v.spb_issued_at) }], card: (v) => ({ title: v.plate_no, lines: [v.spb_number] }) })); return; }
      const d = await call('spb.registry', { q: q || undefined });
      const C = { ACTIVE: 'ok', LOCKED: 'bad', VOID: 'off' };
      fill(box, dataList({
        rows: d.rows,
        columns: [{ label: 'Nomor SPB', render: (r) => h('b', { class: 'mono' }, r.spb_number) }, { label: 'Status', render: (r) => h('span', { class: 'pill ' + C[r.registry_status] }, { ACTIVE: 'Aktif', LOCKED: 'Terkunci', VOID: 'Diganti' }[r.registry_status]) },
          { label: 'Arrival ID', render: (r) => h('a', { class: 'mono', href: '#/monitoring/' + r.delivery_id }, r.delivery_id) }, { label: 'Nomor Polisi', render: (r) => h('span', { class: 'plate' }, r.plate_no || '—') }, { label: 'Waktu Dibuat', render: (r) => fmtDateTime(r.created_at) }, { label: 'Dibuat Oleh', key: 'created_by' }],
        card: (r) => ({ title: r.spb_number, pill: h('span', { class: 'pill ' + C[r.registry_status] }, r.registry_status), lines: [r.plate_no + ' · ' + r.delivery_id, fmtDateTime(r.created_at)] }),
        empty: emptyState({ title: 'Belum ada nomor SPB' })
      }));
    });
  }
  load();
}

/* ---------- Truck Release ---------- */
function release(ctx) {
  const box = h('div');
  ctx.el.append(head('Truck Release', 'Kendaraan SPB ISSUED siap dilepas. Release membuat snapshot dan memindahkan kendaraan ke Inapan / Bongkaran.'), box);
  async function load() {
    await loadInto(box, async () => {
      const d = await call('release.queue', {});
      fill(box, h('div', { class: 'sec-t' }, 'Siap Release (' + d.ready.length + ')'),
        d.ready.length ? h('div', { class: 'vgrid', style: { marginBottom: '20px' } }, d.ready.map((v) => { const c = vehicleCard(v, open(v)); add(c, h('div', { class: 'ln' }, icon('spb'), h('b', { class: 'mono' }, v.spb_number || '')), h('button', { class: 'btn btn-primary', type: 'button', onclick: (e) => { e.stopPropagation(); actRelease(v, load); } }, icon('release'), 'Truck Release')); return c; }))
          : h('div', { class: 'card', style: { marginBottom: '20px' } }, emptyState({ title: 'Tidak ada kendaraan siap Release' })),
        h('div', { class: 'sec-t' }, 'Released Hari Ini (' + d.released.length + ')'),
        dataList({ rows: d.released, columns: [{ label: 'Nomor Polisi', render: (v) => h('b', { class: 'plate' }, v.plate_no) }, { label: 'Ekspedisi', key: 'expedition_name' }, { label: 'SPB', render: (v) => h('span', { class: 'mono' }, v.spb_number || '—') }, { label: 'Waktu Release', render: (v) => fmtTime(v.released_at) }, { label: 'Released By', key: 'released_by_name' }],
          card: (v) => ({ title: v.plate_no, pill: statusPill('RELEASED'), lines: [v.expedition_name, 'Release ' + fmtTime(v.released_at) + ' · ' + (v.released_by_name || '')] }), empty: emptyState({ title: 'Belum ada Release hari ini' }) }));
    });
  }
  load();
  return poll(load);
}
