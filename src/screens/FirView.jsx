import { useEffect, useState } from 'react';
import { Pencil, Printer, Share2, Trash2 } from 'lucide-react';
import { useLang } from '../i18n';
import JudicialRecords from '../components/JudicialRecords';
import { addProceedings } from '../db/courtRepo';
import { AuditList } from '../components/AdminSettings';
import { historyOf } from '../db/audit';
import { isAdmin } from '../db/session';
import { Section, KV, ConfirmDialog } from '../components/ui';
import { getFir, deleteFir } from '../db/firRepo';
import { makeLabels } from '../utils/labels';
import { isoToDisplay, recNo, stamp } from '../utils/format';
import { firSheet, pdfName } from '../print/templates';
import PdfSheet from '../components/PdfSheet';
import { PoliceNative } from '../native/policeNative';

export default function FirView({ id, nav, notify }) {
  const { t, lang } = useLang();
  const L = makeLabels(t);
  const [fir, setFir] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [log, setLog] = useState(null);
  const load = () => getFir(id).then(setFir).catch((e) => notify(e.message, true));
  useEffect(() => { load(); }, [id]);
  if (!fir) return <p className="p-6 text-center text-slate-500">{t('loading')}</p>;
  const w = fir.workflow;
  const d = isoToDisplay;
  const arrested = fir.arrest_status === 'arrested';
  const notArrested = fir.arrest_status === 'not_arrested';

  return (
    <div className="space-y-3 p-3 pb-28">
      <div className="card bg-navy-900 text-white">
        <div className="text-sm text-sky-200">{t('internalNo')} <span dir="ltr">{recNo('FIR', fir.id)}</span></div>
        <div className="text-2xl font-black" dir="auto">{t('firNumber')}: {fir.fir_number || '—'}</div>
        <div className="mt-1 text-sm text-sky-100">{t('createdAt')}: <span dir="ltr">{stamp(fir.created_at)}</span> · {t('updatedAt')}: <span dir="ltr">{stamp(fir.updated_at)}</span></div>
      </div>

      <Section title={t('firBasic')}>
        <KV label={t('policeStation')} value={fir.police_station} />
        <KV label={t('district')} value={fir.district} />
        <KV label={t('firNumber')} value={fir.fir_number} />
        <KV label={t('dafaMuqadma')} value={fir.dafa_muqadma} />
        <KV label={t('firDate')} value={[d(fir.fir_date), fir.fir_time].filter(Boolean).join(' · ')} />
        <KV label={t('occurrenceDate')} value={[d(fir.occurrence_date), fir.occurrence_time].filter(Boolean).join(' · ')} />
        <KV label={t('occurrencePlace')} value={fir.occurrence_place} />
        <KV label={t('ioDetails')} value={fir.io_details} />
        <KV label={t('policeOfficials')} value={fir.police_officials} />
      </Section>
      <Section title={t('complainant')}>
        <KV label={t('complainantName')} value={fir.complainant_name} />
        <KV label={t('fatherName')} value={fir.complainant_father_name} />
        <KV label={t('address')} value={fir.complainant_address} />
        <KV label={t('contact')} value={fir.complainant_phone} />
        <KV label={t('cnic')} value={fir.complainant_cnic} />
        {fir.complainants.map((c, i) => (
          <div key={c.id} className="mt-2 rounded-xl bg-sky-50 p-3">
            <b className="text-navy-800">{t('extraComplainant')} {i + 2}</b>
            <KV label={t('complainantName')} value={c.name} />
            <KV label={t('fatherName')} value={c.father_name} />
            <KV label={t('address')} value={c.address} />
            <KV label={t('contact')} value={c.phone} />
          </div>
        ))}
      </Section>
      <Section title={t('accusedDetails')}>
        {fir.accused.length === 0 && <p className="text-slate-400">—</p>}
        {fir.accused.map((a, i) => (
          <div key={a.id} className="rounded-xl bg-sky-50 p-3">
            <b className="text-navy-800">{t('accused')} {i + 1}</b>
            <KV label={t('accusedName')} value={a.accused_name} />
            <KV label={t('accusedFather')} value={a.father_name} />
            <KV label={t('accusedAddress')} value={a.address} />
            <KV label={t('contact')} value={a.phone} />
          </div>
        ))}
      </Section>
      {fir.incident_description && (
        <Section title={t('incidentDescription')}>
          <p className="whitespace-pre-wrap font-urdu text-[15px]" dir="auto">{fir.incident_description}</p>
        </Section>
      )}
      <Section title={t('invStatus')}>
        <KV label={t('invStatus')} value={L.inv(fir.investigation_status)} />
        {fir.investigation_status === 'completed' && <KV label={t('completionDate')} value={d(fir.completion_date)} />}
        <KV label={t('arrestStatus')} value={L.arrest(fir.arrest_status)} />
      </Section>
      <JudicialRecords people={fir.court} firDate={fir.fir_date} reload={load} notify={notify}
        onAdd={async ({ who, p, files }) => { await addProceedings('fir', who, p, files); await load(); }} />
      {arrested && (w.police_remand_status || w.judicial_remand_status) && (
        <Section title={t('oldRemand')}>
          <KV label={t('policeRemand')} value={L.remand(w.police_remand_status, 'police')} />
          {w.police_remand_status === 'taken' && <>
            <KV label={t('policeRemandDate')} value={d(w.police_remand_date)} />
            <KV label={t('remandStart')} value={d(w.police_remand_start_date)} />
            <KV label={t('remandEnd')} value={d(w.police_remand_end_date)} />
          </>}
          <KV label={t('judicialRemand')} value={L.remand(w.judicial_remand_status, 'judicial')} />
          {w.judicial_remand_status === 'taken' && <KV label={t('judicialRemandDate')} value={d(w.judicial_remand_date)} />}
        </Section>
      )}
      {notArrested && (
        <Section title={t('arrestPending')}>
          <KV label={t('warrant')} value={`${L.done(w.warrant_status)}${w.warrant_date ? ' · ' + d(w.warrant_date) : ''}`} />
          <KV label={t('ishtiharat')} value={`${L.done(w.ishtiharat_status)}${w.ishtiharat_date ? ' · ' + d(w.ishtiharat_date) : ''}`} />
          <KV label={t('s512')} value={`${L.done(w.section_512_status)}${w.section_512_date ? ' · ' + d(w.section_512_date) : ''}`} />
          <KV label={t('munshi')} value={`${L.done(w.munshi_status)}${w.munshi_date ? ' · ' + d(w.munshi_date) : ''}`} />
        </Section>
      )}
      <Section title={t('report173')}>
        <KV label={t('report173Short')} value={L.cat173(w.report_173_category)} />
        <KV label={t('reportDate')} value={d(w.report_173_date)} />
        <KV label={t('remarks')} value={w.report_173_remarks} />
      </Section>
      <Section title={`${t('frontDesk')} / ${t('prosecution')}`}>
        <KV label={t('frontDesk')} value={L.done(w.front_desk_status)} />
        <KV label={t('submissionDate')} value={d(w.front_desk_date)} />
        <KV label={t('prosecution')} value={L.done(w.prosecution_status)} />
        <KV label={t('submissionDate')} value={d(w.prosecution_date)} />
        <KV label={t('remarks')} value={w.prosecution_remarks} />
      </Section>
      <Section title={t('finalRoad')}>
        <KV label={t('finalRoad')} value={L.road(w.final_road_status)} />
        <KV label={t('date')} value={d(w.final_road_date)} />
        <KV label={t('remarks')} value={w.final_road_remarks} />
        <KV label={t('generalRemarks')} value={w.remarks} />
      </Section>

      <Section title={t('auditTitle')}>
        {log ? <AuditList rows={log} /> : <button className="btn-secondary w-full" onClick={() => historyOf('fir', id).then(setLog)}>{t('auditShow')}</button>}
      </Section>
      {isAdmin() && <button className="btn-ghost !text-red-600" onClick={() => setConfirmDel(true)}><Trash2 size={18} /> {t('deleteRecord')}</button>}

      <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t border-slate-200 bg-white/95 p-3 backdrop-blur safe-bottom">
        <button className="btn-secondary !px-2" onClick={() => nav.push('firEdit', { id })}><Pencil size={20} />{t('edit')}</button>
        <button className="btn-primary !bg-emerald-600 !px-2" onClick={() => setPdf(true)}><Share2 size={20} />{t('pdf')}</button>
        <button className="btn-primary !px-2" onClick={() => PoliceNative.printHtml({ html: firSheet(fir, t, lang), jobName: `FIR_${fir.fir_number || id}` })}><Printer size={20} />{t('print')}</button>
      </div>
      {pdf && <PdfSheet notify={notify} onClose={() => setPdf(false)} load={async () => ({ html: firSheet(fir, t, lang), filename: pdfName('FIR', fir.fir_number, id) })} />}
      <ConfirmDialog open={confirmDel} danger title={t('deleteRecord')} body={t('deleteConfirm')} confirmLabel={t('deleteRecord')} cancelLabel={t('cancel')}
        onCancel={() => setConfirmDel(false)}
        onConfirm={async () => { await deleteFir(id); setConfirmDel(false); notify(t('deleted')); nav.back(); }} />
    </div>
  );
}
