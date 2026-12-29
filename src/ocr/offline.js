// Offline reader: Tesseract running inside the app. Nothing leaves the phone.
// Good for printed English and numbers; weak on Nastaliq, so results always need checking.
import { createWorker } from 'tesseract.js';

export const LANGUAGES = {
  'urd+eng': { codes: ['urd', 'eng'], label: 'Urdu + English' },
  urd: { codes: ['urd'], label: 'Urdu' },
  eng: { codes: ['eng'], label: 'English' },
};
const asset = (p) => new URL(`ocr/${p}`, document.baseURI).href;

export async function readOffline(canvas, { lang = 'urd+eng', onProgress } = {}) {
  const started = performance.now();
  const worker = await createWorker((LANGUAGES[lang] || LANGUAGES.eng).codes, 1, {
    workerPath: asset('worker.min.js'),
    corePath: asset('core/'),
    langPath: asset('lang'),
    gzip: false,
    cacheMethod: 'none',
    workerBlobURL: false,
    logger: (m) => onProgress?.({ stage: m.status === 'recognizing text' ? 'recognizing' : 'loading', progress: m.progress ?? 0 }),
  });
  try {
    await worker.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '300' });
    const { data } = await worker.recognize(canvas);
    const lines = (data.lines || []).map((l) => ({ text: (l.text || '').trim(), conf: l.confidence ?? 0 })).filter((l) => l.text);
    return { engine: 'offline', text: data.text || '', lines, confidence: data.confidence ?? 0, ms: Math.round(performance.now() - started) };
  } finally {
    await worker.terminate();
  }
}
