// Dijalankan Vercel saat build. Dua cara mengisi alamat server (tidak ada rahasia di sini):
//  1) Environment Variables Vercel (GAS_URL, GOOGLE_CLIENT_ID, SIMBA_ENV) → js/config.js ditulis ulang.
//  2) Tanpa Environment Variables → js/config.js yang diisi manual (Panduan Pasang langkah B2) dipakai apa adanya.
const fs = require('fs');
const path = require('path');
const env = process.env;
const cfgPath = path.join(__dirname, '..', 'js', 'config.js');
const VERSION = (env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 8);
const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

if (env.GAS_URL) {
  const cfg = {
    GAS_URL: env.GAS_URL,
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID || '',
    ENV: env.SIMBA_ENV || (env.VERCEL_ENV === 'production' ? 'PRODUCTION' : 'STAGING'),
    VERSION: VERSION
  };
  fs.writeFileSync(cfgPath, '// Dibuat otomatis saat build dari Environment Variables Vercel.\nexport const CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n');
  console.log('config.js dibuat dari Environment Variables untuk ' + cfg.ENV);
} else {
  const isi = fs.readFileSync(cfgPath, 'utf8');
  const m = isi.match(/GAS_URL\s*:\s*['"]([^'"]+)['"]/);
  if (!m || !URL_OK.test(m[1].trim())) {
    console.error('Alamat server belum diisi. Isi GAS_URL di js/config.js (Panduan Pasang langkah B2) atau tambahkan Environment Variable GAS_URL di Vercel.');
    process.exit(1);
  }
  console.log('config.js manual dipakai: ' + m[1].trim());
}
const swPath = path.join(__dirname, '..', 'sw.js');
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, "const VERSION = '" + VERSION + "';"));
