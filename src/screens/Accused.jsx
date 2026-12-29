import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useLang } from '../i18n';
import { Badge } from '../components/ui';
import { DueBadge, STATUS_TONE } from '../components/CourtSection';
import { allAccused } from '../db/courtRepo';

export const FILTERS = ['', 'physical', 'judicial', 'discharged', 'none', 'due', 'soon', 'overdue'];
export const fits = (p, f) => !f || p.status === f || p.dueState === f || (f === 'due' && (p.dueState === 'soon' || p.dueState === 'overdue'));
export const filterLabel = (f, t) => t(!f ? 'all' : f === 'due' ? 'needAttention' : f === 'soon' ? 'upcomingDates' : f === 'overdue' ? 'overdueDates' : `st_${f}`);
let kept = ''; // the search text stays when returning from a record

export default function Accused({ nav, filter = '', notify }) {
  const { t, lang } = useLang();
  const [people, setPeople] = useState(null);
  const [text, setText] = useState(kept);
  const [max, setMax] = useState(50);
  useEffect(() => { allAccused().then(setPeople).catch((e) => notify(e.message, true)); }, []);
  useEffect(() => { kept = text; setMax(50); }, [text]);
  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return (people || []).filter((p) => fits(p, filter) && (!q || [p.accused_name, p.father_name, p.number, p.police_station].some((v) => String(v || '').toLowerCase().includes(q))))
      .sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : b.id - a.id);
  }, [people, text, filter]);
  const Chevron = lang === 'ur' ? ChevronLeft : ChevronRight;
  return (
    <div className="space-y-3 p-3">
      <label className="relative block"><Search size={20} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className="field-input !ps-10" dir="auto" placeholder={t('accusedSearch')} value={text} onChange={(e) => setText(e.target.value)} data-testid="accused-search" /></label>
      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
        {FILTERS.map((f) => <button key={f} onClick={() => nav.setParams({ filter: f })} className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-bold ${filter === f ? 'bg-navy-900 text-white' : 'bg-white text-navy-800 ring-1 ring-slate-200'}`}>{filterLabel(f, t)}</button>)}
      </div>
      {people && <p className="px-1 text-sm font-semibold text-slate-500">{t('showing')}: {Math.min(max, rows.length)} / {rows.length}</p>}
      {people && !rows.length && <p className="card text-center text-slate-500">{t('nothingYet')}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.slice(0, max).map((p) => (
          <button key={p.owner + p.id} data-testid="accused-row" className="card flex items-center gap-3 !p-3 text-start active:bg-sky-50" onClick={() => nav.push(p.owner === 'misaal' ? 'misaalView' : 'firView', { id: p.record_id })}>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-navy-900"><bdi>{p.accused_name || '—'}</bdi></b>
              <span className="block truncate text-sm text-slate-500">{t(p.owner === 'fir' ? 'ent_fir' : 'ent_misaal')} <bdi>{p.number || '—'}</bdi>{p.police_station ? <> · <bdi>{p.police_station}</bdi></> : ''}</span>
              <span className="mt-1.5 flex flex-wrap gap-1.5"><Badge tone={STATUS_TONE[p.status]}>{t(`st_${p.status}`)}</Badge><DueBadge {...p} /></span>
            </span><Chevron size={20} className="shrink-0 text-slate-300" />
          </button>
        ))}
      </div>
      {rows.length > max && <button className="btn-secondary w-full" onClick={() => setMax(max + 100)}>{t('seeAll')}</button>}
    </div>
  );
}
