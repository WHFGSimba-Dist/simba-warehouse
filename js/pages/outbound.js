// Halaman Outbound ringkas: Kotak Masuk Registrasi, Delivery Planning, Tugas Checker, Loading Management,
// Loading Complete, SPB / Nomor Pengiriman, Truck Release. Dipilih berdasarkan route.
import { art } from '../ui/art.js';
import { h, fill, add, fmtDateTime, fmtTime, fmtNum, fmtDuration, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session, swr } from '../store.js';
import { dataList, searchBox } from '../ui/list.js';
import { buildForm } from '../ui/form.js';
import { dialog, toast, confirmBox, busy, skeletonRows, emptyState } from '../ui/feedback.js';
import { vehicleCard, statusPill, actConfirmRegistration, actAssign, actSpb, actRelease } from '../ops.js';
const PIC = {'calendar': 'ic_delivery', 'truck': 'truk_dist', 'cube': 'karton', 'chart': 'monitor', 'alert': 'rute'}; // v1.3: ikon KPI 3D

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
// Delivery Planning v2: Plan vs Actual GForm (Master Prompt Final §8). Satu baris rencana = satu kendaraan (aturan SIMBA).
const CMP_ST = { SESUAI: ['Sesuai', 'st-COMPLETED'], VOLUME_KURANG: ['Volume kurang', 'st-PENDING'], BELUM_DATANG: ['Belum datang', 'st-REGISTERED'] };
const pct = (n) => (Math.round(Number(n || 0) * 10) / 10).toLocaleString('id-ID') + '%';
function planning(ctx) {
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const st = { from: today, to: today, q: '', status: '' };
  const canWrite = session.can('plan.write');
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Dari tanggal' }), to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Sampai tanggal' });
  const stSel = h('select', { class: 'select', 'aria-label': 'Status realisasi', onchange: (e) => { st.status = e.target.value; draw(); } },
    h('option', { value: '' }, 'Semua Status'), Object.entries(CMP_ST).map(([k, [l]]) => h('option', { value: k }, l)));
  const kpiBox = h('div', { class: 'kx-row five' }), tblBox = h('div', { class: 'card dlist' }, skeletonRows(5)), unBox = h('div', { class: 'card dlist' });
  const tblTitle = h('b'), unTitle = h('b');
  let exps = null, caps = null, data = null;
  ctx.el.append(
    head('Delivery Planning & Perbandingan Aktual GForm', 'Rencana keberangkatan armada dibandingkan otomatis dengan kedatangan aktual dari GForm. Satu baris rencana = satu kendaraan.', canWrite ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => edit(null) }, icon('plus'), 'Tambah Rencana') : null),
    h('div', { class: 'card pad pfilter' }, h('label', { class: 'field' }, h('span', null, 'Dari Tanggal'), from), h('label', { class: 'field' }, h('span', null, 'Sampai Tanggal'), to),
      h('label', { class: 'field' }, h('span', null, 'Status Realisasi'), stSel), h('label', { class: 'field grow' }, h('span', null, 'Cari Planning / No. Polisi'), searchBox('Tujuan, ekspedisi, tipe kendaraan, No. Polisi…', debounce((v) => { st.q = v.toUpperCase(); draw(); }, 200)))),
    kpiBox,
    h('div', { class: 'card pad-t' }, h('div', { class: 'sec-in' }, tblTitle, h('small', null, 'Setiap kendaraan GForm hanya dapat tertaut ke satu rencana. Tautan otomatis: tanggal, ekspedisi, dan tipe kendaraan sama.')), tblBox),
    h('div', { class: 'card pad-t warn-t' }, h('div', { class: 'sec-in' }, h('span', { class: 'ttl' }, icon('alert'), unTitle), h('small', null, 'Kendaraan GForm pada rentang ini yang belum cocok ke rencana mana pun. Tinjau atau tautkan manual.')), unBox));
  [from, to].forEach((i) => i.addEventListener('change', () => { st.from = from.value || today; st.to = to.value < st.from ? st.from : to.value; load(); }));
  const kpi = (label, value, sub, ic, tone) => h('div', { class: 'kx tone-' + tone }, h('span', { class: 'kx-i' + (PIC[ic] ? ' pic' : '') }, PIC[ic] ? h('img', { src: art(PIC[ic]), alt: '', loading: 'lazy' }) : icon(ic, null, { duo: true })), h('div', { class: 'kx-t' }, h('span', { class: 'k' }, label), h('b', { class: 'v' }, value), sub ? h('small', null, sub) : null));
  const hit = (r) => !st.q || [r.destination_text, r.expedition_name, r.vehicle_type, r.plate_no, r.vehicle && r.vehicle.plate_no].some((x) => String(x || '').toUpperCase().includes(st.q));
  function draw() {
    if (!data) return;
    const s = data.summary;
    fill(kpiBox, kpi('Total Unit Rencana', fmtNum(s.plan_units), fmtNum(s.plan_units) + ' baris planning', 'calendar', 'navy'),
      kpi('Realisasi Unit (GForm)', fmtNum(s.actual_units), 'Sisa belum datang: ' + fmtNum(s.plan_units - s.actual_units) + ' unit', 'truck', 'green'),
      kpi('Target Volume Rencana', fmtNum(s.plan_volume_m3) + ' m³', 'dari input planning', 'cube', 'purple'),
      kpi('Aktual Volume & Capaian', fmtNum(s.actual_volume_m3) + ' m³', pct(s.achievement_pct) + ' terealisasi', 'chart', 'blue'),
      kpi('Kedatangan Non-Planning', fmtNum(s.unplanned), 'kendaraan GForm belum tertaut', 'alert', 'yellow'));
    const rows = data.plans.filter((r) => (!st.status || r.compare_status === st.status) && hit(r));
    fill(tblTitle, 'Daftar Delivery Planning vs Aktual GForm (' + rows.length + ')');
    const veh = (r) => r.vehicle ? h('div', { class: 'c-plate' }, h('a', { class: 'plate', href: '#/monitoring/' + r.vehicle.id }, r.vehicle.plate_no), h('small', null, (r.match === 'MANUAL' ? 'Tautan manual · ' : 'Cocok otomatis · ') + r.vehicle.status)) : h('span', { class: 'muted' }, '—');
    const acts = (r) => canWrite ? h('div', { class: 'c-act' }, h('button', { class: 'btn btn-outline sm', type: 'button', onclick: () => edit(r) }, 'Ubah'),
      r.match === 'MANUAL' ? h('button', { class: 'btn btn-ghost sm', type: 'button', onclick: () => unlink(r.vehicle) }, 'Lepas') : null) : null;
    fill(tblBox, rows.length ? h('div', { class: 'tscroll' }, h('table', { class: 'dtable pva' },
      h('thead', null, h('tr', null, ['Tanggal', 'Tujuan', 'Ekspedisi & Tipe', 'Plan Unit', 'Aktual Unit', 'Sisa', 'Plan Vol (m³)', 'Aktual Vol (m³)', '% Capaian', 'Status', 'Kendaraan GForm', 'Aksi'].map((x, i) => h('th', { class: i >= 3 && i <= 8 ? 'num' : null }, x)))),
      h('tbody', null, rows.map((r) => h('tr', null, h('td', { class: 'mono' }, r.planning_date), h('td', null, h('b', null, r.destination_text), r.planned_qty ? h('small', { class: 'muted', style: { display: 'block' } }, 'Jumlah rencana (barang): ' + fmtNum(r.planned_qty)) : null),
        h('td', null, h('b', null, r.expedition_name), h('small', { class: 'muted', style: { display: 'block' } }, r.vehicle_type)),
        h('td', { class: 'num' }, r.plan_units), h('td', { class: 'num' }, r.actual_units), h('td', { class: 'num' }, r.remaining_units),
        h('td', { class: 'num' }, fmtNum(r.planned_volume_m3)), h('td', { class: 'num' }, r.vehicle ? fmtNum(r.actual_volume_m3) : '—'),
        h('td', { class: 'num' }, h('span', { class: 'pct ' + (r.achievement_pct >= 100 ? 'ok' : r.achievement_pct > 0 ? 'mid' : 'no') }, pct(r.achievement_pct))),
        h('td', null, h('span', { class: 'st ' + CMP_ST[r.compare_status][1] }, CMP_ST[r.compare_status][0])), h('td', null, veh(r)), h('td', null, acts(r)))))))
      : emptyState({ title: 'Belum ada Delivery Planning', text: 'Belum ada rencana pada rentang tanggal yang dipilih.', ill: 'truk' }));
    const un = data.unplanned.filter(hit);
    fill(unTitle, 'Kedatangan GForm Tidak Terencana (' + un.length + ')');
    fill(unBox, un.length ? h('div', { class: 'tscroll' }, h('table', { class: 'dtable' },
      h('thead', null, h('tr', null, ['Tanggal & Jam', 'No. Polisi', 'Ekspedisi', 'Tipe Kendaraan', 'Tujuan', 'Volume Aktual', 'Status', 'Tindakan'].map((x) => h('th', null, x)))),
      h('tbody', null, un.map((v) => h('tr', null, h('td', { class: 'mono' }, fmtDateTime(v.arrived_at || v.registered_at)), h('td', null, h('a', { class: 'plate', href: '#/monitoring/' + v.id }, v.plate_no)),
        h('td', null, v.expedition_name || '—'), h('td', null, v.vehicle_type || '—'), h('td', null, v.destination_text || '—'), h('td', null, v.volume_actual_m3 != null && v.volume_actual_m3 !== '' ? fmtNum(v.volume_actual_m3) + ' m³' : '—'), h('td', null, statusPill(v.status)),
        h('td', null, canWrite ? h('button', { class: 'btn btn-outline sm', type: 'button', onclick: () => link(v) }, icon('plus'), 'Tautkan') : '—'))))))
      : h('div', { class: 'note', style: { margin: '12px' } }, icon('check'), h('span', null, 'Semua kedatangan GForm pada rentang ini sudah terhubung ke Delivery Planning.')));
  }
  async function load() {
    fill(tblBox, skeletonRows(5));
    try { data = await call('plan.compare', { dateFrom: st.from, dateTo: st.to }); draw(); } catch (e) { fill(tblBox, emptyState({ title: 'Gagal memuat', text: e.message })); }
  }
  function link(v) {
    const free = data.plans.filter((r) => !r.vehicle || r.match === 'AUTO');
    if (!free.length) { toast('Tidak ada rencana yang bisa ditautkan pada rentang ini. Tambah rencana dulu.', 'warn'); return; }
    const sel = h('select', { class: 'select' }, free.map((r) => h('option', { value: r.id }, r.planning_date + ' · ' + r.destination_text + ' · ' + r.expedition_name + ' · ' + r.vehicle_type + (r.vehicle ? ' (saat ini cocok otomatis ke ' + r.vehicle.plate_no + ')' : ''))));
    dialog({ title: 'Tautkan ' + v.plate_no + ' ke Rencana', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('p', null, 'Pilih rencana untuk kendaraan ini. Satu rencana hanya untuk satu kendaraan.'), sel),
      actions: [{ label: 'Batal' }, { label: 'Tautkan', kind: 'btn-primary', onClick: async () => {
        try { await call('plan.link', { planId: sel.value, deliveryId: v.id, version: v.version }, { write: true }); toast('Kendaraan ditautkan ke rencana.'); load(); return true; } catch (e) { toast(e.message, 'err'); return false; }
      } }] });
  }
  async function unlink(v) {
    if (!(await confirmBox('Lepas tautan ' + v.plate_no + ' dari rencana ini?'))) return;
    try { await call('plan.unlink', { deliveryId: v.id, version: v.version }, { write: true }); toast('Tautan dilepas.'); load(); } catch (e) { toast(e.message, 'err'); }
  }
  async function edit(r) {
    if (!exps) {
      const [e, c] = await Promise.all([call('master.list', { type: 'expedition', active: true, all: true }), call('master.list', { type: 'vehicle_capacity', active: true, all: true })]);
      exps = e.rows; caps = c.rows;
    }
    const f = buildForm([
      { name: 'planning_date', label: 'Tanggal Pengiriman', type: 'date', required: true },
      { name: 'destination_text', label: 'Tujuan', required: true, full: true, help: 'Beberapa tujuan dipisah tanda + untuk MULTI-DROP.' }, { name: 'vehicle_type', label: 'Tipe Kendaraan', required: true },
      { name: 'delivery_type', label: 'Jenis Pengiriman', type: 'select', options: [{ value: 'REGULER', label: 'REGULER' }, { value: 'MULTI-DROP', label: 'MULTI-DROP' }] },
      { name: 'planned_qty', label: 'Jumlah Rencana (barang)', type: 'number' }, { name: 'planned_volume_m3', label: 'Volume Rencana (m³)', type: 'number' }, { name: 'notes', label: 'Catatan', type: 'textarea', full: true }
    ], r || { planning_date: st.from });
    // Nama Ekspedisi: combobox yang bisa dicari (nama baku + variasi penulisan dari Master)
    const lid = 'exp-list-' + Date.now(), tid = 'vt-list-' + Date.now();
    const cur = r ? exps.find((e) => e.id === r.expedition_id) : null;
    const expIn = h('input', { class: 'input', list: lid, autocomplete: 'off', placeholder: 'Ketik untuk mencari ekspedisi…', value: cur ? cur.canonical_name : '' });
    const expErr = h('small', { class: 'err', hidden: true });
    const dl = h('datalist', { id: lid }, exps.map((e) => h('option', { value: e.canonical_name }, (e.name_variants || '').replace(/\|/g, ', '))));
    const tl = h('datalist', { id: tid });
    const findExp = (txt) => { const u = String(txt || '').trim().toUpperCase(); return exps.find((e) => e.canonical_name === u || String(e.name_variants || '').split('|').includes(u)); };
    const syncTypes = () => { const e = findExp(expIn.value); fill(tl, (e ? caps.filter((c) => c.expedition_id === e.id) : []).map((c) => h('option', { value: c.vehicle_type }, c.capacity_m3 + ' m³'))); };
    expIn.addEventListener('input', () => { expErr.hidden = true; syncTypes(); }); syncTypes();
    const field = h('label', { class: 'field combo' }, h('span', null, 'Nama Ekspedisi ', h('em', { class: 'req' }, '*')), expIn, dl, expErr);
    f.el.insertBefore(field, f.el.children[1] || null);
    const vt = f.el.querySelector('[name=vehicle_type]'); if (vt) { vt.setAttribute('list', tid); f.el.append(tl); }
    dialog({ title: r ? 'Ubah Rencana' : 'Tambah Rencana', body: f.el, actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      const ex = findExp(expIn.value);
      const bad = f.validateRequired();
      if (!ex) { expErr.textContent = expIn.value ? 'Ekspedisi tidak ada di Master Data. Pilih dari daftar (nama baru diajukan lewat Master Data / Pengajuan Perubahan).' : 'Silakan pilih Ekspedisi.'; expErr.hidden = false; return false; }
      if (bad) return false;
      try { await call('plan.save', Object.assign(f.get(), { expedition_id: ex.id }, r ? { id: r.id, version: r.version } : {}), { write: true }); toast('Data berhasil disimpan.'); load(); return true; } catch (e) { if (!f.setErrors(e.fields)) toast(e.message, 'err'); return false; }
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
