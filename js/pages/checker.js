// Layar Checker (HP): Tugas Saya, Antrean READY PL, Layar Loading (timer, Jeda/Lanjutkan/Selesai), Handover
import { h, fill, add, fmtDateTime, fmtTime, fmtDuration } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call, saver } from '../api.js';
import { dialog, toast, confirmBox, busy, skeletonRows, emptyState } from '../ui/feedback.js';
import { statusPill, truckMini } from '../ops.js';

let skew = 0; // selisih jam server − jam HP (timer tidak bergantung pada jam HP)
const nowSrv = () => Date.now() + skew;
const setSkew = (iso) => { if (iso) skew = new Date(iso).getTime() - Date.now(); };

export function render(ctx) {
  if (ctx.params.id) return loadingScreen(ctx);
  if (ctx.path === '/c/antrean') return queue(ctx);
  if (ctx.path === '/c/handover') return handover(ctx);
  return tasks(ctx);
}

function head(t, p) { return h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, t), p ? h('p', null, p) : null)); }

function durationsOf(session) {
  if (!session) return { active: 0, pause: 0, total: 0 };
  const start = new Date(session.started_at).getTime(), end = nowSrv();
  let pause = 0;
  (session.pauses || []).forEach((p) => { const a = new Date(p.paused_at).getTime(), b = p.resumed_at ? new Date(p.resumed_at).getTime() : end; if (b > a) pause += b - a; });
  const total = Math.max(0, end - start);
  return { total: total / 60000, pause: pause / 60000, active: Math.max(0, total - pause) / 60000 };
}

function hms(min) { const s = Math.floor(min * 60), p = (n) => String(n).padStart(2, '0'); return p(Math.floor(s / 3600)) + ':' + p(Math.floor((s % 3600) / 60)) + ':' + p(s % 60); }

/* ---------- Tugas Saya ---------- */
function tasks(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(4)));
  ctx.el.append(head('Tugas Saya', 'Kendaraan yang ditugaskan kepada Anda.'), box);
  let timer = null;
  async function load() {
    let d;
    try { d = await call('checker.myTasks', {}); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); return; }
    setSkew(d.serverNow);
    const inc = d.incoming.length ? h('div', { class: 'note warn', style: { marginBottom: '12px' } }, icon('refresh'), h('span', null, d.incoming.length + ' permintaan Handover menunggu jawaban Anda. '), h('a', { href: '#/c/handover' }, 'Buka')) : null;
    if (!d.tasks.length) { fill(box, inc, h('div', { class: 'card' }, emptyState({ title: 'Belum ada tugas', text: 'Ambil kendaraan dari Antrean READY PL.', action: h('a', { class: 'btn btn-primary', href: '#/c/antrean' }, 'Buka Antrean') }))); return; }
    const live = [];
    fill(box, inc, h('div', { class: 'vgrid' }, d.tasks.map((t) => {
      const dur = h('div', { class: 'ln' });
      if (t.session) live.push(() => { const x = durationsOf(t.session); fill(dur, icon('history'), h('b', { class: 'mono' }, hms(x.active)), h('span', null, t.session.activity === 'PAUSED' ? ' · sedang Pause' : ' · aktif')); });
      return h('button', { class: 'vcard', type: 'button', onclick: () => { location.hash = '#/c/loading/' + t.id; } },
        h('div', { class: 'hd' }, truckMini(), h('div', { style: { flex: 1, minWidth: 0 } }, h('span', { class: 'plate' }, t.plate_no), h('small', null, t.expedition_name))),
        h('div', { class: 'tags' }, statusPill(t.status), t.loading_activity === 'PAUSED' ? h('span', { class: 'st st-PAUSED' }, 'PAUSED') : null, t.delivery_type === 'MULTI-DROP' ? h('span', { class: 'st st-MULTI' }, 'MULTI-DROP') : null),
        h('div', { class: 'ln' }, icon('inapan'), h('span', null, t.destination_text)),
        t.door_code ? h('div', { class: 'ln' }, icon('door'), h('span', null, t.door_code.replace('DOOR_', 'Pintu '))) : null, dur,
        h('div', { class: 'next' }, t.status === 'READY PL' ? '→ Pilih pintu & Mulai Loading' : '→ Buka layar Loading'));
    })));
    clearInterval(timer); timer = setInterval(() => live.forEach((f) => f()), 1000); live.forEach((f) => f());
  }
  load();
  const poll = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
  return () => { clearInterval(timer); clearInterval(poll); };
}

/* ---------- Antrean READY PL ---------- */
function queue(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(4)));
  ctx.el.append(head('Antrean READY PL', 'Kendaraan siap muat tanpa Checker. Ambil yang akan Anda kerjakan.'), box);
  async function load() {
    let d;
    try { d = await call('checker.queue', {}); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); return; }
    const full = d.limit > 0 && d.mine >= d.limit;
    fill(box, full ? h('div', { class: 'note warn', style: { marginBottom: '12px' } }, icon('alert'), h('span', null, 'Anda sudah memegang ' + d.mine + ' kendaraan. Selesaikan dulu sebelum mengambil yang baru.')) : null,
      d.rows.length ? h('div', { class: 'vgrid' }, d.rows.map((v) => {
        const take = h('button', { class: 'btn btn-primary btn-block', type: 'button', disabled: full || null }, icon('checker'), 'Ambil Kendaraan Ini');
        take.addEventListener('click', () => busy(take, async () => {
          try { await call('checker.selfTake', { deliveryId: v.id }, { write: true }); toast('Kendaraan ' + v.plate_no + ' menjadi tugas Anda.'); location.hash = '#/c/loading/' + v.id; }
          catch (e) { toast(e.message, e.code === 'CONFLICT' ? 'warn' : 'err'); load(); }
        }));
        return h('div', { class: 'vcard', style: { cursor: 'default' } },
          h('div', { class: 'hd' }, truckMini(), h('div', { style: { flex: 1, minWidth: 0 } }, h('span', { class: 'plate' }, v.plate_no), h('small', null, v.expedition_name))),
          h('div', { class: 'ln' }, icon('inapan'), h('span', null, v.destination_text)), h('div', { class: 'ln' }, icon('truck'), h('span', null, v.vehicle_type)),
          h('div', { class: 'ln' }, icon('history'), h('span', null, 'READY PL ' + fmtTime(v.ready_pl_at))), take);
      })) : h('div', { class: 'card' }, emptyState({ title: 'Antrean kosong', text: 'Belum ada kendaraan READY PL tanpa Checker.' })));
  }
  load();
  const poll = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
  return () => clearInterval(poll);
}

/* ---------- Layar Loading ---------- */
function loadingScreen(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(6)));
  ctx.el.append(h('a', { href: '#/c/tugas', class: 'btn btn-ghost', style: { paddingLeft: 0 } }, icon('chevronLeft'), 'Tugas Saya'), box);
  let timer = null, data = null;
  const save = { start: saver('loading.start'), pause: saver('loading.pause'), resume: saver('loading.resume'), finish: saver('loading.finish') };
  async function load() {
    let d;
    try { d = await call('checker.myTasks', {}); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); return; }
    setSkew(d.serverNow); data = d;
    const t = d.tasks.find((x) => x.id === ctx.params.id);
    if (!t) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Bukan tugas Anda lagi', text: 'Kendaraan ini sudah selesai, dipindah ke Checker lain, atau dibatalkan.', action: h('a', { class: 'btn btn-outline', href: '#/c/tugas' }, 'Kembali') }))); return; }
    ctx.setTitle(t.plate_no);
    draw(t);
  }
  function draw(t) {
    const paused = t.loading_activity === 'PAUSED', loading = t.status === 'LOADING';
    const ringNum = h('b', null, '00:00:00'), durs = h('div', { class: 'durs' });
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 210 210');
    const bg = document.createElementNS(ns, 'circle'); Object.entries({ cx: 105, cy: 105, r: 94, fill: 'none', stroke: '#E6E7F8', 'stroke-width': 14 }).forEach(([k, v]) => bg.setAttribute(k, v));
    const arc = document.createElementNS(ns, 'circle'); Object.entries({ cx: 105, cy: 105, r: 94, fill: 'none', stroke: paused ? '#FFC107' : '#D93642', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-dasharray': '150 440', class: 'arc' }).forEach(([k, v]) => arc.setAttribute(k, v));
    svg.append(bg, arc);
    const ring = h('div', { class: 'ring' + (loading && !paused ? ' active' : '') }, svg, h('div', { class: 'rt' }, ringNum, h('small', null, paused ? 'Sedang Pause' : (loading ? 'Durasi Loading' : 'Belum mulai'))));
    const tick = () => { const x = durationsOf(t.session); ringNum.textContent = hms(x.active); fill(durs, h('div', null, h('b', null, fmtDuration(x.active)), h('span', null, 'Loading')), h('div', null, h('b', null, fmtDuration(x.pause)), h('span', null, 'Pause')), h('div', null, h('b', null, fmtDuration(x.total)), h('span', null, 'Total'))); };
    clearInterval(timer); if (t.session) { tick(); timer = setInterval(tick, 1000); }

    const main = [];
    let doorPick = null;
    if (t.status === 'READY PL') {
      doorPick = h('div', { class: 'doorpick' }, data.doors.map((d) => h('button', { type: 'button', disabled: d.status !== 'AVAILABLE' || null, dataset: { code: d.door_code }, 'aria-label': d.label, onclick: (e) => { doorPick.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, d.door_code.replace('DOOR_', ''))));
      main.push(btn('Mulai Loading', 'btn-primary', 'door', async () => {
        const on = doorPick.querySelector('.on');
        if (!on) { toast('Pilih Pintu Loading terlebih dahulu.', 'warn'); return; }
        await run(() => save.start({ deliveryId: t.id, doorCode: on.dataset.code, version: t.version }), 'Loading dimulai di ' + on.dataset.code.replace('DOOR_', 'Pintu ') + '.');
      }));
    } else if (loading && !paused) {
      main.push(btn('Jeda', 'btn-outline', null, () => pauseSheet(t)));
      main.push(btn('Selesaikan Loading', 'btn-primary', 'check', async () => {
        if (!(await confirmBox({ title: 'Selesaikan Loading?', message: 'Pintu ' + (t.door_code || '').replace('DOOR_', '') + ' akan dilepas dan durasi dihitung.', confirmLabel: 'Selesaikan' }))) return;
        await run(() => save.finish({ deliveryId: t.id, version: t.version }), 'Loading selesai.', true);
      }));
    } else if (paused) {
      main.push(h('button', { class: 'btn btn-outline', type: 'button', disabled: true, title: 'Lanjutkan dulu sebelum Selesaikan' }, 'Selesaikan'));
      main.push(btn('Lanjutkan Loading', 'btn-secondary', null, () => run(() => save.resume({ deliveryId: t.id, version: t.version }), 'Loading dilanjutkan.')));
    }
    const openPause = paused && t.session ? (t.session.pauses || []).find((p) => !p.resumed_at) : null;
    fill(box,
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' } },
        h('div', { class: 'vhead' }, h('span', { class: 'plate' }, t.plate_no), statusPill(t.status), paused ? h('span', { class: 'st st-PAUSED' }, 'PAUSED') : null),
        h('div', { class: 'muted' }, t.expedition_name + ' · ' + t.vehicle_type),
        h('div', { class: 'ln', style: { fontWeight: 700 } }, icon('inapan'), ' ', t.destination_text),
        t.door_code ? h('div', { class: 'ln', style: { fontWeight: 700 } }, icon('door'), ' ', t.door_code.replace('DOOR_', 'Pintu ')) : null,
        t.session ? [ring, durs] : null,
        openPause ? h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Pause: ' + openPause.category.replace(/_/g, ' ').toLowerCase() + ' sejak ' + fmtTime(openPause.paused_at) + (openPause.reason_detail ? ' · ' + openPause.reason_detail : ''))) : null,
        doorPick ? [h('b', null, 'Pilih Pintu Loading'), doorPick, h('p', { class: 'muted', style: { fontSize: '12px' } }, 'Pintu abu-abu sedang dipakai kendaraan lain.')] : null),
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' } },
        h('div', { class: 'sec-t' }, icon('user'), 'Pengemudi'), h('div', null, t.driver_name || '—'),
        t.driver_phone ? h('a', { class: 'btn btn-outline', href: 'tel:' + t.driver_phone }, 'Telepon ' + t.driver_phone) : null),
      h('div', { class: 'card pad', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
        h('div', { class: 'sec-t' }, icon('clipboard'), 'Catatan Loading'),
        (t.notes || []).map((n) => h('div', { class: 'muted', style: { fontSize: '13px' } }, fmtTime(n.at) + ' · ' + n.note)),
        h('div', { style: { display: 'flex', gap: '8px' } }, h('button', { class: 'btn btn-outline', type: 'button', onclick: () => noteSheet(t) }, icon('plus'), 'Tambah Catatan'),
          h('a', { class: 'btn btn-outline', href: '#/c/handover?v=' + t.id }, icon('refresh'), 'Handover'))),
      main.length ? h('div', { class: 'actbar sticky', style: { marginTop: '14px' } }, main) : null);
  }
  function btn(label, kind, ic, fn) { const b = h('button', { class: 'btn ' + kind, type: 'button' }, ic ? icon(ic) : null, label); b.addEventListener('click', () => busy(b, fn)); return b; }
  async function run(fn, msg, finished) {
    try { const r = await fn(); toast(msg); if (finished) { location.hash = '#/c/tugas'; return; } await load(); return r; }
    catch (e) { toast(e.message, e.code === 'NETWORK' ? 'warn' : 'err'); if (e.code === 'CONFLICT') load(); }
  }
  function pauseSheet(t) {
    const cats = data.pauseCategories || [];
    let chosen = null;
    const detail = h('input', { class: 'input', placeholder: 'Alasan (wajib untuk Lainnya)' });
    const notes = h('input', { class: 'input', placeholder: 'Catatan (opsional)' });
    const grid = h('div', { class: 'catgrid' }, cats.map((c) => h('button', { type: 'button', onclick: (e) => { chosen = c.code; grid.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, c.label)));
    dialog({ title: 'Jeda Loading', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('p', { class: 'muted' }, 'Pintu tetap terkunci selama Pause.'), grid, detail, notes),
      actions: [{ label: 'Batal' }, { label: 'Jeda', kind: 'btn-primary', onClick: async () => {
        if (!chosen) { toast('Pilih Kategori Pause.', 'warn'); return false; }
        if (chosen === 'LAINNYA' && !detail.value.trim()) { toast('Alasan wajib diisi untuk Lainnya.', 'warn'); return false; }
        await run(() => save.pause({ deliveryId: t.id, category: chosen, reasonDetail: detail.value, notes: notes.value, version: t.version }), 'Loading dijeda.');
        return true;
      } }] });
  }
  function noteSheet(t) {
    const ta = h('textarea', { class: 'textarea', rows: 3, placeholder: 'Tulis catatan…' });
    dialog({ title: 'Catatan Loading', body: ta, actions: [{ label: 'Batal' }, { label: 'Simpan', kind: 'btn-primary', onClick: async () => {
      if (!ta.value.trim()) return false;
      try { await call('loading.note', { deliveryId: t.id, note: ta.value }, { write: true }); toast('Catatan tersimpan.'); load(); return true; } catch (e) { toast(e.message, 'err'); return false; }
    } }] });
  }
  load();
  return () => clearInterval(timer);
}

/* ---------- Handover ---------- */
function handover(ctx) {
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(4)));
  ctx.el.append(head('Handover', 'Serahkan kendaraan ke Checker lain yang sedang bertugas, atau jawab permintaan untuk Anda.'), box);
  async function load() {
    let d, duty;
    try { [d, duty] = await Promise.all([call('checker.myTasks', {}), call('checker.onDuty', {})]); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat', text: e.message }))); return; }
    const pre = ctx.query.v;
    fill(box,
      h('div', { class: 'sec-t' }, 'Permintaan untuk Anda (' + d.incoming.length + ')'),
      d.incoming.length ? h('div', { class: 'vgrid', style: { marginBottom: '18px' } }, d.incoming.map((x) => h('div', { class: 'vcard', style: { cursor: 'default' } },
        h('div', { class: 'hd' }, truckMini(), h('div', null, h('span', { class: 'plate' }, x.vehicle ? x.vehicle.plate_no : x.delivery_id), h('small', null, 'dari ' + x.from_name + ' · ' + fmtTime(x.requested_at)))),
        h('div', { class: 'ln' }, icon('clipboard'), h('span', null, x.reason)),
        h('div', { class: 'acts', style: { display: 'flex', gap: '8px' } },
          h('button', { class: 'btn btn-outline', type: 'button', style: { flex: 1 }, onclick: () => respond(x, false) }, 'Tolak'),
          h('button', { class: 'btn btn-primary', type: 'button', style: { flex: 1 }, onclick: () => respond(x, true) }, 'Terima'))))) : h('div', { class: 'card', style: { marginBottom: '18px' } }, emptyState({ title: 'Tidak ada permintaan' })),
      h('div', { class: 'sec-t' }, 'Serahkan Tugas Saya'),
      d.tasks.length ? h('div', { class: 'vgrid' }, d.tasks.map((t) => {
        const out = d.outgoing.find((o) => o.delivery_id === t.id);
        return h('div', { class: 'vcard', style: { cursor: 'default', outline: pre === t.id ? '2px solid var(--portal-purple)' : null } },
          h('div', { class: 'hd' }, truckMini(), h('div', null, h('span', { class: 'plate' }, t.plate_no), h('small', null, t.destination_text))),
          out ? [h('div', { class: 'note' }, icon('history'), h('span', null, 'Menunggu jawaban ' + out.to_name)), h('button', { class: 'btn btn-outline', type: 'button', onclick: () => cancel(out) }, 'Batalkan Permintaan')]
            : h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => request(t, duty) }, icon('refresh'), 'Ajukan Handover'));
      })) : h('div', { class: 'card' }, emptyState({ title: 'Tidak ada tugas untuk diserahkan' })));
  }
  function request(t, duty) {
    const sel = h('select', { class: 'select' }, h('option', { value: '' }, 'Silakan Pilih'), duty.map((u) => h('option', { value: u.id }, u.full_name)));
    const reason = h('textarea', { class: 'textarea', rows: 2, placeholder: 'mis. Ganti shift' });
    dialog({ title: 'Ajukan Handover ' + t.plate_no, body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      duty.length ? null : h('div', { class: 'note warn' }, icon('alert'), h('span', null, 'Tidak ada Checker lain yang sedang bertugas.')),
      h('label', { class: 'field' }, h('span', null, 'Checker Pengganti ', h('i', null, '*')), sel), h('label', { class: 'field' }, h('span', null, 'Alasan atau Catatan ', h('i', null, '*')), reason)),
      actions: [{ label: 'Batal' }, { label: 'Kirim', kind: 'btn-primary', onClick: async () => {
        if (!sel.value || !reason.value.trim()) { toast('Pilih Checker dan isi alasan.', 'warn'); return false; }
        try { await call('handover.request', { deliveryId: t.id, toCheckerUserId: sel.value, reason: reason.value }, { write: true }); toast('Permintaan Handover terkirim.'); load(); return true; } catch (e) { toast(e.message, 'err'); return false; }
      } }] });
  }
  async function respond(x, accept) {
    if (!(await confirmBox({ title: accept ? 'Terima Handover?' : 'Tolak Handover?', message: accept ? 'Kendaraan menjadi tugas Anda. Sesi Loading berlanjut tanpa direset.' : 'Tugas tetap di ' + x.from_name + '.', confirmLabel: accept ? 'Terima' : 'Tolak' }))) return;
    try { await call('handover.respond', { id: x.id, accept, version: x.version }, { write: true }); toast(accept ? 'Handover diterima.' : 'Handover ditolak.'); if (accept) location.hash = '#/c/loading/' + x.delivery_id; else load(); } catch (e) { toast(e.message, 'err'); load(); }
  }
  async function cancel(o) { try { await call('handover.cancel', { id: o.id, version: o.version }, { write: true }); toast('Permintaan dibatalkan.'); load(); } catch (e) { toast(e.message, 'err'); } }
  load();
}
