import { useEffect, useState } from 'react';
import { Eye, FileText, Loader2, MessageCircle, Share2, X } from 'lucide-react';
import { useLang } from '../i18n';
import { PoliceNative } from '../native/policeNative';

// Makes the PDF as soon as it opens, then offers View / Share / WhatsApp.
// load() returns { html, filename }.
export default function PdfSheet({ load, onClose, notify }) {
  const { t } = useLang();
  const [state, setState] = useState({ loading: true, error: null, pdf: null });
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const pdf = await PoliceNative.generatePdf(await load());
        if (live) setState({ loading: false, error: null, pdf });
      } catch (e) {
        if (live) setState({ loading: false, error: e.message || String(e), pdf: null });
      }
    })();
    return () => { live = false; };
  }, []);

  const act = async (kind) => {
    setBusy(kind);
    try {
      const { name, title } = state.pdf;
      if (kind === 'view') await PoliceNative.viewPdf({ name });
      else {
        const r = await PoliceNative.sharePdf({ name, title: title || name, whatsapp: kind === 'whatsapp' });
        if (kind === 'whatsapp' && r?.fallback) notify(t('whatsappMissing'), true);
      }
    } catch (e) {
      notify(e.message || String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const { pdf } = state;
  const actions = [
    ['view', 'btn-secondary', Eye, 'pdfView'],
    ['share', 'btn-primary', Share2, 'pdfShare'],
    ['whatsapp', 'btn-primary !bg-emerald-600', MessageCircle, 'pdfWhatsapp'],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={onClose} data-testid="pdf-sheet">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold text-navy-900"><FileText size={22} className="text-sky-600" />{t('pdfTitle')}</h3>
          <button aria-label={t('cancel')} className="icon-btn !text-slate-500" onClick={onClose}><X size={22} /></button>
        </div>
        {state.loading && <p className="mt-5 flex items-center justify-center gap-2 py-6 text-slate-600"><Loader2 className="animate-spin" />{t('pdfMaking')}</p>}
        {state.error && <p className="mt-4 rounded-xl bg-red-100 p-3 text-red-800">{t('pdfFailed')}: {state.error}</p>}
        {pdf && (
          <div className="mt-4 grid gap-3">
            <p className="break-all text-center text-sm text-slate-500" dir="ltr">
              {pdf.name}{pdf.pages ? ` · ${pdf.pages} p` : ''}{pdf.size ? ` · ${Math.max(1, Math.round(pdf.size / 1024))} KB` : ''}
            </p>
            {actions.map(([kind, cls, Icon, label]) => (
              <button key={kind} className={`${cls} w-full text-lg`} disabled={!!busy} onClick={() => act(kind)} data-testid={`pdf-${kind}`}>
                {busy === kind ? <Loader2 size={22} className="animate-spin" /> : <Icon size={22} />}{t(label)}
              </button>
            ))}
            <p className="text-center text-xs text-slate-500">{t('pdfShareNote')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
