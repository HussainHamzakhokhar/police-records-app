import { useRef, useState } from 'react';
import { CalendarClock, FileText, Gavel, ImagePlus, Paperclip, Pencil, Plus, Save, X, XCircle } from 'lucide-react';
import { useLang } from '../i18n';
import { Badge, CheckDialog, CheckRow, ChoiceCards, DateField, Section, TextField } from './ui';
import { addMisaalAccused, addProceedings, cancelProceeding, emptyProceeding, getAttachment, updateProceeding } from '../db/courtRepo';
import { isAdmin } from '../db/session';
import { TYPES } from '../court/status';
import { addDays, dateMessage } from '../utils/dates';
import { courtWarnings } from '../utils/checks';
import { isoToDisplay as d, stamp } from '../utils/format';
import { loadImage } from '../ocr/image';
import { isNative } from '../db/database';
import { PoliceNative } from '../native/policeNative';

export const STATUS_TONE = { none: 'slate', physical: 'amber', judicial: 'blue', discharged: 'green' };
const DOT = { physical: 'bg-amber-500', judicial: 'bg-sky-600', discharge: 'bg-emerald-600', hearing: 'bg-slate-400' };

export function DueBadge({ due, dueState }) {
  const { t } = useLang();
  if (!due) return null;
  return <Badge tone={{ overdue: 'red', soon: 'amber', later: 'slate' }[dueState]}>{t('dueOn')}: <span dir="ltr">{d(due)}</span>{dueState === 'overdue' ? ` · ${t('due_overdue')}` : ''}</Badge>;
}

export const errorText = (e, t, lang) => {
  if (e.name === 'DateValidationError') return `${dateMessage(e.reason, lang)} (${e.value})`;
  return e.code && t(e.code) !== e.code ? t(e.code) : `${t('saveFailed')}: ${e.message || e}`;
};

// Every page of a PDF is kept as a picture, so it opens inside the app and is part of every backup.
async function pickPdf() {
  const out = [];
  for (let n = 1, pages = 1; n <= pages; n++) {
    const r = await PoliceNative.pdfPage(n === 1 ? {} : { page: n });
    if (r.cancelled) return [];
    pages = r.pages;
    if (pages > 10) throw Object.assign(new Error('too many pages'), { code: 'attachPages' });
    const blob = await (await fetch(`data:image/jpeg;base64,${r.jpeg}`)).blob();
    out.push({ ...(await shrink(blob)), name: `PDF ${n}/${pages}` });
  }
  return out;
}
async function shrink(file) {
  const img = await loadImage(file);
  for (const side of [1600, 1200, 900]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', 0.8).split(',')[1];
    if (data.length < 900000) return { name: file.name || 'order.jpg', mime: 'image/jpeg', data };
  }
  throw Object.assign(new Error('too large'), { code: 'attachTooLarge' });
}

export function Overlay({ title, onClose, children, footer }) {
  const { t } = useLang();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-label={title}>
      <div className="flex max-h-[94vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-lg font-bold text-navy-900">{title}</h3>
          <button className="icon-btn !text-slate-500" aria-label={t('cancel')} onClick={onClose}><X size={22} /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-slate-200 p-3 safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

export const setField = (setP) => (k) => (v) => setP((o) => {
  const n = { ...o, [k]: v };
  // the end date is worked out from the start and the number of days; it can still be changed by hand
  if (['duration_days', 'start_date'].includes(k) && n.start_date && Number(n.duration_days) > 0) n.end_date = addDays(n.start_date, n.duration_days);
  return n;
});
// In an FIR each type shows only its own fields. A field that already holds something is always shown.
const FIR_HIDDEN = { physical: ['judge_name', 'order_details'], judicial: ['judge_name', 'order_details', 'start_date', 'end_date'], discharge: ['judge_name'], hearing: [] };

export function ProceedingFields({ owner, p, set, files, setFiles, notify }) {
  const { t, lang } = useLang();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [had] = useState(p); // what was filled when the form opened
  const remand = p.type === 'physical' || p.type === 'judicial';
  const show = (k) => owner !== 'fir' || !FIR_HIDDEN[p.type].includes(k) || !!had[k];
  const attach = async (get) => { setBusy(true); try { const got = await get(); if (got.length) setFiles([...files, ...got]); } catch (e) { notify(errorText(e, t, lang), true); } finally { setBusy(false); } };
  return (
    <>
      <DateField label={t('orderDate')} value={p.order_date} onChange={set('order_date')} />
      {remand && <>
        <TextField label={t('duration')} value={String(p.duration_days ?? '')} onChange={(v) => set('duration_days')(v.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" dir="ltr" testId="court-days" />
        {show('start_date') && <DateField label={t(p.type === 'physical' ? 'remandStartDate' : 'custodyStart')} value={p.start_date} onChange={set('start_date')} />}
        {show('end_date') && <DateField label={t('remandEndDate')} value={p.end_date} onChange={set('end_date')} allowFuture from={p.start_date || p.order_date} />}
      </>}
      {p.type !== 'discharge' && <DateField label={t('nextDate')} value={p.next_date} onChange={set('next_date')} allowFuture from={p.order_date} />}
      <TextField label={t('courtName')} value={p.court_name} onChange={set('court_name')} testId="court-name" />
      {show('judge_name') && <TextField label={t('judgeName')} value={p.judge_name} onChange={set('judge_name')} />}
      {show('order_details') && <TextField label={t(p.type === 'discharge' ? 'dischargeDetails' : 'orderDetails')} value={p.order_details} onChange={set('order_details')} multiline testId="court-details" />}
      <TextField label={t({ physical: 'invRemarks', discharge: 'dischargeReason' }[p.type] || 'remarks')} value={p.remarks} onChange={set('remarks')} multiline testId="court-remarks" />
      {files.map((f, i) => (
        <div key={i} className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
          <span className="min-w-0 truncate">{t('attached')}: <bdi>{f.name}</bdi></span>
          <button type="button" aria-label={t('remove')} onClick={() => setFiles(files.filter((_, n) => n !== i))}><X size={18} /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={18} />{t('attachImage')}</button>
        {isNative && <button type="button" className="btn-ghost" disabled={busy} onClick={() => attach(pickPdf)} data-testid="court-pdf"><FileText size={18} />{t('attachPdf')}</button>}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" data-testid="court-file" onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (f) attach(async () => [await shrink(f)]);
      }} />
    </>
  );
}

export function WhoPicker({ people, who, setWho }) {
  const { t } = useLang();
  return (
    <div className="space-y-2" data-testid="court-who">
      <span className="field-label">{t('whichAccused')}</span>
      {people.map((a) => <CheckRow key={a.id} label={a.accused_name || '—'} checked={who.includes(a.id) ? 1 : 0} onChange={() => setWho(who.includes(a.id) ? who.filter((x) => x !== a.id) : [...who, a.id])} />)}
    </div>
  );
}

// Correcting an entry, or adding one in a Misaal record.
export function ProceedingForm({ owner, people, start, entry, firDate, onClose, onSaved, notify }) {
  const { t, lang } = useLang();
  const [p, setP] = useState(() => (entry ? Object.fromEntries(Object.keys(emptyProceeding()).map((k) => [k, entry[k] ?? ''])) : emptyProceeding()));
  const [who, setWho] = useState(start ? [start] : people.length === 1 ? [people[0].id] : []);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [toCheck, setToCheck] = useState(null);
  async function save(checked) {
    const chosen = people.filter((a) => (entry ? a.entries.some((e) => e.id === entry.id) : who.includes(a.id)));
    const found = checked === true ? [] : courtWarnings(p, chosen, firDate, entry?.id);
    if (found.length) { setToCheck(found); return; }
    setBusy(true);
    try {
      if (entry) await updateProceeding(entry.id, p, files);
      else await addProceedings(owner, who, p, files);
      notify(t('entrySaved')); onSaved();
    } catch (e) { notify(errorText(e, t, lang), true); setBusy(false); }
  }
  return (
    <Overlay title={t(entry ? 'courtEdit' : 'courtAdd')} onClose={onClose}
      footer={<button className="btn-primary w-full" disabled={busy} onClick={save} data-testid="court-save"><Save size={20} />{t(busy ? 'saving' : 'saveEntry')}</button>}>
      <ChoiceCards value={p.type} onChange={(v) => v && setP((o) => ({ ...o, type: v }))} options={TYPES.map((v) => ({ value: v, label: t(`type_${v}`) }))} />
      {!entry && people.length > 1 && <WhoPicker people={people} who={who} setWho={setWho} />}
      <ProceedingFields key={p.type} owner={owner} p={p} set={setField(setP)} files={files} setFiles={setFiles} notify={notify} />
      <CheckDialog items={toCheck} onFix={() => setToCheck(null)} onSave={() => { setToCheck(null); save(true); }} />
    </Overlay>
  );
}

function Entry({ e, onEdit, onCancel, onView, onRemove }) {
  const { t } = useLang();
  const rows = [
    ['courtName', e.court_name], ['judgeName', e.judge_name], ['duration', e.duration_days],
    [e.type === 'physical' ? 'remandStartDate' : 'custodyStart', d(e.start_date)], ['remandEndDate', d(e.end_date)], ['nextDate', d(e.next_date)],
    [e.type === 'discharge' ? 'dischargeDetails' : 'orderDetails', e.order_details], [{ physical: 'invRemarks', discharge: 'dischargeReason' }[e.type] || 'remarks', e.remarks],
  ].filter(([, v]) => v);
  return (
    <li className={`relative ps-6 ${e.cancelled_at ? 'opacity-60' : ''}`} data-testid="court-entry">
      <span className={`absolute start-0 top-1.5 h-3 w-3 rounded-full ring-4 ring-white ${e.cancelled_at ? 'bg-slate-300' : DOT[e.type]}`} />
      <div className={`flex flex-wrap items-baseline justify-between gap-x-2 font-bold text-navy-900 ${e.cancelled_at ? 'line-through' : ''}`}>
        <span>{t(`type_${e.type}`)}</span><span dir="ltr" className="text-sm">{d(e.order_date)}</span>
      </div>
      {rows.map(([k, v]) => <p key={k} className="text-sm"><span className="text-slate-500">{t(k).replace(/\s*\((optional|اختیاری)\)/, '')}: </span><bdi className="whitespace-pre-wrap">{v}</bdi></p>)}
      {e.cancelled_at && <p className="text-sm font-semibold text-red-700">{t('cancelledMark')}: {e.cancel_reason} ({e.cancelled_by})</p>}
      {e.draft && <>
        {e.files.length > 0 && <p className="text-sm text-slate-500">{t('attached')}: {e.files.length}</p>}
        <p className="text-sm font-semibold text-amber-800">{t('judicialUnsaved')}</p>
        <button type="button" className="chip mt-1 !text-red-700" onClick={() => onRemove(e)}><X size={14} />{t('remove')}</button>
      </>}
      {!e.draft && <><p className="text-xs text-slate-400">{e.created_by} · <span dir="ltr">{stamp(e.created_at)}</span>{e.updated_at !== e.created_at ? ` · ${t('act_edit')}: ${e.updated_by}` : ''}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {e.attachments.map((f) => <button key={f.id} className="chip" onClick={() => onView(f.id)}><Paperclip size={14} />{t('viewOrder')}{/^PDF /.test(f.name || '') ? <span dir="ltr">{f.name.slice(4)}</span> : null}</button>)}
        {!e.cancelled_at && <button className="chip" onClick={() => onEdit(e)}><Pencil size={14} />{t('edit')}</button>}
        {!e.cancelled_at && isAdmin() && <button className="chip !text-red-700" onClick={() => onCancel(e)}><XCircle size={14} />{t('cancelEntry')}</button>}
      </div></>}
    </li>
  );
}

// The history of each accused with its buttons (correct, cancel, open the order) and their windows.
export function History({ owner, people, reload, notify, firDate, onAdd, onRemove }) {
  const { t, lang } = useLang();
  const [entry, setEntry] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [picture, setPicture] = useState(null);
  const guard = async (fn) => { try { await fn(); } catch (e) { notify(errorText(e, t, lang), true); } };
  return (
    <>
      {people.map((a) => (
        <div key={a.id} className="rounded-2xl border border-slate-200 p-3" data-testid="court-person">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-navy-900"><bdi>{a.accused_name || '—'}</bdi></b>
            <Badge tone={STATUS_TONE[a.status]}>{t(`st_${a.status}`)}</Badge>
          </div>
          {a.due && <div className="mt-2 flex items-center gap-1.5"><CalendarClock size={16} className="text-slate-400" /><DueBadge {...a} /></div>}
          {a.entries.length ? (
            <ol className="relative mt-3 space-y-4 before:absolute before:bottom-2 before:start-[5px] before:top-2 before:w-0.5 before:bg-slate-200">
              {a.entries.map((e) => <Entry key={e.id} e={e} onEdit={setEntry} onRemove={(x) => onRemove(x, a)} onCancel={(x) => { setReason(''); setCancelling(x); }} onView={(id) => guard(async () => setPicture(await getAttachment(id)))} />)}
            </ol>
          ) : <p className="mt-2 text-sm text-slate-400">{t('courtNoEntries')}</p>}
          {onAdd && <button className="btn-ghost mt-3 !py-2" onClick={() => onAdd(a.id)} data-testid="court-add"><Plus size={18} />{t('courtAdd')}</button>}
        </div>
      ))}
      {entry && <ProceedingForm owner={owner} people={people} firDate={firDate} entry={entry} notify={notify} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); reload(); }} />}
      {cancelling && (
        <Overlay title={t('cancelEntry')} onClose={() => setCancelling(null)}
          footer={<div className="grid grid-cols-2 gap-3"><button className="btn-secondary" onClick={() => setCancelling(null)}>{t('keep')}</button><button className="btn-danger" data-testid="court-cancel" onClick={() => guard(async () => { await cancelProceeding(cancelling.id, reason); setCancelling(null); reload(); })}>{t('cancelEntry')}</button></div>}>
          <TextField label={t('cancelWhy')} value={reason} onChange={setReason} multiline testId="cancel-reason" />
        </Overlay>
      )}
      {picture && <Overlay title={t('viewOrder')} onClose={() => setPicture(null)}><img alt="" className="w-full rounded-xl" src={`data:${picture.mime};base64,${picture.data}`} /></Overlay>}
    </>
  );
}

// The court history shown in a Misaal record. An FIR uses JudicialRecords.
export default function CourtSection({ owner = 'fir', recordId, people, reload, notify, note, title, firDate }) {
  const { t, lang } = useLang();
  const [start, setStart] = useState(null);
  const [name, setName] = useState('');
  return (
    <Section title={title || t('courtTitle')} icon={<Gavel size={20} />}>
      <div data-testid={`court-${owner}`} className="space-y-4">
        <p className="text-sm text-slate-500">{note || t('courtText')}</p>
        {people.length === 0 && owner === 'fir' && <p className="text-slate-500">{t('courtNoAccused')}</p>}
        <History owner={owner} people={people} reload={reload} notify={notify} firDate={firDate} onAdd={setStart} />
        {owner === 'misaal' && (
          <div className="flex items-end gap-2">
            <div className="flex-1"><TextField label={t('accusedName')} value={name} onChange={setName} testId="misaal-accused" /></div>
            <button className="btn-secondary !px-4" aria-label={t('addAccused')} data-testid="misaal-accused-add" onClick={async () => { try { await addMisaalAccused(recordId, name); setName(''); reload(); } catch (e) { notify(errorText(e, t, lang), true); } }}><Plus size={20} /></button>
          </div>
        )}
      </div>
      {start && <ProceedingForm owner={owner} people={people} firDate={firDate} start={start} notify={notify} onClose={() => setStart(null)} onSaved={() => { setStart(null); reload(); }} />}
    </Section>
  );
}
