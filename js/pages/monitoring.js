// Delivery Monitoring v2: tabel kendaraan (filter & urutan di server, 50 baris/halaman), aksi langsung per baris, aksi massal; detail kendaraan dengan aksi sesuai status
import { h, fill, add, debounce, fmtDateTime, fmtNum, fmtDuration } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { swr, session } from '../store.js';
import { searchBox, pager } from '../ui/list.js';
import { skeletonRows, emptyState, dialog, toast } from '../ui/feedback.js';
import { statusPill, flagPill, timeline, actionsFor, driverContact } from '../ops.js';

// Label tab & status Bahasa Indonesia (keputusan pengguna 16 Des 2026). Kode status di database/API tetap.
export const ID_LBL = { REGISTERED: 'Terdaftar', 'WAITING VERIFICATION': 'Menunggu Verifikasi', ARRIVED: 'Sudah Tiba', 'READY PL': 'Ready PL', LOADING: 'Loading', 'LOADING COMPLETED': 'Loading Selesai', 'SPB ISSUED': 'SPB Terbit', RELEASED: 'Released', CANCELLED: 'Dibatalkan' };
const TABS = [['', 'Semua'], ['REGISTERED'], ['WAITING VERIFICATION'], ['ARRIVED'], ['READY PL'], ['LOADING'], ['LOADING COMPLETED'], ['SPB ISSUED'], ['RELEASED'], ['flag:PENDING', 'Pending Loading'], ['CANCELLED']];
const FLAGS = [['PAUSED', 'Pause'], ['MULTI-DROP', 'Multi-Drop'], ['NEEDS_REVIEW', 'Perlu Dicek']];
const SORTS = [['status', 'Urut status (alur kerja)'], ['reg_desc', 'Registrasi Form terbaru'], ['reg_asc', 'Registrasi Form terlama'], ['plate', 'No. Polisi A–Z'], ['expedition', 'Ekspedisi A–Z'], ['volume', 'Volume terbesar']];
const BULK = { verifyArrival: { status: 'WAITING VERIFICATION', label: 'Konfirmasi Tiba', perm: 'delivery.verify', to: 'Sudah Tiba' }, readyPl: { status: 'ARRIVED', label: 'Tandai Ready PL', perm: 'delivery.readyPl', to: 'Ready PL' }, setPending: { status: 'ARRIVED', label: 'Pending Loading', perm: 'delivery.pending', to: 'Pending Loading' } };
const PAGE = 50;
const todayWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const stPill = (s) => { const p = statusPill(s); p.textContent = ID_LBL[s] || s; p.title = s; return p; };
// Waktu ringkas WIB untuk tabel: 16/12 06.24 (tahun ditampilkan bila bukan tahun ini)
const tm = (iso) => {
  if (!iso) return '—';
  const d = new Date(new Date(iso).getTime() + 7 * 3600000), y = d.getUTCFullYear(), p2 = (n) => String(n).padStart(2, '0');
  return d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + (y !== new Date(Date.now() + 7 * 3600000).getUTCFullYear() ? '/' + String(y).slice(2) : '') + ' ' + p2(d.getUTCHours()) + '.' + p2(d.getUTCMinutes());
};

export function render(ctx) {
  if (ctx.params.id) return detail(ctx);
  const st = { status: ctx.query.status || '', flag: '', q: '', dateMode: 'aktif', from: todayWib(), to: todayWib(), expedition: '', destination: '', sort: 'status', page: 1 };
  const sel = new Map(); // id → kendaraan terpilih (aksi massal)
  let flashId = '';
  let mst = null; // cache Master ekspedisi & kubikasi untuk Konfirmasi Data di baris
  const canBulk = Object.values(BULK).some((b) => session.can(b.perm));
  const tabsEl = h('div', { class: 'mtabs', role: 'tablist' });
  const flagsEl = h('div', { class: 'chips' });
  const tableBox = h('div', { class: 'card dlist mtable' }, skeletonRows(8));
  const bulkBar = h('div', { class: 'bulkbar', hidden: true });
  const updated = h('span', { class: 'muted', style: { fontSize: '12px' } });
  const periodTxt = h('b');
  const totalTxt = h('span', { class: 'pill info' });
  const expSel = h('select', { class: 'select', 'aria-label': 'Ekspedisi', onchange: (e) => { st.expedition = e.target.value; reload(); } });
  const destSel = h('select', { class: 'select', 'aria-label': 'Tujuan', onchange: (e) => { st.destination = e.target.value; reload(); } });
  const sortSel = h('select', { class: 'select', 'aria-label': 'Urutan', onchange: (e) => { st.sort = e.target.value; reload(); } }, SORTS.map(([k, l]) => h('option', { value: k }, l)));
  const fromIn = h('input', { class: 'input', type: 'date', value: st.from, max: todayWib(), 'aria-label': 'Dari tanggal', onchange: (e) => { st.from = e.target.value; reload(); } });
  const toIn = h('input', { class: 'input', type: 'date', value: st.to, max: todayWib(), 'aria-label': 'Sampai tanggal', onchange: (e) => { st.to = e.target.value; reload(); } });
  const rangeBox = h('span', { class: 'rng', hidden: true }, fromIn, h('span', { class: 'muted' }, '–'), toIn);
  const modeBtns = [['aktif', 'Aktif'], ['hari', 'Hari Ini'], ['rentang', 'Rentang Tanggal']].map(([k, l]) => h('button', { class: 'chip-f', type: 'button', onclick: () => { st.dateMode = k; rangeBox.hidden = k !== 'rentang'; reload(); } }, l));
  ctx.el.append(
    h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Delivery Monitoring'), h('p', null, 'Tabel kendaraan dari registrasi Form sampai Truck Release. Aksi sederhana langsung dari baris; centang beberapa baris untuk aksi massal.')), updated),
    h('div', { class: 'card pad mfilter' },
      h('div', { class: 'r1' }, icon('calendar'), h('span', { class: 'lbl' }, 'Filter Tanggal:'), modeBtns, rangeBox, h('span', { class: 'sp' }), h('span', { class: 'muted', style: { fontSize: '12px' } }, 'Periode: ', periodTxt), totalTxt),
      h('div', { class: 'r2' }, searchBox('Cari No. Polisi, driver, ekspedisi, Arrival ID, SPB…', debounce((v) => { st.q = v; reload(); }, 300)), expSel, destSel, sortSel)),
    tabsEl, h('div', { style: { margin: '-4px 0 12px' } }, flagsEl), bulkBar, tableBox);
  let data = null;

  function args() {
    const a = { q: st.q, expedition: st.expedition, destination: st.destination, sort: st.sort, page: st.page, pageSize: PAGE };
    if (st.status.startsWith('flag:')) a.flags = [st.status.slice(5)]; else if (st.status) a.statuses = [st.status];
    if (st.flag) a.flags = (a.flags || []).concat(st.flag);
    if (st.dateMode === 'hari') { a.dateFrom = todayWib(); a.dateTo = todayWib(); }
    if (st.dateMode === 'rentang') { a.dateFrom = st.from; a.dateTo = st.to < st.from ? st.from : st.to; }
    return a;
  }
  function drawFilters() {
    modeBtns.forEach((b, i) => b.classList.toggle('on', ['aktif', 'hari', 'rentang'][i] === st.dateMode));
    fill(periodTxt, st.dateMode === 'aktif' ? 'Kendaraan aktif + Release/Batal hari ini (WIB)' : st.dateMode === 'hari' ? 'Registrasi hari ini (WIB)' : 'Registrasi ' + st.from + ' s/d ' + st.to + ' (WIB)');
    if (!data) return;
    const c = data.counts;
    fill(totalTxt, 'Total filter: ' + fmtNum(c.ALL) + ' unit');
    fill(tabsEl, TABS.map(([k, l]) => {
      const n = !k ? c.ALL : k.startsWith('flag:') ? c[k.slice(5)] || 0 : c[k] || 0;
      return h('button', { class: 'mtab' + (st.status === k ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(st.status === k), onclick: () => { st.status = k; reload(); } }, l || ID_LBL[k], h('span', { class: 'n' }, fmtNum(n)));
    }));
    fill(flagsEl, FLAGS.map(([k, l]) => h('button', { class: 'chip-f sm' + (st.flag === k ? ' on' : ''), type: 'button', onclick: () => { st.flag = st.flag === k ? '' : k; reload(); } }, l + ' ' + (c[k] || 0))));
    const opt = (v, l, cur) => h('option', { value: v, selected: v === cur }, l);
    fill(expSel, opt('', 'Semua Ekspedisi', st.expedition), (data.expeditions || []).map((x) => opt(x, x, st.expedition)));
    fill(destSel, opt('', 'Semua Tujuan', st.destination), (data.destinations || []).map((x) => opt(x, x, st.destination)));
  }
  function drawBulk() {
    bulkBar.hidden = !sel.size;
    if (!sel.size) return;
    const btns = Object.entries(BULK).filter(([, b]) => session.can(b.perm)).map(([op, b]) => {
      const n = [...sel.values()].filter((v) => v.status === b.status && !((op === 'readyPl' || op === 'setPending') && v.pending)).length;
      return h('button', { class: 'btn ' + (n ? 'btn-primary' : 'btn-outline'), type: 'button', disabled: !n, title: n ? '' : 'Tidak ada kendaraan terpilih berstatus ' + ID_LBL[b.status], onclick: () => bulk(op) }, icon('check'), b.label + ' (' + n + ')');
    });
    fill(bulkBar, h('b', null, sel.size + ' kendaraan dipilih'), h('span', { class: 'sp' }), btns, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { sel.clear(); drawTable(); } }, 'Batal pilih'));
  }
  function bulk(op) {
    const b = BULK[op], all = [...sel.values()];
    const items = all.filter((v) => v.status === b.status && !((op === 'readyPl' || op === 'setPending') && v.pending));
    const reason = h('input', { class: 'input', maxlength: 300, placeholder: 'mis. Barang belum siap / menunggu dokumen' }), est = h('input', { class: 'input', type: 'date' });
    const skip = all.length - items.length;
    const chk = h('input', { type: 'checkbox' });
    const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p', null, h('b', null, items.length + ' kendaraan'), ' berstatus ', h('b', null, ID_LBL[b.status]), ' akan menjadi ', h('b', null, b.to), '. Setiap kendaraan divalidasi satu per satu dengan aturan yang sama seperti aksi tunggal.'),
      skip ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, skip + ' kendaraan terpilih lainnya dilewati karena statusnya berbeda' + (op === 'readyPl' ? ' atau masih Pending' : '') + '.')) : null,
      h('div', { class: 'bulklist' }, items.map((v) => h('span', { class: 'plate' }, v.plate_no))),
      op === 'verifyArrival' ? h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Waktu kedatangan dicatat sekarang. Untuk waktu lain atau koreksi No. Polisi/driver, gunakan Konfirmasi Tiba per kendaraan.')
        : op === 'setPending' ? h('div', { class: 'form-grid' }, h('label', { class: 'field full' }, h('span', null, 'Alasan Pending (sama untuk semua) *'), reason), h('label', { class: 'field' }, h('span', null, 'Perkiraan Tanggal Muat'), est))
        : h('label', { class: 'check' }, chk, h('span', null, 'SAP Picking List sudah tersedia untuk semua kendaraan di atas')));
    dialog({ title: b.label + ' — ' + items.length + ' kendaraan', body, actions: [{ label: 'Batal' }, { label: 'Proses ' + items.length + ' kendaraan', kind: 'btn-primary', onClick: async () => {
      if (op === 'readyPl' && !chk.checked) { toast('Centang konfirmasi SAP Picking List.', 'warn'); return false; }
      if (op === 'setPending' && !reason.value.trim()) { toast('Alasan Pending wajib diisi.', 'warn'); reason.focus(); return false; }
      let r;
      try { r = await call('delivery.bulk', { op, items: items.map((v) => ({ id: v.id, version: v.version })), plConfirmed: op === 'readyPl' ? true : undefined, reason: op === 'setPending' ? reason.value.trim() : undefined, estLoadDate: op === 'setPending' ? est.value || undefined : undefined }, { write: true }); }
      catch (e) { toast(e.message, 'err'); return false; }
      sel.clear(); reload();
      dialog({ title: 'Hasil ' + b.label, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
        h('div', { class: 'note' }, icon('check'), h('span', null, r.ok.length + ' berhasil · ' + r.failed.length + ' gagal')),
        r.failed.length ? h('table', { class: 'dtable' }, h('thead', null, h('tr', null, h('th', null, 'No. Polisi'), h('th', null, 'Alasan gagal'))), h('tbody', null, r.failed.map((f) => h('tr', null, h('td', { class: 'plate' }, f.plate_no), h('td', null, f.reason))))) : null),
        actions: [{ label: 'Tutup', kind: 'btn-primary' }] });
    } }] });
  }
  // Menu aksi lain: popover posisi tetap di body agar tidak terpotong area gulir tabel
  // v1.3: Konfirmasi Data registrasi langsung di baris (tanpa pop-up). Ekspedisi & tipe tetap wajib dari Master (aturan backend).
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\b(PT|CV|TBK)\b/g, ' ').replace(/\s+/g, ' ').trim();
  async function masters() {
    if (!mst) {
      const [e, c] = await Promise.all([call('master.list', { type: 'expedition', active: true, all: true }), call('master.list', { type: 'vehicle_capacity', active: true, all: true })]);
      mst = { exps: e.rows, caps: c.rows };
    }
    return mst;
  }
  function guessExp(v, exps) {
    if (v.expedition_id && exps.some((e) => e.id === v.expedition_id)) return v.expedition_id;
    const raw = norm(v.expedition_raw || v.expedition_name); if (!raw) return '';
    const hit = exps.find((e) => [e.canonical_name].concat(String(e.name_variants || '').split('|')).some((n) => { const x = norm(n); return x && (x === raw || raw.includes(x) || x.includes(raw)); }))
      || exps.find((e) => norm(e.canonical_name).split(' ')[0] === raw.split(' ')[0]);
    return hit ? hit.id : '';
  }
  function inlineConfirm(v) {
    const sel = h('select', { class: 'select sm', 'aria-label': 'Ekspedisi ' + v.plate_no }, h('option', { value: '' }, 'Memuat…'));
    const cap = h('select', { class: 'select sm', 'aria-label': 'Tipe kendaraan ' + v.plate_no });
    const btn = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Konfirmasi');
    const box = h('div', { class: 'ic-box' }, h('small', null, 'Form: ' + (v.expedition_raw || v.expedition_name || '—') + ' · ' + (v.vehicle_type_raw || v.vehicle_type || '—')), sel, cap, btn);
    const fillCaps = () => {
      const list = mst.caps.filter((c) => c.expedition_id === sel.value), rawT = norm(v.vehicle_type_raw || v.vehicle_type);
      const pick = (list.find((c) => c.id === v.vehicle_capacity_id) || list.find((c) => norm(c.vehicle_type) === rawT || String(c.type_variants || '').split('|').some((x) => norm(x) === rawT)) || {}).id || '';
      cap.replaceChildren(h('option', { value: '' }, list.length ? 'Pilih tipe' : 'Tipe belum ada di Master'), ...list.map((c) => h('option', { value: c.id, selected: c.id === pick || null }, c.vehicle_type + ' · ' + c.capacity_m3 + ' m³')));
      btn.disabled = !(sel.value && cap.value);
    };
    masters().then(({ exps }) => {
      const g = guessExp(v, exps);
      sel.replaceChildren(h('option', { value: '' }, 'Pilih ekspedisi'), ...exps.map((e) => h('option', { value: e.id, selected: e.id === g || null }, e.canonical_name + (e.id === g && e.id !== v.expedition_id ? ' (saran)' : ''))));
      fillCaps();
    }).catch((e) => { console.error('inlineConfirm', e); toast(e.message, 'err'); });
    sel.addEventListener('change', fillCaps); cap.addEventListener('change', () => { btn.disabled = !(sel.value && cap.value); });
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'Memproses…';
      try {
        await call('delivery.confirmRegistration', { id: v.id, expeditionId: sel.value, vehicleCapacityId: cap.value, version: v.version }, { write: true });
        toast(v.plate_no + ' dikonfirmasi. Status: Menunggu Verifikasi.'); flashId = v.id; load(true);
      } catch (e) { toast(e.message, 'err'); btn.disabled = false; btn.textContent = 'Konfirmasi'; }
    });
    return box;
  }
  async function quickVerify(v, btn) {
    btn.disabled = true; btn.textContent = 'Memproses…';
    try {
      await call('delivery.verifyArrival', { id: v.id, version: v.version, changes: {} }, { write: true }); // waktu tiba = jam server
      toast(v.plate_no + ' dikonfirmasi tiba. Status: Sudah Tiba.');
      flashId = v.id; load(true);
    } catch (e) { toast(e.message, 'err'); btn.disabled = false; btn.textContent = 'Konfirmasi Tiba'; } // status lama tetap tampil bila gagal
  }
  function moreMenu(v, acts) {
    const items = [...acts.main.slice(1), ...acts.more].filter(Boolean);
    const btn = h('button', { class: 'iconbtn sm', type: 'button', 'aria-label': 'Aksi lain untuk ' + v.plate_no, 'aria-haspopup': 'menu' }, icon('more'));
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const was = document.querySelector('.rowmenu');
      if (was) { was.remove(); if (was.dataset.for === v.id) return; }
      const menu = h('div', { class: 'rowmenu', role: 'menu', dataset: { for: v.id } }, items, h('a', { class: 'btn btn-ghost', href: '#/monitoring/' + v.id }, icon('eye'), 'Detail'));
      menu.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.target.closest('button,a')) setTimeout(() => menu.remove(), 0); });
      document.body.append(menu);
      const r = btn.getBoundingClientRect(), mh = menu.offsetHeight;
      menu.style.left = Math.max(8, r.right - menu.offsetWidth) + 'px';
      menu.style.top = (r.bottom + 6 + mh > innerHeight ? Math.max(8, r.top - mh - 6) : r.bottom + 6) + 'px';
    });
    return h('span', { class: 'rowmore' }, btn);
  }
  function drawTable() {
    if (!data) return;
    drawBulk();
    if (!data.rows.length) { fill(tableBox, emptyState({ title: 'Tidak ada kendaraan', text: st.q || st.status || st.flag || st.expedition || st.destination ? 'Coba ubah filter atau kata kunci.' : 'Kendaraan dari Google Form akan muncul di sini.', ill: 'truk' })); return; }
    const allChk = h('input', { type: 'checkbox', 'aria-label': 'Pilih semua di halaman ini', checked: data.rows.every((v) => sel.has(v.id)), onchange: (e) => { data.rows.forEach((v) => (e.target.checked ? sel.set(v.id, v) : sel.delete(v.id))); drawTable(); } });
    const rowChk = (v) => h('input', { type: 'checkbox', 'aria-label': 'Pilih ' + v.plate_no, checked: sel.has(v.id), onchange: (e) => { e.target.checked ? sel.set(v.id, v) : sel.delete(v.id); drawBulk(); allChk.checked = data.rows.every((x) => sel.has(x.id)); } });
    const reload1 = () => reload();
    const cellsOf = (v) => {
      const acts = actionsFor(v, reload1);
      const dests = String(v.destination_text || '—').split(/\s*\+\s*/);
      const plate = h('div', { class: 'c-plate' }, h('a', { class: 'plate', href: '#/monitoring/' + v.id }, v.plate_no), h('small', { class: 'mono muted' }, v.id), h('small', null, v.vehicle_type || '—'));
      const exp = h('div', { class: 'c-exp' }, h('b', null, v.expedition_name || '—'), h('small', null, v.driver_name || ''), v.driver_phone ? h('small', { class: 'mono muted' }, v.driver_phone) : null);
      const dest = h('div', { class: 'c-dest' }, dests.length > 1 ? [h('span', { class: 'st st-MULTI' }, 'Multi-Drop'), h('ol', null, dests.map((d) => h('li', null, d)))] : h('span', null, icon('inapan'), dests[0]));
      const vol = h('div', { class: 'c-vol' }, v.volume_actual_m3 !== null && v.volume_actual_m3 !== undefined ? h('b', null, fmtNum(v.volume_actual_m3) + ' m³') : h('span', { class: 'muted' }, '—'), v.flags.includes('NEEDS_REVIEW') ? h('span', { class: 'st st-REVIEW' }, 'Perlu Dicek') : null);
      const time = h('div', { class: 'c-time' }, h('small', null, 'Reg: ', h('span', { class: 'mono' }, tm(v.registered_at))), v.arrived_at ? h('small', null, 'Tiba: ', h('span', { class: 'mono' }, tm(v.arrived_at))) : null, v.loading_finished_at ? h('small', null, 'Selesai: ', h('span', { class: 'mono' }, tm(v.loading_finished_at))) : null);
      const chk = h('div', { class: 'c-chk' }, v.checker_name ? h('b', null, v.checker_name) : h('span', { class: 'muted' }, '—'), v.door_code ? h('small', null, v.door_code.replace('DOOR_', 'Pintu ')) : null, v.spb_number ? h('small', { class: 'mono' }, 'SPB ' + v.spb_number) : null);
      const stat = h('div', { class: 'c-st' }, stPill(v.status), v.pending ? h('span', { class: 'st st-PENDING', title: v.pending.reason }, 'Pending') : null, v.loading_activity === 'PAUSED' ? flagPill('PAUSED') : null);
      // Konfirmasi Tiba sekali klik (waktu tiba = sekarang); koreksi data tetap lewat menu ⋯ → Verifikasi Kedatangan
      const quick = v.status === 'WAITING VERIFICATION' && session.can('delivery.verify') && !v.pending
        ? h('button', { class: 'btn btn-primary', type: 'button', onclick: (e) => quickVerify(v, e.currentTarget) }, 'Konfirmasi Tiba')
        : v.status === 'REGISTERED' && session.can('intake.manage') ? inlineConfirm(v) : null;
      const act = h('div', { class: 'c-act' }, quick || acts.main[0] || h('a', { class: 'btn btn-outline', href: '#/monitoring/' + v.id }, 'Detail'), moreMenu(v, quick ? { main: v.status === 'REGISTERED' ? [null] : [null, ...acts.main], more: acts.more } : acts));
      return [plate, exp, dest, vol, time, chk, stat, act];
    };
    const rows = data.rows.map((v) => ({ v, cells: cellsOf(v) }));
    const cardRows = data.rows.map((v) => ({ v, cells: cellsOf(v) })); // simpul DOM terpisah untuk tampilan HP
    const head = ['No. Polisi & Unit', 'Ekspedisi & Driver', 'Tujuan', 'Volume (m³)', 'Waktu', 'Checker / Shipment', 'Status', 'Aksi'];
    fill(tableBox,
      h('div', { class: 'tscroll' }, h('table', { class: 'dtable mt' },
        h('colgroup', null, canBulk ? h('col', { style: { width: '36px' } }) : null, [1, 2, 3, 4, 5, 6, 7, 8].map((i) => h('col', { class: 'c' + i }))),
        h('thead', null, h('tr', null, canBulk ? h('th', { class: 'ck' }, allChk) : null, head.map((x, i) => h('th', { class: i === 7 ? 'act' : null }, x)))),
        h('tbody', null, rows.map(({ v, cells }) => h('tr', { class: (sel.has(v.id) ? 'sel ' : '') + (v.id === flashId ? 'flash' : '') }, canBulk ? h('td', { class: 'ck' }, rowChk(v)) : null, cells.map((c, i) => h('td', { class: i === 7 ? 'act' : null }, c))))))),
      h('div', { class: 'mcards' }, cardRows.map(({ v, cells }) => h('div', { class: 'mcard' + (sel.has(v.id) ? ' sel' : '') },
        h('div', { class: 'row1' }, canBulk ? rowChk(v) : null, cells[0], cells[6]), h('div', { class: 'meta' }, cells[1], cells[2]), h('div', { class: 'meta' }, cells[3], cells[4]), cells[7]))),
      pager({ page: data.page || st.page, pageSize: PAGE, total: data.total }, (pg) => { st.page = pg; load(true); }));
  }
  function reload() { st.page = 1; load(true); }
  async function load(force) {
    drawFilters();
    const a = args(), key = 'delivery.board:' + JSON.stringify(a);
    if (!swr.peek(key)) fill(tableBox, skeletonRows(8));
    try {
      await swr.load(key, () => call('delivery.board', a), (d) => { data = d; updated.textContent = 'Diperbarui ' + fmtDateTime(d.serverNow).split(', ')[1]; drawFilters(); drawTable(); }, { maxAge: 20000, force });
    } catch (e) { fill(tableBox, emptyState({ title: 'Gagal memuat', text: e.message })); }
  }
  const closeMenus = () => document.querySelectorAll('.rowmenu').forEach((m) => m.remove());
  document.addEventListener('click', closeMenus);
  window.addEventListener('scroll', closeMenus, true);
  load();
  const sec = Number((session.boot().settings || {}).refresh_visible_sec || 60) * 1000;
  const timer = setInterval(() => { if (document.visibilityState === 'visible' && !sel.size && !document.querySelector('.overlay')) load(true); }, sec);
  return () => { clearInterval(timer); closeMenus(); document.removeEventListener('click', closeMenus); window.removeEventListener('scroll', closeMenus, true); };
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
            ['Nomor Telepon Pengemudi', driverContact(v.driver_phone, v.driver_name)], ['Nomor Kontainer', v.container_no],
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
