import { useEffect, useState } from 'react';
import { DatabaseBackup, Upload, History, Info } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, ConfirmDialog, TextField } from '../components/ui';
import { closeDb, getDb, isNative } from '../db/database';
import { dashboardCounts } from '../db/firRepo';
import { PoliceNative } from '../native/policeNative';
import { fileStamp, stamp } from '../utils/format';
import { keepAccount, logBackup, ownAccount } from '../db/usersRepo';

// Backup metadata is kept outside the database so restoring an old file doesn't rewind it.
const META_KEY = 'last_backup';

export default function Backup({ notify, onRestored }) {
  const { t } = useLang();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [unlock, setUnlock] = useState(null); // password for an encrypted file that was picked
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState(() => JSON.parse(localStorage.getItem(META_KEY) || 'null'));
  const [autos, setAutos] = useState([]);
  const [pending, setPending] = useState(null); // { source, name, firCount, misaalCount, current }

  const loadAutos = () => PoliceNative.listAutoBackups().then((r) => setAutos(r.backups || [])).catch(() => {});
  useEffect(() => { loadAutos(); }, []);

  async function createBackup() {
    if (pw.length < 8) return notify(t('encShort'), true);
    if (pw !== pw2) return notify(t('encMismatch'), true);
    await logBackup('backup');
    setBusy(true);
    const filename = `police_records_backup_${fileStamp()}.prb`;
    try {
      await closeDb(); // flush and release the file before copying
      const res = await PoliceNative.saveDatabase({ filename, password: pw });
      if (res.saved) {
        const m = { at: new Date().toISOString(), name: res.displayName || filename, location: res.location || '' };
        localStorage.setItem(META_KEY, JSON.stringify(m));
        setMeta(m);
        setPw(''); setPw2('');
        notify(`${t('backupDone')}: ${m.name}`);
      } else notify(t('cancelled'));
    } catch (e) {
      notify(e.message || String(e), true);
    } finally {
      await getDb();
      setBusy(false);
    }
  }

  async function prepareRestore(source, name, password) {
    setBusy(true);
    try {
      const info = password ? await PoliceNative.unlockBackup({ password }) : source === 'picked' ? await PoliceNative.pickBackup() : await PoliceNative.validateAuto({ name });
      if (info.cancelled) { notify(t('cancelled')); return; }
      if (info.encrypted) { setUnlock(''); return; }
      if (info.wrongPassword) { notify(t('encWrong'), true); return; }
      setUnlock(null);
      if (!info.valid) { notify(`${t('invalidBackup')} ${info.error || ''}`, true); return; }
      const current = await dashboardCounts();
      setPending({ source, name, firCount: info.firCount, misaalCount: info.misaalCount, current });
    } catch (e) {
      notify(e.message || String(e), true);
    } finally { setBusy(false); }
  }

  async function doRestore() {
    const p = pending;
    setPending(null);
    setBusy(true);
    const me = await ownAccount();
    let ok = false;
    try {
      await closeDb();
      await PoliceNative.restoreFrom({ source: p.source, name: p.name || '' });
      ok = true;
    } catch (e) {
      notify(e.message || String(e), true);
    }
    try {
      await getDb(); // reopens (and upgrades an older backup's structure if needed)
      if (ok) await keepAccount(me); // the Admin who restores can always sign in afterwards
      const c = await dashboardCounts();
      if (c.totalFir === p.firCount && c.totalMisaal === p.misaalCount) {
        notify(`${t('restoreDone')}: FIR ${c.totalFir} · Misaal ${c.totalMisaal}`);
      } else {
        notify(`Check counts: FIR ${c.totalFir}/${p.firCount}, Misaal ${c.totalMisaal}/${p.misaalCount}`, true);
      }
    } catch (e) {
      notify(`${t('dbError')}: ${e.message}`, true);
    } finally {
      loadAutos();
      setBusy(false);
      if (ok) onRestored();
    }
  }

  return (
    <div className="space-y-4 p-3 pb-10">
      <p className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"><Info size={18} className="shrink-0" />{t('noSync')}</p>
      {!isNative && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">Backup/restore work in the Android app only (this is the browser preview).</p>}

      <Section title={t('backupTitle')} icon={<DatabaseBackup size={20} />}>
        <p className="text-[15px] text-slate-600">{t('backupDesc')}</p>
        <div className="rounded-xl bg-sky-50 p-3 text-sm">
          <div><b>{t('lastBackup')}:</b> <span dir="ltr">{meta ? stamp(meta.at) : t('never')}</span></div>
          {meta && <div className="break-all"><b>{t('lastBackupLoc')}:</b> <span dir="ltr">{meta.location || meta.name}</span></div>}
        </div>
        <p className="text-sm text-slate-600">{t('encText')}</p>
        <TextField label={t('encPassword')} type="password" dir="ltr" value={pw} onChange={setPw} testId="backup-pw" />
        <TextField label={t('encRepeat')} type="password" dir="ltr" value={pw2} onChange={setPw2} testId="backup-pw2" />
        <button className="btn-primary w-full" disabled={busy} onClick={createBackup} data-testid="backup-create"><DatabaseBackup size={22} />{t('createBackup')}</button>
        {busy && <p className="text-center text-sm font-semibold text-sky-800" data-testid="backup-wait">{t('encWait')}</p>}
      </Section>

      <Section title={t('restoreTitle')} icon={<Upload size={20} />}>
        <p className="text-[15px] text-slate-600">{t('restoreDesc')}</p>
        <button className="btn-secondary w-full" disabled={busy} onClick={() => prepareRestore('picked')}><Upload size={22} />{t('chooseBackup')}</button>
        {unlock !== null && (
          <div className="space-y-3 rounded-xl bg-sky-50 p-3">
            <TextField label={t('encOpen')} type="password" dir="ltr" value={unlock} onChange={setUnlock} testId="restore-pw" />
            <button className="btn-primary w-full" disabled={busy || !unlock} onClick={() => prepareRestore('picked', '', unlock)} data-testid="restore-unlock">{t('open')}</button>
          </div>
        )}
      </Section>

      <Section title={t('autoBackups')} icon={<History size={20} />}>
        <p className="text-sm text-slate-600">{t('autoBackupsDesc')}</p>
        {autos.length === 0 && <p className="text-sm text-slate-400">—</p>}
        {autos.map((a) => (
          <div key={a.name} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
            <div className="min-w-0 text-sm" dir="ltr">
              <div className="truncate font-semibold text-navy-900">{a.name}</div>
              <div className="text-slate-500">{stamp(new Date(a.modified).toISOString())} · {(a.size / 1024).toFixed(0)} KB</div>
            </div>
            <button className="rounded-lg bg-sky-100 px-3 py-2 text-sm font-bold text-navy-900" disabled={busy} onClick={() => prepareRestore('auto', a.name)}>{t('restoreFromAuto')}</button>
          </div>
        ))}
      </Section>

      <ConfirmDialog
        open={!!pending}
        danger
        title={t('restoreConfirm')}
        body={pending && (
          <div className="space-y-2">
            <p><b>{t('backupContains')}:</b> FIR {pending.firCount} · Misaal {pending.misaalCount}</p>
            <p><b>{t('currentContains')}:</b> FIR {pending.current.totalFir} · Misaal {pending.current.totalMisaal}</p>
          </div>
        )}
        confirmLabel={t('restoreNow')}
        cancelLabel={t('cancel')}
        onCancel={() => setPending(null)}
        onConfirm={doRestore}
      />
    </div>
  );
}
