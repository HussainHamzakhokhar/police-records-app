// Runs the app's real data code against a real SQLite database in memory.
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
export const sqlite = { db: null };
globalThis.__sqlite = sqlite;
const fakeDatabase = `
  const S = globalThis.__sqlite;
  export const nowIso = () => new Date().toISOString();
  export const persistWeb = async () => {};
  export const query = async (sql, p = []) => S.db.prepare(sql).all(...p).map((r) => ({ ...r }));
  export const run = async (sql, p = []) => { const r = S.db.prepare(sql).run(...p); return { changes: { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) } }; };
  export async function transaction(fn) {
    S.db.exec('BEGIN');
    try { const out = await fn({ run, query }); S.db.exec('COMMIT'); return out; } catch (e) { S.db.exec('ROLLBACK'); throw e; }
  }`;
export async function loadApp() {
  const entry = ['schema', 'firRepo', 'misaalRepo', 'courtRepo', 'usersRepo', 'settingsRepo', 'audit', 'session'].map((m) => `export * as ${m} from './src/db/${m}';`).join('\n');
  const out = await build({
    stdin: { contents: entry, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'db', setup(b) { b.onLoad({ filter: /src\/db\/database\.js$/ }, () => ({ contents: fakeDatabase })); } }],
  });
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'pr-')), 'app.mjs');
  writeFileSync(file, out.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}
export function openAt(schema, version = Infinity) {
  sqlite.db = new DatabaseSync(':memory:');
  sqlite.db.exec('PRAGMA foreign_keys = ON');
  upgrade(schema, version);
}
export function upgrade(schema, to = Infinity) {
  const now = sqlite.db.prepare('PRAGMA user_version').get().user_version;
  for (const m of schema.MIGRATIONS) if (m.version > now && m.version <= to) { for (const s of m.statements) sqlite.db.exec(s); sqlite.db.exec(`PRAGMA user_version = ${m.version}`); }
}
