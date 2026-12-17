// Komponen & dialog aksi kendaraan dipakai bersama halaman Outbound
import { h, fmtDateTime, fmtTime, fmtNum, fmtDuration, add } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { call, saver } from './api.js';
import { session, swr } from './store.js';
import { dialog, toast, confirmBox } from './ui/feedback.js';
import { buildForm } from './ui/form.js';

export const STATUS = {
  'REGISTERED': { cls: 'REGISTERED', next: 'Konfirmasi data registrasi' },
  'WAITING VERIFICATION': { cls: 'WAITING', next: 'Verifikasi Kedatangan' },
  'ARRIVED': { cls: 'ARRIVED', next: 'READY PL' },
  'READY PL': { cls: 'READY', next: 'Tugaskan Checker / Mulai Loading' },
  'LOADING': { cls: 'LOADING', next: 'Selesaikan Loading' },
  'LOADING COMPLETED': { cls: 'COMPLETED', next: 'Input SPB' },
  'SPB ISSUED': { cls: 'SPB', next: 'Truck Release' },
  'RELEASED': { cls: 'RELEASED', next: '' },
  'CANCELLED': { cls: 'CANCELLED', next: '' }
};
export const FLOW = ['REGISTERED', 'WAITING VERIFICATION', 'ARRIVED', 'READY PL', 'LOADING', 'LOADING COMPLETED', 'SPB ISSUED', 'RELEASED'];
const FLAG = { PENDING: ['PENDING', 'PENDING'], PAUSED: ['PAUSED', 'PAUSED'], 'MULTI-DROP': ['MULTI', 'MULTI-DROP'], NEEDS_REVIEW: ['REVIEW', 'NEEDS REVIEW'] };

export const statusPill = (s) => h('span', { class: 'st st-' + ((STATUS[s] || {}).cls || 'REGISTERED') }, s);
export const flagPill = (f) => h('span', { class: 'st st-' + FLAG[f][0] }, FLAG[f][1]);

export function truckMini(color = '#5B3DC8') {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 52 34'); s.setAttribute('class', 'truckmini'); s.setAttribute('aria-hidden', 'true');
  [['rect', { x: 1, y: 6, width: 32, height: 20, rx: 4, fill: color }], ['rect', { x: 33, y: 11, width: 16, height: 15, rx: 4, fill: '#D93642' }], ['rect', { x: 39, y: 14, width: 7, height: 5, rx: 1, fill: '#fff', 'fill-opacity': '.85' }],
    ['rect', { x: 5, y: 11, width: 16, height: 3, rx: 1.5, fill: '#FFC107' }], ['circle', { cx: 10, cy: 28, r: 4.5, fill: '#202957' }], ['circle', { cx: 40, cy: 28, r: 4.5, fill: '#202957' }]].forEach(([t, a]) => {
    const e = document.createElementNS(ns, t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); s.appendChild(e);
  });
  return s;
}

export function vehicleCard(v, onClick) {
  const c = h('button', { class: 'vcard', type: 'button', onclick: onClick },
    h('div', { class: 'hd' }, truckMini(v.status === 'CANCELLED' ? '#94A3B8' : (v.vehicle_category === 'CONTAINER' ? '#2563EB' : '#5B3DC8')),
      h('div', { style: { minWidth: 0, flex: 1 } }, h('span', { class: 'plate' }, v.plate_no), h('small', null, v.expedition_name || '—'))),
    h('div', { class: 'tags' }, statusPill(v.status), (v.flags || []).map(flagPill)),
    h('div', { class: 'ln' }, icon('inapan'), h('span', null, v.destination_text || '—')),
    h('div', { class: 'ln' }, icon('truck'), h('span', null, (v.vehicle_type || '—') + (v.volume_actual_m3 ? ' · ' + fmtNum(v.volume_actual_m3) + ' m³' : ''))),
    v.pending ? h('div', { class: 'ln' + (v.pending.overdue ? ' overdue' : '') }, icon('alert'), h('span', null, 'Pending: ' + v.pending.reason + (v.pending.est_load_date ? ' · muat ' + v.pending.est_load_date : ''))) : null,
    v.checker_name ? h('div', { class: 'ln' }, icon('checker'), h('span', null, v.checker_name + (v.door_code ? ' · ' + v.door_code.replace('DOOR_', 'Pintu ') : ''))) : null,
    STATUS[v.status] && STATUS[v.status].next && !v.pending ? h('div', { class: 'next' }, '→ ' + STATUS[v.status].next) : null);
  return c;
}

export function timeline(v) {
  const times = { 'REGISTERED': v.registered_at, 'WAITING VERIFICATION': null, 'ARRIVED': v.arrived_at, 'READY PL': v.ready_pl_at, 'LOADING': v.loading_started_at, 'LOADING COMPLETED': v.loading_finished_at, 'SPB ISSUED': v.spb_issued_at, 'RELEASED': v.released_at };
  const cur = v.status === 'CANCELLED' ? -1 : FLOW.indexOf(v.status);
  return h('div', { class: 'tl' }, FLOW.map((s, i) => h('div', { class: 'step' + (i < cur || v.status === 'RELEASED' ? ' done' : '') + (i === cur && v.status !== 'RELEASED' ? ' cur' : '') },
    h('span', { class: 'dot' }), h('span', null, s), times[s] ? h('small', null, fmtTime(times[s])) : null)));
}

/* ---------- dialog aksi ---------- */
const done = (msg, cb) => (res) => { toast(msg); swr.invalidate('delivery.'); swr.invalidate('ops.'); cb && cb(res); return true; };
const fail = (form) => (e) => { if (!(form && form.setErrors(e.fields))) toast(e.message, 'err'); return false; };
let expCache = null, capCache = {};

export async function actConfirmRegistration(v, cb) {
  if (!expCache) expCache = (await call('master.list', { type: 'expedition', active: true, all: true })).rows;
  const sel = h('select', { class: 'select', name: 'exp' }, h('option', { value: '' }, 'Silakan Pilih'), expCache.map((e) => h('option', { value: e.id, selected: e.id === v.expedition_id || null }, e.canonical_name)));
  const cap = h('select', { class: 'select', name: 'cap' });
  async function loadCaps() {
    const id = sel.value; cap.replaceChildren(h('option', { value: '' }, 'Silakan Pilih'));
    if (!id) return;
    capCache[id] = capCache[id] || (await call('master.list', { type: 'vehicle_capacity', expeditionId: id, active: true, all: true })).rows;
    capCache[id].forEach((c) => cap.appendChild(h('option', { value: c.id, selected: c.id === v.vehicle_capacity_id || null }, c.vehicle_type + ' · ' + c.capacity_m3 + ' m³')));
  }
  sel.addEventListener('change', loadCaps); await loadCaps();
  const save = saver('delivery.confirmRegistration');
  dialog({
    title: 'Konfirmasi Data Registrasi',
    body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h('div', { class: 'note warn' }, icon('alert'), h('span', null, v.match_note || 'Data Form belum cocok dengan Master.')),
      h('dl', { class: 'kv' }, h('dt', null, 'Tertulis di Form'), h('dd', null, (v.expedition_raw || v.expedition_name) + ' · ' + (v.vehicle_type_raw || v.vehicle_type))),
      h('label', { class: 'field' }, h('span', null, 'Ekspedisi ', h('i', null, '*')), sel),
      h('label', { class: 'field' }, h('span', null, 'Tipe Kendaraan ', h('i', null, '*')), cap),
      h('p', { class: 'muted', style: { fontSize: '12px' } }, 'Bila belum ada di pilihan, tambahkan dulu di Master Data → Ekspedisi & Kapasitas, termasuk variasi penulisannya agar data berikutnya cocok otomatis.')),
    actions: [{ label: 'Batal' }, { label: 'Konfirmasi', kind: 'btn-primary', onClick: () => save({ id: v.id, expeditionId: sel.value, vehicleCapacityId: cap.value, version: v.version }).then(done('Data registrasi dikonfirmasi. Status: WAITING VERIFICATION.', cb), fail()) }]
  });
}

export function actVerify(v, cb) {
  const f = buildForm([
    { name: 'arrivedAt', label: 'Waktu Kedatangan Aktual', type: 'datetime-local', required: true, full: true },
    { name: 'plateNo', label: 'Nomor Polisi', required: true }, { name: 'driverName', label: 'Nama Pengemudi' },
    { name: 'driverPhone', label: 'Nomor Telepon Pengemudi', type: 'tel', inputmode: 'tel' }, { name: 'containerNo', label: 'Nomor Kontainer' }
  ], { arrivedAt: localNow(), plateNo: v.plate_no, driverName: v.driver_name, driverPhone: v.driver_phone, containerNo: v.container_no });
  const save = saver('delivery.verifyArrival');
  dialog({
    title: 'Verifikasi Kedatangan', body: f.el,
    actions: [{ label: 'Batal' }, {
      label: 'Verifikasi', kind: 'btn-primary', onClick: () => {
        if (f.validateRequired()) return false;
        const x = f.get();
        return save({ id: v.id, version: v.version, arrivedAt: x.arrivedAt + ':00+07:00', changes: { plateNo: x.plateNo, driverName: x.driverName, driverPhone: x.driverPhone, containerNo: x.containerNo } })
          .then(done('Kedatangan terverifikasi. Status: ARRIVED.', cb), fail(f));
      }
    }]
  });
}

export function actPending(v, cb) {
  const f = buildForm([
    { name: 'reason', label: 'Alasan', required: true, full: true, max: 300 },
    { name: 'estLoadDate', label: 'Perkiraan Tanggal Muat', type: 'date' },
    { name: 'notes', label: 'Catatan', type: 'textarea', full: true }
  ], v.pending ? { reason: v.pending.reason, estLoadDate: v.pending.est_load_date, notes: v.pending.notes } : {});
  const acts = [{ label: 'Batal' }];
  if (v.pending) acts.push({ label: 'Lepas Pending', kind: 'btn-outline', onClick: () => call('delivery.releasePending', { id: v.id, pendingVersion: v.pending.version }, { write: true }).then(done('Pending dilepas. Kendaraan kembali ARRIVED.', cb), fail()) });
  acts.push({ label: v.pending ? 'Simpan Perubahan' : 'Set Pending', kind: 'btn-primary', onClick: () => { if (f.validateRequired()) return false; return call('delivery.setPending', Object.assign({ id: v.id, pendingVersion: v.pending ? v.pending.version : undefined }, f.get()), { write: true }).then(done('Penanda Pending disimpan.', cb), fail(f)); } });
  dialog({ title: 'Menunggu Proses Loading', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('p', { class: 'muted' }, 'Kendaraan Pending tidak masuk antrean Checker dan tidak bisa diberi READY PL.'), f.el), actions: acts });
}

export function actReadyPl(v, cb) {
  const chk = h('input', { type: 'checkbox' });
  dialog({
    title: 'Konfirmasi READY PL', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p', { class: 'muted' }, 'Kendaraan masuk antrean Checker setelah dikonfirmasi.'), h('label', { class: 'check' }, chk, h('span', null, 'SAP Picking List sudah tersedia'))),
    actions: [{ label: 'Batal' }, { label: 'READY PL', kind: 'btn-primary', onClick: () => { if (!chk.checked) { toast('Centang konfirmasi SAP Picking List.', 'warn'); return false; } return call('delivery.readyPl', { id: v.id, plConfirmed: true, version: v.version }, { write: true }).then(done('Status READY PL. Kendaraan masuk antrean Checker.', cb), fail()); } }]
  });
}

async function reasonAct(title, message, action, payload, msg, cb, opt = {}) {
  const r = await confirmBox({ title, message, confirmLabel: opt.label || 'Simpan', danger: !!opt.danger, reason: { min: 5 } });
  if (!r) return;
  try { const res = await call(action, Object.assign({}, payload, { reason: r.reason }), { write: true }); done(msg, cb)(res); } catch (e) { fail()(e); }
}
export const actCorrectReadyPl = (v, cb) => reasonAct('Koreksi READY PL → ARRIVED', 'Kendaraan keluar dari antrean Checker. Penugasan Checker yang ada diakhiri.', 'delivery.correctReadyPl', { id: v.id, version: v.version }, 'Status dikembalikan ke ARRIVED.', cb);
export const actCancel = (v, cb) => reasonAct('Batalkan kendaraan ' + v.plate_no + '?', 'Riwayat tetap tersimpan. Pintu Loading dilepas bila sedang dipakai.', 'delivery.cancel', { id: v.id, version: v.version }, 'Kendaraan dibatalkan.', cb, { danger: true, label: 'Batalkan Kendaraan' });
export const actReactivate = (v, cb) => reasonAct('Aktifkan kembali ' + v.plate_no + '?', 'Status kembali paling jauh ke ARRIVED. Checker dan pintu ditugaskan ulang lewat alur normal.', 'delivery.reactivate', { id: v.id, version: v.version }, 'Kendaraan aktif kembali.', cb, { label: 'Aktifkan Kembali' });

export function actVolume(v, cb) {
  const f = buildForm([{ name: 'volumeM3', label: 'Volume Aktual (m³)', type: 'number', required: true }, { name: 'reason', label: 'Alasan', required: true, full: true }], { volumeM3: v.volume_actual_m3 });
  dialog({ title: 'Koreksi Volume Aktual', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('p', { class: 'muted' }, 'Hasil pencocokan Master: ' + fmtNum(v.volume_matched_m3) + ' m³. Nilai koreksi menjadi nilai operasional.'), f.el),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: () => { if (f.validateRequired()) return false; return call('delivery.correctVolume', Object.assign({ id: v.id, version: v.version }, f.get()), { write: true }).then(done('Volume dikoreksi.', cb), fail(f)); } }] });
}

export function actDestinations(v, cb) {
  const f = buildForm([{ name: 'list', label: 'Tujuan (urut, satu per baris)', type: 'textarea', required: true, full: true }, { name: 'reason', label: 'Alasan', required: true, full: true }], { list: (v.destinations || []).map((d) => d.name).join('\n') });
  dialog({ title: 'Ubah Tujuan', body: f.el, actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: () => { if (f.validateRequired()) return false; const x = f.get(); return call('delivery.updateDestinations', { id: v.id, version: v.version, destinations: x.list.split('\n').map((s) => s.trim()).filter(Boolean), reason: x.reason }, { write: true }).then(done('Tujuan diperbarui.', cb), fail(f)); } }] });
}

export async function actAssign(v, cb, force) {
  const list = await call('checker.board', {});
  const sel = h('select', { class: 'select' }, h('option', { value: '' }, 'Silakan Pilih'), list.checkers.filter((c) => c.id !== v.checker_user_id).map((c) => h('option', { value: c.id }, c.full_name + (c.on_duty ? ' · bertugas' : '') + ' · ' + c.active_tasks + ' tugas')));
  const reason = force ? h('textarea', { class: 'textarea', rows: 2, placeholder: 'Alasan (min. 5 karakter)' }) : null;
  dialog({
    title: force ? 'Penugasan Ulang Paksa' : 'Tugaskan Checker',
    body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, force ? h('p', { class: 'muted' }, 'Checker sekarang: ' + v.checker_name + '. Handover yang menunggu akan dibatalkan.') : null,
      h('label', { class: 'field' }, h('span', null, 'Checker ', h('i', null, '*')), sel), force ? h('label', { class: 'field' }, h('span', null, 'Alasan ', h('i', null, '*')), reason) : null),
    actions: [{ label: 'Batal' }, { label: force ? 'Tugaskan Ulang' : 'Tugaskan', kind: 'btn-primary', onClick: () => {
      if (!sel.value) { toast('Silakan pilih Checker.', 'warn'); return false; }
      return call(force ? 'checker.forceReassign' : 'checker.assign', { deliveryId: v.id, checkerUserId: sel.value, reason: reason ? reason.value : undefined }, { write: true }).then(done('Checker ditugaskan.', cb), fail());
    } }]
  });
}

/** Operasi Loading oleh ADMIN/WAREHOUSE_ADMIN mewakili Checker (O-17). */
export async function actLoadingOnBehalf(v, op, cb) {
  const reason = h('textarea', { class: 'textarea', rows: 2, placeholder: 'mis. HP Checker mati / Checker lupa menekan Selesai' });
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Anda bertindak mewakili Checker ' + (v.checker_name || '') + '. Tercatat di Audit Log atas nama Anda.')));
  let door = null, cat = null, detail = null;
  if (op === 'start') {
    const doors = await call('door.list', {});
    door = h('div', { class: 'doorpick' }, doors.filter((d) => d.is_active).map((d) => h('button', { type: 'button', disabled: d.status !== 'AVAILABLE' || null, dataset: { code: d.door_code }, onclick: (e) => { door.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, d.door_code.replace('DOOR_', ''))));
    add(body, h('b', null, 'Pilih Pintu Loading'), door);
  }
  if (op === 'pause') {
    const cats = (session.boot().settings.pause_categories || []);
    cat = h('div', { class: 'catgrid' }, cats.map((c) => h('button', { type: 'button', dataset: { code: c.code }, onclick: (e) => { cat.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, c.label)));
    detail = h('input', { class: 'input', placeholder: 'Alasan (wajib untuk Lainnya)' });
    add(body, h('b', null, 'Kategori Pause'), cat, detail);
  }
  add(body, h('label', { class: 'field' }, h('span', null, 'Alasan mewakili ', h('i', null, '*')), reason));
  const title = { start: 'Mulai Loading', pause: 'Jeda Loading', resume: 'Lanjutkan Loading', finish: 'Selesaikan Loading' }[op];
  dialog({ title: title + ' (mewakili Checker)', body, actions: [{ label: 'Batal' }, { label: title, kind: 'btn-primary', onClick: () => {
    const p = { deliveryId: v.id, version: v.version, onBehalfReason: reason.value };
    if (door) { const on = door.querySelector('.on'); if (!on) { toast('Pilih pintu.', 'warn'); return false; } p.doorCode = on.dataset.code; }
    if (cat) { const on = cat.querySelector('.on'); if (!on) { toast('Pilih Kategori Pause.', 'warn'); return false; } p.category = on.dataset.code; p.reasonDetail = detail.value; }
    return call('loading.' + op, p, { write: true }).then(done(title + ' berhasil.', cb), fail());
  } }] });
}

export function actSpb(v, cb, correct) {
  const f = buildForm(correct ? [{ name: 'newNumber', label: 'Nomor SPB Baru', required: true, full: true }, { name: 'reason', label: 'Alasan', required: true, full: true }] : [{ name: 'spbNumber', label: 'Nomor SPB', required: true, full: true, help: 'Ditulis sesuai dokumen. Nomor harus unik.' }], correct ? {} : {});
  const save = saver(correct ? 'spb.correct' : 'spb.issue');
  dialog({ title: correct ? 'Koreksi SPB' : 'Input SPB', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, correct ? h('p', { class: 'muted' }, 'Nomor sekarang: ' + v.spb_number) : null, f.el),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: () => { if (f.validateRequired()) return false; return save(Object.assign({ deliveryId: v.id, version: v.version }, f.get())).then(done(correct ? 'SPB dikoreksi.' : 'SPB tersimpan. Status: SPB ISSUED.', cb), fail(f)); } }] });
}

export async function actRelease(v, cb) {
  const ok = await confirmBox({ title: 'Truck Release ' + v.plate_no + '?', message: 'Snapshot data dibuat dan kendaraan pindah ke Inapan / Bongkaran. RELEASED tidak bisa dibatalkan dengan cara biasa.', confirmLabel: 'Release' });
  if (!ok) return;
  try { const r = await saver('release.do')({ deliveryId: v.id, version: v.version }); done('Truck Release berhasil.', cb)(r); } catch (e) { fail()(e); }
}

export function actPostRelease(v, cb) {
  const f = buildForm([
    { name: 'driver_name', label: 'Nama Pengemudi' }, { name: 'driver_phone', label: 'Nomor Telepon Pengemudi', type: 'tel' },
    { name: 'plate_no', label: 'Nomor Polisi' }, { name: 'container_no', label: 'Nomor Kontainer' }, { name: 'vehicle_type', label: 'Tipe Kendaraan' },
    { name: 'reason', label: 'Alasan', required: true, full: true }
  ], v);
  dialog({ title: 'Koreksi Setelah Release', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('p', { class: 'muted' }, 'Hanya kolom di bawah yang boleh dikoreksi. Tujuan tidak dapat diubah. Snapshot Release tetap utuh.'), f.el),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: () => {
      if (f.validateRequired()) return false;
      const x = f.get(), changes = {};
      ['driver_name', 'driver_phone', 'plate_no', 'container_no', 'vehicle_type'].forEach((k) => { if (String(x[k] || '') !== String(v[k] || '')) changes[k] = x[k]; });
      return call('release.correct', { deliveryId: v.id, version: v.version, changes, reason: x.reason }, { write: true }).then(done('Koreksi tersimpan.', cb), fail(f));
    } }] });
}

/** Tombol aksi utama + aksi lain sesuai status dan izin (Bagian 4–5). */
export function actionsFor(v, reload) {
  const can = (p) => session.can(p);
  const role = session.user().role;
  const main = [], more = [];
  const B = (label, fn, kind = 'btn-primary', ic) => h('button', { class: 'btn ' + kind, type: 'button', onclick: () => fn(v, reload) }, ic ? icon(ic) : null, label);
  switch (v.status) {
    case 'REGISTERED': if (can('intake.manage')) main.push(B('Konfirmasi Data', actConfirmRegistration, 'btn-primary', 'check')); break;
    case 'WAITING VERIFICATION': if (can('delivery.verify')) main.push(B('Verifikasi Kedatangan', actVerify, 'btn-primary', 'check')); break;
    case 'ARRIVED':
      if (can('delivery.readyPl') && !v.pending) main.push(B('READY PL', actReadyPl, 'btn-primary', 'check'));
      if (can('delivery.pending')) (v.pending ? main : more).push(B(v.pending ? 'Ubah / Lepas Pending' : 'Set Pending', actPending, v.pending ? 'btn-secondary' : 'btn-outline', 'alert'));
      break;
    case 'READY PL':
      if (can('checker.assign')) main.push(v.checker_user_id ? B('Penugasan Ulang Paksa', (x, r) => actAssign(x, r, true), 'btn-outline', 'refresh') : B('Tugaskan Checker', (x, r) => actAssign(x, r, false), 'btn-primary', 'checker'));
      if (v.checker_user_id && (role === 'ADMIN' || role === 'WAREHOUSE_ADMIN')) more.push(B('Mulai Loading (mewakili)', (x, r) => actLoadingOnBehalf(x, 'start', r), 'btn-outline', 'door'));
      if (can('delivery.correctReadyPl')) more.push(B('Koreksi ke ARRIVED', actCorrectReadyPl, 'btn-outline', 'chevronLeft'));
      break;
    case 'LOADING':
      if (role === 'ADMIN' || role === 'WAREHOUSE_ADMIN') {
        if (v.loading_activity === 'PAUSED') main.push(B('Lanjutkan (mewakili)', (x, r) => actLoadingOnBehalf(x, 'resume', r), 'btn-secondary'));
        else { main.push(B('Selesaikan (mewakili)', (x, r) => actLoadingOnBehalf(x, 'finish', r), 'btn-primary', 'check')); more.push(B('Jeda (mewakili)', (x, r) => actLoadingOnBehalf(x, 'pause', r), 'btn-outline')); }
      }
      if (can('checker.forceReassign')) more.push(B('Penugasan Ulang Paksa', (x, r) => actAssign(x, r, true), 'btn-outline', 'refresh'));
      break;
    case 'LOADING COMPLETED': if (can('spb.write')) main.push(B('Input SPB', (x, r) => actSpb(x, r, false), 'btn-primary', 'spb')); break;
    case 'SPB ISSUED':
      if (can('release.do')) main.push(B('Truck Release', actRelease, 'btn-primary', 'release'));
      if (can('spb.write')) more.push(B('Koreksi SPB', (x, r) => actSpb(x, r, true), 'btn-outline', 'edit'));
      break;
    case 'RELEASED': if (can('release.correct')) more.push(B('Koreksi Setelah Release', actPostRelease, 'btn-outline', 'edit')); break;
    case 'CANCELLED': if (can('delivery.reactivate')) main.push(B('Aktifkan Kembali', actReactivate, 'btn-secondary', 'refresh')); break;
    default: break;
  }
  if (!['RELEASED', 'CANCELLED'].includes(v.status)) {
    if (can('delivery.correctVolume')) more.push(B('Koreksi Volume', actVolume, 'btn-outline'));
    if (can('delivery.editDestinations')) more.push(B('Ubah Tujuan', actDestinations, 'btn-outline'));
    if (can('delivery.cancel')) more.push(B('Batalkan', actCancel, 'btn-ghost', 'x'));
  }
  return { main, more };
}

function localNow() {
  const d = new Date(Date.now() + 7 * 3600000);
  return d.toISOString().slice(0, 16);
}
export { fmtDateTime, fmtDuration };

/**
 * Kontak driver: tombol Telepon (tel:) & WhatsApp (wa.me). Nomor sumber tidak diubah; hanya dinormalisasi untuk tautan.
 * 08xx / 8xx / +62xx / 62xx → 62xx. Nomor kosong atau tidak wajar (<9 atau >15 digit) → tanpa tombol.
 */
export function waNumber(raw) {
  let d = String(raw || '').replace(/[^0-9+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  d = d.replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? d : '';
}
export function driverContact(phone, name) {
  if (!phone) return h('span', { class: 'muted' }, '—');
  const n = waNumber(phone);
  if (!n) return h('span', { class: 'mono' }, phone);
  const msg = encodeURIComponent('Halo' + (name ? ' ' + name : '') + ', dari Gudang SIMBA.');
  return h('span', { class: 'contact' }, h('span', { class: 'mono' }, phone),
    h('a', { class: 'tel', href: 'tel:+' + n, 'aria-label': 'Telepon ' + phone }, icon('phone'), 'Telepon'),
    h('a', { class: 'wa', href: 'https://wa.me/' + n + '?text=' + msg, target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + phone }, icon('chat'), 'WhatsApp'));
}
