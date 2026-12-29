import { FileText, FolderArchive, LayoutDashboard, Settings, ShieldCheck, FileBarChart, Users } from 'lucide-react';
import { useLang } from '../i18n';

export const NAV = [
  ['home', 'navHome', LayoutDashboard], ['fir', 'navFir', FileText], ['misaal', 'navMisaal', FolderArchive],
  ['accused', 'navAccused', Users], ['reports', 'navReports', FileBarChart], ['settings', 'navSettings', Settings],
];

// Bottom bar on phones, side bar on tablets and computers.
export default function AppShell({ active, onGo, bottom, children }) {
  const { t } = useLang();
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-navy-900 p-4 text-white lg:flex">
        <div className="mb-6 flex items-center gap-3 px-2 pt-2"><ShieldCheck size={32} className="text-sky-300" /><b className="text-lg leading-tight">{t('appName')}</b></div>
        {NAV.map(([k, label, Icon]) => (
          <button key={k} onClick={() => onGo(k)} aria-current={active === k ? 'page' : undefined}
            className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-3 text-start font-semibold ${active === k ? 'bg-white/15 text-white' : 'text-sky-100/80 hover:bg-white/10'}`}><Icon size={20} />{t(label)}</button>
        ))}
      </aside>
      <div className={`min-w-0 flex-1 ${bottom ? 'pb-20 lg:pb-0' : ''}`}>{children}</div>
      {bottom && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white nav-safe lg:hidden" data-testid="bottom-nav">
          {NAV.map(([k, label, Icon]) => (
            <button key={k} onClick={() => onGo(k)} aria-current={active === k ? 'page' : undefined}
              className={`flex min-w-0 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-bold leading-tight ${active === k ? 'text-sky-700' : 'text-slate-500'}`}>
              <span className={`grid h-7 w-11 place-items-center rounded-full ${active === k ? 'bg-sky-100' : ''}`}><Icon size={20} /></span>
              <span className="max-w-full truncate">{t(label)}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
