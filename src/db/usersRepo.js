// Accounts on this phone. Each person has their own PIN; an Admin manages accounts and protected actions.
import { query, run, persistWeb, transaction, nowIso } from './database';
import { audit } from './audit';
import { requireAdmin, requireUser, setCurrentUser } from './session';
import { getSetting, setSetting, hasPin, checkPin, removePin, hashPin, sameHash, waitAfter } from './settingsRepo';

const fail = (code) => { throw Object.assign(new Error(code), { code }); };
export const goodPin = (pin) => /^\d{4,8}$/.test(pin);

export async function needsSetup() {
  return !(await query("SELECT 1 AS x FROM users WHERE role = 'admin' AND active = 1 LIMIT 1")).length;
}
export const listActive = () => query('SELECT id, name, role FROM users WHERE active = 1 ORDER BY role, name');
export async function listUsers() { requireAdmin(); return query('SELECT id, name, role, active, created_at FROM users ORDER BY active DESC, role, name'); }

async function insert(tx, name, role, pin) {
  const n = String(name || '').trim();
  if (!n) fail('userNeedName');
  if (!goodPin(pin)) fail('pinShort');
  if ((await tx.query('SELECT 1 AS x FROM users WHERE name = ? COLLATE NOCASE', [n])).length) fail('userExists');
  const { salt, hash } = await hashPin(pin);
  const r = await tx.run('INSERT INTO users (name, role, pin_salt, pin_hash, created_at) VALUES (?, ?, ?, ?, ?)', [n, role, salt, hash, nowIso()]);
  return { id: r.changes.lastId, name: n, role };
}
// First start of version 2. If the app already had a PIN, only someone who knows it can become the Admin.
export async function createFirstAdmin(name, pin, oldPin) {
  if (!(await needsSetup())) fail('userExists');
  if (await hasPin()) {
    const r = await checkPin(oldPin || '');
    if (!r.ok) throw Object.assign(new Error('wrongPin'), { code: 'wrongPin', waitMs: r.waitMs });
  }
  const user = await transaction(async (tx) => { const u = await insert(tx, name, 'admin', pin); setCurrentUser(u); await audit(tx, 'create', 'user', u.id, { name: u.name, role: 'admin' }); return u; });
  await removePin(); // replaced by the personal PINs
  return user;
}
export async function addUser(name, role, pin) {
  requireAdmin();
  return transaction(async (tx) => { const u = await insert(tx, name, role === 'admin' ? 'admin' : 'user', pin); await audit(tx, 'create', 'user', u.id, { name: u.name, role: u.role }); return u; });
}
export async function signIn(id, pin) {
  const [u] = await query('SELECT * FROM users WHERE id = ? AND active = 1', [id]);
  if (!u) return { ok: false, waitMs: 0 };
  const wait = u.lock_until - Date.now();
  if (wait > 0) return { ok: false, waitMs: wait };
  if (sameHash((await hashPin(pin, u.pin_salt)).hash, u.pin_hash)) {
    await run('UPDATE users SET fail_count = 0, lock_until = 0 WHERE id = ?', [id]);
    const user = { id: u.id, name: u.name, role: u.role };
    setCurrentUser(user);
    await persistWeb();
    return { ok: true, user };
  }
  const waitMs = waitAfter(u.fail_count + 1);
  await run('UPDATE users SET fail_count = ?, lock_until = ? WHERE id = ?', [u.fail_count + 1, waitMs ? Date.now() + waitMs : 0, id]);
  await persistWeb();
  return { ok: false, waitMs };
}
export const signOut = () => setCurrentUser(null);

async function setPinOf(tx, id, pin) {
  if (!goodPin(pin)) fail('pinShort');
  const { salt, hash } = await hashPin(pin);
  await tx.run('UPDATE users SET pin_salt = ?, pin_hash = ?, fail_count = 0, lock_until = 0 WHERE id = ?', [salt, hash, id]);
  await audit(tx, 'pin', 'user', id, {});
}
export async function changeOwnPin(current, next) {
  const me = requireUser();
  const r = await signIn(me.id, current);
  if (!r.ok) throw Object.assign(new Error('wrongPin'), { code: 'wrongPin', waitMs: r.waitMs });
  await transaction((tx) => setPinOf(tx, me.id, next));
}
export async function resetPin(id, pin) { requireAdmin(); await transaction((tx) => setPinOf(tx, id, pin)); }
export async function setActive(id, active) {
  const me = requireAdmin();
  if (!active && id === me.id) fail('userSelf');
  await transaction(async (tx) => {
    await tx.run('UPDATE users SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
    await audit(tx, active ? 'enable' : 'disable', 'user', id, {});
  });
}

// ---------- screenshots and screen recording ----------
// 'off' (default) = blocked for everyone, 'admin' = allowed only while an Admin is signed in, 'all' = allowed for everyone
export const captureMode = async () => (await getSetting('screen_capture')) || 'off';
export async function setCaptureMode(mode) {
  requireAdmin();
  if (!['off', 'admin', 'all'].includes(mode)) fail('bad');
  await setSetting('screen_capture', mode);
  await transaction((tx) => audit(tx, 'edit', 'settings', null, { screen_capture: [null, mode] }));
}
export const captureAllowed = (mode, user) => !!user && (mode === 'all' || (mode === 'admin' && user.role === 'admin'));

// ---------- backup and restore ----------
export async function logBackup(action) { requireAdmin(); await transaction((tx) => audit(tx, action, 'data', null, {})); }
export async function ownAccount() { return (await query('SELECT * FROM users WHERE id = ?', [requireAdmin().id]))[0]; }
// A backup brings its own accounts (or none, if it is from version 1). The Admin who restored it is added
// or updated by name, so nobody is locked out, and an old app-wide PIN is no longer needed.
export async function keepAccount(u) {
  await transaction(async (tx) => {
    const [same] = await tx.query('SELECT id FROM users WHERE name = ? COLLATE NOCASE', [u.name]);
    if (same) await tx.run("UPDATE users SET role = 'admin', active = 1, pin_salt = ?, pin_hash = ?, fail_count = 0, lock_until = 0 WHERE id = ?", [u.pin_salt, u.pin_hash, same.id]);
    else await tx.run("INSERT INTO users (name, role, pin_salt, pin_hash, created_at) VALUES (?, 'admin', ?, ?, ?)", [u.name, u.pin_salt, u.pin_hash, u.created_at]);
    await audit(tx, 'restore', 'data', null, {});
  });
  await removePin();
}
