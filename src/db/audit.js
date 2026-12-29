// The change history: who did what and when. Entries are only ever added.
import { query, transaction, nowIso } from './database';
import { currentUser, requireAdmin } from './session';

const same = (a, b) => (a ?? '') === (b ?? '') || String(a ?? '') === String(b ?? '');
// { field: [old, new] } for everything that changed
export function changes(before = {}, after = {}) {
  return Object.fromEntries(Object.keys(after).filter((k) => !same(before?.[k], after[k])).map((k) => [k, [before?.[k] ?? null, after[k] ?? null]]));
}
export async function audit(tx, action, entity, entityId, details = {}) {
  if (action === 'edit' && !Object.keys(details).length) return;
  await tx.run('INSERT INTO audit_log (at, user_name, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    [nowIso(), currentUser()?.name ?? null, action, entity, entityId ?? null, JSON.stringify(details)]);
}
const read = (r) => ({ ...r, details: JSON.parse(r.details || '{}') });
export async function historyOf(entity, id) {
  return (await query('SELECT * FROM audit_log WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT 200', [entity, id])).map(read);
}
export async function recentAudit(limit = 200) {
  requireAdmin();
  return (await query('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', [limit])).map(read);
}
// CSV exports and backups leave the app, so each one is recorded.
export async function logExport(what, rows) {
  requireAdmin();
  await transaction((tx) => audit(tx, 'export', 'data', null, { what, rows }));
}
