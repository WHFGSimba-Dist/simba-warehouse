// Pasca-Release: Inapan / Bongkaran, Inapan Manual, Container Monitoring, dan Portal Ekspedisi (§17–19).
// Portal memakai halaman yang sama dengan lingkup perusahaan dari server; tarif & SPB tidak pernah dikirim ke Portal.
import { h, fill, add, fmtDate, fmtDateTime, fmtNum, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { dataList, pager, searchBox } from '../ui/list.js';
import { buildForm } from '../ui/form.js';
import { dialog, toast, confirmBox, busy, skeletonRows, emptyState } from '../ui/feedback.js';
import { truckMini, driverContact } from '../ops.js';

const ST = {
  'DALAM PERJALANAN': 'TRAVEL', 'TIBA DI LOKASI': 'SITE', 'SELESAI BONGKAR': 'DONE',
  'SELESAI MUAT': 'PORT', 'IN TRANSIT': 'TRAVEL', 'SANDAR': 'SANDAR', 'DOORING': 'DOORING', 'TIBA LOKASI BONGKAR': 'SITE'
};
const pill = (s) => h('span', { class: 'st st-' + (ST[s] || 'REGISTERED') }, s);
const C_STAGES = ['SELESAI MUAT', 'IN TRANSIT', 'SANDAR', 'DOORING', 'TIBA LOKASI BONGKAR', 'SELESAI BONGKAR'];
const MS_LABEL = { LOADED: 'Selesai Muat', PORT_ARRIVED: 'Tiba di Pelabuhan', VESSEL_DEPARTED: 'Kapal Berangkat', VESSEL_ARRIVED: 'Kapal Sandar', DOORING: 'Dooring', SITE_ARRIVED: 'Tiba di Lokasi Tujuan', UNLOADED: 'Selesai Bongkar' };
const EV_LABEL = { VESSEL_ARRIVED: 'Kapal Sandar', DOORING: 'Dooring', SITE_ARRIVED: 'Tiba di Lokasi', UNLOADING_START: 'Mulai Bongkar', UNLOADED: 'Selesai Bongkar', NOTE: 'Catatan', CORRECTION: 'Koreksi', MANUAL_CREATE: 'Inapan Manual dibuat' };
const rupiah = (n) => (n === null || n === undefined || n === '' ? '—' : 'Rp ' + Number(n).toLocaleString('id-ID'));
const days = (n) => (n === null || n === undefined || n === '' ? '—' : n + ' hari');
const perms = () => new Set(session.boot().perms);
const isPortal = () => session.boot().user.role === 'EXPEDITION';
const head = (t, p, ...right) => h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, t), p ? h('p', null, p) : null), right);
const back = (href, label) => h('a', { href, class: 'btn btn-ghost', style: { paddingLeft: 0 } }, icon('chevronLeft'), label);
const failBox = (box, e) => fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message })));
const sdate = (iso) => (iso ? fmtDate(iso).replace(/ \d{4}$/, '') : '—');

/** Nilai datetime-local dalam WIB (tidak bergantung zona HP). */
function wibLocal(iso) {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16);
}
const fromLocal = (v) => (v ? v + ':00+07:00' : '');

function poll(fn) { const t = setInterval(() => { if (document.visibilityState === 'visible') fn(); }, Number((session.boot().settings || {}).refresh_visible_sec || 60) * 1000); return () => clearInterval(t); }

/** Dialog waktu kejadian + catatan (§19.7). */
function eventDialog({ title, help, extra, onSave }) {
  const at = h('input', { class: 'input', type: 'datetime-local', name: 'eventAt', value: wibLocal(), max: wibLocal(new Date(Date.now() + 5 * 60000).toISOString()) });
  const notes = h('input', { class: 'input', name: 'notes', maxlength: 500, placeholder: 'Opsional' });
  dialog({
    title,
    body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('label', { class: 'field' }, h('span', null, 'Waktu Kejadian (WIB) ', h('i', null, '*')), at, h('div', { class: 'help' }, help || 'Isi jam sebenarnya. Boleh diisi mundur bila terlambat mencatat. Waktu pencatatan sistem tersimpan otomatis.')),
      h('label', { class: 'field' }, h('span', null, 'Catatan'), notes), extra || null),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      if (!at.value) { toast('Waktu Kejadian wajib diisi.', 'warn'); return false; }
      try { await onSave(fromLocal(at.value), notes.value.trim()); return true; } catch (e) { toast(e.message, e.code === 'CONFLICT' ? 'warn' : 'err'); return false; }
    } }]
  });
}

export function render(ctx) {
  const map = {
    inapan: inapanList, 'p-kendaraan': inapanList, 'inapan-detail': inapanDetail, 'p-kendaraan-detail': inapanDetail, 'inapan-manual': inapanManual,
    container: containerList, 'p-kontainer': containerList, 'container-detail': containerDetail, 'p-kontainer-detail': containerDetail
  };
  return map[ctx.route.id](ctx);
}

/* =========================== Inapan / Kendaraan Portal =========================== */
function inapanList(ctx) {
  const portal = isPortal();
  const st = { status: portal ? '' : '', category: '', q: '', page: 1 };
  const P = perms();
  const chips = h('div', { class: 'chips' }), filters = h('div', { class: 'toolbar' }), box = h('div'), pagerEl = h('div');
  const top = h('div');
  const base = portal ? '#/p/kendaraan/' : '#/inapan/';
  ctx.el.append(
    portal ? top : head('Inapan / Bongkaran', 'Kendaraan yang sudah Release: progres per tujuan, hari inap, dan biaya.',
      P.has('inapan.manual') ? h('a', { class: 'btn btn-primary', href: '#/inapan/manual' }, icon('plus'), 'Inapan Manual') : null),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' } }, chips, portal ? null : filters), box, pagerEl);
  if (portal) {
    fill(top, head('Kendaraan Saya', 'Catat Tiba di Lokasi dan Selesai Bongkar untuk setiap tujuan.'));
    call('portal.home', {}).then((x) => fill(top, head(x.company || 'Kendaraan Saya', x.active + ' kendaraan masih dalam proses' + (x.containers.active ? ' · ' + x.containers.active + ' kontainer aktif' : '') + '.'))).catch(() => {});
  } else {
    add(filters,
      searchBox('Cari No. Polisi, kontainer, ekspedisi…', debounce((v) => { st.q = v; st.page = 1; load(); }, 300)),
      h('select', { class: 'select', 'aria-label': 'Kategori', onchange: (e) => { st.category = e.target.value; st.page = 1; load(); } },
        h('option', { value: '' }, 'Semua Kategori'), h('option', { value: 'TRUCK' }, 'Truck'), h('option', { value: 'CONTAINER' }, 'Container')));
  }
  async function load() {
    if (!box.firstChild) fill(box, h('div', { class: 'card' }, skeletonRows(5)));
    let d;
    try { d = await call('inapan.list', { status: st.status, category: st.category, q: st.q, page: st.page, pageSize: 30 }); } catch (e) { failBox(box, e); return; }
    const c = d.counts;
    fill(chips, [['', 'Semua', c.ALL], ['DALAM PERJALANAN', 'Dalam Perjalanan'], ['TIBA DI LOKASI', 'Tiba di Lokasi'], ['SELESAI BONGKAR', 'Selesai Bongkar']].map(([k, l, n]) =>
      h('button', { class: 'chip-f' + (st.status === k ? ' on' : ''), type: 'button', onclick: () => { st.status = k; st.page = 1; load(); } }, l + ' ' + (n !== undefined ? n : c[k] || 0))));
    if (portal) {
      fill(box, d.rows.length ? h('div', { class: 'vgrid' }, d.rows.map((r) => portalCard(r, base, load))) : h('div', { class: 'card' }, emptyState({ title: 'Belum ada kendaraan', text: 'Kendaraan muncul di sini setelah Truck Release dari gudang.' })));
    } else {
      const showCost = P.has('tariff.view');
      fill(box, dataList({
        rows: d.rows,
        columns: [
          { label: 'Nomor Polisi', render: (r) => h('a', { href: base + r.id }, h('b', { class: 'plate' }, r.plate_no), r.is_manual ? [' ', h('span', { class: 'pill' }, 'Manual')] : null, r.container_no ? h('div', { class: 'muted mono nowrap', style: { fontSize: '12px' } }, r.container_no) : null) },
          { label: 'Ekspedisi', render: (r) => h('div', null, r.expedition_name, h('div', { class: 'muted', style: { fontSize: '12px' } }, (r.vehicle_category === 'CONTAINER' ? 'Container' : 'Truck') + ' · ' + (r.vehicle_type || '—'))) },
          { label: 'Tujuan', render: (r) => destSummary(r) },
          { label: 'Release', render: (r) => h('span', { class: 'mono nowrap' }, fmtDateTime(r.released_at)) },
          { label: 'Status', render: (r) => pill(r.overall_status) },
          { label: 'Total Inap', render: (r) => days(r.total_inap_days) },
          showCost ? { label: 'Total Biaya', render: (r) => rupiah(r.total_cost) } : null
        ].filter(Boolean),
        card: (r) => ({ title: r.plate_no, pill: pill(r.overall_status), lines: [r.expedition_name + ' · ' + (r.vehicle_type || ''), r.destinations.map((x) => x.destination_name).join(' + ') + ' (' + r.done + '/' + r.total + ' selesai)', 'Release ' + fmtDateTime(r.released_at) + ' · Inap ' + days(r.total_inap_days)] }),
        actions: (r) => [h('a', { class: 'btn btn-outline', href: base + r.id }, 'Detail')],
        empty: emptyState({ title: 'Belum ada data Inapan', text: 'Data dibuat otomatis saat Truck Release, atau lewat Inapan Manual.' })
      }));
    }
    fill(pagerEl, d.total > d.pageSize ? pager(d, (p) => { st.page = p; load(); }) : null);
  }
  load();
  return poll(load);
}

function destSummary(r) {
  return h('div', null, r.destinations.map((x) => h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', fontSize: '13px' } },
    h('span', { class: 'dot-st dot-' + (ST[x.status] || 'TRAVEL') }), x.destination_name)), r.total > 1 ? h('div', { class: 'muted', style: { fontSize: '12px' } }, r.done + '/' + r.total + ' tujuan selesai') : null);
}

/** Langkah berikutnya untuk satu tujuan (dipakai kartu Portal & detail). */
function nextFor(inp, d, internal) {
  if (inp.standalone_container && d.status === 'DALAM PERJALANAN') {
    if (!inp.vessel_arrived_at) return { wait: 'Menunggu Kapal Sandar (dicatat tim gudang).' };
    if (!d.dooring_at) return internal ? { event: 'DOORING' } : { wait: 'Menunggu Dooring (dicatat tim gudang).' };
  }
  if (inp.container_id) {
    const cd = d.container_dest;
    if (!cd) return inp.overall_status === 'SELESAI BONGKAR' ? null : { wait: 'Menunggu Dooring (dicatat tim gudang)' };
    if (cd.status === 'DOORING') return { event: 'SITE_ARRIVED' };
    if (cd.status === 'TIBA LOKASI BONGKAR') return { event: 'UNLOADED' };
    if (cd.status === 'SELESAI BONGKAR') return null;
    return { wait: 'Kontainer: ' + cd.status + '. Tiba di Lokasi bisa dicatat setelah Dooring.' };
  }
  if (d.status === 'DALAM PERJALANAN') return { event: 'SITE_ARRIVED' };
  if (d.status === 'TIBA DI LOKASI') return { event: 'UNLOADED', start: !d.unloading_start_at && inp.vehicle_category !== 'CONTAINER' };
  return null;
}

function recordEvent(inp, d, event, done) {
  const t = EV_LABEL[event];
  eventDialog({
    title: t + (d ? ' — ' + d.destination_name : ' — ' + inp.plate_no),
    help: event === 'UNLOADED' ? 'Jam bongkar selesai sebenarnya. Tidak boleh lebih awal dari jam Tiba.' : (event === 'DOORING' || event === 'VESSEL_ARRIVED' ? 'Hari inap Container dihitung dari Kapal Sandar sampai Dooring.' : null),
    onSave: async (eventAt, notes) => {
      await call('inapan.event', { inapanId: inp.id, destinationId: d ? d.id : '', event, eventAt, notes, version: d ? d.version : undefined }, { write: true });
      toast(t + ' tercatat' + (d ? ' untuk ' + d.destination_name : '') + '.');
      done();
    }
  });
}

function portalCard(r, base, reload) {
  const one = r.destinations.length === 1 ? r.destinations[0] : null;
  const nx = one ? nextFor(r, one, false) : null;
  const quick = nx && nx.event && !r.container_id
    ? h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: (e) => { e.stopPropagation(); recordEvent(r, one, nx.event, reload); } }, icon(nx.event === 'SITE_ARRIVED' ? 'inapan' : 'check'), nx.event === 'SITE_ARRIVED' ? 'Tiba di Lokasi' : 'Selesai Bongkar')
    : h('a', { class: 'btn btn-outline btn-block', href: base + r.id }, r.overall_status === 'SELESAI BONGKAR' ? 'Lihat Detail' : 'Buka & Catat Progres');
  return h('div', { class: 'vcard', style: { cursor: 'default' } },
    h('a', { class: 'hd', href: base + r.id, style: { color: 'inherit', textDecoration: 'none' } }, truckMini(), h('div', { style: { flex: 1, minWidth: 0 } }, h('span', { class: 'plate' }, r.plate_no), h('small', null, (r.vehicle_type || '') + (r.container_no ? ' · ' + r.container_no : '')))),
    h('div', { class: 'tags' }, pill(r.overall_status), r.total > 1 ? h('span', { class: 'st st-MULTI' }, 'MULTI-DROP ' + r.done + '/' + r.total) : null),
    destSummary(r),
    h('div', { class: 'ln' }, icon('history'), h('span', null, 'Berangkat ' + fmtDateTime(r.released_at))),
    quick);
}

function inapanDetail(ctx) {
  const portal = isPortal(), P = perms();
  const listHref = portal ? '#/p/kendaraan' : '#/inapan';
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  ctx.el.append(back(listHref, portal ? 'Kendaraan Saya' : 'Inapan / Bongkaran'), box);
  async function load() {
    let r;
    try { r = await call('inapan.get', { id: ctx.params.id }); } catch (e) { failBox(box, e); return; }
    ctx.setTitle(r.plate_no);
    const canEvent = P.has('inapan.update'), canFix = P.has('inapan.manual');
    const kv = (pairs) => h('dl', { class: 'kv' }, pairs.filter((p) => p && p[1] !== undefined).map(([k, v]) => [h('dt', null, k), h('dd', null, v === '' || v === null ? '—' : v)]));
    fill(box,
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' } },
        h('div', { class: 'vhead' }, h('span', { class: 'plate' }, r.plate_no), pill(r.overall_status), r.total > 1 ? h('span', { class: 'st st-MULTI' }, 'MULTI-DROP') : null, r.is_manual ? h('span', { class: 'pill' }, 'Manual') : null),
        kv([
          ['Ekspedisi', r.expedition_name], ['Driver', h('span', null, r.driver_name ? h('b', { style: { marginRight: '8px' } }, r.driver_name) : null, driverContact(r.driver_phone, r.driver_name))], ['Kategori', r.vehicle_category === 'CONTAINER' ? 'Container' : 'Truck'], ['Tipe Kendaraan', r.vehicle_type],
          r.container_no ? ['Nomor Kontainer', r.container_no] : null, ['Waktu Release', fmtDateTime(r.released_at)],
          r.standalone_container ? ['Kapal Sandar', r.vessel_arrived_at ? fmtDateTime(r.vessel_arrived_at) : '—'] : null,
          ['Total Inap', days(r.total_inap_days)], r.total_cost !== undefined ? ['Total Biaya', rupiah(r.total_cost)] : null,
          r.tariff ? ['Tarif (snapshot)', rupiah(r.tariff.amount) + ' / hari'] : (r.total_cost !== undefined ? ['Tarif (snapshot)', h('span', { class: 'muted' }, 'Tarif belum diatur di Master saat Release')] : null),
          r.manual_reason ? ['Alasan Manual', r.manual_reason] : null,
          !portal && r.delivery_id ? ['Delivery', h('a', { href: '#/monitoring/' + r.delivery_id }, 'Buka di Delivery Monitoring')] : null,
          r.container_id ? ['Container', h('a', { href: (portal ? '#/p/kontainer/' : '#/inapan/container/') + r.container_id }, 'Buka progres Kontainer (' + r.container_status + ')')] : null
        ]),
        r.vehicle_category === 'CONTAINER' ? h('div', { class: 'note' }, icon('info'), h('span', null, 'Hari inap Container dihitung dari Kapal Sandar sampai Dooring' + (r.standalone_container ? ' (dicatat tim gudang di layar ini).' : '.'))) : null,
        r.standalone_container && !r.vessel_arrived_at && canEvent && !portal ? h('div', { class: 'actbar' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => recordEvent(r, null, 'VESSEL_ARRIVED', load) }, icon('ship'), 'Catat Kapal Sandar')) : null),
      h('div', { class: 'sec-t' }, icon('inapan'), 'Progres per Tujuan (' + r.done + '/' + r.total + ' selesai)'),
      h('div', { class: 'vgrid', style: { marginBottom: '14px' } }, r.destinations.map((d) => destCard(r, d, canEvent, canFix, load, !portal))),
      h('div', { class: 'card pad', style: { marginBottom: '14px' } },
        h('div', { class: 'sec-t', style: { justifyContent: 'space-between' } }, h('span', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, icon('history'), 'Riwayat'),
          canEvent ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => noteDialog(r, load) }, icon('plus'), 'Catatan') : null),
        r.history.length ? h('div', { class: 'hist' }, r.history.map((x) => h('div', { class: 'hrow' },
          h('div', { class: 'hw mono' }, fmtDateTime(x.at)),
          h('div', null, h('b', null, (EV_LABEL[x.action] || x.action) + (x.destination ? ' · ' + x.destination : '')),
            x.event_at && x.action !== 'NOTE' && x.action !== 'CORRECTION' ? h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Waktu kejadian: ' + fmtDateTime(x.event_at)) : null,
            x.notes ? h('div', { style: { fontSize: '13px' } }, x.notes) : null,
            h('div', { class: 'muted', style: { fontSize: '12px' } }, x.by))))) : h('p', { class: 'muted' }, 'Belum ada riwayat.')),
      r.corrections && r.corrections.length ? h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('edit'), 'Koreksi'),
        h('div', { class: 'hist' }, r.corrections.map((x) => h('div', { class: 'hrow' }, h('div', { class: 'hw mono' }, fmtDateTime(x.at)),
          h('div', null, h('b', null, x.field + (x.destination ? ' · ' + x.destination : '')), h('div', { style: { fontSize: '13px' } }, fmtVal(x.old_value) + ' → ' + fmtVal(x.new_value)), h('div', { class: 'muted', style: { fontSize: '12px' } }, x.reason + ' · ' + x.by)))))) : null);
  }
  load();
  return poll(load);
}

const fmtVal = (v) => (/^\d{4}-\d\d-\d\dT/.test(v || '') ? fmtDateTime(v) : v === 'true' ? 'Ya' : v === 'false' ? 'Tidak' : v || '—');

function destCard(r, d, canEvent, canFix, reload, internal) {
  const nx = nextFor(r, d, internal);
  const row = (label, at, rec) => h('div', { class: 'trow' }, h('span', null, label), h('b', { class: 'mono' }, at ? fmtDateTime(at) : '—'), rec && at ? h('small', { class: 'muted' }, 'dicatat ' + fmtDateTime(rec)) : null);
  const acts = [];
  if (canEvent && nx && nx.event) {
    if (nx.event === 'DOORING') acts.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => recordEvent(r, d, 'DOORING', reload) }, icon('truck'), 'Dooring'));
    else if (nx.event === 'SITE_ARRIVED') acts.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => recordEvent(r, d, 'SITE_ARRIVED', reload) }, icon('inapan'), 'Tiba di Lokasi'));
    else {
      if (nx.start) acts.push(h('button', { class: 'btn btn-outline', type: 'button', onclick: () => recordEvent(r, d, 'UNLOADING_START', reload) }, 'Mulai Bongkar'));
      acts.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => recordEvent(r, d, 'UNLOADED', reload) }, icon('check'), 'Selesai Bongkar'));
    }
  }
  if (canFix && !r.container_id && (d.site_arrived_at || d.dooring_at || r.vessel_arrived_at || r.total > 1)) acts.push(h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => correctDialog(r, d, reload) }, icon('edit'), 'Koreksi'));
  else if (canFix && r.container_id && r.total > 1) acts.push(h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => correctDialog(r, d, reload) }, icon('edit'), 'Tujuan Wajib'));
  return h('div', { class: 'dest' + (d.status === 'SELESAI BONGKAR' ? ' done' : '') },
    h('div', { class: 'dh' }, h('span', { class: 'seq' }, d.seq), h('b', null, d.destination_name), pill(d.status), d.is_required ? null : h('span', { class: 'pill' }, 'Tidak Wajib')),
    r.container_id ? row('Dooring', d.container_dest && d.container_dest.dooring_at) : null,
    r.standalone_container ? row('Dooring', d.dooring_at, d.dooring_recorded_at) : null,
    row('Tiba di Lokasi', d.site_arrived_at, d.site_arrived_recorded_at),
    r.vehicle_category === 'CONTAINER' ? null : row('Mulai Bongkar', d.unloading_start_at),
    row('Selesai Bongkar', d.unloading_finish_at, d.unloading_finish_recorded_at),
    h('div', { class: 'trow' }, h('span', null, 'Hari Inap'), h('b', null, days(d.inap_days)), d.inap_minutes !== null && d.inap_minutes !== '' && d.inap_minutes !== undefined ? h('small', { class: 'muted' }, Math.floor(d.inap_minutes / 60) + ' jam ' + (d.inap_minutes % 60) + ' menit') : null),
    d.notes ? h('div', { class: 'note' }, icon('clipboard'), h('span', null, d.notes)) : null,
    nx && nx.wait ? h('div', { class: 'note' }, icon('history'), h('span', null, nx.wait)) : null,
    acts.length ? h('div', { class: 'dacts' }, acts) : null);
}

function noteDialog(r, done) {
  const sel = r.destinations.length > 1 ? h('select', { class: 'select' }, h('option', { value: '' }, 'Semua tujuan'), r.destinations.map((d) => h('option', { value: d.id }, d.destination_name))) : null;
  const ta = h('textarea', { class: 'textarea', rows: 3, maxlength: 500, placeholder: 'mis. Antre bongkar di gudang tujuan' });
  dialog({ title: 'Tambah Catatan', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, sel ? h('label', { class: 'field' }, h('span', null, 'Tujuan'), sel) : null, ta),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      if (!ta.value.trim()) return false;
      try { await call('inapan.note', { inapanId: r.id, destinationId: sel ? sel.value : (r.destinations[0] || {}).id, note: ta.value.trim() }, { write: true }); toast('Catatan tersimpan.'); done(); return true; } catch (e) { toast(e.message, 'err'); return false; }
    } }] });
}

function correctDialog(r, d, done) {
  const opts = (r.container_id ? [] : [['vessel_arrived_at', 'Waktu Kapal Sandar', r.standalone_container && r.vessel_arrived_at], ['dooring_at', 'Waktu Dooring', r.standalone_container && d.dooring_at], ['site_arrived_at', 'Waktu Tiba di Lokasi', d.site_arrived_at], ['unloading_start_at', 'Waktu Mulai Bongkar', d.unloading_start_at], ['unloading_finish_at', 'Waktu Selesai Bongkar', d.unloading_finish_at]].filter((o) => o[2]))
    .concat(r.total > 1 ? [['is_required', 'Tujuan Wajib']] : []);
  if (!opts.length) { toast('Belum ada catatan untuk dikoreksi.', 'warn'); return; }
  const field = h('select', { class: 'select' }, opts.map((o) => h('option', { value: o[0] }, o[1])));
  const val = h('div');
  const draw = () => {
    const o = opts.find((x) => x[0] === field.value);
    fill(val, o[0] === 'is_required'
      ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'v', checked: d.is_required || null }), h('span', null, 'Tujuan ini wajib selesai bongkar'))
      : h('label', { class: 'field' }, h('span', null, 'Waktu Baru (WIB) ', h('i', null, '*')), h('input', { class: 'input', type: 'datetime-local', name: 'v', value: wibLocal(o[2]) })));
  };
  field.addEventListener('change', draw); draw();
  const reason = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Alasan koreksi (wajib)' });
  dialog({ title: 'Koreksi — ' + d.destination_name, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('label', { class: 'field' }, h('span', null, 'Yang dikoreksi'), field), val, h('label', { class: 'field' }, h('span', null, 'Alasan ', h('i', null, '*')), reason)),
    actions: [{ label: 'Batal' }, { label: 'Simpan Koreksi', kind: 'btn-primary', onClick: async () => {
      const v = val.querySelector('[name=v]');
      if (reason.value.trim().length < 5) { toast('Alasan minimal 5 karakter.', 'warn'); return false; }
      const value = v.type === 'checkbox' ? v.checked : fromLocal(v.value);
      try { await call('inapan.correct', { inapanId: r.id, destinationId: d.id, field: field.value, value, reason: reason.value.trim(), version: d.version }, { write: true }); toast('Koreksi tersimpan.'); done(); return true; } catch (e) { toast(e.message, 'err'); return false; }
    } }] });
}

/* =========================== Inapan Manual =========================== */
function inapanManual(ctx) {
  const box = h('div', { class: 'card pad', style: { maxWidth: '760px' } }, skeletonRows(4));
  ctx.el.append(back('#/inapan', 'Inapan / Bongkaran'), head('Inapan Manual', 'Untuk kendaraan yang tidak tercatat lewat Truck Release. Alasan wajib dan tercatat di Audit Log.'), box);
  (async () => {
    let exps;
    try { exps = (await call('master.list', { type: 'expedition', active: true, all: true })).rows.map((e) => ({ value: e.id, label: e.canonical_name })); } catch (e) { failBox(box, e); return; }
    const f = buildForm([
      { name: 'expeditionId', label: 'Ekspedisi', type: 'select', required: true, options: exps },
      { name: 'category', label: 'Kategori Kendaraan', type: 'select', required: true, options: [{ value: 'TRUCK', label: 'Truck' }, { value: 'CONTAINER', label: 'Container' }] },
      { name: 'plateNo', label: 'Nomor Polisi', required: true, max: 20, placeholder: 'mis. B 9123 KXT' },
      { name: 'vehicleType', label: 'Tipe Kendaraan', required: true, max: 60, placeholder: 'mis. CDD LONG' },
      { name: 'containerNo', label: 'Nomor Kontainer', max: 30, help: 'Wajib untuk kategori Container.' },
      { name: 'releasedAt', label: 'Waktu Berangkat (WIB)', type: 'datetime-local', required: true },
      { name: 'destinations', label: 'Tujuan', required: true, full: true, max: 300, help: 'Beberapa tujuan dipisah tanda + untuk MULTI-DROP, mis. BANDUNG + GARUT.' },
      { name: 'reason', label: 'Alasan', type: 'textarea', required: true, full: true, max: 300 }
    ], { category: 'TRUCK', releasedAt: wibLocal() });
    const save = h('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), 'Simpan Inapan Manual');
    fill(box, f.el, h('div', { class: 'actbar', style: { marginTop: '16px' } }, h('a', { class: 'btn btn-outline', href: '#/inapan' }, 'Batal'), save));
    const submit = async (confirmDuplicate) => {
      const v = f.get();
      const body = Object.assign({}, v, { releasedAt: fromLocal(v.releasedAt), confirmDuplicate: !!confirmDuplicate });
      try {
        const r = await call('inapan.manualCreate', body, { write: true });
        toast('Inapan Manual tersimpan.'); location.hash = '#/inapan/' + r.id;
      } catch (e) {
        if (e.code === 'DUPLICATE') {
          if (await confirmBox({ title: 'Kemungkinan data ganda', message: e.message, confirmLabel: 'Tetap Simpan' })) return submit(true);
          return;
        }
        if (!f.setErrors(e.fields)) toast(e.message, 'err');
      }
    };
    save.addEventListener('click', () => busy(save, async () => { if (f.validateRequired()) return; await submit(false); }));
  })();
}

/* =========================== Container Monitoring =========================== */
function containerList(ctx) {
  const portal = isPortal();
  const st = { status: '', size: '', q: '', page: 1 };
  const chips = h('div', { class: 'chips' }), filters = h('div', { class: 'toolbar' }), box = h('div'), pagerEl = h('div');
  const base = portal ? '#/p/kontainer/' : '#/inapan/container/';
  ctx.el.append(head(portal ? 'Kontainer Saya' : 'Container Monitoring', portal ? 'Catat Tiba di Lokasi Tujuan dan Selesai Bongkar setelah Dooring.' : 'Kontainer 20 FT dan 40 FT sejak Selesai Muat sampai Selesai Bongkar.'),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' } }, chips, filters), box, pagerEl);
  add(filters,
    searchBox('Cari No. Kontainer, Seal, tujuan…', debounce((v) => { st.q = v; st.page = 1; load(); }, 300)),
    h('select', { class: 'select', 'aria-label': 'Ukuran', onchange: (e) => { st.size = e.target.value; st.page = 1; load(); } }, h('option', { value: '' }, 'Semua Ukuran'), h('option', { value: 'FT20' }, '20 FT'), h('option', { value: 'FT40' }, '40 FT')));
  async function load() {
    if (!box.firstChild) fill(box, h('div', { class: 'card' }, skeletonRows(5)));
    let d;
    try { d = await call('container.list', { status: st.status, size: st.size, q: st.q, page: st.page, pageSize: 30 }); } catch (e) { failBox(box, e); return; }
    fill(chips, [['', 'Semua']].concat(C_STAGES.map((s) => [s, s.charAt(0) + s.slice(1).toLowerCase()])).map(([k, l]) =>
      h('button', { class: 'chip-f' + (st.status === k ? ' on' : ''), type: 'button', onclick: () => { st.status = k; st.page = 1; load(); } }, l + ' ' + (k ? d.counts[k] || 0 : d.counts.ALL))));
    const per = (r, col) => (r.total === 1 ? sdate(r.destinations[0][col]) : r.destinations.filter((x) => x[col]).length + '/' + r.total);
    if (portal) {
      fill(box, d.rows.length ? h('div', { class: 'vgrid' }, d.rows.map((r) => containerCard(r, base, load))) : h('div', { class: 'card' }, emptyState({ title: 'Belum ada kontainer', text: 'Kontainer 20/40 FT muncul di sini setelah Truck Release.' })));
    } else {
      fill(box, dataList({
        rows: d.rows,
        columns: [
          { label: 'Tanggal Muat', render: (r) => h('span', { class: 'mono nowrap' }, sdate(r.loading_date)) },
          { label: 'Ekspedisi', key: 'expedition_name' },
          { label: 'Nomor Kontainer', render: (r) => h('a', { href: base + r.id }, h('b', { class: 'mono nowrap' }, r.container_no)) },
          { label: 'Seal Number', render: (r) => r.seal_number || h('span', { class: 'muted' }, '—') },
          { label: 'Tipe Truk', key: 'truck_type' },
          { label: 'Ukuran', render: (r) => r.container_size === 'FT40' ? '40 FT' : '20 FT' },
          { label: 'Tujuan', render: (r) => r.destination_text },
          { label: 'Tiba Pelabuhan', render: (r) => sdate(r.port_arrived_at) },
          { label: 'Kapal Berangkat', render: (r) => sdate(r.vessel_departed_at) },
          { label: 'Kapal Sandar', render: (r) => sdate(r.vessel_arrived_at) },
          { label: 'Dooring', render: (r) => per(r, 'dooring_at') },
          { label: 'Tiba di Lokasi', render: (r) => per(r, 'site_arrived_at') },
          { label: 'Bongkar', render: (r) => per(r, 'unloaded_at') },
          { label: 'Status', render: (r) => pill(r.status) }
        ],
        card: (r) => ({ title: r.container_no, pill: pill(r.status), lines: [r.expedition_name + ' · ' + (r.container_size === 'FT40' ? '40 FT' : '20 FT') + (r.seal_number ? ' · Seal ' + r.seal_number : ''), r.destination_text, 'Muat ' + sdate(r.loading_date) + (r.vessel_arrived_at ? ' · Sandar ' + sdate(r.vessel_arrived_at) : '')] }),
        actions: (r) => [h('a', { class: 'btn btn-outline', href: base + r.id }, 'Detail')],
        empty: emptyState({ title: 'Belum ada kontainer', text: 'Kontainer 20/40 FT dibuat otomatis saat Truck Release.' })
      }));
    }
    fill(pagerEl, d.total > d.pageSize ? pager(d, (p) => { st.page = p; load(); }) : null);
  }
  load();
  return poll(load);
}

function containerCard(r, base, reload) {
  const acts = r.destinations.filter((x) => r.next.destinations[x.id]).map((x) => {
    const m = r.next.destinations[x.id];
    return h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => milestoneAct(r, m, x, reload) }, icon(m === 'SITE_ARRIVED' ? 'inapan' : 'check'), MS_LABEL[m] + (r.total > 1 ? ' · ' + x.destination_name : ''));
  });
  return h('div', { class: 'vcard', style: { cursor: 'default' } },
    h('a', { class: 'hd', href: base + r.id, style: { color: 'inherit', textDecoration: 'none' } }, h('span', { class: 'cbox' }, icon('ship')), h('div', { style: { flex: 1, minWidth: 0 } }, h('span', { class: 'plate mono' }, r.container_no), h('small', null, (r.container_size === 'FT40' ? '40 FT' : '20 FT') + ' · ' + r.truck_type))),
    h('div', { class: 'tags' }, pill(r.status), r.total > 1 ? h('span', { class: 'st st-MULTI' }, 'MULTI-DROP ' + r.done + '/' + r.total) : null),
    h('div', { class: 'ln' }, icon('inapan'), h('span', null, r.destination_text)),
    stageBar(r.status),
    acts.length ? acts : h('a', { class: 'btn btn-outline btn-block', href: base + r.id }, 'Lihat Progres'));
}

function stageBar(status) {
  const i = C_STAGES.indexOf(status);
  return h('div', { class: 'sbar', title: status }, C_STAGES.map((s, k) => h('span', { class: k <= i ? 'on' : '' })));
}

function milestoneAct(c, m, dest, done, skip) {
  const skipBox = skip ? h('label', { class: 'field' }, h('span', null, 'Alasan Lompat Tahap ', h('i', null, '*')), h('textarea', { class: 'textarea', rows: 2, name: 'skip', placeholder: 'mis. Data pelabuhan tidak tersedia' })) : null;
  eventDialog({
    title: MS_LABEL[m] + (dest ? ' — ' + dest.destination_name : ''),
    help: m === 'DOORING' ? 'Hari inap Container dihitung dari Kapal Sandar sampai Dooring.' : null,
    extra: skipBox,
    onSave: async (eventAt, notes) => {
      const body = { id: c.id, milestone: m, destinationId: dest ? dest.id : '', eventAt, notes, version: c.version };
      if (skip) { body.skipReason = skipBox.querySelector('textarea').value.trim(); if (body.skipReason.length < 5) throw new Error('Alasan lompat tahap minimal 5 karakter.'); }
      await call('container.milestone', body, { write: true });
      toast(MS_LABEL[m] + ' tercatat.');
      done();
    }
  });
}

function containerDetail(ctx) {
  const portal = isPortal(), P = perms(), role = session.boot().user.role;
  const listHref = portal ? '#/p/kontainer' : '#/inapan/container';
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  ctx.el.append(back(listHref, portal ? 'Kontainer Saya' : 'Container Monitoring'), box);
  async function load() {
    let c;
    try { c = await call('container.get', { id: ctx.params.id }); } catch (e) { failBox(box, e); return; }
    ctx.setTitle(c.container_no);
    const internal = !portal && P.has('container.update');
    const kv = (pairs) => h('dl', { class: 'kv' }, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v === '' || v === null || v === undefined ? '—' : v)]));
    const sealBtn = internal && role !== 'MANAGER' ? h('button', { class: 'btn btn-ghost', type: 'button', style: { padding: '0 6px', minHeight: '28px' }, onclick: () => sealDialog(c, load) }, icon('edit'), c.seal_number ? 'Ubah' : 'Isi') : null;
    const steps = [['LOADED', c.loading_date], ['PORT_ARRIVED', c.port_arrived_at], ['VESSEL_DEPARTED', c.vessel_departed_at], ['VESSEL_ARRIVED', c.vessel_arrived_at]];
    const nextC = c.next.container;
    fill(box,
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' } },
        h('div', { class: 'vhead' }, h('span', { class: 'plate mono' }, c.container_no), pill(c.status), h('span', { class: 'pill info' }, c.container_size === 'FT40' ? '40 FT' : '20 FT'), c.total > 1 ? h('span', { class: 'st st-MULTI' }, 'MULTI-DROP') : null),
        kv([['Ekspedisi', c.expedition_name], ['Tipe Truk', c.truck_type], ['Seal Number', h('span', null, c.seal_number || '—', ' ', sealBtn)], ['Tujuan', c.destination_text],
          !portal && c.delivery_id ? ['Delivery', h('a', { href: '#/monitoring/' + c.delivery_id }, 'Buka di Delivery Monitoring')] : null,
          !portal && c.inapan_id ? ['Inapan', h('a', { href: '#/inapan/' + c.inapan_id }, 'Buka Inapan / hari inap')] : null]),
        h('div', { class: 'tl' }, steps.map(([m, at], k) => h('div', { class: 'step' + (at ? ' done' : (m === nextC ? ' cur' : '')) }, h('span', { class: 'dot' }), MS_LABEL[m], h('small', null, at ? sdate(at) : '—')))),
        nextC ? h('div', { class: 'actbar' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => milestoneAct(c, nextC, null, load) }, icon('ship'), 'Catat ' + MS_LABEL[nextC]),
          role === 'ADMIN' ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => skipDialog(c, load) }, 'Lompat Tahap') : null) : null),
      h('div', { class: 'sec-t' }, icon('inapan'), 'Progres per Tujuan (' + c.done + '/' + c.total + ' selesai)'),
      h('div', { class: 'vgrid', style: { marginBottom: '14px' } }, c.destinations.map((d) => {
        const m = c.next.destinations[d.id];
        const row = (label, at) => h('div', { class: 'trow' }, h('span', null, label), h('b', { class: 'mono' }, at ? fmtDateTime(at) : '—'));
        return h('div', { class: 'dest' + (d.status === 'SELESAI BONGKAR' ? ' done' : '') },
          h('div', { class: 'dh' }, h('span', { class: 'seq' }, d.seq), h('b', null, d.destination_name), pill(d.status), d.is_required ? null : h('span', { class: 'pill' }, 'Tidak Wajib')),
          row('Dooring', d.dooring_at), row('Tiba di Lokasi', d.site_arrived_at), row('Selesai Bongkar', d.unloaded_at),
          m ? h('div', { class: 'dacts' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => milestoneAct(c, m, d, load) }, icon(m === 'UNLOADED' ? 'check' : 'inapan'), 'Catat ' + MS_LABEL[m])) : null,
          !m && d.status !== 'SELESAI BONGKAR' && C_STAGES.indexOf(d.status) < 2 ? h('div', { class: 'note' }, icon('history'), h('span', null, 'Menunggu Kapal Sandar.')) : null,
          !m && portal && d.status === 'SANDAR' ? h('div', { class: 'note' }, icon('history'), h('span', null, 'Menunggu Dooring (dicatat tim gudang).')) : null);
      })),
      h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('history'), 'Riwayat Tahap'),
        h('div', { class: 'hist' }, c.history.map((x) => h('div', { class: 'hrow' },
          h('div', { class: 'hw mono' }, fmtDateTime(x.at)),
          h('div', { style: { flex: 1 } }, h('b', null, x.label + (x.destination ? ' · ' + x.destination : '')),
            h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Waktu kejadian: ' + fmtDateTime(x.event_at) + (x.prev_status && x.prev_status !== x.new_status ? ' · ' + x.prev_status + ' → ' + x.new_status : '')),
            x.reason ? h('div', { style: { fontSize: '13px' } }, x.reason) : null, x.notes ? h('div', { style: { fontSize: '13px' } }, x.notes) : null,
            h('div', { class: 'muted', style: { fontSize: '12px' } }, x.by)),
          x.correctable ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => fixDialog(c, x, load) }, icon('edit'), 'Koreksi') : null)))));
  }
  load();
  return poll(load);
}

function sealDialog(c, done) {
  const inp = h('input', { class: 'input', maxlength: 40, value: c.seal_number || '', placeholder: 'mis. SL-778812' });
  dialog({ title: 'Seal Number — ' + c.container_no, body: h('label', { class: 'field' }, h('span', null, 'Seal Number ', h('i', null, '*')), inp),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      if (!inp.value.trim()) return false;
      try { await call('container.setSeal', { id: c.id, sealNumber: inp.value.trim(), version: c.version }, { write: true }); toast('Seal Number tersimpan.'); done(); return true; } catch (e) { toast(e.message, 'err'); return false; }
    } }] });
}

function skipDialog(c, done) {
  const order = ['PORT_ARRIVED', 'VESSEL_DEPARTED', 'VESSEL_ARRIVED'];
  const left = order.slice(order.indexOf(c.next.container) + 1);
  if (!left.length) { toast('Tidak ada tahap kontainer yang bisa dilompati. Tahap berikutnya dicatat per tujuan.', 'warn'); return; }
  const sel = h('select', { class: 'select' }, left.map((m) => h('option', { value: m }, MS_LABEL[m])));
  dialog({ title: 'Lompat Tahap (Admin)', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('p', { class: 'muted' }, 'Tahap yang dilompati tetap kosong. Alasan tersimpan di riwayat.'), h('label', { class: 'field' }, h('span', null, 'Langsung ke tahap'), sel)),
    actions: [{ label: 'Batal' }, { label: 'Lanjut', kind: 'btn-primary', onClick: () => { milestoneAct(c, sel.value, null, done, true); return true; } }] });
}

function fixDialog(c, x, done) {
  const at = h('input', { class: 'input', type: 'datetime-local', value: wibLocal(x.event_at) });
  const reason = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Alasan koreksi (wajib)' });
  dialog({ title: 'Koreksi ' + x.label + (x.destination ? ' — ' + x.destination : ''), body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
    h('p', { class: 'muted' }, 'Riwayat lama tetap tersimpan; koreksi ditambahkan sebagai baris baru.'),
    h('label', { class: 'field' }, h('span', null, 'Waktu Kejadian Baru (WIB) ', h('i', null, '*')), at), h('label', { class: 'field' }, h('span', null, 'Alasan ', h('i', null, '*')), reason)),
  actions: [{ label: 'Batal' }, { label: 'Simpan Koreksi', kind: 'btn-primary', onClick: async () => {
    if (reason.value.trim().length < 5) { toast('Alasan minimal 5 karakter.', 'warn'); return false; }
    try { await call('container.correct', { id: c.id, milestoneId: x.id, eventAt: fromLocal(at.value), reason: reason.value.trim() }, { write: true }); toast('Koreksi tersimpan.'); done(); return true; } catch (e) { toast(e.message, 'err'); return false; }
  } }] });
}
