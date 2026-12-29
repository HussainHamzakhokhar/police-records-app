// Client for the organisation's own Urdu reading server (see ocr-server/README.md).
// Nothing is sent unless the user agrees for that one document. The APK holds no server address
// and no key: an administrator enters the address and a one-time code in Settings.
import { getSetting, setSetting, deleteSetting } from '../db/settingsRepo';
import { PoliceNative } from '../native/policeNative';
import { toJpeg } from './image';
import { requireAdmin } from '../db/session';

const URL_KEY = 'ocr_server_url';
const TOKEN = 'ocr_token';
const POLL_MS = 1500;
const MAX_WAIT_MS = 20 * 60 * 1000;

export class OnlineError extends Error {
  constructor(code) { super(code); this.name = 'OnlineError'; this.code = code; }
}

// Only https is accepted (plain http is allowed for a server on the developer's own computer).
export function cleanUrl(text) {
  let u;
  const s = String(text || '').trim();
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
  if (u.username || u.password) return null;
  return u.origin;
}

async function call(url, path, { token, timeout = 30000, signal, ...opts } = {}) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, timeout);
  signal?.addEventListener('abort', stop);
  try {
    const r = await fetch(url + path, {
      ...opts, signal: ctl.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...opts.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (r.ok) return await r.json();
    throw new OnlineError({ 401: 'notPaired', 403: 'badCode', 404: 'lost', 413: 'tooLarge', 415: 'badPicture', 429: 'limit', 503: 'busy' }[r.status] || 'server');
  } catch (e) {
    if (e instanceof OnlineError) throw e;
    throw new OnlineError(signal?.aborted ? 'cancelled' : 'unreachable');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

export async function onlineConfig() {
  const url = await getSetting(URL_KEY);
  if (!url) return null;
  const { value } = await PoliceNative.secretGet({ key: TOKEN });
  return value ? { url, token: value } : null;
}
export async function pairServer(address, code) {
  requireAdmin();
  const url = cleanUrl(address);
  if (!url) throw new OnlineError('badAddress');
  const { token } = await call(url, '/v1/pair', { method: 'POST', body: String(code).trim() });
  await PoliceNative.secretSet({ key: TOKEN, value: token });
  await setSetting(URL_KEY, url);
  return url;
}
export async function unpairServer() {
  requireAdmin();
  await PoliceNative.secretDelete({ key: TOKEN });
  await deleteSetting(URL_KEY);
}
export async function testServer() {
  const cfg = await onlineConfig();
  if (!cfg) throw new OnlineError('notPaired');
  await call(cfg.url, '/v1/me', { token: cfg.token, timeout: 10000 });
  return (await call(cfg.url, '/v1/health', { timeout: 10000 })).modelReady;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sends one straightened page and waits for the text. `consent` must be given by the user for this document.
export async function readOnline(canvas, { consent, onProgress, signal } = {}) {
  if (consent !== true) throw new OnlineError('noConsent');
  const cfg = await onlineConfig();
  if (!cfg) throw new OnlineError('notPaired');
  const started = Date.now();
  const picture = await toJpeg(canvas); // re-encoded: no location or camera details are included
  const { id } = await call(cfg.url, '/v1/jobs', { method: 'POST', body: picture, headers: { 'Content-Type': 'image/jpeg' }, token: cfg.token, timeout: 120000, signal });
  const cancel = () => call(cfg.url, `/v1/jobs/${id}`, { method: 'DELETE', token: cfg.token }).catch(() => {});
  let misses = 0;
  while (Date.now() - started < MAX_WAIT_MS) {
    if (signal?.aborted) { await cancel(); throw new OnlineError('cancelled'); }
    await wait(POLL_MS);
    let s;
    try { s = await call(cfg.url, `/v1/jobs/${id}`, { token: cfg.token, signal }); misses = 0; } catch (e) {
      if (e.code === 'unreachable' && ++misses < 8) continue; // short loss of signal
      await cancel();
      throw e;
    }
    if (s.state === 'finished') {
      const blocks = s.blocks || [];
      return {
        engine: 'online', blocks: blocks.some((b) => b.kind === 'cell') ? blocks : null,
        text: blocks.map((b) => b.text).join('\n'),
        lines: blocks.flatMap((b) => b.text.split('\n').map((text) => ({ text, conf: b.conf }))),
        confidence: blocks.length ? blocks.reduce((n, b) => n + b.conf, 0) / blocks.length : 0,
        ms: Date.now() - started,
      };
    }
    if (s.state === 'failed') throw new OnlineError('server');
    onProgress?.({ stage: s.state, progress: s.total ? s.done / s.total : 0 });
  }
  await cancel();
  throw new OnlineError('unreachable');
}
