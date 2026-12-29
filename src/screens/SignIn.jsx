import { useEffect, useState } from 'react';
import { Languages, Lock, ShieldCheck, UserRound } from 'lucide-react';
import { useLang } from '../i18n';
import { createFirstAdmin, listActive, needsSetup, signIn } from '../db/usersRepo';
import { hasPin } from '../db/settingsRepo';

const digits = (v) => v.replace(/\D/g, '').slice(0, 8);
const pinClass = 'w-full rounded-xl px-4 py-3.5 text-center text-xl tracking-[0.4em] text-navy-900 outline-none disabled:opacity-50';
const Pin = ({ label, value, onChange, disabled, testId }) => (
  <label className="block text-sky-100"><span className="mb-1 flex items-center gap-2 text-sm"><Lock size={16} />{label}</span>
    <input type="password" inputMode="numeric" autoComplete="off" dir="ltr" value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChange(digits(e.target.value))} className={pinClass} /></label>
);

export default function SignIn({ onDone }) {
  const { t, lang, setLang } = useLang();
  const [setup, setSetup] = useState(null);
  const [oldPinNeeded, setOldPinNeeded] = useState(false);
  const [people, setPeople] = useState([]);
  const [who, setWho] = useState(null);
  const [f, setF] = useState({ name: '', old: '', pin: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const set = (k) => (v) => { setError(''); setF((o) => ({ ...o, [k]: v })); };

  useEffect(() => { (async () => {
    setOldPinNeeded(await hasPin());
    const first = await needsSetup();
    if (!first) { const l = await listActive(); setPeople(l); if (l.length === 1) setWho(l[0]); }
    setSetup(first);
  })().catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!wait) return undefined;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [wait > 0]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || wait) return;
    setBusy(true);
    const lockFor = (ms) => { if (ms) { setNow(Date.now()); setUntil(Date.now() + ms); } };
    try {
      if (setup) {
        if (f.pin !== f.again) { setError(t('pinMismatch')); return; }
        onDone(await createFirstAdmin(f.name, f.pin, f.old));
      } else {
        const r = await signIn(who.id, f.pin);
        if (r.ok) onDone(r.user);
        else { setError(t('wrongPin')); setF((o) => ({ ...o, pin: '' })); lockFor(r.waitMs); }
      }
    } catch (err) { setError(t(err.code || err.message)); lockFor(err.waitMs); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 p-6 text-white safe-top">
      <button className="flex items-center gap-2 self-end rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}><Languages size={18} />{t('langSwitch')}</button>
      <div className="m-auto w-full max-w-sm py-6">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-white/10 ring-2 ring-sky-300/40"><ShieldCheck size={44} className="text-sky-300" /></div>
        <h1 className="mt-4 text-center text-2xl font-black">{t('appName')}</h1>
        {setup === null ? null : setup ? (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <h2 className="text-lg font-bold">{t('setupTitle')}</h2>
            <p className="text-sm text-sky-100">{t('setupText')}</p>
            {oldPinNeeded && <Pin label={t('setupOldPin')} value={f.old} onChange={set('old')} testId="setup-old" />}
            <label className="block text-sky-100"><span className="mb-1 flex items-center gap-2 text-sm"><UserRound size={16} />{t('userName')}</span>
              <input dir="auto" value={f.name} data-testid="setup-name" onChange={(e) => set('name')(e.target.value)} className="w-full rounded-xl px-4 py-3.5 text-navy-900 outline-none" /></label>
            <Pin label={t('newPin')} value={f.pin} onChange={set('pin')} testId="setup-pin" />
            <Pin label={t('confirmPin')} value={f.again} onChange={set('again')} testId="setup-again" />
            <p className="text-sm text-amber-200">{t('setupKeepPin')}</p>
            <button className="btn-primary w-full !bg-sky-500" disabled={busy || !!wait} data-testid="setup-go">{t('create')}</button>
          </form>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            {people.length > 1 && <p className="text-sm text-sky-100">{t('chooseAccount')}</p>}
            <div className="max-h-[40vh] space-y-2 overflow-y-auto">
              {people.map((p) => (
                <button type="button" key={p.id} onClick={() => { setWho(p); setUntil(0); set('pin')(''); }} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-start ${who?.id === p.id ? 'bg-white text-navy-900' : 'bg-white/10'}`}>
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-sky-500 font-black text-white">{p.name[0]}</span>
                  <span className="min-w-0 flex-1 truncate font-bold" dir="auto">{p.name}</span><span className="text-xs opacity-70">{t(p.role === 'admin' ? 'roleAdmin' : 'roleUser')}</span>
                </button>
              ))}
            </div>
            {who && <Pin label={t('yourPin')} value={f.pin} onChange={set('pin')} disabled={!!wait} testId="signin-pin" />}
            {who && <button className="btn-primary w-full !bg-sky-500" disabled={busy || !!wait || !f.pin} data-testid="signin-go">{t(busy ? 'loading' : 'signIn')}</button>}
          </form>
        )}
        {wait > 0 ? <p className="mt-3 text-center font-bold text-amber-300">{t('tooManyTries')} <span dir="ltr">{wait}s</span></p> : error && <p className="mt-3 text-center font-bold text-red-300" role="alert">{error}</p>}
      </div>
    </div>
  );
}
