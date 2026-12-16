// System Settings (ADMIN ubah; MANAGER lihat terbatas)
import { h, clear, fmtDateTime, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call, saver } from '../api.js';
import { session } from '../store.js';
import { busy, toast, skeletonRows, emptyState, confirmBox } from '../ui/feedback.js';

export function render(ctx) {
  const canEdit = session.can('settings.write');
  const box = h('div', null, h('div', { class: 'card' }, skeletonRows(8)));
  add(ctx.el, h('div', { class: 'page-head' }, h('div', { class: 't' }, h('h2', null, 'System Settings'),
    h('p', null, canEdit ? 'Nilai yang bertanda SEMENTARA/DRAF masih menunggu konfirmasi bisnis dan bisa diubah di sini.' : 'Anda hanya dapat melihat setelan.'))), box);
  const save = saver('settings.save');

  async function load() {
    let list;
    try { list = await call('settings.get'); } catch (e) { fill(box, h('div', { class: 'card' }, emptyState({ title: 'Gagal memuat setelan', text: e.message }))); return; }
    const inputs = {};
    const rows = list.map((s) => {
      let input;
      if (s.type === 'B') input = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.value || null, disabled: !canEdit || null }), h('span', null, s.value ? 'Ya' : 'Tidak'));
      else if (s.type === 'J') input = h('div', { class: 'chips', style: { flexWrap: 'wrap' } }, (s.value || []).map((c) => h('span', { class: 'pill violet' }, c.label)));
      else if (s.type === 'D') input = h('input', { class: 'input', type: 'date', value: s.value || '', max: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), readonly: !canEdit || null, style: { maxWidth: '200px' } });
      else input = h('input', { class: 'input', type: s.type === 'N' ? 'number' : 'text', value: s.value, readonly: !canEdit || null, inputmode: s.type === 'N' ? 'numeric' : null, style: { maxWidth: s.type === 'N' ? '160px' : '360px' } });
      if (s.type !== 'J') inputs[s.key] = { s, input };
      const tag = /SEMENTARA|DRAF|OPEN|USULAN/.exec(s.description || '');
      return h('div', { class: 'set-row' },
        h('div', null, h('b', null, s.label), ' ', tag ? h('span', { class: 'pill ' + (tag[0] === 'OPEN' ? 'bad' : 'warn') }, tag[0]) : null,
          h('div', { class: 'muted', style: { fontSize: '12px' } }, s.description + (s.updated_at ? ' · diubah ' + fmtDateTime(s.updated_at) : ''))),
        input);
    });
    const btn = canEdit ? h('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), 'Simpan Perubahan') : null;
    const clearBtn = canEdit ? h('button', { class: 'btn btn-outline', type: 'button' }, icon('refresh'), 'Muat Ulang Cache') : null;
    fill(box, h('div', { class: 'card pad' }, rows, canEdit ? h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px', flexWrap: 'wrap' } }, clearBtn, btn) : null),
      h('div', { class: 'note', style: { marginTop: '14px' } }, icon('info'), h('span', null, 'Kategori Jeda Loading mengikuti draf Lampiran B dan hanya bisa diganti setelah nama final dikonfirmasi.')));
    if (!canEdit) return;
    btn.addEventListener('click', () => busy(btn, async () => {
      const changes = {};
      Object.entries(inputs).forEach(([k, { s, input }]) => {
        const v = s.type === 'B' ? input.querySelector('input').checked : (s.type === 'N' ? Number(input.value) : input.value);
        if (String(v) !== String(s.value)) changes[k] = v;
      });
      if (!Object.keys(changes).length) { toast('Tidak ada perubahan.', 'info'); return; }
      try { await save({ changes }); toast('Setelan berhasil disimpan.'); load(); } catch (e) { toast(e.message, 'err'); }
    }));
    clearBtn.addEventListener('click', async () => {
      if (!(await confirmBox({ title: 'Muat ulang cache?', message: 'Pakai bila sheet database pernah diubah langsung di Google Sheets. Halaman berikutnya akan sedikit lebih lambat sekali.', confirmLabel: 'Muat Ulang' }))) return;
      try { await call('system.clearCache', {}, { write: true }); toast('Cache dimuat ulang.'); } catch (e) { toast(e.message, 'err'); }
    });
  }
  load();
}
