// Data-entry checks. Problems found here are shown before saving, and the user decides: a police paper can
// really be unusual or incomplete. Impossible dates are refused separately (utils/dates.js).
const DIGITS = '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩';
export const latinDigits = (s) => String(s ?? '').replace(/[۰-۹٠-٩]/g, (c) => DIGITS.indexOf(c) % 10);
const clean = (s) => String(s ?? '').trim();
const key = (s) => clean(s).replace(/\s+/g, ' ').toLowerCase();

// 13 digits → 12345-1234567-1. Anything else is left as typed.
export function formatCnic(v) {
  const s = latinDigits(v).trim();
  const d = s.replace(/[\s-]/g, '');
  return /^\d{13}$/.test(d) ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d[12]}` : s;
}
export const cnicProblem = (v) => (!clean(v) || /^\d{5}-\d{7}-\d$/.test(formatCnic(v)) ? null : 'chkCnic');

export const formatPhone = (v) => latinDigits(v).trim();
// one or more numbers, each a Pakistani mobile/landline or an international number
export function phoneProblem(v) {
  if (!clean(v)) return null;
  const good = (one) => {
    const s = one.replace(/[\s()-]/g, '');
    if (/^(\+|00)92/.test(s)) return /^(\+|00)92\d{9,10}$/.test(s);
    if (/^03/.test(s)) return /^03\d{9}$/.test(s);
    return /^0\d{8,11}$/.test(s) || /^(\+|00)\d{8,15}$/.test(s);
  };
  return latinDigits(v).split(/[,،/;\n]+/).filter((x) => x.trim()).every(good) ? null : 'chkPhone';
}

// "930" → 09:30, "9.30 pm" → 09:30 PM, "21:5" is left alone
export function formatTime(v) {
  const s = latinDigits(v).trim();
  const m = /^(\d{1,2})(?:\s*[:.]\s*|\s+)?(\d{2})\s*([ap])?\.?\s*(?:m\.?)?$/i.exec(s);
  if (!m) return s;
  return `${m[1].padStart(2, '0')}:${m[2]}${m[3] ? ` ${m[3].toUpperCase()}M` : ''}`;
}
export function timeProblem(v) {
  const m = /^(\d{2}):(\d{2})( [AP]M)?$/.exec(formatTime(v));
  if (!m) return /^\D*$/.test(latinDigits(v)) ? null : 'chkTime'; // words such as "night" are allowed
  return Number(m[2]) > 59 || Number(m[1]) > (m[3] ? 12 : 23) || (m[3] && Number(m[1]) === 0) ? 'chkTime' : null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const before = (a, b) => ISO.test(a || '') && ISO.test(b || '') && a < b;

// → [{ msg: text key, who: detail }]
export function firWarnings(f) {
  const out = [];
  const add = (msg, who = '') => { if (msg) out.push({ msg, who: clean(who) }); };
  const no = latinDigits(f.fir_number).trim();
  if (no && !/\d/.test(no)) add('chkFirNo', no);
  const yr = /[/-]\s*(\d{2}|\d{4})$/.exec(no);
  if (yr && ISO.test(f.fir_date || '') && yr[1].slice(-2) !== f.fir_date.slice(2, 4)) add('chkFirYear', no);
  if (before(f.fir_date, f.occurrence_date)) add('chkOccurrence');
  for (const v of [f.fir_time, f.occurrence_time]) add(timeProblem(v), v);
  add(cnicProblem(f.complainant_cnic), f.complainant_cnic);
  const accused = f.accused || [];
  const complainants = [{ name: f.complainant_name, father_name: f.complainant_father_name, phone: f.complainant_phone }, ...(f.complainants || [])];
  for (const p of [...complainants, ...accused]) {
    add(phoneProblem(p.phone), p.phone);
    const name = p.accused_name ?? p.name;
    if (/\d/.test(latinDigits(name))) add('chkName', name);
  }
  const seen = new Set();
  for (const a of accused) {
    if (!clean(a.accused_name)) { if (clean(a.father_name) || clean(a.address) || clean(a.phone)) add('chkNoName', a.father_name || a.phone || a.address); continue; }
    const id = `${key(a.accused_name)}|${key(a.father_name)}`;
    if (seen.has(id)) add('chkSameAccused', a.accused_name);
    seen.add(id);
    if (complainants.some((c) => key(c.name) === key(a.accused_name) && key(c.father_name) === key(a.father_name))) add('chkBoth', a.accused_name);
  }
  const later = [f.completion_date, ...Object.entries(f.workflow || {}).filter(([k]) => k.endsWith('_date')).map(([, v]) => v)];
  if (later.some((d) => before(d, f.fir_date))) add('chkBeforeFir');
  return out;
}

export function misaalWarnings(m) {
  const out = [];
  for (const [k, msg] of [['misaal_number', 'chkMisaalNo'], ['muqadma_number', 'chkMuqadmaNo']]) {
    if (clean(m[k]) && !/\d/.test(latinDigits(m[k]))) out.push({ msg, who: clean(m[k]) });
  }
  return out;
}

// people: the chosen accused with their existing entries; editing: id of the entry being corrected
export function courtWarnings(p, people, firDate, editing) {
  const out = [];
  if (before(p.order_date, firDate)) out.push({ msg: 'chkOrderBeforeFir', who: '' });
  for (const a of people) {
    const old = a.entries.filter((e) => !e.cancelled_at && e.id !== editing);
    if (old.some((e) => e.type === p.type && e.order_date === p.order_date)) out.push({ msg: 'chkSameOrder', who: a.accused_name });
    if (p.type === 'physical') {
      const days = old.filter((e) => e.type === 'physical').reduce((n, e) => n + (Number(e.duration_days) || 0), Number(p.duration_days) || 0);
      if (days > 15) out.push({ msg: 'chkPhysical15', who: `${a.accused_name || ''} (${days})` });
    }
  }
  return out;
}
