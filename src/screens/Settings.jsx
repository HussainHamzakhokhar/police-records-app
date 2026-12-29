import { useEffect, useState } from 'react';
import { Languages, Lock, FlaskConical, Info } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField, ConfirmDialog } from '../components/ui';
import { hasPin, setPin, removePin, checkPin, addDemoRecords, removeDemoRecords } from '../db/settingsRepo';
import { PoliceNative } from '../native/policeNative';
import OnlineOcrSettings from '../components/OnlineOcrSettings';

export default function Settings({ notify }) {
  const { t, lang, setLang } = useLang();
  const [pinOn, setPinOn] = useState(false);
  const [editing, setEditing] = useState(false); // false | 'set' | 'remove'
  const [cur, setCur] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [info, setInfo] = useState(null);
  const [confirmDemoDel, setConfirmDemoDel] = useState(false);

  useEffect(() => {
    hasPin().then(setPinOn);
    PoliceNative.dbInfo().then(setInfo).catch(() => {});
  }, []);

  const close = () => { setEditing(false); setCur(''); setP1(''); setP2(''); };

  // when a PIN is already set, the current PIN must be entered to change or remove it
  async function currentPinOk() {
    if (!pinOn) return true;
    const r = await checkPin(cur);
    if (r.ok) return true;
    setCur('');
    notify(r.waitMs ? `${t('tooManyTries')} ${Math.ceil(r.waitMs / 1000)}s` : t('wrongPin'), true);
    return false;
  }

  async function savePin() {
    if (!/^\d{4,8}$/.test(p1)) return notify(t('pinShort'), true);
    if (p1 !== p2) return notify(t('pinMismatch'), true);
    if (!(await currentPinOk())) return;
    await setPin(p1);
    setPinOn(true); close();
    notify(t('pinSaved'));
  }

  async function doRemovePin() {
    if (!(await currentPinOk())) return;
    await removePin();
    setPinOn(false); close();
    notify(t('pinRemoved'));
  }

  return (
    <div className="space-y-4 p-3 pb-10">
      <Section title={t('language')} icon={<Languages size={20} />}>
        <div className="grid grid-cols-2 gap-2">
          <button className={lang === 'en' ? 'btn-primary' : 'btn-secondary'} onClick={() => setLang('en')}>English</button>
          <button className={`${lang === 'ur' ? 'btn-primary' : 'btn-secondary'} font-urdu`} onClick={() => setLang('ur')}>اردو</button>
        </div>
      </Section>

      <Section title={t('pinTitle')} icon={<Lock size={20} />}>
        <p className="text-[15px] text-slate-600">{t('pinDesc')}</p>
        <p className={`font-bold ${pinOn ? 'text-emerald-700' : 'text-slate-500'}`}>{pinOn ? t('pinOn') : t('pinOff')}</p>
        {editing ? (
          <div className="space-y-3">
            {pinOn && <TextField label={t('currentPin')} value={cur} onChange={(v) => setCur(v.replace(/\D/g, '').slice(0, 8))} type="password" inputMode="numeric" dir="ltr" />}
            {editing === 'set' && (
              <>
                <TextField label={t('newPin')} value={p1} onChange={(v) => setP1(v.replace(/\D/g, '').slice(0, 8))} type="password" inputMode="numeric" dir="ltr" />
                <TextField label={t('confirmPin')} value={p2} onChange={(v) => setP2(v.replace(/\D/g, '').slice(0, 8))} type="password" inputMode="numeric" dir="ltr" />
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-secondary" onClick={close}>{t('cancel')}</button>
              {editing === 'set'
                ? <button className="btn-primary" onClick={savePin}>{t('setPin')}</button>
                : <button className="btn-primary !bg-red-600" onClick={doRemovePin}>{t('removePin')}</button>}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" onClick={() => setEditing('set')}>{pinOn ? t('changePin') : t('setPin')}</button>
            {pinOn && <button className="btn-secondary" onClick={() => setEditing('remove')}>{t('removePin')}</button>}
          </div>
        )}
        <p className="text-sm text-slate-500">{t('securityNote')}</p>
      </Section>

      <OnlineOcrSettings notify={notify} />

      <Section title={t('demoTitle')} icon={<FlaskConical size={20} />}>
        <p className="text-[15px] text-slate-600">{t('demoDesc')}</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={async () => { try { await addDemoRecords(); notify(t('demoAdded')); } catch (e) { notify(e.message, true); } }}>{t('addDemo')}</button>
          <button className="btn-secondary !text-red-600" onClick={() => setConfirmDemoDel(true)}>{t('removeDemo')}</button>
        </div>
      </Section>

      <Section title={t('about')} icon={<Info size={20} />}>
        <p className="text-[15px] text-slate-600">{t('aboutText')}</p>
        <p className="text-sm text-slate-500">{t('version')}: 2.0 beta 1</p>
        <p className="text-xs text-slate-400" dir="ltr">HussainDevelopersCompany</p>
        {info && <p className="break-all text-xs text-slate-400" dir="ltr">{t('dbLocation')}: {info.path}{info.size ? ` (${(info.size / 1024).toFixed(0)} KB)` : ''}</p>}
      </Section>

      <ConfirmDialog open={confirmDemoDel} danger title={t('removeDemo')} body="DEMO-…" confirmLabel={t('confirm')} cancelLabel={t('cancel')}
        onCancel={() => setConfirmDemoDel(false)}
        onConfirm={async () => { setConfirmDemoDel(false); await removeDemoRecords(); notify(t('demoRemoved')); }} />
    </div>
  );
}
