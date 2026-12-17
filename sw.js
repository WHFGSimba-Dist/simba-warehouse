// Service worker SIMBA: hanya menyimpan file tampilan. Jawaban API TIDAK pernah disimpan (Desain Teknis 12.6).
const VERSION = 'dev';
const CACHE = 'simba-shell-' + VERSION;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/tokens.css', 'css/app.css', 'css/login.css', 'css/ops.css', 'js/ops.js',
  'js/app.js', 'js/config.js', 'js/api.js', 'js/store.js', 'js/router.js', 'js/menu.js',
  'js/ui/dom.js', 'js/ui/art.js', 'js/ui/icons.js', 'js/ui/feedback.js', 'js/ui/shell.js', 'js/ui/list.js', 'js/ui/form.js', 'js/ui/chart.js',
  'assets/illustrations/gudang.svg', 'assets/illustrations/karton.svg', 'assets/illustrations/truk.svg',
  'assets/logo/simba-logo.webp', 'assets/logo/combiphar-logo.webp', 'assets/icons/icon-192.png',
  'assets/fonts/plus-jakarta-sans-latin-500-normal.woff2', 'assets/fonts/plus-jakarta-sans-latin-600-normal.woff2',
  'assets/fonts/plus-jakarta-sans-latin-700-normal.woff2', 'assets/fonts/plus-jakarta-sans-latin-800-normal.woff2',
  'assets/fonts/jetbrains-mono-latin-500-normal.woff2', 'assets/fonts/jetbrains-mono-latin-700-normal.woff2'
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('simba-shell-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API (POST, domain Google) tidak disentuh
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then((m) => m || caches.match('index.html')))
  );
});
