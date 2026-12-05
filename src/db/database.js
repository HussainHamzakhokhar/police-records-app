// Single SQLite connection for the whole app.
// On Android the file lives in the app's private storage:
//   /data/data/pk.policerecords.app/databases/police_recordsSQLite.db
// (the plugin appends "SQLite.db" to the database name "police_records").
// On a desktop browser (development only) jeep-sqlite stores it in IndexedDB.
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { MIGRATIONS } from './schema';

export const DB_NAME = 'police_records';
export const isNative = Capacitor.isNativePlatform();

const sqlite = new SQLiteConnection(CapacitorSQLite);
let db = null;
let opening = null;

async function initWeb() {
  const { defineCustomElements } = await import('jeep-sqlite/loader');
  await defineCustomElements(window);
  if (!document.querySelector('jeep-sqlite')) {
    const el = document.createElement('jeep-sqlite');
    el.setAttribute('autoSave', 'true');
    document.body.appendChild(el);
  }
  await customElements.whenDefined('jeep-sqlite');
  await sqlite.initWebStore();
}

let webReady = false;

async function openConnection() {
  if (!isNative && !webReady) {
    await initWeb();
    webReady = true;
  }
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  let conn;
  if (consistent && exists) conn = await sqlite.retrieveConnection(DB_NAME, false);
  else conn = await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  await conn.open();
  await conn.execute('PRAGMA foreign_keys = ON;', false);
  await migrate(conn);
  return conn;
}

// Versioned migrations: each runs exactly once, existing data is never dropped.
async function migrate(conn) {
  const res = await conn.query('PRAGMA user_version;');
  const current = Number(res.values?.[0]?.user_version ?? 0);
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    await conn.beginTransaction();
    try {
      for (const stmt of m.statements) await conn.execute(stmt, false);
      await conn.execute(`PRAGMA user_version = ${m.version};`, false);
      await conn.commitTransaction();
    } catch (e) {
      await conn.rollbackTransaction();
      throw e;
    }
  }
}

export async function getDb() {
  if (db) return db;
  if (!opening) {
    opening = openConnection()
      .then((c) => (db = c))
      .finally(() => (opening = null));
  }
  return opening;
}

// Used by backup/restore: the file must be closed before it is copied or replaced.
export async function closeDb() {
  if (!db) return;
  try {
    if (!isNative) await sqlite.saveToStore(DB_NAME);
    await db.close();
  } catch { /* already closed */ }
  try {
    await sqlite.closeConnection(DB_NAME, false);
  } catch { /* no connection */ }
  db = null;
}

export async function persistWeb() {
  if (!isNative) await sqlite.saveToStore(DB_NAME);
}

// ---------- small helpers (all parameterized — never string-concatenate values) ----------
export async function query(sql, params = []) {
  const conn = await getDb();
  const r = await conn.query(sql, params);
  return r.values || [];
}

export async function run(sql, params = []) {
  const conn = await getDb();
  return conn.run(sql, params, false);
}

// Runs fn inside BEGIN/COMMIT; any error rolls back everything.
export async function transaction(fn) {
  const conn = await getDb();
  await conn.beginTransaction();
  try {
    const out = await fn({
      run: (sql, params = []) => conn.run(sql, params, false),
      query: async (sql, params = []) => (await conn.query(sql, params)).values || [],
    });
    await conn.commitTransaction();
    await persistWeb();
    return out;
  } catch (e) {
    try { await conn.rollbackTransaction(); } catch { /* nothing to roll back */ }
    throw e;
  }
}

export const nowIso = () => new Date().toISOString();
