import test from 'node:test';
import assert from 'node:assert/strict';
import { ANY_DATE, expandDate, longDate } from '../src/utils/dates.js';
import { maskDate } from '../src/utils/format.js';
import { cnicProblem, courtWarnings, firWarnings, formatCnic, formatTime, phoneProblem, timeProblem } from '../src/utils/checks.js';

const NOW = '2026-12-29';
const past = (s) => { const r = expandDate(s, NOW, NOW); return r.ok ? r.iso : r.reason; };
const any = (s) => { const r = expandDate(s, ANY_DATE, NOW); return r.ok ? r.iso : r.reason; };
const type = (s) => [...s].reduce((v, c) => maskDate(v + c, v), '');

test('short dates', () => {
  for (const [a, b] of [['5', '2026-12-05'], ['31', '2026-11-31'], ['5-1', '2026-01-05'], ['0501', '2026-01-05'], ['5-1-26', '2026-01-05'], ['050126', '2026-01-05'], ['05-01-2026', '2026-01-05'], ['30-12', '2025-12-30']]) {
    if (a === '31') assert.equal(past(a), 'future'); else assert.equal(past(a), b, a);
  }
  assert.equal(any('5-1'), '2027-01-05'); assert.equal(any('2'), '2027-01-02');
  assert.equal(past('30-2-2026'), 'invalid'); assert.equal(past('1-1-2030'), 'future'); assert.equal(past('45'), 'invalid'); assert.equal(past('5-13'), 'invalid'); assert.equal(past('123'), 'format'); assert.equal(past('5-1-202'), 'format');
  assert.equal(longDate('2026-12-29'), 'Tuesday, 29 December 2026');
});
test('typing', () => {
  assert.equal(type('29122026'), '29-12-2026'); assert.equal(type('5-1-2026'), '05-01-2026'); assert.equal(type('5/1/26'), '05-01-26'); assert.equal(type('5 1 26'), '05-01-26'); assert.equal(type('۲۹۱۲۲۰۲۶'), '29-12-2026'); assert.equal(type('29-12-2026'), '29-12-2026');
  assert.equal(maskDate('05-01', '05-01-'), '05-01'); assert.equal(maskDate('05', '05-0'), '05'); assert.equal(maskDate('29-12-20269', '29-12-2026'), '29-12-2026'); assert.equal(maskDate('29/12/2026'), '29-12-2026');
});
test('numbers and times', () => {
  assert.equal(formatCnic('0000000000000'), '00000-0000000-0'); assert.equal(cnicProblem('12345'), 'chkCnic'); assert.equal(cnicProblem(''), null); assert.equal(cnicProblem('۰۰۰۰۰۰۰۰۰۰۰۰۰'), null);
  for (const p of ['03000000000', '0300-0000000', '+923000000000', '042-00000000', '03000000000, 03110000000', '', null]) assert.equal(phoneProblem(p), null, p);
  for (const p of ['0300000', '030000000001', 'abc']) assert.equal(phoneProblem(p), 'chkPhone', p);
  assert.equal(formatTime('930'), '09:30'); assert.equal(formatTime('9.30 pm'), '09:30 PM'); assert.equal(formatTime('09:30 AM'), '09:30 AM'); assert.equal(formatTime('رات'), 'رات');
  assert.equal(timeProblem('25:00'), 'chkTime'); assert.equal(timeProblem('13:30 PM'), 'chkTime'); assert.equal(timeProblem('21:30'), null); assert.equal(timeProblem('رات'), null); assert.equal(timeProblem(''), null);
});
test('record checks', () => {
  const good = { fir_number: '12/26', fir_date: '2026-05-02', occurrence_date: '2026-05-01', complainant_name: 'A', accused: [{ accused_name: 'B', father_name: 'C' }, { accused_name: 'B', father_name: 'D' }], workflow: { report_173_date: '2026-05-10', remarks: '' } };
  assert.deepEqual(firWarnings(good), []); assert.deepEqual(firWarnings({ fir_number: '5' }), []);
  const bad = { ...good, fir_number: '12/25', occurrence_date: '2026-05-03', complainant_cnic: '12', accused: [{ accused_name: 'B' }, { accused_name: 'b ' }, { accused_name: 'A' }, { father_name: 'X' }], workflow: { report_173_date: '2026-04-01' } };
  assert.deepEqual(firWarnings(bad).map((x) => x.msg).sort(), ['chkBeforeFir', 'chkBoth', 'chkCnic', 'chkFirYear', 'chkNoName', 'chkOccurrence', 'chkSameAccused']);
  const person = { accused_name: 'B', entries: [{ id: 1, type: 'physical', order_date: '2026-05-04', duration_days: 10 }] };
  assert.deepEqual(courtWarnings({ type: 'physical', order_date: '2026-05-04', duration_days: '6' }, [person], '2026-05-05').map((x) => x.msg), ['chkOrderBeforeFir', 'chkSameOrder', 'chkPhysical15']);
  assert.deepEqual(courtWarnings({ type: 'physical', order_date: '2026-05-04', duration_days: '15' }, [person], '', 1), []);
});
