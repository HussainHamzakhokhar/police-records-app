import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, openAt, upgrade, sqlite } from './helpers.mjs';

const app = await loadApp();
const { firRepo, misaalRepo, courtRepo, usersRepo, settingsRepo, audit, session, schema } = app;
const code = (c) => (e) => e.code === c;
const iso = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const newFir = (no, names = ['Accused A', 'Accused B']) => ({ ...firRepo.emptyFir(), fir_number: no, police_station: 'PS', accused: names.map((n) => ({ accused_name: n, father_name: 'F', address: '', phone: '' })) });
const order = (type, d, extra = {}) => ({ ...courtRepo.emptyProceeding(type), order_date: iso(d), court_name: 'Court', judge_name: 'Judge', ...extra });
const all = (sql) => sqlite.db.prepare(sql).all();

beforeEach(() => { openAt(schema); session.setCurrentUser({ id: 1, name: 'Boss', role: 'admin' }); });

for (const from of [1, 2, 3]) test(`records made by database version ${from} survive the upgrade`, async () => {
  openAt(schema, from);
  sqlite.db.exec(`INSERT INTO fir_records (id, fir_number, complainant_name, fir_date, created_at, updated_at) VALUES (7, '5/2025', 'مدعی', '2025-02-03', 'x', 'x');
    INSERT INTO fir_accused (id, fir_id, accused_name) VALUES (40, 7, 'ملزم ایک'), (41, 7, 'ملزم دو');
    INSERT INTO fir_workflow (fir_id, police_remand_status, police_remand_date) VALUES (7, 'taken', '2025-02-04');
    INSERT INTO misaal_records (id, misaal_number, muqadma_number, created_at, updated_at) VALUES (3, 'M1', '5/2025', 'x', 'x');
    INSERT INTO app_settings (key, value) VALUES ('last', '1');`);
  const tables = ['fir_records', 'fir_accused', 'fir_workflow', 'misaal_records', 'app_settings'];
  const before = tables.map((t) => all(`SELECT * FROM ${t}`));
  upgrade(schema);
  tables.forEach((t, i) => { const now = all(`SELECT * FROM ${t}`); assert.equal(now.length, before[i].length); before[i].forEach((r, n) => { for (const k of Object.keys(r)) assert.equal(now[n][k], r[k]); }); });
  assert.equal(sqlite.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const f = await firRepo.getFir(7);
  await firRepo.saveFir({ ...firRepo.firToForm(f), district: 'New' }, 7);
  assert.deepEqual((await firRepo.getFir(7)).accused.map((a) => a.id), [40, 41]);
  assert.equal((await firRepo.getFir(7)).workflow.police_remand_date, '2025-02-04');
  assert.equal((await misaalRepo.getMisaal(3)).fir.id, 7);
});

test('two accused in one FIR have separate court histories', async () => {
  const id = await firRepo.saveFir(newFir('1/2026'));
  const [a, b] = (await firRepo.getFir(id)).accused;
  await courtRepo.addProceedings('fir', [a.id, b.id], order('physical', -10, { duration_days: '4', start_date: iso(-10), end_date: iso(-6), next_date: iso(-6) }));
  await courtRepo.addProceedings('fir', [a.id], order('judicial', -6, { next_date: iso(3) }));
  await courtRepo.addProceedings('fir', [b.id], order('discharge', -6, { order_details: 'no evidence' }));
  let court = (await firRepo.getFir(id)).court;
  assert.deepEqual(court.map((c) => [c.status, c.dueState, c.entries.length]), [['judicial', 'soon', 2], ['discharged', null, 2]]);
  await courtRepo.addProceedings('fir', [a.id], order('physical', -1, { end_date: iso(-1), next_date: iso(-1) })); // back to physical, production missed
  court = (await firRepo.getFir(id)).court;
  assert.deepEqual([court[0].status, court[0].dueState], ['physical', 'overdue']);
  assert.deepEqual(court[0].entries.map((e) => e.type), ['physical', 'judicial', 'physical']);
  await courtRepo.addProceedings('fir', [a.id], order('hearing', 0, { next_date: iso(30) }));
  assert.deepEqual([(await firRepo.getFir(id)).court[0].status, (await firRepo.getFir(id)).court[0].dueState], ['physical', 'later']);
  assert.equal((await firRepo.getFir(id)).investigation_status, null); // discharge does not close the case
});

test('court entries survive editing the FIR and block removing that accused', async () => {
  const id = await firRepo.saveFir(newFir('2/2026'));
  const fir = await firRepo.getFir(id);
  await courtRepo.addProceedings('fir', [fir.accused[0].id], order('judicial', -1));
  const form = firRepo.firToForm(fir); form.accused[0].accused_name = 'Renamed'; form.district = 'D';
  await firRepo.saveFir(form, id);
  assert.equal((await firRepo.getFir(id)).court[0].entries.length, 1);
  await assert.rejects(firRepo.saveFir({ ...form, district: 'LOST', accused: [form.accused[1]] }, id), code('accusedHasHistory'));
  assert.equal((await firRepo.getFir(id)).district, 'D'); // nothing half saved
  await firRepo.saveFir({ ...form, accused: [form.accused[0]] }, id); // one without history can go
});

test('corrections and cancellations keep the old values', async () => {
  const id = await firRepo.saveFir(newFir('3/2026', ['A']));
  const [a] = (await firRepo.getFir(id)).accused;
  const [p] = await courtRepo.addProceedings('fir', [a.id], order('judicial', -3, { judge_name: 'First' }), { name: 'o.jpg', mime: 'image/jpeg', data: 'QUJD' });
  await courtRepo.updateProceeding(p, order('judicial', -3, { judge_name: 'Second' }));
  assert.deepEqual((await audit.historyOf('court', p))[0].details, { judge_name: ['First', 'Second'] });
  const e = (await firRepo.getFir(id)).court[0].entries[0];
  assert.equal((await courtRepo.getAttachment(e.attachments[0].id)).data, 'QUJD');
  await assert.rejects(courtRepo.cancelProceeding(p, ' '), code('courtNeedReason'));
  await courtRepo.cancelProceeding(p, 'typed twice');
  const c = (await firRepo.getFir(id)).court[0];
  assert.deepEqual([c.status, c.entries.length, c.entries[0].cancel_reason], ['none', 1, 'typed twice']);
  await assert.rejects(courtRepo.updateProceeding(p, order('judicial', -3)), code('courtCancelled'));
});

test('wrong court entries are refused', async () => {
  const add = (p, ids = [1]) => courtRepo.addProceedings('fir', ids, p);
  await assert.rejects(add({ ...order('judicial', 0), order_date: '' }), code('courtNeedDate'));
  await assert.rejects(add(order('judicial', 2)), (e) => e.name === 'DateValidationError' && e.reason === 'future');
  await assert.rejects(add(order('physical', 0, { start_date: iso(0), end_date: iso(-2) })), code('courtEndBeforeStart'));
  await assert.rejects(add(order('hearing', 0, { next_date: iso(-1) })), code('courtNextBeforeOrder'));
  await assert.rejects(add(order('physical', 0, { duration_days: '-3' })), code('courtBadDuration'));
  await assert.rejects(add(order('judicial', 0), []), code('courtNeedAccused'));
  await assert.rejects(add(order('judicial', 0), [999]), /FOREIGN KEY/);
  assert.equal(all('SELECT * FROM court_proceedings').length, 0);
});

test('Misaal: uses the FIR history when it matches, its own people when not', async () => {
  const id = await firRepo.saveFir(newFir('4/2026', ['A']));
  const [a] = (await firRepo.getFir(id)).accused;
  await courtRepo.addProceedings('fir', [a.id], order('judicial', -1));
  const m1 = await misaalRepo.saveMisaal({ ...misaalRepo.emptyMisaal(), misaal_number: 'M1', muqadma_number: '4/2026', police_station: 'PS' });
  assert.equal((await misaalRepo.getMisaal(m1)).firCourt[0].status, 'judicial');
  const m2 = await misaalRepo.saveMisaal({ ...misaalRepo.emptyMisaal(), misaal_number: 'M2', muqadma_number: '99/2020' });
  const person = await courtRepo.addMisaalAccused(m2, 'Someone', 'Father');
  await courtRepo.addProceedings('misaal', [person], order('physical', -1, { next_date: iso(2) }));
  const r = await misaalRepo.getMisaal(m2);
  assert.deepEqual([r.fir, r.court[0].status], [null, 'physical']);
  const everyone = await courtRepo.allAccused();
  assert.deepEqual(everyone.map((p) => [p.owner, p.status]).sort(), [['fir', 'judicial'], ['misaal', 'physical']]);
  assert.equal((await courtRepo.proceedingsBetween({ type: 'physical' })).length, 1);
  await misaalRepo.deleteMisaal(m2);
  assert.equal(all('SELECT * FROM misaal_accused').length, 0);
  await firRepo.deleteFir(id);
  assert.equal(all('SELECT * FROM court_proceedings').length, 0);
});

test('accounts: first Admin needs the old PIN, users cannot do Admin work', async () => {
  session.setCurrentUser(null);
  await settingsRepo.setPin('4321');
  await assert.rejects(usersRepo.createFirstAdmin('Boss', '1111', '0000'), code('wrongPin'));
  const boss = await usersRepo.createFirstAdmin('Boss', '1111', '4321');
  assert.equal(boss.role, 'admin');
  await assert.rejects(usersRepo.createFirstAdmin('Thief', '1111', ''), code('userExists'));
  const u = await usersRepo.addUser('Clerk', 'user', '2222');
  await assert.rejects(usersRepo.addUser('clerk', 'user', '2222'), code('userExists'));
  await assert.rejects(usersRepo.setActive(boss.id, false), code('userSelf'));
  const id = await firRepo.saveFir(newFir('6/2026', ['A']));
  assert.equal((await usersRepo.signIn(u.id, '2222')).ok, true);
  const [a] = (await firRepo.getFir(id)).accused;
  const [p] = await courtRepo.addProceedings('fir', [a.id], order('judicial', 0)); // allowed
  for (const f of [() => firRepo.deleteFir(id), () => courtRepo.cancelProceeding(p, 'x'), () => usersRepo.addUser('X', 'admin', '1234'), () => usersRepo.setCaptureMode('all'), () => usersRepo.resetPin(boss.id, '9999'), () => audit.recentAudit(), () => settingsRepo.removeDemoRecords()]) await assert.rejects(f(), code('notAdmin'));
  assert.equal((await audit.historyOf('court', p))[0].user_name, 'Clerk');
  usersRepo.signOut();
  await assert.rejects(firRepo.saveFir(newFir('7/2026')), code('notSignedIn'));
  assert.ok(!JSON.stringify(all('SELECT * FROM users')).includes('2222'));
});

test('five wrong PINs force a wait; a disabled account cannot sign in', async () => {
  const u = await usersRepo.addUser('Clerk', 'user', '2222');
  let r;
  for (let i = 0; i < 5; i++) r = await usersRepo.signIn(u.id, '0000');
  assert.ok(r.waitMs > 0);
  assert.equal((await usersRepo.signIn(u.id, '2222')).ok, false);
  await usersRepo.resetPin(u.id, '3333');
  session.setCurrentUser({ id: 99, name: 'Boss', role: 'admin' });
  assert.equal((await usersRepo.signIn(u.id, '3333')).ok, true);
  session.setCurrentUser({ id: 99, name: 'Boss', role: 'admin' });
  await usersRepo.setActive(u.id, false);
  assert.equal((await usersRepo.signIn(u.id, '3333')).ok, false);
});

test('screen capture is blocked by default', async () => {
  const { captureAllowed, captureMode, setCaptureMode } = usersRepo;
  const admin = { role: 'admin' }, user = { role: 'user' };
  assert.equal(await captureMode(), 'off');
  assert.deepEqual([captureAllowed('off', admin), captureAllowed('admin', admin), captureAllowed('admin', user), captureAllowed('all', user), captureAllowed('all', null)], [false, true, false, true, false]);
  await setCaptureMode('admin');
  assert.equal(await captureMode(), 'admin');
});

test('demo records can be removed after court entries were added to them', async () => {
  await settingsRepo.addDemoRecords();
  const [a] = await courtRepo.allAccused();
  await courtRepo.addProceedings('fir', [a.id], order('judicial', 0));
  await settingsRepo.removeDemoRecords();
  assert.equal(all('SELECT * FROM fir_records').length + all('SELECT * FROM court_proceedings').length, 0);
});

test('judicial records typed in the FIR form are stored with the FIR, for the right accused', async () => {
  const f = newFir('70/2026', ['A', '', 'C']); f.accused[1] = { accused_name: '', father_name: '', address: '', phone: '' }; // an empty card in between
  const photo = (n) => ({ name: `PDF ${n}/2`, mime: 'image/jpeg', data: 'QUJD' });
  const id = await firRepo.saveFir({ ...f, judicial: [
    { accused: [0, 2], p: order('physical', -9, { duration_days: '4', start_date: iso(-9), end_date: iso(-5), next_date: iso(-5) }), files: [photo(1), photo(2)] },
    { accused: [0], p: order('judicial', -5, { duration_days: '14', next_date: iso(5) }), files: [] },
    { accused: [2], p: order('discharge', -5, { order_details: 'released' }), files: [] },
  ] });
  let [a, c] = (await firRepo.getFir(id)).court;
  assert.deepEqual([a.accused_name, a.entries.map((e) => e.type), a.status, a.due], ['A', ['physical', 'judicial'], 'judicial', iso(5)]);
  assert.deepEqual([c.accused_name, c.entries.map((e) => e.type), c.status, c.due], ['C', ['physical', 'discharge'], 'discharged', null]);
  assert.equal(a.entries[0].attachments.length, 2);
  // editing the FIR later adds to the history and changes nothing that is there
  const form = firRepo.firToForm(await firRepo.getFir(id));
  await firRepo.saveFir({ ...form, accused: [...form.accused, { accused_name: 'D', father_name: '', address: '', phone: '' }], judicial: [{ accused: [2], p: order('judicial', -1), files: [] }] }, id);
  const court = (await firRepo.getFir(id)).court;
  assert.deepEqual(court.map((x) => x.entries.length), [2, 2, 1]);
  assert.equal((await firRepo.getFir(id)).investigation_status, null); // a discharge does not close the FIR
});
test('a wrong judicial entry stops the whole FIR from being saved', async () => {
  await assert.rejects(firRepo.saveFir({ ...newFir('71/2026'), judicial: [{ accused: [0], p: { ...order('judicial', -1), order_date: '' }, files: [] }] }), code('courtNeedDate'));
  await assert.rejects(firRepo.saveFir({ ...newFir('71/2026'), judicial: [{ accused: [9], p: order('judicial', -1), files: [] }] }), code('courtNeedAccused'));
  assert.equal(all("SELECT * FROM fir_records WHERE fir_number = '71/2026'").length, 0);
});
