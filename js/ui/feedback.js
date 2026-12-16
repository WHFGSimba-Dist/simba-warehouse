// Toast, dialog/lembar bawah, konfirmasi dengan alasan, tombol sibuk, skeleton, empty state
import { h, clear, fill } from './dom.js';
import { icon } from './icons.js';

let toastBox = null;
export function toast(message, kind = 'ok', ms = 4200) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
  const ic = { ok: 'check', err: 'alert', warn: 'alert', info: 'info' }[kind] || 'info';
  const t = h('div', { class: 'toast ' + kind }, icon(ic), h('div', null, message));
  toastBox.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/** dialog({ title, body, actions:[{label, kind, onClick(close), autoClose}], wide }) */
export function dialog({ title, body, actions = [], wide = false, onClose }) {
  const prevFocus = document.activeElement;
  const box = h('div', { class: 'dialog' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const ov = h('div', { class: 'overlay' }, box);
  function close() { ov.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); if (prevFocus && prevFocus.focus) prevFocus.focus(); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  box.appendChild(h('h3', null, title));
  if (body) box.appendChild(body instanceof Node ? body : h('p', null, body));
  if (actions.length) {
    box.appendChild(h('div', { class: 'acts' }, actions.map((a) => {
      const b = h('button', { class: 'btn ' + (a.kind || 'btn-outline'), type: 'button' }, a.label);
      b.addEventListener('click', async () => {
        if (a.onClick) { const r = await busy(b, () => a.onClick(close)); if (r === false) return; }
        if (a.autoClose !== false) close();
      });
      return b;
    })));
  }
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(ov);
  const first = box.querySelector('input,select,textarea,button');
  if (first) setTimeout(() => first.focus(), 30);
  return { close, box };
}

/**
 * confirmBox({ title, message, confirmLabel, danger, reason:{ min, label } }) → Promise<{reason}|null>
 */
export function confirmBox({ title, message, confirmLabel = 'Ya, Lanjutkan', danger = false, reason = null }) {
  return new Promise((resolve) => {
    let done = false, input = null, msgEl = null;
    const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('p', { class: 'muted' }, message));
    if (reason) {
      input = h('textarea', { class: 'textarea', rows: 3, placeholder: 'Tulis alasan…' });
      msgEl = h('div', { class: 'msg' });
      body.appendChild(h('label', { class: 'field' }, h('span', null, reason.label || 'Alasan', ' ', h('i', null, '*')), input, msgEl));
    }
    dialog({
      title, body,
      onClose: () => { if (!done) resolve(null); },
      actions: [
        { label: 'Batal', kind: 'btn-outline' },
        {
          label: confirmLabel, kind: danger ? 'btn-danger' : 'btn-primary',
          onClick: () => {
            const r = input ? input.value.trim() : '';
            if (reason && r.length < (reason.min || 1)) {
              msgEl.textContent = 'Alasan wajib diisi' + (reason.min > 1 ? ' (min. ' + reason.min + ' karakter).' : '.');
              input.closest('.field').classList.add('err'); input.focus();
              return false;
            }
            done = true; resolve({ reason: r }); return true;
          }
        }
      ]
    });
  });
}

/** Jalankan fn dengan tombol dikunci + spinner (mencegah klik ganda). */
export async function busy(btn, fn) {
  if (!btn || btn.disabled) return fn();
  const old = Array.from(btn.childNodes);
  btn.disabled = true;
  fill(btn, h('span', { class: 'spin' }), 'Memproses…');
  try { return await fn(); } finally { btn.disabled = false; fill(btn, ...old); }
}

export function skeletonRows(n = 5) {
  return h('div', { class: 'sk-rows', 'aria-label': 'Sedang Memuat...' },
    Array.from({ length: n }, (_, i) => h('div', { class: 'sk', style: { height: '18px', width: (92 - (i % 3) * 14) + '%' } })));
}

/** Empty state dengan ilustrasi isometric. ill: karton | rak | truk | kontainer | forklift | gudang */
export function emptyState({ title = 'Data Tidak Ditemukan', text = '', action = null, ill = 'karton' } = {}) {
  return h('div', { class: 'empty' }, illustration(ill, 'ill'), h('b', null, title), text ? h('div', null, text) : null, action);
}

export function illustration(name, cls) {
  return h('img', { class: cls || 'illus', src: 'assets/illustrations/' + name + '.svg', alt: '', 'aria-hidden': 'true', loading: 'lazy', decoding: 'async' });
}

export function errorText(e) {
  if (!e) return 'Terjadi kesalahan.';
  return e.message || 'Terjadi kesalahan.';
}
