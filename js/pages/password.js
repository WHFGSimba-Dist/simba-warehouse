// Ganti password (wajib setelah password sementara, §5.5.2 / O-10)
import { h, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { buildForm } from '../ui/form.js';
import { busy, toast } from '../ui/feedback.js';

export function passwordForm(onDone, forced) {
  const form = buildForm([
    { name: 'oldPassword', label: forced ? 'Password Sementara' : 'Password Lama', type: 'password', required: true, full: true, autocomplete: 'current-password' },
    { name: 'newPassword', label: 'Password Baru', type: 'password', required: true, full: true, help: '8–128 karakter.', autocomplete: 'new-password' },
    { name: 'confirm', label: 'Ulangi Password Baru', type: 'password', required: true, full: true, autocomplete: 'new-password' }
  ]);
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, icon('check'), 'Simpan Password');
  const el = h('form', { novalidate: true, style: { display: 'flex', flexDirection: 'column', gap: '16px' } }, form.el, btn);
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.validateRequired()) return;
    const v = form.get();
    if (v.newPassword !== v.confirm) { form.setErrors({ confirm: 'Password baru tidak sama.' }); return; }
    busy(btn, async () => {
      try {
        const res = await call('auth.changePassword', { oldPassword: v.oldPassword, newPassword: v.newPassword }, { write: true });
        session.set(res.token, res.boot);
        toast('Password berhasil diganti.');
        onDone && onDone();
      } catch (err) { if (!form.setErrors(err.fields)) toast(err.message, 'err'); }
    });
  });
  return el;
}

export function render(ctx) {
  const u = session.user();
  document.title = 'Ganti Password — SIMBA Warehouse';
  add(ctx.el, h('div', { style: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '20px', background: 'var(--bg)' } },
    h('div', { class: 'card pad', style: { width: '100%', maxWidth: '440px', display: 'flex', flexDirection: 'column', gap: '16px' } },
      h('img', { src: 'assets/logo/simba-logo.webp', alt: 'Simba', style: { height: '40px', alignSelf: 'flex-start' } }),
      h('h2', { style: { fontSize: '24px', fontWeight: 800 } }, 'Buat Password Baru'),
      h('p', { class: 'muted' }, 'Halo ' + (u ? u.full_name : '') + '. Anda masuk dengan password sementara. Buat password baru sebelum melanjutkan.'),
      passwordForm(() => { location.hash = '#/'; }, true),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { session.clear(); location.hash = '#/masuk'; } }, 'Keluar'))));
}
