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
