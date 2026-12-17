// Dashboard (§6), Reports & Ekspor (§21, Lampiran D), Audit Log (§22), Status Sistem (Bagian 8.4).
import { art, slideshow } from '../ui/art.js';
import { h, fill, add, fmtDate, fmtDateTime, fmtNum, fmtDuration, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { dataList, pager, searchBox } from '../ui/list.js';
import { dialog, toast, busy, skeletonRows, emptyState } from '../ui/feedback.js';
import { dailyChart, hbarChart } from '../ui/chart.js';

const head = (t, p, ...right) => h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, t), p ? h('p', null, p) : null), right);
const todayWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 7 * 3600000 - n * 86400000).toISOString().slice(0, 10);
const failBox = (box, e) => fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message })));

export function render(ctx) {
  return ({ dashboard, reports, audit, 'status-sistem': systemStatus })[ctx.route.id](ctx);
}

/* ---------- komponen kecil ---------- */
function tile(label, value, sub, href, tone) {
  const inner = [h('span', { class: 'k' }, label), h('b', { class: 'v' }, value), sub ? h('small', null, sub) : null];
  return href ? h('a', { class: 'tile' + (tone ? ' ' + tone : ''), href }, inner) : h('div', { class: 'tile' + (tone ? ' ' + tone : '') }, inner);
}
/** Batang horizontal satu warna (besaran), nilai ditulis dengan tinta teks; title = tooltip. */
function bars(rows, unit) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Belum ada data.');
  return h('div', { class: 'hbars', role: 'table' }, rows.map((r) => h('div', { class: 'hb', role: 'row', title: r.label + ': ' + fmtNum(r.value) + (unit ? ' ' + unit : '') },
    h('span', { class: 'l', role: 'cell' }, r.label), h('span', { class: 'track' }, h('span', { class: 'fill', style: { width: Math.max(2, r.value / max * 100) + '%' } })), h('b', { role: 'cell' }, fmtNum(r.value)))));
}
const card = (title, ic, ...kids) => h('div', { class: 'card pad dcard' }, h('div', { class: 'sec-t' }, icon(ic), title), kids);

/* =========================== Dashboard =========================== */
/** Kartu KPI: ikon geometris di petak pastel + angka besar + keterangan. tone: blue|green|orange|purple|red|yellow|navy */
function kpi(label, value, sub, ic, tone, href, pic) {
  const inner = [h('span', { class: 'kx-i' + (pic ? ' pic' : '') }, pic ? h('img', { src: art(pic), alt: '', loading: 'lazy' }) : icon(ic, null, { duo: true })), h('div', { class: 'kx-t' }, h('span', { class: 'k' }, label), h('b', { class: 'v' }, value), sub ? h('small', null, sub) : null)];
  return href ? h('a', { class: 'kx tone-' + tone, href }, inner) : h('div', { class: 'kx tone-' + tone }, inner);
}
const STATE_LBL = { LOADING: ['Loading', 'st-LOADING'], PAUSED: ['Pause', 'st-PAUSED'], ASSIGNED: ['Ditugaskan', 'st-ARRIVED'], IDLE: ['Tanpa tugas', 'st-REGISTERED'], OFF: ['Tidak login', 'st-REGISTERED'] };

// Garis kuning di bawah sapaan (digambar saat halaman dibuka)
function swoosh() {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 220 14'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'w-swoosh'); s.setAttribute('preserveAspectRatio', 'none');
  p.setAttribute('d', 'M4 9 C60 2 150 2 216 7'); s.append(p); return s;
}
const QUICK = [
  { label: 'Receiving', sub: 'Terima barang masuk', href: '#/receiving/baru', icon: 'receive', tone: 'blue', perm: ['receiving.write'], pic: 'ic_receiving' },
  { label: 'Putaway', sub: 'Simpan barang ke Bin', href: '#/putaway', icon: 'putaway', tone: 'green', perm: ['putaway.write', 'receiving.view'], pic: 'ic_putaway' },
  { label: 'Delivery Planning', sub: 'Rencana vs aktual', href: '#/planning', icon: 'calendar', tone: 'purple', perm: ['plan.view', 'plan.write'], pic: 'rute' },
  { label: 'Delivery Monitoring', sub: 'Status armada', href: '#/monitoring', icon: 'truck', tone: 'red', perm: ['delivery.view'], pic: 'ic_delivery' }
];

function dashboard(ctx) {
  let date = todayWib(), range = 14;
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  const trendBox = h('div', { class: 'ch-grid' }, h('div', { class: 'card pad' }, skeletonRows(4)));
  const detailBox = h('div');
  const dateIn = h('input', { class: 'input', type: 'date', value: date, max: todayWib(), 'aria-label': 'Tanggal', onchange: (e) => setDate(e.target.value || todayWib()) });
  const stamp = h('span', { class: 'muted', style: { fontSize: '12px' } });
  const quick = (lbl, fn) => h('button', { class: 'chip-f', type: 'button', onclick: fn }, lbl);
  const qToday = quick('Hari Ini', () => setDate(todayWib())), qYest = quick('Kemarin', () => setDate(daysAgo(1)));
  const dateLbl = h('b');
  function setDate(d) { date = d; dateIn.value = d; qToday.classList.toggle('on', d === todayWib()); qYest.classList.toggle('on', d === daysAgo(1)); load(); }
  const rangeBtns = [7, 14, 30].map((n) => h('button', { class: 'chip-f' + (n === range ? ' on' : ''), type: 'button', onclick: () => { range = n; rangeBtns.forEach((b, i) => b.classList.toggle('on', [7, 14, 30][i] === n)); loadTrends(); } }, n + ' hari'));
  const rangeLbl = h('span', { class: 'muted', style: { fontSize: '12px' } });
  const u = session.user() || {};
  const hl = h('div', { class: 'hero-hl' });
  const longDate = new Date(Date.now() + 7 * 3600e3).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const hero = h('section', { class: 'welcome' },
    h('div', { class: 'w-t' },
      h('span', { class: 'w-live' }, h('span', { class: 'dot' }), 'Live'),
      h('h2', null, h('span', { class: 'w-name' }, 'Halo, ' + String(u.full_name || 'Tim Gudang').split(' ')[0] + '!',
        swoosh())),
      h('p', null, 'Selamat bekerja. Pantau aktivitas gudang dan distribusi SIMBA hari ini.'),
      h('span', { class: 'w-date' }, icon('calendar'), longDate + ' (WIB)'), stamp, hl),
    slideshow({ cls: 'w-ss' }));
  ctx.el.append(
    hero,
    h('div', { class: 'qlinks' }, QUICK.filter((q) => q.perm.some((x) => session.can(x))).map((q) => h('a', { class: 'ql tone-' + q.tone, href: q.href },
      h('span', { class: 'kx-i pic' }, h('img', { src: art(q.pic), alt: '' })), h('span', { class: 't' }, h('b', null, q.label), h('small', null, q.sub)), icon('chevronRight', 'ar')))),
    h('div', { class: 'card pad dash-period' }, icon('calendar'), h('span', { class: 'lbl' }, 'Tanggal:'), qToday, qYest, h('span', { class: 'sp' }), dateIn),
    box,
    h('div', { class: 'sec-t big' }, icon('chart'), 'Operation KPI Analytics', h('span', { class: 'sp' }), rangeLbl, h('div', { class: 'chips' }, rangeBtns)),
    trendBox, detailBox);
  qToday.classList.add('on');
  async function loadTrends() {
    let d;
    try { d = await call('dashboard.trends', { from: daysAgo(range - 1), to: todayWib() }); } catch (e) { failBox(trendBox, e); return; }
    fill(rangeLbl, 'Rentang grafik: ' + fmtDate(d.from) + ' – ' + fmtDate(d.to));
    const cc = (title, src, node) => h('div', { class: 'card pad ch-card' }, h('div', { class: 'ch-h1' }, h('b', null, title), h('small', null, src)), node);
    fill(trendBox,
      cc('Tren QTY Diterima per Tanggal', 'Receiving · tanggal receiving · CTN', dailyChart(d.days, d.qty_received, { int: true, unit: 'CTN', color: 'var(--c-blue)', label: 'QTY diterima' })),
      cc('Receiving Discrepancy per Tanggal', 'Transaksi Receiving yang punya selisih', dailyChart(d.days, d.receiving_discrepancy, { type: 'bar', unit: 'transaksi', color: '#D97706', label: 'Receiving discrepancy' })),
      cc('Tren Delivery per Tanggal', 'Kendaraan terdaftar (tanpa Dibatalkan) · tanggal registrasi', dailyChart(d.days, d.delivery, { int: true, unit: 'kendaraan', color: 'var(--c-orange)', label: 'Delivery' })),
      cc('Tren Volume Harian', 'Σ volume aktual kendaraan terdaftar · m³', dailyChart(d.days, d.volume_m3, { unit: 'm³', color: 'var(--c-purple)', label: 'Volume harian' })),
      cc('Total Kubikasi per Checker', 'Loading selesai pada rentang · m³', hbarChart(d.checkers.map((c) => ({ label: c.name, value: c.volume_m3 })), { unit: 'm³', color: 'var(--c-navy)' })),
      cc('Armada Selesai per Checker', 'Sesi Loading selesai pada rentang', hbarChart(d.checkers.map((c) => ({ label: c.name, value: c.vehicles })), { unit: 'armada', color: 'var(--c-green)' })));
  }
  async function load() {
    let d;
    try { d = await call('dashboard.summary', { date }); } catch (e) { failBox(box, e); return; }
    fill(stamp, 'Diperbarui ' + fmtDateTime(d.serverNow).split(', ')[1]);
    const hi = (n, txt, tone, href) => h('a', { class: 'hl tone-' + tone, href }, h('b', null, fmtNum(n)), h('span', null, txt));
    fill(hl, d.isToday ? [hi(d.overview.waiting, 'kendaraan menunggu muat', 'yellow', '#/monitoring'), hi(d.overview.loading, 'sedang loading', 'orange', '#/loading'), hi(d.warehouse.receiving, 'Receiving hari ini', 'blue', '#/receiving')] : null);
    fill(dateLbl, fmtDate(d.date));
    const k = d.delivery.kpi, w = d.warehouse, o = d.overview;
    const mon = (s) => '#/monitoring?status=' + encodeURIComponent(s);
    fill(box,
      d.alerts.length ? h('div', { class: 'alerts' }, d.alerts.map((a) => h('a', { class: 'alert ' + a.level, href: a.href }, icon(a.level === 'err' ? 'alert' : a.level === 'warn' ? 'alert' : 'info'), h('b', null, a.count), h('span', null, a.text)))) : h('div', { class: 'note', style: { marginBottom: '14px' } }, icon('check'), h('span', null, 'Tidak ada hal yang perlu perhatian.')),
      h('div', { class: 'sec-t big' }, icon('layers'), 'Warehouse Summary'),
      h('div', { class: 'kx-row' },
        kpi('Inbound / Receiving', fmtNum(w.receiving), fmtNum(w.qty) + ' CTN diterima · tgl receiving', 'receive', 'blue', '#/receiving', 'scanner'),
        kpi('Putaway Selesai', fmtNum(w.putaway_done) + ' / ' + fmtNum(w.receiving), fmtNum(w.putaway) + ' alokasi Bin · Receiving tanggal ini', 'putaway', 'green', '#/putaway', 'forklift'),
        kpi('Delivery Terdaftar', fmtNum(w.delivery), 'kendaraan · tgl registrasi', 'truck', 'orange', '#/monitoring', 'truk_dist'),
        kpi('Kubikasi', fmtNum(w.volume_m3) + ' m³', 'Σ volume aktual kendaraan terdaftar', 'cube', 'purple', null, 'karton')),
      h('div', { class: 'sec-t big' }, icon('monitor'), 'Delivery Overview', h('small', { class: 'muted' }, ' · kendaraan terdaftar ' + fmtDate(d.date) + ', dikelompokkan menurut status saat ini')),
      h('div', { class: 'kx-row five' },
        kpi('Total Registrasi', fmtNum(o.total), o.cancelled ? o.cancelled + ' dibatalkan (tidak dihitung)' : 'tanpa yang dibatalkan', 'clipboard', 'navy', null, 'checklist'),
        kpi('Tunggu Muat', fmtNum(o.waiting), 'Registered s/d READY PL', 'history', 'yellow', null, 'ic_loading'),
        kpi('Sedang Loading', fmtNum(o.loading), 'LOADING (termasuk Pause)', 'door', 'orange', null, 'dock'),
        kpi('Loading Selesai', fmtNum(o.done), 'Loading Completed & SPB Issued', 'done', 'green', null, 'ic_picking'),
        kpi('SPB Released', fmtNum(o.released), 'sudah keluar gudang', 'release', 'blue', null, 'truk_kota')),
      h('div', { class: 'live-row' }, h('span', { class: 'lbl' }, 'Status aktif saat ini:'),
        [['REGISTERED', 'Registered'], ['WAITING VERIFICATION', 'Menunggu Verifikasi'], ['ARRIVED', 'Arrived'], ['READY PL', 'Ready PL'], ['LOADING', 'Loading'], ['LOADING COMPLETED', 'Loading Completed'], ['SPB ISSUED', 'SPB Issued']]
          .map(([s, l]) => h('a', { class: 'st st-' + ({ 'WAITING VERIFICATION': 'WAITING', 'READY PL': 'READY', 'LOADING COMPLETED': 'COMPLETED', 'SPB ISSUED': 'SPB' }[s] || s), href: mon(s) }, l + ' ' + fmtNum(k[s]))),
        k.PENDING.total ? h('span', { class: 'st st-PENDING' }, 'Pending ' + k.PENDING.total) : null),
      h('div', { class: 'sec-t big' }, icon('checker'), 'Checker Monitoring', h('small', { class: 'muted' }, ' · volume & armada dari Loading selesai ' + fmtDate(d.date))),
      h('div', { class: 'card dlist' }, d.checker_monitor.length ? h('table', { class: 'dtable cm' },
        h('thead', null, h('tr', null, h('th', null, 'Checker'), h('th', null, 'Status'), h('th', null, 'Tugas aktif'), h('th', { class: 'num' }, 'Armada selesai'), h('th', { class: 'num' }, 'Volume (m³)'))),
        h('tbody', null, d.checker_monitor.map((c) => h('tr', null, h('td', null, h('b', null, c.name)), h('td', null, h('span', { class: 'st ' + STATE_LBL[c.state][1] }, STATE_LBL[c.state][0]), c.plate_no ? h('small', { class: 'muted mono', style: { marginLeft: '6px' } }, c.plate_no) : null),
          h('td', null, c.tasks || '—'), h('td', { class: 'num' }, fmtNum(c.vehicles)), h('td', { class: 'num' }, fmtNum(c.volume_m3))))))
        : emptyState({ title: 'Belum ada aktivitas Checker', text: 'Checker yang login atau menyelesaikan Loading pada tanggal ini akan tampil di sini.', ill: 'forklift' })),
    );
    fill(detailBox, h('div', { class: 'sec-t big' }, icon('dashboard'), 'Detail Operasional'),
      h('div', { class: 'dgrid' },
        card('Pemuatan', 'door',
          h('div', { class: 'minidoors' }, d.loading.doors.map((x) => h('span', { class: 'md ' + (x.status === 'AVAILABLE' ? 'free' : 'occ'), title: x.label + ': ' + (x.status === 'AVAILABLE' ? 'Kosong' : 'Terpakai') }, x.door_code.replace('DOOR_', '')))),
          h('div', { class: 'kpis' }, h('div', null, h('b', null, d.loading.sessions.length), h('span', null, 'sedang dimuat')), h('div', null, h('b', null, d.loading.finished), h('span', null, 'selesai ' + (d.isToday ? 'hari ini' : fmtDate(d.date)))),
            h('div', null, h('b', null, d.loading.avg_active_min === null ? '—' : fmtDuration(d.loading.avg_active_min)), h('span', null, 'rata-rata Loading'))),
          d.loading.sessions.length ? h('div', { class: 'mlist' }, d.loading.sessions.map((s) => h('div', null, h('b', { class: 'mono' }, s.door_code.replace('DOOR_', 'P')), h('span', null, s.plate_no + ' · ' + s.checker), h('span', { class: 'st ' + (s.activity === 'PAUSED' ? 'st-PAUSED' : 'st-LOADING') }, s.activity === 'PAUSED' ? 'PAUSED ' + fmtDuration(s.pause_min) : fmtDuration(s.active_min))))) : null,
          h('a', { href: '#/loading', class: 'more' }, 'Buka Live Gudang →')),
        card('Checker', 'checker',
          h('div', { class: 'kpis' }, h('div', null, h('b', null, d.checkers.on_duty), h('span', null, 'sedang bertugas')), h('div', null, h('b', null, d.checkers.free), h('span', null, 'tanpa tugas'))),
          d.checkers.list.length ? h('div', { class: 'mlist' }, d.checkers.list.map((c) => h('div', null, h('span', null, c.name), h('span', { class: 'muted' }, c.tasks ? c.tasks + ' tugas' : 'kosong')))) : h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Belum ada Checker yang login.'),
          h('a', { href: '#/tugas-checker', class: 'more' }, 'Atur Tugas Checker →')),
        card('Barang Masuk — ' + fmtDate(d.date), 'receive',
          h('div', { class: 'kpis' }, h('div', null, h('b', null, d.inbound.receiving), h('span', null, 'Receiving')), h('div', null, h('b', null, d.inbound.items), h('span', null, 'item')), h('div', null, h('b', null, fmtNum(d.inbound.qty)), h('span', null, 'CTN')), h('div', null, h('b', null, d.inbound.putaway), h('span', null, 'alokasi Bin'))),
          h('div', { class: 'chips', style: { flexWrap: 'wrap', margin: '6px 0' } }, Object.entries(d.inbound.to).map(([s, n]) => h('span', { class: 'pill' }, (s === 'NO TO REQUIRED' ? 'No TO Required' : s.charAt(0) + s.slice(1).toLowerCase()) + ' ' + n))),
          h('div', { class: 'sub' }, 'Jumlah per Shift (CTN)'), bars(d.inbound.shifts.map((s) => ({ label: s.shift, value: s.qty })), 'CTN'),
          h('div', { class: 'sub' }, 'Distribusi Bin teratas (CTN)'), bars(d.inbound.bins.map((b) => ({ label: b.bin, value: b.qty })), 'CTN')),
        card('Bongkaran', 'inapan',
          h('div', { class: 'kpis' }, h('div', null, h('b', null, d.unloading.travel), h('span', null, 'dalam perjalanan')), h('div', null, h('b', null, d.unloading.site), h('span', null, 'tujuan tiba ' + (d.isToday ? 'hari ini' : fmtDate(d.date)))),
            h('div', null, h('b', null, d.unloading.waiting_unload), h('span', null, 'tujuan menunggu bongkar')), h('div', null, h('b', null, d.unloading.avg_inap_days === null ? '—' : d.unloading.avg_inap_days), h('span', null, 'rata-rata hari inap'))),
          h('div', { class: 'sub' }, 'Ekspedisi (kendaraan belum selesai)'), bars(d.unloading.expeditions.map((x) => ({ label: x.name, value: x.count })), 'kendaraan'),
          h('div', { class: 'sub' }, 'Tujuan belum selesai bongkar'), bars(d.unloading.destinations.map((x) => ({ label: x.name, value: x.count })), 'tujuan'),
          h('a', { href: '#/inapan', class: 'more' }, 'Buka Inapan / Bongkaran →')),
        card('Kontainer', 'ship',
          h('div', { class: 'kpis' }, h('div', null, h('b', null, d.container.ft20), h('span', null, '20 FT aktif')), h('div', null, h('b', null, d.container.ft40), h('span', null, '40 FT aktif'))),
          h('div', { class: 'sub' }, 'Kontainer per tahap'), bars(Object.entries(d.container.stages).map(([s, n]) => ({ label: s.charAt(0) + s.slice(1).toLowerCase(), value: n })), 'kontainer'),
          h('a', { href: '#/inapan/container', class: 'more' }, 'Buka Container Monitoring →'))));
  }
  load(); loadTrends();
  const t = setInterval(() => { if (document.visibilityState === 'visible' && date === todayWib()) load(); }, Number((session.boot().settings || {}).refresh_visible_sec || 60) * 1000);
  return () => clearInterval(t);
}

/* =========================== Reports =========================== */
const fmtCell = (c, v) => {
  if (v === null || v === undefined || v === '') return '';
  if (c.type === 'dt') return fmtDateTime(v);
  if (c.type === 'date') return fmtDate(v);
  return v;
};
function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(window[globalName]); s.onerror = () => rej(new Error('Gagal memuat penulis Excel.')); add(document.head, s); });
}
function download(blob, name) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 200); }
const csvEsc = (v) => { const s = String(v === null || v === undefined ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function reports(ctx) {
  const st = { report: '', from: daysAgo(6), to: todayWib(), data: null };
  const pick = h('div', { class: 'rpick' }), out = h('div');
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Dari tanggal', onchange: (e) => { st.from = e.target.value; } });
  const to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Sampai tanggal', onchange: (e) => { st.to = e.target.value; } });
  const show = h('button', { class: 'btn btn-primary', type: 'button' }, icon('search'), 'Tampilkan');
  const maxDays = Number((session.boot().settings || {}).export_max_days || 92);
  ctx.el.append(head('Reports & Ekspor', 'Pilih laporan dan rentang tanggal (maksimal ' + maxDays + ' hari). Unduh sebagai Excel, CSV, atau cetak.'),
    h('div', { class: 'card pad', style: { marginBottom: '14px' } }, h('div', { class: 'sec-t' }, icon('chart'), '1. Pilih Laporan'), pick,
      h('div', { class: 'sec-t', style: { marginTop: '14px' } }, icon('plan'), '2. Rentang Tanggal'), h('div', { class: 'toolbar', style: { marginBottom: 0 } }, h('div', { class: 'drange' }, from, h('span', null, '–'), to), show)), out);
  call('report.list', {}).then((list) => {
    fill(pick, list.map((r) => h('button', { type: 'button', class: 'rbtn', dataset: { k: r.key }, onclick: (e) => { st.report = r.key; pick.querySelectorAll('.rbtn').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, r.label)));
  }).catch((e) => failBox(pick, e));
  show.addEventListener('click', () => busy(show, async () => {
    if (!st.report) { toast('Pilih laporan terlebih dahulu.', 'warn'); return; }
    fill(out, h('div', { class: 'card' }, skeletonRows(6)));
    try { st.data = await call('report.data', { report: st.report, dateFrom: st.from, dateTo: st.to }); } catch (e) { failBox(out, e); return; }
    draw();
  }));
  function draw() {
    const d = st.data, total = d.sheets.reduce((s, x) => s + x.rows.length, 0);
    const PREVIEW = 200;
    fill(out, h('div', { class: 'card pad printable' },
      h('div', { class: 'rhead' }, h('div', null, h('h3', null, d.title), h('p', { class: 'muted' }, fmtDate(d.dateFrom) + ' – ' + fmtDate(d.dateTo) + ' · ' + fmtNum(total) + ' baris · dibuat ' + fmtDateTime(d.generatedAt))),
        h('div', { class: 'actbar noprint' },
          h('button', { class: 'btn btn-primary', type: 'button', disabled: !total || null, onclick: (e) => busy(e.currentTarget, () => xlsx()) }, icon('download'), 'Excel'),
          h('button', { class: 'btn btn-outline', type: 'button', disabled: !total || null, onclick: (e) => busy(e.currentTarget, () => csv()) }, icon('download'), 'CSV'),
          h('button', { class: 'btn btn-outline', type: 'button', disabled: !total || null, onclick: () => { log('PRINT'); window.print(); } }, icon('spb'), 'Cetak'))),
      d.sheets.map((s) => [d.sheets.length > 1 ? h('h4', { class: 'sheet-t' }, s.name + ' (' + fmtNum(s.rows.length) + ' baris)') : null,
        s.rows.length ? h('div', { class: 'tscroll' }, h('table', { class: 'rtable' }, h('thead', null, h('tr', null, s.columns.map((c) => h('th', { class: c.type === 'num' ? 'n' : null }, c.label)))),
          h('tbody', null, s.rows.slice(0, PREVIEW).map((r) => h('tr', null, s.columns.map((c) => h('td', { class: c.type === 'num' ? 'n' : null }, String(fmtCell(c, r[c.key])))))))))
          : emptyState({ title: 'Tidak ada data', text: 'Coba rentang tanggal lain.' }),
        s.rows.length > PREVIEW ? h('p', { class: 'muted noprint', style: { fontSize: '12px', marginTop: '6px' } }, 'Pratinjau ' + PREVIEW + ' baris pertama. File unduhan berisi semua ' + fmtNum(s.rows.length) + ' baris.') : null])));
  }
  const fname = (ext, sheet) => 'SIMBA_' + st.data.title.replace(/[^A-Za-z0-9]+/g, '_') + (sheet ? '_' + sheet.replace(/[^A-Za-z0-9]+/g, '_') : '') + '_' + st.data.dateFrom + '_sd_' + st.data.dateTo + '.' + ext;
  const log = (fmt) => call('report.data', { report: st.report, dateFrom: st.data.dateFrom, dateTo: st.data.dateTo, format: fmt }).catch(() => {});
  async function xlsx() {
    const write = await loadScript('js/vendor/write-excel-file.min.js', 'writeXlsxFile');
    const sheets = st.data.sheets.map((s) => ({ sheet: s.name.slice(0, 31), data: [s.columns.map((c) => ({ value: c.label, fontWeight: 'bold' }))].concat(s.rows.map((r) => s.columns.map((c) => {
      const v = r[c.key];
      if (c.type === 'num') return v === null || v === undefined || v === '' ? null : { type: Number, value: Number(v) };
      return { type: String, value: String(fmtCell(c, v)) };
    }))) }));
    await write(sheets).toFile(fname('xlsx'));
    log('XLSX'); toast('File Excel diunduh.');
  }
  function csv() {
    st.data.sheets.forEach((s) => {
      const lines = [s.columns.map((c) => csvEsc(c.label)).join(',')].concat(s.rows.map((r) => s.columns.map((c) => csvEsc(c.type === 'num' ? r[c.key] : fmtCell(c, r[c.key]))).join(',')));
      download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fname('csv', st.data.sheets.length > 1 ? s.name : ''));
    });
    log('CSV'); toast('File CSV diunduh.');
  }
}

/* =========================== Audit Log =========================== */
function audit(ctx) {
  const st = { from: daysAgo(1), to: todayWib(), module: '', q: '', page: 1 };
  const box = h('div'), pg = h('div');
  const mod = h('select', { class: 'select', 'aria-label': 'Module', onchange: (e) => { st.module = e.target.value; st.page = 1; load(); } }, h('option', { value: '' }, 'Semua Module'));
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Dari tanggal', onchange: (e) => { st.from = e.target.value; st.page = 1; load(); } });
  const to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Sampai tanggal', onchange: (e) => { st.to = e.target.value; st.page = 1; load(); } });
  ctx.el.append(head('Audit Log', 'Jejak perubahan data penting. Hanya dapat dibaca; tidak bisa diubah dari aplikasi.'),
    h('div', { class: 'toolbar' }, searchBox('Cari ID transaksi, tindakan, pengguna, alasan…', debounce((v) => { st.q = v; st.page = 1; load(); }, 350)), mod, h('div', { class: 'drange' }, from, h('span', null, '–'), to)), box, pg);
  const show = (a) => dialog({ title: a.action, wide: true, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
    h('dl', { class: 'kv' }, [['Waktu', fmtDateTime(a.created_at)], ['Pengguna', a.user_name + ' (' + a.role + ')'], ['Module', a.module], ['ID Transaksi', a.txn_id], ['Alasan', a.reason || '—']].map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
    h('div', { class: 'sub' }, 'Nilai Sebelumnya'), h('pre', { class: 'json' }, JSON.stringify(a.old_value, null, 2) || '—'),
    h('div', { class: 'sub' }, 'Nilai Baru'), h('pre', { class: 'json' }, JSON.stringify(a.new_value, null, 2) || '—'),
    a.metadata ? [h('div', { class: 'sub' }, 'Metadata'), h('pre', { class: 'json' }, JSON.stringify(a.metadata, null, 2))] : null), actions: [{ label: 'Tutup', kind: 'btn-primary' }] });
  async function load() {
    if (!box.firstChild) fill(box, h('div', { class: 'card' }, skeletonRows(6)));
    let d;
    try { d = await call('audit.list', { dateFrom: st.from, dateTo: st.to, module: st.module, q: st.q, page: st.page, pageSize: 50 }); } catch (e) { failBox(box, e); return; }
    const cur = mod.value;
    fill(mod, h('option', { value: '' }, 'Semua Module'), d.modules.map((m) => h('option', { value: m, selected: m === cur || null }, m)));
    fill(box, dataList({
      rows: d.rows,
      columns: [
        { label: 'Waktu', render: (a) => h('span', { class: 'mono nowrap' }, fmtDateTime(a.created_at)) },
        { label: 'Pengguna', render: (a) => h('div', null, a.user_name, h('div', { class: 'muted', style: { fontSize: '12px' } }, a.role)) },
        { label: 'Module', key: 'module' },
        { label: 'Tindakan', render: (a) => h('b', { class: 'mono', style: { fontSize: '12px' } }, a.action) },
        { label: 'ID Transaksi', render: (a) => h('span', { class: 'mono nowrap', style: { fontSize: '12px' } }, a.txn_id) },
        { label: 'Alasan', render: (a) => a.reason || h('span', { class: 'muted' }, '—') }
      ],
      card: (a) => ({ title: a.action, lines: [fmtDateTime(a.created_at) + ' · ' + a.user_name, a.module + ' · ' + a.txn_id, a.reason] }),
      actions: (a) => [h('button', { class: 'btn btn-outline', type: 'button', onclick: () => show(a) }, 'Rincian')],
      empty: emptyState({ title: 'Tidak ada catatan', text: 'Coba rentang tanggal atau kata kunci lain.' })
    }));
    fill(pg, d.total > d.pageSize ? pager(d, (p) => { st.page = p; load(); }) : null);
  }
  load();
}

/* =========================== Status Sistem (ADMIN) =========================== */
const JOBS = { journal: 'Pemulihan Jurnal', archive: 'Arsip Malam', backup: 'Backup', capacity: 'Pemantauan Kapasitas' };
function systemStatus(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  ctx.el.append(head('Status Sistem', 'Kapasitas file, job malam (01.00 WIB), jurnal tertunda, sinkron Form, dan error 24 jam terakhir.'), box);
  async function load() {
    let s;
    try { s = await call('system.status', {}); } catch (e) { failBox(box, e); return; }
    const run = (job) => async (e) => busy(e.currentTarget, async () => {
      try { const r = await call('system.runJob', { job }, { write: true }); toast(JOBS[job] + ': ' + (r.status === 'OK' ? 'selesai' : r.status)); load(); } catch (er) { toast(er.message, 'err'); }
    });
    fill(box,
      h('div', { class: 'tiles' },
        tile('Penyimpanan Drive', s.drive.percent === null ? '—' : s.drive.percent + '%', 'dibagi dengan Gmail, Foto, dan TWMS', null, s.drive.percent >= s.warnPercent ? 'warn' : ''),
        tile('Jurnal Tertunda', s.journalPending, s.journalPending ? 'dipulihkan otomatis' : 'aman', null, s.journalPending ? 'warn' : 'good'),
        tile('Error 24 Jam', s.errors24h, null, null, s.errors24h ? 'warn' : 'good'),
        tile('Sinkron Form', s.formSync.source, s.formSync.lastSync ? 'terakhir ' + fmtDateTime(s.formSync.lastSync) : 'belum pernah', '#/registrasi', s.formSync.errors ? 'warn' : '')),
      h('div', { class: 'dgrid' },
        card('Kapasitas File (batas 10 juta sel)', 'database', bars(s.files.map((f) => ({ label: f.file, value: f.percent }))), h('p', { class: 'muted', style: { fontSize: '12px', marginTop: '8px' } }, 'Angka dalam persen. Peringatan pada ' + s.warnPercent + '%.'),
          s.files.filter((f) => f.warn).map((f) => h('div', { class: 'note warn' }, icon('alert'), h('span', null, f.file + ' sudah ' + f.percent + '%. Jalankan Arsip atau rencanakan migrasi.')))),
        card('Job Malam', 'history', h('div', { class: 'mlist' }, Object.keys(JOBS).map((j) => { const x = s.jobs[j]; return h('div', null, h('span', null, JOBS[j]), x ? h('span', { class: 'st ' + (x.status === 'OK' ? 'st-DONE' : x.status === 'ERROR' ? 'st-CANCELLED' : 'st-WAITING') }, x.status + ' · ' + fmtDateTime(x.finished_at)) : h('span', { class: 'muted' }, 'belum pernah'), j !== 'journal' ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: run(j) }, 'Jalankan') : null); })),
          s.archives.length ? h('p', { class: 'muted', style: { fontSize: '12px' } }, 'File arsip: ' + s.archives.join(', ')) : null),
        card('Error Terakhir', 'alert', s.lastErrors.length ? h('div', { class: 'mlist' }, s.lastErrors.map((x) => h('div', null, h('span', { class: 'mono', style: { fontSize: '12px' } }, fmtDateTime(x.at)), h('span', null, x.message), h('span', { class: 'muted mono', style: { fontSize: '11px' } }, x.id)))) : h('p', { class: 'muted' }, 'Tidak ada error dalam 24 jam.'))),
      h('p', { class: 'muted', style: { fontSize: '12px', marginTop: '10px' } }, 'Lingkungan ' + s.env + ' · versi ' + s.version + ' · ' + fmtDateTime(s.serverNow)));
  }
  load();
}
