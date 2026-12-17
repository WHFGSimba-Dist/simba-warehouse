// Halaman Masuk: Internal Gudang (Google utama + username/password) dan Mitra Ekspedisi (§5.5)
import { h, clear, fill, add } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { call } from '../api.js';
import { session } from '../store.js';
import { CONFIG } from '../config.js';

// Ilustrasi isometric gudang + truk + forklift dengan dua kartu status mengambang (dekoratif, bukan data nyata)
function scene() {
  return h('div', { class: 'lg-scene', 'aria-hidden': 'true' },
    h('img', { class: 'sc-gudang', src: 'assets/illustrations/gudang.svg', alt: '' }),
    h('img', { class: 'sc-truk', src: 'assets/illustrations/truk.svg', alt: '' }),
    h('img', { class: 'sc-fork', src: 'assets/illustrations/forklift.svg', alt: '' }),
    h('div', { class: 'sc-chip c1' }, h('span', { class: 'dot o' }), h('b', null, 'Pintu Loading · LOADING'), h('div', { class: 'bar' }, h('i'))),
    h('div', { class: 'sc-chip c2' }, h('span', { class: 'dot b' }), h('b', null, 'Kontainer · IN TRANSIT')));
}

function pwField(id, label, placeholder, autocomplete) {
  const input = h('input', { id, type: 'password', placeholder, autocomplete, required: true, maxlength: 128 });
  const eye = h('button', { type: 'button', 'aria-label': 'Tampilkan password', onclick: () => { input.type = input.type === 'password' ? 'text' : 'password'; } }, icon('eye'));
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
  const btn1 = h('button', { class: 'lg-btn2 lg-btn-main', type: 'submit' }, 'Masuk'); // tombol utama: SIMBA Red (Master Prompt Final §5.3)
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
    h('div', null, h('div', { class: 'lg-eyebrow' }, 'Portal akses terautentikasi'), h('h2', null, 'Masuk ke SIMBA'), h('p', { class: 'lg-sub' }, 'Pilih jalur masuk sesuai akun Anda: karyawan gudang atau mitra ekspedisi.')),
    h('div', { class: 'lg-tabs', role: 'tablist' }, tabI, tabE),
    errBox, panelInternal, panelExp,
    h('div', { class: 'lg-group' }, h('span', null, 'Bagian dari grup'), h('img', { src: 'assets/logo/combiphar-logo.webp', alt: 'Combiphar' })));

  const feat = (n, title, text) => h('div', { class: 'lg-feat' }, h('span', null, n), h('b', null, title), h('p', null, text));
  const hero = h('section', { class: 'lg-hero' },
    h('div', { class: 'lg-brand' }, h('div', { class: 'lg-logo-chip' }, h('img', { src: 'assets/logo/simba-logo.webp', alt: 'Simba' })),
      h('div', null, h('b', null, 'SIMBA WAREHOUSE'), h('small', null, 'Operasional Gudang & Distribusi'))),
    h('div', { class: 'lg-kicker' }, 'Inbound STFG · Delivery & Loading · Inapan & Kontainer'),
    h('h1', null, 'Seluruh operasional gudang, ', h('em', null, 'satu layar.')),
    h('p', { class: 'lead' }, 'Dari barang masuk dan alokasi bin, antrean kendaraan dan pintu loading, sampai bongkaran di lokasi tujuan oleh mitra ekspedisi.'),
    scene(),
    h('div', { class: 'lg-feats' },
      feat('01', 'Receiving & Putaway', 'Catat barang masuk, status TO, dan alokasi multi-bin.'),
      feat('02', 'Delivery & Loading', 'Antrean READY PL, pintu loading, SPB, dan Release.'),
      feat('03', 'Inapan & Ekspedisi', 'Mitra ekspedisi konfirmasi tiba di lokasi & bongkar.')),
    h('footer', null, h('span', null, 'SIMBA Warehouse Management System'), h('span', null, 'Zona waktu WIB (Asia/Jakarta)')));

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
