// Convierte "dentista martes 16h" en {title, date, time, dur, rep}. Fechas locales AAAA-MM-DD.
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };

function parseLine(line, now = new Date()) {
  let raw = line.trim().normalize('NFC');
  // Misma longitud que raw, sin tildes ni mayúsculas, para poder borrar por posición.
  let n = raw.split('').map(c => c.normalize('NFD')[0].toLowerCase()[0]).join('');
  const original = raw;
  const take = (re, ok = () => true) => {
    const m = re.exec(n);
    if (!m || !ok(m)) return null;
    const cut = s => s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
    raw = cut(raw); n = cut(n);
    return m;
  };
  const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const D = '(?:domingos?|lunes|martes|miercoles|jueves|viernes|sabados?)';
  const today = iso(now), dow = s => DAYS.findIndex(d => s.startsWith(d));
  let m, date = null, time = null, dur = 60, rep = null;

  if ((m = take(/\b(?:(?:durante|por)\s+)?(\d+(?:[.,]\d)?)\s*(min|minutos?|horas?)\b/)
        || take(/\b(?:durante|por)\s+(\d+(?:[.,]\d)?)\s*(h)\b/) || take(/\b([1-5])\s?(h)\b(?!\s*(?:am|pm|de la))/)))
    dur = Math.min(720, Math.max(5, Math.round(parseFloat(m[1].replace(',', '.')) * (m[2][0] === 'm' ? 1 : 60))));

  const SUF = '(?:\\s*(am|pm|(?:de|por) la (?:manana|tarde|noche)))?';
  const hourOk = x => +x[1] < 24 && +(x[2] || x[3] || 0) < 60;
  m = take(new RegExp(`\\ba\\s+las?\\s+(\\d{1,2})(?::(\\d{2})|h(\\d{2})?)?(?:\\s*h)?(\\s+y\\s+(?:media|cuarto))?${SUF}\\b`), hourOk);
  let bare = !!m, half = m && m[4], suf = m && m[5];
  if (!m) {
    m = take(new RegExp(`\\b(\\d{1,2})(?::(\\d{2})\\s*h?|\\s?h(\\d{2})?|(?=\\s*(?:am|pm)\\b))${SUF}\\b`), hourOk);
    suf = m && m[4];
  }
  if (m) {
    let h = +m[1], min = +(m[2] || m[3] || 0);
    if (half) min = /media/.test(half) ? 30 : 15;
    if (/pm|tarde|noche/.test(suf || '')) h = h < 12 ? h + 12 : (h === 12 && /noche/.test(suf) ? 0 : h);
    else if (/am|manana/.test(suf || '')) h = h === 12 ? 0 : h;
    else if (bare && h >= 1 && h <= 6) h += 12; // "a las 5" sin más suele ser por la tarde
    time = `${pad(h)}:${pad(min)}`;
  }

  if (take(/\b(?:cada|todos los)\s+dias?\b|\ba diario\b/)) rep = [0, 1, 2, 3, 4, 5, 6];
  else if (take(/\b(?:de\s+)?lunes a viernes\b/)) rep = [1, 2, 3, 4, 5];
  else if ((m = take(new RegExp(`\\b(?:cada|todos los|los)\\s+${D}(?:\\s*(?:,|y|e)\\s*${D})*\\b`))
             || take(new RegExp(`\\b${D}(?:\\s*(?:,|y|e)\\s*${D})+\\b`))))
    rep = [...new Set(m[0].match(new RegExp(D, 'g')).map(dow))].sort();

  if (!rep) {
    const make = (y, mo, d) => {
      const x = new Date(y || now.getFullYear(), mo - 1, d);
      if (x.getMonth() !== mo - 1) return null;
      if (!y && iso(x) < today) x.setFullYear(x.getFullYear() + 1);
      return iso(x);
    };
    const year = y => y ? (y.length === 2 ? 2000 + +y : +y) : 0;
    if (take(/\bpasado manana\b/)) date = addDays(today, 2);
    else if (take(/\bmanana\b/)) date = addDays(today, 1);
    else if (take(/\bhoy\b/)) date = today;
    else if ((m = take(/\b(?:dentro de|en) (\d{1,3}) dias?\b/))) date = addDays(today, +m[1]);
    else if ((m = take(new RegExp(`\\b(?:el\\s+)?(\\d{1,2})\\s+de\\s+(${MONTHS.join('|')})(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?\\b`),
      x => make(year(x[3]), MONTHS.indexOf(x[2]) + 1, +x[1])))) date = make(year(m[3]), MONTHS.indexOf(m[2]) + 1, +m[1]);
    else if ((m = take(/\b(?:el\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/,
      x => +x[2] >= 1 && +x[2] <= 12 && make(year(x[3]), +x[2], +x[1])))) date = make(year(m[3]), +m[2], +m[1]);
    else if ((m = take(new RegExp(`\\b(?:(?:el|este)\\s+)?(${D})(?:\\s+que viene)?\\b`)))) {
      let k = (dow(m[1]) - now.getDay() + 7) % 7;
      if (!k && time && time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`) k = 7;
      date = addDays(today, k);
    }
  }
  const fixed = !!date; // la fecha estaba escrita, no deducida de la hora
  if (rep) date = today;
  else if (time && !date) date = time > `${pad(now.getHours())}:${pad(now.getMinutes())}` ? today : addDays(today, 1);

  let title = raw.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').replace(/(?:\s+(?:a|el|de|los|y|para))+$/i, '') || original;
  title = title[0].toUpperCase() + title.slice(1);
  return { title, date, time, dur, rep, fixed };
}
if (typeof module !== 'undefined') module.exports = { parseLine, addDays, iso };
