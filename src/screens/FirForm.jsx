import { useEffect, useRef, useState } from 'react';
import { FileText, User, Users, Search, Gavel, Scale, Send, Flag, Plus, Trash2, CheckCircle2, ClipboardList, Save, ScanLine, ShieldAlert } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField, DateField, ChoiceCards, CheckDialog, CheckRow, ConfirmDialog } from '../components/ui';
import { emptyFir, saveFir, getFir, firToForm, findDuplicateFir } from '../db/firRepo';
import JudicialRecords from '../components/JudicialRecords';
import { courtForFir } from '../db/courtRepo';
import { inOrder, standing } from '../court/status';
import { recNo } from '../utils/format';
import { dateMessage, today } from '../utils/dates';
import { cnicProblem, firWarnings, formatCnic, formatPhone, formatTime, phoneProblem, timeProblem } from '../utils/checks';
import { getSetting, setSetting } from '../db/settingsRepo';

// An accused keeps the same key while the form is open, also when another one is removed.
const keyOf = (a) => (a.id ? `a${a.id}` : a.key || 'first');
let nextKey = 1;

export default function FirForm({ editId, onDone, nav, notify }) {
  const { t, lang } = useLang();
  const [f, setF] = useState(emptyFir());
  const [hadRemand, setHadRemand] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [dupId, setDupId] = useState(null);
  const [toCheck, setToCheck] = useState(null);
  const [loading, setLoading] = useState(!!editId);
  const [court, setCourt] = useState([]); // stored judicial history of each accused
  const [drafts, setDrafts] = useState([]); // entries that are stored together with the FIR: { id, who: [key], p, files }
  const judicial = useRef(null);

  // new records start with the police station used last time (it can be changed)
  useEffect(() => {
    if (editId) return;
    getSetting('last_police_station').then((ps) => { if (ps) setF((p) => (p.police_station ? p : { ...p, police_station: ps })); }).catch(() => {});
  }, [editId]);

  useEffect(() => {
    if (!editId) return;
    getFir(editId).then((rec) => {
      if (rec) {
        const form = firToForm(rec);
        setHadRemand(!!(form.workflow.police_remand_status || form.workflow.judicial_remand_status));
        setF(form);
        setCourt(rec.court);
      }
      setLoading(false);
    });
  }, [editId]);

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const setW = (k) => (v) => setF((p) => ({ ...p, workflow: { ...p.workflow, [k]: v } }));
  const w = f.workflow;

  const setListItem = (list, i, k, v) => setF((p) => ({ ...p, [list]: p[list].map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const addItem = (list, blank) => setF((p) => ({ ...p, [list]: [...p[list], blank] }));
  const removeItem = (list, i) => setF((p) => ({ ...p, [list]: p[list].filter((_, j) => j !== i) }));

  const people = f.accused.filter((a) => a.accused_name.trim() || a.id).map((a) => {
    const stored = court.find((c) => c.id === a.id)?.entries || [];
    const added = drafts.filter((d) => d.who.includes(keyOf(a))).map((d) => ({ ...d.p, id: d.id, draft: true, files: d.files, attachments: [], cancelled_at: null }));
    const entries = inOrder([...stored, ...added]);
    return { id: keyOf(a), accused_name: a.accused_name, entries, ...standing(entries, today()) };
  });
  const removeAccused = (i) => {
    const key = keyOf(f.accused[i]);
    setDrafts((l) => l.map((d) => ({ ...d, who: d.who.filter((k) => k !== key) })).filter((d) => d.who.length));
    removeItem('accused', i);
  };

  async function onSave(allowDuplicate = false, checked = false) {
    if (!f.fir_number.trim() && !f.complainant_name.trim()) {
      notify(t('needSomething'), true);
      return;
    }
    // an entry that is still open in Judicial Records is saved too, never silently dropped
    const open = await judicial.current?.finish();
    if (open === false) return;
    const entries = open || drafts;
    const found = checked ? [] : firWarnings(f);
    if (found.length) { setToCheck(found); return; }
    setSaving(true);
    try {
      const dup = allowDuplicate ? null : await findDuplicateFir(f.fir_number, f.police_station, editId);
      if (dup) { setDupId(dup); return; }
      const id = await saveFir({ ...f, judicial: entries.map((d) => ({ accused: d.who.map((k) => f.accused.findIndex((a) => keyOf(a) === k)), p: d.p, files: d.files })) }, editId || null);
      setDrafts([]);
      if (f.police_station.trim()) setSetting('last_police_station', f.police_station.trim()).catch(() => {});
      setSaved(id);
      window.scrollTo(0, 0);
    } catch (e) {
      if (e.name === 'DateValidationError') notify(`${t('dateFixFirst')} — ${dateMessage(e.reason, lang)} (${e.value})`, true);
      else if (e.code) notify(t(e.code), true);
      else notify(`${t('saveFailed')}: ${e.message || e}`, true);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="p-6 text-center text-slate-500">{t('loading')}</p>;

  if (saved) {
    return (
      <div className="p-4">
        <div className="card text-center">
          <CheckCircle2 size={72} className="mx-auto text-emerald-600" />
          <h2 className="mt-3 text-xl font-bold text-navy-900">{editId ? t('firUpdated') : t('firSaved')}</h2>
          <p className="mt-3 text-slate-600">{t('internalNo')}</p>
          <p className="text-3xl font-black tracking-wide text-navy-900" dir="ltr">{recNo('FIR', saved)}</p>
          {f.fir_number && <p className="mt-1 text-slate-600">{t('firNumber')}: <b dir="ltr">{f.fir_number}</b></p>}
        </div>
        <div className="mt-4 grid gap-3">
          <button className="btn-primary" onClick={() => (editId ? nav.replace : nav.push)('firView', { id: saved })}>{t('viewSaved')}</button>
          <button className="btn-secondary" onClick={() => { setF(emptyFir()); setCourt([]); setDrafts([]); setSaved(null); onDone?.('new'); }}>{t('enterAnother')}</button>
          <button className="btn-secondary" onClick={() => nav.home()}>{t('backDashboard')}</button>
        </div>
      </div>
    );
  }

  const inv = f.investigation_status;
  const arrested = f.arrest_status === 'arrested';
  // version 1 kept one remand entry for the whole FIR; it stays visible and editable where it was used
  const oldRemand = hadRemand || !!(w.police_remand_status || w.judicial_remand_status);
  const notArrested = f.arrest_status === 'not_arrested';
  const show173 = arrested || inv === 'completed';
  let step = 4;

  return (
    <div className="space-y-4 p-3 pb-28">
      {!editId && (
        <button className="btn-secondary w-full !border-sky-400 !text-sky-800" onClick={() => nav.push('scan', { kind: 'fir' })} data-testid="open-scan">
          <ScanLine size={22} /> {t('scanButton')}
        </button>
      )}
      <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-navy-800">{t('partialNote')}</p>

      <Section title={t('firBasic')} icon={<FileText size={20} />} step={1}>
        <TextField label={t('policeStation')} value={f.police_station} onChange={set('police_station')} />
        <TextField label={t('district')} value={f.district} onChange={set('district')} />
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <TextField label={t('firNumber')} value={f.fir_number} onChange={set('fir_number')} />
          <TextField label={t('dafaMuqadma')} value={f.dafa_muqadma} onChange={set('dafa_muqadma')} placeholder={t('dafaPlaceholder')} />
        </div>
        <DateField label={t('firDate')} value={f.fir_date} onChange={set('fir_date')} />
        <TextField label={t('firTime')} value={f.fir_time} onChange={set('fir_time')} dir="ltr" format={formatTime} check={timeProblem} />
        <DateField label={t('occurrenceDate')} value={f.occurrence_date} onChange={set('occurrence_date')} />
        <TextField label={t('occurrenceTime')} value={f.occurrence_time} onChange={set('occurrence_time')} dir="ltr" format={formatTime} check={timeProblem} />
        <TextField label={t('occurrencePlace')} value={f.occurrence_place} onChange={set('occurrence_place')} multiline />
        <TextField label={t('incidentDescription')} value={f.incident_description} onChange={set('incident_description')} multiline rows={5} />
        <TextField label={t('ioDetails')} value={f.io_details} onChange={set('io_details')} />
        <TextField label={t('policeOfficials')} value={f.police_officials} onChange={set('police_officials')} multiline />
      </Section>

      <Section title={t('complainant')} icon={<User size={20} />} step={2}>
        <TextField label={t('complainantName')} value={f.complainant_name} onChange={set('complainant_name')} />
        <TextField label={t('fatherName')} value={f.complainant_father_name} onChange={set('complainant_father_name')} />
        <TextField label={t('address')} value={f.complainant_address} onChange={set('complainant_address')} multiline />
        <TextField label={t('contact')} value={f.complainant_phone} onChange={set('complainant_phone')} type="tel" inputMode="tel" dir="ltr" format={formatPhone} check={phoneProblem} />
        <TextField label={t('cnic')} value={f.complainant_cnic} onChange={set('complainant_cnic')} inputMode="numeric" dir="ltr" format={formatCnic} check={cnicProblem} testId="fir-cnic" />
        {f.complainants.map((c, i) => (
          <div key={i} className="rounded-xl border-2 border-dashed border-sky-200 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <b className="text-navy-800">{t('extraComplainant')} {i + 2}</b>
              <button className="flex items-center gap-1 text-sm font-semibold text-red-600" onClick={() => removeItem('complainants', i)}><Trash2 size={16} />{t('remove')}</button>
            </div>
            <TextField label={t('complainantName')} value={c.name} onChange={(v) => setListItem('complainants', i, 'name', v)} />
            <TextField label={t('fatherName')} value={c.father_name} onChange={(v) => setListItem('complainants', i, 'father_name', v)} />
            <TextField label={t('address')} value={c.address} onChange={(v) => setListItem('complainants', i, 'address', v)} />
            <TextField label={t('contact')} value={c.phone} onChange={(v) => setListItem('complainants', i, 'phone', v)} type="tel" inputMode="tel" dir="ltr" format={formatPhone} check={phoneProblem} />
          </div>
        ))}
        <button className="btn-ghost" onClick={() => addItem('complainants', { name: '', father_name: '', address: '', phone: '' })}>
          <Plus size={18} /> {t('addComplainant')}
        </button>
      </Section>

      <Section title={t('accusedDetails')} icon={<Users size={20} />} step={3}>
        {f.accused.map((a, i) => (
          <div key={i} className="rounded-xl border-2 border-slate-200 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <b className="text-navy-800">{t('accused')} {i + 1}</b>
              {f.accused.length > 1 && (
                <button className="flex items-center gap-1 text-sm font-semibold text-red-600" onClick={() => removeAccused(i)}><Trash2 size={16} />{t('remove')}</button>
              )}
            </div>
            <TextField label={t('accusedName')} value={a.accused_name} onChange={(v) => setListItem('accused', i, 'accused_name', v)} />
            <TextField label={t('accusedFather')} value={a.father_name} onChange={(v) => setListItem('accused', i, 'father_name', v)} />
            <TextField label={t('accusedAddress')} value={a.address} onChange={(v) => setListItem('accused', i, 'address', v)} multiline />
            <TextField label={t('accusedContact')} value={a.phone} onChange={(v) => setListItem('accused', i, 'phone', v)} type="tel" inputMode="tel" dir="ltr" format={formatPhone} check={phoneProblem} />
          </div>
        ))}
        <button className="btn-ghost" onClick={() => addItem('accused', { key: `n${nextKey++}`, accused_name: '', father_name: '', address: '', phone: '' })}>
          <Plus size={18} /> {t('addAccused')}
        </button>
      </Section>

      <Section title={t('invStatus')} icon={<Search size={20} />} step={step}>
        <ChoiceCards
          cols={1}
          value={inv}
          onChange={set('investigation_status')}
          options={[{ value: 'under_process', label: t('underProcess') }, { value: 'completed', label: t('completed') }]}
        />
        {inv === 'completed' && <DateField label={t('completionDate')} value={f.completion_date} onChange={set('completion_date')} />}
      </Section>

      <JudicialRecords ref={judicial} draft step={++step} people={people} firDate={f.fir_date} notify={notify}
        reload={() => courtForFir(editId).then(setCourt).catch((e) => notify(e.message, true))}
        onAdd={(d) => { const list = [...drafts, { ...d, id: 1e12 + nextKey++ }]; setDrafts(list); return list; }}
        onRemove={(e, a) => setDrafts((l) => l.map((d) => (d.id === e.id ? { ...d, who: d.who.filter((k) => k !== a.id) } : d)).filter((d) => d.who.length))} />

      {inv && (
        <Section title={t('arrestStatus')} icon={<ShieldAlert size={20} />} step={++step}>
          <ChoiceCards
            value={f.arrest_status}
            onChange={set('arrest_status')}
            options={[{ value: 'arrested', label: t('arrested') }, { value: 'not_arrested', label: t('notArrested') }]}
          />
        </Section>
      )}

      {inv && arrested && oldRemand && (
        <Section title={t('oldRemand')} icon={<Gavel size={20} />} step={++step}>
          <p className="font-bold text-navy-800">{t('policeRemand')}</p>
          <ChoiceCards
            value={w.police_remand_status}
            onChange={setW('police_remand_status')}
            options={[{ value: 'taken', label: t('policeRemandTaken') }, { value: 'not_taken', label: t('policeRemandNotTaken') }]}
          />
          {w.police_remand_status === 'taken' && (
            <div className="space-y-3 rounded-xl bg-sky-50 p-3">
              <DateField label={t('policeRemandDate')} value={w.police_remand_date} onChange={setW('police_remand_date')} />
              <DateField label={t('remandStart')} value={w.police_remand_start_date} onChange={setW('police_remand_start_date')} />
              <DateField label={t('remandEnd')} value={w.police_remand_end_date} onChange={setW('police_remand_end_date')} />
            </div>
          )}
          <p className="pt-2 font-bold text-navy-800">{t('judicialRemand')}</p>
          <ChoiceCards
            value={w.judicial_remand_status}
            onChange={setW('judicial_remand_status')}
            options={[{ value: 'taken', label: t('judicialRemandTaken') }, { value: 'not_taken', label: t('judicialRemandNotTaken') }]}
          />
          {w.judicial_remand_status === 'taken' && (
            <div className="rounded-xl bg-sky-50 p-3">
              <DateField label={t('judicialRemandDate')} value={w.judicial_remand_date} onChange={setW('judicial_remand_date')} />
            </div>
          )}
        </Section>
      )}

      {inv && notArrested && (
        <Section title={t('arrestPending')} icon={<ClipboardList size={20} />} step={++step} tone="soft">
          <p className="text-sm text-slate-600">{t('arrestPendingNote')}</p>
          {[
            ['warrant', 'warrantIssued', 'warrant_status', 'warrant_date'],
            ['ishtiharat', 'ishtiharatDone', 'ishtiharat_status', 'ishtiharat_date'],
            ['s512', 's512Done', 'section_512_status', 'section_512_date'],
            ['munshi', 'munshiDone', 'munshi_status', 'munshi_date'],
          ].map(([title, check, sk, dk], i) => (
            <div key={sk} className="space-y-2 rounded-xl bg-white p-3 shadow-sm">
              <p className="text-sm font-bold text-sky-700">{t('stage')} {i + 1}: {t(title)}</p>
              <CheckRow label={t(check)} checked={!!w[sk]} onChange={setW(sk)} />
              <DateField label={t('date')} value={w[dk]} onChange={setW(dk)} />
            </div>
          ))}
        </Section>
      )}

      {inv && show173 && (
        <Section title={t('report173')} icon={<FileText size={20} />} step={++step}>
          <ChoiceCards
            cols={3}
            value={w.report_173_category}
            onChange={setW('report_173_category')}
            options={[{ value: 'khana2', label: t('khana2') }, { value: 'khana3', label: t('khana3') }, { value: 'ikhraj', label: t('ikhraj') }]}
          />
          {w.report_173_category && (
            <>
              <DateField label={t('reportDate')} value={w.report_173_date} onChange={setW('report_173_date')} />
              <TextField label={t('remarksOpt')} value={w.report_173_remarks} onChange={setW('report_173_remarks')} multiline />
            </>
          )}
        </Section>
      )}

      {inv && (
        <>
          <Section title={t('frontDesk')} icon={<Send size={20} />} step={++step}>
            <CheckRow label={t('frontDeskDone')} checked={!!w.front_desk_status} onChange={setW('front_desk_status')} />
            <DateField label={t('submissionDate')} value={w.front_desk_date} onChange={setW('front_desk_date')} />
          </Section>

          <Section title={t('prosecution')} icon={<Scale size={20} />} step={++step}>
            <CheckRow label={t('sentProsecution')} checked={!!w.prosecution_status} onChange={setW('prosecution_status')} />
            <DateField label={t('submissionDate')} value={w.prosecution_date} onChange={setW('prosecution_date')} />
            <TextField label={t('remarksOpt')} value={w.prosecution_remarks} onChange={setW('prosecution_remarks')} multiline />
          </Section>

          <Section title={t('finalRoad')} icon={<Flag size={20} />} step={++step}>
            <ChoiceCards
              value={w.final_road_status}
              onChange={setW('final_road_status')}
              options={[{ value: 'pending', label: t('roadPending') }, { value: 'wapis', label: t('roadWapis') }]}
            />
            {w.final_road_status === 'wapis' && (
              <>
                <DateField label={t('date')} value={w.final_road_date} onChange={setW('final_road_date')} />
                <TextField label={t('remarks')} value={w.final_road_remarks} onChange={setW('final_road_remarks')} multiline />
              </>
            )}
          </Section>
        </>
      )}

      <Section title={t('generalRemarks')}>
        <TextField label={t('remarksOpt')} value={w.remarks} onChange={setW('remarks')} multiline />
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur safe-bottom">
        <button className="btn-primary w-full text-lg" disabled={saving} onClick={() => onSave()}>
          <Save size={22} /> {saving ? t('saving') : editId ? t('updateRecord') : t('saveRecord')}
        </button>
      </div>
      <ConfirmDialog open={!!dupId} title={t('dupTitle')} body={t('dupBody')} confirmLabel={t('dupSave')} cancelLabel={t('cancel')}
        onCancel={() => setDupId(null)} onConfirm={() => { setDupId(null); onSave(true, true); }} />
      <CheckDialog items={toCheck} onFix={() => setToCheck(null)} onSave={() => { setToCheck(null); onSave(false, true); }} />
    </div>
  );
}
