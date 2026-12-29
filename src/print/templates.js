// Printable record sheets (HTML) — printed through Android's print service,
// which also offers "Save as PDF". Works fully offline.
import { isoToDisplay, recNo, stamp } from '../utils/format';
import { makeLabels } from '../utils/labels';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const d = (v) => (v ? isoToDisplay(v) : '—');
const val = (v) => (v === null || v === undefined || v === '' ? '—' : esc(v));

// Runs inside the PDF page only (print has scripts turned off): stops rows being cut between pages.
const PDF_PAGE_SCRIPT = `<script>
(function () {
  var U = 1027;
  function run() {
    var els = [].slice.call(document.querySelectorAll('.head, h2, tr, .foot'));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.classList.contains('sp')) continue;
      var r = el.getBoundingClientRect(), t = r.top + window.scrollY, b = r.bottom + window.scrollY;
      if (el.tagName === 'H2') {            // keep a heading together with the first row under it
        var nx = el.nextElementSibling, first = nx && (nx.querySelector ? (nx.querySelector('tr') || nx) : nx);
        if (first) b = first.getBoundingClientRect().bottom + window.scrollY;
      }
      var page = Math.floor(t / U);
      if (b > (page + 1) * U + 0.5 && (b - t) < U) {
        var push = (page + 1) * U - t + 2;
        if (el.tagName === 'TR') {
          var sp = document.createElement('tr'); sp.className = 'sp';
          var td = document.createElement('td'); td.colSpan = 20; td.style.height = push + 'px'; sp.appendChild(td);
          el.parentNode.insertBefore(sp, el);
        } else { el.style.marginTop = (parseFloat(getComputedStyle(el).marginTop) + push) + 'px'; }
      }
    }
    window.__PDF_HEIGHT__ = Math.ceil(document.documentElement.scrollHeight);
    window.__PDF_READY__ = true;
  }
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { setTimeout(run, 50); });
})();
<\/script>`;

function shell(title, body, lang) {
  const rtl = lang === 'ur';
  return `<!doctype html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
@font-face { font-family: 'NastaliqPrint'; src: url('fonts/nastaliq.woff2') format('woff2'); }
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: ${rtl ? "'NastaliqPrint', " : ''}Arial, 'Noto Nastaliq Urdu', 'NastaliqPrint', sans-serif; color: #0b1f3a; font-size: 12.5px; margin: 0; line-height: ${rtl ? 2 : 1.45}; }
.head { border-bottom: 3px solid #0b1f3a; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; }
.head h1 { margin: 0; font-size: 20px; }
.head .meta { text-align: end; font-size: 11px; color: #334; }
h2 { background: #0b1f3a; color: #fff; font-size: 13px; padding: 4px 8px; margin: 14px 0 6px; border-radius: 3px; }
table { width: 100%; border-collapse: collapse; }
td, th { border: 1px solid #b9c6d8; padding: 5px 7px; vertical-align: top; text-align: start; }
th { background: #e8f1fb; width: 38%; font-weight: bold; }
.grid th { width: auto; }
.foot { margin-top: 26px; display: flex; justify-content: space-between; font-size: 11px; color: #445; }
.sign { margin-top: 40px; border-top: 1px solid #0b1f3a; width: 200px; text-align: center; padding-top: 4px; }
.app { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #5b6b82; font-weight: bold; }
.ids { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px 18px; }
.ids span { white-space: nowrap; }
.sp td { border: 0 !important; padding: 0 !important; }
.small td, .small th { font-size: 10px; padding: 3px 4px; overflow-wrap: anywhere; }
.story { border: 1px solid #b9c6d8; padding: 8px 10px; white-space: pre-wrap; font-family: 'NastaliqPrint', Arial, sans-serif; line-height: 2.1; }
</style></head><body>${body}${PDF_PAGE_SCRIPT}</body></html>`;
}

// The court history of each accused. Cancelled entries are left out of printed sheets.
function courtTables(people, t) {
  const withEntries = (people || []).filter((p) => p.entries.some((e) => !e.cancelled_at));
  if (!withEntries.length) return '';
  const head = ['orderDate', 'orderType', 'courtName', 'judgeName', 'duration', 'remandStartDate', 'remandEndDate', 'nextDate', 'orderDetails'];
  return `<h2>${esc(t('courtTitle'))}</h2>` + withEntries.map((p) => `<p><b>${val(p.accused_name)}</b> — ${esc(t(`st_${p.status}`))}</p>
    <table class="grid small"><tr>${head.map((k) => `<th>${esc(t(k).replace(/\s*\(.*\)/, ''))}</th>`).join('')}</tr>
    ${p.entries.filter((e) => !e.cancelled_at).map((e) => `<tr><td>${d(e.order_date)}</td><td>${esc(t(`type_${e.type}`))}</td><td>${val(e.court_name)}</td><td>${val(e.judge_name)}</td><td>${val(e.duration_days)}</td><td>${d(e.start_date)}</td><td>${d(e.end_date)}</td><td>${d(e.next_date)}</td><td>${val([e.order_details, e.remarks].filter(Boolean).join(' — '))}</td></tr>`).join('')}</table>`).join('');
}

// A report: { title, note, head: [labels], rows: [[cells]] }
export function listSheet({ title, note, head, rows: list }, t, lang) {
  const body = `<div class="head"><div><div class="app">${esc(t('appName'))}</div><h1>${esc(title)}</h1><div>${esc(note || '')}</div></div>
    <div class="meta">${stamp(new Date().toISOString())}<br>${esc(t('repRows'))}: ${list.length}</div></div>
    <table class="grid small"><tr><th>#</th>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>
    ${list.map((r, i) => `<tr><td>${i + 1}</td>${r.map((c) => `<td>${val(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length + 1}">—</td></tr>`}</table>`;
  return shell(title, body, lang);
}

function rows(pairs) {
  return `<table>${pairs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>`;
}

export function firSheet(fir, t, lang) {
  const L = makeLabels(t);
  const w = fir.workflow || {};
  const arrested = fir.arrest_status === 'arrested';
  const notArrested = fir.arrest_status === 'not_arrested';
  let body = `<div class="head"><div><div class="app">${esc(t('appName'))}</div><h1>${esc(t('firRecord'))}</h1>
    <div class="ids"><span>${esc(t('firNumber'))}: <b>${val(fir.fir_number)}</b></span><span>${esc(t('dafaMuqadma'))}: <b>${val(fir.dafa_muqadma)}</b></span><span>${esc(t('firDate'))}: <b>${d(fir.fir_date)}</b></span></div></div>
    <div class="meta">${esc(t('internalNo'))}: ${recNo('FIR', fir.id)}<br>${esc(t('updatedAt'))}: ${stamp(fir.updated_at)}</div></div>`;
  body += `<h2>${esc(t('firBasic'))}</h2>` + rows([
    [t('policeStation'), val(fir.police_station)],
    [t('district'), val(fir.district)],
    [t('firNumber'), val(fir.fir_number)],
    [t('dafaMuqadma'), val(fir.dafa_muqadma)],
    [t('firDate'), `${d(fir.fir_date)} ${esc(fir.fir_time || '')}`],
    [t('occurrenceDate'), `${d(fir.occurrence_date)} ${esc(fir.occurrence_time || '')}`],
    [t('occurrencePlace'), val(fir.occurrence_place)],
    [t('ioDetails'), val(fir.io_details)],
    [t('policeOfficials'), val(fir.police_officials)],
  ]);
  body += `<h2>${esc(t('complainant'))}</h2>` + rows([
    [t('complainantName'), val(fir.complainant_name)],
    [t('fatherName'), val(fir.complainant_father_name)],
    [t('address'), val(fir.complainant_address)],
    [t('contact'), val(fir.complainant_phone)],
    [t('cnic'), val(fir.complainant_cnic)],
  ]);
  if (fir.complainants?.length) {
    body += `<table class="grid" style="margin-top:6px"><tr><th>#</th><th>${esc(t('extraComplainant'))}</th><th>${esc(t('fatherName'))}</th><th>${esc(t('address'))}</th><th>${esc(t('contact'))}</th></tr>
    ${fir.complainants.map((c, i) => `<tr><td>${i + 2}</td><td>${val(c.name)}</td><td>${val(c.father_name)}</td><td>${val(c.address)}</td><td>${val(c.phone)}</td></tr>`).join('')}</table>`;
  }
  body += `<h2>${esc(t('accusedDetails'))}</h2><table class="grid"><tr><th>#</th><th>${esc(t('accusedName'))}</th><th>${esc(t('fatherName'))}</th><th>${esc(t('address'))}</th><th>${esc(t('contact'))}</th></tr>
    ${(fir.accused || []).map((a, i) => `<tr><td>${i + 1}</td><td>${val(a.accused_name)}</td><td>${val(a.father_name)}</td><td>${val(a.address)}</td><td>${val(a.phone)}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}</table>`;
  if (fir.incident_description) body += `<h2>${esc(t('incidentDescription'))}</h2><div class="story" dir="auto">${esc(fir.incident_description)}</div>`;
  body += courtTables(fir.court, t);
  const inv = [[t('invStatus'), val(L.inv(fir.investigation_status))]];
  if (fir.investigation_status === 'completed') inv.push([t('completionDate'), d(fir.completion_date)]);
  inv.push([t('arrestStatus'), val(L.arrest(fir.arrest_status))]);
  body += `<h2>${esc(t('invStatus'))}</h2>` + rows(inv);
  if (arrested && (w.police_remand_status || w.judicial_remand_status)) {
    body += `<h2>${esc(t('oldRemand'))}</h2>` + rows([
      [t('policeRemand'), val(L.remand(w.police_remand_status, 'police'))],
      [t('policeRemandDate'), d(w.police_remand_date)],
      [t('remandStart'), d(w.police_remand_start_date)],
      [t('remandEnd'), d(w.police_remand_end_date)],
      [t('judicialRemand'), val(L.remand(w.judicial_remand_status, 'judicial'))],
      [t('judicialRemandDate'), d(w.judicial_remand_date)],
    ]);
  }
  if (notArrested) {
    body += `<h2>${esc(t('arrestPending'))}</h2><table class="grid"><tr><th>${esc(t('stage'))}</th><th>${esc(t('done'))}</th><th>${esc(t('date'))}</th></tr>
      ${[['warrant', 'warrant_status', 'warrant_date'], ['ishtiharat', 'ishtiharat_status', 'ishtiharat_date'], ['s512', 'section_512_status', 'section_512_date'], ['munshi', 'munshi_status', 'munshi_date']]
        .map(([k, s, dt]) => `<tr><td>${esc(t(k))}</td><td>${esc(L.done(w[s]))}</td><td>${d(w[dt])}</td></tr>`).join('')}</table>`;
  }
  body += `<h2>${esc(t('report173'))}</h2>` + rows([
    [t('report173Short'), val(L.cat173(w.report_173_category))],
    [t('reportDate'), d(w.report_173_date)],
    [t('remarks'), val(w.report_173_remarks)],
  ]);
  body += `<h2>${esc(t('frontDesk'))} / ${esc(t('prosecution'))}</h2>` + rows([
    [t('frontDesk'), esc(L.done(w.front_desk_status))],
    [t('submissionDate'), d(w.front_desk_date)],
    [t('prosecution'), esc(L.done(w.prosecution_status))],
    [t('submissionDate'), d(w.prosecution_date)],
    [t('remarks'), val(w.prosecution_remarks)],
  ]);
  body += `<h2>${esc(t('finalRoad'))}</h2>` + rows([
    [t('finalRoad'), val(L.road(w.final_road_status))],
    [t('date'), d(w.final_road_date)],
    [t('remarks'), val(w.final_road_remarks)],
    [t('generalRemarks'), val(w.remarks)],
  ]);
  body += `<div class="foot"><div>${esc(t('appName'))} — ${stamp(new Date().toISOString())}</div><div class="sign">Signature / دستخط</div></div>`;
  return shell(`FIR ${fir.fir_number || fir.id}`, body, lang);
}

export function misaalSheet(m, t, lang) {
  const L = makeLabels(t);
  const mv = m.movements || {};
  let body = `<div class="head"><div><div class="app">${esc(t('appName'))}</div><h1>${esc(t('misaalRecord'))}</h1>
    <div class="ids"><span>${esc(t('misaalNumber'))}: <b>${val(m.misaal_number)}</b></span><span>${esc(t('muqadmaNumber'))}: <b>${val(m.muqadma_number)}</b></span></div></div>
    <div class="meta">${esc(t('internalNo'))}: ${recNo('MSL', m.id)}<br>${esc(t('updatedAt'))}: ${stamp(m.updated_at)}</div></div>`;
  body += `<h2>${esc(t('misaalBasic'))}</h2>` + rows([
    [t('policeStation'), val(m.police_station)],
    [t('misaalNumber'), val(m.misaal_number)],
    [t('muqadmaNumber'), val(m.muqadma_number)],
    [t('recordDate'), d(m.record_date)],
    [t('subject'), val(m.subject)],
    [t('remarks'), val(m.remarks)],
  ]);
  body += `<h2>${esc(t('movements'))}</h2><table class="grid"><tr><th></th><th>${esc(t('done'))}</th><th>${esc(t('date'))}</th><th>${esc(t('remarks'))}</th></tr>
    <tr><td>${esc(t('tafteeshi'))}</td><td>${esc(L.yesNo(mv.tafteeshi_status))}</td><td>${d(mv.tafteeshi_date)}</td><td>${val(mv.tafteeshi_remarks)}</td></tr>
    <tr><td>${esc(t('afsaran'))}</td><td>${esc(L.yesNo(mv.afsaran_bala_status))}</td><td>${d(mv.afsaran_bala_date)}</td><td>${val(mv.afsaran_bala_remarks)}</td></tr>
    <tr><td>${esc(t('adalat'))}${mv.court_name ? `<br><small>${esc(mv.court_name)}</small>` : ''}</td><td>${esc(L.yesNo(mv.court_status))}</td><td>${d(mv.court_date)}</td><td>${val(mv.court_remarks)}</td></tr>
    <tr><td>${esc(t('prosecutionMein'))}</td><td>${esc(L.yesNo(mv.prosecution_status))}</td><td>${d(mv.prosecution_date)}</td><td>${val(mv.prosecution_remarks)}</td></tr></table>`;
  body += courtTables([...(m.firCourt || []), ...(m.court || [])], t);
  body += `<div class="foot"><div>${esc(t('appName'))} — ${stamp(new Date().toISOString())}</div><div class="sign">Signature / دستخط</div></div>`;
  return shell(`Misaal ${m.misaal_number || m.id}`, body, lang);
}

// ---------- CSV (UTF-8 with BOM so Excel shows Urdu correctly) ----------
export function toCsv(headers, rowsArr) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '﻿' + [headers.map(q).join(','), ...rowsArr.map((r) => r.map(q).join(','))].join('\r\n');
}

// ASCII-only name: Urdu letters become '-' so every app accepts the file.
export const pdfName = (prefix, no, id) => `${prefix}_${String(no || id).replace(/[^A-Za-z0-9_-]+/g, '-')}.pdf`;
