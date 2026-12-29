import { useEffect, useState } from 'react';
import { FolderOpen, UserSearch, Building2, Landmark, Scale, Save, CheckCircle2, ScanLine } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField, DateField, CheckRow, CheckDialog } from '../components/ui';
import { dateMessage } from '../utils/dates';
import { misaalWarnings } from '../utils/checks';
import { emptyMisaal, saveMisaal, getMisaal, misaalToForm } from '../db/misaalRepo';
import { recNo } from '../utils/format';
import { getSetting, setSetting } from '../db/settingsRepo';

export default function MisaalForm({ editId, nav, notify, onDone }) {
  const { t, lang } = useLang();
  const [f, setF] = useState(emptyMisaal());
  const [toCheck, setToCheck] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(!!editId);

  // new records start with the police station used last time (it can be changed)
  useEffect(() => {
    if (editId) return;
    getSetting('last_police_station').then((ps) => { if (ps) setF((p) => (p.police_station ? p : { ...p, police_station: ps })); }).catch(() => {});
  }, [editId]);

  useEffect(() => {
    if (!editId) return;
    getMisaal(editId).then((r) => { if (r) setF(misaalToForm(r)); setLoading(false); });
  }, [editId]);

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const setM = (k) => (v) => setF((p) => ({ ...p, movements: { ...p.movements, [k]: v } }));
  const m = f.movements;

  async function onSave(checked = false) {
    if (!f.misaal_number.trim() && !f.muqadma_number.trim()) { notify(t('needMisaal'), true); return; }
    const found = checked === true ? [] : misaalWarnings(f);
    if (found.length) { setToCheck(found); return; }
    setSaving(true);
    try {
      const id = await saveMisaal(f, editId || null);
      if (f.police_station.trim()) setSetting('last_police_station', f.police_station.trim()).catch(() => {});
      setSaved(id);
      window.scrollTo(0, 0);
    } catch (e) {
      if (e.name === 'DateValidationError') notify(`${t('dateFixFirst')} — ${dateMessage(e.reason, lang)} (${e.value})`, true);
      else if (e.code) notify(t(e.code), true);
      else notify(`${t('saveFailed')}: ${e.message || e}`, true);
    } finally { setSaving(false); }
  }

  if (loading) return <p className="p-6 text-center text-slate-500">{t('loading')}</p>;

  if (saved) {
    return (
      <div className="p-4">
        <div className="card text-center">
          <CheckCircle2 size={72} className="mx-auto text-emerald-600" />
          <h2 className="mt-3 text-xl font-bold text-navy-900">{editId ? t('misaalUpdated') : t('misaalSaved')}</h2>
          <p className="mt-3 text-slate-600">{t('internalNo')}</p>
          <p className="text-3xl font-black tracking-wide text-navy-900" dir="ltr">{recNo('MSL', saved)}</p>
          {f.misaal_number && <p className="mt-1 text-slate-600">{t('misaalNumber')}: <b dir="auto">{f.misaal_number}</b></p>}
        </div>
        <div className="mt-4 grid gap-3">
          <button className="btn-primary" onClick={() => (editId ? nav.replace : nav.push)('misaalView', { id: saved })}>{t('viewSaved')}</button>
          <button className="btn-secondary" onClick={() => { setF(emptyMisaal()); setSaved(null); onDone?.('new'); }}>{t('enterAnother')}</button>
          <button className="btn-secondary" onClick={() => nav.home()}>{t('backDashboard')}</button>
        </div>
      </div>
    );
  }

  const options = [
    { icon: <UserSearch size={20} />, title: 'tafteeshi', check: 'tafteeshiCheck', s: 'tafteeshi_status', d: 'tafteeshi_date', dl: 'tafteeshiDate', r: 'tafteeshi_remarks' },
    { icon: <Building2 size={20} />, title: 'afsaran', check: 'afsaranCheck', s: 'afsaran_bala_status', d: 'afsaran_bala_date', dl: 'sentDate', r: 'afsaran_bala_remarks' },
    { icon: <Landmark size={20} />, title: 'adalat', check: 'adalatCheck', s: 'court_status', d: 'court_date', dl: 'courtDate', r: 'court_remarks', court: true },
    { icon: <Scale size={20} />, title: 'prosecutionMein', check: 'prosecutionCheck', s: 'prosecution_status', d: 'prosecution_date', dl: 'sentDate', r: 'prosecution_remarks' },
  ];

  return (
    <div className="space-y-4 p-3 pb-28">
      <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-navy-800">{t('partialNote')}</p>
      {!editId && (
        <button className="btn-secondary w-full !border-sky-400 !text-sky-800" onClick={() => nav.push('scan', { kind: 'misaal' })} data-testid="open-scan">
          <ScanLine size={22} /> {t('scanButton')}
        </button>
      )}
      <Section title={t('misaalBasic')} icon={<FolderOpen size={20} />} step={1}>
        <TextField label={t('policeStation')} value={f.police_station} onChange={set('police_station')} />
        <TextField label={t('misaalNumber')} value={f.misaal_number} onChange={set('misaal_number')} />
        <TextField label={t('muqadmaNumber')} value={f.muqadma_number} onChange={set('muqadma_number')} />
        <DateField label={t('date')} value={f.record_date} onChange={set('record_date')} />
        <TextField label={t('subjectOpt')} value={f.subject} onChange={set('subject')} />
        <TextField label={t('remarksOpt')} value={f.remarks} onChange={set('remarks')} multiline />
      </Section>

      <p className="px-1 font-bold text-navy-900">{t('movements')}</p>
      {options.map((o, i) => (
        <Section key={o.s} title={t(o.title)} icon={o.icon} step={i + 2}>
          {/* only one location at a time: ticking one unticks the other three (their dates are kept) */}
          <CheckRow label={t(o.check)} checked={!!m[o.s]} onChange={(v) => setF((p) => ({
            ...p,
            movements: { ...p.movements, ...Object.fromEntries(options.map((x) => [x.s, v && x.s === o.s ? 1 : x.s === o.s ? 0 : (v ? 0 : p.movements[x.s])])) },
          }))} />
          <DateField label={t(o.dl)} value={m[o.d]} onChange={setM(o.d)} />
          {o.court && <TextField label={t('courtName')} value={m.court_name} onChange={setM('court_name')} />}
          <TextField label={t('remarksOpt')} value={m[o.r]} onChange={setM(o.r)} />
        </Section>
      ))}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur safe-bottom">
        <button className="btn-primary w-full text-lg" disabled={saving} onClick={onSave}>
          <Save size={22} /> {saving ? t('saving') : editId ? t('updateRecord') : t('saveRecord')}
        </button>
      </div>
      <CheckDialog items={toCheck} onFix={() => setToCheck(null)} onSave={() => { setToCheck(null); onSave(true); }} />
    </div>
  );
}
