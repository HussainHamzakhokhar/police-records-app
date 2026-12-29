// Puts suggested values into a record form and remembers how far each one can be trusted.
import { needsCheck } from './fields.js';

const EXACT = ['fir_number', 'fir_date', 'fir_time', 'occurrence_date', 'occurrence_time', 'dafa_muqadma', 'complainant_phone', 'complainant_cnic', 'misaal_number', 'muqadma_number', 'record_date'];
const PERSON = ['accused_name', 'father_name', 'address', 'phone'];
const same = (a, b) => String(a).replace(/[\s-]/g, '').toLowerCase() === String(b).replace(/[\s-]/g, '').toLowerCase();

export function fillForm(blank, found) {
  const form = { ...blank };
  const meta = {};
  for (const [k, m] of Object.entries(found.fields)) if (k in blank) { form[k] = m.value; meta[k] = m; }
  if (found.accused.length && 'accused' in blank) {
    form.accused = found.accused.map((p, i) => Object.fromEntries(PERSON.map((k) => {
      if (p[k]) meta[`accused.${i}.${k}`] = p[k];
      return [k, p[k]?.value || ''];
    })));
  }
  if (found.cnics?.length && 'workflow' in blank) {
    form.workflow = { ...blank.workflow, remarks: found.cnics.map((c) => `CNIC (${c.who}): ${c.value}`).join('\n') };
  }
  return { form, meta };
}

// Second reading: replaces what the first one found, but never anything the user typed.
// Where the two readers disagree about a number, the user is shown both.
export function mergeSecond(form, meta, found, edited) {
  const next = { ...form };
  const info = { ...meta };
  for (const [k, m] of Object.entries(found.fields)) {
    if (!(k in form) || edited.has(k)) continue;
    const old = meta[k];
    if (EXACT.includes(k) && old?.value) {
      if (same(old.value, m.value)) { next[k] = m.value; info[k] = { ...m, conf: Math.max(m.conf, old.conf), how: m.how === 'guess' ? old.how : m.how }; continue; }
      next[k] = m.value;
      info[k] = { ...m, conf: Math.min(m.conf, 50), other: old.value };
      continue;
    }
    next[k] = m.value;
    info[k] = m;
  }
  const accusedEdited = [...edited].some((k) => k.startsWith('accused.'));
  if (found.accused.length && !accusedEdited && form.accused) {
    const r = fillForm({ accused: [] }, { fields: {}, accused: found.accused });
    next.accused = r.form.accused;
    for (const k of Object.keys(info)) if (k.startsWith('accused.')) delete info[k];
    Object.assign(info, r.meta);
  }
  return { form: next, meta: info };
}

export function flagFor(m, value) {
  if (!String(value ?? '').trim()) return { flag: 'missing', hint: 'scanMissing' };
  if (!m) return { flag: 'ok', hint: null }; // typed by the user
  if (m.status && m.status !== 'ok') return { flag: 'low', hint: 'scanDateBad' };
  if (m.how === 'last') return { flag: 'low', hint: 'scanLastStation' };
  if (m.other) return { flag: 'low', hint: 'scanDiffers', other: m.other };
  if (m.how === 'guess') return { flag: 'low', hint: 'scanGuess' };
  return needsCheck(m) ? { flag: 'low', hint: 'scanLow' } : { flag: 'ok', hint: 'scanOk' };
}
