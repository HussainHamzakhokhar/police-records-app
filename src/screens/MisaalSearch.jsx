import { useEffect, useRef, useState } from 'react';
import { Search, Eye, Pencil, Printer, Share2, FileSpreadsheet, SlidersHorizontal } from 'lucide-react';
import { useLang } from '../i18n';
import { DateField, Badge } from '../components/ui';
import { searchMisaal, getMisaal } from '../db/misaalRepo';
import { isoToDisplay, fileStamp, recNo } from '../utils/format';
import { misaalSheet, toCsv, pdfName } from '../print/templates';
import PdfSheet from '../components/PdfSheet';
import { PoliceNative } from '../native/policeNative';
import { isAdmin } from '../db/session';
import { logExport } from '../db/audit';
import { Select } from './FirSearch';

const blank = { field: '', text: '', from: '', to: '', tafteeshi: '', afsaran: '', court: '', prosecution: '' };
let remembered = blank; // keeps the search when returning from View/Edit
let searchedBefore = false; // results stay empty until the user searches

export default function MisaalSearch({ nav, notify }) {
  const { t, lang } = useLang();
  const [flt, setFlt] = useState(remembered);
  const [rows, setRows] = useState(null);
  const reqId = useRef(0);
  const [showFilters, setShowFilters] = useState(false);
  const [pdfId, setPdfId] = useState(null);
  const set = (k) => (v) => setFlt((p) => ({ ...p, [k]: v }));
  useEffect(() => { remembered = flt; }, [flt]);

  const doSearch = async (f = flt) => {
    searchedBefore = true;
    const req = ++reqId.current; // ignore answers from older, slower searches
    try { const r = await searchMisaal(f); if (req === reqId.current) setRows(r); } catch (e) { notify(e.message, true); }
  };
  const mounted = useRef(false);
  useEffect(() => { if (searchedBefore) doSearch(remembered); }, []); // nothing is listed until a search is made
  // a filter change searches straight away; choosing a search type only re-searches if text is typed
  const anyFilter = ['from','to','tafteeshi','afsaran','court','prosecution'].some((k) => flt[k]);
  useEffect(() => { if (mounted.current && (searchedBefore || anyFilter)) doSearch(); }, [flt.from, flt.to, flt.tafteeshi, flt.afsaran, flt.court, flt.prosecution]);
  useEffect(() => { if (mounted.current && flt.text.trim()) doSearch(); }, [flt.field]);
  useEffect(() => { mounted.current = true; }, []);

  const statusOpts = [{ value: '', label: t('all') }, { value: '1', label: t('yes') }, { value: '0', label: t('no') }];
  const yn = (v, date) => (v ? `${t('yes')}${date ? ' · ' + isoToDisplay(date) : ''}` : t('no'));

  const print = async (id) => {
    const rec = await getMisaal(id);
    await PoliceNative.printHtml({ html: misaalSheet(rec, t, lang), jobName: `Misaal_${rec.misaal_number || id}` });
  };
  const exportCsv = async () => {
    const headers = [t('internalNo'), t('policeStation'), t('misaalNumber'), t('muqadmaNumber'), t('date'), t('subject'),
      t('tafteeshiShort'), t('date'), t('afsaranShort'), t('date'), t('adalatShort'), t('courtName'), t('date'), t('prosecutionShort'), t('date')];
    const data = rows.map((r) => [recNo('MSL', r.id), r.police_station, r.misaal_number, r.muqadma_number, isoToDisplay(r.record_date), r.subject,
      r.tafteeshi_status ? t('yes') : t('no'), isoToDisplay(r.tafteeshi_date), r.afsaran_bala_status ? t('yes') : t('no'), isoToDisplay(r.afsaran_bala_date),
      r.court_status ? t('yes') : t('no'), r.court_name, isoToDisplay(r.court_date), r.prosecution_status ? t('yes') : t('no'), isoToDisplay(r.prosecution_date)]);
    try {
      const res = await PoliceNative.saveText({ filename: `misaal_records_${fileStamp()}.csv`, mime: 'text/csv', text: toCsv(headers, data) });
      if (res.saved) await logExport('Misaal', rows.length);
      if (res.saved) notify(`${t('exportCsv')} ✓ ${res.displayName || ''}`);
    } catch (e) { notify(e.message, true); }
  };

  return (
    <div className="space-y-3 p-3 pb-10">
      <div className="card space-y-3">
        <div className="grid grid-cols-4 gap-1.5">
          {[['', t('all')], ['misaal_number', t('misaalNumberShort')], ['muqadma_number', t('muqadmaNumberShort')], ['police_station', t('byStation')]].map(([v, l]) => (
            <button key={v} onClick={() => set('field')(v)}
              className={`rounded-lg px-1 py-2 text-xs font-bold ${flt.field === v ? 'bg-navy-900 text-white' : 'bg-sky-50 text-navy-800'}`}>{l}</button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); doSearch(); }}>
          <input className="field-input flex-1" dir="auto" placeholder={t('searchPlaceholder')} value={flt.text} onChange={(e) => set('text')(e.target.value)} />
          <button className="btn-primary !px-4" type="submit" aria-label={t('search')}><Search size={22} /></button>
        </form>
        <button className="flex items-center gap-2 text-sm font-bold text-sky-700" onClick={() => setShowFilters((s) => !s)}>
          <SlidersHorizontal size={18} /> {t('filters')} ({t('byDate')}, {t('tafteeshiShort')}, {t('afsaranShort')}, {t('adalatShort')}, {t('prosecutionShort')})
        </button>
        {showFilters && (
          <div className="space-y-3 rounded-xl bg-sky-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <DateField label={t('fromDate')} value={flt.from} onChange={set('from')} />
              <DateField label={t('toDate')} value={flt.to} onChange={set('to')} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select label={t('tafteeshiShort')} value={flt.tafteeshi} onChange={set('tafteeshi')} options={statusOpts} />
              <Select label={t('afsaranShort')} value={flt.afsaran} onChange={set('afsaran')} options={statusOpts} />
              <Select label={t('adalatShort')} value={flt.court} onChange={set('court')} options={statusOpts} />
              <Select label={t('prosecutionShort')} value={flt.prosecution} onChange={set('prosecution')} options={statusOpts} />
            </div>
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
              <div className="text-xs text-sky-200">{t('misaalNumber')}</div>
              <div className="text-lg font-black" dir="auto">{r.misaal_number || '—'}</div>
            </div>
            <div className="text-end">
              <div className="text-xs text-sky-200">{t('muqadmaNumberShort')}</div>
              <div className="font-bold" dir="auto">{r.muqadma_number || '—'}</div>
              <div className="text-xs text-sky-100" dir="ltr">{isoToDisplay(r.record_date)}</div>
            </div>
          </div>
          {r.police_station && <p className="px-4 pt-2 text-[15px]"><span className="text-slate-500">{t('policeStation')}: </span><b>{r.police_station}</b></p>}
          <div className="grid grid-cols-2 gap-1.5 px-4 py-3">
            <Badge tone={r.tafteeshi_status ? 'green' : 'slate'}>{t('tafteeshiShort')}: {yn(r.tafteeshi_status, r.tafteeshi_date)}</Badge>
            <Badge tone={r.afsaran_bala_status ? 'green' : 'slate'}>{t('afsaranShort')}: {yn(r.afsaran_bala_status, r.afsaran_bala_date)}</Badge>
            <Badge tone={r.court_status ? 'green' : 'slate'}>{t('adalatShort')}: {yn(r.court_status, r.court_date)}</Badge>
            <Badge tone={r.prosecution_status ? 'green' : 'slate'}>{t('prosecutionShort')}: {yn(r.prosecution_status, r.prosecution_date)}</Badge>
          </div>
          <div className="grid grid-cols-4 border-t border-slate-100">
            <button className="act-btn" onClick={() => nav.push('misaalView', { id: r.id })}><Eye size={18} />{t('view')}</button>
            <button className="act-btn border-x border-slate-100" onClick={() => nav.push('misaalEdit', { id: r.id })}><Pencil size={18} />{t('edit')}</button>
            <button className="act-btn" onClick={() => print(r.id)}><Printer size={18} />{t('printShort')}</button>
            <button className="act-btn border-s border-slate-100 !text-emerald-700" onClick={() => setPdfId(r.id)}><Share2 size={18} />{t('pdf')}</button>
          </div>
        </article>
      ))}
      {pdfId && (
        <PdfSheet notify={notify} onClose={() => setPdfId(null)}
          load={async () => { const x = await getMisaal(pdfId); return { html: misaalSheet(x, t, lang), filename: pdfName('Misaal', x.misaal_number, x.id) }; }} />
      )}
    </div>
  );
}
