// Sesi (token di localStorage, K-14) dan cache tampilan SWR per menu
const KEY = 'simba.session';
let mem = null;
let epoch = 0;
const listeners = new Set();

function read() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { mem = null; }
  return mem;
}

export const session = {
  get: () => read(),
  token: () => (read() && read().token) || null,
  user: () => (read() && read().boot && read().boot.user) || null,
  boot: () => (read() && read().boot) || null,
  can: (perm) => !!(read() && read().boot && [].concat(perm).some((p) => read().boot.perms.includes(p))),
  set(token, boot) {
    mem = { token, boot, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* mode privat */ }
    listeners.forEach((f) => f(mem));
  },
  setBoot(boot) { const s = read(); if (s) this.set(s.token, boot); },
  clear() {
    mem = null; epoch++; swrCache.clear();
    try { localStorage.removeItem(KEY); } catch (e) { /* abaikan */ }
    listeners.forEach((f) => f(null));
  },
  onChange: (f) => { listeners.add(f); return () => listeners.delete(f); }
};

/* ---------- SWR: tampilkan data terakhir segera, perbarui di belakang ---------- */
const swrCache = new Map();
export const swr = {
  epoch: () => epoch,
  peek: (key) => swrCache.get(key) || null,
  /**
   * load(key, fetcher, onData, {maxAge}) — onData dipanggil 1× dari cache (bila ada) lalu 1× dari server.
   */
  async load(key, fetcher, onData, opt = {}) {
    const maxAge = opt.maxAge === undefined ? 30000 : opt.maxAge;
    const my = epoch;
    const hit = swrCache.get(key);
    if (hit) onData(hit.data, { cached: true, at: hit.at });
    if (hit && Date.now() - hit.at < maxAge && !opt.force) return hit.data;
    const data = await fetcher();
    if (my !== epoch) return null;
    swrCache.set(key, { data, at: Date.now() });
    onData(data, { cached: false, at: Date.now() });
    return data;
  },
  put: (key, data) => swrCache.set(key, { data, at: Date.now() }),
  invalidate(prefix) { for (const k of swrCache.keys()) if (k.startsWith(prefix)) swrCache.delete(k); }
};
