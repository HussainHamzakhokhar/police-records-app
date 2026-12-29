import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, DatabaseBackup, FileText, FolderPlus, Gavel, Languages, LogOut, PenSquare, ScanLine, Search, ShieldCheck, Users } from 'lucide-react';
import { useLang } from '../i18n';
import { Badge } from '../components/ui';
import { DueBadge, STATUS_TONE } from '../components/CourtSection';
import { dashboardCounts, searchFir } from '../db/firRepo';
import { allAccused, proceedingsBetween } from '../db/courtRepo';
import { isoToDisplay as d } from '../utils/format';
import { isAdmin } from '../db/session';

function Panel({ title, icon, action, children }) {
  const { t } = useLang();
  return (
    <section className="card !rounded-3xl">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold text-navy-900"><span className="text-sky-600">{icon}</span>{title}</h2>
        {action && <button className="shrink-0 text-sm font-bold text-sky-700" onClick={action}>{t('seeAll')}</button>}
      </div>
      {children}
    </section>
  );
}

export default function Home({ nav, user, onSignOut }) {
  const { t, lang, setLang } = useLang();
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    Promise.all([dashboardCounts(), allAccused(), searchFir({}, 5), proceedingsBetween({ limit: 5 })])
      .then(([counts, people, firs, court]) => setS({ counts, people, firs, court })).catch((e) => setError(e.message));
  }, []);
  const Chevron = lang === 'ur' ? ChevronLeft : ChevronRight;
  const n = (f) => s?.people.filter(f).length;
  const due = s ? s.people.filter((p) => p.dueState === 'overdue' || p.dueState === 'soon').sort((a, b) => (a.due < b.due ? -1 : 1)) : [];
  const open = (owner, id) => nav.push(owner === 'misaal' ? 'misaalView' : 'firView', { id });
  const accused = (filter) => () => nav.push('accused', { filter });
  const stats = [
    ['totalFir', s?.counts.totalFir, 'navy', () => nav.push('fir', { tab: 'check', showAll: true })],
    ['totalAccused', s?.people.length, 'navy', accused('')],
    ['st_physical', n((p) => p.status === 'physical'), 'amber', accused('physical')],
    ['st_judicial', n((p) => p.status === 'judicial'), 'blue', accused('judicial')],
    ['st_discharged', n((p) => p.status === 'discharged'), 'green', accused('discharged')],
    ['pendingInv', s?.counts.under, 'plain', () => nav.push('fir', { tab: 'check', investigation: 'under_process' })],
    ['upcomingDates', n((p) => p.dueState === 'soon'), 'amber', accused('soon')],
    ['overdueDates', n((p) => p.dueState === 'overdue'), 'red', accused('overdue')],
    ['totalMisaal', s?.counts.totalMisaal, 'plain', () => nav.push('misaal', { tab: 'check' })],
    ['invCompleted', s?.counts.completed, 'plain'],
    ['pendingRoads', s?.counts.pendingRoads, 'plain'],
    ['filesProsecution', s?.counts.prosecutionFiles, 'plain'],
  ];
  const bar = { navy: 'bg-navy-900', amber: 'bg-amber-500', blue: 'bg-sky-600', green: 'bg-emerald-600', red: 'bg-red-600', plain: 'bg-slate-300' };
  const quick = [
    ['newFir', PenSquare, () => nav.push('fir', { tab: 'enter' })], ['scanFir', ScanLine, () => nav.push('scan', { kind: 'fir' })],
    ['newMisaal', FolderPlus, () => nav.push('misaal', { tab: 'enter' })], ['findRecord', Search, () => nav.push('fir', { tab: 'check' })],
  ];
  return (
    <div data-testid="dashboard">
      <header className="safe-top bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 px-4 pb-16 text-white lg:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center gap-3 pt-4">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-sky-300/40"><ShieldCheck size={26} className="text-sky-300" /></div>
            <div className="min-w-0 flex-1"><h1 className="truncate text-lg font-black">{t('appName')}</h1><p className="truncate text-xs text-sky-200">{t('appSub')}</p></div>
            <button className="grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label={t('langSwitch')} onClick={() => setLang(lang === 'en' ? 'ur' : 'en')} data-testid="lang"><Languages size={20} /></button>
            <button className="grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label={t('signOut')} title={t('signOut')} onClick={onSignOut} data-testid="sign-out"><LogOut size={19} /></button>
          </div>
          <button className="mt-5 flex w-full items-center gap-3 text-start" onClick={() => nav.push('settings')}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-sky-500 text-xl font-black">{user.name[0]}</span>
            <span className="min-w-0"><span className="block text-sm text-sky-200">{t('welcome')}</span><b className="block truncate text-xl"><bdi>{user.name}</bdi></b></span>
            <span className="ms-auto rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{t(user.role === 'admin' ? 'roleAdmin' : 'roleUser')}</span>
          </button>
        </div>
      </header>

      <div className="mx-auto -mt-11 max-w-6xl space-y-4 px-4 pb-8 lg:px-8">
        {error && <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>}
        <div className="grid grid-cols-4 gap-2 rounded-3xl bg-white p-3 shadow-lg ring-1 ring-slate-200/70">
          {quick.map(([k, Icon, go]) => (
            <button key={k} onClick={go} className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-0.5 py-2 text-center active:bg-sky-50">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-50 text-navy-800"><Icon size={22} /></span><span className="text-xs font-bold leading-tight text-navy-900">{t(k)}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="stats">
          {stats.map(([k, v, tone, go]) => (
            <button key={k} disabled={!go} onClick={go} data-testid={`stat-${k}`} className="relative overflow-hidden rounded-2xl bg-white p-4 text-start shadow-sm ring-1 ring-slate-200/70 enabled:active:bg-sky-50">
              <span className={`absolute inset-y-0 start-0 w-1 ${bar[tone]}`} />
              {s ? <span className={`block text-3xl font-black ${tone === 'red' && v ? 'text-red-600' : 'text-navy-900'}`}>{v}</span> : <span className="block h-9 w-12 animate-pulse rounded-lg bg-slate-200" />}
              <span className="mt-0.5 block text-[13px] font-semibold leading-snug text-slate-500">{t(k)}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title={t('needAttention')} icon={due.some((p) => p.dueState === 'overdue') ? <AlertTriangle size={20} className="text-red-600" /> : <CalendarClock size={20} />} action={due.length ? accused('due') : null}>
            {s && !due.length && <p className="text-sm text-slate-400">{t('noDates')}</p>}
            <div className="divide-y divide-slate-100" data-testid="due-list">
              {due.slice(0, 6).map((p) => (
                <button key={p.owner + p.id} className="flex w-full items-center gap-2 py-2.5 text-start" onClick={() => open(p.owner, p.record_id)}>
                  <span className="min-w-0 flex-1"><b className="block truncate text-navy-900"><bdi>{p.accused_name || '—'}</bdi></b><span className="block truncate text-xs text-slate-500">{t(`st_${p.status}`)} · <bdi>{p.number || '—'}</bdi></span><span className="mt-1 block"><DueBadge {...p} /></span></span><Chevron size={18} className="shrink-0 text-slate-300" />
                </button>
              ))}
            </div>
          </Panel>
          <Panel title={t('recentFirs')} icon={<FileText size={20} />} action={s?.firs.length ? () => nav.push('fir', { tab: 'check', showAll: true }) : null}>
            {s && !s.firs.length && <p className="text-sm text-slate-400">{t('nothingYet')}</p>}
            <div className="divide-y divide-slate-100">
              {s?.firs.map((r) => (
                <button key={r.id} className="flex w-full items-center gap-2 py-2.5 text-start" onClick={() => open('fir', r.id)}>
                  <span className="min-w-0 flex-1"><b className="text-navy-900"><bdi>{r.fir_number || '—'}</bdi></b><span className="block truncate text-xs text-slate-500"><bdi>{r.complainant_name || r.police_station || '—'}</bdi></span></span>
                  <span className="text-xs text-slate-500" dir="ltr">{d(r.fir_date)}</span><Chevron size={18} className="text-slate-300" />
                </button>
              ))}
            </div>
          </Panel>
          <Panel title={t('recentCourt')} icon={<Gavel size={20} />} action={s?.court.length ? () => nav.push('reports') : null}>
            {s && !s.court.length && <p className="text-sm text-slate-400">{t('nothingYet')}</p>}
            <div className="divide-y divide-slate-100">
              {s?.court.map((r) => (
                <button key={r.id} className="flex w-full items-center gap-2 py-2.5 text-start" onClick={() => open(r.owner, r.record_id)}>
                  <span className="min-w-0 flex-1"><b className="block truncate text-navy-900"><bdi>{r.accused_name}</bdi></b><span className="text-xs text-slate-500"><bdi dir="ltr">{d(r.order_date)}</bdi></span></span>
                  <Badge tone={STATUS_TONE[r.type === 'discharge' ? 'discharged' : r.type] || 'slate'}>{t(`type_${r.type}`)}</Badge>
                </button>
              ))}
            </div>
          </Panel>
        </div>
        {isAdmin() && <button onClick={() => nav.push('backup')} className="btn-secondary w-full"><DatabaseBackup size={20} />{t('backupRestore')}</button>}
        <p className="text-center text-xs text-slate-400">{t('offlineNote')}</p>
        <p className="text-center text-[11px] text-slate-400" dir="ltr">HussainDevelopersCompany</p>
      </div>
    </div>
  );
}
