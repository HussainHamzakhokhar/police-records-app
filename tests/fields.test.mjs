// All names, numbers and events here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFields, cleanSections, findDate, findTime, normalize } from '../src/ocr/fields.js';

const today = '2026-12-29';
const story = 'بخدمت جناب SHO صاحب تھانہ نمونہ نگر۔ گزارش ہے کہ سائل محلہ نمونہ کا رہائشی ہے۔ مورخہ 05.11.2026 کو سائل کو شبہ ہے کہ ملزم بلال احمد ولد رشید احمد سکنہ محلہ نمونہ نے موٹر سائیکل چوری کی ہے۔ ملزم کو موقع پر دیکھا تھا۔ تفتیش عمران حیدر SI/T-101 کے سپرد کی گئی۔';
const cell = (row, text) => ({ kind: 'cell', role: 'value', row, text, conf: 90 });
const want = {
  fir_number: '123/26', police_station: 'نمونہ نگر', district: 'نمونہ آباد', occurrence_date: '2026-11-05', occurrence_time: '09:30 AM',
  fir_date: '2026-11-05', fir_time: '11:15 AM', complainant_name: 'احمد کریم', complainant_father_name: 'نوید کریم',
  complainant_address: 'مکان نمبر 12 گلی نمبر 3 محلہ نمونہ تحصیل نمونہ آباد', complainant_phone: '03000000000', complainant_cnic: '00000-0000000-0',
  dafa_muqadma: '379 PPC', occurrence_place: 'بازار نمونہ نگر بفاصلہ 2 کلومیٹر جانب شمال', police_officials: 'فہد انور — HC — C/999',
  io_details: 'عمران حیدر SI/T-101', incident_description: story,
};
const check = (r) => {
  for (const [k, v] of Object.entries(want)) assert.equal(r.fields[k]?.value, v, k);
  assert.equal(r.accused.length, 1);
  assert.equal(r.accused[0].accused_name.value, 'بلال احمد');
  assert.equal(r.accused[0].father_name.value, 'رشید احمد');
  assert.equal(r.accused[0].accused_name.how, 'guess');
};
const header = 'سیریل نمبر: TST-CNR-000001\nنمبر: 123/26 تھانہ: نمونہ نگر ضلع: نمونہ آباد تاریخ و وقت وقوعہ: 05-11-2026 09:30 AM';
const footer = 'دستخط: فہد انور عہدہ: HC بیلٹ نمبر: C/999';
const v = { 1: '05-11-2026 11:15 AM', 2: 'احمد کریم ولد نوید کریم، پتہ: مکان نمبر 12 گلی نمبر 3 محلہ نمونہ تحصیل نمونہ آباد\nشناختی کارڈ: 00000-0000000-0 فون نمبر: 03000000000', 3: 'جرم: 379 ت پ', 4: 'بازار نمونہ نگر بفاصلہ 2 کلومیٹر جانب شمال', 5: 'حسب آمد درخواست بلا توقف' };

test('form 24-5 from table cells', () => {
  const blocks = [{ kind: 'header', text: header, conf: 90 }, ...Object.entries(v).map(([r, t]) => cell(+r, t)), { kind: 'footer', text: footer, conf: 90 }, { kind: 'story', text: story, conf: 90 }];
  check(extractFields({ lines: blocks.map((b) => ({ text: b.text, conf: b.conf })), blocks }, { today }));
});
test('form 24-5 from cells with Urdu digits', () => {
  const ur = (s) => s.replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[c]);
  const blocks = [{ kind: 'header', text: ur(header), conf: 90 }, ...Object.entries(v).map(([r, t]) => cell(+r, ur(t)))];
  const r = extractFields({ lines: blocks, blocks }, { today });
  for (const k of ['fir_number', 'fir_date', 'complainant_phone', 'complainant_cnic', 'dafa_muqadma']) assert.equal(r.fields[k]?.value, want[k], k);
});
test('form 24-5 from plain text', () => {
  const text = ['ابتدائی اطلاعی رپورٹ نسبت جرم قابل دست اندازی پولیس رپورٹ شدہ زیر دفعہ 154 مجموعہ ضابطہ فوجداری', header,
    `1 تاریخ وقت رپورٹ ${v[1]}`, `2 نام و سکونت اطلاع دہندہ مستغیث ${v[2]}`, `3 مختصر کیفیت جرم (معہ دفعہ) و مال اگر کچھ کھو گیا ہے ${v[3]}`,
    `4 جائے وقوعہ و فاصلہ تھانہ سے اور سمت ${v[4]}`, '5 کاروائی متعلقہ تفتیش اگر اطلاع درج کرنے میں کچھ توقف ہوا', footer, '(ابتدائی اطلاع نیچے درج کریں)', story].join('\n');
  check(extractFields({ lines: text.split('\n').map((t) => ({ text: t, conf: 90 })) }, { today }));
});
test('English label document, two accused', () => {
  const text = `FIR No: 45/2026    Police Station: Model Town\nDate: 03-05-2026\nUnder Section: 302, 324, 34 PPC\nComplainant: Ali Raza S/o Karim Bux\nAddress: Street 1\nPhone: 0300-0000000\nAccused: Imran S/o Yousaf\nAddress: Street 2\nAccused: Kashif`;
  const r = extractFields({ lines: text.split('\n').map((t) => ({ text: t, conf: 95 })) }, { today });
  assert.equal(r.fields.fir_number.value, '45/2026');
  assert.equal(r.fields.police_station.value, 'Model Town');
  assert.equal(r.fields.fir_date.value, '2026-05-03');
  assert.equal(r.fields.dafa_muqadma.value, '302, 324, 34 PPC');
  assert.equal(r.fields.complainant_father_name.value, 'Karim Bux');
  assert.equal(r.fields.complainant_phone.value, '03000000000');
  assert.deepEqual(r.accused.map((a) => a.accused_name.value), ['Imran', 'Kashif']);
  assert.equal(r.accused[0].address.value, 'Street 2');
});
test('Misaal document', () => {
  const r = extractFields({ lines: ['Misaal No: 12/2026', 'Muqadma No: 45/2026', 'Date: 01-02-2026', 'Subject: Test'].map((t) => ({ text: t, conf: 90 })) }, { kind: 'misaal', today });
  assert.deepEqual([r.fields.misaal_number.value, r.fields.muqadma_number.value, r.fields.record_date.value, r.fields.subject.value], ['12/2026', '45/2026', '2026-02-01', 'Test']);
});
test('dates, times, sections', () => {
  assert.equal(findDate('30-12-2026', today).status, 'future');
  assert.equal(findDate('31-02-2026', today).status, 'invalid');
  assert.equal(findTime('25:10'), '');
  assert.equal(cleanSections('302/34 ت پ'), '302/34 PPC');
  assert.equal(cleanSections('9(c) CNSA'), '9(c) CNSA');
  assert.equal(normalize('۱۲٣'), '123');
});
