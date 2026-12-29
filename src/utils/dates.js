// Date rules used everywhere (recovered from v1.3).
// Dates are stored as YYYY-MM-DD, typed and shown as DD-MM-YYYY, and may not be in the future.
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n) => String(n).padStart(2, '0');

export function isRealIso(iso) {
  const m = ISO.exec(iso || '');
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

// Settings has a testing option that fixes "today" to a chosen day.
export function referenceDate() {
  let v = null;
  try { v = localStorage.getItem('reference_date'); } catch { /* no storage */ }
  return isRealIso(v) ? v : null;
}
export function today(now = new Date()) {
  return referenceDate() || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// DD-MM-YYYY → { ok, iso } or { ok: false, reason }
export function parseTypedDate(text, max = today()) {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(text ?? '').trim());
  if (!m) return { ok: false, reason: 'format' };
  const iso = `${Number(m[3])}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  if (Number(m[3]) < 1900 || Number(m[3]) > 2100) return { ok: false, reason: 'range' };
  if (!isRealIso(iso)) return { ok: false, reason: 'invalid' };
  if (iso > max) return { ok: false, reason: 'future' };
  return { ok: true, iso };
}

export function checkStoredDate(value, max = today()) {
  if (value === null || value === undefined || value === '') return { ok: true };
  if (!ISO.test(value)) {
    const r = parseTypedDate(value, max);
    return { ok: false, reason: r.ok ? 'format' : r.reason };
  }
  if (!isRealIso(value)) return { ok: false, reason: 'invalid' };
  if (Number(value.slice(0, 4)) < 1900 || Number(value.slice(0, 4)) > 2100) return { ok: false, reason: 'range' };
  if (value > max) return { ok: false, reason: 'future' };
  return { ok: true };
}

const MESSAGES = {
  format: ['Invalid date — use DD-MM-YYYY', 'غلط تاریخ — DD-MM-YYYY میں لکھیں'],
  invalid: ['This date does not exist', 'یہ تاریخ موجود نہیں ہے'],
  future: ['Future dates are not allowed', 'آئندہ تاریخ درج نہیں ہو سکتی'],
  range: ['Year is out of range', 'سال درست نہیں ہے'],
};
export const dateMessage = (reason, lang = 'en') => (MESSAGES[reason] || MESSAGES.format)[lang === 'ur' ? 1 : 0];

export class DateValidationError extends Error {
  constructor(field, value, reason) {
    super(`${field}: ${value} — ${dateMessage(reason)}`);
    this.name = 'DateValidationError';
    this.field = field;
    this.value = value;
    this.reason = reason;
  }
}
// Court dates (next hearing, end of remand) may be in the future.
export const ANY_DATE = '9999-12-31';
export function addDays(iso, days) {
  if (!isRealIso(iso)) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

// Last check before anything is written to the database.
export function assertDates(fields, max = today()) {
  for (const [field, raw] of Object.entries(fields)) {
    const value = typeof raw === 'string' ? raw.trim() : raw;
    const r = checkStoredDate(value, max);
    if (!r.ok) throw new DateValidationError(field, value, r.reason);
  }
}

// ---------- quick typing ----------
const MONTHS = [['January', 'جنوری'], ['February', 'فروری'], ['March', 'مارچ'], ['April', 'اپریل'], ['May', 'مئی'], ['June', 'جون'], ['July', 'جولائی'], ['August', 'اگست'], ['September', 'ستمبر'], ['October', 'اکتوبر'], ['November', 'نومبر'], ['December', 'دسمبر']];
const DAYS = [['Sunday', 'اتوار'], ['Monday', 'پیر'], ['Tuesday', 'منگل'], ['Wednesday', 'بدھ'], ['Thursday', 'جمعرات'], ['Friday', 'جمعہ'], ['Saturday', 'ہفتہ']];
export function longDate(iso, lang = 'en') {
  if (!isRealIso(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const i = lang === 'ur' ? 1 : 0;
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()][i]}${i ? '،' : ','} ${d} ${MONTHS[m - 1][i]} ${y}`;
}

// Understands short forms: "5" (this month), "5-1", "0501", "5/1/26", "050126", "05012026".
// When the month or year is left out, the closest matching date is used, never one later than max.
// Returns { ok, iso } or { ok: false, reason }.
export function expandDate(text, max = today(), now = today()) {
  let p = String(text ?? '').trim().split(/\D+/).filter(Boolean);
  if (p.length === 1 && p[0].length > 2) {
    const s = p[0];
    if (![4, 6, 8].includes(s.length)) return { ok: false, reason: 'format' };
    p = [s.slice(0, 2), s.slice(2, 4), s.slice(4)].filter(Boolean);
  }
  if (!p.length || p.length > 3 || p[0].length > 2 || (p[1] && p[1].length > 2)) return { ok: false, reason: 'format' };
  const d = Number(p[0]);
  if (p.length === 3) {
    if (p[2].length !== 2 && p[2].length !== 4) return { ok: false, reason: 'format' };
    return parseTypedDate(`${d}-${Number(p[1])}-${p[2].length === 2 ? `20${p[2]}` : p[2]}`, max);
  }
  const [ny, nm] = now.split('-').map(Number);
  const list = [];
  if (p.length === 2) for (const y of [ny - 1, ny, ny + 1]) list.push(`${y}-${pad(Number(p[1]))}-${pad(d)}`);
  else for (const k of [-1, 0, 1]) { const t = new Date(Date.UTC(ny, nm - 1 + k, 1)); list.push(`${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(d)}`); }
  const real = list.filter(isRealIso);
  if (!real.length) return { ok: false, reason: 'invalid' };
  const gap = (iso) => Math.abs(new Date(iso) - new Date(now));
  const best = real.filter((iso) => iso <= max).sort((a, b) => gap(a) - gap(b))[0];
  return best ? { ok: true, iso: best } : { ok: false, reason: 'future' };
}
