// Gambar 3D SIMBA (assets/3d) + slideshow CSS murni untuk Login & Dashboard (Mockup v1.3 disetujui).
import { h } from './dom.js';
export const art = (name) => 'assets/3d/' + name + '.webp';
export const SLIDES = [
  { big: 'gudang', small: 'truk_kontainer', tag: 'Gudang SIMBA', title: 'Receiving & Putaway', sub: 'Barang masuk dan alokasi Bin tercatat rapi' },
  { big: 'dock', small: 'forklift', tag: 'Pintu Loading', title: 'Delivery & Loading', sub: 'Antrean truk, pintu, sampai SPB' },
  { big: 'truk_kota', small: 'karton', tag: 'Distribusi', title: 'Pengiriman ke tujuan', sub: 'Plan vs aktual kedatangan dari GForm' },
  { big: 'kapal', small: 'kontainer_simba', tag: 'Kontainer', title: 'Inapan & Kontainer', sub: 'Bongkaran di lokasi tujuan oleh ekspedisi' }
];
/** 4 slide berganti tiap 5 detik (crossfade + zoom pelan + keterangan naik + garis progres). Gambar dekoratif. */
export function slideshow({ dark = false, caption = true, cls = '' } = {}) {
  const box = h('div', { class: 'ss' + (dark ? ' dark' : '') + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' });
  SLIDES.forEach((s, i) => {
    const d = (i * 5) + 's';
    box.append(h('div', { class: 'ss-s', style: { animationDelay: d } },
      h('img', { class: 'ss-kb', src: art(s.big), alt: '', loading: i ? 'lazy' : 'eager', decoding: 'async', style: { animationDelay: d } }),
      h('img', { class: 'ss-fg', src: art(s.small), alt: '', loading: i ? 'lazy' : 'eager', decoding: 'async', style: { animationDelay: d } }),
      caption ? h('div', { class: 'ss-cap', style: { animationDelay: d } }, h('span', null, s.tag), h('b', null, s.title), h('small', null, s.sub)) : null));
  });
  box.append(h('div', { class: 'ss-bars' }, SLIDES.map((_, i) => h('span', null, h('i', { style: { animationDelay: (i * 5) + 's' } })))));
  return box;
}
