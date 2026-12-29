import { query, transaction, nowIso } from './database';
import { assertDates } from '../utils/dates';
import { audit, changes } from './audit';
import { requireAdmin, requireUser } from './session';
import { courtForFir, courtForMisaal, linkedFir } from './courtRepo';

const MAIN_FIELDS = ['police_station', 'misaal_number', 'muqadma_number', 'record_date', 'subject', 'remarks'];
export const MOVEMENT_FIELDS = [
  'tafteeshi_status', 'tafteeshi_date', 'tafteeshi_remarks',
  'afsaran_bala_status', 'afsaran_bala_date', 'afsaran_bala_remarks',
  'court_status', 'court_date', 'court_name', 'court_remarks',
  'prosecution_status', 'prosecution_date', 'prosecution_remarks',
];
const CHECKBOX = new Set(['tafteeshi_status', 'afsaran_bala_status', 'court_status', 'prosecution_status']);

// Keep the Misaal number exactly as typed (only outer spaces trimmed).
const clean = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.trim() === '' ? null : v.trim();
  return v;
};

export function emptyMisaal() {
  const m = {};
  for (const f of MAIN_FIELDS) m[f] = '';
  const mv = {};
  for (const f of MOVEMENT_FIELDS) mv[f] = CHECKBOX.has(f) ? 0 : '';
  return { ...m, movements: mv };
}

export async function saveMisaal(rec, id = null) {
  requireUser();
  assertDates({
    record_date: rec.record_date,
    ...Object.fromEntries(MOVEMENT_FIELDS.filter((f) => f.endsWith('_date')).map((f) => [`movements.${f}`, rec.movements[f]])),
  });
  const now = nowIso();
  const mainVals = MAIN_FIELDS.map((f) => clean(rec[f]));
  const mvVals = MOVEMENT_FIELDS.map((f) => (CHECKBOX.has(f) ? (rec.movements[f] ? 1 : 0) : clean(rec.movements[f])));
  return transaction(async (tx) => {
    let mid = id;
    const old = id ? { ...(await tx.query('SELECT * FROM misaal_movements WHERE misaal_id = ?', [id]))[0], ...(await tx.query('SELECT * FROM misaal_records WHERE id = ?', [id]))[0] } : null;
    if (mid) {
      await tx.run(`UPDATE misaal_records SET ${MAIN_FIELDS.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...mainVals, now, mid]);
    } else {
      const r = await tx.run(
        `INSERT INTO misaal_records (${MAIN_FIELDS.join(', ')}, created_at, updated_at) VALUES (${MAIN_FIELDS.map(() => '?').join(', ')}, ?, ?)`,
        [...mainVals, now, now],
      );
      mid = r.changes.lastId;
    }
    const ex = await tx.query('SELECT id FROM misaal_movements WHERE misaal_id = ?', [mid]);
    if (ex.length) {
      await tx.run(`UPDATE misaal_movements SET ${MOVEMENT_FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE misaal_id = ?`, [...mvVals, mid]);
    } else {
      await tx.run(
        `INSERT INTO misaal_movements (misaal_id, ${MOVEMENT_FIELDS.join(', ')}) VALUES (?, ${MOVEMENT_FIELDS.map(() => '?').join(', ')})`,
        [mid, ...mvVals],
      );
    }
    const now2 = { ...Object.fromEntries(MOVEMENT_FIELDS.map((f, i) => [f, mvVals[i]])), ...Object.fromEntries(MAIN_FIELDS.map((f, i) => [f, mainVals[i]])) };
    await audit(tx, id ? 'edit' : 'create', 'misaal', mid, id ? changes(old, now2) : { misaal_number: clean(rec.misaal_number) });
    return mid;
  });
}

export async function getMisaal(id) {
  const rows = await query('SELECT * FROM misaal_records WHERE id = ?', [id]);
  if (!rows.length) return null;
  const rec = rows[0];
  const mv = await query('SELECT * FROM misaal_movements WHERE misaal_id = ?', [id]);
  rec.movements = mv[0] || emptyMisaal().movements;
  // court history: from the matching FIR record when there is one, plus anything entered directly here
  rec.fir = await linkedFir(rec);
  rec.firCourt = rec.fir ? await courtForFir(rec.fir.id) : [];
  rec.court = await courtForMisaal(id);
  return rec;
}

export function misaalToForm(rec) {
  const f = emptyMisaal();
  for (const k of MAIN_FIELDS) f[k] = rec[k] ?? '';
  for (const k of MOVEMENT_FIELDS) f.movements[k] = CHECKBOX.has(k) ? (rec.movements[k] ? 1 : 0) : (rec.movements[k] ?? '');
  return f;
}

export async function deleteMisaal(id) {
  requireAdmin();
  await transaction(async (tx) => {
    const [r] = await tx.query('SELECT misaal_number, muqadma_number FROM misaal_records WHERE id = ?', [id]);
    const mine = 'SELECT p.id FROM court_proceedings p JOIN misaal_accused a ON a.id = p.misaal_accused_id WHERE a.misaal_id = ?';
    await tx.run(`DELETE FROM court_attachments WHERE proceeding_id IN (${mine})`, [id]);
    await tx.run(`DELETE FROM court_proceedings WHERE id IN (${mine})`, [id]);
    await tx.run('DELETE FROM misaal_accused WHERE misaal_id = ?', [id]);
    await audit(tx, 'delete', 'misaal', id, r || {});
    await tx.run('DELETE FROM misaal_movements WHERE misaal_id = ?', [id]);
    await tx.run('DELETE FROM misaal_records WHERE id = ?', [id]);
  });
}

// filters: { field: 'misaal_number'|'muqadma_number'|'police_station'|'', text, from, to, tafteeshi, afsaran, court, prosecution }
// status filters: '' (any) | '1' (yes) | '0' (no)
export async function searchMisaal(filters = {}) {
  const where = [];
  const params = [];
  const text = clean(filters.text);
  if (text) {
    const like = `%${text}%`;
    if (filters.field === 'misaal_number') { where.push('r.misaal_number LIKE ?'); params.push(like); }
    else if (filters.field === 'muqadma_number') { where.push('r.muqadma_number LIKE ?'); params.push(like); }
    else if (filters.field === 'police_station') { where.push('r.police_station LIKE ?'); params.push(like); }
    else {
      where.push('(r.misaal_number LIKE ? OR r.muqadma_number LIKE ? OR r.subject LIKE ? OR r.police_station LIKE ?)');
      params.push(like, like, like, like);
    }
  }
  if (filters.from) { where.push('r.record_date >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('r.record_date <= ?'); params.push(filters.to); }
  const statusCols = { tafteeshi: 'tafteeshi_status', afsaran: 'afsaran_bala_status', court: 'court_status', prosecution: 'prosecution_status' };
  for (const [key, col] of Object.entries(statusCols)) {
    if (filters[key] === '1') where.push(`COALESCE(m.${col}, 0) = 1`);
    if (filters[key] === '0') where.push(`COALESCE(m.${col}, 0) = 0`);
  }
  return query(
    `SELECT r.*, m.tafteeshi_status, m.tafteeshi_date, m.afsaran_bala_status, m.afsaran_bala_date,
       m.court_status, m.court_date, m.court_name, m.prosecution_status, m.prosecution_date
     FROM misaal_records r LEFT JOIN misaal_movements m ON m.misaal_id = r.id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY r.id DESC LIMIT 500`,
    params,
  );
}
