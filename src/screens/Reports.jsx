import { useState } from 'react';
import { FileBarChart, FileSpreadsheet, FileText } from 'lucide-react';
import { useLang } from '../i18n';
import { DateField, Section } from '../components/ui';
import PdfSheet from '../components/PdfSheet';
import { Select } from './FirSearch';
import { FILTERS, filterLabel, fits } from './Accused';
import { allAccused, proceedingsBetween } from '../db/courtRepo';
import { searchFir } from '../db/firRepo';
import { TYPES } from '../court/status';
import { makeLabels } from '../utils/labels';
import { fileStamp, isoToDisplay as d } from '../utils/format';
import { listSheet, toCsv } from '../print/templates';
import { PoliceNative } from '../native/policeNative';
import { isAdmin } from '../db/session';
import { logExport } from '../db/audit';

export default function Reports({ notify }) {
  const { t, lang } = useLang();
  const L = makeLabels(t);
  const [kind, setKind] = useState('court');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [inv, setInv] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pdf, setPdf] = useState(false);

  async function data() {
    if (kind === 'court') {
      const rows = await proceedingsBetween({ from, to, type, limit: 2000 });
      return { title: t('repCourt'), head: ['orderDate', 'type', 'accusedName', 'firNumber', 'policeStation', 'courtName', 'judgeName', 'remandEndDate', 'nextDate'],
        rows: rows.map((r) => [d(r.order_date), t(`type_${r.type}`), r.accused_name, r.number, r.police_station, r.court_name, r.judge_name, d(r.end_date), d(r.next_date)]) };
    }
    if (kind === 'investigation') {
      const rows = await searchFir({ from, to, investigation: inv }, 2000);
      return { title: t('repInvestigation'), head: ['firNumber', 'firDate', 'policeStation', 'dafaMuqadma', 'complainantName', 'accused', 'invStatus', 'arrestStatus', 'report173Short', 'finalRoad'],
        rows: rows.map((r) => [r.fir_number, d(r.fir_date), r.police_station, r.dafa_muqadma, r.complainant_name, r.accused_names, L.inv(r.investigation_status), L.arrest(r.arrest_status), L.cat173(r.report_173_category), L.road(r.final_road_status)]) };
    }
    const f = kind === 'dates' ? (status === 'soon' || status === 'overdue' ? status : '') : status;
    const rows = (await allAccused()).filter((p) => (kind !== 'dates' || (p.due && (!from || p.due >= from) && (!to || p.due <= to))) && fits(p, f)).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1));
    return { title: t(kind === 'dates' ? 'repDates' : 'repAccused'), head: ['accusedName', 'fatherName', 'firNumber', 'policeStation', 'custodyFilter', 'custodyStart', 'nextDate', 'due_state'],
      rows: rows.map((p) => [p.accused_name, p.father_name, p.number, p.police_station, t(`st_${p.status}`), d(p.since), d(p.due), p.dueState ? t(`due_${p.dueState}`) : '']) };
  }
  const label = (k) => (k === 'type' ? t('orderType') : k === 'due_state' ? t('dueOn') : t(k).replace(/\s*\(optional\)|\s*\(اختیاری\)/, ''));
  const period = kind !== 'accused' && (from || to) ? `${t('repPeriod')}: ${d(from) || '…'} — ${d(to) || '…'}` : '';
  async function csv() {
    try {
      const x = await data();
      const res = await PoliceNative.saveText({ filename: `report_${kind}_${fileStamp()}.csv`, mime: 'text/csv', text: toCsv(x.head.map(label), x.rows) });
      if (res.saved) { await logExport(`report ${kind}`, x.rows.length); notify(`${t('exportCsv')} ✓`); }
    } catch (e) { notify(t(e.code || e.message), true); }
  }
  const opts = (list, name) => [{ value: '', label: t('all') }, ...list.map((v) => ({ value: v, label: name(v) }))];
  return (
    <div className="space-y-4 p-3">
      <Section title={t('repTitle')} icon={<FileBarChart size={20} />}>
        <Select label={t('repKind')} value={kind} onChange={(v) => { setKind(v); setStatus(''); }} options={[['court', 'repCourt'], ['accused', 'repAccused'], ['dates', 'repDates'], ['investigation', 'repInvestigation']].map(([value, k]) => ({ value, label: t(k) }))} />
        {kind === 'court' && <Select label={t('custodyFilter')} value={type} onChange={setType} options={opts(TYPES, (v) => t(`type_${v}`))} />}
        {kind === 'accused' && <Select label={t('custodyFilter')} value={status} onChange={setStatus} options={opts(FILTERS.slice(1, 5), (v) => filterLabel(v, t))} />}
        {kind === 'dates' && <Select label={t('dueOn')} value={status} onChange={setStatus} options={opts(['soon', 'overdue'], (v) => filterLabel(v, t))} />}
        {kind === 'investigation' && <Select label={t('invStatus')} value={inv} onChange={setInv} options={opts(['under_process', 'completed', 'none'], (v) => t({ under_process: 'underProcess', completed: 'completed', none: 'notSelected' }[v]))} />}
        {kind !== 'accused' && <div className="grid gap-3 min-[380px]:grid-cols-2"><DateField label={t('fromDate')} value={from} onChange={setFrom} allowFuture /><DateField label={t('toDate')} value={to} onChange={setTo} allowFuture /></div>}
        <button className="btn-primary w-full" onClick={() => setPdf(true)} data-testid="report-pdf"><FileText size={20} />{t('repMake')}</button>
        {isAdmin() && <button className="btn-secondary w-full" onClick={csv}><FileSpreadsheet size={20} />{t('exportCsv')}</button>}
      </Section>
      {pdf && <PdfSheet notify={notify} onClose={() => setPdf(false)} load={async () => { const x = await data(); return { html: listSheet({ ...x, head: x.head.map(label), note: period }, t, lang), filename: `report_${kind}_${fileStamp()}.pdf` }; }} />}
    </div>
  );
}
