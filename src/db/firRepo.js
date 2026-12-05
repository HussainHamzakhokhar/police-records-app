import { query, transaction, run, persistWeb, nowIso } from './database';

export const WORKFLOW_FIELDS = [
  'police_remand_status', 'police_remand_date', 'police_remand_start_date', 'police_remand_end_date',
  'judicial_remand_status', 'judicial_remand_date',
  'report_173_status', 'report_173_date', 'report_173_category', 'report_173_remarks',
  'warrant_status', 'warrant_date', 'ishtiharat_status', 'ishtiharat_date',
  'section_512_status', 'section_512_date', 'munshi_status', 'munshi_date',
  'front_desk_status', 'front_desk_date',
  'prosecution_status', 'prosecution_date', 'prosecution_remarks',
  'final_road_status', 'final_road_date', 'final_road_remarks', 'remarks',
];
const CHECKBOX_FIELDS = new Set([
  'report_173_status', 'warrant_status', 'ishtiharat_status', 'section_512_status',
  'munshi_status', 'front_desk_status', 'prosecution_status',
]);
const MAIN_FIELDS = [
  'police_station', 'fir_number', 'fir_date', 'complainant_name', 'complainant_father_name',
  'complainant_address', 'complainant_phone', 'investigation_status', 'arrest_status', 'completion_date',
];

const clean = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    return s === '' ? null : s;
  }
  return v;
};
const isBlankPerson = (p) => !['name', 'accused_name', 'father_name', 'address', 'phone'].some((k) => clean(p[k]));

export function emptyFir() {
  const wf = {};
  for (const f of WORKFLOW_FIELDS) wf[f] = CHECKBOX_FIELDS.has(f) ? 0 : '';
  const main = {};
  for (const f of MAIN_FIELDS) main[f] = '';
  return {
    ...main,
    complainants: [],
    accused: [{ accused_name: '', father_name: '', address: '', phone: '' }],
    workflow: wf,
  };
}

// Insert or update an FIR with its complainants, accused and workflow in ONE transaction.
export async function saveFir(fir, id = null) {
  const now = nowIso();
  const mainVals = MAIN_FIELDS.map((f) => clean(fir[f]));
  const wfVals = WORKFLOW_FIELDS.map((f) => (CHECKBOX_FIELDS.has(f) ? (fir.workflow[f] ? 1 : 0) : clean(fir.workflow[f])));
  // report_173_status = 1 once a classification has been chosen
  const catIdx = WORKFLOW_FIELDS.indexOf('report_173_category');
  wfVals[WORKFLOW_FIELDS.indexOf('report_173_status')] = wfVals[catIdx] ? 1 : 0;

  return transaction(async (tx) => {
    let firId = id;
    if (firId) {
      await tx.run(
        `UPDATE fir_records SET ${MAIN_FIELDS.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        [...mainVals, now, firId],
      );
      await tx.run('DELETE FROM fir_accused WHERE fir_id = ?', [firId]);
      await tx.run('DELETE FROM fir_complainants WHERE fir_id = ?', [firId]);
    } else {
      const r = await tx.run(
        `INSERT INTO fir_records (${MAIN_FIELDS.join(', ')}, created_at, updated_at) VALUES (${MAIN_FIELDS.map(() => '?').join(', ')}, ?, ?)`,
        [...mainVals, now, now],
      );
      firId = r.changes.lastId;
    }
    for (const a of fir.accused || []) {
      if (isBlankPerson(a)) continue;
      await tx.run(
        'INSERT INTO fir_accused (fir_id, accused_name, father_name, address, phone) VALUES (?, ?, ?, ?, ?)',
        [firId, clean(a.accused_name), clean(a.father_name), clean(a.address), clean(a.phone)],
      );
    }
    for (const c of fir.complainants || []) {
      if (isBlankPerson(c)) continue;
      await tx.run(
        'INSERT INTO fir_complainants (fir_id, name, father_name, address, phone) VALUES (?, ?, ?, ?, ?)',
        [firId, clean(c.name), clean(c.father_name), clean(c.address), clean(c.phone)],
      );
    }
    const existing = await tx.query('SELECT id FROM fir_workflow WHERE fir_id = ?', [firId]);
    if (existing.length) {
      await tx.run(
        `UPDATE fir_workflow SET ${WORKFLOW_FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE fir_id = ?`,
        [...wfVals, firId],
      );
    } else {
      await tx.run(
        `INSERT INTO fir_workflow (fir_id, ${WORKFLOW_FIELDS.join(', ')}) VALUES (?, ${WORKFLOW_FIELDS.map(() => '?').join(', ')})`,
        [firId, ...wfVals],
      );
    }
    return firId;
  });
}

export async function getFir(id) {
  const rows = await query('SELECT * FROM fir_records WHERE id = ?', [id]);
  if (!rows.length) return null;
  const fir = rows[0];
  fir.accused = await query('SELECT * FROM fir_accused WHERE fir_id = ? ORDER BY id', [id]);
  fir.complainants = await query('SELECT * FROM fir_complainants WHERE fir_id = ? ORDER BY id', [id]);
  const wf = await query('SELECT * FROM fir_workflow WHERE fir_id = ?', [id]);
  fir.workflow = wf[0] || emptyFir().workflow;
  return fir;
}

// Convert a DB record into editable form state (nulls → '' so inputs are controlled).
export function firToForm(fir) {
  const f = emptyFir();
  for (const k of MAIN_FIELDS) f[k] = fir[k] ?? '';
  for (const k of WORKFLOW_FIELDS) f.workflow[k] = CHECKBOX_FIELDS.has(k) ? (fir.workflow[k] ? 1 : 0) : (fir.workflow[k] ?? '');
  f.accused = fir.accused.length
    ? fir.accused.map((a) => ({ accused_name: a.accused_name ?? '', father_name: a.father_name ?? '', address: a.address ?? '', phone: a.phone ?? '' }))
    : f.accused;
  f.complainants = fir.complainants.map((c) => ({ name: c.name ?? '', father_name: c.father_name ?? '', address: c.address ?? '', phone: c.phone ?? '' }));
  return f;
}

export async function deleteFir(id) {
  await transaction(async (tx) => {
    await tx.run('DELETE FROM fir_accused WHERE fir_id = ?', [id]);
    await tx.run('DELETE FROM fir_complainants WHERE fir_id = ?', [id]);
    await tx.run('DELETE FROM fir_workflow WHERE fir_id = ?', [id]);
    await tx.run('DELETE FROM fir_records WHERE id = ?', [id]);
  });
}

// filters: { field: 'fir_number'|'complainant'|'accused'|'police_station', text, from, to, investigation, arrest, road }
export async function searchFir(filters = {}) {
  const where = [];
  const params = [];
  const text = clean(filters.text);
  if (text) {
    const like = `%${text}%`;
    if (filters.field === 'complainant') {
      where.push('(r.complainant_name LIKE ? OR EXISTS (SELECT 1 FROM fir_complainants c WHERE c.fir_id = r.id AND c.name LIKE ?))');
      params.push(like, like);
    } else if (filters.field === 'accused') {
      where.push('EXISTS (SELECT 1 FROM fir_accused a WHERE a.fir_id = r.id AND a.accused_name LIKE ?)');
      params.push(like);
    } else if (filters.field === 'fir_number') {
      where.push('r.fir_number LIKE ?');
      params.push(like);
    } else if (filters.field === 'police_station') {
      where.push('r.police_station LIKE ?');
      params.push(like);
    } else {
      where.push(`(r.fir_number LIKE ? OR r.complainant_name LIKE ? OR r.police_station LIKE ?
        OR EXISTS (SELECT 1 FROM fir_accused a WHERE a.fir_id = r.id AND a.accused_name LIKE ?)
        OR EXISTS (SELECT 1 FROM fir_complainants c WHERE c.fir_id = r.id AND c.name LIKE ?))`);
      params.push(like, like, like, like, like);
    }
  }
  if (filters.from) { where.push('r.fir_date >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('r.fir_date <= ?'); params.push(filters.to); }
  if (filters.investigation) {
    if (filters.investigation === 'none') where.push('r.investigation_status IS NULL');
    else { where.push('r.investigation_status = ?'); params.push(filters.investigation); }
  }
  if (filters.arrest) { where.push('r.arrest_status = ?'); params.push(filters.arrest); }
  if (filters.road) {
    if (filters.road === 'none') where.push('w.final_road_status IS NULL');
    else { where.push('w.final_road_status = ?'); params.push(filters.road); }
  }
  const sql = `SELECT r.*, w.report_173_category, w.report_173_status, w.front_desk_status, w.front_desk_date,
      w.prosecution_status, w.prosecution_date, w.final_road_status, w.final_road_date,
      (SELECT group_concat(a.accused_name, ', ') FROM fir_accused a WHERE a.fir_id = r.id) AS accused_names
    FROM fir_records r LEFT JOIN fir_workflow w ON w.fir_id = r.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY r.id DESC LIMIT 500`;
  return query(sql, params);
}

export async function dashboardCounts() {
  const one = async (sql) => Number((await query(sql))[0]?.n ?? 0);
  return {
    totalFir: await one('SELECT COUNT(*) AS n FROM fir_records'),
    totalMisaal: await one('SELECT COUNT(*) AS n FROM misaal_records'),
    under: await one("SELECT COUNT(*) AS n FROM fir_records WHERE investigation_status = 'under_process'"),
    completed: await one("SELECT COUNT(*) AS n FROM fir_records WHERE investigation_status = 'completed'"),
    pendingRoads: await one("SELECT COUNT(*) AS n FROM fir_workflow WHERE final_road_status = 'pending'"),
    prosecutionFiles: await one('SELECT COUNT(*) AS n FROM misaal_movements WHERE prosecution_status = 1'),
  };
}

export { run, persistWeb };
