// Court entries (physical remand, judicial remand, discharge, hearing) for each accused.
// History is never lost: a correction is recorded in the change history, and a wrong entry is cancelled, not deleted.
import { query, transaction, nowIso } from './database';
import { audit, changes } from './audit';
import { requireAdmin, requireUser } from './session';
import { ANY_DATE, assertDates, today } from '../utils/dates';
import { checkProceeding, standing } from '../court/status';

const FIELDS = ['type', 'court_name', 'judge_name', 'order_date', 'duration_days', 'start_date', 'end_date', 'next_date', 'order_details', 'remarks'];
const clean = (v) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const MAX_ATTACHMENT = 1_400_000; // characters; Android reads at most 2 MB in one row

export const emptyProceeding = (type = 'physical') => ({ ...Object.fromEntries(FIELDS.map((f) => [f, ''])), type });

function values(p) {
  const v = Object.fromEntries(FIELDS.map((f) => [f, clean(p[f])]));
  v.duration_days = v.duration_days === null ? null : Number(v.duration_days);
  if (v.type === 'discharge') v.duration_days = v.start_date = v.end_date = v.next_date = null;
  if (v.type === 'hearing') v.duration_days = v.start_date = v.end_date = null;
  const problem = checkProceeding(v);
  if (problem) throw Object.assign(new Error(problem), { code: problem });
  assertDates({ order_date: v.order_date, start_date: v.start_date });
  assertDates({ end_date: v.end_date, next_date: v.next_date }, ANY_DATE);
  return v;
}
// one file, a list of files (the pages of a PDF), or nothing
const list = (files) => (Array.isArray(files) ? files : files ? [files] : []);
async function addAttachments(tx, id, files) {
  for (const f of list(files)) await addAttachment(tx, id, f);
}
async function addAttachment(tx, id, file) {
  if (file.data.length > MAX_ATTACHMENT) throw Object.assign(new Error('too large'), { code: 'attachTooLarge' });
  await tx.run('INSERT INTO court_attachments (proceeding_id, name, mime, data, created_at) VALUES (?, ?, ?, ?, ?)', [id, clean(file.name), file.mime, file.data, nowIso()]);
}

// owner: 'fir' or 'misaal'. The same order can be entered for several accused at once; each gets their own entry.
export async function addProceedings(owner, accusedIds, p, attachment = null) {
  requireUser();
  values(p);
  return transaction((tx) => insertProceedings(tx, owner, accusedIds, p, attachment));
}
// Used inside a transaction that is already open, for example while a new FIR is being saved.
export async function insertProceedings(tx, owner, accusedIds, p, attachment = null) {
  const user = requireUser();
  const v = values(p);
  if (!accusedIds.length) throw Object.assign(new Error('no accused'), { code: 'courtNeedAccused' });
  const column = owner === 'misaal' ? 'misaal_accused_id' : 'fir_accused_id';
  const ids = [];
  for (const accusedId of accusedIds) {
    const now = nowIso();
    const r = await tx.run(
      `INSERT INTO court_proceedings (${column}, ${FIELDS.join(', ')}, created_at, created_by, updated_at, updated_by) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?, ?, ?)`,
      [accusedId, ...FIELDS.map((f) => v[f]), now, user.name, now, user.name]);
    const id = r.changes.lastId;
    await addAttachments(tx, id, attachment);
    await audit(tx, 'create', 'court', id, { type: v.type, order_date: v.order_date });
    ids.push(id);
  }
  return ids;
}
// Throws the same errors as saving would, without saving.
export const validateProceeding = (p) => { values(p); };
export async function updateProceeding(id, p, attachment = null) {
  const user = requireUser();
  const v = values(p);
  await transaction(async (tx) => {
    const [old] = await tx.query('SELECT * FROM court_proceedings WHERE id = ?', [id]);
    if (!old || old.cancelled_at) throw Object.assign(new Error('cancelled'), { code: 'courtCancelled' });
    await tx.run(`UPDATE court_proceedings SET ${FIELDS.map((f) => `${f} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`, [...FIELDS.map((f) => v[f]), nowIso(), user.name, id]);
    await addAttachments(tx, id, attachment);
    await audit(tx, 'edit', 'court', id, { ...changes(old, v), ...(list(attachment).length ? { attachment: [null, list(attachment).map((f) => f.name || 'photo').join(', ')] } : {}) });
  });
}
export async function cancelProceeding(id, reason) {
  const user = requireAdmin();
  if (!clean(reason)) throw Object.assign(new Error('reason'), { code: 'courtNeedReason' });
  await transaction(async (tx) => {
    await tx.run('UPDATE court_proceedings SET cancelled_at = ?, cancelled_by = ?, cancel_reason = ? WHERE id = ? AND cancelled_at IS NULL', [nowIso(), user.name, clean(reason), id]);
    await audit(tx, 'cancel', 'court', id, { reason: clean(reason) });
  });
}
export async function getAttachment(id) {
  return (await query('SELECT * FROM court_attachments WHERE id = ?', [id]))[0] || null;
}

async function withEntries(people, column) {
  if (!people.length) return [];
  const ids = people.map((p) => p.id);
  const marks = ids.map(() => '?').join(',');
  const rows = await query(`SELECT * FROM court_proceedings WHERE ${column} IN (${marks}) ORDER BY order_date, id`, ids);
  const files = await query(`SELECT f.id, f.proceeding_id, f.name FROM court_attachments f JOIN court_proceedings p ON p.id = f.proceeding_id WHERE p.${column} IN (${marks}) ORDER BY f.id`, ids);
  return people.map((p) => {
    const entries = rows.filter((r) => r[column] === p.id).map((r) => ({ ...r, attachments: files.filter((f) => f.proceeding_id === r.id) }));
    return { ...p, entries, ...standing(entries, today()) };
  });
}
export async function courtForFir(firId) {
  return withEntries(await query('SELECT id, accused_name, father_name FROM fir_accused WHERE fir_id = ? ORDER BY id', [firId]), 'fir_accused_id');
}
export async function courtForMisaal(misaalId) {
  return withEntries(await query('SELECT id, accused_name, father_name FROM misaal_accused WHERE misaal_id = ? ORDER BY id', [misaalId]), 'misaal_accused_id');
}
export async function addMisaalAccused(misaalId, name, father = '') {
  requireUser();
  if (!clean(name)) throw Object.assign(new Error('name'), { code: 'courtNeedAccused' });
  return transaction(async (tx) => {
    const r = await tx.run('INSERT INTO misaal_accused (misaal_id, accused_name, father_name) VALUES (?, ?, ?)', [misaalId, clean(name), clean(father)]);
    await audit(tx, 'addAccused', 'misaal', misaalId, { accused_name: clean(name) });
    return r.changes.lastId;
  });
}
// The FIR that a Misaal belongs to, when exactly one record on this phone matches its Muqadma number.
export async function linkedFir(misaal) {
  if (!clean(misaal.muqadma_number)) return null;
  const rows = await query('SELECT id, fir_number, police_station FROM fir_records WHERE fir_number = ?', [clean(misaal.muqadma_number)]);
  const station = clean(misaal.police_station);
  const fits = station ? rows.filter((r) => !r.police_station || r.police_station === station) : rows;
  return fits.length === 1 ? fits[0] : null;
}

// Every accused on the phone with their present standing: used by the dashboard, the accused list and the reports.
export async function allAccused() {
  const people = await query(`
    SELECT 'fir' AS owner, a.id, a.accused_name, a.father_name, r.id AS record_id, r.fir_number AS number, r.dafa_muqadma, r.police_station, r.arrest_status, r.investigation_status
      FROM fir_accused a JOIN fir_records r ON r.id = a.fir_id
    UNION ALL
    SELECT 'misaal', a.id, a.accused_name, a.father_name, r.id, COALESCE(r.muqadma_number, r.misaal_number), NULL, r.police_station, NULL, NULL
      FROM misaal_accused a JOIN misaal_records r ON r.id = a.misaal_id`);
  const entries = await query('SELECT id, fir_accused_id, misaal_accused_id, type, court_name, judge_name, order_date, start_date, end_date, next_date, cancelled_at FROM court_proceedings WHERE cancelled_at IS NULL');
  const byPerson = new Map();
  for (const e of entries) {
    const k = e.fir_accused_id ? `fir${e.fir_accused_id}` : `misaal${e.misaal_accused_id}`;
    if (!byPerson.has(k)) byPerson.set(k, []);
    byPerson.get(k).push(e);
  }
  const now = today();
  return people.map((p) => ({ ...p, ...standing(byPerson.get(p.owner + p.id) || [], now) }));
}
export async function proceedingsBetween({ from = '', to = '', type = '', limit = 1000 } = {}) {
  const where = ['p.cancelled_at IS NULL']; const params = [];
  if (from) { where.push('p.order_date >= ?'); params.push(from); }
  if (to) { where.push('p.order_date <= ?'); params.push(to); }
  if (type) { where.push('p.type = ?'); params.push(type); }
  return query(`SELECT p.*, COALESCE(a.accused_name, m.accused_name) AS accused_name, COALESCE(r.fir_number, s.muqadma_number, s.misaal_number) AS number,
      COALESCE(r.police_station, s.police_station) AS police_station, CASE WHEN r.id IS NULL THEN 'misaal' ELSE 'fir' END AS owner, COALESCE(r.id, s.id) AS record_id
    FROM court_proceedings p
    LEFT JOIN fir_accused a ON a.id = p.fir_accused_id LEFT JOIN fir_records r ON r.id = a.fir_id
    LEFT JOIN misaal_accused m ON m.id = p.misaal_accused_id LEFT JOIN misaal_records s ON s.id = m.misaal_id
    WHERE ${where.join(' AND ')} ORDER BY p.order_date DESC, p.id DESC LIMIT ?`, [...params, limit]);
}
