import { useEffect, useState } from 'react';
import { Camera, History, UserPlus, Users } from 'lucide-react';
import { useLang } from '../i18n';
import { Badge, ChoiceCards, Section, TextField } from './ui';
import { addUser, captureMode, listUsers, resetPin, setActive, setCaptureMode } from '../db/usersRepo';
import { recentAudit } from '../db/audit';
import { isoToDisplay, stamp } from '../utils/format';
import { currentUser } from '../db/session';

const digits = (v) => v.replace(/\D/g, '').slice(0, 8);
const show = (v) => (v === null || v === '' ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? isoToDisplay(v) : String(v).slice(0, 80));

export function AuditList({ rows }) {
  const { t } = useLang();
  if (!rows.length) return <p className="text-sm text-slate-400">{t('auditEmpty')}</p>;
  return (
    <ul className="divide-y divide-slate-100" data-testid="audit-list">
      {rows.map((r) => (
        <li key={r.id} className="py-2 text-sm">
          <b className="text-navy-900">{t(`act_${r.action}`)} · {t(`ent_${r.entity}`)}{r.entity_id ? ` ${r.entity_id}` : ''}</b>
          <span className="block text-xs text-slate-500">{r.user_name || '—'} · <span dir="ltr">{stamp(r.at)}</span></span>
          {Object.entries(r.details).slice(0, 12).map(([k, v]) => <span key={k} className="block text-xs text-slate-600" dir="auto">{k.replace(/_/g, ' ')}: {Array.isArray(v) ? `${show(v[0])} → ${show(v[1])}` : show(v)}</span>)}
        </li>
      ))}
    </ul>
  );
}

export default function AdminSettings({ notify, onCapture }) {
  const { t } = useLang();
  const [users, setUsers] = useState([]);
  const [mode, setMode] = useState('off');
  const [log, setLog] = useState(null);
  const [f, setF] = useState(null); // new user
  const [pinFor, setPinFor] = useState(null);
  const [pin, setPin] = useState('');
  const load = () => listUsers().then(setUsers);
  useEffect(() => { load(); captureMode().then(setMode); }, []);
  const go = async (fn, done) => { try { await fn(); if (done) notify(t(done)); } catch (e) { notify(t(e.code || e.message), true); } };
  return (
    <>
      <Section title={t('users')} icon={<Users size={20} />}>
        <p className="text-sm text-slate-600">{t('usersText')}</p>
        {users.map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 p-3" data-testid="user-row">
            <div className="flex items-center justify-between gap-2"><b dir="auto" className={u.active ? '' : 'text-slate-400'}>{u.name}</b><Badge tone={!u.active ? 'slate' : u.role === 'admin' ? 'navy' : 'blue'}>{t(u.active ? (u.role === 'admin' ? 'roleAdmin' : 'roleUser') : 'disabled')}</Badge></div>
            {u.id !== currentUser()?.id && (
              <div className="mt-2 flex gap-2">
                <button className="chip" onClick={() => { setPin(''); setPinFor(pinFor === u.id ? null : u.id); }}>{t('resetPin')}</button>
                <button className="chip" onClick={() => go(async () => { await setActive(u.id, !u.active); await load(); }, 'saved')}>{t(u.active ? 'disable' : 'enable')}</button>
              </div>
            )}
            {pinFor === u.id && <div className="mt-2 flex items-end gap-2"><div className="flex-1"><TextField label={t('newPin')} type="password" inputMode="numeric" dir="ltr" value={pin} onChange={(v) => setPin(digits(v))} /></div><button className="btn-primary !px-4" onClick={() => go(async () => { await resetPin(u.id, pin); setPinFor(null); }, 'pinSaved')}>{t('save')}</button></div>}
          </div>
        ))}
        {f ? (
          <div className="space-y-3 rounded-xl bg-sky-50 p-3">
            <TextField label={t('userName')} value={f.name} onChange={(v) => setF({ ...f, name: v })} testId="user-name" />
            <TextField label={t('newPin')} type="password" inputMode="numeric" dir="ltr" value={f.pin} onChange={(v) => setF({ ...f, pin: digits(v) })} testId="user-pin" />
            <ChoiceCards value={f.role} onChange={(v) => v && setF({ ...f, role: v })} options={[{ value: 'user', label: t('roleUser') }, { value: 'admin', label: t('roleAdmin') }]} />
            <div className="grid grid-cols-2 gap-2"><button className="btn-secondary" onClick={() => setF(null)}>{t('cancel')}</button><button className="btn-primary" data-testid="user-save" onClick={() => go(async () => { await addUser(f.name, f.role, f.pin); setF(null); await load(); }, 'userAdded')}>{t('create')}</button></div>
          </div>
        ) : <button className="btn-ghost" onClick={() => setF({ name: '', pin: '', role: 'user' })} data-testid="user-add"><UserPlus size={18} />{t('addUser')}</button>}
      </Section>
      <Section title={t('captureTitle')} icon={<Camera size={20} />}>
        <p className="text-sm text-slate-600">{t('captureText')}</p>
        <div data-testid="capture-mode"><ChoiceCards cols={1} value={mode} onChange={(v) => v && go(async () => { await setCaptureMode(v); setMode(v); await onCapture(); }, 'saved')} options={[{ value: 'off', label: t('captureOff') }, { value: 'admin', label: t('captureAdmin') }, { value: 'all', label: t('captureAll') }]} /></div>
      </Section>
      <Section title={t('auditTitle')} icon={<History size={20} />}>
        {log ? <AuditList rows={log} /> : <button className="btn-secondary w-full" onClick={() => go(async () => setLog(await recentAudit()))} data-testid="audit-show">{t('auditShow')}</button>}
      </Section>
    </>
  );
}
