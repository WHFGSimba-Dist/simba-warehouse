// Halaman Masuk: Internal Gudang (Google utama + username/password) dan Mitra Ekspedisi (§5.5)
import { h, clear, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { CONFIG } from '../config.js';

function scene() {
  const wrap = h('div', { class: 'lg-scene', 'aria-hidden': 'true' });
  wrap.innerHTML = '<svg viewBox="0 0 560 170"><rect x="20" y="40" width="380" height="110" rx="10" fill="#fff" fill-opacity=".1" stroke="#fff" stroke-opacity=".25"/><path d="M10 46 L210 8 L410 46" fill="none" stroke="#FFC21A" stroke-width="4" stroke-linecap="round"/><g fill="#fff" fill-opacity=".14" stroke="#fff" stroke-opacity=".3"><rect x="40" y="80" width="56" height="70" rx="4"/><rect x="112" y="80" width="56" height="70" rx="4"/><rect x="184" y="80" width="56" height="70" rx="4"/><rect x="256" y="80" width="56" height="70" rx="4"/><rect x="328" y="80" width="56" height="70" rx="4"/></g><g><circle cx="68" cy="70" r="4" fill="#12C2B0"/><circle cx="140" cy="70" r="4" fill="#FFC21A"><animate attributeName="opacity" values="1;.2;1" dur="1.2s" repeatCount="indefinite"/></circle><circle cx="212" cy="70" r="4" fill="#12C2B0"/><circle cx="284" cy="70" r="4" fill="#FF6B4A"><animate attributeName="opacity" values="1;.2;1" dur="1s" repeatCount="indefinite"/></circle><circle cx="356" cy="70" r="4" fill="#12C2B0"/></g><g><animateTransform attributeName="transform" type="translate" values="0 0;8 0;0 0" dur="3s" repeatCount="indefinite"/><rect x="120" y="120" width="22" height="18" rx="3" fill="#FFC21A"/></g><line x1="0" y1="152" x2="560" y2="152" stroke="#fff" stroke-opacity=".3" stroke-width="2"/><g><animateTransform attributeName="transform" type="translate" values="560 0;400 0;400 0;-180 0" keyTimes="0;.35;.6;1" dur="9s" repeatCount="indefinite"/><rect x="0" y="100" width="110" height="44" rx="6" fill="#fff"/><rect x="10" y="112" width="60" height="6" rx="3" fill="#E8202A"/><rect x="110" y="112" width="38" height="32" rx="6" fill="#FF6B4A"/><rect x="128" y="118" width="14" height="10" rx="2" fill="#fff" fill-opacity=".8"/><circle cx="28" cy="148" r="9" fill="#0F1E4A" stroke="#fff" stroke-width="3"/><circle cx="128" cy="148" r="9" fill="#0F1E4A" stroke="#fff" stroke-width="3"/></g></svg>';
  return wrap; // SVG statis buatan sendiri (bukan data server)
}

function pwField(id, label, placeholder, autocomplete) {
  const input = h('input', { id, type: 'password', placeholder, autocomplete, required: true, maxlength: 128 });
  const eye = h('button', { type: 'button', 'aria-label': 'Tampilkan password', onclick: () => { input.type = input.type === 'password' ? 'text' : 'password'; } }, icon('key'));
  return { el: h('label', null, label, h('div', { class: 'lg-pw' }, input, eye)), input };
}

export function render(ctx) {
  let mode = 'internal';
  const errBox = h('div', { class: 'lg-err', hidden: true, role: 'alert' });
  const showErr = (msg) => { fill(errBox, icon('alert'), h('span', null, msg)); errBox.hidden = !msg; };

  async function done(res) { session.set(res.token, res.boot); location.hash = res.boot.user.must_change_password ? '#/ganti-password' : '#/'; }

  // --- panel internal
  const user1 = h('input', { id: 'username', autocomplete: 'username', placeholder: 'mis. rudi.hartono', required: true, maxlength: 64 });
  const pw1 = pwField('password', 'Password', 'Masukkan password', 'current-password');
  const btn1 = h('button', { class: 'lg-btn2', type: 'submit' }, 'Masuk');
  const formInternal = h('form', { class: 'lg-form', novalidate: true }, h('label', null, 'Username', user1), pw1.el, btn1);
  formInternal.addEventListener('submit', (e) => { e.preventDefault(); passwordLogin(user1, pw1.input, btn1, 'internal'); });

  const gsiBox = h('div', { class: 'lg-gsi', id: 'gsi' });
  const panelInternal = h('div', { class: 'lg-form' }, gsiBox, h('div', { class: 'lg-or' }, 'atau dengan username'), formInternal,
    h('p', { class: 'lg-note' }, 'Lupa password? Hubungi Admin gudang untuk reset.'));

  // --- panel ekspedisi
  const user2 = h('input', { id: 'username-exp', autocomplete: 'username', placeholder: 'mis. mitra.andalan', minlength: 3, maxlength: 64, required: true });
  const pw2 = pwField('password-exp', 'Password', 'Minimal 8 karakter', 'current-password');
  const btn2 = h('button', { class: 'lg-btn2', type: 'submit' }, 'Masuk Portal Ekspedisi');
  const formExp = h('form', { class: 'lg-form', novalidate: true }, h('label', null, 'Username Mitra', user2), pw2.el, btn2);
  formExp.addEventListener('submit', (e) => { e.preventDefault(); passwordLogin(user2, pw2.input, btn2, 'expedition'); });
  const panelExp = h('div', { class: 'lg-form', hidden: true },
    h('div', { class: 'lg-info' }, icon('info'), h('span', null, 'Akun mitra dibuat oleh Admin atau Supervisor SIMBA. Anda hanya melihat kendaraan milik perusahaan Anda.')), formExp);

  async function passwordLogin(u, p, btn, portal) {
    showErr('');
    if (!u.value.trim() || !p.value) { showErr('Username dan password wajib diisi.'); return; }
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'Memproses…';
    try { await done(await call('auth.loginPassword', { username: u.value.trim(), password: p.value, portal }, { write: true })); }
    catch (e) { showErr(e.message); p.value = ''; p.focus(); }
    finally { btn.disabled = false; btn.textContent = old; }
  }

  async function googleLogin(idToken) {
    showErr('');
    try { await done(await call('auth.loginGoogle', { idToken }, { write: true })); }
    catch (e) { showErr(e.message); }
  }

  const tabI = h('button', { class: 'lg-tab on', type: 'button', role: 'tab', 'aria-selected': 'true' }, icon('lock'), 'Internal Gudang');
  const tabE = h('button', { class: 'lg-tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, icon('truck'), 'Mitra Ekspedisi');
  function setMode(m) {
    mode = m; showErr('');
    tabI.classList.toggle('on', m === 'internal'); tabE.classList.toggle('on', m === 'expedition');
    tabI.setAttribute('aria-selected', String(m === 'internal')); tabE.setAttribute('aria-selected', String(m === 'expedition'));
    panelInternal.hidden = m !== 'internal'; panelExp.hidden = m !== 'expedition';
  }
  tabI.addEventListener('click', () => setMode('internal'));
  tabE.addEventListener('click', () => setMode('expedition'));

  const card = h('div', { class: 'lg-card' },
    h('div', null, h('div', { class: 'lg-eyebrow' }, 'Portal akses terautentikasi'), h('h2', null, 'Masuk ke SIMBA'), h('p', { class: 'lg-sub' }, 'Pilih jalur masuk sesuai akun Anda.')),
    h('div', { class: 'lg-tabs', role: 'tablist' }, tabI, tabE),
    errBox, panelInternal, panelExp,
    h('div', { class: 'lg-group' }, h('span', null, 'Bagian dari'), h('img', { src: 'assets/logo/combiphar-logo.webp', alt: 'Combiphar' })));

  const hero = h('section', { class: 'lg-hero' }, h('div', { class: 'lg-blob lg-b1' }), h('div', { class: 'lg-blob lg-b2' }),
    h('div', { class: 'lg-brand' }, h('div', { class: 'lg-logo-chip' }, h('img', { src: 'assets/logo/simba-logo.webp', alt: 'Simba' })),
      h('div', null, h('b', null, 'SIMBA WAREHOUSE'), h('small', null, 'Operasional Gudang & Distribusi'))),
    h('h1', null, 'Satu layar untuk ', h('em', null, 'seluruh alur gudang')),
    h('p', { class: 'lead' }, 'Receiving, Delivery Monitoring, Loading, SPB, Truck Release, sampai Inapan / Bongkaran dalam satu sistem.'),
    scene(),
    h('div', { class: 'lg-chips' }, h('span', { class: 'lg-chip' }, h('i'), '10 Pintu Loading'), h('span', { class: 'lg-chip' }, h('i'), 'Container Monitoring'), h('span', { class: 'lg-chip' }, h('i'), 'Portal Ekspedisi')),
    h('footer', null, 'SIMBA — Sistem Informasi Manajemen Barang dan Aktivitas Warehouse'));

  add(ctx.el, h('div', { class: 'lg-wrap' }, hero, h('main', { class: 'lg-side' }, card)));
  document.title = 'Masuk ke SIMBA — SIMBA Warehouse';

  // Tombol resmi Google Identity Services (§5.5.1)
  if (CONFIG.ENV === 'DEV' && !CONFIG.GOOGLE_CLIENT_ID) {
    const dev = h('button', { class: 'lg-gbtn', type: 'button', style: { width: '100%', cursor: 'pointer' } }, 'Masuk dengan Google (simulasi pengembangan)');
    dev.addEventListener('click', () => { const em = prompt('Email Google (simulasi):'); if (em) googleLogin('GOOD:' + em.trim()); });
    add(gsiBox, dev);
  } else if (CONFIG.GOOGLE_CLIENT_ID) {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => {
      /* global google */
      google.accounts.id.initialize({ client_id: CONFIG.GOOGLE_CLIENT_ID, callback: (r) => googleLogin(r.credential), ux_mode: 'popup' });
      google.accounts.id.renderButton(gsiBox, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'id', width: Math.min(380, gsiBox.clientWidth || 320) });
    };
    s.onerror = () => add(gsiBox, h('p', { class: 'lg-note' }, 'Tombol Google tidak dapat dimuat. Periksa sinyal, atau masuk dengan username.'));
    document.head.appendChild(s);
  } else {
    add(gsiBox, h('p', { class: 'lg-note' }, 'Login Google belum disiapkan. Gunakan username dan password.'));
  }
}
