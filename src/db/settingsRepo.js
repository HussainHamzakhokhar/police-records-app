import { query, run, persistWeb, transaction, nowIso } from './database';
import { audit } from './audit';
import { requireAdmin } from './session';
import { saveFir, emptyFir } from './firRepo';
import { saveMisaal, emptyMisaal } from './misaalRepo';

export async function getSetting(key) {
  const r = await query('SELECT value FROM app_settings WHERE key = ?', [key]);
  return r[0]?.value ?? null;
}
export async function setSetting(key, value) {
  await run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  await persistWeb();
}
export async function deleteSetting(key) {
  await run('DELETE FROM app_settings WHERE key = ?', [key]);
  await persistWeb();
}

// ---------- PIN ----------
// Stored only as a salted PBKDF2-SHA256 hash (150,000 rounds), so the PIN cannot be read back
// from the database file. PINs set by v1.0/v1.1 used one round of SHA-256; they are checked
// that way once and silently upgraded to PBKDF2 on the next correct entry.
const PBKDF2_ROUNDS = 150000;
const MAX_FREE_TRIES = 5;          // wrong PINs allowed before a wait is enforced
const BASE_WAIT_MS = 30 * 1000;    // first wait: 30 s, doubling each further wrong PIN
const MAX_WAIT_MS = 15 * 60 * 1000;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
async function pbkdf2(pin, salt, rounds = PBKDF2_ROUNDS) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: rounds }, key, 256);
  return hex(bits);
}
// constant-time string compare
export const sameHash = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

export async function hashPin(pin, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  return { salt, hash: await pbkdf2(pin, salt) };
}
// how long to wait after this many wrong PINs in a row
export const waitAfter = (fails) => (fails >= MAX_FREE_TRIES ? Math.min(MAX_WAIT_MS, BASE_WAIT_MS * 2 ** (fails - MAX_FREE_TRIES)) : 0);

// The app-wide PIN of version 1.x. Version 2 uses it once, to check who may become the first Admin.
export async function hasPin() {
  return !!(await getSetting('pin_hash'));
}
export async function setPin(pin) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await setSetting('pin_salt', salt);
  await setSetting('pin_hash', await pbkdf2(pin, salt));
  await setSetting('pin_algo', `pbkdf2-${PBKDF2_ROUNDS}`);
  await resetPinTries();
}
async function verifyPin(pin) {
  const salt = await getSetting('pin_salt');
  const hash = await getSetting('pin_hash');
  if (!hash) return true;
  const algo = await getSetting('pin_algo');
  if (algo && algo.startsWith('pbkdf2-')) return sameHash(await pbkdf2(pin, salt, Number(algo.slice(7))), hash);
  // legacy (v1.0/v1.1) hash: upgrade it after a correct entry
  const ok = sameHash(await sha256(salt + ':' + pin), hash);
  if (ok) await setPin(pin);
  return ok;
}

// Milliseconds the user still has to wait before trying again (0 = may try now).
export async function pinWaitMs() {
  const until = Number(await getSetting('pin_lock_until')) || 0;
  return Math.max(0, until - Date.now());
}
async function resetPinTries() {
  await deleteSetting('pin_fail_count');
  await deleteSetting('pin_lock_until');
}

// Returns { ok: true } or { ok: false, waitMs } (waitMs > 0 when further tries are blocked).
export async function checkPin(pin) {
  const wait = await pinWaitMs();
  if (wait > 0) return { ok: false, waitMs: wait };
  if (await verifyPin(pin)) {
    await resetPinTries();
    return { ok: true };
  }
  const fails = (Number(await getSetting('pin_fail_count')) || 0) + 1;
  await setSetting('pin_fail_count', String(fails));
  const waitMs = waitAfter(fails);
  if (waitMs) await setSetting('pin_lock_until', String(Date.now() + waitMs));
  return { ok: false, waitMs };
}
export async function removePin() {
  for (const k of ['pin_hash', 'pin_salt', 'pin_algo', 'pin_fail_count', 'pin_lock_until']) await deleteSetting(k);
}

// ---------- Demo records (clearly marked DEMO, fictional) ----------
export async function addDemoRecords() {
  requireAdmin();
  const f1 = emptyFir();
  Object.assign(f1, {
    fir_number: 'DEMO-001/2026', fir_date: '2026-01-10', complainant_name: 'DEMO Complainant One',
    complainant_father_name: 'DEMO Father', complainant_address: 'DEMO Address, Street 1', complainant_phone: '0300-0000000',
    investigation_status: 'under_process', arrest_status: 'arrested',
    accused: [
      { accused_name: 'DEMO Accused A', father_name: 'DEMO Father A', address: 'DEMO Address A', phone: '' },
      { accused_name: 'DEMO Accused B', father_name: 'DEMO Father B', address: 'DEMO Address B', phone: '' },
    ],
  });
  Object.assign(f1.workflow, {
    police_remand_status: 'taken', police_remand_date: '2026-01-12', police_remand_start_date: '2026-01-12', police_remand_end_date: '2026-01-15',
    judicial_remand_status: 'taken', judicial_remand_date: '2026-01-16',
    report_173_category: 'khana2', report_173_date: '2026-02-01', front_desk_status: 1, front_desk_date: '2026-02-03',
    final_road_status: 'pending', remarks: 'DEMO RECORD — not real',
  });
  const f2 = emptyFir();
  Object.assign(f2, {
    fir_number: 'DEMO-002/2026', fir_date: '2026-02-05', complainant_name: 'DEMO Complainant Two',
    investigation_status: 'under_process', arrest_status: 'not_arrested',
    accused: [{ accused_name: 'DEMO Accused C', father_name: '', address: '', phone: '' }],
  });
  Object.assign(f2.workflow, { warrant_status: 1, warrant_date: '2026-02-20', ishtiharat_status: 1, ishtiharat_date: '2026-03-05', remarks: 'DEMO RECORD — not real' });
  const f3 = emptyFir();
  Object.assign(f3, {
    fir_number: 'DEMO-003/2026', fir_date: '2026-03-01', complainant_name: 'DEMO Complainant Three',
    investigation_status: 'completed', arrest_status: 'arrested', completion_date: '2026-04-10',
    accused: [{ accused_name: 'DEMO Accused D', father_name: '', address: '', phone: '' }],
  });
  Object.assign(f3.workflow, {
    report_173_category: 'ikhraj', report_173_date: '2026-04-12', front_desk_status: 1, front_desk_date: '2026-04-14',
    prosecution_status: 1, prosecution_date: '2026-04-20', final_road_status: 'wapis', final_road_date: '2026-05-02',
    final_road_remarks: 'DEMO', remarks: 'DEMO RECORD — not real',
  });
  for (const f of [f1, f2, f3]) await saveFir(f);

  const m1 = emptyMisaal();
  Object.assign(m1, { misaal_number: 'DEMO-M-101', muqadma_number: 'DEMO-001/2026', record_date: '2026-01-20', subject: 'DEMO file', remarks: 'DEMO RECORD — not real' });
  Object.assign(m1.movements, { tafteeshi_date: '2026-01-21', court_status: 1, court_date: '2026-02-10', court_name: 'DEMO Court' });
  const m2 = emptyMisaal();
  Object.assign(m2, { misaal_number: 'DEMO-M-102', muqadma_number: 'DEMO-002/2026', record_date: '2026-02-15', remarks: 'DEMO RECORD — not real' });
  Object.assign(m2.movements, { afsaran_bala_date: '2026-02-18', prosecution_status: 1, prosecution_date: '2026-03-01' });
  for (const m of [m1, m2]) await saveMisaal(m);
}

export async function removeDemoRecords() {
  requireAdmin();
  await transaction(async (tx) => {
    // children are removed explicitly as well as through ON DELETE CASCADE
    const firs = await tx.query("SELECT id FROM fir_records WHERE fir_number LIKE 'DEMO-%'");
    const wipeCourt = async (table, parent, id) => {
      const mine = `SELECT p.id FROM court_proceedings p JOIN ${table}_accused a ON a.id = p.${table}_accused_id WHERE a.${parent} = ?`;
      await tx.run(`DELETE FROM court_attachments WHERE proceeding_id IN (${mine})`, [id]);
      await tx.run(`DELETE FROM court_proceedings WHERE id IN (${mine})`, [id]);
    };
    for (const { id } of firs) {
      await wipeCourt('fir', 'fir_id', id);
      await tx.run('DELETE FROM fir_accused WHERE fir_id = ?', [id]);
      await tx.run('DELETE FROM fir_complainants WHERE fir_id = ?', [id]);
      await tx.run('DELETE FROM fir_workflow WHERE fir_id = ?', [id]);
      await tx.run('DELETE FROM fir_records WHERE id = ?', [id]);
    }
    const ms = await tx.query("SELECT id FROM misaal_records WHERE misaal_number LIKE 'DEMO-%'");
    for (const { id } of ms) {
      await wipeCourt('misaal', 'misaal_id', id);
      await tx.run('DELETE FROM misaal_accused WHERE misaal_id = ?', [id]);
      await tx.run('DELETE FROM misaal_movements WHERE misaal_id = ?', [id]);
      await tx.run('DELETE FROM misaal_records WHERE id = ?', [id]);
    }
    await audit(tx, 'delete', 'demo', null, { fir: firs.length, misaal: ms.length });
  });
}

export { nowIso };
