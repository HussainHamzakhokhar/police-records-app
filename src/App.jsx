import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { PenSquare, Search, ShieldCheck, Lock } from 'lucide-react';
import { useLang } from './i18n';
import { TopBar, Tabs, Toast } from './components/ui';
import { getDb, isNative } from './db/database';
import { hasPin, checkPin, pinWaitMs } from './db/settingsRepo';
import { PoliceNative } from './native/policeNative';
import Home from './screens/Home';
import FirForm from './screens/FirForm';
import FirSearch from './screens/FirSearch';
import FirView from './screens/FirView';
import MisaalForm from './screens/MisaalForm';
import MisaalSearch from './screens/MisaalSearch';
import MisaalView from './screens/MisaalView';
import Backup from './screens/Backup';
import Settings from './screens/Settings';
import Scan from './screens/Scan';

const LOCK_AFTER_MS = 60 * 1000; // re-lock if the app was in the background for over a minute

function LockScreen({ onUnlock }) {
  const { t } = useLang();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const waitSec = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  // after too many wrong PINs the app makes the user wait before the next try
  useEffect(() => { pinWaitMs().then((ms) => ms && setWaitUntil(Date.now() + ms)); }, []);
  useEffect(() => {
    if (!waitSec) return undefined;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [waitSec > 0]);

  const submit = async (e) => {
    e?.preventDefault();
    if (busy || waitSec || !pin) return;
    setBusy(true);
    const r = await checkPin(pin);
    setBusy(false);
    if (r.ok) return onUnlock();
    setErr(true); setPin('');
    if (r.waitMs) { setNow(Date.now()); setWaitUntil(Date.now() + r.waitMs); }
  };
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-navy-900 to-navy-800 p-6 text-white">
      <ShieldCheck size={64} className="text-sky-300" />
      <h1 className="mt-3 text-2xl font-black">{t('appName')}</h1>
      <form onSubmit={submit} className="mt-8 w-full max-w-xs space-y-3">
        <label className="flex items-center gap-2 text-sky-100"><Lock size={18} />{t('enterPin')}</label>
        <input autoFocus type="password" inputMode="numeric" dir="ltr" value={pin} disabled={!!waitSec}
          onChange={(e) => { setErr(false); setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); }}
          className="w-full rounded-xl px-4 py-4 text-center text-2xl tracking-[0.5em] text-navy-900 outline-none disabled:opacity-50" />
        {waitSec > 0
          ? <p className="text-center font-bold text-amber-300">{t('tooManyTries')} <span dir="ltr">{waitSec}s</span></p>
          : err && <p className="text-center font-bold text-red-300">{t('wrongPin')}</p>}
        <button className="btn-primary w-full !bg-sky-500" type="submit" disabled={busy || !!waitSec}>{busy ? t('loading') : t('unlock')}</button>
      </form>
    </div>
  );
}

export default function App() {
  const { t } = useLang();
  const [stack, setStack] = useState([{ name: 'home', params: {} }]);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [locked, setLocked] = useState(false);
  const [toast, setToast] = useState(null);
  const bgAt = useRef(null);
  const stackRef = useRef(stack);
  stackRef.current = stack;

  const notify = useCallback((text, error = false) => {
    setToast({ text, error });
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => setToast(null), error ? 4500 : 2800);
  }, []);

  const nav = {
    push: (name, params = {}) => { setStack((s) => [...s, { name, params }]); window.scrollTo(0, 0); },
    replace: (name, params = {}) => { setStack((s) => [...s.slice(0, -1), { name, params }]); window.scrollTo(0, 0); },
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    home: () => setStack([{ name: 'home', params: {} }]),
    setParams: (p) => setStack((s) => [...s.slice(0, -1), { ...s[s.length - 1], params: { ...s[s.length - 1].params, ...p } }]),
  };

  useEffect(() => {
    (async () => {
      try {
        // daily safety copy of the database file, taken before it is opened
        if (isNative) { await PoliceNative.autoBackup().catch(() => {}); PoliceNative.cleanTemp().catch(() => {}); }
        await getDb();
        setLocked(await hasPin());
        setReady(true);
      } catch (e) {
        setFatal(e.message || String(e));
      }
    })();
    if (!isNative) return;
    const subs = [];
    CapApp.addListener('backButton', () => {
      if (stackRef.current.length > 1) setStack((s) => s.slice(0, -1));
      else CapApp.exitApp();
    }).then((h) => subs.push(h));
    CapApp.addListener('appStateChange', async ({ isActive }) => {
      if (!isActive) bgAt.current = Date.now();
      else if (bgAt.current && Date.now() - bgAt.current > LOCK_AFTER_MS && (await hasPin())) setLocked(true);
    }).then((h) => subs.push(h));
    return () => subs.forEach((h) => h.remove());
  }, []);

  if (fatal) return <div className="p-6 text-red-700"><h1 className="text-xl font-bold">{t('dbError')}</h1><p className="mt-2 break-all">{fatal}</p></div>;
  if (!ready) return <div className="grid min-h-screen place-items-center bg-navy-900 text-white"><ShieldCheck size={56} className="animate-pulse text-sky-300" /></div>;
  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  const top = stack[stack.length - 1];
  const p = top.params;
  const common = { nav, notify };
  let content;
  let title = t('appName');

  if (top.name === 'home') return (<><Home {...common} onLock={async () => { if (await hasPin()) setLocked(true); }} /><Toast toast={toast} /></>);

  if (top.name === 'fir' || top.name === 'misaal') {
    const isFir = top.name === 'fir';
    title = isFir ? t('firRecord') : t('misaalRecordShort');
    const tab = p.tab || 'enter';
    content = (
      <>
        <Tabs value={tab} onChange={(v) => nav.setParams({ tab: v, searchKey: (p.searchKey || 0) + (v === 'check' ? 1 : 0) })}
          tabs={[{ value: 'enter', label: t('enterRecord'), icon: <PenSquare size={18} /> }, { value: 'check', label: t('checkRecord'), icon: <Search size={18} /> }]} />
        {/* the form stays mounted while checking records, so a half-filled form is never lost */}
        <div className={tab === 'enter' ? '' : 'hidden'}>
          {isFir
            ? <FirForm key={p.formKey || 0} {...common} onDone={() => nav.setParams({ formKey: (p.formKey || 0) + 1 })} />
            : <MisaalForm key={p.formKey || 0} {...common} onDone={() => nav.setParams({ formKey: (p.formKey || 0) + 1 })} />}
        </div>
        {tab === 'check' && (isFir ? <FirSearch key={p.searchKey || 0} {...common} /> : <MisaalSearch key={p.searchKey || 0} {...common} />)}
      </>
    );
  } else if (top.name === 'firView') { title = t('firRecord'); content = <FirView key={p.id} id={p.id} {...common} />; }
  else if (top.name === 'firEdit') { title = `${t('edit')} — ${t('firRecord')}`; content = <FirForm key={'e' + p.id} editId={p.id} {...common} onDone={() => nav.replace('fir', { tab: 'enter' })} />; }
  else if (top.name === 'misaalView') { title = t('misaalRecordShort'); content = <MisaalView key={p.id} id={p.id} {...common} />; }
  else if (top.name === 'misaalEdit') { title = `${t('edit')} — ${t('misaalRecordShort')}`; content = <MisaalForm key={'e' + p.id} editId={p.id} {...common} onDone={() => nav.replace('misaal', { tab: 'enter' })} />; }
  else if (top.name === 'scan') { title = t('scanButton'); content = <Scan kind={p.kind} {...common} />; }
  else if (top.name === 'backup') { title = t('backupRestore'); content = <Backup {...common} />; }
  else if (top.name === 'settings') { title = t('settings'); content = <Settings {...common} />; }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar title={title} onBack={nav.back} onHome={stack.length > 2 ? nav.home : null} />
      <main className="mx-auto max-w-3xl">{content}</main>
      <Toast toast={toast} />
    </div>
  );
}
