import { useEffect, useState } from 'react';
import { Pencil, Printer, Share2, Trash2 } from 'lucide-react';
import { useLang } from '../i18n';
import CourtSection from '../components/CourtSection';
import { AuditList } from '../components/AdminSettings';
import { historyOf } from '../db/audit';
import { isAdmin } from '../db/session';
import { Section, KV, ConfirmDialog } from '../components/ui';
import { getMisaal, deleteMisaal } from '../db/misaalRepo';
import { isoToDisplay, recNo, stamp } from '../utils/format';
import { misaalSheet, pdfName } from '../print/templates';
import PdfSheet from '../components/PdfSheet';
import { PoliceNative } from '../native/policeNative';

export default function MisaalView({ id, nav, notify }) {
  const { t, lang } = useLang();
  const [rec, setRec] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [log, setLog] = useState(null);
  const load = () => getMisaal(id).then(setRec).catch((e) => notify(e.message, true));
  useEffect(() => { load(); }, [id]);
  if (!rec) return <p className="p-6 text-center text-slate-500">{t('loading')}</p>;
  const m = rec.movements;
  const d = isoToDisplay;
  const yn = (v) => (v ? t('yes') : t('no'));

  return (
    <div className="space-y-3 p-3 pb-28">
      <div className="card bg-navy-900 text-white">
        <div className="text-sm text-sky-200">{t('internalNo')} <span dir="ltr">{recNo('MSL', rec.id)}</span></div>
        <div className="text-2xl font-black" dir="auto">{t('misaalNumberShort')}: {rec.misaal_number || '—'}</div>
        <div className="mt-1 text-sm text-sky-100">{t('createdAt')}: <span dir="ltr">{stamp(rec.created_at)}</span> · {t('updatedAt')}: <span dir="ltr">{stamp(rec.updated_at)}</span></div>
      </div>
      <Section title={t('misaalBasic')}>
        <KV label={t('policeStation')} value={rec.police_station} />
        <KV label={t('misaalNumber')} value={rec.misaal_number} />
        <KV label={t('muqadmaNumber')} value={rec.muqadma_number} />
        <KV label={t('recordDate')} value={d(rec.record_date)} />
        <KV label={t('subject')} value={rec.subject} />
        <KV label={t('remarks')} value={rec.remarks} />
      </Section>
      {rec.fir && (
        <CourtSection owner="fir" people={rec.firCourt} firDate={rec.fir.fir_date} reload={load} notify={notify} title={`${t('courtTitle')} — ${t('fromFir')} ${rec.fir.fir_number}`} />
      )}
      {rec.fir && <button className="btn-secondary w-full" onClick={() => nav.push('firView', { id: rec.fir.id })}>{t('openFir')} {rec.fir.fir_number}</button>}
      {(!rec.fir || rec.court.length > 0) && <CourtSection owner="misaal" recordId={id} people={rec.court} reload={load} notify={notify} note={rec.fir ? null : t('misaalAccusedNote')} />}
      <Section title={t('tafteeshi')}>
        <KV label={t('tafteeshiCheck')} value={yn(m.tafteeshi_status)} />
        <KV label={t('tafteeshiDate')} value={d(m.tafteeshi_date)} />
        <KV label={t('remarks')} value={m.tafteeshi_remarks} />
      </Section>
      <Section title={t('afsaran')}>
        <KV label={t('afsaranCheck')} value={yn(m.afsaran_bala_status)} />
        <KV label={t('sentDate')} value={d(m.afsaran_bala_date)} />
        <KV label={t('remarks')} value={m.afsaran_bala_remarks} />
      </Section>
      <Section title={t('adalat')}>
        <KV label={t('adalatCheck')} value={yn(m.court_status)} />
        <KV label={t('courtDate')} value={d(m.court_date)} />
        <KV label={t('courtName')} value={m.court_name} />
        <KV label={t('remarks')} value={m.court_remarks} />
      </Section>
      <Section title={t('prosecutionMein')}>
        <KV label={t('prosecutionCheck')} value={yn(m.prosecution_status)} />
        <KV label={t('sentDate')} value={d(m.prosecution_date)} />
        <KV label={t('remarks')} value={m.prosecution_remarks} />
      </Section>
      <Section title={t('auditTitle')}>
        {log ? <AuditList rows={log} /> : <button className="btn-secondary w-full" onClick={() => historyOf('misaal', id).then(setLog)}>{t('auditShow')}</button>}
      </Section>
      {isAdmin() && <button className="btn-ghost !text-red-600" onClick={() => setConfirmDel(true)}><Trash2 size={18} /> {t('deleteRecord')}</button>}

      <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t border-slate-200 bg-white/95 p-3 backdrop-blur safe-bottom">
        <button className="btn-secondary !px-2" onClick={() => nav.push('misaalEdit', { id })}><Pencil size={20} />{t('edit')}</button>
        <button className="btn-primary !bg-emerald-600 !px-2" onClick={() => setPdf(true)}><Share2 size={20} />{t('pdf')}</button>
        <button className="btn-primary !px-2" onClick={() => PoliceNative.printHtml({ html: misaalSheet(rec, t, lang), jobName: `Misaal_${rec.misaal_number || id}` })}><Printer size={20} />{t('print')}</button>
      </div>
      {pdf && <PdfSheet notify={notify} onClose={() => setPdf(false)} load={async () => ({ html: misaalSheet(rec, t, lang), filename: pdfName('Misaal', rec.misaal_number, id) })} />}
      <ConfirmDialog open={confirmDel} danger title={t('deleteRecord')} body={t('deleteConfirm')} confirmLabel={t('deleteRecord')} cancelLabel={t('cancel')}
        onCancel={() => setConfirmDel(false)}
        onConfirm={async () => { await deleteMisaal(id); setConfirmDel(false); notify(t('deleted')); nav.back(); }} />
    </div>
  );
}
