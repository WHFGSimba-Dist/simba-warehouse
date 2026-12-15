// Klien API: POST text/plain (tanpa preflight CORS), requestId untuk aksi simpan,
// ulang otomatis hanya untuk baca dan SERVER_BUSY (§2.6, §30.7).
import { CONFIG } from './config.js';
import { session } from './store.js';

export class ApiError extends Error {
  constructor(code, message, fields, data, requestId) {
    super(message); this.code = code; this.fields = fields || null; this.data = data || null; this.requestId = requestId || null;
  }
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
}

const inflight = new Map();
const netListeners = new Set();
let online = true;
export const net = { online: () => online, on: (f) => { netListeners.add(f); return () => netListeners.delete(f); }, timings: [] };
function setOnline(v) { if (v !== online) { online = v; netListeners.forEach((f) => f(v)); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * call(action, payload, { write, requestId, retry, after })
 * Mengembalikan data.result; bila ada `after`, mengembalikan { result, after }.
 */
export function call(action, payload = {}, opt = {}) {
  const write = !!opt.write;
  const body = { action, token: session.token(), payload };
  if (write) body.requestId = opt.requestId || uuid();
  if (opt.retry) body.retry = true;
  if (opt.after) body.after = opt.after;
  const key = write ? null : action + '|' + JSON.stringify(payload);
  if (key && inflight.has(key)) return inflight.get(key);
  const p = send(body, write, !!opt.after).finally(() => { if (key) inflight.delete(key); });
  if (key) inflight.set(key, p);
  return p;
}

async function send(body, write, wantAfter) {
  let attempt = 0;
  for (;;) {
    let res;
    const t0 = performance.now();
    try {
      const r = await fetch(CONFIG.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
      res = await r.json();
    } catch (e) {
      setOnline(false);
      if (!write && attempt < 2) { attempt++; await sleep(800 * attempt); continue; }
      throw new ApiError('NETWORK', write ? 'Belum tersimpan. Periksa sinyal lalu coba lagi.' : 'Tidak dapat terhubung ke server. Periksa sinyal.', null, null, body.requestId);
    }
    setOnline(true);
    net.timings.push({ action: body.action, total: Math.round(performance.now() - t0), server: res.ms, at: Date.now() });
    if (net.timings.length > 200) net.timings.shift();
    if (res.ok) return wantAfter ? res.data : res.data.result;
    const e = res.error || {};
    if (e.code === 'SERVER_BUSY' && attempt < 2) { attempt++; await sleep(attempt === 1 ? 1500 : 4000); body.retry = true; continue; }
    if (e.code === 'AUTH_REQUIRED' && !body.action.startsWith('auth.login')) {
      session.clear();
      if (location.hash !== '#/masuk') location.hash = '#/masuk';
    }
    throw new ApiError(e.code || 'SERVER_ERROR', e.message || 'Terjadi kesalahan.', e.fields, res.data, body.requestId);
  }
}

/**
 * Simpan dengan dukungan "Coba Lagi": bila jaringan putus, panggilan berikutnya memakai requestId yang sama
 * dan retry:true sehingga server tidak membuat data ganda.
 */
export function saver(action) {
  let pendingId = null;
  return async (payload, opt = {}) => {
    const requestId = pendingId || uuid();
    const isRetry = !!pendingId;
    try {
      const out = await call(action, payload, Object.assign({}, opt, { write: true, requestId, retry: isRetry }));
      pendingId = null;
      return out;
    } catch (e) {
      pendingId = e.code === 'NETWORK' ? requestId : null;
      throw e;
    }
  };
}
