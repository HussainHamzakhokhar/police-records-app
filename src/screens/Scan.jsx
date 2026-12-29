import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ChevronDown, CloudUpload, FileText, Image as ImageIcon, Maximize, Plus, RotateCcw, RotateCw, Save, ScanLine, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react';
import { useLang } from '../i18n';
import { Section, TextField, DateField, CheckDialog, CheckRow, ConfirmDialog } from '../components/ui';
import CropCanvas from '../components/CropCanvas';
import { emptyFir, saveFir, findDuplicateFir } from '../db/firRepo';
import { emptyMisaal, saveMisaal } from '../db/misaalRepo';
import { getSetting, setSetting } from '../db/settingsRepo';
import { isNative } from '../db/database';
import { PoliceNative } from '../native/policeNative';
import { checkStoredDate, dateMessage, today } from '../utils/dates';
import { recNo } from '../utils/format';
import { cnicProblem, firWarnings, formatCnic, formatPhone, formatTime, misaalWarnings, phoneProblem, timeProblem } from '../utils/checks';
import { cleanPage, findPage, fullQuad, loadImage, quadIsValid, rotate, straighten } from '../ocr/image';
import { LANGUAGES, readOffline } from '../ocr/offline';
import { onlineConfig, readOnline } from '../ocr/online';
import { extractFields } from '../ocr/fields';
import { fillForm, flagFor, mergeSecond } from '../ocr/review';

const FIR_KEYS = ['police_station', 'district', 'fir_number', 'dafa_muqadma', 'fir_date', 'fir_time', 'occurrence_date', 'occurrence_time', 'occurrence_place', 'complainant_name', 'complainant_father_name', 'complainant_address', 'complainant_phone', 'complainant_cnic', 'incident_description', 'io_details', 'police_officials'];
const MISAAL_KEYS = ['police_station', 'misaal_number', 'muqadma_number', 'record_date', 'subject'];
const OPTIONAL = new Set(['district', 'fir_time', 'occurrence_time', 'complainant_cnic', 'police_officials', 'phone', 'subject']);

export default function Scan({ kind = 'fir', nav, notify }) {
  const { t, lang } = useLang();
  const isFir = kind === 'fir';
  const [step, setStep] = useState('pick'); // pick → adjust → working → review → saved
  const [docLang, setDocLang] = useState('urd+eng');
  const [original, setOriginal] = useState(null);
  const [turns, setTurns] = useState(0);
  const [source, setSource] = useState(null);
  const [quad, setQuad] = useState(null);
  const [filter, setFilter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ stage: 'loading', progress: 0 });
  const [reading, setReading] = useState(null);
  const [form, setForm] = useState(null);
  const [meta, setMeta] = useState({});
  const [edited, setEdited] = useState(new Set());
  const [showRaw, setShowRaw] = useState(false);
  const [keepRaw, setKeepRaw] = useState(false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState(null);
  const [dupId, setDupId] = useState(null);
  const [unusual, setUnusual] = useState(null);
  const [online, setOnline] = useState(null); // { url } when a server is connected
  const [askConsent, setAskConsent] = useState(false);
  const [consent, setConsent] = useState(false);
  const [pdf, setPdf] = useState(null); // { page, pages }
  const page = useRef(null); // the straightened page
  const camera = useRef(null);
  const gallery = useRef(null);
  const abort = useRef(null);

  useEffect(() => { onlineConfig().then((c) => setOnline(c && { url: c.url })).catch(() => {}); }, []);
  useEffect(() => () => { abort.current?.abort(); PoliceNative.clearScanTemp().catch(() => {}); }, []);

  function open(canvas) {
    setOriginal(canvas); setTurns(0); setSource(canvas); setQuad(findPage(canvas)); setStep('adjust');
  }
  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { setPdf(null); open(await loadImage(file)); } catch (err) { notify(err.message || String(err), true); } finally { setBusy(false); }
  }
  async function openPdf(pageNo) {
    setBusy(true);
    try {
      const r = await PoliceNative.pdfPage(pageNo ? { page: pageNo } : {});
      if (r.cancelled) return;
      const blob = await (await fetch(`data:image/jpeg;base64,${r.jpeg}`)).blob();
      setPdf({ page: r.page, pages: r.pages });
      const canvas = await loadImage(blob);
      open(canvas);
      setQuad(fullQuad(canvas)); // a PDF page is already cut out
    } catch (err) { notify(err.message || String(err), true); } finally { setBusy(false); }
  }
  function turn(by) {
    const n = turns + by; const c = rotate(original, n);
    setTurns(n); setSource(c); setQuad(findPage(c));
  }
  const reset = () => {
    setStep('pick'); setOriginal(null); setSource(null); setReading(null); setForm(null); setMeta({}); setEdited(new Set());
    setChecked(false); setKeepRaw(false); setSavedId(null); setPdf(null); page.current = null;
  };

  async function extract() {
    if (!quadIsValid(quad, source)) { notify(t('scanBadCorners'), true); return; }
    setStep('working'); setProgress({ stage: 'prepare', progress: 0 });
    try {
      await new Promise((r) => setTimeout(r, 30)); // let the progress screen appear first
      page.current = straighten(source, quad);
      const result = await readOffline(filter ? cleanPage(page.current) : page.current, { lang: docLang, onProgress: setProgress });
      const { form: f, meta: m } = fillForm(isFir ? emptyFir() : emptyMisaal(), extractFields(result, { kind, today: today() }));
      if (!f.police_station) {
        const last = await getSetting('last_police_station').catch(() => null);
        if (last) { f.police_station = last; m.police_station = { value: last, conf: 0, how: 'last' }; }
      }
      setForm(f); setMeta(m); setEdited(new Set()); setChecked(false);
      setReading({ ...result, imageUrl: page.current.toDataURL('image/jpeg', 0.82) });
      setStep('review'); window.scrollTo(0, 0);
      PoliceNative.clearScanTemp().catch(() => {});
    } catch (err) {
      notify(`${t('scanFailed')}: ${err.message || err}`, true);
      setStep('adjust');
    }
  }

  async function improve() {
    setAskConsent(false);
    abort.current = new AbortController();
    setProgress({ stage: 'sending', progress: 0 }); setStep('working');
    try {
      const result = await readOnline(page.current, { consent, onProgress: setProgress, signal: abort.current.signal });
      const r = mergeSecond(form, meta, extractFields(result, { kind, today: today() }), edited);
      setForm(r.form); setMeta(r.meta); setChecked(false);
      setReading((old) => ({ ...result, imageUrl: old.imageUrl }));
      notify(t('onlineDone'));
    } catch (err) {
      // the offline result stays exactly as it was
      notify(`${t(`onlineErr_${err.code}`)} ${t('onlineKept')}`, err.code !== 'cancelled');
    } finally {
      setConsent(false); abort.current = null; setStep('review');
    }
  }

  const touch = (k) => { setEdited((s) => new Set(s).add(k)); setMeta((m) => { const n = { ...m }; delete n[k]; return n; }); };
  const set = (k) => (v) => { touch(k); setForm((f) => ({ ...f, [k]: v })); };
  const setAccused = (i, k) => (v) => { touch(`accused.${i}.${k}`); setForm((f) => ({ ...f, accused: f.accused.map((a, n) => (n === i ? { ...a, [k]: v } : a)) })); };
  const editAccusedList = (fn) => {
    setEdited((s) => new Set(s).add('accused.*'));
    setMeta((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('accused.'))));
    setForm((f) => ({ ...f, accused: fn(f.accused) }));
  };

  async function save(allowDuplicate = false, checked = false) {
    const rec = JSON.parse(JSON.stringify(form));
    if (isFir ? !rec.fir_number.trim() && !rec.complainant_name.trim() : !rec.misaal_number.trim() && !rec.muqadma_number.trim()) {
      notify(t(isFir ? 'needSomething' : 'needMisaal'), true); return;
    }
    const found = checked ? [] : isFir ? firWarnings(rec) : misaalWarnings(rec);
    if (found.length) { setUnusual(found); return; }
    if (keepRaw && reading.text) {
      const raw = `--- ${t('scanRawText')} ---\n${reading.text.trim()}`;
      if (isFir) rec.workflow.remarks = [rec.workflow.remarks, raw].filter(Boolean).join('\n\n');
      else rec.remarks = [rec.remarks, raw].filter(Boolean).join('\n\n');
    }
    setSaving(true);
    try {
      const dup = isFir && !allowDuplicate ? await findDuplicateFir(rec.fir_number, rec.police_station) : null;
      if (dup) { setDupId(dup); return; }
      const id = isFir ? await saveFir(rec) : await saveMisaal(rec);
      if (rec.police_station.trim()) await setSetting('last_police_station', rec.police_station.trim()).catch(() => {});
      setSavedId(id); setStep('saved'); window.scrollTo(0, 0);
    } catch (e) {
      if (e.name === 'DateValidationError') notify(`${t('dateFixFirst')} — ${dateMessage(e.reason, lang)} (${e.value})`, true);
      else if (e.code) notify(t(e.code), true);
      else notify(`${t('saveFailed')}: ${e.message || e}`, true);
    } finally { setSaving(false); }
  }

  if (step === 'saved') return (
    <div className="p-4">
      <div className="card text-center">
        <CheckCircle2 size={72} className="mx-auto text-emerald-600" />
        <h2 className="mt-3 text-xl font-bold text-navy-900">{t(isFir ? 'firSaved' : 'misaalSaved')}</h2>
        <p className="mt-3 text-slate-600">{t('internalNo')}</p>
        <p className="text-3xl font-black tracking-wide text-navy-900" dir="ltr">{recNo(isFir ? 'FIR' : 'MSL', savedId)}</p>
      </div>
      <div className="mt-4 grid gap-3">
        <button className="btn-primary" onClick={() => nav.replace(isFir ? 'firView' : 'misaalView', { id: savedId })}>{t('viewSaved')}</button>
        <button className="btn-secondary" onClick={reset}>{t('scanAnother')}</button>
        <button className="btn-secondary" onClick={nav.home}>{t('backDashboard')}</button>
      </div>
    </div>
  );

  if (step === 'working') {
    const isOnline = !!abort.current;
    const pct = Math.round((progress.progress || 0) * 100);
    const label = { recognizing: 'scanReading', prepare: 'scanPreparing', sending: 'onlineSending', waiting: 'onlineWaiting', reading: 'onlineReading' }[progress.stage] || 'scanLoadingEngine';
    return (
      <div className="p-6 text-center" data-testid="scan-working">
        <ScanLine size={64} className="mx-auto animate-pulse text-sky-600" />
        <p className="mt-4 text-lg font-bold text-navy-900">{t(label)}</p>
        <div className="mx-auto mt-4 h-3 w-full max-w-xs overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-sky-500 transition-all" style={{ width: `${Math.max(8, pct)}%` }} /></div>
        <p className="mt-2 text-sm text-slate-500" dir="ltr">{pct ? `${pct}%` : ''}</p>
        <p className="mt-6 text-sm text-slate-500">{t(isOnline ? 'onlineWorkingNote' : 'scanOfflineNote')}</p>
        {isOnline && <button className="btn-secondary mx-auto mt-6" onClick={() => abort.current?.abort()} data-testid="online-cancel">{t('cancel')}</button>}
      </div>
    );
  }

  if (step === 'review') {
    const hintOf = (k, v) => { const r = flagFor(meta[k], v); return { flag: r.flag, hint: r.hint && (r.other ? `${t(r.hint)} ${r.other}` : t(r.hint)) }; };
    const forField = (k, v, name = k) => (!v && OPTIONAL.has(name) ? {} : hintOf(k, v));
    const text = (k, label, extra = {}) => <TextField key={k} label={t(label)} value={form[k]} onChange={set(k)} testId={`f-${k}`} {...forField(k, form[k])} {...extra} />;
    const date = (k, label) => <DateField key={k} label={t(label)} value={form[k]} onChange={set(k)} {...forField(k, form[k])} />;
    const keys = isFir ? FIR_KEYS : MISAAL_KEYS;
    const badDate = ['fir_date', 'occurrence_date', 'record_date'].some((k) => form[k] && !checkStoredDate(form[k]).ok);
    const toCheck = Object.entries(meta).filter(([, m]) => flagFor(m, m.value).flag === 'low').length;
    return (
      <div className="space-y-4 p-3 pb-28" data-testid="scan-review">
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">{t('scanSaveNote')}</p>
        {(reading.confidence < 60 || !reading.text.trim()) && (
          <p className="flex items-start gap-2 rounded-xl bg-red-100 px-3 py-2 text-sm font-semibold text-red-800"><TriangleAlert size={18} className="mt-0.5 shrink-0" />{t(reading.text.trim() ? 'scanLowQuality' : 'scanNoText')}</p>
        )}
        <Section title={t('scanImage')} icon={<ImageIcon size={20} />}>
          <img src={reading.imageUrl} alt="" className="mx-auto max-h-80 rounded-xl border border-slate-200" data-testid="scan-image" />
          <p className="text-center text-sm text-slate-500" dir="ltr">{t('ocrConf')}: {Math.round(reading.confidence)}% · {t(reading.engine === 'online' ? 'engineOnline' : 'engineOffline')} · {(reading.ms / 1000).toFixed(0)}s</p>
          {reading.engine !== 'online' && (online ? (
            <button className="btn-primary w-full" onClick={() => { setConsent(false); setAskConsent(true); }} data-testid="online-improve"><CloudUpload size={22} />{t('onlineImprove')}</button>
          ) : (
            <button className="btn-secondary w-full" onClick={() => notify(t('onlineNotSet'), true)} data-testid="online-improve"><CloudUpload size={22} />{t('onlineImprove')}</button>
          ))}
        </Section>
        <Section title={t('scanRawText')}>
          <button className="flex w-full items-center justify-between text-sm font-bold text-sky-700" onClick={() => setShowRaw((s) => !s)}>
            <span>{t('scanDetected')}: {keys.filter((k) => meta[k]?.value && meta[k].how !== 'last').length} / {keys.length} · {t('scanToCheck')}: {toCheck}</span>
            <ChevronDown size={18} className={showRaw ? 'rotate-180' : ''} />
          </button>
          {showRaw && <textarea readOnly dir="auto" data-testid="scan-raw" className="field-input min-h-[160px] font-urdu text-xs" value={reading.text} />}
        </Section>

        {isFir ? (
          <>
            <Section title={t('firBasic')}>
              {text('police_station', 'policeStation')}
              {text('district', 'district')}
              <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
                {text('fir_number', 'firNumber')}
                {text('dafa_muqadma', 'dafaMuqadma', { placeholder: t('dafaPlaceholder') })}
              </div>
              {date('fir_date', 'firDate')}
              {text('fir_time', 'firTime', { dir: 'ltr', format: formatTime, check: timeProblem })}
              {date('occurrence_date', 'occurrenceDate')}
              {text('occurrence_time', 'occurrenceTime', { dir: 'ltr', format: formatTime, check: timeProblem })}
              {text('occurrence_place', 'occurrencePlace', { multiline: true })}
            </Section>
            <Section title={t('complainant')}>
              {text('complainant_name', 'complainantName')}
              {text('complainant_father_name', 'fatherName')}
              {text('complainant_address', 'address', { multiline: true })}
              {text('complainant_phone', 'contact', { type: 'tel', inputMode: 'tel', dir: 'ltr', format: formatPhone, check: phoneProblem })}
              {text('complainant_cnic', 'cnic', { inputMode: 'numeric', dir: 'ltr', format: formatCnic, check: cnicProblem })}
            </Section>
            <Section title={t('accusedDetails')}>
              {form.accused.map((a, i) => (
                <div key={i} className="space-y-3 rounded-xl border-2 border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <b className="text-navy-800">{t('accused')} {i + 1}</b>
                    {form.accused.length > 1 && <button className="flex items-center gap-1 text-sm font-semibold text-red-600" onClick={() => editAccusedList((l) => l.filter((_, n) => n !== i))}><Trash2 size={16} />{t('remove')}</button>}
                  </div>
                  {[['accused_name', 'accusedName'], ['father_name', 'accusedFather'], ['address', 'accusedAddress', { multiline: true }], ['phone', 'accusedContact', { type: 'tel', inputMode: 'tel', dir: 'ltr', format: formatPhone, check: phoneProblem }]].map(([k, label, extra]) => (
                    <TextField key={k} label={t(label)} value={a[k]} onChange={setAccused(i, k)} {...forField(`accused.${i}.${k}`, a[k], k)} {...extra} />
                  ))}
                </div>
              ))}
              <button className="btn-ghost" onClick={() => editAccusedList((l) => [...l, { accused_name: '', father_name: '', address: '', phone: '' }])}><Plus size={18} /> {t('addAccused')}</button>
            </Section>
            <Section title={t('incidentDescription')}>
              <p className="text-xs text-slate-500">{t('storyNote')}</p>
              {text('incident_description', 'incidentDescription', { multiline: true, rows: 10 })}
              {text('io_details', 'ioDetails')}
              {text('police_officials', 'policeOfficials')}
            </Section>
            <Section title={t('generalRemarks')}>
              <TextField label={t('remarksOpt')} value={form.workflow.remarks} onChange={(v) => setForm((f) => ({ ...f, workflow: { ...f.workflow, remarks: v } }))} multiline />
            </Section>
          </>
        ) : (
          <Section title={t('misaalBasic')}>
            {text('police_station', 'policeStation')}
            {text('misaal_number', 'misaalNumber')}
            {text('muqadma_number', 'muqadmaNumber')}
            {date('record_date', 'date')}
            {text('subject', 'subjectOpt')}
            <TextField label={t('remarksOpt')} value={form.remarks} onChange={set('remarks')} multiline />
          </Section>
        )}
        <CheckRow label={t('scanIncludeRaw')} checked={keepRaw ? 1 : 0} onChange={(v) => setKeepRaw(!!v)} />
        <div data-testid="scan-verified"><CheckRow label={t('scanVerified')} checked={checked ? 1 : 0} onChange={(v) => setChecked(!!v)} /></div>

        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-3 border-t border-slate-200 bg-white/95 p-3 backdrop-blur safe-bottom">
          <button className="btn-secondary" onClick={() => setStep('adjust')}>{t('scanBack')}</button>
          <button className="btn-primary" disabled={saving || badDate || !checked} onClick={() => save()} data-testid="scan-confirm"><Save size={20} />{t(saving ? 'saving' : 'scanConfirm')}</button>
        </div>

        <ConfirmDialog open={!!dupId} title={t('dupTitle')} body={t('dupBody')} confirmLabel={t('dupSave')} cancelLabel={t('cancel')} onCancel={() => setDupId(null)} onConfirm={() => { setDupId(null); save(true, true); }} />
        <CheckDialog items={unusual} onFix={() => setUnusual(null)} onSave={() => { setUnusual(null); save(false, true); }} />
        {askConsent && (
          <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/50 p-3 sm:items-center" data-testid="online-consent">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
              <h3 className="flex items-center gap-2 text-lg font-bold text-navy-900"><ShieldCheck size={22} className="text-sky-600" />{t('consentTitle')}</h3>
              <ul className="mt-3 list-disc space-y-1.5 ps-5 text-[15px] text-slate-700">
                <li>{t('consentWhat')}</li>
                <li>{t('consentWhere')} <b className="break-all" dir="ltr">{online.url}</b></li>
                <li>{t('consentDelete')}</li>
              </ul>
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{t('consentSensitive')}</p>
              <div className="mt-3" data-testid="consent-check"><CheckRow label={t('consentAgree')} checked={consent ? 1 : 0} onChange={(v) => setConsent(!!v)} /></div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button className="btn-secondary" onClick={() => setAskConsent(false)}>{t('consentNo')}</button>
                <button className="btn-primary" disabled={!consent} onClick={improve} data-testid="consent-send">{t('consentYes')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (step === 'adjust') return (
    <div className="space-y-3 p-3 pb-10" data-testid="scan-adjust">
      <p className="text-center text-sm text-slate-600">{t('scanAdjustHelp')}</p>
      {pdf?.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button className="btn-secondary !py-2" disabled={busy || pdf.page <= 1} onClick={() => openPdf(pdf.page - 1)}>−</button>
          <b dir="ltr">{pdf.page} / {pdf.pages}</b>
          <button className="btn-secondary !py-2" disabled={busy || pdf.page >= pdf.pages} onClick={() => openPdf(pdf.page + 1)}>+</button>
        </div>
      )}
      <CropCanvas source={source} quad={quad} onChange={setQuad} />
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-secondary" onClick={() => turn(-1)}><RotateCcw size={18} />{t('scanRotateL')}</button>
        <button className="btn-secondary" onClick={() => turn(1)}><RotateCw size={18} />{t('scanRotateR')}</button>
        <button className="btn-secondary" onClick={() => setQuad(findPage(source))}><ScanLine size={18} />{t('scanAuto')}</button>
        <button className="btn-secondary" onClick={() => setQuad(fullQuad(source))}><Maximize size={18} />{t('scanWhole')}</button>
      </div>
      <CheckRow label={t('scanFilter')} checked={filter ? 1 : 0} onChange={(v) => setFilter(!!v)} />
      <label className="block">
        <span className="field-label">{t('scanLang')}</span>
        <select className="field-input" value={docLang} onChange={(e) => setDocLang(e.target.value)} data-testid="scan-lang">
          {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      <button className="btn-primary w-full text-lg" onClick={extract} data-testid="scan-extract"><ScanLine size={22} />{t('scanExtract')}</button>
      <button className="btn-ghost w-full" onClick={reset}>{t('scanRetake')}</button>
    </div>
  );

  return (
    <div className="space-y-4 p-3 pb-10" data-testid="scan-pick">
      <Section title={t('scanButton')} icon={<ScanLine size={20} />}>
        <p className="text-[15px] text-slate-600">{t(isFir ? 'scanIntroFir' : 'scanIntroMisaal')}</p>
        <button className="btn-primary w-full text-lg" disabled={busy} onClick={() => camera.current?.click()}><Camera size={22} />{t('scanCamera')}</button>
        <button className="btn-secondary w-full text-lg" disabled={busy} onClick={() => gallery.current?.click()}><ImageIcon size={22} />{t('scanGallery')}</button>
        {isNative && <button className="btn-secondary w-full text-lg" disabled={busy} onClick={() => openPdf()}><FileText size={22} />{t('scanPdf')}</button>}
        {busy && <p className="text-center text-slate-500">{t('loading')}</p>}
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} data-testid="scan-camera-input" />
        <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={onFile} data-testid="scan-gallery-input" />
      </Section>
      <p className="rounded-xl bg-sky-100 px-3 py-2 text-sm text-navy-800">{t('scanOfflineNote')}</p>
      <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">{t('scanUrduNote')}</p>
    </div>
  );
}
