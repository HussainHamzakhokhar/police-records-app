import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { PenSquare, Search, ShieldCheck } from 'lucide-react';
import { useLang } from './i18n';
import { TopBar, Tabs, Toast } from './components/ui';
import { getDb, isNative } from './db/database';
import { captureAllowed, captureMode, signOut } from './db/usersRepo';
import AppShell, { NAV } from './components/AppShell';
import SignIn from './screens/SignIn';
import Accused from './screens/Accused';
import Reports from './screens/Reports';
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

export default function App() {
  const { t } = useLang();
  const [stack, setStack] = useState([{ name: 'home', params: {} }]);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [user, setUser] = useState(null);
  // who was using the app when it locked itself; their half-filled form waits behind the sign-in screen
  const [away, setAway] = useState(null);
  const lockedRef = useRef(true);
  lockedRef.current = !user;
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
        setReady(true);
      } catch (e) {
        setFatal(e.message || String(e));
      }
    })();
    if (!isNative) return;
    const subs = [];
    CapApp.addListener('backButton', () => {
      if (!lockedRef.current && stackRef.current.length > 1) setStack((s) => s.slice(0, -1));
      else CapApp.exitApp();
    }).then((h) => subs.push(h));
    CapApp.addListener('appStateChange', async ({ isActive }) => {
      if (!isActive) bgAt.current = Date.now();
      else if (bgAt.current && Date.now() - bgAt.current > LOCK_AFTER_MS) { signOut(); setUser((u) => { if (u) setAway(u); return null; }); }
    }).then((h) => subs.push(h));
    return () => subs.forEach((h) => h.remove());
  }, []);

  // Screenshots and recording are blocked unless the Admin's setting allows them for the person signed in.
  const applyCapture = async (u = user) => PoliceNative.setCapture({ allowed: captureAllowed(await captureMode(), u) }).catch(() => {});
  useEffect(() => { if (ready) applyCapture(user); }, [ready, user]);

  if (fatal) return <div className="p-6 text-red-700"><h1 className="text-xl font-bold">{t('dbError')}</h1><p className="mt-2 break-all">{fatal}</p></div>;
  if (!ready) return <div className="grid min-h-screen place-items-center bg-navy-900 text-white"><ShieldCheck size={56} className="animate-pulse text-sky-300" /></div>;
  const enter = (u) => {
    if (!away || away.id !== u.id || away.role !== u.role) setStack([{ name: 'home', params: {} }]);
    setAway(null);
    setUser(u);
  };
  const person = user || away;
  if (!person) return <SignIn onDone={enter} />;
  const guarded = (screen) => (<>
    <div className={user ? '' : 'hidden'} key="app">{screen}</div>
    {!user && <SignIn onDone={enter} />}
  </>);

  const top = stack[stack.length - 1];
  const p = top.params;
  const common = { nav, notify, user: person };
  const leave = () => { signOut(); setAway(null); setUser(null); setStack([{ name: 'home', params: {} }]); };
  const go = (name) => { setStack(name === 'home' ? [{ name: 'home', params: {} }] : [{ name: 'home', params: {} }, { name, params: {} }]); window.scrollTo(0, 0); };
  const root = NAV.find(([k]) => k === top.name)?.[0];
  // record screens have their own buttons at the bottom of the page
  const bottom = ['home', 'accused', 'reports', 'settings'].includes(top.name) || (['fir', 'misaal'].includes(top.name) && p.tab === 'check');
  let content;
  let title = t('appName');

  if (top.name === 'home') return guarded(<AppShell active="home" onGo={go} bottom><Home {...common} onSignOut={leave} /><Toast toast={toast} /></AppShell>);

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
        {tab === 'check' && (isFir ? <FirSearch key={p.searchKey || 0} {...common} start={p.showAll || p.investigation ? { investigation: p.investigation || '' } : null} /> : <MisaalSearch key={p.searchKey || 0} {...common} />)}
      </>
    );
  } else if (top.name === 'firView') { title = t('firRecord'); content = <FirView key={p.id} id={p.id} {...common} />; }
  else if (top.name === 'firEdit') { title = `${t('edit')} — ${t('firRecord')}`; content = <FirForm key={'e' + p.id} editId={p.id} {...common} onDone={() => nav.replace('fir', { tab: 'enter' })} />; }
  else if (top.name === 'misaalView') { title = t('misaalRecordShort'); content = <MisaalView key={p.id} id={p.id} {...common} />; }
  else if (top.name === 'misaalEdit') { title = `${t('edit')} — ${t('misaalRecordShort')}`; content = <MisaalForm key={'e' + p.id} editId={p.id} {...common} onDone={() => nav.replace('misaal', { tab: 'enter' })} />; }
  else if (top.name === 'scan') { title = t('scanButton'); content = <Scan kind={p.kind} {...common} />; }
  else if (top.name === 'accused') { title = t('accusedTitle'); content = <Accused {...common} filter={p.filter} />; }
  else if (top.name === 'reports') { title = t('repTitle'); content = <Reports {...common} />; }
  else if (top.name === 'backup' && person.role === 'admin') { title = t('backupRestore'); content = <Backup {...common} onRestored={leave} />; }
  else if (top.name === 'settings') { title = t('settings'); content = <Settings {...common} onCapture={applyCapture} onSignOut={leave} />; }

  return guarded(
    <AppShell active={root} onGo={go} bottom={bottom}>
      <TopBar title={title} onBack={nav.back} onHome={bottom ? null : nav.home} />
      <main className={`mx-auto ${['accused', 'reports'].includes(top.name) ? 'max-w-5xl' : 'max-w-3xl'}`}>{content}</main>
      <Toast toast={toast} />
    </AppShell>
  );
}
