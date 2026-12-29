// Turns text read from a document into record fields.
// The values are suggestions only: the review screen makes the user check each one before saving.
import { checkStoredDate, isRealIso } from '../utils/dates.js';

const pad = (n) => String(n).padStart(2, '0');

// One spelling for digits, dashes, quotes and Arabic/Urdu letter variants. Wording is never changed.
export function normalize(s) {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[‐‑‒–—―−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/٫/g, '.').replace(/٬/g, ',');
}

// ---------- dates and times ----------
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function findDate(text, today) {
  const s = normalize(text);
  let m; let d; let mo; let y; let twoDigitYear = false;
  if ((m = /(?<!\d)(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?!\d)/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /(?<![\d/])(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})(?!\d)/.exec(s))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else if ((m = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s-]*([A-Za-z]{3,9})\.?[\s,.-]*(\d{4})(?!\d)/.exec(s)) && MONTHS[m[2].slice(0, 3).toLowerCase()]) {
    [d, mo, y] = [+m[1], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[3]];
  } else if ((m = /(?<![\d/])(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2})(?!\d)/.exec(s))) {
    twoDigitYear = true;
    [d, mo] = [+m[1], +m[2]];
    y = +m[3] <= Number(today.slice(2, 4)) ? 2000 + +m[3] : 1900 + +m[3];
  } else return null;
  const iso = `${y}-${pad(mo)}-${pad(d)}`;
  const check = isRealIso(iso) ? checkStoredDate(iso, today) : { ok: false, reason: 'invalid' };
  return {
    raw: m[0].trim(), iso: check.ok ? iso : '', display: `${pad(d)}-${pad(mo)}-${y}`, twoDigitYear,
    status: check.ok ? 'ok' : check.reason === 'future' ? 'future' : 'invalid',
  };
}
export function findTime(text) {
  const m = /(?<!\d)(\d{1,2})\s*:\s*(\d{2})(?!\d)/.exec(normalize(text));
  if (!m || +m[1] > 23 || +m[2] > 59) return '';
  const ap = /\b([AP])\.?M\b/i.exec(text);
  return `${pad(+m[1])}:${m[2]}${ap ? ` ${ap[1].toUpperCase()}M` : ''}`;
}

// ---------- numbers with a fixed shape ----------
const CNIC = /(?<!\d)(\d{5})\s?-?\s?(\d{7})\s?-?\s?(\d)(?!\d)/;
const PHONE = /(?<!\d)(?:\+?92|0092)?[\s-]?(0?3\d{2})[\s-]?(\d{7})(?!\d)|(?<!\d)(0\d{2,3})[\s-]?(\d{6,8})(?!\d)/;
const FIR_NO = /(?<![\d/-])(\d{1,6})\s*\/\s*(\d{4}|\d{2})(?![\d/])/;
const SECTIONS_WITH_LAW = /(?<![\w/])(\d{2,3}[A-Za-z]{0,2}(?:\s*[,/&+-]\s*\d{1,3}[A-Za-z]{0,2}){0,10}(?:\s*(?:r\/w|r\.w|read with)\s*\d{1,3})?)\s*(PPC|P\.P\.C\.?|CrPC|Cr\.P\.C\.?|ATA|CNSA|PECA|Arms\s*Ord(?:inance)?|Excise\s*Act|NAB)(?![A-Za-z])/i;
const cnicIn = (s) => { const m = CNIC.exec(s); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const phoneIn = (s) => {
  const m = PHONE.exec(s);
  if (!m) return null;
  return m[1] ? `0${m[1].replace(/^0/, '')}${m[2]}` : `${m[3]}${m[4]}`;
};

const tidy = (s) => String(s || '').replace(/^[\s:;=.\-–_|/،,]+|[\s|_،,]+$/g, '').replace(/[ \t]{2,}/g, ' ').trim();
const clampConf = (n) => Math.max(0, Math.min(100, Math.round(n ?? 0)));
const field = (value, conf, how) => ({ value, conf: clampConf(conf), how });
const GUESS = 25; // how much trust is taken off a value that was not next to its own label

// ---------- labels ----------
const L = {
  fir_number: String.raw`(?:F\.?\s?I\.?\s?R\.?\s*(?:No\.?|Number|Num|#|نمبر)?|ایف\s*آ?ئ?ی\s*آر(?:\s*نمبر)?|ایف\s*آئی\s*آر(?:\s*نمبر)?)`,
  dafa: String.raw`(?:Dafa(?:at)?(?:\s*\/\s*Mu[qg]{1,2}a?dma\s*Shi[qgp]{1,2})?|Mu[qg]{1,2}a?dma\s*Shi[qgp]{1,2}|Sections?(?:\s*of\s*Law)?|Under\s*Sections?|U\s?\/\s?S|Offences?|Law\s*Sections?|زیر\s*دفعہ|دفعات|دفعہ|مقدمہ\s*شق|جرم)`,
  date: String.raw`(?:Date\s*of\s*(?:FIR|Report|Registration|Entry)|FIR\s*Date|Dated?|Dt\.?|تاریخ|مورخہ)`,
  station: String.raw`(?:Name\s*of\s*Police\s*Station|Police\s*Station|P\.?\s?S\.?|Thana|Station|نام\s*تھانہ|تھانہ)`,
  district: String.raw`(?:District|Distt\.?|ضلع)`,
  occurrence: String.raw`(?:Date\s*(?:and|&|\/)?\s*(?:Time)?\s*of\s*(?:Occurrence|Incident)|(?:Occurrence|Incident)\s*Date|تاریخ\s*و?\s*وقت\s*وقوعہ|تاریخ\s*وقوعہ)`,
  place: String.raw`(?:Place\s*of\s*(?:Occurrence|Incident)|(?:Incident\s*)?Location|جائے\s*وقوعہ)`,
  io: String.raw`(?:Investigating\s*Officer|Investigation\s*Officer|I\.?\s?O\.?|تفتیشی\s*افسر)`,
  complainant: String.raw`(?:Name\s*of\s*(?:the\s*)?(?:Complainant|Informant)|Complainant(?:'s)?(?:\s*Name)?|Informant|Victim|نام\s*مدعی|مدعی|مستغیث)`,
  accused: String.raw`(?:Name\s*of\s*(?:the\s*)?(?:Accused|Suspect)|Nominated\s*Accused|Accused(?:\s*Name)?|Suspects?|نام\s*ملزم|ملزم(?:ان)?)`,
  name: String.raw`(?:Full\s*Name|Name|نام)`,
  father: String.raw`(?:Father(?:'s)?\s*(?:Name)?|S\s?\/\s?o|D\s?\/\s?o|W\s?\/\s?o|Son\s*of|ولدیت|ولد|والد)`,
  address: String.raw`(?:Address|Resident\s*of|R\s?\/\s?o|Add\.?|پتہ|سکنہ|رہائشی)`,
  phone: String.raw`(?:Phone|Mobile|Cell|Contact(?:\s*(?:No\.?|Number))?|Tel(?:ephone)?|Ph\.?|فون(?:\s*نمبر)?|موبائل(?:\s*نمبر)?|رابطہ)`,
  cnic: String.raw`(?:CNIC|C\.?N\.?I\.?C\.?|N\.?I\.?C\.?|ID\s*(?:Card)?(?:\s*No\.?)?|شناختی\s*کارڈ(?:\s*نمبر)?)`,
  misaal: String.raw`(?:(?:Misaal|Misl|Missal|Misal)\s*(?:No\.?|Number|#)|(?:Misaal|Misl|Missal|Misal)(?=\s*:)|مثل(?:\s*نمبر)?)`,
  muqadma: String.raw`(?:(?:Mu[qgk]adma|Case|Crime)\s*(?:No\.?|Number|#)|مقدمہ(?:\s*نمبر)?)`,
  subject: String.raw`(?:Subject|Sub|Re|موضوع)`,
  remarks: String.raw`(?:Remarks?|ریمارکس)`,
};
const labelRe = Object.fromEntries(Object.entries(L).map(([k, v]) =>
  [k, new RegExp(String.raw`^\s*(?:${v})(?![A-Za-z\u0600-\u06ff])\s*[:;=.\-–]*\s*(.*)$`, 'i')]));
const ANY_LABEL = Object.values(L).join('|');
const NEXT_LABEL = new RegExp(String.raw`\s{2,}(?=(?:${ANY_LABEL})[^:\n]{0,24}:)|\s+(?=(?:${ANY_LABEL})\s*:)`, 'i');

// Two labels printed on one line become two lines.
function splitLabels(lines) {
  const out = [];
  for (const l of lines) {
    const text = normalize(l.text).trim()
      .replace(/(?:Dafa(?:at)?|دفعہ)\s*[/|]\s*(?:Mu[qg]{1,2}a?dma\s*Shi[qgp]{1,2}|مقدمہ\s*شق)/gi, 'Dafa')
      .replace(/(\d)\s*[\][|\\]{1,3}\s*(?=\d)/g, '$1/');
    for (const part of text.split(NEXT_LABEL)) if (part && part.trim()) out.push({ text: part.replace(/\s+/g, ' ').trim(), conf: l.conf });
  }
  return out;
}

export function cleanSections(text) {
  const keep = [];
  return tidy(normalize(text)
    .replace(/^.*?Shi[qgp]{1,2}\s*[:;.-]?\s*/i, '')
    .replace(/ت\s*\.?\s*پ(?![\u0600-\u06ff])/g, ' PPC ')
    .replace(/ض\s*\.?\s*ف(?![\u0600-\u06ff])/g, ' CrPC ')
    .replace(/\d+\s?\([A-Za-z0-9]{1,3}\)/g, (m) => { keep.push(m); return `\u0001${keep.length - 1}\u0001`; })
    .replace(/[^0-9A-Za-z,/&+.\-\s\u0001]/g, ' ')
    .replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i])
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s{2,}/g, ' '));
}

const splitParentage = (s) => {
  const m = /^(.*?)\s+(?:S\s?\/\s?o|D\s?\/\s?o|W\s?\/\s?o|Son\s*of|ولد|دختر|زوجہ)\s*[:.]?\s+(.+)$/i.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

// ---------- the official FIR form (police form 24-5) ----------
// Works on numbered table rows from the server, or on plain text by finding the printed row headings.
const ROW_HEADINGS = [
  [1, /تاریخ\s*و?\s*وقت\s*رپورٹ/],
  [2, /نام\s*و?\s*سکونت\s*اطلاع\s*دہندہ(?:\s*و?\s*مستغیث)?/],
  [3, /مختصر\s*کیفیت\s*جرم(?:\s*\(?معہ\s*دفعہ\)?)?(?:\s*و?\s*مال\s*اگر\s*کچھ\s*کھو\s*گیا\s*ہے)?/],
  [4, /جائے\s*وقوعہ\s*و?\s*فاصلہ\s*تھانہ\s*سے(?:\s*اور\s*سمت)?/],
  [5, /کارروائی\s*متعلقہ\s*تفتیش[^\n]*|کاروائی\s*متعلقہ\s*تفتیش[^\n]*/],
];
const STORY_START = /\(?\s*ابتدائی\s*اطلاع\s*نیچے\s*درج\s*کریں\s*\)?/;
const IS_FORM = /ابتدائی\s*اطلاعی?\s*رپورٹ|اطلاع\s*دہندہ|فارم\s*نمبر\s*24/;

function formParts(lines, blocks) {
  if (blocks?.length) {
    const rows = {};
    for (const b of blocks) if (b.kind === 'cell' && b.role === 'value') rows[b.row] = { text: normalize(b.text), conf: b.conf };
    const of = (kind) => {
      const bs = blocks.filter((b) => b.kind === kind);
      return { text: normalize(bs.map((b) => b.text).join('\n')), conf: bs.length ? Math.min(...bs.map((b) => b.conf)) : 0 };
    };
    return { header: of('header'), rows, footer: of('footer'), story: of('story') };
  }
  const text = normalize(lines.map((l) => l.text).join('\n'));
  if (!IS_FORM.test(text)) return null;
  const conf = lines.reduce((s, l) => s + l.conf, 0) / Math.max(1, lines.length);
  const marks = ROW_HEADINGS.map(([n, re]) => { const m = re.exec(text); return m && { n, at: m.index, end: m.index + m[0].length }; }).filter(Boolean).sort((a, b) => a.at - b.at);
  const storyAt = STORY_START.exec(text);
  const tableEnd = storyAt ? storyAt.index : text.length;
  const rows = {};
  marks.forEach((m, i) => {
    const end = Math.min(marks[i + 1]?.at ?? tableEnd, tableEnd);
    rows[m.n] = { text: text.slice(m.end, Math.max(m.end, end)).replace(/\n\s*\d\s*$/, ''), conf };
  });
  return {
    header: { text: text.slice(0, marks[0]?.at ?? tableEnd), conf },
    rows,
    footer: { text: (/دستخط[\s\S]*/.exec(text.slice(0, tableEnd)) || [''])[0], conf },
    story: { text: storyAt ? text.slice(storyAt.index + storyAt[0].length) : '', conf },
  };
}

function readForm(parts, today) {
  const f = {}; const accused = [];
  const put = (k, value, conf, how = 'label', extra) => { const v = tidy(value); if (v && !f[k]) f[k] = { ...field(v, conf, how), ...extra }; };
  const putDate = (k, text, conf) => { const d = findDate(text, today); if (d) put(k, d.iso || d.display, conf - (d.twoDigitYear ? 15 : 0), 'label', { status: d.status }); };
  const { header: h, rows, footer, story } = parts;
  const H = h.text.replace(/\s+/g, ' ');
  // "نمبر: 123/26" — but not "سیریل نمبر" or "فارم نمبر"
  const no = /(?<!سیریل\s)(?<!فارم\s)نمبر\s*:?\s*(\d{1,6})\s*\/\s*(\d{4}|\d{2})(?!\d)/.exec(H) || FIR_NO.exec(H);
  if (no) put('fir_number', `${no[1]}/${no[2]}`, h.conf);
  const stop = String.raw`(?=\s*(?:ضلع|تھانہ|تاریخ|نمبر|عہدہ)\s*[:و]|$|\n)`;
  put('police_station', new RegExp(String.raw`تھانہ\s*:?\s*(.+?)${stop}`).exec(H)?.[1], h.conf);
  put('district', new RegExp(String.raw`ضلع\s*:?\s*(.+?)${stop}`).exec(H)?.[1], h.conf);
  const occ = /وقوعہ\s*:?\s*(.*)$/.exec(H)?.[1] || '';
  putDate('occurrence_date', occ, h.conf);
  put('occurrence_time', findTime(occ), h.conf);

  if (rows[1]) { putDate('fir_date', rows[1].text, rows[1].conf); put('fir_time', findTime(rows[1].text), rows[1].conf); }
  if (rows[2]) {
    const { text, conf } = rows[2];
    put('complainant_cnic', cnicIn(text), conf);
    put('complainant_phone', phoneIn(text.replace(CNIC, ' ')), conf);
    const person = text.replace(/\s+/g, ' ').split(/شناختی\s*کارڈ|فون|موبائل/)[0];
    const [who, addr] = person.split(/[،,]?\s*(?:پتہ|سکنہ|ساکن)\s*:?\s*/);
    const [name, father] = splitParentage(tidy(who));
    put('complainant_name', name, conf);
    put('complainant_father_name', father, conf);
    put('complainant_address', addr, conf);
  }
  if (rows[3]) put('dafa_muqadma', cleanSections(rows[3].text.replace(/^[\s\S]*?جرم\s*:?/, '')), rows[3].conf);
  if (rows[4]) put('occurrence_place', rows[4].text.replace(/\s+/g, ' '), rows[4].conf);

  const F = footer.text.replace(/\s+/g, ' ');
  const sign = /دستخط\s*:?\s*(.+?)(?=\s*عہدہ|\s*بیلٹ|$)/.exec(F)?.[1];
  const rank = /عہدہ\s*:?\s*(.+?)(?=\s*بیلٹ|\s*دستخط|$)/.exec(F)?.[1];
  const belt = /بیلٹ\s*نمبر\s*:?\s*([A-Za-z0-9/\-]+)/.exec(F)?.[1];
  put('police_officials', [sign, rank, belt].map(tidy).filter(Boolean).join(' — '), footer.conf);

  // the complaint itself is kept word for word
  const S = story.text.replace(/^[\s\n)]+/, '').trim();
  if (S) {
    f.incident_description = field(S, story.conf, 'label');
    const flat = S.replace(/\s+/g, ' ');
    const word = String.raw`[\u0600-\u06ff]+`;
    const re = new RegExp(String.raw`(?:ملزم(?:ان)?|مسمی|مسمیان)\s+((?:${word}\s+){1,3}?)ولد\s+((?:${word}\s+){1,3}?)(?:سکنہ|ساکن|قوم)\s+((?:${word}\s*){1,5}?)(?=\s(?:نے|کے|کو|اور|ہے|سے)\s|[،۔]|$)`, 'g');
    for (const m of flat.matchAll(re)) {
      const conf = story.conf - GUESS;
      accused.push({ accused_name: field(tidy(m[1]), conf, 'guess'), father_name: field(tidy(m[2]), conf, 'guess'), address: field(tidy(m[3]), conf, 'guess') });
    }
    put('io_details', /تفتیش\s+(.{3,60}?)\s+کے\s+(?:سپرد|حوالے)/.exec(flat)?.[1], story.conf - GUESS, 'guess');
  }
  return { fields: f, accused };
}

// ---------- everything else: "Label: value" documents ----------
function readLabels(rawLines, kind, today) {
  const lines = splitLabels(rawLines);
  const isFir = kind === 'fir';
  const f = {}; const people = []; const cnics = [];
  let who = 'complainant'; let person = null;
  const put = (k, value, conf, how = 'label', extra) => { const v = tidy(value); if (v && !f[k]) f[k] = { ...field(v, conf, how), ...extra }; };
  const newPerson = () => { person = {}; people.push(person); return person; };
  const putPerson = (k, value, conf) => {
    if (!tidy(value)) return;
    if (who === 'accused') {
      if (!person || (k === 'name' && person.accused_name)) newPerson();
      const key = k === 'name' ? 'accused_name' : k;
      if (!person[key]) person[key] = field(tidy(value), conf, 'label');
    } else put({ name: 'complainant_name', father_name: 'complainant_father_name', address: 'complainant_address', phone: 'complainant_phone' }[k], value, conf);
  };
  const putDate = (k, text, conf, how = 'label') => {
    const d = findDate(text, today);
    if (d) put(k, d.iso || d.display, conf - (d.twoDigitYear ? 15 : 0), how, { status: d.status });
  };

  for (let i = 0; i < lines.length; i++) {
    const { text, conf } = lines[i];
    // the value after the label, or the next line when the label stands alone
    const take = (m) => {
      const v = tidy(m[1]);
      const next = lines[i + 1];
      if (v || !next || /:/.test(next.text.slice(0, 30))) return [v, conf];
      i++;
      return [tidy(next.text), Math.min(conf, next.conf)];
    };
    const is = (k) => labelRe[k].exec(text);
    let m;
    if (isFir && (m = is('accused'))) {
      who = 'accused';
      const [v, c] = take(m);
      if (v) { const [n, fa] = splitParentage(v); newPerson(); putPerson('name', n, c); putPerson('father_name', fa, c); } else if (!person || person.accused_name) newPerson();
    } else if (isFir && (m = is('complainant'))) {
      who = 'complainant';
      const [v, c] = take(m);
      if (v) { const [n, fa] = splitParentage(v); put('complainant_name', n, c); put('complainant_father_name', fa, c); }
    } else if (isFir && (m = is('fir_number')) && !/^\s*F\.?I\.?R\.?\s*Date/i.test(text)) {
      const [v, c] = take(m);
      const n = FIR_NO.exec(v);
      const value = n ? `${n[1]}/${n[2]}` : /^[A-Za-z0-9][A-Za-z0-9\-/ ]{0,18}$/.test(v) ? v.replace(/\s+/g, '') : '';
      if (!/^\d{1,2}-\d{1,2}-\d{2,4}$/.test(value)) put('fir_number', value, c);
    } else if (isFir && (m = is('occurrence'))) { const [v, c] = take(m); putDate('occurrence_date', v, c); put('occurrence_time', findTime(v), c);
    } else if (isFir && (m = is('place'))) { const [v, c] = take(m); put('occurrence_place', v, c);
    } else if (isFir && (m = is('district'))) { const [v, c] = take(m); put('district', v, c);
    } else if (isFir && (m = is('io'))) { const [v, c] = take(m); put('io_details', v, c);
    } else if ((m = is('dafa'))) { const [v, c] = take(m); put('dafa_muqadma', cleanSections(v), c);
    } else if ((m = is('date'))) { const [v, c] = take(m); putDate(isFir ? 'fir_date' : 'record_date', v || text, c); if (isFir) put('fir_time', findTime(v), c);
    } else if ((m = is('station'))) { const [v, c] = take(m); put('police_station', v.replace(/\b(?:Date|Dated?)\b.*$/i, ''), c);
    } else if (!isFir && (m = is('misaal'))) { const [v, c] = take(m); put('misaal_number', v.replace(/\s*\/\s*/g, '/'), c);
    } else if (!isFir && (m = is('muqadma') || is('fir_number'))) { const [v, c] = take(m); const n = FIR_NO.exec(v); put('muqadma_number', n ? `${n[1]}/${n[2]}` : v, c);
    } else if (!isFir && (m = is('subject'))) { const [v, c] = take(m); put('subject', v, c);
    } else if (!isFir && (m = is('remarks'))) { const [v, c] = take(m); put('remarks', v, c);
    } else if (isFir && (m = is('father'))) { const [v, c] = take(m); putPerson('father_name', v, c);
    } else if (isFir && (m = is('address'))) { const [v, c] = take(m); putPerson('address', v, c);
    } else if (isFir && (m = is('cnic'))) { const [v, c] = take(m); const n = cnicIn(v || text); if (n) cnics.push({ value: n, who, conf: c, how: 'label' });
    } else if (isFir && (m = is('phone'))) { const [v, c] = take(m); const n = phoneIn(v); if (n) putPerson('phone', n, c);
    } else if (isFir && (m = is('name'))) { const [v, c] = take(m); const [n, fa] = splitParentage(v); putPerson('name', n, c); putPerson('father_name', fa, c); }
  }

  // second chance: numbers with a recognisable shape anywhere on the page
  const all = lines.map((l) => l.text).join('\n');
  const confAt = (s) => (lines.find((l) => l.text.includes(s))?.conf ?? 60) - GUESS;
  const noKey = isFir ? 'fir_number' : 'muqadma_number';
  if (!f[noKey]) { const m = FIR_NO.exec(all); if (m) put(noKey, `${m[1]}/${m[2]}`, confAt(m[0]), 'guess'); }
  if (isFir && !f.dafa_muqadma) { const m = SECTIONS_WITH_LAW.exec(all); if (m) put('dafa_muqadma', cleanSections(m[0].replace(/P\.P\.C\.?/i, 'PPC')), confAt(m[0]), 'guess'); }
  const dateKey = isFir ? 'fir_date' : 'record_date';
  if (!f[dateKey]) { const d = findDate(all, today); if (d) putDate(dateKey, d.raw, confAt(d.raw), 'guess'); }
  if (isFir) {
    for (const l of lines) { const n = cnicIn(l.text); if (n && !cnics.some((c) => c.value === n)) cnics.push({ value: n, who: 'complainant', conf: l.conf - GUESS, how: 'guess' }); }
    const first = cnics.find((c) => c.who === 'complainant');
    if (first) put('complainant_cnic', first.value, first.conf, first.how);
    if (!f.complainant_phone) for (const l of lines) { const n = !cnicIn(l.text) && phoneIn(l.text); if (n) { put('complainant_phone', n, l.conf - GUESS, 'guess'); break; } }
  }
  return { fields: f, accused: people.filter((p) => Object.keys(p).length), cnics: cnics.filter((c) => c.value !== f.complainant_cnic?.value) };
}

// result: { lines: [{ text, conf }], blocks? } → suggested values with a confidence for each
export function extractFields(result, { kind = 'fir', today }) {
  const parts = kind === 'fir' ? formParts(result.lines, result.blocks) : null;
  const labels = readLabels(result.lines, kind, today);
  if (!parts) return labels;
  const form = readForm(parts, today);
  return {
    // form positions win; label search only fills what the form reader did not find
    fields: { ...Object.fromEntries(Object.entries(labels.fields).map(([k, v]) => [k, { ...v, how: 'guess' }])), ...form.fields },
    accused: form.accused.length ? form.accused : [],
    cnics: labels.cnics,
  };
}

const LOW = 70;
export const needsCheck = (m) => !m || !m.value || m.conf < LOW || m.how === 'guess' || (m.status && m.status !== 'ok');
