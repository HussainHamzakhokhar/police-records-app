import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, Languages, X, Home } from 'lucide-react';
import { useLang } from '../i18n';
import { isoToDisplay, maskDate } from '../utils/format';
import { ANY_DATE, addDays, checkStoredDate, dateMessage, expandDate, longDate, today } from '../utils/dates';

export function TopBar({ title, onBack, onHome, right }) {
  const { t, lang, setLang } = useLang();
  const BackIcon = lang === 'ur' ? ArrowRight : ArrowLeft;
  return (
    <header className="sticky top-0 z-30 bg-navy-900 text-white shadow-lg safe-top">
      <div className="flex items-center gap-2 px-3 h-14">
        {onBack && (
          <button onClick={onBack} aria-label={t('back')} className="icon-btn">
            <BackIcon size={24} />
          </button>
        )}
        <h1 className="flex-1 truncate text-lg font-bold">{title}</h1>
        {right}
        {onHome && (
          <button onClick={onHome} aria-label={t('home')} className="icon-btn">
            <Home size={22} />
          </button>
        )}
        <button
          onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}
          className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold active:bg-white/25"
        >
          <Languages size={16} />
          <span className={lang === 'en' ? 'font-urdu' : ''}>{t('langSwitch')}</span>
        </button>
      </div>
    </header>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="sticky top-14 z-20 flex bg-navy-800 px-2 pb-2">
      {tabs.map((tb) => (
        <button
          key={tb.value}
          onClick={() => onChange(tb.value)}
          className={`flex-1 rounded-xl py-3 text-base font-bold transition ${
            value === tb.value ? 'bg-white text-navy-900 shadow' : 'text-sky-100'
          }`}
        >
          <span className="inline-flex items-center gap-2">{tb.icon}{tb.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Section({ title, icon, children, tone = 'default', step }) {
  return (
    <section className={`card ${tone === 'soft' ? 'bg-sky-50/70' : ''}`}>
      {title && (
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-navy-900">
          {step != null && <span className="grid h-7 w-7 place-items-center rounded-full bg-navy-900 text-xs text-white">{step}</span>}
          {icon && <span className="text-sky-600">{icon}</span>}
          <span>{title}</span>
        </h2>
      )}
      <div className="space-y-3">{children}</div>
    </section>
  );
}

// flag marks fields filled by document scanning: 'ok' | 'low' (please check) | 'missing'
const FLAG_BORDER = { low: '!border-amber-400 !bg-amber-50', missing: '!border-red-300 !bg-red-50', ok: '!border-emerald-300' };
const HINT_TONE = { low: 'text-amber-700', missing: 'text-red-600', ok: 'text-emerald-700' };

export function TextField({ label, value, onChange, type = 'text', inputMode, multiline, rows, placeholder, dir, flag, hint, testId, format, check }) {
  const C = multiline ? 'textarea' : 'input';
  const { t } = useLang();
  const [focused, setFocused] = useState(false);
  const before = useRef(null);
  const problem = !focused && check ? check(value) : null;
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <C
        className={`field-input ${multiline ? 'min-h-[84px]' : ''} ${FLAG_BORDER[flag] || ''}`}
        data-testid={testId}
        rows={multiline ? rows : undefined}
        type={multiline ? undefined : type}
        inputMode={inputMode}
        value={value ?? ''}
        placeholder={placeholder}
        dir={dir || 'auto'}
        onChange={(e) => onChange(e.target.value)}
        onFocus={check || format ? () => { before.current = value; setFocused(true); } : undefined}
        onBlur={check || format ? () => {
          setFocused(false);
          if (format && value && value !== before.current && format(value) !== value) onChange(format(value));
        } : undefined}
      />
      {problem && <span className="mt-1 block text-xs font-semibold text-amber-700" role="status">{t(problem)}</span>}
      {hint && <span className={`mt-1 block text-xs font-semibold ${HINT_TONE[flag] || HINT_TONE.ok}`}>{hint}</span>}
    </label>
  );
}

// Manual typing (DD-MM-YYYY) AND a calendar picker. Never pre-fills today's date.
// Future dates are refused. A wrong date stays visible (in red) until it is corrected.
export function DateField({ label, value, onChange, flag, hint, allowFuture, from }) {
  const max = allowFuture ? ANY_DATE : today();
  const { t, lang } = useLang();
  const [text, setText] = useState(isoToDisplay(value));
  const pickerRef = useRef(null);
  const [used, setUsed] = useState(false); // once opened, the line below keeps its height so that nothing jumps
  useEffect(() => {
    setText(isoToDisplay(value));
  }, [value]);

  const commit = (txt) => {
    if (!txt) { onChange(''); return; }
    const r = expandDate(txt, max);
    onChange(r.ok ? r.iso : txt);
    if (r.ok) setText(isoToDisplay(r.iso));
  };
  const check = checkStoredDate(value, max);
  const error = check.ok ? null : dateMessage(check.reason, lang);
  // what the typed text will be understood as, shown before it is saved
  const typed = text && text !== isoToDisplay(value) ? expandDate(text, max) : null;
  const meant = typed ? (typed.ok ? typed.iso : null) : (check.ok && value) || null;
  const now = today();
  const base = from && checkStoredDate(from, ANY_DATE).ok ? from : now;
  const quick = from !== undefined ? [1, 7, 14].map((n) => [`+${n} ${t(n === 1 ? 'day' : 'days')}`, addDays(base, n)]) : [[t('today'), now], [t('yesterday'), addDays(now, -1)]];
  const openPicker = () => {
    const el = pickerRef.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.click(); }
  };
  return (
    <div>
      <span className="field-label">{label}</span>
      <div className={`flex items-stretch overflow-hidden rounded-xl border-2 bg-white ${error ? 'border-red-500' : flag && flag !== 'ok' ? 'border-amber-400 bg-amber-50' : 'border-slate-200 focus-within:border-sky-500'}`}>
        <input
          className="min-w-0 flex-1 bg-transparent px-3 py-3 text-base outline-none"
          dir="ltr"
          inputMode="numeric"
          placeholder={t('datePlaceholder')}
          value={text}
          onChange={(e) => {
            const v = maskDate(e.target.value, text);
            setText(v);
            if (v.length === 10) commit(v);
            else if (v === '') commit('');
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(text); }}
          onFocus={(e) => { setUsed(true); e.target.select(); }}
          onBlur={() => { if (text !== isoToDisplay(value)) commit(text); }}
        />
        {text && (
          <button type="button" aria-label={t('clearDate')} onClick={() => { setText(''); commit(''); }} className="px-2 text-slate-400 active:text-red-500">
            <X size={20} />
          </button>
        )}
        <button type="button" aria-label={t('pickDate')} onClick={openPicker} className="relative bg-sky-100 px-4 text-navy-800 active:bg-sky-200">
          <CalendarDays size={22} />
          <input
            ref={pickerRef}
            type="date"
            tabIndex={-1}
            className="pointer-events-none absolute inset-0 opacity-0"
            max={allowFuture ? undefined : max}
            value={(check.ok && value) || ''}
            onChange={(e) => onChange(e.target.value)}
          />
        </button>
      </div>
      {!error && (used || value) && (
        <div className="mt-1 flex min-h-[34px] flex-wrap items-center gap-2 text-sm" data-testid="date-help">
          {meant ? <span className="font-semibold text-emerald-700"><bdi>{longDate(meant, lang)}</bdi></span>
            : text ? <span className="text-slate-500">{t('dateShort')}</span>
              : quick.map(([label, iso]) => <button key={label} type="button" className="chip" onClick={() => onChange(iso)}>{label}</button>)}
        </div>
      )}
      {error && <p className="mt-1 text-sm font-semibold text-red-600" role="alert">{error} (DD-MM-YYYY)</p>}
      {!error && hint && <span className={`mt-1 block text-xs font-semibold ${HINT_TONE[flag] || HINT_TONE.ok}`}>{hint}</span>}
    </div>
  );
}

// Big tappable option cards. Tapping the selected card again clears it.
export function ChoiceCards({ options, value, onChange, cols = 2 }) {
  return (
    <div className={`grid gap-2 ${cols === 3 ? 'grid-cols-3' : cols === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            type="button"
            key={o.value}
            onClick={() => onChange(on ? '' : o.value)}
            className={`flex min-h-[56px] items-center gap-2 rounded-xl border-2 px-3 py-2 text-start text-[15px] font-semibold leading-snug transition ${
              on ? 'border-navy-800 bg-navy-900 text-white shadow-md' : 'border-slate-200 bg-white text-navy-900 active:bg-sky-50'
            }`}
          >
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-sky-300 bg-sky-400' : 'border-slate-300'}`}>
              {on && <Check size={14} strokeWidth={3} />}
            </span>
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CheckRow({ label, checked, onChange }) {
  return (
    <button
      type="button"
      onClick={() => onChange(checked ? 0 : 1)}
      className={`flex w-full items-center gap-3 rounded-xl border-2 px-3 py-3 text-start text-[15px] font-semibold ${
        checked ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-navy-900'
      }`}
    >
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border-2 ${checked ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>
        {checked ? <Check size={18} strokeWidth={3} /> : null}
      </span>
      <span>{label}</span>
    </button>
  );
}

export function Badge({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-sky-100 text-sky-800',
    navy: 'bg-navy-900 text-white',
    red: 'bg-red-100 text-red-800',
  };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${tones[tone]}`}>{children}</span>;
}

export function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div className={`rounded-2xl px-5 py-3 text-base font-semibold text-white shadow-2xl ${toast.error ? 'bg-red-600' : 'bg-navy-900'}`}>
        {toast.text}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, danger, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h3 className="text-lg font-bold text-navy-900">{title}</h3>
        {body && <div className="mt-2 text-[15px] text-slate-700">{body}</div>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button className="btn-secondary" onClick={onCancel}>{cancelLabel}</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function KV({ label, value }) {
  const { t } = useLang();
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-500">{label}</span>
      <span className={`text-end text-[15px] font-semibold ${empty ? 'text-slate-300' : 'text-navy-900'}`}>{empty ? t('dash') : value}</span>
    </div>
  );
}

// Unusual values found before saving. The user can go back or save them as they are.
export function CheckDialog({ items, onFix, onSave }) {
  const { t } = useLang();
  return (
    <ConfirmDialog open={!!items?.length} title={t('chkTitle')} cancelLabel={t('chkFix')} confirmLabel={t('chkSave')} onCancel={onFix} onConfirm={onSave}
      body={<ul className="max-h-[50vh] space-y-2 overflow-y-auto" data-testid="check-list">{(items || []).map((x, i) => <li key={i} className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">{t(x.msg)}{x.who ? <b className="block"><bdi>{x.who}</bdi></b> : null}</li>)}</ul>} />
  );
}
