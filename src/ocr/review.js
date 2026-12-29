// Puts suggested values into a record form and remembers how far each one can be trusted.
import { needsCheck } from './fields.js';

const PERSON = ['accused_name', 'father_name', 'address', 'phone'];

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

export function flagFor(m, value) {
  if (!String(value ?? '').trim()) return { flag: 'missing', hint: 'scanMissing' };
  if (!m) return { flag: 'ok', hint: null }; // typed by the user
  if (m.status && m.status !== 'ok') return { flag: 'low', hint: 'scanDateBad' };
  if (m.how === 'last') return { flag: 'low', hint: 'scanLastStation' };
  if (m.how === 'guess') return { flag: 'low', hint: 'scanGuess' };
  return needsCheck(m) ? { flag: 'low', hint: 'scanLow' } : { flag: 'ok', hint: 'scanOk' };
}
