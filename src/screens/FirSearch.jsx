import { useEffect, useRef, useState } from 'react';
import { Search, Eye, Pencil, Printer, Share2, FileSpreadsheet, SlidersHorizontal } from 'lucide-react';
import { useLang } from '../i18n';
import { DateField, Badge } from '../components/ui';
import { searchFir, getFir } from '../db/firRepo';
import { makeLabels } from '../utils/labels';
import { isoToDisplay, fileStamp, recNo } from '../utils/format';
import { firSheet, toCsv, pdfName } from '../print/templates';
import PdfSheet from '../components/PdfSheet';
import { PoliceNative } from '../native/policeNative';
import { isAdmin } from '../db/session';
import { logExport } from '../db/audit';

const blank = { field: '', text: '', from: '', to: '', investigation: '', arrest: '', road: '', remand: '' };
let remembered = blank; // keeps the search when returning from View/Edit
let searchedBefore = false; // results stay empty until the user searches

export function Select({ label, value, onChange, options }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <select className="field-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export default function FirSearch({ nav, notify, start }) {
  const { t, lang } = useLang();
  const L = makeLabels(t);
  // opened from a dashboard tile: show that list straight away
  const [flt, setFlt] = useState(() => { if (start) { remembered = { ...blank, ...start }; searchedBefore = true; } return remembered; });
  useEffect(() => { remembered = flt; }, [flt]);
  const [rows, setRows] = useState(null);
  const reqId = useRef(0);
  const [showFilters, setShowFilters] = useState(false);
  const [pdfId, setPdfId] = useState(null);
  const set = (k) => (v) => setFlt((p) => ({ ...p, [k]: v }));

  const doSearch = async (f = flt) => {
    searchedBefore = true;
    const req = ++reqId.current; // ignore answers from older, slower searches
    try { const r = await searchFir(f); if (req === reqId.current) setRows(r); } catch (e) { notify(e.message, true); }
  };
  const mounted = useRef(false);
  useEffect(() => { if (searchedBefore) doSearch(remembered); }, []); // nothing is listed until a search is made

  // re-run automatically when a filter changes (text uses the Search button / keyboard)
  // a filter change searches straight away; choosing a search type only re-searches if text is typed
  const anyFilter = ['from', 'to', 'investigation', 'arrest', 'road', 'remand'].some((k) => flt[k]);
  useEffect(() => { if (mounted.current && (searchedBefore || anyFilter)) doSearch(); }, [flt.from, flt.to, flt.investigation, flt.arrest, flt.road, flt.remand]);
  useEffect(() => { if (mounted.current && flt.text.trim()) doSearch(); }, [flt.field]);
  useEffect(() => { mounted.current = true; }, []);

  const print = async (id) => {
    const fir = await getFir(id);
    await PoliceNative.printHtml({ html: firSheet(fir, t, lang), jobName: `FIR_${fir.fir_number || id}` });
  };

  const exportCsv = async () => {
    const headers = [t('internalNo'), t('policeStation'), t('firNumber'), t('dafaMuqadma'), t('firDate'), t('complainantName'), t('accused'), t('invStatus'), t('arrestStatus'),
      t('report173Short'), t('frontDesk'), t('prosecution'), t('finalRoad')];
    const data = rows.map((r) => [recNo('FIR', r.id), r.police_station, r.fir_number, r.dafa_muqadma, isoToDisplay(r.fir_date), r.complainant_name, r.accused_names,
      L.inv(r.investigation_status), L.arrest(r.arrest_status), L.cat173(r.report_173_category), L.done(r.front_desk_status),
      L.done(r.prosecution_status), L.road(r.final_road_status)]);
    try {
      const res = await PoliceNative.saveText({ filename: `fir_records_${fileStamp()}.csv`, mime: 'text/csv', text: toCsv(headers, data) });
      if (res.saved) await logExport('FIR', rows.length);
      if (res.saved) notify(`${t('exportCsv')} ✓ ${res.displayName || ''}`);
    } catch (e) { notify(e.message, true); }
  };

  return (
    <div className="space-y-3 p-3 pb-10">
      <div className="card space-y-3">
        <div className="grid grid-cols-4 gap-1.5">
          {[['', t('all')], ['fir_number', t('byFirNo')], ['dafa', t('byDafa')], ['fir_dafa', t('byFirDafa')], ['complainant', t('byComplainant')], ['accused', t('byAccused')], ['police_station', t('byStation')], ['court', t('byCourt')]].map(([v, l]) => (
            <button key={v} onClick={() => set('field')(v)}
              className={`rounded-lg px-1 py-2 text-xs font-bold leading-tight ${flt.field === v ? 'bg-navy-900 text-white' : 'bg-sky-50 text-navy-800'}`}>{l}</button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); doSearch(); }}>
          <input className="field-input flex-1" dir="auto" placeholder={t('searchPlaceholder')} value={flt.text} onChange={(e) => set('text')(e.target.value)} />
          <button className="btn-primary !px-4" type="submit" aria-label={t('search')}><Search size={22} /></button>
        </form>
        <button className="flex items-center gap-2 text-sm font-bold text-sky-700" onClick={() => setShowFilters((s) => !s)}>
          <SlidersHorizontal size={18} /> {t('filters')} ({t('byDate')}, {t('invStatus')}, {t('arrestStatus')}, {t('finalRoad')})
        </button>
        {showFilters && (
          <div className="space-y-3 rounded-xl bg-sky-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <DateField label={t('fromDate')} value={flt.from} onChange={set('from')} />
              <DateField label={t('toDate')} value={flt.to} onChange={set('to')} />
            </div>
            <Select label={t('invStatus')} value={flt.investigation} onChange={set('investigation')}
              options={[{ value: '', label: t('all') }, { value: 'under_process', label: t('underProcess') }, { value: 'completed', label: t('completed') }, { value: 'none', label: t('notSelected') }]} />
            <Select label={t('arrestStatus')} value={flt.arrest} onChange={set('arrest')}
              options={[{ value: '', label: t('all') }, { value: 'arrested', label: t('arrestedShort') }, { value: 'not_arrested', label: t('notArrestedShort') }]} />
            <Select label={t('finalRoad')} value={flt.road} onChange={set('road')}
              options={[{ value: '', label: t('all') }, { value: 'pending', label: t('roadPending') }, { value: 'wapis', label: t('roadWapisShort') }, { value: 'none', label: t('notSelected') }]} />
            <Select label={t('custodyFilter')} value={flt.remand} onChange={set('remand')}
              options={[{ value: '', label: t('all') }, ...['physical', 'judicial', 'discharge'].map((v) => ({ value: v, label: t(`type_${v}`) }))]} />
            <button className="btn-secondary w-full" onClick={() => { searchedBefore = false; reqId.current++; setFlt(blank); setRows(null); }}>{t('resetFilters')}</button>
          </div>
        )}
      </div>

      {rows && (
        <div className="flex items-center justify-between px-1">
          <b className="text-navy-900">{t('results')}: {rows.length}</b>
          {rows.length > 0 && isAdmin() && (
            <button className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white" onClick={exportCsv}>
              <FileSpreadsheet size={16} /> {t('exportCsv')}
            </button>
          )}
        </div>
      )}
      {!rows && <p className="card text-center text-slate-500">{t('searchHint')}</p>}
      {rows && rows.length === 0 && <p className="card text-center text-slate-500">{t('noResults')}</p>}

      {rows?.map((r) => (
        <article key={r.id} className="card !p-0 overflow-hidden">
          <div className="flex items-start justify-between gap-2 bg-navy-900 px-4 py-2.5 text-white">
            <div>
              <div className="text-xs text-sky-200">{t('firNumber')}</div>
              <div className="text-lg font-black" dir="auto">{r.fir_number || '—'}</div>
              {r.dafa_muqadma && <div className="text-sm font-bold text-sky-100" dir="auto">{t('byDafa')}: {r.dafa_muqadma}</div>}
            </div>
            <div className="text-end">
              <div className="text-xs text-sky-200">{t('firDate')}</div>
              <div className="font-bold" dir="ltr">{isoToDisplay(r.fir_date) || '—'}</div>
            </div>
          </div>
          <div className="space-y-1.5 px-4 py-3 text-[15px]">
            {r.police_station && <p><span className="text-slate-500">{t('policeStation')}: </span><b>{r.police_station}</b></p>}
            <p><span className="text-slate-500">{t('complainantName')}: </span><b>{r.complainant_name || '—'}</b></p>
            <p><span className="text-slate-500">{t('accused')}: </span><b>{r.accused_names || '—'}</b></p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {r.investigation_status && <Badge tone={r.investigation_status === 'completed' ? 'green' : 'amber'}>{L.inv(r.investigation_status)}</Badge>}
              {r.arrest_status && <Badge tone={r.arrest_status === 'arrested' ? 'blue' : 'red'}>{L.arrest(r.arrest_status)}</Badge>}
              {r.report_173_category && <Badge tone="navy">173: {L.cat173(r.report_173_category)}</Badge>}
              <Badge tone={r.front_desk_status ? 'green' : 'slate'}>{t('frontDesk')}: {L.done(r.front_desk_status)}</Badge>
              <Badge tone={r.prosecution_status ? 'green' : 'slate'}>{t('prosecution')}: {L.done(r.prosecution_status)}</Badge>
              {r.final_road_status && <Badge tone={r.final_road_status === 'wapis' ? 'green' : 'amber'}>{L.road(r.final_road_status)}</Badge>}
            </div>
          </div>
          <div className="grid grid-cols-4 border-t border-slate-100">
            <button className="act-btn" onClick={() => nav.push('firView', { id: r.id })}><Eye size={18} />{t('view')}</button>
            <button className="act-btn border-x border-slate-100" onClick={() => nav.push('firEdit', { id: r.id })}><Pencil size={18} />{t('edit')}</button>
            <button className="act-btn" onClick={() => print(r.id)}><Printer size={18} />{t('printShort')}</button>
            <button className="act-btn border-s border-slate-100 !text-emerald-700" onClick={() => setPdfId(r.id)}><Share2 size={18} />{t('pdf')}</button>
          </div>
        </article>
      ))}
      {pdfId && (
        <PdfSheet notify={notify} onClose={() => setPdfId(null)}
          load={async () => { const x = await getFir(pdfId); return { html: firSheet(x, t, lang), filename: pdfName('FIR', x.fir_number, x.id) }; }} />
      )}
    </div>
  );
}
