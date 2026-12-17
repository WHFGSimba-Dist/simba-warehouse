// Inbound: Receiving (form terpadu STFG_INTEGRATED), Riwayat & Detail Receiving, Update TO, Putaway, Special/Export (§7–9).
import { art } from '../ui/art.js';
import { h, fill, add, fmtDate, fmtDateTime, fmtNum, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { dataList, pager, searchBox } from '../ui/list.js';
import { dialog, toast, confirmBox, busy, skeletonRows, emptyState } from '../ui/feedback.js';
const PIC = {'receive': 'ic_receiving', 'box': 'karton', 'putaway': 'rak', 'alert': 'forklift'}; // v1.3: ikon KPI 3D

const TO = { PENDING: ['Pending', 'st-WAITING'], AVAILABLE: ['Available', 'st-DONE'], 'NO TO REQUIRED': ['No TO Required', 'st-REGISTERED'] };
const COND = { GOOD: 'Good', HOLD: 'Hold', DAMAGED: 'Damaged' };
const DISC = { SHORTAGE: 'Kekurangan Jumlah', OVERAGE: 'Kelebihan Jumlah', DAMAGED_PACKAGING: 'Damaged Packaging', WRONG_PRODUCT: 'Wrong Product', BATCH_MISMATCH: 'Batch Mismatch', OTHER: 'Other' };
const toPill = (s) => h('span', { class: 'st ' + (TO[s] || ['', 'st-REGISTERED'])[1] }, (TO[s] || [s])[0]);
const perms = () => new Set(session.boot().perms);
const head = (t, p, ...right) => h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, t), p ? h('p', null, p) : null), right);
const back = (href, label) => h('a', { href, class: 'btn btn-ghost', style: { paddingLeft: 0 } }, icon('chevronLeft'), label);
const failBox = (box, e) => fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message })));
const wibNow = () => new Date(Date.now() + 7 * 3600000).toISOString();
const todayWib = () => wibNow().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 7 * 3600000 - n * 86400000).toISOString().slice(0, 10);
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(window[globalName]); s.onerror = () => rej(new Error('Gagal memuat penulis Excel.')); add(document.head, s); });
}

export function render(ctx) {
  const map = { receiving: receivingForm, 'receiving-list': receivingList, 'receiving-detail': receivingDetail, putaway: putawayPage, 'special-new': specialPage };
  return map[ctx.route.id](ctx);
}

/* ---------- Data Master untuk pilihan (cache per halaman) ---------- */
async function masters() { return call('inbound.lookups', {}); }

function datalist(id, values) { return h('datalist', { id }, values.map((v) => h('option', { value: v[0] }, v[1] || null))); }

/* =========================== Form Receiving (baru & ubah) =========================== */
function receivingForm(ctx, existing, onDone) {
  const editing = !!existing;
  const P = perms();
  const settings = session.boot().settings || {};
  const shifts = String(settings.shift_options || 'Shift 1,Shift 2,Shift 3').split(',').map((s) => s.trim()).filter(Boolean);
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  if (!editing) ctx.el.append(head('Receiving', 'Formulir Terpadu STFG. Isi produk, Bin, lalu Simpan. Total alokasi Bin harus sama dengan Jumlah Diterima.',
    P.has('special.register') ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => specialDialog(() => refreshMasters()) }, icon('plus'), 'Daftar Special/Export') : null), box);
  else ctx.el.append(box);
  let M = null;
  const hdr = {}, items = [];
  let errBox = h('div');
  async function refreshMasters() { M = await masters(); drawLists(); }
  const lists = h('div');
  function drawLists() {
    fill(lists,
      datalist('dl-prod', M.products.map((p) => [p.product_code, p.product_name])),
      datalist('dl-sep', M.specials.map((p) => [p.sep_code, p.product_name])),
      datalist('dl-bin', M.bins.map((b) => [b])));
  }
  const field = (label, input, req, key) => h('label', { class: 'field', dataset: { k: key || '' } }, h('span', null, label, req ? [' ', h('i', null, '*')] : null), input, h('div', { class: 'msg' }));
  const inp = (attrs, val) => { const i = h('input', Object.assign({ class: 'input', autocomplete: 'off' }, attrs)); if (val !== undefined && val !== null) i.value = val; return i; };

  (async () => {
    try { M = await masters(); } catch (e) { failBox(box, e); return; }
    drawLists();
    const ex = existing || {};
    hdr.date = inp({ type: 'date', max: todayWib() }, ex.receiving_date || todayWib());
    hdr.time = inp({ type: 'time' }, ex.receiving_time || wibNow().slice(11, 16));
    hdr.shift = h('select', { class: 'select' }, shifts.map((s) => h('option', { value: s, selected: s === ex.shift || null }, s)));
    hdr.toStatus = h('select', { class: 'select', disabled: editing || null }, Object.keys(TO).map((k) => h('option', { value: k, selected: k === (ex.to_status || 'PENDING') || null }, TO[k][0])));
    hdr.toNumber = inp({ maxlength: 40, placeholder: 'Wajib bila Available', disabled: editing || null }, ex.to_number || '');
    hdr.operator = inp({ maxlength: 80 }, ex.operator_name || session.boot().user.full_name || '');
    hdr.receiver = inp({ maxlength: 80 }, ex.receiver_name || '');
    hdr.notes = inp({ maxlength: 500, placeholder: 'Opsional' }, ex.notes || '');
    const toWrap = field('TO Number', hdr.toNumber, false, 'header.toNumber');
    const syncTo = () => { toWrap.style.display = hdr.toStatus.value === 'AVAILABLE' ? '' : 'none'; };
    hdr.toStatus.addEventListener('change', syncTo); syncTo();
    const itemsEl = h('div', { class: 'ritems' });
    const addBtn = h('button', { class: 'btn btn-outline', type: 'button', onclick: () => { if (items.length >= 10) { toast('Maksimal 10 produk per Receiving.', 'warn'); return; } addItem(itemsEl); totals(); } }, icon('plus'), 'Tambah Produk');
    const reason = editing ? h('textarea', { class: 'textarea', rows: 2, placeholder: 'Alasan perubahan (wajib)' }) : null;
    const tot = h('div', { class: 'rtot' });
    const save = h('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), editing ? 'Simpan Perubahan' : 'Simpan Receiving');
    fill(box, lists,
      h('div', { class: 'card pad', style: { marginBottom: '14px' } }, h('div', { class: 'sec-t' }, icon('clipboard'), 'Data Penerimaan'),
        h('div', { class: 'form-grid' },
          field('Tanggal Receiving', hdr.date, true, 'header.receivingDate'), field('Waktu Receiving', hdr.time, true, 'header.receivingTime'), field('Shift', hdr.shift, true, 'header.shift'),
          editing ? null : field('TO Status', hdr.toStatus, true, 'header.toStatus'), editing ? null : toWrap,
          field('Nama Operator', hdr.operator, true, 'header.operatorName'), field('Nama Penerima', hdr.receiver, true, 'header.receiverName'),
          h('div', { class: 'full' }, field('Catatan', hdr.notes, false, 'header.notes'))),
        editing ? h('p', { class: 'muted', style: { fontSize: '13px', marginTop: '8px' } }, 'TO Status diubah lewat tombol Update TO di halaman detail.') : null),
      h('div', { class: 'sec-t' }, icon('receive'), 'Barang Diterima'), errBox, itemsEl,
      h('div', { style: { margin: '4px 0 16px' } }, addBtn),
      reason ? h('div', { class: 'card pad', style: { marginBottom: '14px' } }, field('Alasan Perubahan', reason, true, 'reason')) : null,
      h('div', { class: 'actbar sticky rfoot' }, tot, editing ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => onDone && onDone() }, 'Batal') : null, save));
    (ex.items && ex.items.length ? ex.items : [null]).forEach((it) => addItem(itemsEl, it));
    totals();
    box.addEventListener('input', totals);
    save.addEventListener('click', () => busy(save, () => submit(false, false)));

    function totals() {
      let q = 0, okAll = true;
      items.forEach((it) => { const v = it.sync(); q += isNaN(v.qty) ? 0 : v.qty; if (!v.ok) okAll = false; });
      fill(tot, h('b', null, items.length + ' produk · ' + fmtNum(q) + ' CTN'), h('small', { class: okAll ? 'ok' : 'bad' }, okAll ? 'Semua Bin sudah pas' : 'Ada alokasi Bin yang belum pas'));
    }
    function payload() {
      return {
        header: { receivingDate: hdr.date.value, receivingTime: hdr.time.value, shift: hdr.shift.value, toStatus: hdr.toStatus.value, toNumber: hdr.toNumber.value, operatorName: hdr.operator.value, receiverName: hdr.receiver.value, notes: hdr.notes.value },
        items: items.map((it) => it.value())
      };
    }
    function showErrors(fields) {
      box.querySelectorAll('.field.err').forEach((f) => { f.classList.remove('err'); fill(f.querySelector('.msg')); });
      box.querySelectorAll('.k-err').forEach((x) => fill(x));
      fill(errBox);
      let first = null;
      Object.entries(fields || {}).forEach(([k, m]) => {
        const f = box.querySelector('[data-k="' + k + '"]');
        if (f) { f.classList.add('err'); const msg = f.querySelector('.msg') || f; fill(msg, m); first = first || f; }
        else add(errBox, h('div', { class: 'note warn', style: { marginBottom: '8px' } }, icon('alert'), h('span', null, m)));
      });
      (first || errBox).scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    async function submit(continueTo, continueSimilar) {
      const body = payload();
      try {
        let r;
        if (editing) {
          const items2 = body.items.map((x) => Object.assign({}, x));
          r = await call('receiving.update', { id: existing.id, version: existing.version, header: { receivingDate: body.header.receivingDate, receivingTime: body.header.receivingTime, shift: body.header.shift, operatorName: body.header.operatorName, receiverName: body.header.receiverName, notes: body.header.notes }, items: items2, reason: reason.value }, { write: true });
          toast('Perubahan Receiving tersimpan.');
          if (onDone) { onDone(); return; }
        } else {
          r = await call('receiving.create', Object.assign(body, { continueDespiteTo: continueTo, continueDespiteSimilar: continueSimilar }), { write: true });
          toast('Receiving ' + r.id + ' tersimpan.');
        }
        location.hash = '#/receiving/' + r.id;
      } catch (e) {
        if (e.code === 'DUPLICATE' && e.data && e.data.kind === 'TO_WARNING') {
          const p = e.data.previous;
          const go = await confirmBox({ title: 'TO Number sudah pernah tercatat', message: 'TO ' + p.to_number + ' tercatat di ' + p.id + ' pada ' + fmtDate(p.receiving_date) + ' ' + p.receiving_time + ' oleh ' + p.operator_name + '. Pilihan Tetap Lanjutkan dicatat di Audit Log.', confirmLabel: 'Tetap Lanjutkan' });
          if (go) return submit(true, continueSimilar);
          return;
        }
        if (e.code === 'DUPLICATE' && e.data && e.data.kind === 'SIMILAR') {
          if (e.data.canContinue && await confirmBox({ title: 'Kemungkinan Receiving ganda', message: e.message, confirmLabel: 'Tetap Simpan' })) return submit(continueTo, true);
          if (!e.data.canContinue) dialog({ title: 'Kemungkinan Receiving ganda', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('p', null, e.message), h('a', { href: '#/receiving/' + e.data.previous.id }, 'Lihat ' + e.data.previous.id)), actions: [{ label: 'Tutup', kind: 'btn-primary' }] });
          return;
        }
        if (e.fields) { showErrors(e.fields); toast(e.message, 'err'); } else toast(e.message, e.code === 'CONFLICT' ? 'warn' : 'err');
      }
    }
  })();

  function addItem(container, ex) {
    const idx = items.length;
    const k = () => 'items.' + items.indexOf(it);
    const type = h('div', { class: 'seg' },
      h('button', { type: 'button', class: !ex || ex.product_type !== 'SPECIAL_EXPORT' ? 'on' : '', dataset: { v: 'REGULAR' } }, 'Regular'),
      h('button', { type: 'button', class: ex && ex.product_type === 'SPECIAL_EXPORT' ? 'on' : '', dataset: { v: 'SPECIAL_EXPORT' } }, 'Special / Export'));
    const code = inp({ list: 'dl-prod', maxlength: 60, placeholder: 'Ketik kode atau nama', disabled: (ex && ex.id) ? null : null }, ex ? ex.product_code : '');
    const name = h('div', { class: 'pname muted' }, ex ? ex.product_name : '');
    const batch = inp({ maxlength: 40, placeholder: 'mis. B2612A' }, ex ? ex.batch_no : '');
    const qty = inp({ type: 'number', inputmode: 'decimal', min: 0, step: 'any', placeholder: '0' }, ex ? ex.qty_received : '');
    const cond = h('select', { class: 'select' }, Object.keys(COND).map((c) => h('option', { value: c, selected: (ex ? ex.condition : 'GOOD') === c || null }, COND[c])));
    const binsEl = h('div', { class: 'bins' });
    const meter = h('div', { class: 'bmeter' });
    const discEl = h('div', { class: 'discs' });
    const bins = [], discs = [];
    const curType = () => type.querySelector('.on').dataset.v;
    const resolve = () => {
      const v = code.value.trim().toUpperCase();
      const src = curType() === 'SPECIAL_EXPORT' ? M.specials.map((p) => [p.sep_code, p.product_name]) : M.products.map((p) => [p.product_code, p.product_name]);
      const hit = src.find((x) => x[0].toUpperCase() === v) || (v.length > 2 ? src.find((x) => (x[1] || '').toUpperCase() === v) : null);
      if (hit && hit[0] !== code.value) code.value = hit[0];
      fill(name, hit ? hit[1] : (v ? h('span', { style: { color: 'var(--danger)' } }, curType() === 'SPECIAL_EXPORT' ? 'Kode Special/Export belum terdaftar' : 'Kode tidak ada di Master Produk') : ''));
    };
    type.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; type.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); code.setAttribute('list', b.dataset.v === 'SPECIAL_EXPORT' ? 'dl-sep' : 'dl-prod'); resolve(); });
    code.addEventListener('change', resolve);
    if (ex && ex.product_type === 'SPECIAL_EXPORT') code.setAttribute('list', 'dl-sep');
    const addBin = (b) => {
      if (bins.length >= 15) { toast('Maksimal 15 Bin per produk.', 'warn'); return; }
      const bc = inp({ list: 'dl-bin', maxlength: 30, placeholder: 'Kode Bin', 'aria-label': 'Kode Bin' }, b ? b.bin_code : '');
      const bq = inp({ type: 'number', inputmode: 'decimal', min: 0, step: 'any', placeholder: 'Jumlah', 'aria-label': 'Jumlah per Bin' }, b ? b.qty_allocated : '');
      const row = h('div', { class: 'brow' }, bc, bq, h('button', { class: 'btn btn-ghost icon-only', type: 'button', 'aria-label': 'Hapus Bin', onclick: () => { bins.splice(bins.indexOf(rec), 1); row.remove(); it.sync(); } }, icon('x')));
      const rec = { bc, bq, row };
      bins.push(rec); add(binsEl, row);
      bc.addEventListener('blur', () => { bc.value = bc.value.trim().toUpperCase(); });
    };
    const addDisc = (d) => {
      const t = h('select', { class: 'select' }, h('option', { value: '' }, 'Pilih Type'), Object.keys(DISC).map((x) => h('option', { value: x, selected: d && d.type === x || null }, DISC[x])));
      const qe = inp({ type: 'number', inputmode: 'decimal', min: 0, placeholder: 'Seharusnya' }, d ? d.qty_expected : '');
      const qa = inp({ type: 'number', inputmode: 'decimal', min: 0, placeholder: 'Aktual' }, d ? d.qty_actual : '');
      const ds = inp({ maxlength: 300, placeholder: 'Keterangan (wajib untuk Other)' }, d ? d.description : '');
      const row = h('div', { class: 'drow' }, t, qe, qa, ds, h('button', { class: 'btn btn-ghost icon-only', type: 'button', 'aria-label': 'Hapus Discrepancy', onclick: () => { discs.splice(discs.indexOf(rec), 1); row.remove(); } }, icon('x')));
      const rec = { t, qe, qa, ds };
      discs.push(rec); add(discEl, row);
    };
    const card = h('div', { class: 'ritem card pad' },
      h('div', { class: 'rih' }, h('span', { class: 'seq' }, String(idx + 1)), h('b', null, 'Produk'), type,
        (!ex || !ex.id) ? h('button', { class: 'btn btn-ghost icon-only', type: 'button', 'aria-label': 'Hapus Produk', style: { marginLeft: 'auto' }, onclick: () => { if (items.length === 1) { toast('Minimal 1 produk.', 'warn'); return; } items.splice(items.indexOf(it), 1); card.remove(); renumber(); } }, icon('trash')) : null),
      h('div', { class: 'form-grid' },
        h('label', { class: 'field full', dataset: { k: 'items.' + idx + '.productCode' } }, h('span', null, 'Kode Produk ', h('i', null, '*')), code, name, h('div', { class: 'msg' })),
        h('label', { class: 'field', dataset: { k: 'items.' + idx + '.batchNo' } }, h('span', null, 'Nomor Batch ', h('i', null, '*')), batch, h('div', { class: 'msg' })),
        h('label', { class: 'field', dataset: { k: 'items.' + idx + '.qtyReceived' } }, h('span', null, 'Jumlah Diterima (CTN) ', h('i', null, '*')), qty, h('div', { class: 'msg' })),
        h('label', { class: 'field' }, h('span', null, 'Condition'), cond)),
      h('div', { class: 'field', dataset: { k: 'items.' + idx + '.allocations' } }, h('span', null, 'Alokasi Bin ', h('i', null, '*')), binsEl,
        h('div', { class: 'bfoot' }, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { addBin(); it.sync(); } }, icon('plus'), 'Tambah Bin'), meter), h('div', { class: 'msg' })),
      h('details', { class: 'disc', open: (ex && ex.discrepancies && ex.discrepancies.length) || null }, h('summary', null, 'Discrepancy (opsional)'), discEl,
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => addDisc() }, icon('plus'), 'Tambah Discrepancy')));
    (ex && ex.allocations && ex.allocations.length ? ex.allocations : [null]).forEach(addBin);
    (ex && ex.discrepancies || []).forEach(addDisc);
    const it = {
      card,
      sync() {
        const q = num(qty.value);
        const sum = bins.reduce((s, b) => s + (isNaN(num(b.bq.value)) ? 0 : num(b.bq.value)), 0);
        // satu Bin & jumlah Bin kosong → isi otomatis sejumlah Jumlah Diterima (lebih sedikit ketik)
        if (bins.length === 1 && !isNaN(q) && q > 0 && bins[0].bq.value === '' && document.activeElement !== bins[0].bq) { bins[0].bq.value = q; return it.sync(); }
        const left = isNaN(q) ? NaN : Math.round((q - sum) * 1000) / 1000;
        const okk = !isNaN(q) && q > 0 && left === 0 && bins.every((b) => b.bc.value.trim());
        fill(meter, isNaN(q) ? h('span', { class: 'muted' }, 'Isi Jumlah Diterima') : left === 0 ? h('span', { class: 'ok' }, icon('check'), 'Pas: ' + fmtNum(sum) + ' / ' + fmtNum(q)) : h('span', { class: 'bad' }, left > 0 ? 'Sisa ' + fmtNum(left) + ' CTN belum dialokasikan' : 'Lebih ' + fmtNum(-left) + ' CTN dari Jumlah Diterima'));
        return { qty: isNaN(q) ? 0 : q, ok: okk };
      },
      value() {
        return {
          id: ex && ex.id ? ex.id : undefined, productType: curType(), productCode: code.value.trim(), batchNo: batch.value.trim(), qtyReceived: qty.value === '' ? null : Number(qty.value), condition: cond.value, uom: 'CTN',
          allocations: bins.map((b) => ({ binCode: b.bc.value.trim(), qty: b.bq.value === '' ? null : Number(b.bq.value) })).filter((b) => b.binCode || b.qty !== null),
          discrepancies: discs.filter((d) => d.t.value).map((d) => ({ type: d.t.value, qtyExpected: d.qe.value, qtyActual: d.qa.value, description: d.ds.value }))
        };
      }
    };
    items.push(it); add(container, card);
    function renumber() { items.forEach((x, i) => { x.card.querySelector('.seq').textContent = String(i + 1); x.card.querySelectorAll('[data-k^="items."]').forEach((f) => { f.dataset.k = f.dataset.k.replace(/^items\.\d+/, 'items.' + i); }); }); }
    return it;
  }
}

/* =========================== Riwayat Receiving =========================== */
function receivingList(ctx) {
  const P = perms();
  const st = { from: daysAgo(6), to: todayWib(), toStatus: '', q: '', page: 1 };
  const chips = h('div', { class: 'chips' }), box = h('div'), pg = h('div'), kpis = h('div', { class: 'kx-row' });
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Dari tanggal', onchange: (e) => { st.from = e.target.value; st.page = 1; load(); } });
  const to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Sampai tanggal', onchange: (e) => { st.to = e.target.value; st.page = 1; load(); } });
  ctx.el.append(head('Riwayat Receiving', 'Penerimaan barang STFG beserta TO dan alokasi Bin.',
    P.has('report.export') ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => exportDialog(st) }, icon('download'), 'Export Excel') : null,
    P.has('receiving.write') ? h('a', { class: 'btn btn-primary', href: '#/receiving/baru' }, icon('plus'), 'Receiving Baru') : null),
  h('div', { class: 'toolbar' }, searchBox('Cari ID, produk, batch, TO, operator…', debounce((v) => { st.q = v; st.page = 1; load(); }, 300)), h('div', { class: 'drange' }, from, h('span', null, '–'), to)),
  kpis, h('div', { style: { marginBottom: '12px' } }, chips), box, pg);
  const kx = (label, value, sub, ic, tone) => h('div', { class: 'kx tone-' + tone }, h('span', { class: 'kx-i' + (PIC[ic] ? ' pic' : '') }, PIC[ic] ? h('img', { src: art(PIC[ic]), alt: '', loading: 'lazy' }) : icon(ic, null, { duo: true })), h('div', { class: 'kx-t' }, h('span', { class: 'k' }, label), h('b', { class: 'v' }, value), sub ? h('small', null, sub) : null));
  const prog = (a, q) => { const p = q > 0 ? Math.min(100, Math.round(a / q * 100)) : 0; return h('div', { class: 'qprog', title: fmtNum(a) + ' dari ' + fmtNum(q) + ' CTN sudah di Bin' }, h('span', { class: 'bar' }, h('i', { style: { width: p + '%' } })), h('small', null, p + '%')); };
  async function load() {
    if (!box.firstChild) fill(box, h('div', { class: 'card' }, skeletonRows(5)));
    let d;
    try { d = await call('receiving.list', { dateFrom: st.from, dateTo: st.to, toStatus: st.toStatus, q: st.q, page: st.page, pageSize: 30 }); } catch (e) { failBox(box, e); return; }
    const s = d.summary;
    if (s) fill(kpis, kx('Dokumen Receiving', fmtNum(s.docs), fmtNum(s.lines) + ' baris produk', 'receive', 'navy'),
      kx('Jumlah Diterima', fmtNum(s.qty_received) + ' CTN', 'total pada rentang & filter ini', 'box', 'green'),
      kx('Sudah Putaway (di Bin)', fmtNum(s.qty_putaway) + ' CTN', (s.qty_received ? Math.round(s.qty_putaway / s.qty_received * 100) : 0) + '% dari jumlah diterima', 'putaway', 'blue'),
      kx('Menunggu Putaway', fmtNum(s.pending_putaway_docs) + ' dokumen', 'alokasi Bin belum lengkap', 'alert', s.pending_putaway_docs ? 'yellow' : 'purple'));
    fill(chips, [['', 'Semua']].concat(Object.keys(TO).map((k) => [k, TO[k][0]])).map(([k, l]) => h('button', { class: 'chip-f' + (st.toStatus === k ? ' on' : ''), type: 'button', onclick: () => { st.toStatus = k; st.page = 1; load(); } }, l + ' ' + (k ? d.counts[k] || 0 : d.counts.ALL))));
    fill(box, dataList({
      rows: d.rows,
      columns: [
        { label: 'ID Receiving', render: (r) => h('a', { href: '#/receiving/' + r.id }, h('b', { class: 'mono nowrap' }, r.id)) },
        { label: 'Tanggal', render: (r) => h('span', { class: 'nowrap' }, fmtDate(r.receiving_date) + ' ' + r.receiving_time) },
        { label: 'Shift', key: 'shift' },
        { label: 'Produk', render: (r) => h('div', null, r.product_names.slice(0, 2).join(', '), r.product_names.length > 2 ? h('span', { class: 'muted' }, ' +' + (r.product_names.length - 2)) : null) },
        { label: 'Total Jumlah', render: (r) => fmtNum(r.total_qty) + ' CTN' },
        { label: 'Progres Putaway', render: (r) => prog(r.qty_putaway || 0, r.total_qty) },
        { label: 'TO', render: (r) => h('div', null, toPill(r.to_status), r.to_number ? h('div', { class: 'mono', style: { fontSize: '12px' } }, r.to_number) : null) },
        { label: 'Operator', key: 'operator_name' }
      ],
      card: (r) => ({ title: r.id, pill: toPill(r.to_status), lines: [fmtDate(r.receiving_date) + ' ' + r.receiving_time + ' · ' + r.shift, r.total_products + ' produk · ' + fmtNum(r.total_qty) + ' CTN · Putaway ' + fmtNum(r.qty_putaway || 0) + ' CTN', r.product_names.join(', '), 'Operator ' + r.operator_name + (r.to_number ? ' · TO ' + r.to_number : '')] }),
      actions: (r) => [h('a', { class: 'btn btn-outline', href: '#/receiving/' + r.id }, 'Detail')],
      empty: emptyState({ title: 'Belum ada Receiving', text: 'Tidak ada penerimaan pada rentang tanggal ini.' })
    }));
    fill(pg, d.total > d.pageSize ? pager(d, (p) => { st.page = p; load(); }) : null);
  }
  load();
}

function exportDialog(st) {
  const f = h('input', { class: 'input', type: 'date', value: st.from }), t = h('input', { class: 'input', type: 'date', value: st.to });
  dialog({ title: 'Export Receiving & Putaway', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
    h('p', { class: 'muted' }, 'File Excel berisi 2 worksheet: Receiving Summary (satu baris per produk) dan Putaway Bin Detail (satu baris per Bin).'),
    h('div', { class: 'form-grid' }, h('label', { class: 'field' }, h('span', null, 'Dari Tanggal'), f), h('label', { class: 'field' }, h('span', null, 'Sampai Tanggal'), t))),
  actions: [{ label: 'Batal' }, { label: 'Unduh Excel', kind: 'btn-primary', onClick: async () => {
    try {
      const d = await call('inbound.exportData', { dateFrom: f.value, dateTo: t.value });
      const write = await loadScript('js/vendor/write-excel-file.min.js', 'writeXlsxFile');
      const H = (cols) => cols.map((c) => ({ value: c, fontWeight: 'bold' }));
      const cell = (v) => (typeof v === 'number' ? { type: Number, value: v } : { type: String, value: v === null || v === undefined ? '' : String(v) });
      const s1 = [H(['ID Receiving', 'Tanggal Receiving', 'Waktu Receiving', 'Shift', 'TO Status', 'TO Number', 'Nama Operator', 'Nama Penerima', 'No.', 'Jenis Produk', 'Kode Produk', 'Nama Produk', 'Nomor Batch', 'Jumlah Diterima', 'UOM', 'Condition', 'Jumlah Bin', 'Bin'])]
        .concat(d.summary.map((r) => [r.receiving_id, r.receiving_date, r.receiving_time, r.shift, (TO[r.to_status] || [r.to_status])[0], r.to_number, r.operator_name, r.receiver_name, r.line_no, r.product_type, r.product_code, r.product_name, r.batch_no, r.qty_received, r.uom, COND[r.condition] || r.condition, r.bin_count, r.bins].map(cell)));
      const s2 = [H(['ID Receiving', 'Tanggal Receiving', 'Kode Produk', 'Nama Produk', 'Nomor Batch', 'Kode Bin', 'Jumlah per Bin', 'Nama Operator'])]
        .concat(d.bins.map((r) => [r.receiving_id, r.receiving_date, r.product_code, r.product_name, r.batch_no, r.bin_code, r.qty_allocated, r.operator_name].map(cell)));
      await write([{ data: s1, sheet: 'Receiving Summary' }, { data: s2, sheet: 'Putaway Bin Detail' }]).toFile('SIMBA_Receiving_' + d.dateFrom + '_sd_' + d.dateTo + '.xlsx');
      toast('Export selesai: ' + d.summary.length + ' produk, ' + d.bins.length + ' baris Bin.');
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  } }] });
}

/* =========================== Detail Receiving =========================== */
function receivingDetail(ctx) {
  const P = perms();
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  ctx.el.append(back('#/receiving', 'Riwayat Receiving'), box);
  async function load(edit) {
    let r;
    try { r = await call('receiving.get', { id: ctx.params.id }); } catch (e) { failBox(box, e); return; }
    ctx.setTitle(r.id);
    if (edit) { fill(box); window.scrollTo(0, 0); return receivingForm({ el: box, params: {}, route: {} }, r, () => { window.scrollTo(0, 0); load(); }); }
    const canWrite = P.has('receiving.write'), canTo = P.has('to.update'), canPut = P.has('putaway.write');
    const kv = (pairs) => h('dl', { class: 'kv' }, pairs.map(([k, v]) => [h('dt', null, k), h('dd', null, v === '' || v === null || v === undefined ? '—' : v)]));
    fill(box,
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' } },
        h('div', { class: 'vhead' }, h('span', { class: 'plate mono' }, r.id), toPill(r.to_status), r.to_warning_override ? h('span', { class: 'st st-PENDING' }, 'TO ganda dilanjutkan') : null),
        kv([['Tanggal Receiving', fmtDate(r.receiving_date)], ['Waktu Receiving', r.receiving_time], ['Shift', r.shift], ['TO Status', (TO[r.to_status] || [r.to_status])[0]], ['TO Number', r.to_number],
          ['Nama Operator', r.operator_name], ['Nama Penerima', r.receiver_name], ['Catatan', r.notes], ['Total', r.total_products + ' produk · ' + fmtNum(r.total_qty) + ' CTN'], ['Dibuat Oleh', r.created_by_name + ' · ' + fmtDateTime(r.created_at)]]),
        canWrite || canTo ? h('div', { class: 'actbar' },
          canTo ? h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => toDialog(r, () => load()) }, icon('refresh'), 'Update TO') : null,
          canWrite ? h('button', { class: 'btn btn-outline', type: 'button', onclick: () => load(true) }, icon('edit'), 'Ubah Receiving') : null) : null),
      h('div', { class: 'sec-t' }, icon('receive'), 'Barang Diterima & Alokasi Bin'),
      h('div', { class: 'vgrid', style: { marginBottom: '14px' } }, r.items.map((it) => h('div', { class: 'dest' },
        h('div', { class: 'dh' }, h('span', { class: 'seq' }, it.line_no), h('b', { class: 'mono', style: { wordBreak: 'break-all' } }, it.product_code), h('span', { class: 'pill' }, COND[it.condition])),
        it.product_type === 'SPECIAL_EXPORT' ? h('div', null, h('span', { class: 'st st-MULTI' }, 'SPECIAL / EXPORT')) : null,
        h('div', { class: 'muted', style: { fontSize: '13px' } }, it.product_name),
        h('div', { class: 'trow' }, h('span', null, 'Nomor Batch'), h('b', { class: 'mono' }, it.batch_no)),
        h('div', { class: 'trow' }, h('span', null, 'Jumlah Diterima'), h('b', null, fmtNum(it.qty_received) + ' ' + it.uom)),
        h('div', { class: 'bchips' }, it.allocations.map((a) => h('span', { class: 'bchip' }, h('b', { class: 'mono' }, a.bin_code), fmtNum(a.qty_allocated)))),
        it.discrepancies.length ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, it.discrepancies.map((d) => DISC[d.type] + (d.qty_expected !== '' && d.qty_expected !== null ? ' (' + fmtNum(d.qty_expected) + ' → ' + fmtNum(d.qty_actual) + ')' : '') + (d.description ? ': ' + d.description : '')).join(' · '))) : null,
        canPut ? h('div', { class: 'dacts' }, h('button', { class: 'btn btn-outline', type: 'button', onclick: () => putawayDialog(it, () => load()) }, icon('putaway'), 'Ubah Putaway')) : null))),
      h('div', { class: 'card pad', style: { marginBottom: '14px' } }, h('div', { class: 'sec-t' }, icon('refresh'), 'Riwayat TO'),
        h('div', { class: 'hist' }, r.to_history.map((x) => h('div', { class: 'hrow' }, h('div', { class: 'hw mono' }, fmtDateTime(x.at)),
          h('div', null, h('b', null, (x.old_status ? (TO[x.old_status] || [x.old_status])[0] + (x.old_number ? ' ' + x.old_number : '') + ' → ' : '') + (TO[x.new_status] || [x.new_status])[0] + (x.new_number ? ' ' + x.new_number : '')),
            x.reason ? h('div', { style: { fontSize: '13px' } }, x.reason) : null, h('div', { class: 'muted', style: { fontSize: '12px' } }, x.by)))))),
      h('div', { class: 'card pad' }, h('div', { class: 'sec-t' }, icon('history'), 'Riwayat Perubahan'),
        r.changes.length ? h('div', { class: 'hist' }, r.changes.map((x) => h('div', { class: 'hrow' }, h('div', { class: 'hw mono' }, fmtDateTime(x.at)),
          h('div', null, h('b', null, x.field + (x.item ? ' · ' + x.item : '')), h('div', { style: { fontSize: '13px' } }, (x.old_value || '—') + ' → ' + (x.new_value || '—')),
            h('div', { class: 'muted', style: { fontSize: '12px' } }, (x.reason ? x.reason + ' · ' : '') + x.by))))) : h('p', { class: 'muted' }, 'Belum ada perubahan.')));
  }
  load();
}

function toDialog(r, done) {
  const s = h('select', { class: 'select' }, Object.keys(TO).map((k) => h('option', { value: k, selected: k === r.to_status || null }, TO[k][0])));
  const n = h('input', { class: 'input', maxlength: 40, value: r.to_number || '', placeholder: 'Wajib bila Available' });
  const nw = h('label', { class: 'field' }, h('span', null, 'TO Number'), n);
  const reason = h('input', { class: 'input', maxlength: 300, placeholder: 'Opsional' });
  const sync = () => { nw.style.display = s.value === 'AVAILABLE' ? '' : 'none'; };
  s.addEventListener('change', sync); sync();
  const send = async (cont) => {
    try { await call('to.update', { receivingId: r.id, toStatus: s.value, toNumber: n.value, reason: reason.value, version: r.version, continueDespiteTo: cont }, { write: true }); toast('TO diperbarui.'); done(); return true; }
    catch (e) {
      if (e.code === 'DUPLICATE' && e.data && e.data.kind === 'TO_WARNING') {
        const p = e.data.previous;
        if (await confirmBox({ title: 'TO Number sudah pernah tercatat', message: 'TO ' + p.to_number + ' tercatat di ' + p.id + ' (' + fmtDate(p.receiving_date) + ' ' + p.receiving_time + ', ' + p.operator_name + '). Pilihan Tetap Lanjutkan dicatat di Audit Log.', confirmLabel: 'Tetap Lanjutkan' })) return send(true);
        return false;
      }
      toast(e.message, 'err'); return false;
    }
  };
  dialog({ title: 'Update TO — ' + r.id, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('p', { class: 'muted' }, 'Update TO tidak membuat Receiving baru dan tidak mengubah jumlah.'), h('label', { class: 'field' }, h('span', null, 'TO Status'), s), nw, h('label', { class: 'field' }, h('span', null, 'Catatan'), reason)),
    actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: () => send(false) }] });
}

function putawayDialog(it, done) {
  const rows = h('div', { class: 'bins' }), meter = h('div', { class: 'bmeter' });
  const list = [];
  const sync = () => {
    const sum = list.reduce((s, r) => s + (isNaN(num(r.q.value)) ? 0 : num(r.q.value)), 0), left = Math.round((Number(it.qty_received) - sum) * 1000) / 1000;
    fill(meter, left === 0 ? h('span', { class: 'ok' }, icon('check'), 'Pas: ' + fmtNum(sum) + ' / ' + fmtNum(it.qty_received)) : h('span', { class: 'bad' }, left > 0 ? 'Sisa ' + fmtNum(left) + ' CTN' : 'Lebih ' + fmtNum(-left) + ' CTN'));
  };
  const addRow = (a) => {
    if (list.length >= 15) { toast('Maksimal 15 Bin per produk.', 'warn'); return; }
    const b = h('input', { class: 'input', list: 'dl-bin2', maxlength: 30, placeholder: 'Kode Bin', value: a ? a.bin_code : '' });
    const q = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: 0, step: 'any', placeholder: 'Jumlah', value: a ? a.qty_allocated : '' });
    const row = h('div', { class: 'brow' }, b, q, h('button', { class: 'btn btn-ghost icon-only', type: 'button', 'aria-label': 'Hapus Bin', onclick: () => { list.splice(list.indexOf(rec), 1); row.remove(); sync(); } }, icon('x')));
    const rec = { b, q }; list.push(rec); add(rows, row); sync();
  };
  const reason = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Alasan perubahan (wajib)' });
  const dl = h('datalist', { id: 'dl-bin2' });
  call('inbound.lookups', {}).then((x) => fill(dl, x.bins.map((b) => h('option', { value: b })))).catch(() => {});
  it.allocations.forEach(addRow);
  rows.addEventListener('input', sync);
  dialog({ title: 'Ubah Putaway — ' + it.product_code, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, dl,
    h('p', { class: 'muted' }, 'Jumlah Diterima tetap ' + fmtNum(it.qty_received) + ' CTN. Total Bin harus sama persis.'), rows,
    h('div', { class: 'bfoot' }, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => addRow() }, icon('plus'), 'Tambah Bin'), meter),
    h('label', { class: 'field' }, h('span', null, 'Alasan ', h('i', null, '*')), reason)),
  actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
    try {
      await call('putaway.update', { receivingItemId: it.id, version: it.version, reason: reason.value, allocations: list.map((r) => ({ binCode: r.b.value.trim(), qty: r.q.value === '' ? null : Number(r.q.value) })) }, { write: true });
      toast('Alokasi Bin tersimpan.'); done(); return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  } }] });
}

/* =========================== Putaway (Riwayat) =========================== */
function putawayPage(ctx) {
  const P = perms();
  const st = { from: daysAgo(6), to: todayWib(), q: '', bin: '', page: 1 };
  const box = h('div'), pg = h('div'), sum = h('div', { class: 'muted', style: { fontSize: '13px', marginBottom: '10px' } });
  const from = h('input', { class: 'input', type: 'date', value: st.from, 'aria-label': 'Dari tanggal', onchange: (e) => { st.from = e.target.value; st.page = 1; load(); } });
  const to = h('input', { class: 'input', type: 'date', value: st.to, 'aria-label': 'Sampai tanggal', onchange: (e) => { st.to = e.target.value; st.page = 1; load(); } });
  const bin = h('input', { class: 'input', placeholder: 'Filter Bin', 'aria-label': 'Filter Bin', style: { maxWidth: '160px' }, oninput: debounce((e) => { st.bin = e.target.value; st.page = 1; load(); }, 300) });
  ctx.el.append(head('Putaway', 'Riwayat penempatan barang ke Bin. Satu baris per alokasi Bin.'),
    h('div', { class: 'toolbar' }, searchBox('Cari ID, produk, batch, operator…', debounce((v) => { st.q = v; st.page = 1; load(); }, 300)), bin, h('div', { class: 'drange' }, from, h('span', null, '–'), to)), sum, box, pg);
  async function load() {
    if (!box.firstChild) fill(box, h('div', { class: 'card' }, skeletonRows(5)));
    let d;
    try { d = await call('putaway.history', { dateFrom: st.from, dateTo: st.to, q: st.q, bin: st.bin, page: st.page, pageSize: 50 }); } catch (e) { failBox(box, e); return; }
    fill(sum, d.summary.allocations + ' alokasi · ' + d.summary.bins + ' Bin · ' + fmtNum(d.summary.qty) + ' CTN');
    const edit = async (r) => { try { const rc = await call('receiving.get', { id: r.receiving_id }); putawayDialog(rc.items.find((x) => x.id === r.receiving_item_id), load); } catch (e) { toast(e.message, 'err'); } };
    fill(box, dataList({
      rows: d.rows,
      columns: [
        { label: 'ID Receiving', render: (r) => h('a', { href: '#/receiving/' + r.receiving_id }, h('span', { class: 'mono nowrap' }, r.receiving_id)) },
        { label: 'Tanggal', render: (r) => h('span', { class: 'nowrap' }, fmtDate(r.receiving_date)) },
        { label: 'Produk', render: (r) => h('div', null, h('b', null, r.product_code), h('div', { class: 'muted', style: { fontSize: '12px' } }, r.product_name)) },
        { label: 'Batch', render: (r) => h('span', { class: 'mono' }, r.batch_no) },
        { label: 'Jumlah Diterima', render: (r) => fmtNum(r.qty_received) },
        { label: 'Bin', render: (r) => h('b', { class: 'mono nowrap' }, r.bin_code) },
        { label: 'Jumlah per Bin', render: (r) => fmtNum(r.qty_allocated) },
        { label: 'Operator', key: 'operator_name' },
        { label: 'Waktu Transaksi', render: (r) => h('span', { class: 'nowrap' }, fmtDateTime(r.at), r.edited ? h('div', null, h('span', { class: 'pill' }, 'Diubah')) : null) }
      ],
      card: (r) => ({ title: r.bin_code + ' · ' + fmtNum(r.qty_allocated) + ' CTN', pill: r.edited ? h('span', { class: 'pill' }, 'Diubah') : null, lines: [r.product_code + ' · ' + r.product_name, 'Batch ' + r.batch_no + ' · diterima ' + fmtNum(r.qty_received) + ' CTN', r.receiving_id + ' · ' + fmtDate(r.receiving_date) + ' · ' + r.operator_name] }),
      actions: P.has('putaway.write') ? (r) => [h('button', { class: 'btn btn-outline', type: 'button', onclick: () => edit(r) }, icon('edit'), 'Ubah')] : null,
      empty: emptyState({ title: 'Belum ada Putaway', text: 'Tidak ada alokasi Bin pada rentang tanggal ini.' })
    }));
    fill(pg, d.total > d.pageSize ? pager(d, (p) => { st.page = p; load(); }) : null);
  }
  load();
}

/* =========================== Registrasi Special / Export =========================== */
function specialForm(onDone) {
  const code = h('input', { class: 'input', maxlength: 60, placeholder: 'mis. SNK-001240-EXP' });
  const cands = h('div', { class: 'cands' });
  const preview = h('div', { class: 'note' }, icon('info'), h('span', null, 'Ketik kode Special/Export. Awalannya harus kode produk reguler yang aktif.'));
  let chosen = null, last = null;
  const look = debounce(async () => {
    const v = code.value.trim();
    if (!v) { fill(cands); return; }
    let r;
    try { r = await call('special.candidates', { code: v }); } catch (e) { toast(e.message, 'err'); return; }
    last = r;
    chosen = r.candidates.length === 1 ? r.candidates[0].product_code : (r.candidates.find((c) => c.product_code === chosen) ? chosen : null);
    draw();
  }, 300);
  function draw() {
    const r = last;
    fill(cands, r.existing ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Kode ' + r.existing.sep_code + ' sudah terdaftar.')) : null,
      r.candidates.length ? [h('b', { style: { fontSize: '13px' } }, r.candidates.length > 1 ? 'Pilih Produk Dasar:' : 'Produk Dasar:'), r.candidates.map((c) => h('button', { type: 'button', class: 'cand' + (chosen === c.product_code ? ' on' : ''), onclick: () => { chosen = c.product_code; draw(); } }, h('b', { class: 'mono' }, c.product_code), h('span', null, c.product_name)))]
        : h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Tidak ada produk reguler aktif yang menjadi awalan kode ini.')));
    fill(preview, icon('info'), h('span', null, 'Kode yang akan dibuat: ', h('b', { class: 'mono' }, 'SEP_' + r.normalized)));
  }
  code.addEventListener('input', look);
  const el = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('label', { class: 'field' }, h('span', null, 'Kode Special/Export ', h('i', null, '*')), code), preview, cands);
  return {
    el,
    async save() {
      if (!chosen) { toast('Pilih Produk Dasar.', 'warn'); return false; }
      try { const r = await call('special.register', { baseProductCode: chosen, normalizedCode: code.value.trim() }, { write: true }); toast('Special/Export ' + r.sep_code + ' terdaftar.'); onDone && onDone(r); return true; } catch (e) { toast(e.message, 'err'); return false; }
    }
  };
}

function specialDialog(onDone) {
  const f = specialForm(onDone);
  dialog({ title: 'Daftar Special / Export', body: f.el, actions: [{ label: 'Batal' }, { label: 'Daftarkan', kind: 'btn-primary', onClick: () => f.save() }] });
}

function specialPage(ctx) {
  const f = specialForm(() => { location.hash = '#/master?type=special_product'; });
  const btn = h('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), 'Daftarkan');
  btn.addEventListener('click', () => busy(btn, () => f.save()));
  ctx.el.append(head('Registrasi Special / Export', 'Kode SEP_ dibuat dari produk reguler aktif dan tidak menjadi Master Produk reguler.'), h('div', { class: 'card pad', style: { maxWidth: '640px' } }, f.el, h('div', { class: 'actbar', style: { marginTop: '14px' } }, btn)));
}
