import { useEffect, useState } from 'react';
import { DatabaseBackup, Languages, Lock, FlaskConical, Info } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField, ConfirmDialog } from '../components/ui';
import { addDemoRecords, removeDemoRecords } from '../db/settingsRepo';
import { changeOwnPin, goodPin } from '../db/usersRepo';
import { currentUser, isAdmin } from '../db/session';
import AdminSettings from '../components/AdminSettings';
import { PoliceNative } from '../native/policeNative';
import OnlineOcrSettings from '../components/OnlineOcrSettings';

export default function Settings({ nav, notify, onCapture, onSignOut }) {
  const { t, lang, setLang } = useLang();
  const [editing, setEditing] = useState(false);
  const [cur, setCur] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [info, setInfo] = useState(null);
  const [confirmDemoDel, setConfirmDemoDel] = useState(false);
  const admin = isAdmin();
  useEffect(() => { PoliceNative.dbInfo().then(setInfo).catch(() => {}); }, []);
  const digits = (set) => (v) => set(v.replace(/\D/g, '').slice(0, 8));
  const close = () => { setEditing(false); setCur(''); setP1(''); setP2(''); };

  async function savePin() {
    if (!goodPin(p1)) return notify(t('pinShort'), true);
    if (p1 !== p2) return notify(t('pinMismatch'), true);
    try { await changeOwnPin(cur, p1); close(); notify(t('pinSaved')); } catch (e) {
      setCur('');
      notify(e.waitMs ? `${t('tooManyTries')} ${Math.ceil(e.waitMs / 1000)}s` : t(e.code || e.message), true);
    }
  }

  return (
    <div className="space-y-4 p-3 pb-10">
      <Section title={t('language')} icon={<Languages size={20} />}>
        <div className="grid grid-cols-2 gap-2">
          <button className={lang === 'en' ? 'btn-primary' : 'btn-secondary'} onClick={() => setLang('en')}>English</button>
          <button className={`${lang === 'ur' ? 'btn-primary' : 'btn-secondary'} font-urdu`} onClick={() => setLang('ur')}>اردو</button>
        </div>
      </Section>

      <Section title={t('myAccount')} icon={<Lock size={20} />}>
        <p className="font-bold text-navy-900"><span dir="auto">{currentUser()?.name}</span> · {t(admin ? 'roleAdmin' : 'roleUser')}</p>
        {editing ? (
          <div className="space-y-3">
            {[['currentPin', cur, setCur], ['newPin', p1, setP1], ['confirmPin', p2, setP2]].map(([k, v, set]) => <TextField key={k} label={t(k)} value={v} onChange={digits(set)} type="password" inputMode="numeric" dir="ltr" />)}
            <div className="grid grid-cols-2 gap-2"><button className="btn-secondary" onClick={close}>{t('cancel')}</button><button className="btn-primary" onClick={savePin}>{t('changePin')}</button></div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2"><button className="btn-secondary" onClick={() => setEditing(true)}>{t('changePin')}</button><button className="btn-secondary" onClick={onSignOut}>{t('signOut')}</button></div>
        )}
      </Section>

      {admin && <AdminSettings notify={notify} onCapture={onCapture} />}
      {admin && <button className="btn-secondary w-full" onClick={() => nav.push('backup')}><DatabaseBackup size={20} />{t('backupRestore')}</button>}

      {admin && <OnlineOcrSettings notify={notify} />}

      {admin && <Section title={t('demoTitle')} icon={<FlaskConical size={20} />}>
        <p className="text-[15px] text-slate-600">{t('demoDesc')}</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={async () => { try { await addDemoRecords(); notify(t('demoAdded')); } catch (e) { notify(e.message, true); } }}>{t('addDemo')}</button>
          <button className="btn-secondary !text-red-600" onClick={() => setConfirmDemoDel(true)}>{t('removeDemo')}</button>
        </div>
      </Section>}

      <Section title={t('about')} icon={<Info size={20} />}>
        <p className="text-[15px] text-slate-600">{t('aboutText')}</p>
        <p className="text-sm text-slate-500">{t('version')}: 2.0 beta 1</p>
        <p className="text-xs text-slate-400" dir="ltr">HussainDevelopersCompany</p>
        {info && <p className="break-all text-xs text-slate-400" dir="ltr">{t('dbLocation')}: {info.path}{info.size ? ` (${(info.size / 1024).toFixed(0)} KB)` : ''}</p>}
      </Section>

      <ConfirmDialog open={confirmDemoDel} danger title={t('removeDemo')} body="DEMO-…" confirmLabel={t('confirm')} cancelLabel={t('cancel')}
        onCancel={() => setConfirmDemoDel(false)}
        onConfirm={async () => { setConfirmDemoDel(false); try { await removeDemoRecords(); notify(t('demoRemoved')); } catch (e) { notify(t(e.code || e.message), true); } }} />
    </div>
  );
}
