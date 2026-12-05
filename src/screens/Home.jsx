import { useEffect, useState } from 'react';
import { FileText, FolderArchive, ChevronRight, ChevronLeft, DatabaseBackup, Settings, ShieldCheck, WifiOff, Lock, ShieldAlert } from 'lucide-react';
import { useLang } from '../i18n';
import { dashboardCounts } from '../db/firRepo';
import { hasPin } from '../db/settingsRepo';

export default function Home({ nav, onLock }) {
  const { t, lang, setLang } = useLang();
  const [c, setC] = useState(null);
  const [pinOn, setPinOn] = useState(true);
  useEffect(() => { dashboardCounts().then(setC).catch(() => setC(null)); hasPin().then(setPinOn).catch(() => {}); }, []);
  const Chevron = lang === 'ur' ? ChevronLeft : ChevronRight;

  const stats = [
    ['totalFir', c?.totalFir, 'bg-navy-900 text-white'],
    ['totalMisaal', c?.totalMisaal, 'bg-navy-900 text-white'],
    ['firsUnder', c?.under, 'bg-amber-50 text-amber-900'],
    ['invCompleted', c?.completed, 'bg-emerald-50 text-emerald-900'],
    ['pendingRoads', c?.pendingRoads, 'bg-sky-50 text-sky-900'],
    ['filesProsecution', c?.prosecutionFiles, 'bg-sky-50 text-sky-900'],
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="safe-top rounded-b-[2rem] bg-gradient-to-b from-navy-900 to-navy-800 px-5 pb-8 pt-5 text-white shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 ring-2 ring-sky-300/50">
              <ShieldCheck size={32} className="text-sky-300" />
            </div>
            <div>
              <h1 className="text-2xl font-black leading-tight">{t('appName')}</h1>
              <p className="text-sm text-sky-200">{t('appSub')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pinOn && (
              <button onClick={onLock} aria-label={t('lockNow')} title={t('lockNow')} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 active:bg-white/25">
                <Lock size={20} />
              </button>
            )}
            <button onClick={() => setLang(lang === 'en' ? 'ur' : 'en')} className="rounded-full bg-white/15 px-4 py-2 font-bold active:bg-white/25">
              <span className={lang === 'en' ? 'font-urdu' : ''}>{t('langSwitch')}</span>
            </button>
          </div>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-sky-100/90"><WifiOff size={14} /> {t('offlineNote')}</p>
      </div>

      <div className="-mt-5 space-y-4 px-4">
        {!pinOn && (
          <button onClick={() => nav.push('settings')} className="flex w-full items-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-start text-amber-900 shadow-sm">
            <ShieldAlert size={26} className="shrink-0" />
            <span className="flex-1 text-[15px] font-bold">{t('noPinWarn')}</span>
          </button>
        )}
        <button onClick={() => nav.push('fir', { tab: 'enter' })} className="home-card">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-navy-900 text-sky-300"><FileText size={34} /></div>
          <div className="flex-1 text-start">
            <div className="text-xl font-black text-navy-900">{t('firRecord')}</div>
            <div className="text-sm text-slate-500">{t('firRecordSub')}</div>
          </div>
          <Chevron className="text-sky-500" size={28} />
        </button>
        <button onClick={() => nav.push('misaal', { tab: 'enter' })} className="home-card">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-sky-500 text-white"><FolderArchive size={34} /></div>
          <div className="flex-1 text-start">
            <div className="text-xl font-black text-navy-900">{t('misaalRecord')}</div>
            <div className="text-sm text-slate-500">{t('misaalRecordSub')}</div>
          </div>
          <Chevron className="text-sky-500" size={28} />
        </button>

        <h2 className="px-1 pt-2 text-sm font-bold uppercase tracking-wider text-slate-500">{t('summary')}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {stats.map(([k, n, cls]) => (
            <div key={k} className={`rounded-2xl p-4 shadow-sm ${cls}`}>
              <div className="text-3xl font-black">{n ?? '…'}</div>
              <div className="mt-1 text-[13px] font-semibold leading-snug opacity-80">{t(k)}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button onClick={() => nav.push('backup')} className="btn-secondary !py-4"><DatabaseBackup size={22} />{t('backupRestore')}</button>
          <button onClick={() => nav.push('settings')} className="btn-secondary !py-4"><Settings size={22} />{t('settings')}</button>
        </div>
      </div>
      <p className="mt-8 text-center text-[11px] text-slate-400" dir="ltr">HussainDevelopersCompany</p>
    </div>
  );
}
