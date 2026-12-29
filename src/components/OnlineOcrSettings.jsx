import { useEffect, useState } from 'react';
import { CloudUpload } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField } from './ui';
import { onlineConfig, pairServer, testServer, unpairServer } from '../ocr/online';

export default function OnlineOcrSettings({ notify }) {
  const { t } = useLang();
  const [url, setUrl] = useState(null);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { onlineConfig().then((c) => setUrl(c?.url || null)).catch(() => {}); }, []);
  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (e) { notify(e.code ? t(`onlineErr_${e.code}`) : e.message, true); } finally { setBusy(false); }
  };
  return (
    <Section title={t('onlineTitle')} icon={<CloudUpload size={20} />}>
      <p className="text-[15px] text-slate-600">{t('onlineDesc')}</p>
      {url ? (
        <>
          <p className="break-all font-bold text-emerald-700">{t('onlineConnected')}: <span dir="ltr">{url}</span></p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-secondary" disabled={busy} onClick={() => run(async () => { const ok = await testServer(); notify(t(ok ? 'onlineTestOk' : 'onlineTestStarting'), !ok); })}>{t('onlineTest')}</button>
            <button className="btn-secondary !text-red-600" disabled={busy} onClick={() => run(async () => { await unpairServer(); setUrl(null); })}>{t('onlineDisconnect')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="font-bold text-slate-500">{t('onlineOff')}</p>
          <TextField label={t('onlineAddress')} value={address} onChange={setAddress} dir="ltr" placeholder="https://ocr.example.org" testId="server-address" />
          <TextField label={t('onlineCode')} value={code} onChange={setCode} dir="ltr" placeholder="XXXXX-XXXXX" testId="server-code" />
          <button className="btn-primary w-full" disabled={busy || !address.trim() || !code.trim()} data-testid="server-connect"
            onClick={() => run(async () => { setUrl(await pairServer(address, code)); setCode(''); notify(t('onlinePaired')); })}>{t(busy ? 'loading' : 'onlineConnect')}</button>
        </>
      )}
    </Section>
  );
}
