// Интерфейс калка ФФККР. Обычный JS без сборки: страница общается с сервером через /api.

// ---------- помощники ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
async function api(method, path, body, raw = false) {
  const r = await fetch('/api/' + path, {
    method, body: raw ? body : body === undefined ? undefined : JSON.stringify(body),
    headers: raw ? { 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' },
  });
  const v = await r.json();
  if (!r.ok) throw new Error(v.error ?? r.statusText);
  return v;
}
let toastTimer;
/**
 * Оповещение, которое остаётся на экране, пока его не закроют: ошибки, сбои, ненайденные элементы, обновления.
 * kind: 'err' — красное, 'info' — синее.
 */
function notify(msg, { title = 'Ошибка', kind = 'err', extra = null } = {}) {
  let box = $('#notices');
  if (!box) { box = h('div', { id: 'notices' }); document.body.append(box); }
  const text = String(msg ?? '');
  // одно и то же сообщение не дублируем
  for (const n of box.children) if (n.dataset.text === text) { n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); return n; }
  const card = h('div', { class: 'notice ' + kind, 'data-text': text, role: 'alert' },
    h('div', { class: 'notice-head' }, h('b', {}, title), h('button', { class: 'x', title: 'Закрыть', onclick: () => card.remove() }, '✕')),
    h('div', { class: 'notice-body' }, text), extra);
  box.prepend(card);
  while (box.children.length > 6) box.lastChild.remove();
  return card;
}
window.addEventListener('error', (e) => notify(`${e.message}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`, { title: 'Сбой программы' }));
window.addEventListener('unhandledrejection', (e) => notify(e.reason?.message ?? String(e.reason), { title: 'Сбой программы' }));

/**
 * Выравнивание колонок во всех таблицах окна и печати: заголовок встаёт так же, как данные под ним.
 * Числа, баллы, время, номера — колонка по правому краю (если ячейки уже .n) или по центру; текст — по левому.
 */
const NUMERIC = /^[-+−]?\d[\d\s]*([.,:]\d+)*(\s*[–—-]\s*\d[\d\s]*([.,:]\d+)*)?\s*$/;
function alignTables(root) {
  for (const t of root.querySelectorAll('table.t')) {
    const rows = [...t.rows];
    const head = rows.find((r) => r.querySelector('th'));
    if (!head || [...head.cells].some((c) => c.colSpan > 1)) continue;
    const n = head.cells.length;
    const body = rows.filter((r) => r !== head && r.cells.length === n && !r.querySelector('th'));
    for (let i = 0; i < n; i++) {
      const th = head.cells[i];
      const cells = body.map((r) => r.cells[i]);
      if (cells.some((c) => c.classList.contains('n'))) { th.classList.add('n'); continue; }
      if (cells.some((c) => c.classList.contains('c'))) { th.classList.add('c'); continue; }
      if (th.classList.contains('n') || th.classList.contains('c')) { const cl = th.classList.contains('n') ? 'n' : 'c'; cells.forEach((c) => c.classList.add(cl)); continue; }
      const texts = cells.filter((c) => !c.querySelector('input, select, button, textarea')).map((c) => c.textContent.trim()).filter(Boolean);
      if (texts.length && texts.filter((x) => NUMERIC.test(x)).length >= texts.length * 0.8) { th.classList.add('c'); cells.forEach((c) => c.classList.add('c')); }
    }
  }
}
let alignQueued = false;
new MutationObserver(() => { if (alignQueued) return; alignQueued = true; requestAnimationFrame(() => { alignQueued = false; alignTables(document.body); }); })
  .observe(document.documentElement, { childList: true, subtree: true });

function toast(msg, err = false) {
  if (err) { notify(msg); return; }
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), err ? 6000 : 2500);
}
const fmt = (x) => (typeof x === 'number' ? x.toFixed(2) : x ?? '');
const save = (k, v) => localStorage.setItem('calc.' + k, JSON.stringify(v));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('calc.' + k)) ?? d; } catch { return d; } };
function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
function pickFile(accept) {
  return new Promise((res) => { const i = h('input', { type: 'file', accept, onchange: () => res(i.files[0]) }); i.click(); });
}

const DISC = { singles: 'Одиночное катание', pairs: 'Парное катание', ice_dance: 'Танцы на льду', synchro: 'Синхронное катание' };
const GOE = ['goe-5', 'goe-4', 'goe-3', 'goe-2', 'goe-1', 'goe+1', 'goe+2', 'goe+3', 'goe+4', 'goe+5'];
const CATEGORY = {
  jump: 'прыжок', spin: 'вращение', step: 'дорожка', choreo: 'хорео', twist: 'подкрутка', throw: 'выброс', lift: 'поддержка',
  death_spiral: 'тодес', pair_spin: 'парное вращение', pivot: 'обводка', pattern_kp: 'паттерн (ключ. точки)', pattern: 'паттерн',
  dance: 'танцевальный элемент', other: 'другое',
};
const catName = (c) => CATEGORY[c] ?? c;
const SEGMENTS = { SP: 'Короткая программа', FS: 'Произвольная программа', RD: 'Ритм-танец', FD: 'Произвольный танец', PD: 'Паттерн-танец' };
// Дисциплина в файлах верификации (из ISUCalcFS там «singles») -> дисциплина программы
const groupDisc = (g) => ({ singles: 'singles', pairs: 'pairs', dance: 'ice_dance', ice_dance: 'ice_dance', synchro: 'synchro' })[g.discipline] ?? g.discipline;

// ---------- состояние ----------
import { competitionPages } from './competition.js';

const S = { seasons: [], id: null, info: null, page: load('page', 'comp') };

async function loadSeasonInfo() {
  S.info = await api('GET', 'season/' + S.id);
  S.codes = {};
  for (const d of Object.keys(DISC)) {
    const all = [...S.info.elements[d], ...S.info.custom.filter((r) => r.discipline === d)];
    S.codes[d] = [...new Set(all.map((r) => r.code))];
  }
}

async function init() {
  S.seasons = await api('GET', 'seasons');
  const sel = $('#season');
  const fill = () => { sel.replaceChildren(...S.seasons.map((s) => h('option', { value: s.id }, s.title || s.id))); sel.value = S.id; };
  S.id = S.seasons.some((s) => s.id === load('season')) ? load('season') : S.seasons[0]?.id;
  fill();
  sel.onchange = async () => { S.id = sel.value; save('season', S.id); await loadSeasonInfo(); render(); };
  S.refreshSeasons = async (id) => { S.seasons = await api('GET', 'seasons'); if (id) S.id = id; save('season', S.id); fill(); await loadSeasonInfo(); };
  for (const b of $('#nav').children) b.onclick = () => { S.page = b.dataset.page; save('page', S.page); render(); };
  await loadSeasonInfo();
  render();
  void showVersion();
}

/** Номер версии в заголовке и проверка обновлений при запуске */
async function showVersion() {
  const { version } = await api('GET', 'version');
  $('.brand').append(h('small', { class: 'ver', title: 'Версия программы' }, ' v' + version));
  const u = await api('GET', 'update-check');
  if (!u.newer) return;
  notify(`Вышла версия ${u.latest}, у вас ${u.current}. Закройте программу и запустите «Обновить Калк» (Windows — «Обновить Калк.cmd», Mac — «Обновить Калк.command»). Соревнования и справочники сохранятся.`, {
    title: 'Есть обновление', kind: 'info',
    extra: u.changes.length ? h('ul', {}, u.changes.flatMap((c) => c.items.map((i) => h('li', {}, i)))) : null,
  });
}

// ---------- Предпросмотр печати ----------
/** Документ Word (HTML-формат .doc, открывается в Word и LibreOffice): содержимое предпросмотра со стилями таблиц */
function wordDoc(el, title, landscape) {
  alignTables(el);
  const box = el.cloneNode(true);
  box.querySelectorAll('button, input, select, .noprint').forEach((x) => x.remove());
  box.querySelectorAll('.page').forEach((x) => x.setAttribute('style', 'page-break-before:always'));
  // Word и LibreOffice понимают ширины у ячеек первой строки и рамки атрибутами таблицы
  box.querySelectorAll('table').forEach((t) => {
    Object.entries({ border: t.classList.contains('sp') ? '0' : '1', cellspacing: '0', cellpadding: '2', width: '100%' }).forEach(([k, v]) => t.setAttribute(k, v));
    const widths = [...t.querySelectorAll('col')].map((c) => c.style.width);
    const head = t.querySelector('tr');
    if (head && widths.length) [...head.children].forEach((cell, i) => { if (widths[i]) { cell.setAttribute('width', widths[i]); cell.style.width = widths[i]; } });
    t.querySelectorAll('colgroup').forEach((c) => c.remove());
  });
  box.querySelectorAll('td.n, th.n').forEach((c) => c.setAttribute('align', 'right'));
  box.querySelectorAll('td.c, th.c').forEach((c) => c.setAttribute('align', 'center'));
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const size = landscape ? '841.9pt 595.3pt' : '595.3pt 841.9pt';
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page Section1 { size: ${size}; ${landscape ? 'mso-page-orientation: landscape;' : ''} margin: 34pt 28pt 34pt 28pt; }
div.Section1 { page: Section1; }
body { font-family: Arial, sans-serif; font-size: 9pt; }
h1, h2, h3 { font-family: Arial, sans-serif; } h1 { font-size: 14pt; margin: 6pt 0; } h2 { font-size: 12pt; margin: 8pt 0 4pt; } h3 { font-size: 10pt; margin: 8pt 0 3pt; }
p { margin: 2pt 0; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; margin-bottom: 6pt; }
th, td { border: 0.5pt solid #999999; padding: 1.5pt 3pt; font-size: 8.5pt; vertical-align: top; text-align: left; }
th { background: #eef3f8; font-weight: bold; }
.n { text-align: right; } .c { text-align: center; } .muted { color: #555555; } .inv { color: #b42318; }
tr.group td, tr.warmup td { background: #dbe7f3; font-weight: bold; }
.ev { font-weight: bold; font-size: 12pt; text-align: center; border-bottom: 1.5pt solid #000000; }
.ev-line { font-weight: bold; }
h1 { text-align: center; text-transform: uppercase; }
table.sp td { border: none; }
.sp-date { text-align: center; font-weight: bold; font-style: italic; text-decoration: underline; }
.sp-head { font-weight: bold; font-size: 11pt; margin-top: 10pt; }
.sp-name { font-weight: bold; } .sp-club { font-style: italic; font-size: 8pt; }
tr.sp-wu td { text-align: center; font-weight: bold; } tr.sp-ice td { color: #cc0000; font-weight: bold; }
</style></head>
<body><div class="Section1">${box.innerHTML}</div></body></html>`;
}


/** Показать содержимое #print листом A4 с кнопками «Печать / PDF», ориентацией и масштабом. */
function printPreview() {
  const style = $('#page-size') ?? document.head.appendChild(h('style', { id: 'page-size' }));
  const st = { orient: load('porient', 'portrait'), zoom: load('pzoom', 100) };
  const apply = () => {
    style.textContent = `@page { size: A4 ${st.orient}; margin: 12mm 10mm; }`;
    document.body.classList.toggle('landscape', st.orient === 'landscape');
    $('#print').style.zoom = st.zoom / 100;
    save('porient', st.orient); save('pzoom', st.zoom);
  };
  const pick = (opts, key) => { const x = h('select', { onchange: () => { st[key] = key === 'zoom' ? Number(x.value) : x.value; apply(); } }, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))); x.value = String(st[key]); return x; };
  const close = () => { document.body.classList.remove('previewing', 'landscape'); $('#print').style.zoom = ''; $('#print-bar')?.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const doPrint = () => { document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 300); };
  const name = () => `${$('#print').dataset.title || 'Протокол'} ${new Date().toLocaleDateString('ru')}`;
  const savePdf = async () => {
    if (!window.calc?.savePdf) { toast('В окне печати выберите принтер «Сохранить как PDF» и папку'); return doPrint(); }
    document.body.classList.add('printing');
    try { const p = await window.calc.savePdf(name(), st.orient === 'landscape'); if (p) toast('Сохранено: ' + p); }
    catch (e) { toast(e.message, true); } finally { document.body.classList.remove('printing'); }
  };
  const saveWord = async () => {
    const text = wordDoc($('#print'), $('#print').dataset.title || 'Протокол', st.orient === 'landscape');
    try {
      if (window.calc?.saveText) { const p = await window.calc.saveText(name(), text, 'doc', 'Документ Word'); if (p) toast('Сохранено: ' + p); return; }
      if (window.showSaveFilePicker) {
        const fh = await window.showSaveFilePicker({ suggestedName: name() + '.doc', types: [{ description: 'Документ Word', accept: { 'application/msword': ['.doc'] } }] });
        const w = await fh.createWritable(); await w.write(new Blob(['\ufeff', text], { type: 'application/msword' })); await w.close(); toast('Сохранено'); return;
      }
      download(name() + '.doc', '\ufeff' + text, 'application/msword');
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, true); }
  };
  $('#print-bar')?.remove();
  document.body.append(h('div', { id: 'print-bar' },
    h('b', {}, 'Предпросмотр печати'),
    h('label', {}, 'Лист ', pick({ portrait: 'A4 книжный', landscape: 'A4 альбомный' }, 'orient')),
    h('label', {}, 'Масштаб ', pick({ 60: '60%', 75: '75%', 90: '90%', 100: '100%', 125: '125%' }, 'zoom')),
    h('span', { style: 'flex:1' }),
    h('button', { class: 'btn primary', onclick: doPrint }, 'Печать'),
    h('button', { class: 'btn', onclick: savePdf, title: 'Сохранить в файл PDF: программа спросит, куда' }, 'Сохранить PDF…'),
    h('button', { class: 'btn', onclick: saveWord, title: 'Сохранить документ Word (.doc), его можно править' }, 'Сохранить Word…'),
    h('button', { class: 'btn', onclick: close }, 'Закрыть')));
  document.addEventListener('keydown', onKey);
  document.body.classList.add('previewing');
  apply();
  window.scrollTo(0, 0);
}

const CP = competitionPages({ h, $, api, toast, S, save, load, DISC, render: () => render(), printPreview, go: (pg) => { S.page = pg; save('page', pg); render(); window.scrollTo(0, 0); } });

function render() {
  for (const b of $('#nav').children) b.classList.toggle('active', b.dataset.page === S.page);
  const main = $('#main');
  main.replaceChildren();
  const pages = { comp: CP.pageCompetition, master: CP.pageMaster, rules: CP.pageRules, score: pageScore, elements: pageElements, verification: pageVerification, seasons: pageSeasons, recalc: pageRecalc };
  const box = document.createElement('div');
  main.append(box);
  const r = (pages[S.page] ?? pageScore)(box);
  if (r?.catch) r.catch((e) => toast(e.message, true));
}

// ---------- Подсчёт ----------
function newPerformance(n = 5) {
  return {
    name: '', discipline: 'singles', segmentType: 'FS', verification: '', judges: n,
    elements: Array.from({ length: 7 }, () => ({ code: '', judges: Array(n).fill(0), secondHalf: false })),
    components: [
      { name: 'Композиция', factor: 1, marks: Array(n).fill(null) },
      { name: 'Представление', factor: 1, marks: Array(n).fill(null) },
      { name: 'Мастерство катания', factor: 1, marks: Array(n).fill(null) },
    ],
    deductions: [{ name: 'Падения', points: 0 }],
  };
}

function pageScore(main) {
  const P = load('perf', null) ?? newPerformance();
  const persist = () => save('perf', P);
  const resize = (n) => {
    n = Math.max(1, Math.min(15, n | 0));
    const fit = (a, fill) => (a.length > n ? a.slice(0, n) : [...a, ...Array(n - a.length).fill(fill)]);
    P.judges = n;
    P.elements.forEach((e) => (e.judges = fit(e.judges, 0)));
    P.components.forEach((c) => (c.marks = fit(c.marks, null)));
  };
  const groups = () => S.info.verification.filter((g) => groupDisc(g) === P.discipline);
  const out = h('div');

  const draw = () => {
    persist();
    const dl = h('datalist', { id: 'codes' }, (S.codes[P.discipline] ?? []).map((c) => h('option', { value: c })));
    const judgesHead = Array.from({ length: P.judges }, (_, i) => h('th', { class: 'n' }, 'С' + (i + 1)));
    const elRows = P.elements.map((e, i) => h('tr', {},
      h('td', {}, i + 1),
      h('td', {}, h('input', { class: 'code', list: 'codes', value: e.code, placeholder: 'например 3Lz+3T', oninput: (ev) => { e.code = ev.target.value.trim(); persist(); } })),
      h('td', { title: 'Вторая половина программы' }, h('input', { type: 'checkbox', checked: e.secondHalf, onchange: (ev) => { e.secondHalf = ev.target.checked; persist(); } })),
      e.judges.map((g, j) => h('td', {}, h('input', { class: 'goe', type: 'number', min: -5, max: 5, step: 1, value: g ?? '', oninput: (ev) => { e.judges[j] = ev.target.value === '' ? null : Number(ev.target.value); persist(); } }))),
      h('td', {}, h('button', { class: 'x', title: 'Удалить', onclick: () => { P.elements.splice(i, 1); draw(); } }, '✕')),
    ));
    const compRows = P.components.map((c, i) => h('tr', {},
      h('td', {}, h('input', { value: c.name, oninput: (ev) => { c.name = ev.target.value; persist(); } })),
      h('td', {}, h('input', { class: 'num', type: 'number', step: 0.01, value: c.factor, oninput: (ev) => { c.factor = Number(ev.target.value); persist(); } })),
      c.marks.map((m, j) => h('td', {}, h('input', { class: 'mark', type: 'number', min: 0, max: 10, step: 0.25, value: m ?? '', oninput: (ev) => { c.marks[j] = ev.target.value === '' ? null : Number(ev.target.value); persist(); } }))),
      h('td', {}, h('button', { class: 'x', onclick: () => { P.components.splice(i, 1); draw(); } }, '✕')),
    ));
    const dedRows = P.deductions.map((d, i) => h('div', { class: 'row', style: 'margin-bottom:4px' },
      h('input', { value: d.name, oninput: (ev) => { d.name = ev.target.value; persist(); } }),
      h('input', { class: 'num', type: 'number', step: 0.5, value: d.points, oninput: (ev) => { d.points = Number(ev.target.value); persist(); } }),
      h('button', { class: 'x', onclick: () => { P.deductions.splice(i, 1); draw(); } }, '✕')));
    const vsel = h('select', { onchange: (ev) => { P.verification = ev.target.value; persist(); } },
      h('option', { value: '' }, '— без проверки —'),
      groups().map((g) => h('option', { value: g.name }, `${g.name} (${g.segment})`)));
    vsel.value = P.verification;

    out.replaceChildren(
      h('h1', {}, 'Подсчёт выступления'),
      h('p', { class: 'hint' }, 'Введите элементы, как их называет техническая бригада, и оценки судей. Программа проверит содержание по разряду и посчитает протокол.'),
      h('div', { class: 'card noprint' },
        h('div', { class: 'row' },
          h('label', { class: 'f' }, 'Спортсмен / заметка', h('input', { value: P.name, style: 'width:220px', oninput: (ev) => { P.name = ev.target.value; persist(); } })),
          h('label', { class: 'f' }, 'Дисциплина', sel(DISC, P.discipline, (v) => { P.discipline = v; P.verification = ''; draw(); })),
          h('label', { class: 'f' }, 'Программа', sel(SEGMENTS, P.segmentType, (v) => { P.segmentType = v; draw(); })),
          h('label', { class: 'f' }, 'Разряд (верификация)', vsel),
          h('label', { class: 'f' }, 'Судей', h('input', { class: 'num', type: 'number', min: 1, max: 15, value: P.judges, onchange: (ev) => { resize(Number(ev.target.value)); draw(); } })),
        ),
        h('h2', {}, 'Элементы'), dl,
        h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Элемент'), h('th', { title: 'Вторая половина' }, '2-я пол.'), judgesHead, h('th', {})), elRows),
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'btn', onclick: () => { P.elements.push({ code: '', judges: Array(P.judges).fill(0), secondHalf: false }); draw(); } }, '+ элемент')),
        h('div', { class: 'grid2' },
          h('div', {}, h('h2', {}, 'Компоненты'),
            h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Компонент'), h('th', {}, 'Коэфф.'), judgesHead.map((x) => x.cloneNode(true)), h('th', {})), compRows),
            h('button', { class: 'btn', style: 'margin-top:6px', onclick: () => { P.components.push({ name: '', factor: 1, marks: Array(P.judges).fill(null) }); draw(); } }, '+ компонент')),
          h('div', {}, h('h2', {}, 'Снижения (баллы, со знаком минус)'), dedRows,
            h('button', { class: 'btn', onclick: () => { P.deductions.push({ name: '', points: -1 }); draw(); } }, '+ снижение'))),
        h('div', { class: 'row', style: 'margin-top:14px' },
          h('button', { class: 'btn primary', onclick: calc }, 'Посчитать'),
          h('button', { class: 'btn', onclick: () => download((P.name || 'выступление') + '.json', JSON.stringify(P, null, 2)) }, 'Сохранить в файл'),
          h('button', { class: 'btn', onclick: async () => { const f = await pickFile('.json'); if (!f) return; Object.assign(P, fromFile(JSON.parse(await f.text()))); draw(); } }, 'Открыть файл'),
          h('button', { class: 'btn danger', onclick: () => { Object.assign(P, newPerformance(P.judges), { discipline: P.discipline, segmentType: P.segmentType, verification: P.verification }); draw(); } }, 'Очистить')),
      ),
      h('div', { id: 'protocol' }),
    );
  };
  // файл из examples/ или старого формата
  const fromFile = (v) => {
    const n = v.judges ?? v.elements?.[0]?.judges?.length ?? 5;
    return { ...newPerformance(n), ...v, discipline: v.discipline === 'singles_pairs' ? 'singles' : v.discipline, judges: n,
      components: (v.components ?? []).map((c) => ({ ...c, marks: c.marks.length < n ? [...c.marks, ...Array(n - c.marks.length).fill(null)] : c.marks })) };
  };
  async function calc() {
    const input = {
      discipline: P.discipline, segmentType: P.segmentType, verification: P.verification || undefined,
      elements: P.elements.filter((e) => e.code).map((e) => ({ code: e.code, judges: e.judges, secondHalf: e.secondHalf })),
      components: P.components.filter((c) => c.name && c.marks.some((m) => m !== null)),
      deductions: P.deductions.filter((d) => d.points),
    };
    try { protocol(await api('POST', `season/${S.id}/score`, input), input); } catch (e) { toast(e.message, true); }
  }
  function protocol(r, input) {
    const res = r.result;
    const box = $('#protocol');
    box.replaceChildren(h('div', { class: 'card protocol' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('div', {}, h('h1', {}, P.name || 'Протокол'), h('div', { class: 'muted' }, `${DISC[P.discipline]} · ${SEGMENTS[P.segmentType] ?? P.segmentType}${P.verification ? ' · ' + P.verification : ''} · ${S.info.config.title}`)),
        h('button', { class: 'btn noprint', onclick: () => { $('#print').replaceChildren(box.firstElementChild.cloneNode(true)); $('#print').dataset.title = P.name ? `Протокол: ${P.name}` : 'Протокол'; printPreview(); } }, 'Печать')),
      input.verification ? h('div', { style: 'margin:8px 0' }, r.violations.length
        ? r.violations.map((v) => h('div', { class: 'violation' }, `${v.invalidated ? '* ' : '! '}${v.element !== undefined ? `элемент ${v.element + 1}: ` : ''}${v.message}`))
        : h('div', { class: 'ok' }, '✓ Содержание программы соответствует разряду')) : null,
      h('table', { class: 't', style: 'margin-top:8px' },
        h('tr', {}, h('th', {}, '№'), h('th', {}, 'Элемент'), h('th', {}, 'Инфо'), h('th', { class: 'n' }, 'База'), h('th', { class: 'n' }, 'GOE'),
          Array.from({ length: P.judges }, (_, i) => h('th', { class: 'n' }, 'С' + (i + 1))), h('th', { class: 'n' }, 'Оценка')),
        res.elements.map((e, i) => h('tr', {},
          h('td', {}, i + 1), h('td', { class: e.code.includes('*') ? 'inv' : '' }, e.code),
          h('td', {}, e.factors.filter((f) => f.startsWith('x')).length ? 'x' : ''),
          h('td', { class: 'n' }, fmt(e.base)), h('td', { class: 'n' }, fmt(e.goe)),
          input.elements[i].judges.map((g) => h('td', { class: 'n' }, g === null ? '' : g > 0 ? '+' + g : g)),
          h('td', { class: 'n' }, h('b', {}, fmt(e.score))))),
        h('tr', {}, h('td', { colspan: 5 + P.judges }, h('b', {}, 'Техника (TES)')), h('td', { class: 'n' }, h('b', {}, fmt(res.tes))))),
      res.components.length ? h('table', { class: 't', style: 'margin-top:10px' },
        h('tr', {}, h('th', {}, 'Компонент'), h('th', { class: 'n' }, 'Коэфф.'), h('th', { class: 'n' }, 'Среднее'), h('th', { class: 'n' }, 'Баллы')),
        res.components.map((c) => h('tr', {}, h('td', {}, c.name), h('td', { class: 'n' }, c.factor), h('td', { class: 'n' }, fmt(c.mean)), h('td', { class: 'n' }, fmt(c.score)))),
        h('tr', {}, h('td', { colspan: 3 }, h('b', {}, 'Компоненты (PCS)')), h('td', { class: 'n' }, h('b', {}, fmt(res.pcs))))) : null,
      h('div', { class: 'row', style: 'margin-top:12px;justify-content:flex-end;gap:24px' },
        h('div', {}, 'Снижения: ', h('b', {}, fmt(-res.deductions))),
        h('div', { class: 'total' }, 'ИТОГО: ', fmt(res.total))),
      res.errors.length ? h('div', { style: 'margin-top:8px' }, res.errors.map((e) => h('div', { class: 'violation' }, e))) : null,
    ));
    box.scrollIntoView({ behavior: 'smooth' });
  }
  draw();
  main.append(out);
}

function sel(options, value, onchange) {
  const s = h('select', { onchange: (ev) => onchange(ev.target.value) }, Object.entries(options).map(([k, v]) => h('option', { value: k }, v)));
  s.value = value;
  return s;
}

// ---------- Элементы ----------
function pageElements(main) {
  const st = load('elements', { disc: 'singles', source: 'all', q: '', cat: '' });
  const info = S.info;
  let dirtySov = new Set();
  let dirtyCustom = false;
  const out = h('div');

  const draw = () => {
    save('elements', st);
    const d = st.disc;
    const sov = info.elements[d].map((r) => ({ r, custom: false }));
    const custom = info.custom.filter((r) => r.discipline === d).map((r) => ({ r, custom: true }));
    const cats = [...new Set([...sov, ...custom].map((x) => x.r.category))];
    const q = st.q.toLowerCase();
    const rows = [...(st.source !== 'custom' ? sov : []), ...(st.source !== 'sov' ? custom : [])]
      .filter((x) => (!st.cat || x.r.category === st.cat) && (!q || x.r.code.toLowerCase().includes(q) || (x.r.name ?? '').toLowerCase().includes(q)));
    const shown = rows.slice(0, 400);
    const mark = (x) => { if (x.custom) dirtyCustom = true; else dirtySov.add(d); saveBtn.disabled = false; };
    const cell = (x, k) => h('input', { class: 'cell', value: x.r[k] ?? '', oninput: (ev) => { x.r[k] = ev.target.value.replace(',', '.'); mark(x); } });
    const saveBtn = h('button', { class: 'btn primary', disabled: !dirtySov.size && !dirtyCustom, onclick: saveAll }, 'Сохранить изменения');

    out.replaceChildren(
      h('h1', {}, 'Элементы и стоимости'),
      h('p', { class: 'hint' }, 'Шкала ISU загружается из PDF (раздел «Сезоны»). Свои элементы ФФККР со своей стоимостью добавляются здесь. Пустые колонки GOE у своих элементов считаются автоматически: «% GOE» от базы за каждую ступень.'),
      h('div', { class: 'tabs' }, Object.entries(DISC).map(([k, v]) => h('button', { class: k === d ? 'active' : '', onclick: () => { st.disc = k; st.cat = ''; draw(); } },
        `${v} (${info.elements[k].length + info.custom.filter((r) => r.discipline === k).length})`))),
      h('div', { class: 'card' },
        h('div', { class: 'row' },
          h('label', { class: 'f' }, 'Поиск по коду или названию', h('input', { value: st.q, placeholder: '3Lz, Death Spiral…', oninput: (ev) => { st.q = ev.target.value; draw(); const i = $('input', out); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } })),
          h('label', { class: 'f' }, 'Тип', sel({ '': 'все', ...Object.fromEntries(cats.map((c) => [c, catName(c)])) }, st.cat, (v) => { st.cat = v; draw(); })),
          h('label', { class: 'f' }, 'Откуда', sel({ all: 'все', sov: 'шкала ISU', custom: 'свои элементы' }, st.source, (v) => { st.source = v; draw(); })),
          h('div', { style: 'flex:1' }),
          saveBtn,
        ),
        addForm(d),
      ),
      h('div', { class: 'muted', style: 'margin:4px 0' }, `Показано ${shown.length} из ${rows.length}` + (rows.length > shown.length ? '. Уточните поиск, чтобы увидеть остальные.' : '')),
      h('div', { class: 'scroll' }, h('table', { class: 't' },
        h('tr', {}, h('th', {}, 'Код'), h('th', {}, 'Название'), h('th', {}, 'Тип'), h('th', { class: 'n' }, 'База'), h('th', { class: 'n' }, '% GOE'),
          GOE.map((g) => h('th', { class: 'n' }, g.slice(3))), h('th', {}, '')),
        shown.map((x) => h('tr', { class: x.custom ? 'custom' : '' },
          h('td', {}, h('b', {}, x.r.code), ' ', x.custom ? h('span', { class: 'badge custom' }, 'свой') : null),
          h('td', {}, x.custom ? h('input', { class: 'wide', value: x.r.name, oninput: (ev) => { x.r.name = ev.target.value; mark(x); } }) : x.r.name || h('span', { class: 'muted' }, x.r.group || x.r.section)),
          h('td', {}, catName(x.r.category)),
          h('td', { class: 'n' }, cell(x, 'base')),
          h('td', { class: 'n' }, x.custom ? cell(x, 'goe_percent') : ''),
          GOE.map((g) => h('td', { class: 'n' }, cell(x, g))),
          h('td', {}, x.custom ? h('button', { class: 'x', title: 'Удалить свой элемент', onclick: () => { info.custom.splice(info.custom.indexOf(x.r), 1); mark(x); draw(); } }, '✕') : null),
        )))),
    );
  };

  const addForm = (d) => {
    const f = { code: '', name: '', category: 'other', base: '', goe_percent: '10' };
    const cats = Object.fromEntries(Object.entries(CATEGORY).filter(([k]) => !k.startsWith('pattern') && k !== 'dance' || d === 'ice_dance'));
    return h('details', { style: 'margin-top:10px' }, h('summary', {}, h('b', {}, '+ Добавить свой элемент')),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('label', { class: 'f' }, 'Код', h('input', { class: 'code', oninput: (ev) => (f.code = ev.target.value.trim()) })),
        h('label', { class: 'f' }, 'Название', h('input', { style: 'width:260px', oninput: (ev) => (f.name = ev.target.value) })),
        h('label', { class: 'f' }, 'Тип (для верификации)', sel(cats, f.category, (v) => (f.category = v))),
        h('label', { class: 'f' }, 'Базовая стоимость', h('input', { class: 'num', oninput: (ev) => (f.base = ev.target.value.replace(',', '.')) })),
        h('label', { class: 'f' }, '% GOE за ступень', h('input', { class: 'num', value: f.goe_percent, oninput: (ev) => (f.goe_percent = ev.target.value) })),
        h('button', { class: 'btn primary', onclick: () => {
          if (!f.code || f.base === '' || isNaN(Number(f.base))) return toast('Укажите код и базовую стоимость', true);
          if (S.codes[d].includes(f.code) && !confirm(`Элемент ${f.code} уже есть. Свой элемент заменит его стоимость. Продолжить?`)) return;
          info.custom.push({ discipline: d, category: f.category, code: f.code, name: f.name, base: Number(f.base).toFixed(2), goe_percent: f.goe_percent, comment: 'добавлен в интерфейсе' });
          dirtyCustom = true; st.source = 'custom'; st.q = f.code; draw();
          toast('Элемент добавлен. Нажмите «Сохранить изменения».');
        } }, 'Добавить')));
  };

  async function saveAll() {
    try {
      for (const d of dirtySov) await api('PUT', `season/${S.id}/elements/${d}`, { rows: info.elements[d] });
      if (dirtyCustom) await api('PUT', `season/${S.id}/custom`, { rows: info.custom });
      dirtySov = new Set(); dirtyCustom = false;
      await loadSeasonInfo();
      toast('Сохранено');
      render();
    } catch (e) { toast(e.message, true); }
  }
  draw();
  main.append(out);
}

// ---------- Верификация ----------
const RULES = {
  required: { name: 'Обязательный элемент', desc: 'В программе должен быть хотя бы min элементов из списка.', fields: ['element_types', 'elements', 'match', 'min'] },
  forbidden: { name: 'Запрещённые элементы', desc: 'Элементы из списка получают «*» (не засчитываются).', fields: ['element_types', 'elements', 'match'] },
  allowed_only: { name: 'Разрешены только', desc: 'Элементы этого типа, которых нет в списке, получают «*».', fields: ['element_types', 'elements', 'match'] },
  max_elements: { name: 'Не больше N элементов', desc: 'Лишние элементы этого типа (сверх max) получают «*».', fields: ['element_types', 'elements', 'match', 'max'] },
  jump_rotations: { name: 'Обороты прыжков', desc: 'Прыжки с числом оборотов вне min–max получают «*». Например, каскад 2+2 в 1 юн.: 1T в 2Lo+1T не засчитывается.', fields: ['scope', 'min_rotations', 'max_rotations'] },
  max_jumps_in_combination: { name: 'Прыжков в каскаде', desc: 'В каскаде не больше max прыжков, лишние получают «*».', fields: ['max'] },
  max_repeats: { name: 'Повторы', desc: 'Один прыжок (или вращение) не больше max раз. «По типу» — 2T и 3T считаются одним прыжком (тулуп).', fields: ['element_types', 'elements', 'max', 'scope', 'by', 'per_element'] },
  max_combinations_with_jumps: { name: 'Каскадов из N прыжков', desc: 'Не больше max каскадов, в которых jumps и более прыжков.', fields: ['max', 'jumps'] },
};
const FIELD = {
  element_types: 'Типы элементов (через запятую): jump, solo_jump, combination, sequence, spin, step, choreo, lift…',
  elements: 'Коды элементов (через запятую)', match: 'Сравнение кодов', min: 'min', max: 'max', jumps: 'прыжков в каскаде',
  scope: 'Где', by: 'Считать', per_element: 'Одинаковые в каскаде', min_rotations: 'мин. оборотов', max_rotations: 'макс. оборотов',
};

// ---------- Простое описание верификации ----------
const VT = { jump: 'прыжковых элементов', spin: 'вращений', step: 'дорожек шагов', choreo: 'хореографических последовательностей',
  lift: 'поддержек', twist: 'подкруток', throw: 'выбросов', death_spiral: 'тодесов', pair_spin: 'парных вращений' };
const VT_ONE = { '': 'любой элемент', jump: 'прыжок (любой)', solo_jump: 'сольный прыжок', combination: 'каскад', sequence: 'секвенция', spin: 'вращение', step: 'дорожка шагов', choreo: 'хореографическая последовательность',
  lift: 'поддержка', twist: 'подкрутка', throw: 'выброс', death_spiral: 'тодес', pair_spin: 'парное вращение' };
const codesStr = (r) => (r.elements ?? []).join(', ');
/** Типы элемента по его коду из таблиц элементов сезона (StSq → дорожка шагов, ChSq → хореографическая последовательность…) */
function kindsOfCode(disc, code) {
  const all = [...(S.info.elements[disc] ?? []), ...S.info.custom.filter((r) => r.discipline === disc)];
  let hit = all.filter((r) => r.code === code);
  if (!hit.length) hit = all.filter((r) => r.code.startsWith(code) && /^[0-9BV]*$/.test(r.code.slice(code.length)));
  return [...new Set(hit.map((r) => r.category))];
}
/** Типы для списка кодов (неизвестные коды пропускаются); null — если ни один код не найден */
function kindsOfCodes(disc, codes) {
  const k = [...new Set(codes.flatMap((c) => kindsOfCode(disc, c)))];
  return k.length ? k : null;
}
/** «дорожка шагов (StSq), хореографическая последовательность (ChSpl)» — тип с кодами, если типов несколько */
function kindsLabel(disc, codes) {
  const by = new Map();
  for (const c of codes) for (const k of kindsOfCode(disc, c)) by.set(k, [...(by.get(k) ?? []), c]);
  if (by.size <= 1) return [...by.keys()].map((k) => VT_ONE[k] ?? k).join('');
  return [...by].map(([k, cs]) => `${VT_ONE[k] ?? k} (${cs.join(', ')})`).join('; ');
}
const typesStr = (r) => (r.element_types ?? []).map((t) => VT_ONE[t] ?? t).join(' / ');
/** Описание правила обычными словами */
function ruleText(r) {
  const what = r.elements?.length ? codesStr(r) : typesStr(r) || 'элементы';
  switch (r.type) {
    case 'required': return `Обязательно: не меньше ${r.min ?? 1} из ${what}${r.match === 'family' ? ' (любой уровень)' : ''}`;
    case 'forbidden': return `Запрещено: ${what}`;
    case 'allowed_only': return `Разрешены только: ${what}`;
    case 'max_elements': {
      if (r.elements?.length) return `Не больше ${r.max} из ${what}`;
      const t = r.element_types ?? [];
      const plural = t.includes('jump') ? VT.jump : t.length === 2 && t.includes('combination') && t.includes('sequence') ? 'каскадов и комбинаций прыжков' : t.length === 1 ? ({ combination: 'каскадов', sequence: 'комбинаций прыжков (SEQ)', solo_jump: 'сольных прыжков', ...VT })[t[0]] ?? t[0] : typesStr(r) || 'элементов';
      return `Не больше ${r.max} ${plural}`;
    }
    case 'max_jumps_in_combination': return `В каскаде не больше ${r.max} прыжков`;
    case 'max_repeats': {
      const spin = (r.element_types ?? []).length > 0 && !(r.element_types ?? []).some((t) => t === 'jump' || t === 'solo_jump' || t === 'combination' || t === 'sequence');
      const subj = r.elements?.length ? `${spin ? 'Элементы' : 'Прыжки'} ${what}` : spin ? `Одно ${(r.element_types ?? []).map((t) => VT_ONE[t] ?? t).join(' / ')}` : r.by === 'type' ? 'Прыжок одного типа (любые обороты)' : 'Один прыжок';
      return `${subj} — не больше ${r.max} раз${r.scope === 'combination' ? ' в каскаде' : ''}`;
    }
    case 'jump_rotations': return `Обороты прыжков${r.scope === 'combination' ? ' в каскадах' : r.scope === 'solo' ? ' (сольные)' : ''}: от ${r.min_rotations ?? '—'} до ${r.max_rotations ?? '—'}`;
    case 'max_combinations_with_jumps': return `Не больше ${r.max} каскадов из ${r.jumps} и более прыжков`;
    default: return r.name;
  }
}
/** Простой конструктор: сколько каких элементов, обязательные, запрещённые. Пишет те же правила, что подробный редактор ниже. */
function simpleVerif(g, touch, redraw) {
  const pairs = groupDisc(g) === 'pairs';
  const kinds = pairs ? ['jump', 'spin', 'step', 'choreo', 'lift', 'twist', 'throw', 'death_spiral', 'pair_spin'] : ['jump', 'spin', 'step', 'choreo'];
  const isCount = (t) => (r) => r.type === 'max_elements' && !r.elements?.length && (t === 'jump' ? (r.element_types ?? []).includes('jump') : (r.element_types ?? []).length === 1 && r.element_types[0] === t);
  const slot = (find, make, label) => {
    const r = g.rules.find(find);
    return h('label', { class: 'f' }, label, h('input', { class: 'num', type: 'number', min: 0, placeholder: 'нет', value: r?.max ?? '', onchange: (ev) => {
      const v = ev.target.value;
      const cur = g.rules.find(find);
      if (v === '') { if (cur) g.rules.splice(g.rules.indexOf(cur), 1); } else if (cur) cur.max = Number(v); else g.rules.push({ ...make(), max: Number(v) });
      touch(); redraw();
    } }));
  };
  const disc = groupDisc(g);
  // Если коды указаны — тип определяется по ним (StSq — дорожка шагов, ChSq — хореографическая последовательность),
  // выбирать вручную нужно только когда кодов нет («запрещены все поддержки»)
  const typeSel = (r) => {
    const auto = r.elements?.length ? kindsOfCodes(disc, r.elements) : null;
    if (auto) return h('span', { title: 'Тип определён по кодам элементов' }, kindsLabel(disc, r.elements));
    return sel(VT_ONE, r.element_types?.[0] ?? '', (v) => { if (v) r.element_types = [v]; else delete r.element_types; touch(); redraw(); });
  };
  const codesIn = (r, w = 320) => h('input', { style: `width:${w}px`, placeholder: 'коды через запятую, например 1A, 2S, 2T', value: codesStr(r), onchange: (ev) => {
    const v = ev.target.value.split(/[,;\s]+/).filter(Boolean);
    if (v.length) { r.elements = v; const k = kindsOfCodes(disc, v); if (k) r.element_types = k; } else delete r.elements;
    touch(); redraw(); } });
  const del = (r) => h('button', { class: 'x', title: 'Убрать', onclick: () => { g.rules.splice(g.rules.indexOf(r), 1); touch(); redraw(); } }, '✕');
  const required = g.rules.filter((r) => r.type === 'required');
  const forbidden = g.rules.filter((r) => r.type === 'forbidden');
  return h('div', { class: 'card simple-verif' },
    h('h2', { style: 'margin-top:0' }, 'Простое описание'),
    h('p', { class: 'hint' }, 'Заполните три части: сколько каких элементов можно, какие обязательны, какие запрещены. Пустое поле — без ограничения. Подробные правила ниже меняются вместе с этими полями.'),
    h('h3', {}, '1. Сколько элементов (не больше)'),
    h('div', { class: 'row' },
      kinds.map((t) => slot(isCount(t), () => ({ name: `не больше ${VT[t]}`, type: 'max_elements', element_types: [t] }), VT[t][0].toUpperCase() + VT[t].slice(1))),
      pairs ? null : slot((r) => r.type === 'max_elements' && !r.elements?.length && (r.element_types ?? []).length === 1 && r.element_types[0] === 'combination', () => ({ name: 'не больше каскадов', type: 'max_elements', element_types: ['combination'] }), 'Каскадов'),
      slot((r) => r.type === 'max_jumps_in_combination', () => ({ name: 'прыжков в каскаде', type: 'max_jumps_in_combination' }), 'Прыжков в каскаде'),
      slot((r) => r.type === 'max_repeats' && !r.elements?.length && (r.scope ?? 'program') === 'program' && r.by !== 'type' && (!r.element_types?.length || r.element_types.includes('jump')), () => ({ name: 'повтор прыжка', type: 'max_repeats', element_types: ['jump'], scope: 'program' }), 'Один прыжок, раз')),
    h('h3', {}, '2. Обязательные элементы'),
    required.length ? h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Не меньше'), h('th', {}, 'Из элементов'), h('th', {}, 'Тип'), h('th', {}, 'Уровень'), h('th', {})),
      required.map((r) => h('tr', {},
        h('td', {}, h('input', { class: 'num', type: 'number', min: 1, value: r.min ?? 1, onchange: (ev) => { r.min = Number(ev.target.value) || 1; touch(); redraw(); } })),
        h('td', {}, codesIn(r)), h('td', {}, typeSel(r)),
        h('td', {}, sel({ exact: 'точно', family: 'любой' }, r.match ?? 'exact', (v) => { r.match = v; touch(); redraw(); })), h('td', {}, del(r))))) : h('p', { class: 'muted' }, 'Нет обязательных элементов.'),
    h('button', { class: 'btn small', onclick: () => { g.rules.push({ name: 'обязательный элемент', type: 'required', min: 1, match: 'exact' }); touch(); redraw(); } }, '+ Обязательный элемент'),
    h('h3', {}, '3. Запрещено'),
    forbidden.length ? h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Элементы'), h('th', {}, 'Тип'), h('th', {})),
      forbidden.map((r) => h('tr', {}, h('td', {}, codesIn(r, 420)), h('td', {}, typeSel(r)), h('td', {}, del(r))))) : h('p', { class: 'muted' }, 'Ничего не запрещено.'),
    h('button', { class: 'btn small', onclick: () => { g.rules.push({ name: 'запрещённые элементы', type: 'forbidden' }); touch(); redraw(); } }, '+ Запрещённые элементы'),
    h('h3', {}, 'Итог: как это читается'),
    h('ol', { class: 'verif-text' }, g.rules.map((r) => h('li', {}, ruleText(r), r.name ? h('span', { class: 'muted' }, ` — ${r.name}`) : null))));
}

function pageVerification(main) {
  const st = load('verif', { file: null, disc: 'singles' });
  const groups = S.info.verification;
  let dirty = false;
  const out = h('div');
  const draw = () => {
    save('verif', st);
    const list = groups.filter((g) => groupDisc(g) === st.disc);
    const g = groups.find((x) => x.file === st.file && groupDisc(x) === st.disc) ?? list[0];
    if (g) st.file = g.file;
    const touch = () => { dirty = true; saveBtn.disabled = false; };
    const saveBtn = h('button', { class: 'btn primary', disabled: !dirty, onclick: async () => {
      try { await api('PUT', `season/${S.id}/verification/${encodeURIComponent(g.file)}`, { group: g }); dirty = false; toast('Сохранено'); draw(); } catch (e) { toast(e.message, true); }
    } }, 'Сохранить');
    const ruleBox = (r, i) => {
      const meta = RULES[r.type] ?? { name: r.type, desc: '', fields: Object.keys(r).filter((k) => !['name', 'type', 'comment', 'review'].includes(k)) };
      const input = (k) => {
        if (k === 'match') return sel({ exact: 'точно (CCoSp4)', family: 'любой уровень (CCoSp)' }, r.match ?? 'exact', (v) => { r.match = v; touch(); });
        if (k === 'by') return sel({ code: 'по коду (3T)', type: 'по типу (тулуп)' }, r.by ?? 'code', (v) => { if (v === 'type') r.by = v; else delete r.by; touch(); });
        if (k === 'per_element') return sel({ '': 'каждый раз', '1': 'один раз' }, r.per_element ? '1' : '', (v) => { if (v) r.per_element = true; else delete r.per_element; touch(); });
        if (k === 'scope') return sel({ program: 'вся программа', combination: 'в каскадах', solo: 'сольные прыжки', all: 'все прыжки' }, r.scope ?? 'program', (v) => { r.scope = v; touch(); });
        if (k === 'element_types' || k === 'elements')
          return h('input', { style: `width:${k === 'elements' ? 420 : 260}px`, value: (r[k] ?? []).join(', '), oninput: (ev) => { const v = ev.target.value.split(/[,;\s]+/).filter(Boolean); if (v.length) r[k] = v; else delete r[k]; touch(); } });
        return h('input', { class: 'num', type: 'number', value: r[k] ?? '', oninput: (ev) => { if (ev.target.value === '') delete r[k]; else r[k] = Number(ev.target.value); touch(); } });
      };
      return h('div', { class: 'rule' + (r.review ? ' review' : '') },
        h('div', { class: 'head' }, h('span', { class: 'badge' }, meta.name),
          h('input', { class: 'name', value: r.name, oninput: (ev) => { r.name = ev.target.value; touch(); } }),
          h('button', { class: 'x', title: 'Удалить правило', onclick: () => { g.rules.splice(i, 1); touch(); draw(); } }, '✕')),
        h('div', { class: 'desc' }, meta.desc),
        h('div', { class: 'row' }, meta.fields.map((k) => h('label', { class: 'f' }, FIELD[k] ?? k, input(k)))),
        r.review ? h('div', { class: 'row', style: 'margin-top:6px' }, h('span', { class: 'badge warn' }, 'проверить'), h('span', { class: 'muted' }, r.review),
          h('button', { class: 'btn', onclick: () => { delete r.review; touch(); draw(); } }, 'Проверено')) : null,
        r.comment ? h('div', { class: 'muted', style: 'margin-top:4px' }, r.comment) : null,
      );
    };
    const newRule = h('select', {}, Object.entries(RULES).map(([k, v]) => h('option', { value: k }, v.name)));
    out.replaceChildren(
      h('h1', {}, 'Верификация по разрядам'),
      h('p', { class: 'hint' }, 'Содержание программ на сезон: что обязательно, что разрешено, что запрещено. Элемент, нарушающий правило, получает «*» и не засчитывается.'),
      h('div', { class: 'tabs' }, Object.entries(DISC).map(([k, v]) => h('button', { class: k === st.disc ? 'active' : '', onclick: () => { st.disc = k; st.file = null; draw(); } }, `${v} (${groups.filter((x) => groupDisc(x) === k).length})`))),
      h('div', { class: 'cols' },
        h('div', {},
          h('div', { class: 'list' }, list.map((x) => h('div', { class: x === g ? 'active' : '', onclick: () => {
            if (dirty && !confirm('Есть несохранённые изменения. Перейти без сохранения?')) return;
            dirty = false; st.file = x.file; draw();
          } }, x.name, h('small', {}, `${SEGMENTS[x.segment] ?? x.segment} · правил: ${x.rules.length}`)))),
          h('button', { class: 'btn', style: 'margin-top:8px;width:100%', onclick: async () => {
            const name = prompt('Название разряда (например «2 юн», «КМС»)'); if (!name) return;
            const seg = prompt('Программа: SP — короткая, FS — произвольная', 'FS') ?? 'FS';
            const file = name.replace(/[^\wа-яё\- ]/gi, '_') + '_' + seg + '.json';
            const ng = { file, name, discipline: st.disc, segment: seg.toUpperCase(), rules: g ? structuredClone(g.rules) : [] };
            try { await api('PUT', `season/${S.id}/verification/${encodeURIComponent(file)}`, { group: ng }); await loadSeasonInfo(); st.file = file; render(); toast(g ? `Создан разряд, правила скопированы из «${g.name}»` : 'Создан разряд'); } catch (e) { toast(e.message, true); }
          } }, '+ Новый разряд (копия выбранного)')),
        g ? h('div', {},
          h('div', { class: 'card' },
            h('div', { class: 'row' },
              h('label', { class: 'f' }, 'Название разряда', h('input', { value: g.name, oninput: (ev) => { g.name = ev.target.value; touch(); } })),
              h('label', { class: 'f' }, 'Программа', sel(SEGMENTS, g.segment, (v) => { g.segment = v; touch(); })),
              h('div', { style: 'flex:1' }), saveBtn,
              h('button', { class: 'btn danger', onclick: async () => {
                if (!confirm(`Удалить разряд «${g.name}»?`)) return;
                try { await api('DELETE', `season/${S.id}/verification/${encodeURIComponent(g.file)}`); await loadSeasonInfo(); st.file = null; render(); } catch (e) { toast(e.message, true); }
              } }, 'Удалить разряд'))),
          simpleVerif(g, touch, draw),
          h('details', { class: 'card', open: !!st.detailed, ontoggle: (ev) => { st.detailed = ev.target.open; save('verif', st); } },
            h('summary', {}, h('b', {}, `Подробные правила (${g.rules.length})`), h('span', { class: 'muted' }, ' — все виды правил, как в ISUCalcFS: обороты прыжков, «разрешены только», каскады из N прыжков…')),
            g.rules.map(ruleBox),
            h('div', { class: 'row' }, h('label', { class: 'f' }, 'Новое правило', newRule),
              h('button', { class: 'btn', onclick: () => { g.rules.push({ name: RULES[newRule.value].name, type: newRule.value }); touch(); draw(); } }, '+ Добавить правило'))),
        ) : h('div', { class: 'card' }, 'Для этой дисциплины разрядов пока нет. Нажмите «Новый разряд».'),
      ),
    );
  };
  draw();
  main.append(out);
}

// ---------- Сезоны ----------
function pageSeasons(main) {
  const cfg = structuredClone(S.info.config);
  const sc = cfg.scoring;
  const out = h('div');
  const num = (obj, k, step = 0.01) => h('input', { class: 'num', type: 'number', step, value: obj[k], oninput: (ev) => (obj[k] = Number(ev.target.value)) });
  const cf = Object.entries(cfg.component_factors ?? {}).filter(([k]) => !k.startsWith('_'));
  const CF_NAMES = { singles_men: 'Одиночное, мужчины', singles_women: 'Одиночное, женщины', pairs: 'Пары' };

  // мастер нового сезона
  const W = { id: nextId(S.id), title: '', valid_from: '', from: S.id, tables: {}, files: [] };
  const wiz = h('div');
  const drawWiz = () => {
    const base = S.info;
    const diffs = Object.entries(W.tables).map(([d, rows]) => {
      // в танцах один код бывает в двух таблицах (с ключевыми точками и без), поэтому ключ — категория + код
      const key = (r) => r.category + ':' + r.code;
      const old = new Map([...base.elements[d]].map((r) => [key(r), r]));
      const neu = new Map(rows.map((r) => [key(r), r]));
      const changed = [], added = [], removed = [];
      for (const r of rows) { const o = old.get(key(r)); if (!o) added.push(r); else if (['base', ...GOE].some((k) => Number(o[k]) !== Number(r[k]))) changed.push([o, r]); }
      for (const [c, o] of old) if (!neu.has(c)) removed.push(o);
      return { d, rows, changed, added, removed };
    });
    wiz.replaceChildren(
      h('div', { class: 'row' },
        h('label', { class: 'f' }, 'Папка сезона', h('input', { value: W.id, style: 'width:100px', oninput: (ev) => (W.id = ev.target.value.trim()) })),
        h('label', { class: 'f' }, 'Название', h('input', { value: W.title, placeholder: `Сезон ${W.id.replace('-', '/')}`, style: 'width:260px', oninput: (ev) => (W.title = ev.target.value) })),
        h('label', { class: 'f' }, 'Действует с', h('input', { type: 'date', value: W.valid_from, oninput: (ev) => (W.valid_from = ev.target.value) })),
        h('label', { class: 'f' }, 'Взять верификацию, свои элементы и коэффициенты из', sel(Object.fromEntries(S.seasons.map((s) => [s.id, s.title || s.id])), W.from, (v) => (W.from = v)))),
      h('h2', {}, 'Шаг 1. Загрузите PDF со стоимостями элементов'),
      h('p', { class: 'hint' }, 'Таблицы ISU/ФФККР «Шкала стоимости элементов»: одиночное и парное (одна таблица), танцы, синхронное. Можно загрузить одну или несколько. Для дисциплин без нового PDF стоимости останутся прежними.'),
      dropZone(async (files) => {
        for (const f of files) {
          try {
            toast(`Читаю ${f.name}…`);
            const r = await api('POST', 'import-pdf', await f.arrayBuffer(), true);
            Object.assign(W.tables, r.byDiscipline);
            W.files.push(`${f.name}: ${Object.entries(r.byDiscipline).map(([d, rows]) => `${DISC[d]} — ${rows.length}`).join(', ')}`);
          } catch (e) { toast(`${f.name}: ${e.message}`, true); }
        }
        drawWiz();
      }),
      W.files.length ? h('ul', {}, W.files.map((f) => h('li', {}, f))) : null,
      diffs.length ? h('div', {}, h('h2', {}, 'Шаг 2. Проверьте изменения по сравнению с текущим сезоном'),
        diffs.map((x) => !(x.changed.length + x.added.length + x.removed.length)
          ? h('div', { class: 'card' }, h('b', {}, DISC[x.d]), ` — элементов ${x.rows.length}: `, h('span', { class: 'ok' }, 'стоимости не изменились'))
          : h('details', { class: 'card', open: x.changed.length + x.added.length + x.removed.length < 40 },
          h('summary', {}, h('b', {}, DISC[x.d]), ` — элементов ${x.rows.length}: изменилась стоимость ${x.changed.length}, новых ${x.added.length}, убрано ${x.removed.length}`),
          h('div', { class: 'scroll', style: 'max-height:360px;margin-top:8px' }, h('table', { class: 't' },
            h('tr', {}, h('th', {}, 'Код'), h('th', {}, 'Название'), h('th', { class: 'n' }, 'Было'), h('th', { class: 'n' }, 'Стало'), h('th', {}, '')),
            x.changed.map(([o, r]) => h('tr', { class: 'changed' }, h('td', {}, r.code), h('td', {}, r.name), h('td', { class: 'n' }, o.base), h('td', { class: 'n' }, r.base), h('td', {}, o.base === r.base ? 'изменился GOE' : 'стоимость'))),
            x.added.map((r) => h('tr', { class: 'new' }, h('td', {}, r.code), h('td', {}, r.name), h('td', {}), h('td', { class: 'n' }, r.base), h('td', {}, 'новый'))),
            x.removed.map((r) => h('tr', { class: 'removed' }, h('td', {}, r.code), h('td', {}, r.name), h('td', { class: 'n' }, r.base), h('td', {}), h('td', {}, 'нет в новом PDF')))))))) : null,
      h('h2', {}, 'Шаг 3. Создайте сезон'),
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          await api('POST', 'seasons', { id: W.id, title: W.title, valid_from: W.valid_from, from: W.from, tables: W.tables });
          await S.refreshSeasons(W.id);
          toast(`Сезон ${W.id} создан и выбран`); render();
        } catch (e) { toast(e.message, true); }
      } }, 'Создать сезон ', W.id),
      h('p', { class: 'hint' }, 'После создания проверьте верификацию разрядов на новый сезон и посчитайте пару выступлений для проверки.'),
    );
  };
  drawWiz();

  out.append(
    h('h1', {}, 'Сезоны'),
    h('p', { class: 'hint' }, 'Каждый сезон хранится в своей папке season\\ГГГГ-ГГ: стоимости элементов, свои элементы, верификация и коэффициенты. Старые сезоны остаются, по ним можно пересчитать прошлые турниры.'),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Новый сезон из PDF'), wiz),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0' }, `Правила подсчёта: ${cfg.title}`),
      h('div', { class: 'row' },
        h('label', { class: 'f' }, 'Название', h('input', { value: cfg.title, style: 'width:280px', oninput: (ev) => (cfg.title = ev.target.value) })),
        h('label', { class: 'f' }, 'Действует с', h('input', { type: 'date', value: cfg.valid_from, oninput: (ev) => (cfg.valid_from = ev.target.value) }))),
      h('div', { class: 'row', style: 'margin-top:10px' },
        h('label', { class: 'f' }, 'Повтор (REP), множитель', num(sc, 'rep_factor')),
        h('label', { class: 'f' }, 'Секвенция (SEQ), множитель', num(sc, 'seq_factor')),
        h('label', { class: 'f' }, 'Бонус 2-й половины', num(sc, 'second_half_factor')),
        h('label', { class: 'f' }, 'Бонус: последних прыжков в КП', num(sc.second_half_last_jumps ?? (sc.second_half_last_jumps = {}), 'SP', 1)),
        h('label', { class: 'f' }, '… в ПП', num(sc.second_half_last_jumps, 'FS', 1)),
        h('label', { class: 'f' }, 'Отбрасывать крайние оценки от … судей', num(sc, 'trim_min_judges', 1))),
      cf.length ? h('div', {}, h('h2', {}, 'Коэффициенты компонентов'),
        h('table', { class: 't', style: 'width:auto' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'КП'), h('th', {}, 'ПП')),
          cf.map(([k, v]) => h('tr', {}, h('td', {}, CF_NAMES[k] ?? k), h('td', {}, num(v, 'SP')), h('td', {}, num(v, 'FS')))))) : null,
      h('button', { class: 'btn primary', style: 'margin-top:12px', onclick: async () => {
        try { await api('PUT', `season/${S.id}/config`, { config: cfg }); await S.refreshSeasons(); toast('Сохранено'); } catch (e) { toast(e.message, true); }
      } }, 'Сохранить правила'),
      S.info.warnings.length ? h('details', { style: 'margin-top:10px' }, h('summary', {}, `Замечания при загрузке сезона: ${S.info.warnings.length}`),
        h('ul', {}, S.info.warnings.slice(0, 200).map((w) => h('li', { class: 'muted' }, w)))) : null,
    ),
  );
  main.append(out);
}
function nextId(id) {
  const m = /^(\d{4})-\d{2}$/.exec(id ?? '');
  if (!m) return '';
  const y = Number(m[1]) + 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}
function dropZone(onFiles) {
  const input = h('input', { type: 'file', accept: '.pdf', multiple: true, style: 'display:none', onchange: () => onFiles([...input.files]) });
  const z = h('div', { class: 'drop', onclick: () => input.click(),
    ondragover: (e) => { e.preventDefault(); z.classList.add('over'); }, ondragleave: () => z.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); z.classList.remove('over'); onFiles([...e.dataTransfer.files].filter((f) => f.name.toLowerCase().endsWith('.pdf'))); } },
  'Перетащите сюда PDF или ', h('u', {}, 'выберите файлы'), input);
  return z;
}

// ---------- Сверка с ISUCalcFS ----------
function pageRecalc(main) {
  const st = load('recalc', { dir: '' });
  const res = h('div');
  const dirInput = h('input', { value: st.dir, style: 'width:460px', placeholder: 'C:\\ISUCalcFS\\NO122026', oninput: (ev) => { st.dir = ev.target.value.trim(); save('recalc', st); } });
  main.append(
    h('h1', {}, 'Сверка с ISUCalcFS'),
    h('p', { class: 'hint' }, 'Программа пересчитывает все выступления турнира из старого ISUCalcFS по правилам выбранного сезона и сравнивает с сохранёнными оценками. Укажите папку турнира, в которой лежат PRF.DBF, SCP.DBF, CAT.DBF.'),
    h('div', { class: 'card' }, h('div', { class: 'row' },
      h('label', { class: 'f' }, 'Папка турнира', dirInput),
      window.calc?.pickFolder ? h('button', { class: 'btn', onclick: async () => { const d = await window.calc.pickFolder(); if (d) { dirInput.value = st.dir = d; save('recalc', st); } } }, 'Выбрать…') : null,
      h('button', { class: 'btn primary', onclick: async () => {
        res.replaceChildren(h('div', { class: 'muted' }, 'Считаю…'));
        try {
          const r = await api('POST', `season/${S.id}/recalc`, { dir: st.dir });
          const bad = Object.values(r.counts).some((x) => x);
          res.replaceChildren(h('div', { class: 'card' },
            h('div', { class: 'total ' + (bad ? '' : 'ok') }, `Совпало ${r.ok} из ${r.total} выступлений`),
            h('table', { class: 't', style: 'width:auto;margin-top:8px' }, Object.entries({ base: 'База элемента', goe: 'GOE', tes: 'TES', pcs: 'PCS', total: 'Итог', notFound: 'Элемент не найден' })
              .map(([k, v]) => h('tr', {}, h('td', {}, v), h('td', { class: 'n' }, r.counts[k])))),
            r.samples.length ? h('div', {}, h('h2', {}, 'Расхождения'), h('pre', {}, r.samples.slice(0, 200).join('\n'))) : null));
        } catch (e) { res.replaceChildren(); toast(e.message, true); }
      } }, 'Пересчитать и сравнить'))),
    res,
  );
}

init().catch((e) => { notify(e.message, { title: 'Ошибка запуска' }); document.body.append(h('pre', { style: 'color:red;padding:20px' }, 'Ошибка запуска: ' + e.message)); });
