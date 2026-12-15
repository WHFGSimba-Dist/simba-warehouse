// Master Data (§20): satu halaman, tab per jenis. Ekspedisi & Kapasitas Kendaraan satu kelompok menu (§20.4).
import { h, clear, debounce, fmtNum, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call, saver } from '../api.js';
import { session, swr } from '../store.js';
import { dataList, pager, activePill, searchBox } from '../ui/list.js';
import { buildForm } from '../ui/form.js';
import { dialog, toast, confirmBox, skeletonRows, emptyState } from '../ui/feedback.js';

const CAT = [{ value: 'TRUCK', label: 'TRUCK' }, { value: 'CONTAINER', label: 'CONTAINER' }];
const TYPES = {
  product: {
    label: 'Produk', add: 'Tambah Produk', q: 'Cari kode atau nama produk',
    fields: () => [
      { name: 'product_code', label: 'Kode Produk', required: true, max: 40 },
      { name: 'product_name', label: 'Nama Produk', required: true, max: 150 },
      { name: 'qty_per_pallet', label: 'Qty/Pallet', type: 'number', help: 'Informasi saja; tidak ikut perhitungan jumlah.' }
    ],
    cols: [{ label: 'Kode Produk', render: (r) => h('b', { class: 'mono' }, r.product_code) }, { label: 'Nama Produk', key: 'product_name' }, { label: 'UOM', key: 'uom' }, { label: 'Qty/Pallet', render: (r) => fmtNum(r.qty_per_pallet) }],
    card: (r) => ({ title: r.product_code, lines: [r.product_name, 'UOM ' + r.uom] })
  },
  special_product: {
    label: 'Special / Export', readOnly: true, q: 'Cari kode Special/Export',
    note: 'Kode Special/Export dibuat dari menu Registrasi Special/Export (modul Inbound).',
    cols: [{ label: 'Kode Special/Export', render: (r) => h('b', { class: 'mono' }, r.sep_code) }, { label: 'Produk Dasar', render: (r) => h('span', { class: 'mono' }, r.base_product_code) }, { label: 'Nama Produk', key: 'product_name' }],
    card: (r) => ({ title: r.sep_code, lines: ['Produk dasar ' + r.base_product_code, r.product_name] })
  },
  expedition: {
    label: 'Ekspedisi', add: 'Tambah Ekspedisi', q: 'Cari nama ekspedisi', group: 'exp',
    fields: () => [
      { name: 'canonical_name', label: 'Nama Baku', required: true, max: 120, full: true },
      { name: 'name_variants', label: 'Variasi Penulisan', type: 'textarea', full: true, help: 'Pisahkan dengan tanda | , mis. DEJAVU | DEJAVU EXPRESS. Dipakai mencocokkan data Google Form.' }
    ],
    cols: [{ label: 'Nama Baku', render: (r) => h('b', null, r.canonical_name) }, { label: 'Variasi Penulisan', render: (r) => r.name_variants ? r.name_variants.split('|').join(' · ') : '—' }],
    card: (r) => ({ title: r.canonical_name, lines: [r.name_variants ? 'Variasi: ' + r.name_variants.split('|').join(', ') : null] })
  },
  vehicle_capacity: {
    label: 'Kapasitas Kendaraan', add: 'Tambah Kapasitas', q: 'Cari tipe kendaraan', group: 'exp', needsExp: true,
    fields: (ex) => [
      { name: 'expedition_id', label: 'Ekspedisi', type: 'select', required: true, options: ex, full: true },
      { name: 'vehicle_type', label: 'Tipe Kendaraan', required: true, max: 80, help: 'Nama baku, mis. AFE FUSO 50.' },
      { name: 'capacity_m3', label: 'Kapasitas (m³)', type: 'number', required: true },
      { name: 'type_variants', label: 'Variasi Tipe', full: true, help: 'Tulisan di Google Form, dipisah | , mis. FUSO | CDD LONG.' },
      { name: 'is_default', label: 'Default (dipakai bila satu tipe Form cocok ke beberapa baris)', type: 'checkbox', full: true }
    ],
    cols: [{ label: 'Ekspedisi', key: 'expedition_name' }, { label: 'Tipe Kendaraan', render: (r) => h('b', null, r.vehicle_type) }, { label: 'Kapasitas', render: (r) => fmtNum(r.capacity_m3) + ' m³' }, { label: 'Variasi', render: (r) => r.type_variants ? r.type_variants.split('|').join(' · ') : '—' }, { label: 'Default', render: (r) => r.is_default ? h('span', { class: 'pill violet' }, 'Default') : '—' }],
    card: (r) => ({ title: r.vehicle_type, lines: [r.expedition_name, fmtNum(r.capacity_m3) + ' m³' + (r.is_default ? ' · Default' : '')] })
  },
  destination: {
    label: 'Tujuan', add: 'Tambah Tujuan', q: 'Cari tujuan',
    fields: () => [
      { name: 'destination_name', label: 'Nama Tujuan', required: true, max: 120, full: true },
      { name: 'name_variants', label: 'Variasi Penulisan', type: 'textarea', full: true, help: 'Pisahkan dengan tanda | .' }
    ],
    cols: [{ label: 'Nama Tujuan', render: (r) => h('b', null, r.destination_name) }, { label: 'Variasi Penulisan', render: (r) => r.name_variants ? r.name_variants.split('|').join(' · ') : '—' }],
    card: (r) => ({ title: r.destination_name, lines: [r.name_variants ? 'Variasi: ' + r.name_variants.split('|').join(', ') : null] })
  },
  bin: {
    label: 'Bin', add: 'Tambah Bin', q: 'Cari kode Bin',
    fields: () => [{ name: 'bin_code', label: 'Kode Bin', required: true, max: 40, full: true, help: 'Disimpan huruf besar.' }],
    cols: [{ label: 'Kode Bin', render: (r) => h('b', { class: 'mono' }, r.bin_code) }],
    card: (r) => ({ title: r.bin_code, lines: [] })
  },
  employee: {
    label: 'Karyawan', add: 'Tambah Karyawan', q: 'Cari nama atau kode karyawan',
    fields: () => [
      { name: 'full_name', label: 'Nama', required: true, max: 120 },
      { name: 'employee_code', label: 'Kode Karyawan', max: 40 },
      { name: 'position', label: 'Jabatan', max: 80 },
      { name: 'phone', label: 'Nomor Telepon', type: 'tel', inputmode: 'tel', max: 20 }
    ],
    cols: [{ label: 'Nama', render: (r) => h('b', null, r.full_name) }, { label: 'Kode', render: (r) => h('span', { class: 'mono' }, r.employee_code || '—') }, { label: 'Jabatan', key: 'position' }, { label: 'Nomor Telepon', render: (r) => h('span', { class: 'mono' }, r.phone || '—') }],
    card: (r) => ({ title: r.full_name, lines: [[r.employee_code, r.position].filter(Boolean).join(' · ')] })
  },
  tariff: {
    label: 'Tarif Inapan', add: 'Tambah Tarif', q: 'Cari kategori', needsExp: true, writePerm: 'tariff.manage',
    fields: (ex) => [
      { name: 'expedition_id', label: 'Ekspedisi', type: 'select', required: true, options: ex, full: true },
      { name: 'vehicle_category', label: 'Kategori Kendaraan', type: 'select', required: true, options: CAT },
      { name: 'tariff_amount', label: 'Tarif (Rp) per hari inap', type: 'number', required: true, help: 'Satuan per hari inap bersifat sementara (menunggu konfirmasi).' }
    ],
    cols: [{ label: 'Ekspedisi', key: 'expedition_name' }, { label: 'Kategori', render: (r) => h('span', { class: 'pill info' }, r.vehicle_category) }, { label: 'Tarif', render: (r) => 'Rp ' + fmtNum(r.tariff_amount) }],
    card: (r) => ({ title: r.expedition_name, lines: [r.vehicle_category + ' · Rp ' + fmtNum(r.tariff_amount)] })
  }
};
const TABS = [['product', 'Produk'], ['special_product', 'Special / Export'], ['exp', 'Ekspedisi & Kapasitas'], ['destination', 'Tujuan'], ['bin', 'Bin'], ['employee', 'Karyawan'], ['tariff', 'Tarif Inapan']];

export function render(ctx) {
  let tab = ctx.params.type && (TYPES[ctx.params.type] || ctx.params.type === 'exp') ? ctx.params.type : 'product';
  if (tab === 'expedition' || tab === 'vehicle_capacity') tab = 'exp';
  if (tab === 'tariff' && !session.can(['tariff.view', 'tariff.manage'])) tab = 'product';
  let sub = ctx.params.type === 'vehicle_capacity' ? 'vehicle_capacity' : 'expedition';
  const st = { q: '', page: 1, active: true };
  const body = h('div');
  const tabsEl = h('div', { class: 'tabs', role: 'tablist' });
  TABS.forEach(([k, l]) => {
    if (k === 'tariff' && !session.can(['tariff.view', 'tariff.manage'])) return;
    if (k !== 'tariff' && !session.can(['master.view', 'master.write'])) return;
    add(tabsEl, h('button', { class: 'tab' + (k === tab ? ' on' : ''), type: 'button', role: 'tab', dataset: { k }, onclick: () => { tab = k; st.q = ''; st.page = 1; drawTabs(); shell(); } }, l));
  });
  function drawTabs() { tabsEl.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === tab)); }
  add(ctx.el, h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Master Data'), h('p', null, 'Data acuan untuk seluruh modul. Data yang sudah dipakai transaksi tidak dihapus, cukup dinonaktifkan.'))), tabsEl, body);

  const type = () => (tab === 'exp' ? sub : tab);
  const canWrite = (t) => session.can(TYPES[t].writePerm || 'master.write');
  let expOpts = null;
  async function expeditionOptions() {
    if (!expOpts) expOpts = (await call('master.list', { type: 'expedition', active: true, all: true })).rows.map((e) => ({ value: e.id, label: e.canonical_name }));
    return expOpts;
  }

  const listBox = h('div');
  function shell() {
    const t = type(), T = TYPES[t];
    const headBtns = [];
    if (!T.readOnly && canWrite(t)) headBtns.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openForm(null) }, icon('plus'), T.add));
    else if (!T.readOnly && session.can('master.propose')) headBtns.push(h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => propose(null, 'CREATE') }, icon('plus'), 'Ajukan Data Baru'));
    const subTabs = tab === 'exp' ? h('div', { class: 'chips', style: { marginBottom: '12px' } },
      [['expedition', 'Ekspedisi'], ['vehicle_capacity', 'Kapasitas Kendaraan']].map(([k, l]) => h('button', { class: 'chip-f' + (sub === k ? ' on' : ''), type: 'button', onclick: () => { sub = k; st.page = 1; st.q = ''; shell(); } }, l))) : null;
    const activeChips = h('div', { class: 'chips' }, [[true, 'Aktif'], [false, 'Nonaktif'], [null, 'Semua']].map(([v, l]) =>
      h('button', { class: 'chip-f' + (st.active === v ? ' on' : ''), type: 'button', onclick: () => { st.active = v; st.page = 1; shell(); } }, l)));
    fill(body, subTabs,
      T.note ? h('div', { class: 'note', style: { marginBottom: '12px' } }, icon('info'), h('span', null, T.note)) : null,
      h('div', { class: 'toolbar' }, searchBox(T.q, debounce((v) => { st.q = v; st.page = 1; load(); }, 300), st.q), activeChips, headBtns),
      listBox);
    load();
  }

  async function load() {
    const t = type(), T = TYPES[t];
    const payload = { type: t, q: st.q, page: st.page, pageSize: 25 };
    if (st.active !== null) payload.active = st.active;
    const key = 'master.list:' + JSON.stringify(payload);
    if (!swr.peek(key)) fill(listBox, h('div', { class: 'card' }, skeletonRows(6)));
    try {
      await swr.load(key, () => call('master.list', payload), (d) => { if (type() === t) draw(t, T, d); }, { maxAge: 30000 });
    } catch (e) { fill(listBox, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat data', text: e.message }))); }
  }

  function draw(t, T, d) {
    const w = canWrite(t) && !T.readOnly, prop = !w && !T.readOnly && session.can('master.propose'), del = session.can('master.delete') && !T.readOnly;
    const actions = (w || prop || del) ? (r, mobile) => [
      w ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => openForm(r), 'aria-label': 'Ubah' }, icon('edit'), mobile ? 'Ubah' : null) : null,
      w ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => toggle(r) }, icon('power'), r.is_active ? 'Nonaktifkan' : 'Aktifkan') : null,
      prop ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => propose(r, 'UPDATE') }, icon('edit'), 'Ajukan Ubah') : null,
      prop && r.is_active ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => propose(r, 'DEACTIVATE') }, icon('power'), 'Ajukan Nonaktif') : null,
      del ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => remove(r), 'aria-label': 'Hapus permanen' }, icon('trash')) : null
    ] : null;
    fill(listBox, dataList({
      rows: d.rows,
      columns: T.cols.concat([{ label: 'Status', render: (r) => activePill(r.is_active) }]),
      card: (r) => Object.assign(T.card(r), { pill: activePill(r.is_active) }),
      actions,
      empty: emptyState({ title: 'Data Tidak Ditemukan', text: st.q ? 'Coba kata kunci lain.' : (w ? 'Tekan ' + T.add + ', atau gunakan Impor Excel.' : '') })
    }));
    if (d.total > d.pageSize) add(listBox.firstChild, pager(d, (p) => { st.page = p; load(); }));
  }

  function refresh() { swr.invalidate('master.list'); expOpts = null; load(); }

  async function openForm(r) {
    const t = type(), T = TYPES[t];
    const ex = T.needsExp ? await expeditionOptions().catch(() => []) : null;
    const form = buildForm(T.fields(ex), r || { is_default: false });
    const save = saver('master.save');
    dialog({
      title: (r ? 'Ubah ' : 'Tambah ') + T.label, body: form.el,
      actions: [{ label: 'Batal' }, {
        label: 'Simpan', kind: 'btn-primary', onClick: async () => {
          if (form.validateRequired()) return false;
          const rec = form.get();
          if (r) rec.id = r.id;
          try { await save({ type: t, record: rec, version: r ? r.version : undefined }); toast('Data berhasil disimpan.'); refresh(); return true; }
          catch (e) { if (!form.setErrors(e.fields)) toast(e.message, 'err'); return false; }
        }
      }]
    });
  }

  async function toggle(r) {
    const t = type();
    const off = r.is_active;
    const ok = await confirmBox({ title: off ? 'Nonaktifkan data ini?' : 'Aktifkan data ini?', message: off ? 'Data tidak muncul di pilihan normal, tetapi riwayat transaksi tetap utuh.' : 'Data kembali muncul di pilihan.', confirmLabel: off ? 'Nonaktifkan' : 'Aktifkan', danger: off });
    if (!ok) return;
    try { await call('master.setActive', { type: t, id: r.id, active: !off, version: r.version }, { write: true }); toast('Status diperbarui.'); refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }

  async function remove(r) {
    const res = await confirmBox({ title: 'Hapus permanen?', message: 'Hanya untuk data yang belum pernah dipakai transaksi. Tindakan ini tidak bisa dibatalkan.', confirmLabel: 'Hapus Permanen', danger: true, reason: { min: 5 } });
    if (!res) return;
    try { await call('master.delete', { type: type(), id: r.id, reason: res.reason }, { write: true }); toast('Data dihapus.'); refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }

  async function propose(r, changeType) {
    const t = type(), T = TYPES[t];
    const ex = T.needsExp ? await expeditionOptions().catch(() => []) : null;
    const form = changeType === 'DEACTIVATE' ? null : buildForm(T.fields(ex), r || {});
    const reason = h('textarea', { class: 'textarea', rows: 3, placeholder: 'Alasan pengajuan (min. 5 karakter)' });
    const msg = h('div', { class: 'msg' });
    dialog({
      title: { CREATE: 'Ajukan ' + T.label + ' Baru', UPDATE: 'Ajukan Perubahan ' + T.label, DEACTIVATE: 'Ajukan Nonaktif ' + T.label }[changeType],
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { class: 'note' }, icon('info'), h('span', null, 'Data lama tetap berlaku sampai pengajuan disetujui ADMIN.')),
        form ? form.el : null, h('label', { class: 'field' }, h('span', null, 'Alasan ', h('i', null, '*')), reason, msg)),
      actions: [{ label: 'Batal' }, {
        label: 'Kirim Pengajuan', kind: 'btn-primary', onClick: async () => {
          if (form && form.validateRequired()) return false;
          if (reason.value.trim().length < 5) { msg.textContent = 'Alasan minimal 5 karakter.'; return false; }
          try {
            await call('proposal.create', { masterType: t, changeType, targetId: r ? r.id : '', values: form ? form.get() : {}, reason: reason.value.trim() }, { write: true });
            toast('Pengajuan terkirim. Menunggu persetujuan ADMIN.'); return true;
          } catch (e) { if (!(form && form.setErrors(e.fields))) toast(e.message, 'err'); return false; }
        }
      }]
    });
  }

  shell();
}
