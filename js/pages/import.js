// Impor Excel Master Data (Lampiran C): template → unggah → pratinjau → terapkan
import { h, clear, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call, saver } from '../api.js';
import { swr } from '../store.js';
import { dataList } from '../ui/list.js';
import { busy, toast, emptyState } from '../ui/feedback.js';

// Disederhanakan jadi 4 kategori (Master Prompt Final §13). Ekspedisi mencakup tipe kendaraan & kubikasi dalam satu template.
const TYPES = [['product', 'Produk'], ['expedition_fleet', 'Ekspedisi (+ Tipe & Kubikasi Kendaraan)'], ['bin', 'Bin'], ['tariff', 'Tarif Inapan']];
const STATUS = { NEW: ['Baru', 'ok'], CHANGED: ['Berubah', 'violet'], SAME: ['Sama', 'off'], ERROR: ['Error', 'bad'] };

function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(window[globalName]); s.onerror = () => rej(new Error('Gagal memuat pembaca Excel.')); add(document.head, s); });
}

function parseCsv(text) {
  const delim = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

// read-excel-file versi baru mengembalikan daftar sheet [{ sheet, data }]; versi lama langsung baris. Ambil sheet pertama.
function toGrid(res) {
  if (Array.isArray(res) && res.length && !Array.isArray(res[0]) && res[0] && Array.isArray(res[0].data)) return res[0].data;
  if (res && !Array.isArray(res) && Array.isArray(res.data)) return res.data;
  if (res && !Array.isArray(res) && Array.isArray(res.rows)) return res.rows;
  return Array.isArray(res) ? res : [];
}

export function render(ctx) {
  const st = { type: 'product', tpl: null, rows: null, preview: null, fileName: '' };
  const typeSel = h('select', { class: 'select', 'aria-label': 'Jenis Master' }, TYPES.map(([v, l]) => h('option', { value: v }, l)));
  const file = h('input', { type: 'file', accept: '.xlsx,.csv', 'aria-label': 'Pilih file' });
  const fileName = h('span', { class: 'name' }, 'Belum ada file dipilih');
  const filePick = h('label', { class: 'filepick' }, file, h('span', { class: 'btn btn-outline' }, icon('upload'), 'Pilih File'), fileName);
  const tplBtn = h('button', { class: 'btn btn-outline', type: 'button' }, icon('download'), 'Unduh Template');
  const out = h('div');
  const step = (n, t, d) => h('div', { style: { display: 'flex', gap: '12px', alignItems: 'flex-start' } },
    h('span', { class: 'avatar', style: { width: '28px', height: '28px', fontSize: '13px' } }, String(n)), h('div', null, h('b', null, t), h('div', { class: 'muted' }, d)));

  add(ctx.el, 
    h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'Impor Excel'), h('p', null, 'Tambah atau perbarui Master Data dari file. Kolom yang tidak ada di file tidak diubah, duplikat tidak dihapus otomatis, dan data tidak dinonaktifkan lewat impor.'))),
    h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '16px' } },
      step(1, 'Pilih jenis Master dan unduh template', 'Template berisi header baku. Isi mulai baris kedua.'),
      h('div', { class: 'toolbar', style: { margin: 0 } }, h('div', { style: { flex: 1, minWidth: '220px' } }, typeSel), tplBtn),
      step(2, 'Unggah file .xlsx atau .csv', 'Baris pertama harus berisi header sesuai template.'),
      filePick),
    out);

  async function template() {
    if (!st.tpl || st.tpl.type !== st.type) st.tpl = await call('import.template', { type: st.type });
    return st.tpl;
  }
  typeSel.addEventListener('change', () => { st.type = typeSel.value; st.tpl = null; file.value = ''; clear(out); });
  tplBtn.addEventListener('click', () => busy(tplBtn, async () => {
    try {
      const t = await template();
      const write = await loadScript('js/vendor/write-excel-file.min.js', 'writeXlsxFile');
      await write([t.columns.map((c) => ({ value: c.header, fontWeight: 'bold' }))]).toFile('Template_' + t.label.replace(/[^A-Za-z0-9]+/g, '_') + '.xlsx');
    } catch (e) { toast(e.message, 'err'); }
  }));

  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    st.fileName = f.name;
    fileName.textContent = f.name;
    fill(out, h('div', { class: 'card pad' }, 'Sedang Memuat...'));
    try {
      const t = await template();
      let grid;
      if (/\.csv$/i.test(f.name)) grid = parseCsv(await f.text());
      else { const read = await loadScript('js/vendor/read-excel-file.min.js', 'readXlsxFile'); grid = toGrid(await read(f)); }
      if (!grid.length) throw new Error('File kosong.');
      const head = grid[0].map((x) => String(x ?? '').trim().toLowerCase());
      const map = t.columns.map((c) => ({ field: c.field, idx: head.indexOf(c.header.toLowerCase()) }));
      const missing = t.columns.filter((c, i) => map[i].idx < 0).map((c) => c.header);
      if (missing.length === t.columns.length) throw new Error('Header tidak cocok dengan template. Unduh template lalu isi ulang.');
      st.rows = grid.slice(1).map((r) => { const o = {}; map.forEach((m) => { if (m.idx >= 0) { const v = r[m.idx]; o[m.field] = v instanceof Date ? v.toISOString().slice(0, 10) : (v === null || v === undefined ? '' : String(v)); } }); return o; });
      if (!st.rows.length) throw new Error('Tidak ada baris data.');
      await validate(missing);
    } catch (e) { fill(out, h('div', { class: 'card' }, emptyState({ title: 'File tidak bisa dibaca', text: e.message }))); }
  });

  async function validate(missing) {
    st.preview = await call('import.validate', { type: st.type, rows: st.rows });
    const s = st.preview.summary;
    const apply = h('button', { class: 'btn btn-primary', type: 'button', disabled: !(s.NEW + s.CHANGED) || null }, icon('check'), 'Terapkan ' + (s.NEW + s.CHANGED) + ' Baris');
    const applySave = saver('import.apply');
    apply.addEventListener('click', () => busy(apply, async () => {
      try {
        const r = await applySave({ type: st.type, rows: st.rows, previewHash: st.preview.previewHash, fileName: st.fileName });
        toast('Impor selesai: ' + r.added + ' ditambah, ' + r.updated + ' diubah, ' + r.skipped + ' dilewati.');
        swr.invalidate('master.list'); file.value = '';
        fill(out, h('div', { class: 'card pad' }, h('b', null, 'Impor selesai'), h('p', { class: 'muted' }, r.added + ' baris ditambah, ' + r.updated + ' diubah, ' + r.skipped + ' dilewati. Hasil tercatat di Log Impor dan Audit Log.')));
      } catch (e) {
        if (e.code === 'CONFLICT') { toast(e.message, 'warn'); await validate([]); } else toast(e.message, 'err');
      }
    }));
    const fields = Object.keys(st.rows[0] || {});
    fill(out, 
      h('div', { class: 'card pad', style: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '12px' } },
        h('b', { style: { marginRight: 'auto' } }, 'Pratinjau ' + st.rows.length + ' baris'),
        Object.entries(STATUS).map(([k, [l, c]]) => h('span', { class: 'pill ' + c }, l + ' ' + s[k])), apply),
      missing && missing.length ? h('div', { class: 'note warn', style: { marginBottom: '12px' } }, icon('alert'), h('span', null, 'Kolom tidak ada di file (tidak diubah): ' + missing.join(', '))) : null,
      dataList({
        rows: st.preview.rows,
        columns: [{ label: 'Baris', render: (r) => h('span', { class: 'mono' }, String(r.line)) }, { label: 'Status', render: (r) => h('span', { class: 'pill ' + STATUS[r.status][1] }, STATUS[r.status][0]) }]
          .concat(fields.slice(0, 4).map((f) => ({ label: (st.tpl.columns.find((c) => c.field === f) || { header: f }).header, render: (r) => String(r.values[f] ?? '—') })))
          .concat([{ label: 'Keterangan', render: (r) => r.message || '—' }]),
        card: (r) => ({ title: 'Baris ' + r.line, pill: h('span', { class: 'pill ' + STATUS[r.status][1] }, STATUS[r.status][0]), lines: [fields.slice(0, 2).map((f) => r.values[f]).filter(Boolean).join(' · '), r.message] })
      }));
  }
}
