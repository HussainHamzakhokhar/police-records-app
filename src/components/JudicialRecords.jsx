import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { CalendarPlus, Check, Gavel, Landmark, Lock, Plus, UserCheck } from 'lucide-react';
import { useLang } from '../i18n';
import { CheckDialog, Section } from './ui';
import { History, ProceedingFields, WhoPicker, errorText, setField } from './CourtSection';
import { emptyProceeding, validateProceeding } from '../db/courtRepo';
import { courtWarnings } from '../utils/checks';

const CARDS = [
  { type: 'judicial', icon: Landmark, on: 'border-sky-700 bg-sky-700 text-white', off: 'border-sky-200 bg-sky-50 text-sky-900', panel: 'border-sky-300 bg-sky-50/60' },
  { type: 'physical', icon: Lock, on: 'border-amber-600 bg-amber-600 text-white', off: 'border-amber-200 bg-amber-50 text-amber-900', panel: 'border-amber-300 bg-amber-50/60' },
  { type: 'discharge', icon: UserCheck, on: 'border-emerald-700 bg-emerald-700 text-white', off: 'border-emerald-200 bg-emerald-50 text-emerald-900', panel: 'border-emerald-300 bg-emerald-50/60' },
];

// Judicial Records inside an FIR, both in the entry form and in the saved record.
// people: [{ id, accused_name, entries, status, due, dueState }]
// onAdd({ who, p, files }): stores the entry (saved record) or keeps it until the FIR is saved (form).
// ref.finish(): called before the FIR is saved. Adds an entry that is still open → false when it needs correcting.
export default forwardRef(function JudicialRecords({ people, onAdd, onRemove, reload, notify, firDate, step, draft }, ref) {
  const { t, lang } = useLang();
  const [p, setP] = useState(null); // the entry being typed, null when no option is chosen
  const [chosen, setChosen] = useState([]);
  const [files, setFiles] = useState([]);
  const [toCheck, setToCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const who = people.length === 1 ? [people[0].id] : chosen.filter((id) => people.some((a) => a.id === id));
  const card = p && CARDS.find((c) => c.type === p.type);

  const choose = (type) => {
    if (p?.type === type) { setP(null); setFiles([]); return; } // tapped again: closed
    setP((o) => (o ? { ...o, type } : emptyProceeding(type))); // what is already typed stays when the option changes
  };
  async function add(checked) {
    try {
      if (!people.length) throw Object.assign(new Error('name'), { code: 'judicialNameFirst' });
      if (!who.length) throw Object.assign(new Error('accused'), { code: 'courtNeedAccused' });
      validateProceeding(p);
      const found = checked === true ? [] : courtWarnings(p, people.filter((a) => who.includes(a.id)), firDate);
      if (found.length) { setToCheck(found); return false; }
      setBusy(true);
      const kept = await onAdd({ who, p, files });
      notify(t(draft ? 'judicialAdded' : 'entrySaved'));
      setP(null); setFiles([]); setChosen([]);
      return kept ?? true;
    } catch (e) {
      notify(`${t('judicialRecords')}: ${errorText(e, t, lang)}`, true);
      box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return false;
    } finally { setBusy(false); }
  }
  useImperativeHandle(ref, () => ({ finish: () => (p ? add() : null) }));

  return (
    <div ref={box} className="scroll-mt-32" data-testid="judicial-records">
      <Section title={t('judicialRecords')} icon={<Gavel size={20} />} step={step}>
        <p className="text-sm text-slate-500">{t('judicialText')}</p>
        <div className="grid grid-cols-3 gap-2">
          {CARDS.map(({ type, icon: Icon, on, off }) => (
            <button key={type} type="button" aria-pressed={p?.type === type} data-testid={`judicial-${type}`} onClick={() => choose(type)}
              className={`relative flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl border-2 px-1 py-3 text-center text-sm font-bold leading-tight transition ${p?.type === type ? `${on} shadow-md` : off}`}>
              {p?.type === type && <Check size={16} strokeWidth={3} className="absolute end-1.5 top-1.5" />}
              <Icon size={26} /><span>{t(`type_${type}`)}</span>
            </button>
          ))}
        </div>
        {!p && <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => choose('hearing')} data-testid="judicial-hearing"><CalendarPlus size={16} />{t('addHearing')}</button>}
        {p && (
          <div className={`space-y-3 rounded-2xl border-2 p-3 ${card?.panel || 'border-slate-300 bg-slate-50'}`} data-testid="judicial-form">
            <b className="block text-navy-900">{t(`type_${p.type}`)}</b>
            {p.type === 'discharge' && <p className="text-sm text-slate-600">{t('dischargeNote')}</p>}
            {!people.length && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">{t(draft ? 'judicialNameFirst' : 'courtNoAccused')}</p>}
            {people.length > 1 && <WhoPicker people={people} who={who} setWho={setChosen} />}
            <ProceedingFields key={p.type} owner="fir" p={p} set={setField(setP)} files={files} setFiles={setFiles} notify={notify} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-secondary" onClick={() => choose(p.type)}>{t('cancel')}</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => add()} data-testid="judicial-add"><Plus size={20} />{t(draft ? 'judicialAdd' : 'saveEntry')}</button>
            </div>
          </div>
        )}
        {people.length > 0 && <h3 className="pt-1 font-bold text-navy-900">{t('judicialHistory')}</h3>}
        <div className="space-y-3" data-testid="court-fir">
          <History owner="fir" people={people} reload={reload} notify={notify} firDate={firDate} onRemove={onRemove} />
        </div>
      </Section>
      <CheckDialog items={toCheck} onFix={() => setToCheck(null)} onSave={() => { setToCheck(null); add(true); }} />
    </div>
  );
});
