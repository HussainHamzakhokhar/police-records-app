import { latinDigits } from './checks.js';
// Dates are stored as YYYY-MM-DD and shown as DD-MM-YYYY.
export function isoToDisplay(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

// Adds the dashes while typing: 0102 → 01-02. A typed "/", "." or space also works: 5/1/26 → 05-01-26.
export function maskDate(raw, previous = '') {
  const text = latinDigits(raw);
  if (!/^\s*\d+[^\d]/.test(text)) {
    const digits = text.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  }
  const parts = text.trim().replace(/\D+$/, (x) => (x ? '-' : '')).split(/\D+/).slice(0, 3);
  if (/\s$/.test(text) && parts[parts.length - 1] !== '' && parts.length < 3) parts.push('');
  for (let i = 0; i < 2; i += 1) { // digits that do not fit move on to the next part
    if ((parts[i] || '').length > 2) { parts[i + 1] = parts[i].slice(2) + (parts[i + 1] || ''); parts[i] = parts[i].slice(0, 2); }
  }
  if (parts[2]) parts[2] = parts[2].slice(0, 4);
  // a separator right after one digit finishes that part: "5-" → "05-"
  if (text.length > previous.length && parts[parts.length - 1] === '') for (let i = 0; i < parts.length - 1; i += 1) if (/^[1-9]$/.test(parts[i])) parts[i] = `0${parts[i]}`;
  return parts.join('-');
}

export function stamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fileStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export const recNo = (prefix, id) => `${prefix}-${String(id).padStart(5, '0')}`;
