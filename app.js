{
/* Datos: un documento por cosa en la colección "p".
   cfg · d-FECHA día · t-ID tarea · n-ID nota · v-ID vídeo · m-ID dinero · c-ID palabra · w-LUNES repaso semanal */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clone = o => JSON.parse(JSON.stringify(o));
const num = v => Number.isFinite(+v) ? +v : 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => iso(new Date());
const monday = s => addDays(s, -((toDate(s).getDay() + 6) % 7));
const diff = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
const fmt = (s, o) => toDate(s).toLocaleDateString('es-ES', o);
const eur = v => num(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const DN = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const AREAS = ['Cuerpo', 'Mente', 'Trabajo', 'Dinero', 'Pareja', 'Familia', 'Diversión', 'Crecer'];
const STAGES = ['Idea', 'Guion', 'Grabar', 'Montar', 'Publicado'];
const FOCUS = ['Estudiar', 'Chino', 'YouTube', 'Leer'];
const BOX = [0, 1, 3, 7, 14, 30, 60]; // días hasta el próximo repaso
const BASIC = '我|wǒ|yo;你|nǐ|tú;好|hǎo|bien, bueno;是|shì|ser;不|bù|no;有|yǒu|tener, haber;人|rén|persona;中国|Zhōngguó|China;谢谢|xièxie|gracias;再见|zàijiàn|adiós;水|shuǐ|agua;吃|chī|comer;喝|hē|beber;看|kàn|mirar, leer;书|shū|libro;学习|xuéxí|estudiar;今天|jīntiān|hoy;明天|míngtiān|mañana;朋友|péngyou|amigo;多少|duōshao|cuánto';
const T0 = { water: 8, sleep: 8, move: 30, pages: 20 };

/* ---------- almacén ---------- */
const S = {}, pend = {}, busy = {};
let col = null, ready = false;
const cfg = () => ({ name: '', goals: [], habits: [], quits: [], wheel: {}, yt: {}, book: '', ...S.cfg, targets: { ...T0, ...S.cfg?.targets } });
const day = d => S['d-' + d] || {};
const list = p => Object.keys(S).filter(k => k.startsWith(p + '-')).map(k => ({ id: k, ...S[k] }));
const status = t => { $('#st').textContent = t; };
async function flush(id) {
  if (!col || busy[id]) return;
  busy[id] = true;
  let tries = 0;
  while (id in pend) {
    const v = pend[id]; status('Guardando…');
    try {
      await (v === null ? col.doc(id).delete() : col.doc(id).set(v));
      if (pend[id] === v) delete pend[id];
      tries = 0;
    } catch (e) {
      if (++tries < 4 && !['quota_exceeded', 'invalid_argument', 'revoked', 'not_granted'].includes(e?.code)) { await new Promise(r => setTimeout(r, 800 * tries + Math.random() * 400)); continue; }
      status('Sin guardar');
      $('#msg').textContent = 'Hay cambios que no se han podido guardar. No cierres la página: se reintentará cuando hagas otro cambio o vuelva la conexión.';
      break;
    }
  }
  busy[id] = false;
  if (!Object.keys(pend).length) { status('Guardado'); $('#msg').textContent = ''; }
}
const flushAll = () => Object.keys(pend).forEach(flush);
function put(id, v) { if (v === null) delete S[id]; else S[id] = v; pend[id] = v; flushAll(); }
const patch = (id, o) => put(id, { ...S[id], ...o });
const setDay = o => patch('d-' + cur, o);
const setCfg = o => patch('cfg', { ...cfg(), ...o });
function remove(id, label) { const old = S[id]; put(id, null); draw(); toast(label + ' borrado', () => put(id, old)); }

/* ---------- cálculos ---------- */
const occ = d => list('t').filter(t => t.date && (t.rep?.length ? t.date <= d && t.rep.includes(toDate(d).getDay()) && !t.skip?.[d] : t.date === d))
  .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
const isDone = (t, d) => t.rep?.length ? !!t.doneOn?.[d] : !!t.done;
function score(d) {
  const D = day(d); let all = 0, ok = 0;
  for (const h of cfg().habits) { const y = !!D.hab?.[h.id]; if (y || (h.per >= 7 && (h.from || '') <= d)) { all++; ok += y; } }
  for (const x of D.top || []) if (x?.t) { all++; ok += !!x.d; }
  for (const t of occ(d)) { all++; ok += isDone(t, d); }
  return all ? Math.round(ok / all * 100) : 0;
}
const weekCount = (h, m) => [0, 1, 2, 3, 4, 5, 6].filter(i => day(addDays(m, i)).hab?.[h.id]).length;
function streak(h) {
  const t = today(); let n = 0;
  if (h.per >= 7) { let d = day(t).hab?.[h.id] ? t : addDays(t, -1); while (day(d).hab?.[h.id]) { n++; d = addDays(d, -1); } return n + ' d'; }
  let m = monday(t); if (weekCount(h, m) < h.per) m = addDays(m, -7);
  while (weekCount(h, m) >= h.per) { n++; m = addDays(m, -7); }
  return n + ' sem';
}
const weights = () => list('d').filter(x => num(x.weight) > 0).map(x => ({ d: x.id.slice(2), w: num(x.weight) })).sort((a, b) => a.d < b.d ? -1 : 1);
const income = y => list('m').filter(x => (x.date || '').startsWith(y) && num(x.amount) > 0 && x.yt).reduce((s, x) => s + num(x.amount), 0);
const goalPct = g => {
  if (g.kind === 'peso' && num(g.target)) { const w = weights(); if (w.length) { const a = num(g.start) || w[0].w, z = w[w.length - 1].w, span = a - num(g.target); return span ? clamp(Math.round((a - z) / span * 100), 0, 100) : 100; } return 0; }
  if (g.kind === 'dinero' && num(g.target)) return clamp(Math.round(income('2027') / num(g.target) * 100), 0, 100);
  const s = g.steps || []; return s.length ? Math.round(s.filter(x => x.d).length / s.length * 100) : 0;
};
let again = []; // palabras falladas hoy: van al final de la cola
const due = () => list('c').filter(c => (c.due || '') <= today()).sort((a, b) => again.indexOf(a.id) - again.indexOf(b.id) || (a.due || '').localeCompare(b.due || ''));

/* ---------- vistas ---------- */
let view = 'hoy', cur = today(), wk = monday(cur), year = Math.max(2027, new Date().getFullYear()), flip = false, note = null;
const draft = {};
const VIEWS = { hoy: ['Hoy', 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'], semana: ['Semana', 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4'], objetivos: ['2027', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8'], youtube: ['YouTube', 'M3 6h18v12H3zM10 9.5v5l4.5-2.5z'], chino: ['Chino', 'M4 6h10M9 4v2m3 0c-1 5-4 8-8 10M6 9c1 3 4 5 7 6m0 5 4-10 4 10m-7-3h6'], notas: ['Notas', 'M6 3h9l4 4v14H6zM9 11h7M9 15h7'] };
const btn = (a, label, o = '', cls = '') => `<button class="${cls}" data-a="${a}" ${o}>${label}</button>`;
const ck = (a, on, o, name) => `<button class="ck" data-a="${a}" aria-pressed="${!!on}" ${o} aria-label="${esc(name)}"></button>`;
const card = (area, title, side, body, cls = '') => `<section class="card ${cls}" style="grid-area:${area}"><div class="hd"><h2>${title}</h2>${side ? `<span>${side}</span>` : ''}</div>${body}</section>`;
const bar = p => `<div class="bar"><i style="width:${clamp(num(p), 0, 100)}%"></i></div>`;
const taskRow = (t, d) => `<div class="row ${isDone(t, d) ? 'done' : ''}">${ck('tdone', isDone(t, d), `data-id="${t.id}" data-d="${d}"`, t.title)}<button class="link t" data-a="task" data-id="${t.id}" data-d="${d}">${esc(t.title)}</button><span class="mut">${esc(t.time || '')}</span></div>`;

const V = {
  hoy() {
    const c = cfg(), D = day(cur), T = c.targets, p = score(cur), left = diff(cur, '2027-01-01'), t = today();
    const yday = Math.max(0, diff('2027-01-01', cur) + 1), top = [0, 1, 2].map(i => D.top?.[i] || {});
    const ev = occ(cur), loose = list('t').filter(x => !x.date && !x.done);
    const sl = [6, 5, 4, 3, 2, 1, 0].map(i => addDays(cur, -i)), had = sl.map(d => num(day(d).sleep)).filter(Boolean);
    const w = weights(), g0 = c.goals.find(g => g.kind === 'peso'), last = w[w.length - 1];
    return `<div class="today">
<section class="card hot her" style="grid-area:her"><div class="row"><div><p class="mut">${esc(c.name ? (cur === t ? 'Hola, ' + c.name : c.name) : cur === t ? 'Hoy' : 'Otro día')}, ${fmt(cur, { weekday: 'long' })}</p><h1>${fmt(cur, { day: 'numeric', month: 'short' })}</h1></div><div class="ring" style="--p:${p}" role="img" aria-label="${p}% del día hecho"><b>${p}%</b></div></div>
<p class="end">${left > 0 ? `Faltan ${left} ${left === 1 ? 'día' : 'días'} para 2027` : `Día ${yday} de 365`}</p>${bar(yday / 3.65)}
<div class="row">${btn('move', '‹', 'data-n="-1" aria-label="Día anterior"', 'sq')}${btn('move', 'Hoy', 'data-n="0"')}${btn('move', '›', 'data-n="1" aria-label="Día siguiente"', 'sq')}</div></section>
${card('dmp', 'Vacía la cabeza', 'una cosa por línea', `<textarea id="dump" aria-label="Vacía la cabeza" placeholder="dentista martes 16h&#10;gym lunes y jueves 19:00&#10;comprar flores"></textarea><div class="row wrap">${mic ? btn('mic', listening ? 'Parar' : 'Dictar', `aria-pressed="${listening}"`) : ''}<span class="mut t">Entiende días, fechas y horas.</span>${btn('dump', 'Ordenar', '', 'pri')}</div>`)}
${card('top', 'Mis 3 prioridades', top.filter(x => x.d && x.t).length + '/3', top.map((x, i) => `<div class="row ${x.d ? 'done' : ''}">${ck('top', x.d, `data-i="${i}"`, 'Prioridad ' + (i + 1))}<input class="t" id="top${i}" data-save="top.${i}" value="${esc(x.t)}" placeholder="Prioridad ${i + 1}" aria-label="Prioridad ${i + 1}"></div>`).join(''))}
${card('age', 'Agenda', ev.length ? `${ev.filter(x => isDone(x, cur)).length} de ${ev.length}` : '', `${ev.map(x => taskRow(x, cur)).join('') || '<p class="empty">Nada en la agenda. Escribe algo en «Vacía la cabeza».</p>'}${loose.length ? `<h2 style="margin-top:8px">Sin fecha</h2>${loose.map(x => taskRow(x, cur)).join('')}` : ''}<div class="end">${btn('task', 'Añadir', `data-d="${cur}"`)}</div>`)}
${card('wat', 'Agua', '', `<div class="row"><div class="glass"><i style="height:${clamp(num(D.water) / T.water * 100, 0, 100)}%"></i></div><div class="big">${num(D.water)}<small>/${T.water}</small></div></div><div class="row end">${btn('inc', '−', 'data-k="water" data-n="-1" aria-label="Quitar un vaso"', 'sq')}${btn('inc', '+', 'data-k="water" data-n="1" aria-label="Añadir un vaso"', 'sq pri')}</div>`)}
${card('slp', 'Sueño', had.length ? 'media ' + (had.reduce((a, b) => a + b, 0) / had.length).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' h' : '', `<div class="row"><div class="big t">${num(D.sleep).toLocaleString('es-ES')}<small> h</small></div>${btn('inc', '−', 'data-k="sleep" data-n="-0.5" aria-label="Media hora menos"', 'sq')}${btn('inc', '+', 'data-k="sleep" data-n="0.5" aria-label="Media hora más"', 'sq pri')}</div><div class="bars end">${sl.map(d => `<div class="${d === cur ? 'on' : ''}"><i style="height:${clamp(num(day(d).sleep) * 7, 0, 76)}%"></i>${DN[toDate(d).getDay()]}</div>`).join('')}</div>`)}
${card('mov', 'Movimiento', `objetivo ${T.move} min`, `<div class="big">${num(D.move)}<small> min</small></div>${bar(num(D.move) / T.move * 100)}<div class="row end">${btn('inc', '−5', 'data-k="move" data-n="-5"')}${btn('inc', '+5', 'data-k="move" data-n="5"')}${btn('inc', '+15', 'data-k="move" data-n="15"', 'pri')}</div>`)}
${card('hab', 'Hábitos', btn('habit', 'Añadir', '', 'ghost'), c.habits.map(h => { const m = monday(cur); return `<div class="row">${ck('hab', D.hab?.[h.id], `data-id="${esc(h.id)}"`, h.name)}<button class="link t" data-a="habit" data-id="${esc(h.id)}">${esc(h.name)}${h.per < 7 ? ` <span class="mut">${weekCount(h, m)}/${h.per} esta semana</span>` : ''}</button><span class="dots" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map(i => `<i class="${day(addDays(m, i)).hab?.[h.id] ? 'on' : ''}"></i>`).join('')}</span><span class="stk" title="Racha">${streak(h)}</span></div>`; }).join('') || '<p class="empty">Añade tu primer hábito.</p>')}
${card('rea', 'Lectura', '', `<input id="book" data-save="cfg.book" value="${esc(c.book)}" placeholder="¿Qué lees?" aria-label="Libro actual"><div class="big">${num(D.pages)}<small>/${T.pages} pág.</small></div>${bar(num(D.pages) / T.pages * 100)}<div class="row end">${btn('inc', '−', 'data-k="pages" data-n="-1" aria-label="Una página menos"', 'sq')}${btn('inc', '+1', 'data-k="pages" data-n="1"')}${btn('inc', '+5', 'data-k="pages" data-n="5"', 'pri')}</div>`, 'rea')}
${card('foc', 'Concentración', `${Object.values(D.focus || {}).reduce((a, b) => a + num(b), 0)} min`, timerHtml())}
${card('lin', 'Una línea al día', '', `<textarea id="line" data-save="line" aria-label="Una línea al día" placeholder="¿Qué merece la pena recordar de hoy?">${esc(D.line)}</textarea>${[1, 2, 3].map(i => addDays(cur, -i)).filter(d => day(d).line).slice(0, 2).map(d => `<p class="mut">${fmt(d, { weekday: 'short', day: 'numeric' })}: ${esc(day(d).line)}</p>`).join('')}`)}
${card('chk', '¿Cómo estás?', '1 bajo, 5 alto', [['mood', 'Ánimo'], ['energy', 'Energía']].map(([k, l]) => `<div class="lab"><span>${l}</span><div class="five">${[1, 2, 3, 4, 5].map(n => btn('rate', n, `data-k="${k}" data-n="${n}" aria-pressed="${D[k] === n}" aria-label="${l} ${n} de 5"`)).join('')}</div></div>`).join(''))}
${card('goa', 'Objetivos', '', c.goals.map(g => `<div><div class="row"><span class="t">${esc(g.name)}</span><b>${goalPct(g)}%</b></div>${bar(goalPct(g))}</div>`).join('') || '<p class="empty">Ponlos en la pestaña 2027.</p>')}
${card('qui', 'Días sin…', btn('quit', 'Añadir', '', 'ghost'), c.quits.map(q => { const n = Math.max(0, diff(q.start, t)); return `<div class="row"><span class="big">${n}</span><button class="link t" data-a="quit" data-id="${esc(q.id)}">${esc(q.name)}<br><span class="mut">récord ${Math.max(n, num(q.best))}</span></button>${btn('relapse', 'A cero', `data-id="${esc(q.id)}"`)}</div>`; }).join('') || '<p class="empty">¿Hay algo que quieras dejar? Aquí contarás los días.</p>')}
${card('wei', 'Peso', num(g0?.target) ? `meta ${num(g0.target)} kg` : '', `<div class="row"><div class="big t">${last ? last.w.toLocaleString('es-ES') : '–'}<small> kg</small></div><input id="weight" data-save="weight" type="number" step="0.1" min="20" max="400" inputmode="decimal" value="${esc(D.weight || '')}" placeholder="Anotar" aria-label="Peso de este día en kilos" style="width:110px"></div>${weightChart(w.slice(-60))}`)}
</div>`;
  },

  semana() {
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(wk, i)), evs = days.map(occ), H = 48, t = today();
    const h0 = Math.min(7, ...evs.flat().filter(x => x.time).map(x => +x.time.slice(0, 2))), n = 24 - h0;
    const mins = x => +x.time.slice(0, 2) * 60 + +x.time.slice(3);
    const place = (list, d) => {
      const ends = [], xs = list.filter(x => x.time).map(x => { const a = mins(x), b = Math.min(1440, a + Math.max(30, num(x.dur) || 60)); let l = ends.findIndex(e => e <= a); if (l < 0) l = ends.length; ends[l] = b; return { x, a, b, l }; });
      return xs.map(e => { const hits = xs.filter(o => o.a < e.b && e.a < o.b), k = Math.max(...hits.map(o => o.l)) + 1; return `<button class="ev ${e.x.rep?.length ? '' : 'one'} ${isDone(e.x, d) ? 'done' : ''}" data-a="task" data-drag data-id="${e.x.id}" data-d="${d}" style="top:${(e.a / 60 - h0) * H}px;height:${(e.b - e.a) / 60 * H - 2}px;left:${e.l / k * 100}%;width:${100 / k}%">${esc(e.x.title)}<br>${esc(e.x.time)}</button>`; }).join('');
    };
    const loose = list('t').filter(x => !x.date && !x.done), allday = evs.some(e => e.some(x => !x.time));
    const sc = days.filter(d => d <= t).map(score), sl = days.map(d => num(day(d).sleep)).filter(Boolean), foc = days.reduce((s, d) => s + Object.values(day(d).focus || {}).reduce((a, b) => a + num(b), 0), 0);
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, W = S['w-' + wk] || {};
    return `<div class="vh"><h1>${fmt(days[0], { day: 'numeric', month: 'short' })} al ${fmt(days[6], { day: 'numeric', month: 'short' })}</h1>${btn('week', '‹', 'data-n="-7" aria-label="Semana anterior"', 'sq')}${btn('week', 'Esta semana', 'data-n="0"')}${btn('week', '›', 'data-n="7" aria-label="Semana siguiente"', 'sq')}${btn('task', 'Añadir', `data-d="${wk <= t && t <= days[6] ? t : wk}"`, 'pri')}</div>
<div class="stack"><form data-f="quick" class="row"><input id="quick" class="t" placeholder="Escríbelo tal cual: cena con amigos jueves 21:00" aria-label="Añadir rápido"><button class="pri">Añadir</button></form>
${loose.length ? `<div class="row wrap"><span class="mut">Sin fecha, arrastra al calendario:</span>${loose.map(x => `<button class="chip" data-a="task" data-drag data-id="${x.id}">${esc(x.title)}</button>`).join('')}</div>` : ''}
<div class="wk"><div class="dh"></div>${days.map(d => `<div class="dh ${d === t ? 'now' : ''}">${fmt(d, { weekday: 'short' })}<b>${toDate(d).getDate()}</b></div>`).join('')}
${allday ? `<div class="dh"></div>${days.map((d, i) => `<div class="dh">${evs[i].filter(x => !x.time).map(x => `<button class="ev ${isDone(x, d) ? 'done' : ''}" style="position:static;width:100%;min-height:30px;margin-bottom:3px" data-a="task" data-drag data-id="${x.id}" data-d="${d}">${esc(x.title)}</button>`).join('')}</div>`).join('')}` : ''}
<div class="ax" style="height:${n * H}px">${Array.from({ length: n - 1 }, (_, i) => `<span style="top:${(i + 1) * H}px">${h0 + i + 1}:00</span>`).join('')}</div>${days.map((d, i) => `<div class="col ${d === t ? 'now' : ''}" data-col="${d}" data-h0="${h0}">${place(evs[i], d)}</div>`).join('')}</div>
<div class="wm">${days.map((d, i) => `<section class="card"><div class="hd"><h2>${fmt(d, { weekday: 'long', day: 'numeric' })}</h2>${btn('task', '+', `data-d="${d}" aria-label="Añadir el ${fmt(d, { weekday: 'long' })}"`, 'sq')}</div>${evs[i].map(x => taskRow(x, d)).join('')}</section>`).join('')}</div>
<div class="g3">${card('auto', 'La semana en números', '', `<div class="row"><div class="t"><div class="big">${Math.round(avg(sc))}%</div><span class="mut">cumplido</span></div><div class="t"><div class="big">${avg(sl).toLocaleString('es-ES', { maximumFractionDigits: 1 })}</div><span class="mut">h de sueño</span></div><div class="t"><div class="big">${foc}</div><span class="mut">min concentrado</span></div></div>`)}
<section class="card two" id="rev"><div class="hd"><h2>Repaso del domingo</h2><span>5 minutos</span></div><div class="g3">${[['good', '¿Qué salió bien?'], ['bad', '¿Qué me frenó?'], ['next', '¿Qué cambio la próxima?']].map(([k, l]) => `<label class="lab"><span>${l}</span><textarea id="w${k}" data-save="week.${k}">${esc(W[k])}</textarea></label>`).join('')}</div></section></div></div>`;
  },

  objetivos() {
    const c = cfg(), a0 = `${year}-01-01`, n = diff(a0, `${year + 1}-01-01`), t = today(), off = (toDate(a0).getDay() + 6) % 7;
    const wv = a => c.wheel[a] ?? 5, pt = (i, r) => { const g = i / AREAS.length * 2 * Math.PI - Math.PI / 2; return [(160 + Math.cos(g) * r).toFixed(1), (140 + Math.sin(g) * r).toFixed(1)]; };
    const poly = f => AREAS.map((a, i) => pt(i, f(a)).join()).join(' '), low = AREAS.reduce((a, b) => wv(b) < wv(a) ? b : a);
    return `<div class="vh"><h1>Mis objetivos</h1>${btn('goal', 'Añadir', '', 'pri')}</div><div class="stack"><div class="g3">${c.goals.map((g, i) => `<section class="card ${i ? '' : 'hot'}"><div class="hd"><h2>${esc(g.name)}</h2>${btn('goal', 'Editar', `data-id="${esc(g.id)}"`)}</div><div class="big">${goalPct(g)}%</div>${bar(goalPct(g))}${g.why ? `<p class="mut">${esc(g.why)}</p>` : ''}${['peso', 'dinero'].includes(g.kind) && !num(g.target) ? `<p>${g.kind === 'peso' ? 'Falta tu peso objetivo.' : 'Falta cuánto quieres ganar en 2027.'} Pulsa Editar.</p>` : g.kind === 'dinero' ? `<p>${eur(income('2027'))} de ${eur(g.target)}</p>` : ''}${(g.steps || []).map((s, j) => `<div class="row ${s.d ? 'done' : ''}">${ck('step', s.d, `data-id="${esc(g.id)}" data-i="${j}"`, s.t)}<span class="t">${esc(s.t)}</span></div>`).join('')}</section>`).join('') || '<p class="empty">Todavía no hay objetivos.</p>'}</div>
<section class="card"><div class="hd"><h2>Rueda de la vida</h2><span>${AREAS.every(a => wv(a) === 5) ? 'puntúa cada área del 1 al 10' : `lo más bajo: ${low}`}</span></div><div class="whl"><div>${AREAS.map((a, i) => `<label><span>${a}</span><input type="range" min="1" max="10" value="${num(wv(a))}" id="wh${i}" data-wheel="${a}"><b>${num(wv(a))}</b></label>`).join('')}</div>
<svg class="rad" viewBox="-20 0 360 280" role="img" aria-label="Rueda de la vida">${[2, 4, 6, 8, 10].map(k => `<polygon points="${poly(() => k * 10)}" fill="none" stroke="#3a2a23"/>`).join('')}<polygon id="radp" points="${poly(a => num(wv(a)) * 10)}" fill="#ff6f1f88" stroke="#ffa75a" stroke-width="2"/>${AREAS.map((a, i) => { const [x, y] = pt(i, 118); return `<text x="${x}" y="${+y + 4}" text-anchor="${Math.abs(x - 160) < 5 ? 'middle' : x > 160 ? 'start' : 'end'}" fill="#fff4ea" font-size="13" ${Math.abs(x - 160) < 5 ? '' : `dx="${x > 160 ? -8 : 8}"`}>${a}</text>`; }).join('')}</svg></div></section>
<section class="card"><div class="hd"><h2>Mi año, día a día</h2><span class="row">${btn('year', '‹', 'data-n="-1" aria-label="Año anterior"', 'sq')}<b>${year}</b>${btn('year', '›', 'data-n="1" aria-label="Año siguiente"', 'sq')}</span></div><div class="scroll" tabindex="0" aria-label="Mapa del año"><div class="months">${[...Array(12)].map((_, m) => `<span>${new Date(2027, m, 1).toLocaleDateString('es-ES', { month: 'short' })}</span>`).join('')}</div><div class="heat">${'<i class="n"></i>'.repeat(off)}${[...Array(n)].map((_, i) => { const d = addDays(a0, i), s = d > t ? 0 : score(d); return `<i class="${d === t ? 't' : ''}" title="${fmt(d, { day: 'numeric', month: 'long' })}${d > t ? '' : ': ' + s + '%'}" ${s ? `style="background:color-mix(in srgb,#ff6f1f ${20 + s * .8}%,#2c1f1a)"` : ''}></i>`; }).join('')}</div></div><p class="mut">Cuanto más naranja, más cumpliste ese día.</p></section></div>`;
  },

  youtube() {
    const c = cfg(), y = String(year), ms = list('m').filter(x => (x.date || '').startsWith(y)).sort((a, b) => b.date.localeCompare(a.date)), mon = [...Array(12)].map((_, i) => ms.filter(x => +x.date.slice(5, 7) === i + 1 && num(x.amount) > 0).reduce((s, x) => s + num(x.amount), 0)), mx = Math.max(1, ...mon);
    const sum = f => ms.filter(f).reduce((s, x) => s + num(x.amount), 0), vs = list('v');
    return `<div class="vh"><h1>YouTube y dinero</h1>${btn('video', 'Nuevo vídeo', '', 'pri')}</div><div class="stack"><div class="scroll" tabindex="0" aria-label="Vídeos por fase"><div class="kan">${STAGES.map((s, i) => { const xs = vs.filter(v => num(v.stage) === i).sort((a, b) => (b.date || '').localeCompare(a.date || '')); return `<section class="card"><div class="hd"><h2>${s}</h2><span>${xs.length}</span></div>${xs.map(v => `<div class="vid"><button class="link" data-a="video" data-id="${v.id}">${esc(v.title)}</button>${v.date ? `<span class="mut">${fmt(v.date, { day: 'numeric', month: 'short' })}</span>` : ''}<div class="row">${i ? btn('stage', '‹', `data-id="${v.id}" data-n="-1" aria-label="Volver a ${STAGES[i - 1]}"`, 'sq') : '<span></span>'}${i < 4 ? btn('stage', '›', `data-id="${v.id}" data-n="1" aria-label="Pasar a ${STAGES[i + 1]}"`, 'sq pri') : ''}</div></div>`).join('')}</section>`; }).join('')}</div></div>
<div class="g3">${card('auto', 'Camino a la monetización', '', [['subs', 'Suscriptores', 1000], ['hours', 'Horas vistas en 12 meses', 4000]].map(([k, l, m]) => `<label class="lab"><span>${l}, de ${m.toLocaleString('es-ES')}</span><input id="yt${k}" type="number" min="0" inputmode="numeric" data-save="yt.${k}" value="${esc(c.yt[k] ?? '')}" placeholder="0">${bar(num(c.yt[k]) / m * 100)}</label>`).join('') + '<p class="mut">Con Shorts, en vez de las horas valen 10 millones de visitas en 90 días. Confirma los requisitos en YouTube Studio.</p>')}
<section class="card two" id="mon"><div class="hd"><h2>Ingresos por mes</h2><span class="row">${btn('year', '‹', 'data-n="-1" aria-label="Año anterior"', 'sq')}<b>${year}</b>${btn('year', '›', 'data-n="1" aria-label="Año siguiente"', 'sq')}</span></div><div class="row wrap"><div class="t"><div class="big">${eur(sum(x => num(x.amount) > 0))}</div><span class="mut">ingresado</span></div><div class="t"><div class="big">${eur(-sum(x => num(x.amount) < 0))}</div><span class="mut">gastado</span></div></div><div class="bars">${mon.map((v, i) => `<div class="on" title="${eur(v)}"><i style="height:${v / mx * 76}%"></i>${'EFMAMJJASOND'[i]}</div>`).join('')}</div></section></div>
<section class="card"><div class="hd"><h2>Movimientos de ${year}</h2>${btn('money', 'Añadir', '', 'pri')}</div>${ms.map(x => `<div class="row"><span class="mut">${fmt(x.date, { day: 'numeric', month: 'short' })}</span><button class="link t" data-a="money" data-id="${x.id}">${esc(x.note)}${x.yt ? ' <span class="mut">YouTube</span>' : ''}</button><b style="${num(x.amount) > 0 ? 'color:var(--or2)' : ''}">${eur(x.amount)}</b></div>`).join('') || '<p class="empty">Anota aquí lo que ganas y lo que gastas.</p>'}</section></div>`;
  },

  chino() {
    const all = list('c'), q = due(), c = q[0], s = (draft.cq || '').toLowerCase();
    return `<div class="vh"><h1>Chino</h1>${btn('word', 'Añadir palabra', '', 'pri')}</div><div class="g2"><section class="card flash ${c ? 'hot' : ''}">${c ? `<p class="mut">${q.length} por repasar</p><div class="han" lang="zh">${esc(c.zh)}</div>${flip ? `<p style="font-size:24px">${esc(c.py)}</p><p>${esc(c.es)}</p>${'speechSynthesis' in window ? btn('say', 'Escuchar', `data-t="${esc(c.zh)}"`) : ''}<div class="row wrap">${[['Otra vez', 0], ['Bien', 1], ['Fácil', 2]].map(([l, n]) => btn('grade', l, `data-id="${c.id}" data-n="${n}"`)).join('')}</div>` : btn('flip', 'Ver respuesta')}` : all.length ? '<h2>Repaso terminado por hoy</h2><p class="mut">Las palabras vuelven justo antes de que se te olviden.</p>' : `<h2>Tu primera baraja</h2><p class="mut">Añade tus palabras o empieza con 20 básicas.</p>${btn('basic', 'Añadir 20 palabras', '', 'pri')}`}</section>
<section class="card"><div class="hd"><h2>Mis palabras</h2><span>${all.length} en total, ${all.filter(x => num(x.box) >= 4).length} dominadas</span></div><input id="cq" type="search" placeholder="Buscar" aria-label="Buscar palabra" data-search><div class="stack" style="max-height:420px;overflow:auto">${all.filter(x => (x.zh + x.py + x.es).toLowerCase().includes(s)).map(x => `<button class="link row" data-a="word" data-id="${x.id}" style="padding:4px"><b lang="zh" style="font-size:22px;width:84px">${esc(x.zh)}</b><span class="t">${esc(x.es)}<br><span class="mut">${esc(x.py)}</span></span></button>`).join('') || '<p class="empty">Sin palabras.</p>'}</div></section></div>`;
  },

  notas() {
    const q = (draft.nq || '').toLowerCase(), all = list('n').sort((a, b) => num(b.at) - num(a.at)), xs = all.filter(x => ((x.title || '') + (x.body || '')).toLowerCase().includes(q)), n = S[note];
    return `<div class="vh"><h1>Notas</h1>${btn('newnote', 'Nueva nota', '', 'pri')}</div><div class="g2"><section class="card"><input id="nq" type="search" placeholder="Buscar" aria-label="Buscar nota" data-search>${xs.map(x => `<button class="link" data-a="note" data-id="${x.id}" style="padding:6px"><b>${esc(x.title || 'Sin título')}</b><br><span class="mut">${esc((x.body || '').slice(0, 80))}</span></button>`).join('') || '<p class="empty">No hay notas.</p>'}</section><section class="card">${n ? `<input id="nt" data-save="note.title" value="${esc(n.title)}" placeholder="Título" aria-label="Título"><textarea id="nb" data-save="note.body" style="min-height:320px" placeholder="Escribe…" aria-label="Texto de la nota">${esc(n.body)}</textarea><div>${btn('delnote', 'Borrar nota', '', 'ghost')}</div>` : '<p class="empty">Elige una nota o crea una nueva.</p>'}</section></div>`;
  }
};
function weightChart(w) {
  if (w.length < 2) return '<p class="mut end">Con dos pesajes verás aquí la línea. Con una vez por semana basta.</p>';
  const lo = Math.min(...w.map(x => x.w)) - .5, hi = Math.max(...w.map(x => x.w)) + .5, span = Math.max(1, diff(w[0].d, w[w.length - 1].d));
  return `<svg class="end" viewBox="0 0 100 40" preserveAspectRatio="none" style="width:100%;height:90px" role="img" aria-label="Evolución del peso"><polyline points="${w.map(x => `${diff(w[0].d, x.d) / span * 100},${40 - (x.w - lo) / (hi - lo) * 40}`).join(' ')}" fill="none" stroke="#ffa75a" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><div class="hd mut"><span>${fmt(w[0].d, { day: 'numeric', month: 'short' })}</span><span>${fmt(w[w.length - 1].d, { day: 'numeric', month: 'short' })}</span></div>`;
}

/* ---------- pintar sin pisar lo que se escribe ---------- */
let down = false, dirty = false;
const typing = () => { const e = document.activeElement; return e && $('#app').contains(e) && e.matches('input,textarea,select') ? e : null; };
function draw() {
  dirty = false;
  const a = document.activeElement, inside = a && $('#app').contains(a), live = typing();
  const keep = inside && { id: a.id, a: a.dataset.a, d: JSON.stringify(a.dataset), v: live && live.value, s: live && a.type !== 'number' && a.type !== 'range' ? a.selectionStart : null };
  const sx = [...document.querySelectorAll('.scroll')].map(e => e.scrollLeft);
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, [l, p]]) => `<a href="#${k}" ${k === view ? 'aria-current="page"' : ''} aria-label="${l}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg><span>${l}</span></a>`).join('');
  $('#app').innerHTML = V[view]();
  document.querySelectorAll('.scroll').forEach((e, i) => { e.scrollLeft = sx[i] || 0; });
  for (const id in draft) { const e = document.getElementById(id); if (e) e.value = draft[id]; }
  if (keep) {
    const e = keep.id ? document.getElementById(keep.id) : keep.a && [...document.querySelectorAll(`#app [data-a="${keep.a}"]`)].find(x => JSON.stringify(x.dataset) === keep.d);
    if (e) { if (keep.v != null) e.value = keep.v; e.focus({ preventScroll: true }); if (keep.s != null) try { e.setSelectionRange(keep.s, keep.s); } catch {} }
  }
}
const soft = () => { if (down || typing()) dirty = true; else draw(); }; // cambios que llegan de otro dispositivo
const later = () => setTimeout(() => { if (dirty && !down && !typing()) draw(); }, 60);
addEventListener('pointerdown', () => { down = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { down = false; later(); }, true);
addEventListener('focusout', later);

let toastT;
function toast(text, undo) {
  const t = $('#toast'); clearTimeout(toastT); t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Deshacer</button>' : ''}`; t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.hidden = true; draw(); };
  toastT = setTimeout(() => { t.hidden = true; }, 6000);
}

/* ---------- formularios ---------- */
function form(title, fields, save, del, delLabel = 'Borrar') {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${fields.map(f => {
    const id = 'f_' + f.k, v = f.v ?? '';
    if (f.type === 'days') return `<div class="lab"><span>${f.label}</span><div class="week">${[1, 2, 3, 4, 5, 6, 0].map(i => `<label>${DN[i]}<input type="checkbox" id="${id}${i}" ${(f.v || []).includes(i) ? 'checked' : ''}></label>`).join('')}</div></div>`;
    if (f.type === 'check') return `<label class="row" style="display:flex"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span>${f.label}</span></label>`;
    return `<label><span class="mut">${f.label}</span>${f.type === 'select' ? `<select id="${id}">${f.opts.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(v) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : f.type === 'area' ? `<textarea id="${id}">${esc(v)}</textarea>` : `<input id="${id}" type="${f.type || 'text'}" value="${esc(v)}" ${f.req ? 'required' : ''} ${f.x || ''} autocomplete="off">`}</label>`;
  }).join('')}<div class="row"><button class="pri">Guardar</button><button type="button" id="dlgx" class="ghost">Cancelar</button><span class="t"></span>${del ? `<button type="button" id="dlgd" class="ghost">${delLabel}</button>` : ''}</div></form>`;
  $('#dlgx').onclick = () => d.close();
  if (del) $('#dlgd').onclick = () => { d.close(); del(); };
  d.querySelector('form').onsubmit = () => {
    const o = {};
    for (const f of fields) {
      const e = document.getElementById('f_' + f.k);
      o[f.k] = f.type === 'days' ? [0, 1, 2, 3, 4, 5, 6].filter(i => document.getElementById('f_' + f.k + i).checked) : f.type === 'check' ? e.checked : f.type === 'number' ? (e.value === '' ? '' : +e.value) : e.value.trim();
    }
    save(o); draw();
  };
  d.showModal();
}
// Edita un elemento de una lista dentro de cfg (objetivos, hábitos, "días sin").
function listEdit(key, id, title, fields, fix = o => o) {
  const xs = cfg()[key], old = xs.find(x => x.id === id);
  form(old ? 'Editar ' + title : 'Nuevo ' + title, fields(old || {}), o => setCfg({ [key]: old ? cfg()[key].map(x => x.id === id ? { ...x, ...fix(o, x) } : x) : [...cfg()[key], { id: uid(), from: today(), ...fix(o, {}) }] }),
    old && (() => { const prev = clone(cfg()[key]); setCfg({ [key]: prev.filter(x => x.id !== id) }); draw(); toast(old.name + ' borrado', () => setCfg({ [key]: prev })); }));
}
const docEdit = (p, id, title, fields, fix = o => o) => { const old = S[id]; form((old ? 'Editar ' : 'Añadir ') + title, fields(old || {}), o => put(old ? id : `${p}-${uid()}`, { ...old, ...fix(o, old || {}) }), old && (() => remove(id, 'Elemento'))); };

function addLines(text) {
  const xs = text.split('\n').filter(l => l.trim()).map(l => parseLine(l));
  if (!xs.length) return;
  const ids = xs.map(x => { const id = 't-' + uid(); put(id, { ...x, done: false }); return id; });
  const dated = xs.filter(x => x.date).length, one = xs[0];
  draw();
  toast(xs.length > 1 ? `${dated} en la agenda, ${xs.length - dated} sin fecha` : `${one.title}: ${one.rep ? 'cada ' + (one.rep.length === 7 ? 'día' : one.rep.map(i => DN[i]).join(', ')) : one.date ? fmt(one.date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'sin fecha'}${one.time ? ' a las ' + one.time : ''}`, () => ids.forEach(i => put(i, null)));
}
function moveTask(id, d, to, time) {
  const t = S[id]; if (!t) return;
  const old = clone(t); let extra = null;
  if (t.rep?.length && d) { extra = 't-' + uid(); put(id, { ...t, skip: { ...t.skip, [d]: true } }); put(extra, { title: t.title, date: to, time, dur: t.dur, rep: null, done: false }); }
  else put(id, { ...t, date: to, time });
  draw(); toast(`${t.title}: ${fmt(to, { weekday: 'long' })} a las ${time}`, () => { put(id, old); if (extra) put(extra, null); });
}

/* ---------- temporizador ---------- */
let tm = null, len = 25, cat = FOCUS[0], ac;
try { tm = JSON.parse(localStorage.getItem('focus')); } catch {}
const remain = () => Math.max(0, tm.end - Date.now());
const mmss = ms => { const s = Math.ceil(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const setTm = v => { tm = v; try { v ? localStorage.setItem('focus', JSON.stringify(v)) : localStorage.removeItem('focus'); } catch {} };
function timerHtml() {
  if (tm) return `<div class="big" id="tm">${mmss(remain())}</div><p>${esc(tm.cat)}</p><div class="end">${btn('stop', 'Terminar ya')}</div>`;
  return `<select id="fcat" aria-label="En qué te concentras">${FOCUS.map(f => `<option ${f === cat ? 'selected' : ''}>${f}</option>`).join('')}</select><div class="row seg">${[15, 25, 50].map(n => btn('len', n + ' min', `data-n="${n}" aria-pressed="${n === len}"`)).join('')}</div><div class="end">${btn('start', 'Empezar', '', 'pri')}</div>`;
}
function endFocus() {
  const x = tm, end = Math.min(Date.now(), x.end), min = Math.round((end - x.at) / 60000); setTm(null);
  if (min > 0) { const k = 'd-' + iso(new Date(end)), f = S[k]?.focus || {}; patch(k, { focus: { ...f, [x.cat]: num(f[x.cat]) + min } }); }
  if (ac && x.end <= Date.now()) try { const o = ac.createOscillator(), g = ac.createGain(); g.gain.value = .15; o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .5); } catch {}
  toast(min > 0 ? `${min} min de ${x.cat} anotados` : 'Menos de un minuto: no se anota');
}
let seen = today();
setInterval(() => {
  if (tm && ready) { if (!remain()) { endFocus(); soft(); } else if ($('#tm')) $('#tm').textContent = mmss(remain()); }
  if (today() !== seen) { if (cur === seen) cur = today(); seen = today(); soft(); }
}, 500);

/* ---------- acciones ---------- */
const A = {
  move: d => { cur = +d.n ? addDays(cur, +d.n) : today(); },
  week: d => { wk = +d.n ? addDays(wk, +d.n) : monday(today()); },
  year: d => { year += +d.n; },
  inc: d => { const lim = { water: 30, sleep: 16, move: 600, pages: 1000 }; const v = num(day(cur)[d.k]); setDay({ [d.k]: clamp(d.k === 'sleep' && !v && +d.n > 0 ? 7 : v + +d.n, 0, lim[d.k]) }); },
  rate: d => setDay({ [d.k]: day(cur)[d.k] === +d.n ? null : +d.n }),
  hab: d => { const h = { ...day(cur).hab }; h[d.id] ? delete h[d.id] : h[d.id] = 1; setDay({ hab: h }); },
  top: d => { const x = [0, 1, 2].map(i => ({ ...day(cur).top?.[i] })); if (!x[d.i].t) return $('#top' + d.i)?.focus(), false; x[d.i].d = !x[d.i].d; setDay({ top: x }); },
  tdone: d => { const t = S[d.id]; if (t.rep?.length) { const o = { ...t.doneOn }; o[d.d] ? delete o[d.d] : o[d.d] = 1; patch(d.id, { doneOn: o }); } else patch(d.id, { done: !t.done }); },
  dump: () => { const v = draft.dump || ''; delete draft.dump; addLines(v); },
  len: d => { len = +d.n; },
  start: () => { try { ac ||= new AudioContext(); ac.resume(); } catch {} setTm({ cat, at: Date.now(), end: Date.now() + len * 60000 }); },
  stop: () => endFocus(),
  mic: () => { listening ? mic.stop() : mic.start().catch(e => { if (e?.code === 'not_granted') mic = null; listening = false; draw(); }); return false; },
  relapse: d => { const prev = clone(cfg().quits), q = prev.find(x => x.id === d.id); setCfg({ quits: prev.map(x => x.id === d.id ? { ...x, best: Math.max(num(x.best), diff(x.start, today())), start: today() } : x) }); toast(q.name + ': vuelta a empezar, sin drama', () => setCfg({ quits: prev })); },
  step: d => setCfg({ goals: cfg().goals.map(g => g.id === d.id ? { ...g, steps: g.steps.map((s, i) => i === +d.i ? { ...s, d: !s.d } : s) } : g) }),
  stage: d => { const s = clamp(num(S[d.id].stage) + +d.n, 0, 4); patch(d.id, { stage: s, ...(s === 4 && !S[d.id].date ? { date: today() } : {}) }); },
  flip: () => { flip = true; },
  say: d => { const u = new SpeechSynthesisUtterance(d.t); u.lang = 'zh-CN'; u.rate = .8; speechSynthesis.speak(u); return false; },
  grade: d => { const c = S[d.id], n = +d.n, box = n ? Math.min(6, num(c.box) + n) : 0; patch(d.id, { box, due: addDays(today(), n ? BOX[box] : 0) }); again = again.filter(x => x !== d.id); if (!n) again.push(d.id); flip = false; },
  basic: () => BASIC.split(';').forEach((w, i) => { const [zh, py, es] = w.split('|'); put(`c-b${pad(i)}`, { zh, py, es, box: 0, due: today() }); }),
  newnote: () => { note = 'n-' + uid(); put(note, { title: '', body: '', at: Date.now() }); setTimeout(() => $('#nt')?.focus()); },
  note: d => { note = d.id; },
  delnote: () => { const id = note; note = null; remove(id, 'Nota'); },
  habit: d => { listEdit('habits', d.id, 'hábito', h => [{ k: 'name', label: 'Hábito', v: h.name, req: 1 }, { k: 'per', label: 'Frecuencia', type: 'select', v: h.per || 7, opts: [[7, 'Cada día'], ...[1, 2, 3, 4, 5, 6].map(n => [n, `${n} ${n === 1 ? 'vez' : 'veces'} por semana`])] }], o => ({ ...o, per: +o.per })); return false; },
  quit: d => { listEdit('quits', d.id, 'reto', q => [{ k: 'name', label: 'Quiero dejar de…', v: q.name, req: 1 }, { k: 'start', label: 'Desde', type: 'date', v: q.start || today(), req: 1 }]); return false; },
  goal: d => { listEdit('goals', d.id, 'objetivo', g => [{ k: 'name', label: 'Objetivo', v: g.name, req: 1 }, { k: 'why', label: 'Por qué me importa', v: g.why }, { k: 'kind', label: 'Cómo se mide', type: 'select', v: g.kind || 'pasos', opts: [['pasos', 'Pasos completados'], ['peso', 'Peso'], ['dinero', 'Ingresos de YouTube en 2027']] }, { k: 'start', label: 'Peso inicial en kg, si mide peso', type: 'number', x: 'step="0.1" min="0"', v: g.start }, { k: 'target', label: 'Meta en kg o euros', type: 'number', x: 'step="0.1" min="0"', v: g.target }, { k: 'steps', label: 'Pasos, uno por línea', type: 'area', v: (g.steps || []).map(s => s.t).join('\n') }], (o, old) => ({ ...o, steps: o.steps.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t, d: !!old.steps?.find(s => s.t === t)?.d })) })); return false; },
  task: d => {
    const old = S[d.id], t = old || { date: d.d, time: d.time, dur: 60 }, rec = old?.rep?.length;
    form(old ? 'Editar tarea' : 'Nueva tarea', [{ k: 'title', label: 'Qué', v: t.title, req: 1 }, { k: 'date', label: rec ? 'Empieza el' : 'Día', type: 'date', v: t.date }, { k: 'time', label: 'Hora', type: 'time', v: t.time }, { k: 'dur', label: 'Minutos', type: 'number', x: 'min="5" max="1440"', v: t.dur || 60 }, { k: 'rep', label: 'Se repite cada', type: 'days', v: t.rep }],
      o => put(old ? d.id : 't-' + uid(), { done: false, ...old, ...o, rep: o.rep.length ? o.rep : null, date: o.date || (o.rep.length || o.time ? today() : null), time: o.time || null, dur: o.dur || 60 }),
      old && (() => remove(d.id, 'Tarea')), rec ? 'Borrar todas' : 'Borrar');
    return false;
  },
  video: d => { docEdit('v', d.id, 'vídeo', v => [{ k: 'title', label: 'Título o idea', v: v.title, req: 1 }, { k: 'stage', label: 'Fase', type: 'select', v: v.stage || 0, opts: STAGES.map((s, i) => [i, s]) }, { k: 'date', label: 'Fecha de publicación', type: 'date', v: v.date }, { k: 'note', label: 'Gancho y notas', type: 'area', v: v.note }], o => ({ ...o, stage: +o.stage })); return false; },
  money: d => { docEdit('m', d.id, 'movimiento', m => [{ k: 'note', label: 'Concepto', v: m.note, req: 1 }, { k: 'sign', label: 'Tipo', type: 'select', v: num(m.amount) < 0 ? -1 : 1, opts: [[1, 'Ingreso'], [-1, 'Gasto']] }, { k: 'amount', label: 'Euros', type: 'number', x: 'step="0.01" min="0" required', v: m.amount == null ? '' : Math.abs(num(m.amount)) }, { k: 'date', label: 'Fecha', type: 'date', v: m.date || today(), req: 1 }, { k: 'yt', label: 'Es de YouTube', type: 'check', v: m.yt ?? true }], ({ sign, ...o }) => ({ ...o, amount: num(o.amount) * +sign })); return false; },
  word: d => { docEdit('c', d.id, 'palabra', c => [{ k: 'zh', label: 'En chino', v: c.zh, req: 1, x: 'lang="zh"' }, { k: 'py', label: 'Pinyin', v: c.py }, { k: 'es', label: 'Significado', v: c.es, req: 1 }], (o, c) => ({ box: 0, due: today(), ...c, ...o })); return false; },
  settings: () => {
    const c = cfg(), T = c.targets;
    form('Ajustes', [{ k: 'name', label: 'Tu nombre', v: c.name }, { k: 'water', label: 'Vasos de agua al día', type: 'number', x: 'min="1" max="30" required', v: T.water }, { k: 'move', label: 'Minutos de movimiento', type: 'number', x: 'min="1" max="600" required', v: T.move }, { k: 'pages', label: 'Páginas al día', type: 'number', x: 'min="1" max="1000" required', v: T.pages }],
      ({ name, ...t }) => setCfg({ name, targets: { ...cfg().targets, ...t } }));
    const r = document.createElement('div'); r.className = 'row wrap'; r.innerHTML = `${dl ? '<button type="button" id="bk">Descargar copia</button>' : ''}<button type="button" id="rs">Restaurar copia</button>`;
    $('#dlg form').append(r);
    if (dl) $('#bk').onclick = () => dl.save({ filename: `planner-${today()}.json`, data: JSON.stringify(S, null, 1) }).then(() => toast('Copia descargada'), () => toast('No se ha descargado la copia'));
    $('#rs').onclick = () => $('#imp').click();
    return false;
  }
};
$('#imp').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let o; try { o = JSON.parse(await f.text()); } catch { return toast('Ese archivo no es una copia válida'); }
  const ok = Object.entries(o || {}).filter(([k, v]) => /^(cfg|[dtnvmcw]-[\w-]{1,60})$/.test(k) && v && typeof v === 'object' && !Array.isArray(v));
  if (!ok.length) return toast('Ese archivo no es una copia válida');
  const prev = clone(S); $('#dlg').close();
  ok.forEach(([k, v]) => put(k, v)); draw();
  toast(`${ok.length} elementos restaurados`, () => ok.forEach(([k]) => put(k, prev[k] ?? null)));
};

/* ---------- eventos ---------- */
let dragged = false;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (dragged) { dragged = false; return; }
  if (b) { if (!ready) return; if (A[b.dataset.a](b.dataset) !== false) draw(); return; }
  const c = e.target.closest('.col');
  if (c && ready) { const m = Math.floor((e.clientY - c.getBoundingClientRect().top) / 24) * 30 + +c.dataset.h0 * 60; A.task({ d: c.dataset.col, time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }); }
});
document.addEventListener('submit', e => { if (e.target.dataset.f === 'quick') { e.preventDefault(); const v = draft.quick || ''; delete draft.quick; $('#quick').value = ''; addLines(v); } });

// Se fija a qué día, semana o nota pertenece el texto al escribirlo, no al guardarlo.
const wait = {};
function saveField(path, v, ctx) {
  const [a, b] = path.split('.'), D = 'd-' + ctx.cur;
  if (a === 'top') { const x = [0, 1, 2].map(i => ({ ...S[D]?.top?.[i] })); x[b].t = v; if (!v) x[b].d = false; patch(D, { top: x }); }
  else if (a === 'line') patch(D, { line: v });
  else if (a === 'weight') patch(D, { weight: +v >= 20 && +v <= 400 ? +v : null });
  else if (a === 'cfg') setCfg({ [b]: v });
  else if (a === 'yt') setCfg({ yt: { ...cfg().yt, [b]: v === '' ? '' : Math.max(0, num(v)) } });
  else if (a === 'week') patch('w-' + ctx.wk, { [b]: v });
  else if (a === 'note' && S[ctx.note]) patch(ctx.note, { [b]: v, at: Date.now() });
}
const commit = k => { const w = wait[k]; if (!w) return; clearTimeout(w.t); delete wait[k]; saveField(w.path, w.v, w.ctx); };
document.addEventListener('input', e => {
  const x = e.target;
  if (x.dataset.save) { const k = x.id; if (wait[k]) clearTimeout(wait[k].t); wait[k] = { path: x.dataset.save, v: x.value, ctx: { cur, wk, note }, t: setTimeout(() => commit(k), 900) }; }
  else if (x.dataset.wheel) { x.nextElementSibling.textContent = x.value; }
  else if (x.id === 'fcat') cat = x.value;
  else if ($('#app').contains(x) && x.id) { draft[x.id] = x.value; if ('search' in x.dataset) draw(); }
  snap();
});
document.addEventListener('change', e => {
  const x = e.target;
  if (x.dataset.save) { commit(x.id); dirty = true; later(); }
  if (x.dataset.wheel) { setCfg({ wheel: { ...cfg().wheel, [x.dataset.wheel]: +x.value } }); draw(); }
});
// Antes de cualquier clic se guarda lo que esté a medias, para que no se pierda al repintar.
document.addEventListener('click', () => Object.keys(wait).forEach(commit), true);
addEventListener('pagehide', () => Object.keys(wait).forEach(commit));
document.addEventListener('visibilitychange', () => { if (document.hidden) Object.keys(wait).forEach(commit); });
addEventListener('online', flushAll);

document.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-drag]'); if (!b || e.button || !ready) return;
  dragged = false;
  const x0 = e.clientX, y0 = e.clientY, off = b.classList.contains('ev') && b.style.top ? e.clientY - b.getBoundingClientRect().top : 0, { id, d } = b.dataset;
  let g = null, hit = null;
  const mv = ev => {
    if (!g && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    if (!g) { g = document.createElement('div'); g.id = 'ghost'; document.body.append(g); }
    const c = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.col');
    document.querySelectorAll('.col.over').forEach(o => o !== c && o.classList.remove('over')); c?.classList.add('over');
    hit = null;
    if (c) { const m = clamp(Math.round((ev.clientY - off - c.getBoundingClientRect().top) / 12) * 15 + +c.dataset.h0 * 60, 0, 1425); hit = [c.dataset.col, `${pad(Math.floor(m / 60))}:${pad(m % 60)}`]; }
    g.textContent = S[id].title + (hit ? ' ' + hit[1] : ''); g.style.left = ev.clientX + 10 + 'px'; g.style.top = ev.clientY + 10 + 'px';
  };
  const end = ev => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if (!g) return;
    g.remove(); document.querySelectorAll('.col.over').forEach(o => o.classList.remove('over'));
    dragged = true; setTimeout(() => { dragged = false; }, 50); // el clic que sigue a soltar no abre nada
    if (hit && ev.type === 'pointerup') moveTask(id, d, ...hit);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});
const route = () => { const h = location.hash.slice(1); view = VIEWS[h] ? h : 'hoy'; flip = false; if (ready) draw(); };
addEventListener('hashchange', () => { Object.keys(wait).forEach(commit); route(); scrollTo(0, 0); });

/* ---------- arranque ---------- */
let mic = null, listening = false, dl = null;
const hot = window.claude?.hot, snap = () => hot?.snapshot?.(() => ({ draft, cur, wk, note, view }));
function start(prev) {
  if (prev?.draft) { Object.assign(draft, prev.draft); cur = prev.cur || cur; wk = prev.wk || wk; note = prev.note || null; }
  route(); draw(); $('#app').inert = true;
  const go = () => { if (ready) return; ready = true; $('#app').inert = false; $('#msg').textContent = ''; draw(); };
  const slow = setTimeout(() => { if (!ready) $('#msg').textContent = 'Está tardando en cargar tus datos. Comprueba la conexión; en cuanto lleguen podrás escribir.'; }, 10000);
  const use = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  use('db').then(db => {
    if (!db) { clearTimeout(slow); go(); $('#msg').textContent = 'Tus datos no están disponibles aquí y lo que escribas no se guardará. Abre el planner con tu sesión de Claude iniciada.'; return; }
    col = db.collection('p');
    col.onSnapshot(s => {
      const ids = new Set();
      for (const d of s.docs) { ids.add(d.id); if (!(d.id in pend)) S[d.id] = clone(d.data()); }
      for (const k in S) if (!ids.has(k) && !(k in pend)) delete S[k];
      if (!s.metadata.fromCache) { clearTimeout(slow); if (!ready) { status('Guardado'); return go(); } }
      soft();
    }, () => { clearTimeout(slow); $('#app').inert = true; ready = false; $('#msg').textContent = 'Se ha perdido la conexión con tus datos. Recarga la página para seguir.'; });
  });
  use('downloads').then(d => { dl = d; });
  use('dictation').then(d => {
    if (!d) return; mic = d;
    d.onFinal(({ text }) => { draft.dump = (draft.dump ? draft.dump + '\n' : '') + text; const e = $('#dump'); if (e) e.value = draft.dump; });
    d.onState(({ state }) => { const on = state === 'listening'; if (on !== listening) { listening = on; soft(); } });
    soft();
  });
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}
