import { startRouter } from './router.js';
import { CONFIG } from './config.js';
import { toast } from './ui/feedback.js';

startRouter();

// PWA: daftar service worker (kecuali pengembangan lokal)
if ('serviceWorker' in navigator && CONFIG.ENV !== 'DEV') {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Versi baru SIMBA tersedia. Muat ulang halaman untuk memakainya.', 'info', 10000);
        }
      });
    });
  }).catch(() => { /* PWA opsional */ });
}
