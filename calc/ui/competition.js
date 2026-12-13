// Страницы «Соревнования», «Справочники», «Правила и ЕВСК».
// Получают помощники из app.js, чтобы не дублировать их.

export function competitionPages(ctx) {
  const { h, $, api, toast, S, save, load, DISC } = ctx;

  const SEG_TYPES = { SP: 'Короткая программа', FS: 'Произвольная программа', RD: 'Ритм-танец', FD: 'Произвольный танец', PD: 'Паттерн-танец', EL: 'Элементы' };
  const SEG_BY_DISC = { singles: ['SP', 'FS', 'EL'], pairs: ['SP', 'FS'], ice_dance: ['PD', 'RD', 'FD'], synchro: ['SP', 'FS'] };
  const GENDER = { F: 'женский', M: 'мужской', T: 'смешанный' };
  const SEG_STATUS = { planned: 'Запланирован', drawn: 'Стартовый порядок готов', running: 'Идёт', done: 'Завершён (официально)' };
  const PANEL_ROLES = ['Рефери', 'Технический контролёр', 'Технический специалист', 'Помощник технического специалиста', 'Ассистент рефери на льду', 'Оператор ввода данных', 'Оператор видеоповтора'];
  const MAX_JUDGES = 12;
  const DED_BY = { majority: 'Большинство судей', referee: 'Рефери', tech: 'Тех. бригада', auto: 'Автоматически', '': '—' };
  const DED_VALUE_HINTS = { A: '0, -1 за падение (нарастающие)', B: '0 -1', C: '0 -1 -2 -3 -4', D: '0 -2 -4 -6', J: '0 -0.5 -1 -1.5 -2', M: '0 -5', N: '0, -0.5 за падение (нарастающие)', O: '0 -2.5', P: '0 -0.5 -1 -1.5', Q: '0 -0.5' };
  const STATUS = { active: 'участвует', withdrawn: 'снят(а)', dns: 'не вышел(а)', dsq: 'дисквал.' };
  const DRAW = {
    random: 'Жеребьёвка (случайный порядок)',
    alpha: 'По алфавиту с вытянутой буквы (п. 12.1)',
    by_results: 'По результатам предыдущего сегмента, жеребьёвка в группах (п. 12.2)',
    reverse: 'В обратном порядке мест (п. 12.5)',
    manual: 'Вручную',
  };
  const ROLES = ['Главный судья', 'Главный секретарь', 'Заместитель главного судьи', 'Заместитель главного секретаря', 'Технический делегат', 'Технический представитель', 'Рефери', 'Технический контролёр', 'Технический специалист',
    'Помощник технического специалиста', 'Оператор ввода данных', 'Оператор видеоповтора', 'Судья 1', 'Судья 2', 'Судья 3', 'Судья 4', 'Судья 5',
    'Судья 6', 'Судья 7', 'Судья 8', 'Судья 9'];

  const C = { list: [], comp: null, rules: null, rulesList: [], master: null, tab: load('ctab', 'event'), catId: load('ccat', null), segId: load('cseg', null), entryId: null, flightId: null };

  // ---------- общие помощники ----------
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  const two = (n) => String(n).padStart(2, '0');
  const hhmm = (sec) => { const m = Math.round(sec / 60); return `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`; };
  const mmss = (sec) => `${Math.floor(sec / 60)}:${two(Math.round(sec % 60))}`;
  const dateRu = (d) => (d ? d.split('-').reverse().join('.') : '');
  const entryName = (e) => e.team || e.athletes.map((a) => `${a.firstName} ${(a.lastName || '').toUpperCase()}`.trim()).join(' / ');
  // Для протоколов: полное имя с отчеством (из заявки или из справочника) и разряд
  const personOf = (a) => (a.personId && C.master?.persons.find((p) => p.id === a.personId)) || null;
  const athFull = (a) => [a.firstName, a.middleName || personOf(a)?.middleName, (a.lastName || '').toUpperCase()].filter(Boolean).join(' ');
  const fullName = (e) => (e ? e.team || e.athletes.map(athFull).join(' / ') : '');
  const rankOf = (e) => (e ? e.athletes.map((a) => a.rank || personOf(a)?.rank || '').filter(Boolean).join(' / ') : '');
  const officialName = (p) => [p.firstName, p.middleName, (p.lastName || '').toUpperCase()].filter(Boolean).join(' ');
  /** Имя судьи/должностного лица с отчеством: если в протоколе записано «Имя ФАМИЛИЯ», отчество берётся из справочника */
  const offFull = (name) => {
    const n = (name ?? '').trim();
    const p = n && C.master?.persons.find((x) => x.kind === 'official' && x.middleName && `${x.firstName} ${(x.lastName || '').toUpperCase()}` === n);
    return p ? officialName(p) : n;
  };
  const cols = (...w) => h('colgroup', {}, w.map((x) => h('col', { style: `width:${x}%` })));
  const levelName = (code) => C.rules?.levels.find((l) => l.code === code)?.name ?? code;
  const cat = () => C.comp?.categories.find((k) => k.id === C.catId);
  const seg = (k = cat()) => k?.segments.find((s) => s.id === C.segId);

  let saveTimer = null;
  let saving = Promise.resolve();
  function dirty() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; saving = saveNow(); }, 500);
  }
  async function saveNow() {
    if (!C.comp) return;
    try { const r = await api('PUT', 'competition/' + C.comp.id, C.comp); C.comp.updated = r.competition.updated; $('#csaved') && ($('#csaved').textContent = 'Сохранено ' + new Date().toLocaleTimeString('ru')); }
    catch (e) { toast(e.message, true); }
  }
  async function flush() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saving = saveNow(); } await saving; }
  /** Действие на сервере, которое возвращает соревнование целиком */
  async function act(path, body) {
    await flush();
    const r = await api('POST', `competition/${C.comp.id}/${path}`, body);
    C.comp = r.competition;
    return r;
  }

  /** Поле, привязанное к obj[key] */
  function inp(obj, key, attrs = {}, after) {
    const num = attrs.type === 'number';
    return h('input', {
      ...attrs, value: obj[key] ?? '',
      onchange: (ev) => { obj[key] = num ? (ev.target.value === '' ? 0 : Number(ev.target.value)) : ev.target.value; dirty(); after?.(); },
    });
  }
  function sel(obj, key, options, after, attrs = {}) {
    const s = h('select', { ...attrs, onchange: () => { obj[key] = s.value; dirty(); after?.(); } },
      Object.entries(options).map(([v, t]) => h('option', { value: v }, t)));
    s.value = obj[key] ?? '';
    return s;
  }
  const field = (label, el) => h('label', { class: 'f' }, label, el);

  function printDoc(title, ...content) {
    const p = $('#print');
    p.dataset.title = title;
    const dates = C.comp?.dateFrom === C.comp?.dateTo || !C.comp?.dateTo ? dateRu(C.comp?.dateFrom) : `${dateRu(C.comp?.dateFrom)} – ${dateRu(C.comp?.dateTo)}`;
    fill(p, h('div', { class: 'print-head' }, h('div', { class: 'ev' }, C.comp?.longName || C.comp?.name || ''),
      h('div', { class: 'ev-line' }, h('span', {}, dates ?? ''), h('span', {}, [C.comp?.place, C.comp?.rink].filter(Boolean).join(', '))),
      h('h1', {}, title)), ...content);
    ctx.printPreview();
  }

  async function ensureRules(v) {
    if (!C.rules || C.rules.valid_from !== v) C.rules = await api('GET', 'rules/' + v);
  }
  async function loadMaster() { if (!C.master) C.master = await api('GET', 'master'); return C.master; }

  // =====================================================================
  // Соревнования
  // =====================================================================
  async function pageCompetition(main) {
    const openId = load('comp', null);
    if (openId && (!C.comp || C.comp.id !== openId)) {
      try { C.comp = await api('GET', 'competition/' + openId); } catch { C.comp = null; save('comp', null); }
    }
    if (!C.comp) return pageList(main);
    await ensureRules(C.comp.rules);
    await loadMaster().catch(() => null);
    const tabs = { event: 'Турнир', cats: 'Категории и сегменты', entries: 'Участники', draw: 'Жеребьёвка и разминки', timing: 'Расчёт времени', schedule: 'Расписание', score: 'Оценки', results: 'Результаты и протоколы' };
    main.append(
      h('div', { class: 'row noprint', style: 'justify-content:space-between;align-items:center' },
        h('div', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); flush(); C.comp = null; save('comp', null); ctx.render(); } }, '← Все соревнования'),
          h('h1', {}, C.comp.name), h('p', { class: 'hint' }, [C.comp.place, `${dateRu(C.comp.dateFrom)} – ${dateRu(C.comp.dateTo)}`, `правила с ${dateRu(C.comp.rules)}`].filter(Boolean).join(' · '))),
        h('span', { id: 'csaved', class: 'muted' }, '')),
      h('div', { class: 'tabs noprint' }, Object.entries(tabs).map(([k, t]) => h('button', { class: C.tab === k ? 'active' : '', onclick: async () => { await flush(); C.tab = k; save('ctab', k); ctx.render(); } }, t))),
    );
    const body = h('div');
    main.append(body);
    ({ event: tabEvent, cats: tabCats, entries: tabEntries, draw: tabDraw, timing: tabTiming, schedule: tabSchedule, score: tabScore, results: tabResults })[C.tab]?.(body);
  }

  async function pageList(main) {
    C.list = await api('GET', 'competitions');
    main.append(h('h1', {}, 'Соревнования'),
      h('p', { class: 'hint' }, 'Турнир → категории (разряд, пол, годы рождения) → сегменты (КП, ПП, ОТ, РТ, ПТ) → участники → жеребьёвка и разминки → расписание. Данные хранятся в папке data рядом с программой.'));
    const nb = { name: '', dateFrom: new Date().toISOString().slice(0, 10), dateTo: '', place: '' };
    main.append(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Новое соревнование'),
        h('div', { class: 'row' },
          field('Название', h('input', { style: 'width:340px', oninput: (e) => (nb.name = e.target.value) })),
          field('Начало', h('input', { type: 'date', value: nb.dateFrom, onchange: (e) => (nb.dateFrom = e.target.value) })),
          field('Окончание', h('input', { type: 'date', onchange: (e) => (nb.dateTo = e.target.value) })),
          field('Место проведения', h('input', { style: 'width:260px', oninput: (e) => (nb.place = e.target.value) })),
          h('button', { class: 'btn primary', id: 'comp-create', onclick: async () => {
            try { const c = await api('POST', 'competitions', nb); save('comp', c.id); C.tab = 'cats'; save('ctab', 'cats'); ctx.render(); } catch (e) { toast(e.message, true); }
          } }, 'Создать'))),
      importCard()));
    const t = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Даты'), h('th', {}, 'Название'), h('th', {}, 'Место'), h('th', { class: 'n' }, 'Категорий'), h('th', { class: 'n' }, 'Участников'), h('th', {})),
      C.list.map((c) => h('tr', {},
        h('td', {}, `${dateRu(c.dateFrom)} – ${dateRu(c.dateTo)}`), h('td', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); save('comp', c.id); ctx.render(); } }, c.name)),
        h('td', {}, c.place), h('td', { class: 'n' }, c.categories), h('td', { class: 'n' }, c.entries),
        h('td', {}, h('button', { class: 'btn', onclick: () => { save('comp', c.id); ctx.render(); } }, 'Открыть')))));
    main.append(h('div', { class: 'card' }, h('h2', {}, 'Все соревнования'), C.list.length ? t : h('p', { class: 'muted' }, 'Пока нет ни одного. Создайте новое или перенесите из ISUCalcFS.')));
  }

  function importCard() {
    const path = h('input', { style: 'width:100%', placeholder: 'Например: C:\\ISUCalcFS\\NO122026', value: load('impdir', '') });
    const out = h('div');
    return h('div', { class: 'card' }, h('h2', {}, 'Перенести турнир из ISUCalcFS'),
      h('p', { class: 'hint' }, 'Укажите папку соревнования ISUCalcFS (в ней файлы EVT.DBF, CAT.DBF, PAR.DBF). Переносятся категории, сегменты, участники, судейские бригады, стартовый порядок, группы разминки и места. Люди и клубы попадают в справочники.'),
      h('div', { class: 'row' }, h('div', { style: 'flex:1' }, path),
        window.calc?.pickFolder ? h('button', { class: 'btn', onclick: async () => { const d = await window.calc.pickFolder(); if (d) path.value = d; } }, 'Выбрать папку…') : null,
        h('button', { class: 'btn primary', id: 'comp-import', onclick: async () => {
          save('impdir', path.value);
          fill(out, h('p', { class: 'muted' }, 'Переношу…'));
          try {
            const r = await api('POST', 'import-isucalcfs', { dir: path.value.trim() });
            C.master = null;
            fill(out, h('p', { class: 'ok' }, `Перенесено: категорий ${r.stats.categories}, сегментов ${r.stats.segments}, участников ${r.stats.entries}. В справочники добавлено людей ${r.master.persons}, клубов ${r.master.clubs}.`),
              h('button', { class: 'btn', onclick: () => { save('comp', r.id); C.tab = 'cats'; save('ctab', 'cats'); ctx.render(); } }, 'Открыть турнир'));
          } catch (e) { fill(out, h('p', { class: 'violation' }, e.message)); }
        } }, 'Перенести')), out);
  }

  // ---------- Турнир ----------
  async function tabEvent(body) {
    const c = C.comp;
    const rl = (await api('GET', 'rules')).versions;
    const ruleOpts = Object.fromEntries(rl.map((r) => [r.valid_from, `с ${dateRu(r.valid_from)}: ${r.title}`]));
    const seasonOpts = Object.fromEntries(S.seasons.map((s) => [s.id, s.title || s.id]));
    body.append(h('div', { class: 'card' }, h('h2', {}, 'Соревнование'),
      h('div', { class: 'row' },
        field('Название', inp(c, 'name', { style: 'width:420px' })),
        field('Полное название (для протоколов)', inp(c, 'longName', { style: 'width:420px' }))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        field('Начало', inp(c, 'dateFrom', { type: 'date' })), field('Окончание', inp(c, 'dateTo', { type: 'date' })),
        field('Город, место', inp(c, 'place', { style: 'width:300px' })), field('Каток', inp(c, 'rink', { style: 'width:220px' }))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        field('Сезон (стоимости элементов)', sel(c, 'season', seasonOpts)),
        field('Редакция правил и ЕВСК', sel(c, 'rules', ruleOpts, async () => { await ensureRules(c.rules); }))),
      h('p', { class: 'hint' }, 'Редакция правил выбирается по дате начала соревнования. Она задаёт шаблоны новых сегментов; уже созданные сегменты не меняются.')));
    body.append(officialsCard('Главная судейская коллегия', c.officials));
    body.append(h('div', { class: 'card' }, h('button', { class: 'btn danger', onclick: async () => {
      if (!confirm(`Удалить соревнование «${c.name}»? Файл перенесётся в папку data/deleted.`)) return;
      await api('DELETE', 'competition/' + c.id); C.comp = null; save('comp', null); ctx.render();
    } }, 'Удалить соревнование')));
  }

  function officialsCard(title, list, hint) {
    const box = h('div', { class: 'card' });
    const draw = () => {
      fill(box, h('h2', {}, title), hint ? h('p', { class: 'hint' }, hint) : null,
        h('datalist', { id: 'roles' }, ROLES.map((r) => h('option', { value: r }))),
        h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Должность'), h('th', {}, 'Фамилия, имя'), h('th', {}, 'Регион'), h('th', {}, 'Категория'), h('th', {})),
          list.map((o, i) => h('tr', {}, h('td', {}, inp(o, 'role', { list: 'roles', style: 'width:240px' })), h('td', {}, inp(o, 'name', { style: 'width:240px', list: 'officials' })),
            h('td', {}, inp(o, 'region', { style: 'width:80px' })), h('td', {}, inp(o, 'qualification', { style: 'width:80px' })),
            h('td', {}, h('button', { class: 'x', title: 'Убрать', onclick: () => { list.splice(i, 1); dirty(); draw(); } }, '✕'))))),
        h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { list.push({ role: ROLES[list.length] ?? '', name: '' }); dirty(); draw(); } }, '+ Добавить'));
      loadMaster().then((m) => box.append(h('datalist', { id: 'officials' }, m.persons.filter((p) => p.kind === 'official').map((p) => h('option', { value: officialName(p) })))));
    };
    draw();
    return box;
  }

  // ---------- Категории и сегменты ----------
  /** Переставить категорию: на место другой категории (перетаскиванием) или на шаг вверх/вниз. Всё связано по id, поэтому порядок ничего не ломает. */
  function moveCategory(k, to) {
    const list = C.comp.categories, i = list.indexOf(k);
    const j = Math.max(0, Math.min(list.length - 1, to));
    if (i < 0 || i === j) return;
    list.splice(i, 1); list.splice(j, 0, k); dirty(); ctx.render();
  }
  /** Убрать из объединённых разминок ссылки на удалённые категории и сегменты */
  function pruneFlights() {
    const segs = new Set(C.comp.categories.flatMap((k) => k.segments.map((s) => s.id)));
    for (const f of C.comp.flights ?? []) f.parts = f.parts.filter((p) => segs.has(p.segmentId));
  }
  function catList(onPick, extra) {
    let dragged = null;
    return h('div', {}, h('div', { class: 'list', id: 'catlist' }, C.comp.categories.map((k, i) => h('div', {
      class: k.id === C.catId ? 'active' : '', draggable: 'true', title: 'Перетащите, чтобы поменять порядок категорий',
      onclick: () => { C.catId = k.id; save('ccat', k.id); onPick(k); },
      ondragstart: (e) => { dragged = k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k.id); e.currentTarget.classList.add('dragging'); },
      ondragend: (e) => e.currentTarget.classList.remove('dragging'),
      ondragover: (e) => { if (!dragged) return; e.preventDefault(); e.currentTarget.classList.add('dropto'); },
      ondragleave: (e) => e.currentTarget.classList.remove('dropto'),
      ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('dropto'); if (dragged) moveCategory(dragged, i); dragged = null; },
    }, k.name, h('small', {}, `${DISC[k.discipline]} · ${k.segments.map((s) => s.short).join(', ') || 'нет сегментов'} · ${k.entries.filter((e) => e.status === 'active').length} уч.`)))), extra);
  }

  function tabCats(body) {
    const right = h('div');
    const show = () => { const k = cat(); fill(right, k ? catEditor(k) : newCatForm()); };
    body.append(h('div', { class: 'cols' }, catList(() => ctx.render(), h('button', { class: 'btn primary', style: 'margin-top:8px;width:100%', id: 'cat-new', onclick: () => { C.catId = null; save('ccat', null); ctx.render(); } }, '+ Новая категория')), right));
    show();
  }

  function newCatForm() {
    const r = C.rules;
    const b = { discipline: 'singles', level: '6', gender: 'F', who: 'девочки', birthYears: '', name: '' };
    const box = h('div', { class: 'card' });
    const preview = () => {
      const who = b.discipline === 'singles' ? b.who : '';
      const disc = { pairs: ' (парное катание)', ice_dance: ' (танцы на льду)', synchro: ' (синхронное катание)' }[b.discipline] ?? '';
      return `${levelName(b.level)}${disc}${who ? ', ' + who : ''}${b.birthYears.trim() ? ` ${b.birthYears.trim()}${/^\d{4}(\s*-\s*\d{4})?$/.test(b.birthYears.trim()) ? ' гр' : ''}` : ''}`;
    };
    const draw = () => {
      const levels = r.levels.filter((l) => r.presets.some((p) => p.discipline === b.discipline && p.level === l.code) || r.age_groups[b.discipline]?.[l.code]);
      if (!levels.some((l) => l.code === b.level)) b.level = levels[0]?.code ?? '';
      // Возраст в правилах разряда не меняет ничего, кроме слова в названии: оно выбирается вместе с полом
      // Слова пола берутся из возрастных групп разряда (МС — женщины/мужчины, КМС — юниорки/юниоры, …), остальные — ниже в списке
      const genders = {};
      if (b.discipline === 'singles') {
        const own = (r.age_groups.singles?.[b.level] ?? []).flatMap((g) => [['F', g.f], ['M', g.m]]).filter(([, w]) => w);
        for (const [g, w] of [...own, ['F', 'девочки'], ['F', 'девушки'], ['F', 'женщины'], ['M', 'мальчики'], ['M', 'юноши'], ['M', 'мужчины']]) genders[`${g}|${w}`] ??= w;
      } else genders['T|'] = 'пары/дуэты/команды';
      if (!genders[`${b.gender}|${b.who}`]) [b.gender, b.who] = Object.keys(genders)[0].split('|');
      const presets = r.presets.filter((p) => p.type !== 'EL' && p.discipline === b.discipline && p.level === b.level && (p.gender === b.gender || p.gender === 'T'));
      const nameInput = h('input', { style: 'width:440px', value: b.name || preview(), oninput: (e) => (b.name = e.target.value) });
      const local = (k, opts) => { const s = h('select', { onchange: () => { b[k] = s.value; b.name = ''; if (k !== 'gender') b.who = ''; draw(); } }, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))); s.value = b[k]; return s; };
      fill(box, h('h2', {}, 'Новая категория'),
        h('div', { class: 'row' },
          field('Дисциплина', local('discipline', DISC)),
          field('Разряд', local('level', Object.fromEntries(levels.map((l) => [l.code, l.name])))),
          field('Пол', (() => { const x = h('select', { onchange: () => { [b.gender, b.who] = x.value.split('|'); b.name = ''; draw(); } }, Object.entries(genders).map(([v, t]) => h('option', { value: v }, t))); x.value = `${b.gender}|${b.who}`; return x; })()),
          field('Возраст или годы рождения (необязательно)', h('input', { style: 'width:220px', placeholder: '2016-2017 гр или 10-12 лет', title: 'Пишется в название категории как есть', value: b.birthYears, oninput: (e) => { b.birthYears = e.target.value; b.name = ''; nameInput.value = preview(); } }))),
        h('div', { class: 'row', style: 'margin-top:8px' }, field('Название категории', nameInput)),
        h('p', { class: 'hint' }, presets.length ? `Сегменты по правилам: ${presets.map((p) => `${p.type === 'PD' ? `${p.count ?? 1}× паттерн-танец ${p.keypoints ? 'с ключевыми точками' : 'без ключевых точек'}` : p.name} (${mmss(p.time)})`).join(', ')}` : 'Для этого разряда нет шаблонов сегментов: добавьте сегменты вручную.'),
        h('button', { class: 'btn primary', id: 'cat-create', onclick: async () => {
          try { const { who: _w, ...nb } = b; const res = await act('category', { ...nb, name: nameInput.value }); C.catId = res.categoryId; save('ccat', C.catId); ctx.render(); toast('Категория создана'); } catch (e) { toast(e.message, true); }
        } }, 'Создать категорию'));
    };
    draw();
    return box;
  }

  function catEditor(k) {
    const box = h('div');
    const verifs = { '': '— без верификации —', ...Object.fromEntries((S.info?.verification ?? []).map((g) => [g.name, g.name])) };
    const draw = () => {
      const addType = h('select', {}, (SEG_BY_DISC[k.discipline] ?? Object.keys(SEG_TYPES)).map((t) => h('option', { value: t }, SEG_TYPES[t])));
      const move = (i, d) => { const j = i + d; if (j < 0 || j >= k.segments.length) return; [k.segments[i], k.segments[j]] = [k.segments[j], k.segments[i]]; dirty(); draw(); };
      const open = k.segments.find((s) => s.id === C.segId);
      fill(box,
        h('div', { class: 'card' }, h('h2', {}, 'Категория'),
          h('div', { class: 'row' }, field('Название', inp(k, 'name', { style: 'width:420px' }, () => ctx.render())),
            field('Дисциплина', h('input', { value: DISC[k.discipline], disabled: true })),
            field('Разряд', sel(k, 'level', Object.fromEntries(C.rules.levels.map((l) => [l.code, l.name])))),
            field('Годы рождения', inp(k, 'birthYears', { style: 'width:110px' }))),
          h('div', { class: 'row', style: 'margin-top:6px;align-items:center' },
            h('span', { class: 'muted' }, `Место в списке: ${C.comp.categories.indexOf(k) + 1} из ${C.comp.categories.length}`),
            h('button', { class: 'btn small', onclick: () => moveCategory(k, C.comp.categories.indexOf(k) - 1) }, '↑ Выше'),
            h('button', { class: 'btn small', onclick: () => moveCategory(k, C.comp.categories.indexOf(k) + 1) }, '↓ Ниже'),
            h('span', { class: 'hint' }, 'или перетащите категорию в списке слева'))),
        h('div', { class: 'card' }, h('h2', {}, 'Сегменты'),
          h('p', { class: 'hint' }, 'Как «Working with Segments» в ISUCalcFS. Нажмите «Открыть», чтобы изменить настройки сегмента, судей и параметры подсчёта.'),
          h('table', { class: 't' }, h('tr', {}, ['№', 'Кратко', 'Название', 'Тип', 'Время', 'Коэфф.', 'Верификация', 'Статус', 'Судей', ''].map((t) => h('th', {}, t))),
            k.segments.map((s, i) => h('tr', { class: s.id === C.segId ? 'changed' : '' },
              h('td', { class: 'n' }, i + 1), h('td', {}, s.short), h('td', {}, s.name), h('td', {}, SEG_TYPES[s.type]), h('td', {}, mmss(s.time)),
              h('td', { class: 'n' }, s.factor), h('td', {}, s.verification || '—'), h('td', {}, SEG_STATUS[s.status] ?? s.status),
              h('td', { class: 'n' }, s.panel.filter((o) => /^Судья \d+$/.test(o.role) && o.name).length),
              h('td', {},
                h('button', { class: 'btn', onclick: () => { C.segId = C.segId === s.id ? null : s.id; save('cseg', C.segId); draw(); } }, s.id === C.segId ? 'Закрыть' : 'Открыть'),
                h('button', { class: 'x', title: 'Выше', onclick: () => move(i, -1) }, '↑'), h('button', { class: 'x', title: 'Ниже', onclick: () => move(i, 1) }, '↓'),
                h('button', { class: 'x', title: 'Удалить сегмент', onclick: () => { if (confirm(`Удалить сегмент «${s.name}»?`)) { k.segments.splice(i, 1); pruneFlights(); dirty(); draw(); } } }, '✕'))))),
          h('div', { class: 'row', style: 'margin-top:8px' }, addType, h('button', { class: 'btn', onclick: async () => { try { const r = await act('segment', { categoryId: k.id, type: addType.value }); C.segId = r.segmentId; save('cseg', C.segId); ctx.render(); } catch (e) { toast(e.message, true); } } }, '+ Добавить сегмент'))),
        open ? segWindow(k, open, verifs, draw) : null,
        h('div', { class: 'card' }, h('button', { class: 'btn danger', onclick: () => {
          if (!confirm(`Удалить категорию «${k.name}» вместе с участниками?`)) return;
          C.comp.categories.splice(C.comp.categories.indexOf(k), 1); pruneFlights(); C.catId = null; C.segId = null; dirty(); ctx.render();
        } }, 'Удалить категорию')));
    };
    draw();
    return box;
  }

  const secIn = (obj, key, attrs = {}) => h('input', { ...attrs, class: 'num', style: 'width:70px', placeholder: 'м:сс', value: obj[key] ? mmss(obj[key]) : '0:00',
    onchange: (e) => { const [m, s2 = '0'] = e.target.value.split(':'); obj[key] = Number(m) * 60 + Number(s2); e.target.value = mmss(obj[key]); dirty(); } });

  /** Окно сегмента: Настройки, Судьи, Параметры подсчёта, Время (как Edit Segment в ISUCalcFS) */
  function segWindow(k, s, verifs, redrawList) {
    const box = h('div', { class: 'card segwin' });
    let tab = load('segtab', 'setup');
    const draw = () => {
      const tabs = { setup: 'Настройки', judges: 'Судьи', params: 'Параметры подсчёта', time: 'Время' };
      fill(box, h('h2', {}, `${k.name} — ${s.name}`),
        h('div', { class: 'tabs' }, Object.entries(tabs).map(([t, n]) => h('button', { class: tab === t ? 'active' : '', onclick: () => { tab = t; save('segtab', t); draw(); } }, n))),
        ({ setup: segSetup, judges: segJudges, params: segParams, time: segTime })[tab](k, s, verifs, () => { draw(); redrawList?.(); }));
    };
    draw();
    return box;
  }

  /** Выбор паттерн-танца из таблицы стоимостей сезона: с ключевыми точками (1, 2 сп. разряд) или без (3 сп. разряд) */
  function danceFields(s, redraw) {
    const kp = s.keypoints !== false;
    const list = patternDances(kp);
    /** Название танца попадает в название сегмента, которое печатается в протоколах и на табло */
    const setDance = (name) => {
      const auto = (x) => !x || /^Паттерн[ -]танец/i.test(x) || x === s.dance;
      if (auto(s.name)) s.name = name ? `Паттерн-танец: ${name}` : 'Паттерн-танец';
      if (auto(s.tvName)) s.tvName = s.name;
      s.dance = name;
    };
    const pick = h('select', { style: 'width:340px', onchange: () => {
      const d = list.find((x) => x.group === pick.value);
      s.danceGroup = d?.group;
      setDance(d ? d.group : ''); // по умолчанию — английское название, как в протоколах ISU
      dirty(); redraw();
    } }, h('option', { value: '' }, list.length ? '— выберите танец —' : '— в сезоне нет таблицы паттерн-танцев —'), list.map((d) => h('option', { value: d.group }, danceLabel(d))));
    pick.value = list.some((d) => d.group === s.danceGroup) ? s.danceGroup : '';
    const kpSel = h('select', { onchange: () => {
      s.keypoints = kpSel.value === '1';
      if (s.danceGroup && !patternDances(s.keypoints).some((d) => d.group === s.danceGroup)) { s.danceGroup = undefined; }
      dirty(); redraw();
    } }, h('option', { value: '1' }, 'С ключевыми точками (1, 2 сп. разряд)'), h('option', { value: '0' }, 'Без ключевых точек (3 сп. разряд)'));
    kpSel.value = kp ? '1' : '0';
    return h('div', { class: 'row' },
      field('Процедура', kpSel),
      field(`Танец (${list.length} в таблице сезона)`, pick),
      field('Название танца в протоколе', h('input', { style: 'width:220px', placeholder: 'или впишите своё', value: s.dance ?? '', onchange: (e) => { setDance(e.target.value.trim()); dirty(); redraw(); } })));
  }

  /** Старое имя «ISU rules» (из ISUCalcFS) — заменяется на разряд верификации сезона */
  const ISU_RULES = { 'S|F': 'MS Women SP', 'S|M': 'MS Men SP', 'J|F': 'KMS Girls SP', 'J|M': 'KMS Boys SP' };
  function segSetup(k, s, verifs, redraw) {
    if (s.verification === 'ISU rules' && verifs[ISU_RULES[`${k.level}|${k.gender}`]]) { s.verification = ISU_RULES[`${k.level}|${k.gender}`]; dirty(); }
    const order = Object.fromEntries(k.segments.map((_, i) => [String(i + 1), String(i + 1)]));
    const pos = { v: String(k.segments.indexOf(s) + 1) };
    const posSel = h('select', { onchange: () => { const i = k.segments.indexOf(s); k.segments.splice(i, 1); k.segments.splice(Number(posSel.value) - 1, 0, s); dirty(); redraw(); } },
      Object.keys(order).map((v) => h('option', { value: v }, v)));
    posSel.value = pos.v;
    return h('div', { class: 'form2' },
      h('div', { class: 'row' }, field('Название', inp(s, 'name', { style: 'width:300px' }, redraw)), field('Внешняя ссылка', inp(s, 'externalRef', { style: 'width:140px' }))),
      h('div', { class: 'row' }, field('Название для ТВ/табло', inp(s, 'tvName', { style: 'width:300px' })), field('Рег. номер', inp(s, 'regNo', { style: 'width:140px' }))),
      s.type === 'PD' ? danceFields(s, redraw) : null,
      h('div', { class: 'row' },
        field('Кратко', inp(s, 'short', { style: 'width:60px' }, redraw)),
        field('Тип сегмента', sel(s, 'type', Object.fromEntries((SEG_BY_DISC[k.discipline] ?? Object.keys(SEG_TYPES)).concat(s.type).filter((t, i, a) => a.indexOf(t) === i).map((t) => [t, SEG_TYPES[t]])), redraw)),
        field('Группа', inp(s, 'group', { style: 'width:50px' })),
        field('Приоритет при равенстве', sel(s, 'priority', { tes: 'Техника (TES) решает', pcs: 'Компоненты (PCS) решают' }))),
      h('div', { class: 'row' },
        field('Коэффициент', inp(s, 'factor', { type: 'number', step: '0.01', class: 'num' })),
        field('Время программы', secIn(s, 'time')),
        field('Допуск', sel(s, 'timeTolerance', { 10: '± 10 сек', 5: '± 5 сек', 0: 'без допуска' }, () => { s.timeTolerance = Number(s.timeTolerance); })),
        field('Начало 2-й половины', secIn(s, 'time2ndHalf')),
        field('Порядок в категории', posSel),
        field('Статус', sel(s, 'status', SEG_STATUS, redraw))),
      h('div', { class: 'row' },
        field('Верификация', h('div', { class: 'row', style: 'gap:4px' }, sel(s, 'verification', s.verification && !verifs[s.verification] ? { ...verifs, [s.verification]: s.verification + ' (нет в сезоне)' } : verifs),
          s.verification && verifs[s.verification] ? h('button', { class: 'btn small', title: 'Открыть описание этой верификации', onclick: () => {
            const g = (S.info?.verification ?? []).find((x) => x.name === s.verification);
            if (g) { save('verif', { file: g.file, disc: k.discipline === 'ice_dance' ? 'ice_dance' : k.discipline }); ctx.go?.('verification'); }
          } }, 'Открыть') : null)),
        field('Квалификация', sel(s, 'qualCrit', { none: 'нет', places: 'по местам', points: 'по баллам' })),
        field('Число квалифицирующихся', inp(s, 'qualCount', { type: 'number', class: 'num' }))),
      field('Комментарий (для протоколов)', h('textarea', { rows: 4, style: 'width:100%', onchange: (e) => { s.comment = e.target.value; dirty(); } }, s.comment ?? '')));
  }

  function segJudges(k, s, verifs, redraw) {
    const box = h('div');
    const slot = (role) => s.panel.find((o) => o.role === role);
    const set = (role, key, v) => {
      let o = slot(role);
      if (!o) { o = { role, name: '' }; s.panel.push(o); }
      o[key] = v;
      if (!o.name && !o.region) s.panel.splice(s.panel.indexOf(o), 1);
      dirty();
    };
    const row = (role, label = role) => {
      const o = slot(role) ?? {};
      return h('tr', {}, h('td', {}, label),
        h('td', {}, h('input', { list: 'officials', style: 'width:240px', value: o.name ?? '', placeholder: 'не назначен', onchange: (e) => {
          set(role, 'name', e.target.value.trim());
          const p = C.master?.persons.find((x) => x.kind === 'official' && (officialName(x) === e.target.value.trim() || `${x.firstName} ${x.lastName.toUpperCase()}` === e.target.value.trim()));
          if (p) { set(role, 'region', p.region ?? ''); set(role, 'qualification', p.qualification ?? ''); draw(); }
        } })),
        h('td', {}, h('input', { style: 'width:60px', value: o.region ?? '', onchange: (e) => set(role, 'region', e.target.value) })),
        h('td', {}, h('input', { style: 'width:50px', value: o.qualification ?? '', onchange: (e) => set(role, 'qualification', e.target.value) })));
    };
    const others = () => s.panel.filter((o) => !PANEL_ROLES.includes(o.role) && !/^Судья \d+$/.test(o.role));
    const allSegs = C.comp.categories.flatMap((kk) => kk.segments.map((ss) => ({ kk, ss }))).filter((x) => x.ss !== s);
    const copyTo = (list) => { for (const { ss } of list) ss.panel = s.panel.map((o) => ({ ...o })); dirty(); toast(`Бригада скопирована в сегментов: ${list.length}`); redraw(); };
    const imp = h('select', {}, allSegs.map(({ kk, ss }, i) => h('option', { value: i }, `${kk.name} — ${ss.short}`)));
    const draw = () => fill(box,
      h('div', { class: 'grid2' },
        h('div', {}, h('h3', {}, 'Рефери и техническая бригада'),
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Должность'), h('th', {}, 'Фамилия, имя'), h('th', {}, 'Регион'), h('th', {}, 'Кат.')), PANEL_ROLES.map((r) => row(r))),
          others().length ? h('div', {}, h('h3', {}, 'Другие'), h('table', { class: 't fit' }, others().map((o) => row(o.role)))) : null,
          h('div', { class: 'row', style: 'margin-top:10px' }, field('Плановое число судей', inp(s, 'panelSize', { type: 'number', class: 'num', min: 0, max: 12 })))),
        h('div', {}, h('h3', {}, 'Судьи'),
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Фамилия, имя'), h('th', {}, 'Регион'), h('th', {}, 'Кат.')),
            Array.from({ length: MAX_JUDGES }, (_, i) => row(`Судья ${i + 1}`, String(i + 1)))))),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'btn', onclick: () => { if (confirm('Скопировать эту бригаду во все сегменты категории?')) copyTo(allSegs.filter((x) => x.kk === k)); } }, 'Копировать на все сегменты категории'),
        h('button', { class: 'btn', onclick: () => { if (confirm('Скопировать эту бригаду во все сегменты соревнования?')) copyTo(allSegs); } }, 'Копировать на все сегменты соревнования'),
        allSegs.length ? h('span', { class: 'row' }, imp, h('button', { class: 'btn', onclick: () => { const x = allSegs[Number(imp.value)]; if (x) { s.panel = x.ss.panel.map((o) => ({ ...o })); dirty(); draw(); } } }, 'Импорт бригады из сегмента')) : null));
    loadMaster().then((m) => box.prepend(h('datalist', { id: 'officials' }, m.persons.filter((p) => p.kind === 'official').map((p) => h('option', { value: officialName(p) }, p.qualification ?? '')))));
    draw();
    return box;
  }

  function segParams(k, s, verifs, redraw) {
    const box = h('div');
    s.majority ??= [];
    const draw = () => fill(box,
      h('div', { class: 'row' },
        field('Коэффициент за прыжки во 2-й половине', inp(s, 'factor2ndHalf', { type: 'number', step: '0.01', class: 'num' })),
        field('Общий коэффициент компонентов', inp(s, 'componentFactor', { type: 'number', step: '0.01', class: 'num' })),
        k.discipline === 'ice_dance' ? field('Коэфф. базовой стоимости комб. поддержек', inp(s, 'danceLiftFactor', { type: 'number', step: '0.01', class: 'num' })) : null,
        h('button', { class: 'btn', onclick: () => { if (confirm('Вернуть компоненты и снижения по правилам ФФККР?')) { resetParams(k, s); draw(); } } }, 'Значения по правилам')),
      h('p', { class: 'hint' }, 'Каждый компонент умножается на свой коэффициент и на общий.'),
      h('div', { class: 'grid2' },
        h('div', {}, h('h3', {}, 'Компоненты'),
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Название'), h('th', {}, 'Код'), h('th', {}, 'Коэфф.'), h('th', {})),
            s.components.map((c, i) => h('tr', {}, h('td', {}, i + 1), h('td', {}, inp(c, 'name', { style: 'width:200px' })), h('td', {}, inp(c, 'short', { style: 'width:50px' })),
              h('td', {}, inp(c, 'factor', { type: 'number', step: '0.01', class: 'num' })), h('td', {}, h('button', { class: 'x', onclick: () => { s.components.splice(i, 1); dirty(); draw(); } }, '✕'))))),
          s.components.length < 10 ? h('button', { class: 'btn', onclick: () => { s.components.push({ name: '', short: '', factor: 1 }); dirty(); draw(); } }, '+ компонент') : null),
        h('div', {}, h('h3', {}, 'Снижения'),
          h('datalist', { id: 'dedvalues' }, [...new Set(Object.values(DED_VALUE_HINTS))].map((v) => h('option', { value: v }))),
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Название'), h('th', {}, 'Коэфф.'), h('th', {}, 'Кто вносит'), h('th', {}, 'Значения'), h('th', { title: 'Показывать под элементами (решение большинства)' }, 'Больш.'), h('th', {})),
            s.deductions.map((d, i) => h('tr', {}, h('td', {}, i + 1), h('td', {}, inp(d, 'name', { style: 'width:200px' })), h('td', {}, inp(d, 'factor', { type: 'number', step: '0.5', class: 'num' })),
              h('td', {}, sel(d, 'enteredBy', DED_BY)), h('td', {}, inp(d, 'values', { list: 'dedvalues', style: 'width:130px' })),
              h('td', {}, h('input', { type: 'checkbox', checked: s.majority.includes(i + 1), onchange: (e) => { s.majority = e.target.checked ? [...s.majority, i + 1].sort((a, b) => a - b) : s.majority.filter((x) => x !== i + 1); dirty(); } })),
              h('td', {}, h('button', { class: 'x', onclick: () => { s.deductions.splice(i, 1); s.majority = s.majority.filter((x) => x !== i + 1).map((x) => (x > i + 1 ? x - 1 : x)); dirty(); draw(); } }, '✕'))))),
          s.deductions.length < 17 ? h('button', { class: 'btn', onclick: () => { s.deductions.push({ name: '', factor: 1, enteredBy: 'referee', values: '0 -1' }); dirty(); draw(); } }, '+ снижение') : null)));
    draw();
    return box;
  }

  function resetParams(k, s) {
    const p = C.rules.presets.find((x) => x.discipline === k.discipline && x.level === k.level && x.type === s.type && (x.gender === k.gender || x.gender === 'T'))
      ?? C.rules.presets.find((x) => x.discipline === k.discipline && x.level === k.level && x.type === s.type);
    if (!p) return toast('Для этого разряда и сегмента нет шаблона в правилах', true);
    s.components = p.components.map((c) => ({ ...c }));
    s.deductions = p.deductions.map((d) => ({ ...d }));
    s.majority = [...(p.majority ?? [])];
    s.componentFactor = p.component_factor ?? 1;
    s.factor2ndHalf = p.factor_2nd_half;
    dirty();
  }

  function segTime(k, s) {
    const t = s.timing;
    return h('div', {},
      h('div', { class: 'row' },
        field('День', inp(s, 'date', { type: 'date', min: C.comp.dateFrom, max: C.comp.dateTo })), field('Начало', inp(s, 'start', { type: 'time' })),
        field('Разминка, мин', inp(t, 'warmup', { type: 'number', step: '0.5', class: 'num' })), field('Макс. в группе разминки', inp(t, 'maxGroup', { type: 'number', class: 'num' }))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        field('Представление, с', inp(t, 'intro', { type: 'number', class: 'num' })), field('Выход на старт, с', inp(t, 'between', { type: 'number', class: 'num' })),
        field('Оценки, с', inp(t, 'judging', { type: 'number', class: 'num' })), field('Оценки последнего в группе, с', inp(t, 'judgingLast', { type: 'number', class: 'num' }))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        field('Подготовка льда, мин', h('input', { type: 'number', class: 'num', value: t.resurface / 60, onchange: (e) => { t.resurface = Number(e.target.value) * 60; dirty(); } })),
        field('Подготовка льда после групп', h('input', { style: 'width:110px', placeholder: '2, 4', value: t.resurfaceAfter.join(', '), onchange: (e) => { t.resurfaceAfter = e.target.value.split(/[,; ]+/).map(Number).filter((n) => n > 0); dirty(); } })),
        field('Награждение, мин', h('input', { type: 'number', class: 'num', value: t.victory / 60, onchange: (e) => { t.victory = Number(e.target.value) * 60; dirty(); } })),
        field('Подготовка льда после категории, мин', h('input', { type: 'number', class: 'num', value: (t.iceAfter ?? 0) / 60, onchange: (e) => { t.iceAfter = Number(e.target.value) * 60; dirty(); } }))),
      h('p', { class: 'hint' }, 'Все категории сразу — на вкладке «Расчёт времени».'));
  }

  // ---------- Участники ----------
  async function tabEntries(body) {
    const m = await loadMaster();
    const right = h('div');
    body.append(h('div', { class: 'cols' }, catList(() => ctx.render(), h('button', { class: 'btn', style: 'margin-top:8px;width:100%', onclick: printEntries }, 'Печать: списки участников')), right));
    const k = cat();
    if (!k) { right.append(h('p', { class: 'muted' }, 'Выберите категорию слева.')); return; }
    const athletes = m.persons.filter((p) => p.kind === 'athlete');
    const label = (p) => `${p.lastName} ${p.firstName}${p.birthDate ? ', ' + p.birthDate.slice(0, 4) : ''}${p.club ? ' · ' + p.club : ''}`;
    right.append(h('datalist', { id: 'athletes' }, athletes.map((p) => h('option', { value: label(p) }))),
      h('datalist', { id: 'clubs' }, m.clubs.map((c) => h('option', { value: c.name }))));
    const n = k.discipline === 'singles' ? 1 : k.discipline === 'synchro' ? 0 : 2;
    const box = h('div', { class: 'card' });
    right.append(box);
    const draw = () => {
      fill(box, h('h2', {}, `${k.name}: участники (${k.entries.filter((e) => e.status === 'active').length})`),
        h('div', { class: 'scroll' }, h('table', { class: 't' },
          h('tr', {}, ['№', n === 0 ? 'Команда' : 'Фамилия', n === 0 ? '' : 'Имя', 'Дата рожд.', 'Разряд', n === 2 ? 'Партнёр: фамилия, имя, дата рожд.' : null, 'Клуб, город', 'Регион', 'Тренер', 'Статус', '', ''].filter((x) => x !== null).map((t) => h('th', {}, t))),
          k.entries.map((e, i) => {
            const a = e.athletes[0] ?? (e.athletes[0] = { lastName: '', firstName: '' });
            const b = n === 2 ? (e.athletes[1] ?? (e.athletes[1] = { lastName: '', firstName: '' })) : null;
            return h('tr', { class: e.status !== 'active' ? 'removed' : '' },
              h('td', {}, inp(e, 'num', { type: 'number', class: 'num', style: 'width:48px' })),
              n === 0 ? h('td', {}, inp(e, 'team', { style: 'width:200px' })) : h('td', {}, inp(a, 'lastName', { style: 'width:130px' })),
              n === 0 ? h('td', {}) : h('td', {}, inp(a, 'firstName', { style: 'width:100px' })),
              h('td', {}, n === 0 ? '' : inp(a, 'birthDate', { type: 'date' })), h('td', {}, n === 0 ? '' : inp(a, 'rank', { style: 'width:60px' })),
              b ? h('td', {}, inp(b, 'lastName', { style: 'width:110px', placeholder: 'фамилия' }), ' ', inp(b, 'firstName', { style: 'width:90px', placeholder: 'имя' }), ' ', inp(b, 'birthDate', { type: 'date' })) : null,
              h('td', {}, inp(e, 'club', { style: 'width:220px', list: 'clubs' })), h('td', {}, inp(e, 'region', { style: 'width:60px' })), h('td', {}, inp(e, 'coach', { style: 'width:130px' })),
              h('td', {}, sel(e, 'status', STATUS, draw)),
              h('td', {}, e.athletes.filter((x) => x.lastName).map((x, ai) => h('button', { class: 'btn', title: `Карточка: ${x.firstName} ${x.lastName}`, onclick: async () => {
                const per = await personForAthlete(x, e, n === 2 ? (ai ? 'M' : 'F') : k.gender);
                personCard(per, (saved) => {
                  Object.assign(x, { personId: saved.id, lastName: saved.lastName, firstName: saved.firstName, birthDate: saved.birthDate || undefined, rank: saved.rank || undefined, middleName: saved.middleName || undefined });
                  if (ai === 0) { e.coach = saved.coach ?? e.coach; e.club = saved.club ?? e.club; e.region = saved.region ?? e.region; }
                  dirty(); draw();
                });
              } }, n === 2 ? (ai ? 'Карточка ♂' : 'Карточка ♀') : 'Карточка'))),
              h('td', {}, h('button', { class: 'x', title: 'Удалить из категории', onclick: () => { if (confirm(`Удалить ${entryName(e)} из категории?`)) { k.entries.splice(i, 1); dirty(); draw(); } } }, '✕')));
          }))),
        addEntryForm(k, n, athletes, label, draw));
    };
    draw();
  }

  function addEntryForm(k, n, athletes, label, redraw) {
    const blank = () => ({ lastName: '', firstName: '', birthDate: '', rank: '' });
    const e = { athletes: n === 0 ? [] : Array.from({ length: n }, blank), team: '', club: '', region: '', coach: '' };
    const fromMaster = (i, txt) => {
      const p = athletes.find((x) => label(x) === txt);
      if (!p) return false;
      Object.assign(e.athletes[i], { lastName: p.lastName, firstName: p.firstName, middleName: p.middleName ?? '', birthDate: p.birthDate ?? '', rank: p.rank ?? '', personId: p.id });
      if (i === 0) { e.club = p.club ?? e.club; e.region = p.region ?? e.region; e.coach = p.coach ?? e.coach; }
      return true;
    };
    const box = h('div', { style: 'margin-top:12px' });
    const draw = () => {
      const person = (i) => h('div', { class: 'row', style: 'margin-bottom:6px' },
        field(n === 2 ? (i ? 'Партнёр' : 'Партнёрша') : 'Фамилия (можно выбрать из справочника)', h('input', { list: 'athletes', style: 'width:300px', value: e.athletes[i].lastName,
          onchange: (ev) => { if (!fromMaster(i, ev.target.value)) e.athletes[i].lastName = ev.target.value; draw(); } })),
        field('Имя', h('input', { style: 'width:120px', value: e.athletes[i].firstName, oninput: (ev) => (e.athletes[i].firstName = ev.target.value) })),
        field('Отчество', h('input', { style: 'width:130px', value: e.athletes[i].middleName ?? '', oninput: (ev) => (e.athletes[i].middleName = ev.target.value) })),
        field('Дата рождения', h('input', { type: 'date', value: e.athletes[i].birthDate, onchange: (ev) => (e.athletes[i].birthDate = ev.target.value) })),
        field('Разряд', h('input', { style: 'width:70px', value: e.athletes[i].rank, oninput: (ev) => (e.athletes[i].rank = ev.target.value) })));
      fill(box, h('h3', {}, 'Добавить участника'),
        n === 0 ? field('Команда', h('input', { style: 'width:300px', oninput: (ev) => (e.team = ev.target.value) })) : e.athletes.map((_, i) => person(i)),
        h('div', { class: 'row' },
          field('Клуб, город', h('input', { list: 'clubs', style: 'width:300px', value: e.club, oninput: (ev) => (e.club = ev.target.value) })),
          field('Регион', h('input', { style: 'width:70px', value: e.region, oninput: (ev) => (e.region = ev.target.value) })),
          field('Тренер', h('input', { style: 'width:160px', value: e.coach, oninput: (ev) => (e.coach = ev.target.value) })),
          h('button', { class: 'btn primary', id: 'entry-add', onclick: async () => {
            if (n && !e.athletes[0].lastName.trim()) return toast('Укажите фамилию', true);
            try {
              e.athletes = e.athletes.map((a) => ({ ...a, lastName: a.lastName.trim(), firstName: a.firstName.trim(), middleName: a.middleName?.trim() || undefined, birthDate: a.birthDate || undefined, rank: a.rank || undefined }));
              await act('entry', { categoryId: k.id, entry: e });
              await rememberPeople(e);
              ctx.render();
            } catch (err) { toast(err.message, true); }
          } }, 'Добавить')));
    };
    draw();
    return box;
  }

  /** Новых спортсменов и клубы — в справочник */
  async function rememberPeople(e) {
    const m = await loadMaster();
    let changed = false;
    for (const a of e.athletes) {
      if (!a.lastName || m.persons.some((p) => p.kind === 'athlete' && p.lastName.toUpperCase() === a.lastName.toUpperCase() && p.firstName.toUpperCase() === a.firstName.toUpperCase() && (p.birthDate ?? '') === (a.birthDate ?? ''))) continue;
      m.persons.push({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: 'athlete', lastName: a.lastName, firstName: a.firstName, middleName: a.middleName || undefined, gender: cat()?.gender === 'M' ? 'M' : 'F', birthDate: a.birthDate, rank: a.rank, club: e.club || undefined, region: e.region || undefined, coach: e.coach || undefined });
      changed = true;
    }
    if (e.club && !m.clubs.some((c) => c.name.toUpperCase() === e.club.toUpperCase())) { m.clubs.push({ id: 'c' + Date.now().toString(36), name: e.club, region: e.region || undefined }); changed = true; }
    if (changed) await api('PUT', 'master', m);
  }

  /** Карточка человека (как Edit Person в ISUCalcFS). onSave(person) — после сохранения справочника */
  async function personCard(person, onSave) {
    const m = await loadMaster();
    const p = structuredClone(person);
    p.plannedSP ??= []; p.plannedFS ??= []; p.personalBest ??= []; p.status ||= 'active';
    const disc = cat()?.discipline ?? 'singles';
    const known = new Set([...(S.codes?.[disc] ?? []), ...Object.values(S.codes ?? {}).flat()]);
    const athlete = p.kind === 'athlete';
    let tab = 'names';
    const wrap = h('div', { class: 'modal', onclick: (e) => { if (e.target === wrap) close(); } });
    const box = h('div', { class: 'box' });
    wrap.append(box);
    const close = () => wrap.remove();
    const pin = (key, attrs = {}) => h('input', { ...attrs, value: p[key] ?? '', onchange: (e) => { p[key] = e.target.value; } });
    const codes = (key) => {
      const t = h('textarea', { rows: 10, style: 'width:100%;font-family:ui-monospace,Menlo,Consolas,monospace', onchange: () => { p[key] = t.value.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean); check(); } }, p[key].join('\n'));
      const note = h('div');
      const check = () => { const bad = p[key].filter((c) => !c.split('+').every((x) => known.has(x.replace(/[*<>!eq]+$/g, '').replace(/\*$/, '')))); fill(note, bad.length ? h('p', { class: 'bad' }, `Нет в таблице элементов: ${bad.join(', ')}`) : h('p', { class: 'muted' }, `Элементов: ${p[key].length}`)); };
      check();
      return h('div', {}, t, note);
    };
    const draw = () => {
      const tabs = athlete ? { names: 'Имена и данные', planned: 'Планируемая программа', pb: 'Личные рекорды', text: 'Примечания' } : { names: 'Имена и данные', text: 'Примечания' };
      fill(box,
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, athlete ? 'Карточка спортсмена' : 'Карточка судьи / официального лица'), h('button', { class: 'x', onclick: close }, '✕')),
        h('div', { class: 'tabs' }, Object.entries(tabs).map(([t, n]) => h('button', { class: tab === t ? 'active' : '', onclick: () => { tab = t; draw(); } }, n))),
        tab === 'names' ? h('div', { class: 'form2' },
          h('div', { class: 'row' }, field('Статус', sel(p, 'status', { active: 'Активен', inactive: 'Неактивен' }, null)), field('Пол', sel(p, 'gender', { F: 'женский', M: 'мужской' }, null)),
            field('Внешняя ссылка', pin('externalRef', { style: 'width:120px' })), field('Рег. номер', pin('regNo', { style: 'width:120px' }))),
          h('div', { class: 'row' }, field('Фамилия', pin('lastName', { style: 'width:170px' })), field('Имя', pin('firstName', { style: 'width:140px' })), field('Отчество', pin('middleName', { style: 'width:150px' })),
            field('Дата рождения', pin('birthDate', { type: 'date' }))),
          h('div', { class: 'row' }, field('Регион', pin('region', { style: 'width:70px' })), field('Клуб, город', h('input', { list: 'clubs-m', style: 'width:320px', value: p.club ?? '', onchange: (e) => (p.club = e.target.value) })),
            athlete ? field('Разряд', pin('rank', { style: 'width:70px' })) : field('Судейская категория', pin('qualification', { style: 'width:70px' })),
            athlete ? field('Рост, м', pin('height', { style: 'width:60px' })) : null),
          h('datalist', { id: 'clubs-m' }, m.clubs.map((c) => h('option', { value: c.name }))),
          athlete ? h('div', { class: 'row' }, field('Тренер', pin('coach', { style: 'width:240px' })), field('Музыка КП', pin('musicSP', { style: 'width:240px' })), field('Музыка ПП', pin('musicFS', { style: 'width:240px' }))) : null,
          h('h3', {}, 'Имена для протоколов'),
          h('div', { class: 'row' }, field('Полное имя', pin('completeName', { style: 'width:260px' })), field('Длинное для печати', pin('printLongName', { style: 'width:300px' })), field('Короткое для печати', pin('printShortName', { style: 'width:240px' })),
            h('button', { class: 'btn', title: 'Составить имена из фамилии, имени и отчества', onclick: () => { Object.assign(p, calcNames(p)); draw(); } }, 'Рассчитать имена'))) : null,
        tab === 'planned' ? h('div', {}, h('p', { class: 'hint' }, 'Коды элементов по порядку, по одному в строке (или через запятую). Нужны техническому специалисту и для проверки содержания программы.'),
          h('div', { class: 'grid2' }, h('div', {}, h('h3', {}, 'Короткая программа'), codes('plannedSP')), h('div', {}, h('h3', {}, 'Произвольная программа'), codes('plannedFS')))) : null,
        tab === 'pb' ? h('div', {},
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Сегмент'), h('th', {}, 'Баллы'), h('th', {}, 'Соревнование'), h('th', {}, 'Дата'), h('th', {})),
            p.personalBest.map((b, i) => h('tr', {}, h('td', {}, sel(b, 'segment', { SP: 'КП', FS: 'ПП', RD: 'РТ', FD: 'ПТ', total: 'Сумма' }, null)),
              h('td', {}, h('input', { type: 'number', step: '0.01', class: 'num', style: 'width:80px', value: b.points ?? '', onchange: (e) => (b.points = Number(e.target.value)) })),
              h('td', {}, h('input', { style: 'width:300px', value: b.competition ?? '', onchange: (e) => (b.competition = e.target.value) })),
              h('td', {}, h('input', { type: 'date', value: b.date ?? '', onchange: (e) => (b.date = e.target.value) })),
              h('td', {}, h('button', { class: 'x', onclick: () => { p.personalBest.splice(i, 1); draw(); } }, '✕'))))),
          h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { p.personalBest.push({ segment: 'FS', points: 0 }); draw(); } }, '+ рекорд')) : null,
        tab === 'text' ? field('Примечания', h('textarea', { rows: 6, style: 'width:100%', onchange: (e) => (p.comment = e.target.value) }, p.comment ?? '')) : null,
        h('div', { class: 'row', style: 'margin-top:14px;justify-content:flex-end' },
          h('button', { class: 'btn', onclick: close }, 'Отмена'),
          h('button', { class: 'btn primary', id: 'person-save', onclick: async () => {
            if (!p.lastName?.trim()) return toast('Укажите фамилию', true);
            const i = m.persons.findIndex((x) => x.id === p.id);
            if (i >= 0) m.persons[i] = p; else m.persons.unshift(p);
            if (p.club && !m.clubs.some((c) => c.name.toUpperCase() === p.club.toUpperCase())) m.clubs.push({ id: 'c' + Date.now().toString(36), name: p.club, region: p.region });
            try { await api('PUT', 'master', m); toast('Карточка сохранена'); close(); onSave?.(p); } catch (e) { toast(e.message, true); }
          } }, 'Сохранить')));
    };
    draw();
    document.body.append(wrap);
  }

  const calcNames = (p) => { const L = (p.lastName || '').toUpperCase(); return { completeName: `${p.firstName} ${L}`.trim(), printLongName: [p.firstName, p.middleName, L].filter(Boolean).join(' '), printShortName: `${p.firstName} ${L}`.trim() }; };
  const newPersonId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  /** Найти или создать человека справочника для спортсмена из заявки */
  async function personForAthlete(a, e, gender) {
    const m = await loadMaster();
    let p = a.personId && m.persons.find((x) => x.id === a.personId);
    p ??= m.persons.find((x) => x.kind === 'athlete' && x.lastName.toUpperCase() === (a.lastName ?? '').toUpperCase() && x.firstName.toUpperCase() === (a.firstName ?? '').toUpperCase() && (!a.birthDate || !x.birthDate || x.birthDate === a.birthDate));
    return p ?? { id: newPersonId(), kind: 'athlete', lastName: a.lastName, firstName: a.firstName, birthDate: a.birthDate, rank: a.rank, gender: gender === 'M' ? 'M' : 'F', club: e.club, region: e.region, coach: e.coach };
  }

  function printEntries() {
    const cats = C.comp.categories;
    printDoc('Списки участников', cats.map((k) => h('div', { class: 'print-block' }, h('h2', {}, k.name),
      h('table', { class: 't proto' }, cols(5, 27, 7, 7, 27, 7, 20), h('tr', {}, h('th', { class: 'n' }, '№'), h('th', {}, 'Участник'), h('th', { class: 'c' }, 'Год рожд.'), h('th', { class: 'c' }, 'Разряд'), h('th', {}, 'Клуб, город'), h('th', { class: 'c' }, 'Регион'), h('th', {}, 'Тренер')),
        k.entries.filter((e) => e.status === 'active').map((e) => h('tr', {}, h('td', { class: 'n' }, e.num), h('td', {}, fullName(e)),
          h('td', { class: 'c' }, e.athletes.map((a) => a.birthDate?.slice(0, 4) ?? '').join(' / ')), h('td', { class: 'c' }, rankOf(e)),
          h('td', {}, e.club), h('td', { class: 'c' }, e.region), h('td', {}, e.coach)))))));
  }

  // ---------- Жеребьёвка и разминки ----------
  async function tabDraw(body) {
    const flights = C.comp.flights ?? [];
    if (C.flightId && !flights.some((f) => f.id === C.flightId)) C.flightId = null;
    const left = h('div', { class: 'list', id: 'seglist' },
      flights.map((f) => h('div', { class: 'flight' + (f.id === C.flightId ? ' active' : ''), onclick: () => { C.flightId = f.id; ctx.render(); } }, `⇉ ${f.name}`, h('small', {}, `объединённая разминка · ${f.parts.length} сегм.`))),
      C.comp.categories.flatMap((k) => k.segments.map((s) => h('div', { class: s.id === C.segId && !C.flightId ? 'active' : '', ...(s.id === C.segId && !C.flightId ? {} : { style: `background:${tintOf(k) || '#fff'}` }), onclick: () => { C.flightId = null; C.catId = k.id; C.segId = s.id; save('ccat', k.id); save('cseg', s.id); ctx.render(); } },
      `${k.name}`, h('small', {}, `${s.short} · ${s.draw ? 'жеребьёвка проведена' : 'нет жеребьёвки'}${flightOf(s.id) ? ' · ⇉ ' + flightOf(s.id).name : ''}`)))));
    const right = h('div');
    body.append(flightCard());
    body.append(h('div', { class: 'cols' }, h('div', {}, left,
      h('button', { class: 'btn', style: 'margin-top:8px;width:100%', title: 'Участники нескольких категорий одного разряда в общих разминках', onclick: newFlight }, '⇉ Объединить разминки категорий'),
      h('button', { class: 'btn', style: 'margin-top:8px;width:100%', onclick: printAllStartLists }, 'Печать: стартовый протокол')), right));
    const fl = flights.find((f) => f.id === C.flightId);
    if (fl) return flightEditor(right, fl);
    const k = C.comp.categories.find((x) => x.segments.some((s) => s.id === C.segId));
    const s = k && seg(k);
    if (!s) { right.append(h('p', { class: 'muted' }, 'Выберите сегмент слева.')); return; }
    C.catId = k.id;
    const sched = (await api('GET', `competition/${C.comp.id}/schedule`)).segments[s.id];
    const o = { method: s.draw?.method && s.draw.method !== 'manual' ? s.draw.method : (k.segments.indexOf(s) > 0 ? 'by_results' : 'random'), letter: '' };
    const msg = h('div');
    right.append(h('div', { class: 'card' }, h('h2', {}, `${k.name} — ${s.name}`),
      h('p', { class: 'hint' }, `Участников: ${k.entries.filter((e) => e.status === 'active').length}. Разминка ${s.timing.warmup} мин, не больше ${s.timing.maxGroup} в группе (п. 13.3). Изменить — в «Категории и сегменты».`),
      h('div', { class: 'row' },
        field('Способ', (() => { const x = h('select', { id: 'draw-method', onchange: () => { o.method = x.value; } }, Object.entries(DRAW).map(([v, t]) => h('option', { value: v }, t))); x.value = o.method; return x; })()),
        field('Буква (для п. 12.1, пусто — случайная)', h('input', { style: 'width:60px', maxlength: 1, oninput: (e) => (o.letter = e.target.value) })),
        h('button', { class: 'btn primary', id: 'draw-run', onclick: async () => {
          if (s.draw && !confirm('Жеребьёвка уже проведена. Провести заново?')) return;
          try { const r = await act('draw', { categoryId: k.id, segmentId: s.id, ...o }); toast('Жеребьёвка проведена'); if (r.warnings?.length) toast(r.warnings.join('; '), true); ctx.render(); } catch (e) { toast(e.message, true); }
        } }, 'Провести жеребьёвку'),
        s.draw ? h('button', { class: 'btn danger', onclick: async () => { if (confirm('Сбросить жеребьёвку?')) { await act('reset-draw', { categoryId: k.id, segmentId: s.id }); ctx.render(); } } }, 'Сбросить') : null),
      msg));
    if (!s.draw) return;
    const byId = new Map(k.entries.map((e) => [e.id, e]));
    const order = s.draw.order;
    const times = new Map(sched.groups.flatMap((g) => g.skaters.map((x) => [x.entryId, x.start])));
    const inFlight = flightOf(s.id);
    let gi = 0, left2 = s.draw.groups[0] ?? 0;
    const flightGroup = new Map(sched.groups.flatMap((g) => g.skaters.map((x) => [x.entryId, g.n])));
    const groupOf = order.map((id) => { if (inFlight) return flightGroup.get(id) ?? 0; while (left2 === 0 && gi < s.draw.groups.length - 1) left2 = s.draw.groups[++gi]; left2--; return gi + 1; });
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; s.draw.method = 'manual'; dirty(); ctx.render(); };
    /** Стартовый номер вручную: участник встаёт на указанное место, остальные сдвигаются */
    const placeAt = (id, n) => {
      const i = order.indexOf(id), j = Math.max(1, Math.min(order.length, Math.round(n))) - 1;
      if (i < 0 || !Number.isFinite(n) || j === i) return;
      order.splice(i, 1); order.splice(j, 0, id); s.draw.method = 'manual'; dirty(); ctx.render();
    };
    const groupsInput = h('input', { style: 'width:160px', value: s.draw.groups.join('+'), onchange: (e) => { s.draw.groups = e.target.value.split(/[+, ]+/).map(Number).filter((n) => n > 0); dirty(); ctx.render(); } });
    const autoGroups = () => {
      const n = order.length, max = s.timing.maxGroup, g = Math.ceil(n / Math.max(1, max)), base = Math.floor(n / g), rem = n % g;
      s.draw.groups = Array.from({ length: g }, (_, i) => base + (i >= g - rem ? 1 : 0)); dirty(); ctx.render();
    };
    right.append(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('div', {}, h('h2', {}, 'Стартовый порядок и группы разминки'), h('p', { class: 'hint' }, `${DRAW[s.draw.method]}${s.draw.letter ? `, буква «${s.draw.letter}»` : ''}. Стартовый номер можно вписать вручную или поменять стрелками.`)),
        h('div', { class: 'row' }, inFlight ? h('button', { class: 'btn', onclick: () => { C.flightId = inFlight.id; ctx.render(); } }, `⇉ Разминки — в «${inFlight.name}»`) : [field('Группы разминки', groupsInput), h('button', { class: 'btn', onclick: autoGroups }, 'По правилам (табл. 5)')],
          h('button', { class: 'btn', onclick: () => printStartList(k, s) }, 'Печать стартового протокола'))),
      sched.warnings.length ? h('div', {}, sched.warnings.map((w) => h('p', { class: 'violation' }, w))) : null,
      h('table', { class: 't' }, h('tr', {}, ['Ст. №', 'Группа', 'Участник', 'Клуб, город', 'Регион', 'Время', ''].map((t) => h('th', {}, t))),
        order.map((id, i) => { const e = byId.get(id); const g = sched.groups.find((x) => x.n === groupOf[i]); const first = i === 0 || groupOf[i] !== groupOf[i - 1];
          const last = i === order.length - 1 || groupOf[i] !== groupOf[i + 1];
          const gg = sched.groups.find((x) => x.n === groupOf[i]);
          return [first ? h('tr', { class: 'warmup' }, h('td', { colspan: 7 }, `Разминка ${groupOf[i]}`, gg ? ` · ${hhmm(gg.warmupStart)}–${hhmm(gg.warmupEnd)}` : '', ` · ${inFlight ? (gg?.skaters.length ?? '') + ' уч. этой категории (вместе с другими категориями)' : (s.draw.groups[groupOf[i] - 1] ?? '') + ' уч.'}`)) : null,
          h('tr', { class: last ? 'glast' : '', style: `background:${tintOf(k) || (groupOf[i] % 2 ? '' : '#f7f9fc')}` },
          h('td', { class: 'n' }, h('input', { type: 'number', class: 'startno', min: 1, max: order.length, value: i + 1, title: 'Стартовый номер: впишите, и участник встанет на это место', onchange: (ev) => placeAt(id, Number(ev.target.value)) })), h('td', { class: 'n' }, groupOf[i]), h('td', {}, e ? entryName(e) : '?'), h('td', {}, e?.club ?? ''), h('td', {}, e?.region ?? ''),
          h('td', {}, times.has(id) ? hhmm(times.get(id)) : ''),
          h('td', {}, h('button', { class: 'x', title: 'Выше', onclick: () => move(i, -1) }, '↑'), h('button', { class: 'x', title: 'Ниже', onclick: () => move(i, 1) }, '↓'))),
          last && g?.resurface ? h('tr', { class: 'warmup ice' }, h('td', { colspan: 7 }, `Подготовка льда ${hhmm(g.resurface.start)}–${hhmm(g.resurface.end)}`)) : null]; }))));
  }

  // ---------- Стартовый протокол (по образцу ФФККР) ----------
  const dotTime = (sec) => hhmm(sec).replace(':', '.');
  const dateLong = (d) => (d ? `${new Date(d).toLocaleDateString('ru', { day: '2-digit', month: 'long' })}, ${new Date(d).toLocaleDateString('ru', { weekday: 'long' })}` : 'Дата не указана');
  /** Результаты предыдущего сегмента категории (для ПП после КП) */
  function prevResults(k, s) {
    const i = k.segments.indexOf(s);
    for (let j = i - 1; j >= 0; j--) if (Object.keys(k.segments[j].results ?? {}).length) return k.segments[j].results;
    return null;
  }
  const findCatSeg = (segId) => { for (const k of C.comp.categories) { const s = k.segments.find((x) => x.id === segId); if (s) return { k, s }; } return {}; };
  /** Блок стартового протокола: время, название, разминки; участники: №, ФИО и клуб, разряд, дата рождения, регион, [место и баллы предыдущего сегмента] */
  /** Еле заметный фон категории, как на онлайн-табло: мальчики/юноши — голубой, девочки/девушки — розовый, танцы — жёлтый, пары — зелёный, синхронное — серый */
  function tintOf(k) {
    if (!k) return '';
    if (k.discipline === 'ice_dance') return '#fffbdf';
    if (k.discipline === 'pairs') return '#ebf7ec';
    if (k.discipline === 'synchro') return '#f1f2f3';
    return k.gender === 'M' ? '#eaf1fd' : k.gender === 'F' ? '#fdedf1' : '';
  }
  const tintAttrs = (k) => { const c = tintOf(k); return c ? { style: `background:${c}`, bgcolor: c } : {}; };

  function startBlock(title, sched, defaultSegId) {
    const rowsOf = (g) => g.skaters.map((x) => ({ x, ...findCatSeg(x.segmentId ?? defaultSegId) }));
    const all = sched.groups.flatMap(rowsOf);
    const withPrev = all.some(({ k, s }) => k && prevResults(k, s));
    const tints = [...new Set(all.map(({ k }) => tintOf(k)))];
    const head = h('div', { class: 'sp-head', ...(tints.length === 1 && tints[0] ? { style: `background:${tints[0]}` } : {}) }, h('span', { class: 'sp-time' }, `${dotTime(sched.start)} – ${dotTime(sched.iceAfter ? sched.iceAfter.start : sched.end)}`), h('span', {}, title));
    const table = h('table', { class: 'sp' }, withPrev ? cols(6, 50, 9, 13, 7, 6, 9) : cols(6, 56, 10, 15, 13),
      sched.groups.map((g) => [
        h('tr', { class: 'sp-wu' }, h('td', { colspan: withPrev ? 7 : 5 }, 'РАЗМИНКА')),
        rowsOf(g).map(({ x, k }) => {
          const e = k?.entries.find((y) => y.id === x.entryId);
          const pr = k && prevResults(k, k.segments.find((y) => y.id === (x.segmentId ?? defaultSegId)))?.[x.entryId];
          return h('tr', tintAttrs(k), h('td', { class: 'n' }, x.num),
            h('td', {}, h('div', { class: 'sp-name' }, e ? fullName(e) : x.name), h('div', { class: 'sp-club' }, e?.club ?? x.club)),
            h('td', { class: 'c' }, rankOf(e)), h('td', { class: 'c' }, (e?.athletes ?? []).map((a) => dateRu(a.birthDate)).filter(Boolean).join(' / ')),
            h('td', { class: 'c' }, e?.region ?? x.region),
            withPrev ? h('td', { class: 'n' }, pr?.place ?? '') : null, withPrev ? h('td', { class: 'n' }, pr ? f2(pr.points) : '') : null);
        }),
        g.resurface ? h('tr', { class: 'sp-ice' }, h('td', { colspan: withPrev ? 7 : 5 }, `${dotTime(g.resurface.start)} – ${dotTime(g.resurface.end)}   подготовка льда`)) : null,
      ]));
    return h('div', { class: 'sp-block' }, head, table, sched.iceAfter ? h('div', { class: 'sp-head sp-icehead' }, h('span', { class: 'sp-time' }, `${dotTime(sched.iceAfter.start)} – ${dotTime(sched.iceAfter.end)}`), h('span', {}, 'подготовка льда')) : null);
  }
  const blockTitle = (k, s) => `${k.name}${k.segments.length > 1 ? ' ' + s.short : ''}`;
  /** Стартовый протокол по дням: каждый сегмент или объединённая разминка — свой блок */
  function startProtocol(sch, onlyDate, onlyItem) {
    const days = sch.days.filter((d) => !onlyDate || d.date === onlyDate);
    return days.map((day) => {
      const items = day.items.filter((it) => !onlyItem || it === onlyItem || (it.flightId && it.flightId === onlyItem.flightId) || it.segmentId === onlyItem.segmentId);
      const blocks = items.map((it) => {
        if (it.flightId) { const f = C.comp.flights.find((x) => x.id === it.flightId); return f ? startBlock(f.name, sch.flights[f.id]) : null; }
        const { k, s } = findCatSeg(it.segmentId);
        return k && (s.draw || onlyItem) ? startBlock(blockTitle(k, s), sch.segments[s.id], s.id) : null;
      }).filter(Boolean);
      return blocks.length ? h('div', { class: 'sp-day' }, h('div', { class: 'sp-date' }, dateLong(day.date)), blocks) : null;
    });
  }
  function printStartList(k, s) {
    api('GET', `competition/${C.comp.id}/schedule`).then((sch) => {
      const f = flightOf(s.id);
      const item = sch.days.flatMap((d) => d.items).find((it) => (f ? it.flightId === f.id : it.segmentId === s.id));
      printDoc('Стартовый протокол', startProtocol(sch, item ? undefined : null, item ?? { segmentId: s.id }));
    });
  }
  async function printAllStartLists() {
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    printDoc('Стартовый протокол', startProtocol(sch));
  }
  const flightOf = (segId) => (C.comp.flights ?? []).find((f) => f.parts.some((p) => p.segmentId === segId));

  // ---------- Объединённые разминки ----------
  async function flightEditor(right, f) {
    await flush(); // новое объединение сначала сохраняется, потом считается
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    const fs = { groups: [], warnings: [], ...sch.flights[f.id] };
    const used = new Set((C.comp.flights ?? []).flatMap((x) => x.parts.map((p) => p.segmentId)));
    const free = C.comp.categories.flatMap((k) => k.segments.filter((s) => !used.has(s.id)).map((s) => ({ k, s })));
    const add = h('select', {}, h('option', { value: '' }, '— добавить сегмент —'), free.map(({ k, s }) => h('option', { value: `${k.id}|${s.id}` }, `${k.name} — ${s.name}`)));
    const total = fs.groups.reduce((a, g) => a + g.skaters.length, 0);
    const first = f.parts[0] && findCatSeg(f.parts[0].segmentId).s;
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= f.parts.length) return; [f.parts[i], f.parts[j]] = [f.parts[j], f.parts[i]]; dirty(); ctx.render(); };
    right.append(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, 'Объединённая разминка'),
        h('button', { class: 'btn danger', onclick: () => { if (f.parts.length && !confirm('Разъединить? Жеребьёвка и результаты категорий не изменятся.')) return; C.comp.flights = C.comp.flights.filter((x) => x !== f); C.flightId = null; dirty(); ctx.render(); } }, f.parts.length ? 'Разъединить' : 'Удалить пустое объединение')),
      h('p', { class: 'hint' }, 'Участники нескольких категорий выходят одним потоком: категория за категорией, разминки делятся по общему списку. Жеребьёвка, стартовые номера и результаты остаются в своих категориях. Дата и время начала — как у первого сегмента (вкладка «Расчёт времени»).'),
      h('div', { class: 'row' }, field('Название в расписании и протоколе', inp(f, 'name', { style: 'width:320px' }, () => ctx.render()))),
      h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Категория'), h('th', {}, 'Сегмент'), h('th', {}, 'Участн.'), h('th', {}, 'Жеребьёвка'), h('th', {})),
        f.parts.map((p, i) => { const { k, s } = findCatSeg(p.segmentId); return k ? h('tr', {}, h('td', {}, i + 1), h('td', {}, k.name), h('td', {}, s.name), h('td', { class: 'n' }, k.entries.filter((e) => e.status === 'active').length),
          h('td', {}, s.draw ? 'проведена' : h('span', { class: 'bad' }, 'нет')),
          h('td', {}, h('button', { class: 'x', title: 'Раньше', onclick: () => move(i, -1) }, '↑'), h('button', { class: 'x', title: 'Позже', onclick: () => move(i, 1) }, '↓'),
            h('button', { class: 'x', title: 'Убрать из объединения', onclick: () => { f.parts.splice(i, 1); dirty(); ctx.render(); } }, '✕'))) : null; })),
      h('div', { class: 'row', style: 'margin-top:8px' }, add, h('button', { class: 'btn', onclick: () => { if (!add.value) return; const [categoryId, segmentId] = add.value.split('|'); f.parts.push({ categoryId, segmentId }); dirty(); ctx.render(); } }, 'Добавить')),
      h('div', { class: 'row', style: 'margin-top:8px' },
        field(`Группы разминки (всего ${total})`, h('input', { style: 'width:160px', value: (f.groups?.length ? f.groups : fs.groups.map((g) => g.skaters.length)).join('+'), onchange: (e) => { f.groups = e.target.value.split(/[+, ]+/).map(Number).filter((n) => n > 0); dirty(); ctx.render(); } })),
        h('button', { class: 'btn', onclick: () => { f.groups = []; dirty(); ctx.render(); } }, 'По правилам (табл. 5)'),
        h('button', { class: 'btn', onclick: () => printStartList(...Object.values(findCatSeg(f.parts[0]?.segmentId))) }, 'Печать стартового протокола')),
      fs.warnings.map((w) => h('p', { class: 'violation' }, w)),
      first ? h('p', { class: 'hint' }, `Начало: ${dateRu(first.date) || 'дата не указана'} ${first.start ?? ''}. Разминка ${first.timing.warmup} мин.`) : null));
    right.append(h('div', { class: 'card' }, h('h2', {}, 'Общий стартовый порядок'),
      h('table', { class: 't' }, h('tr', {}, ['Ст. №', 'Категория', 'Участник', 'Клуб, город', 'Время'].map((t) => h('th', {}, t))),
        fs.groups.map((g) => [h('tr', { class: 'warmup' }, h('td', { colspan: 5 }, `Разминка ${g.n} · ${hhmm(g.warmupStart)}–${hhmm(g.warmupEnd)} · ${g.skaters.length} уч.`)),
          g.skaters.map((x) => { const { k } = findCatSeg(x.segmentId); const e = k?.entries.find((y) => y.id === x.entryId);
            return h('tr', tintAttrs(k), h('td', { class: 'n' }, x.num), h('td', { class: 'muted' }, k?.name ?? ''), h('td', {}, e ? entryName(e) : x.name), h('td', {}, x.club), h('td', {}, hhmm(x.start))); }),
          g.resurface ? h('tr', { class: 'warmup ice' }, h('td', { colspan: 5 }, `Подготовка льда ${hhmm(g.resurface.start)}–${hhmm(g.resurface.end)}`)) : null]))));
  }
  /** Подсказка: сегменты одного типа у разных категорий одного разряда, ещё не объединённые */
  function flightSuggestions() {
    const by = new Map();
    for (const k of C.comp.categories) for (const s of k.segments) {
      if (flightOf(s.id)) continue;
      const key = `${k.discipline}|${k.level}|${s.type}|${k.segments.filter((x) => x.type === s.type).indexOf(s)}`;
      by.set(key, [...(by.get(key) ?? []), { k, s }]);
    }
    return [...by.values()].filter((a) => a.length > 1);
  }
  function makeFlight(parts) {
    const { k, s } = parts[0];
    const f = { id: 'f' + Date.now().toString(36), name: `${levelName(k.level)}, ${s.name.toLowerCase()}`, parts: parts.map((p) => ({ categoryId: p.k.id, segmentId: p.s.id })), groups: [] };
    C.comp.flights = [...(C.comp.flights ?? []), f];
    C.flightId = f.id; C.tab = 'draw'; save('ctab', 'draw'); dirty(); ctx.render();
  }
  /** Карточка «Объединить разминки» — над жеребьёвкой и расчётом времени */
  function flightCard() {
    const sug = flightSuggestions();
    return h('div', { class: 'card flight-card noprint' },
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
        h('div', {}, h('b', {}, '⇉ Объединённая разминка. '), h('span', { class: 'muted' }, 'Разные категории одного разряда (например, 2 юн. девочки 6–8 и 9–12 лет) — в общих разминках и одном стартовом протоколе; места у каждой категории свои.')),
        h('button', { class: 'btn primary', onclick: () => { C.tab = 'draw'; save('ctab', 'draw'); newFlight(); } }, '⇉ Объединить разминки категорий')),
      sug.length ? h('div', { style: 'margin-top:6px' }, h('span', { class: 'muted' }, 'Можно объединить: '),
        sug.map((a) => h('button', { class: 'btn small', style: 'margin:2px 4px', title: a.map((x) => x.k.name).join(' + '), onclick: () => makeFlight(a) },
          `${levelName(a[0].k.level)}, ${a[0].s.short}: ${a.length} кат.`))) : null);
  }

  function newFlight() {
    const s = seg(cat());
    const f = { id: 'f' + Date.now().toString(36), name: cat() ? levelName(cat().level) : 'Объединённая разминка', parts: s && !flightOf(s.id) ? [{ categoryId: cat().id, segmentId: s.id }] : [], groups: [] };
    C.comp.flights = [...(C.comp.flights ?? []), f];
    C.flightId = f.id; dirty(); ctx.render();
  }

  // ---------- Оценки (ввод по стартовому списку) ----------
  const PERF_STATUS = { ok: 'выступил(а)', dns: 'не вышел(а)', wd: 'снялся(лась)', dsq: 'дисквалифицирован(а)' };
  const f2 = (x) => (x === null || x === undefined || x === '' ? '' : Number(x).toFixed(2));
  const sgn = (g) => (g === null || g === undefined ? '' : g > 0 ? '+' + g : String(g));
  const judgeCount = (s) => s.panelSize || s.panel.filter((o) => /^Судья \d+$/.test(o.role) && o.name?.trim()).length || 5;
  const judgeNames = (s) => Array.from({ length: judgeCount(s) }, (_, i) => s.panel.find((o) => o.role === `Судья ${i + 1}`)?.name ?? '');
  /** Порядок выступлений сегмента: по жеребьёвке, иначе по номерам участников */
  const startOrder = (k, s) => {
    const byId = new Map(k.entries.map((e) => [e.id, e]));
    const ids = s.draw?.order?.length ? s.draw.order : k.entries.filter((e) => e.status === 'active').map((e) => e.id);
    return ids.map((id) => byId.get(id)).filter(Boolean);
  };
  // ---------- Паттерн-танцы ----------
  const DANCE_RU = {
    Fourteenstep: 'Четырнадцатишаговый', Foxtrot: 'Фокстрот', 'Rocker Foxtrot': 'Рокер-фокстрот', 'Tea-Time Foxtrot': 'Фокстрот «Ти-тайм»', 'Ten Fox': 'Тен-фокс',
    'Swing Dance': 'Свинг', 'Dutch Waltz': 'Голландский вальс', 'Willow Waltz': 'Вальс Вилли', 'European Waltz': 'Европейский вальс', 'American Waltz': 'Американский вальс',
    'Westminster Waltz': 'Вестминстерский вальс', 'Viennese Waltz': 'Венский вальс', 'Austrian Waltz': 'Австрийский вальс', 'Starlight Waltz': 'Вальс «Старлайт»',
    'Ravensburger Waltz': 'Равенсбургский вальс', 'Golden Waltz': 'Золотой вальс', 'Hickory Hoedown': 'Хикори-хоудаун', Kilian: 'Килиан', Kilan: 'Килиан',
    'Yankee Polka': 'Янки-полька', Quickstep: 'Квикстеп', Finnstep: 'Финнстеп', 'Paso Doble': 'Пасодобль', Rhumba: 'Румба', 'Cha Cha Congelado': 'Ча-ча Конгеладо',
    'Silver Samba': 'Серебряная самба', 'Tango Fiesta': 'Танго «Фиеста»', 'Tango Canasta': 'Танго «Канаста»', Tango: 'Танго', 'Argentine Tango': 'Аргентинское танго',
    'Tango Romantica': 'Танго «Романтика»', 'Rhythm Blues': 'Ритм-блюз', Blues: 'Блюз', 'Midnight Blues': 'Полночный блюз',
  };
  /** Паттерн-танцы из таблицы стоимостей сезона: с ключевыми точками или без. Для каждого — коды начала последовательностей (уровень B) */
  function patternDances(kp) {
    const cat = kp ? 'pattern_kp' : 'pattern';
    const out = new Map();
    for (const r of S.info?.elements?.ice_dance ?? []) {
      if (r.category !== cat || !r.group) continue;
      const d = out.get(r.group) ?? { group: r.group, name: DANCE_RU[r.group] ?? r.group, codes: [] };
      if (r.name && /B$/.test(r.code)) d.codes.push(r.code);
      out.set(r.group, d);
    }
    return [...out.values()];
  }
  const danceLabel = (d) => (d.name === d.group ? d.group : `${d.group} — ${d.name}`);

  function blankPerf(s, codes = []) {
    const n = judgeCount(s);
    return { status: 'ok', judges: n, elements: codes.map((code) => ({ code, judges: Array(n).fill(null), secondHalf: false, info: '' })),
      components: s.components.map(() => Array(n).fill(null)), deductions: s.deductions.map(() => 0) };
  }
  /** Подогнать введённые оценки под текущее число судей, компонентов и снижений сегмента */
  function fitPerf(s, p) {
    const n = judgeCount(s);
    const fit = (a) => (a.length >= n ? a.slice(0, n) : [...a, ...Array(n - a.length).fill(null)]);
    p.judges = n;
    p.elements.forEach((e) => (e.judges = fit(e.judges ?? [])));
    p.components = s.components.map((_, i) => fit(p.components?.[i] ?? []));
    p.deductions = s.deductions.map((_, i) => p.deductions?.[i] ?? 0);
    return p;
  }
  async function plannedFor(k, s, e) {
    const m = await loadMaster();
    const free = s.type === 'FS' || s.type === 'FD';
    for (const a of e.athletes) {
      const p = a.personId && m.persons.find((x) => x.id === a.personId);
      const list = p && (free ? p.plannedFS : p.plannedSP);
      if (list?.length) return list;
    }
    // паттерн-танец: последовательности выбранного танца на базовом уровне, уровень правит техбригада
    if (s.type === 'PD' && s.danceGroup) return patternDances(s.keypoints !== false).find((d) => d.group === s.danceGroup)?.codes ?? [];
    return [];
  }
  const segPick = (render) => h('div', { class: 'list', id: 'seglist' }, C.comp.categories.flatMap((k) => k.segments.map((s) => {
    const n = startOrder(k, s).length, done = Object.keys(s.scores ?? {}).length;
    return h('div', { class: s.id === C.segId ? 'active' : '', ...(s.id === C.segId ? {} : { style: `background:${tintOf(k) || '#fff'}` }), onclick: () => { C.catId = k.id; C.segId = s.id; C.entryId = null; save('ccat', k.id); save('cseg', s.id); render(); } },
      `${k.name}`, h('small', {}, `${s.short} · ${s.status === 'done' ? 'завершён' : `оценки ${done} из ${n}`}`));
  })));

  async function tabScore(body) {
    const right = h('div');
    body.append(h('div', { class: 'cols' }, segPick(() => ctx.render()), right));
    const k = C.comp.categories.find((x) => x.segments.some((s) => s.id === C.segId));
    const s = k && seg(k);
    if (!s) { right.append(h('p', { class: 'muted' }, 'Выберите сегмент слева.')); return; }
    C.catId = k.id;
    const order = startOrder(k, s);
    const start = new Map((s.draw?.order ?? []).map((id, i) => [id, i + 1]));
    const locked = s.status === 'done';
    const statusSel = sel(s, 'status', SEG_STATUS, () => ctx.render());
    right.append(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('div', {}, h('h2', {}, `${k.name} — ${s.name}`),
          h('p', { class: 'hint' }, `${s.draw ? 'Порядок по жеребьёвке.' : 'Жеребьёвка не проведена: порядок по номерам участников.'} Судей: ${judgeCount(s)}. Верификация: ${s.verification || 'нет'}. Коэффициент сегмента ${s.factor}.`)),
        h('div', { class: 'row' }, field('Статус сегмента', statusSel),
          h('button', { class: 'btn', onclick: async () => { try { const r = await act('recalc', { categoryId: k.id, segmentId: s.id }); r.warnings?.forEach((w) => toast(w, true)); toast('Пересчитано'); ctx.render(); } catch (e) { toast(e.message, true); } } }, 'Пересчитать'))),
      locked ? h('p', { class: 'violation' }, 'Сегмент завершён (официально): оценки только для просмотра. Чтобы исправить, смените статус.') : null,
      h('table', { class: 't', id: 'score-list' }, h('tr', {}, ['Ст. №', 'Участник', 'Клуб, город', 'Оценки', 'TES', 'PCS', 'Сниж.', 'Баллы', 'Место', ''].map((t) => h('th', { class: ['TES', 'PCS', 'Сниж.', 'Баллы', 'Место'].includes(t) ? 'n' : '' }, t))),
        order.map((e, i) => {
          const p = s.scores?.[e.id], r = s.results?.[e.id];
          return h('tr', { class: e.id === C.entryId ? 'changed' : '' },
            h('td', { class: 'n' }, start.get(e.id) ?? i + 1), h('td', {}, entryName(e)), h('td', {}, e.club),
            h('td', {}, p ? (p.status === 'ok' ? '✓ введены' : PERF_STATUS[p.status]) : '—'),
            h('td', { class: 'n' }, f2(r?.tes)), h('td', { class: 'n' }, f2(r?.pcs)), h('td', { class: 'n' }, r?.ded ? '-' + f2(r.ded) : ''),
            h('td', { class: 'n' }, h('b', {}, f2(r?.points))), h('td', { class: 'n' }, r?.place ?? ''),
            h('td', {}, h('button', { class: 'btn', onclick: () => { C.entryId = e.id; ctx.render(); } }, p ? 'Открыть' : 'Ввести')));
        }))));
    const e = order.find((x) => x.id === C.entryId) ?? k.entries.find((x) => x.id === C.entryId);
    if (e) right.append(await scoreForm(k, s, e, order, locked));
  }

  async function scoreForm(k, s, e, order, locked) {
    const P = fitPerf(s, structuredClone(s.scores?.[e.id] ?? blankPerf(s, await plannedFor(k, s, e))));
    if (!P.elements.length) P.elements = blankPerf(s, Array(7).fill('')).elements;
    const n = P.judges, names = judgeNames(s);
    const box = h('div', { class: 'card', id: 'score-form' });
    const out = h('div');
    const jh = () => names.map((nm, j) => h('th', { class: 'n', title: nm || `Судья ${j + 1}` }, 'С' + (j + 1)));
    const num = (v, set, attrs) => h('input', { type: 'number', ...attrs, value: v ?? '', disabled: locked, oninput: (ev) => set(ev.target.value === '' ? null : Number(ev.target.value)) });
    const draw = () => fill(box,
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('h2', {}, `${entryName(e)}`, h('span', { class: 'muted' }, ` · ${e.club}`)),
        field('Выступление', (() => { const x = h('select', { disabled: locked, onchange: () => { P.status = x.value; draw(); } }, Object.entries(PERF_STATUS).map(([v, t]) => h('option', { value: v }, t))); x.value = P.status; return x; })())),
      P.status !== 'ok' ? h('p', { class: 'hint' }, 'Оценки не нужны: участник не получит места в сегменте.') : [
        h('datalist', { id: 'codes-run' }, (S.codes[k.discipline] ?? []).map((c) => h('option', { value: c }))),
        h('h3', {}, 'Элементы'),
        h('table', { class: 't fit' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Элемент'), h('th', { title: 'Вторая половина программы (бонус)' }, '2-я пол.'), h('th', { title: 'Пометки для протокола: F — падение, ! — неуверенное ребро и т. п.' }, 'Инфо'), jh(), h('th', {})),
          P.elements.map((el, i) => h('tr', {},
            h('td', {}, i + 1),
            h('td', {}, h('input', { class: 'code', list: 'codes-run', value: el.code, disabled: locked, oninput: (ev) => (el.code = ev.target.value.trim()) })),
            h('td', {}, h('input', { type: 'checkbox', checked: !!el.secondHalf, disabled: locked, onchange: (ev) => (el.secondHalf = ev.target.checked) })),
            h('td', {}, h('input', { style: 'width:40px', value: el.info ?? '', disabled: locked, oninput: (ev) => (el.info = ev.target.value) })),
            el.judges.map((g, j) => h('td', {}, num(g, (v) => (el.judges[j] = v), { class: 'goe', min: -5, max: 5, step: 1 }))),
            h('td', {}, locked ? null : h('button', { class: 'x', title: 'Удалить элемент', onclick: () => { P.elements.splice(i, 1); draw(); } }, '✕'))))),
        locked ? null : h('div', { class: 'row', style: 'margin-top:6px' },
          h('button', { class: 'btn', onclick: () => { P.elements.push({ code: '', judges: Array(n).fill(null), secondHalf: false, info: '' }); draw(); } }, '+ элемент'),
          h('button', { class: 'btn', title: 'Элементы из карточки спортсмена (планируемая программа)', onclick: async () => { const pl = await plannedFor(k, s, e); if (!pl.length) return toast('В карточке спортсмена нет планируемой программы', true); P.elements = blankPerf(s, pl).elements; draw(); } }, 'Из планируемой программы'),
          h('button', { class: 'btn', title: 'Поставить 0 всем пустым оценкам GOE', onclick: () => { P.elements.forEach((el) => (el.judges = el.judges.map((g) => (el.code && g === null ? 0 : g)))); draw(); } }, 'Пустые GOE = 0')),
        h('div', { class: 'grid2' },
          h('div', {}, h('h3', {}, 'Компоненты'),
            h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Компонент'), h('th', { class: 'n' }, 'Коэфф.'), jh()),
              s.components.map((c, i) => h('tr', {}, h('td', {}, c.name), h('td', { class: 'n' }, +(c.factor * (s.componentFactor || 1)).toFixed(4)),
                P.components[i].map((m, j) => h('td', {}, num(m, (v) => (P.components[i][j] = v), { class: 'mark', min: 0, max: 10, step: 0.25 }))))))),
          h('div', {}, h('h3', {}, 'Снижения'),
            s.deductions.length ? h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Снижение'), h('th', {}, 'Вводит'), h('th', { class: 'n', title: 'Число падений/нарушений или баллы до коэффициента' }, 'Кол-во'), h('th', { class: 'n' }, '× коэфф.')),
              s.deductions.map((d, i) => h('tr', {}, h('td', { title: d.values ?? '' }, d.name), h('td', { class: 'muted' }, DED_BY[d.enteredBy ?? ''] ?? ''),
                h('td', {}, num(Math.abs(P.deductions[i] || 0) || '', (v) => (P.deductions[i] = Math.abs(v ?? 0)), { class: 'num', min: 0, step: 0.5 })),
                h('td', { class: 'n' }, d.factor)))) : h('p', { class: 'muted' }, 'В сегменте нет снижений.'))),
      ],
      locked ? null : h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'btn primary', id: 'score-save', onclick: () => saveScore(false) }, 'Сохранить и посчитать'),
        h('button', { class: 'btn', onclick: () => saveScore(true) }, 'Сохранить → следующий'),
        s.scores?.[e.id] ? h('button', { class: 'btn danger', onclick: async () => { if (!confirm('Удалить оценки участника?')) return; await act('score', { categoryId: k.id, segmentId: s.id, entryId: e.id, performance: null }); ctx.render(); } }, 'Удалить оценки') : null),
      out);
    async function saveScore(next) {
      const perf = { ...P, elements: P.elements.filter((x) => x.code) };
      const missing = perf.status === 'ok' && (perf.elements.some((x) => x.judges.some((g) => g === null)) || perf.components.some((c) => c.some((m) => m === null)));
      if (missing && !confirm('Не все оценки введены (пустые клетки не учитываются). Сохранить?')) return;
      try {
        const r = await act('score', { categoryId: k.id, segmentId: s.id, entryId: e.id, performance: perf });
        r.warnings?.forEach((w) => toast(w, true));
        if (next) { const i = order.findIndex((x) => x.id === e.id); C.entryId = order[i + 1]?.id ?? null; ctx.render(); return; }
        toast('Сохранено');
        ctx.render();
      } catch (err) { toast(err.message, true); }
    }
    draw();
    if (s.scores?.[e.id]?.status === 'ok') {
      try { const pr = await api('GET', `competition/${C.comp.id}/protocol/${k.id}/${s.id}`); const row = pr.rows.find((x) => x.entryId === e.id); if (row?.scored) out.append(perfDetail(s, row.scored, row.perf, row.result)); } catch { /* нет сезона — без подсчёта */ }
    }
    return box;
  }

  /** Подробный протокол одного выступления (как Judges Details per Skater) */
  function perfDetail(s, sc, perf, res, head) {
    const d = sc.detail, n = perf.judges;
    return h('div', { class: 'print-block perf-detail' },
      head ?? null,
      h('table', { class: 't summary' }, h('tr', {}, ['Место', 'Ст. №', 'Баллы сегмента', 'Техника (TES)', 'Компоненты (PCS)', 'Снижения'].map((t) => h('th', { class: 'n' }, t))),
        h('tr', {}, h('td', { class: 'n' }, res?.place ?? ''), h('td', { class: 'n' }, res?.start ?? ''), h('td', { class: 'n' }, h('b', {}, f2(d.total))), h('td', { class: 'n' }, f2(d.tes)), h('td', { class: 'n' }, f2(d.pcs)), h('td', { class: 'n' }, d.deductions ? '-' + f2(d.deductions) : '0.00'))),
      sc.violations.length ? h('div', { style: 'margin:6px 0' }, sc.violations.map((v) => h('div', { class: 'violation' }, `${v.invalidated ? '* ' : '! '}${v.element !== undefined ? `элемент ${v.element + 1}: ` : ''}${v.message}`))) : null,
      d.errors.length ? h('div', {}, d.errors.map((x) => h('div', { class: 'violation' }, x))) : null,
      h('table', { class: 't' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Элемент'), h('th', {}, 'Инфо'), h('th', { class: 'n' }, 'База'), h('th', { class: 'n' }, 'GOE'),
        Array.from({ length: n }, (_, j) => h('th', { class: 'n' }, 'С' + (j + 1))), h('th', { class: 'n' }, 'Оценка')),
        d.elements.map((x, i) => h('tr', {}, h('td', {}, i + 1), h('td', { class: x.code.includes('*') ? 'inv' : '' }, x.code),
          h('td', {}, [perf.elements[i]?.info, x.factors.some((f) => f.startsWith('x')) ? 'x' : ''].filter(Boolean).join(' ')),
          h('td', { class: 'n' }, f2(x.base)), h('td', { class: 'n' }, f2(x.goe)),
          (perf.elements[i]?.judges ?? []).map((g) => h('td', { class: 'n' }, sgn(g))), h('td', { class: 'n' }, h('b', {}, f2(x.score))))),
        h('tr', {}, h('td', { colspan: 3 }, ''), h('td', { class: 'n' }, h('b', {}, f2(d.elements.reduce((a, x) => a + x.base, 0)))), h('td', { colspan: n + 1 }, ''), h('td', { class: 'n' }, h('b', {}, f2(d.tes))))),
      d.components.length ? h('table', { class: 't', style: 'margin-top:6px' }, h('tr', {}, h('th', {}, 'Компоненты'), h('th', { class: 'n' }, 'Коэфф.'),
        Array.from({ length: n }, (_, j) => h('th', { class: 'n' }, 'С' + (j + 1))), h('th', { class: 'n' }, 'Среднее'), h('th', { class: 'n' }, 'Баллы')),
        d.components.map((c) => { const i = s.components.findIndex((x) => x.name === c.name); return h('tr', {}, h('td', {}, c.name), h('td', { class: 'n' }, c.factor),
          (perf.components[i] ?? []).map((m) => h('td', { class: 'n' }, m === null ? '' : Number(m).toFixed(2))), h('td', { class: 'n' }, f2(c.mean)), h('td', { class: 'n' }, h('b', {}, f2(c.score)))); }),
        h('tr', {}, h('td', { colspan: n + 3 }, h('b', {}, 'Компоненты (PCS)')), h('td', { class: 'n' }, h('b', {}, f2(d.pcs))))) : null,
      sc.deductions.length ? h('p', {}, h('b', {}, 'Снижения: '), sc.deductions.map((x) => `${x.name} ${x.count > 1 || x.points !== x.count ? `(${x.count}) ` : ''}-${f2(x.points)}`).join('; ')) : null,
      s.factor !== 1 ? h('p', { class: 'muted' }, `Коэффициент сегмента ${s.factor}`) : null);
  }

  // ---------- Результаты и протоколы ----------
  async function tabResults(body) {
    const right = h('div');
    const left = h('div', { class: 'list' }, C.comp.categories.map((k) => h('div', { class: k.id === C.catId ? 'active' : '', onclick: () => { C.catId = k.id; save('ccat', k.id); ctx.render(); } },
      k.name, h('small', {}, k.segments.map((s) => `${s.short}: ${s.status === 'done' ? 'завершён' : Object.keys(s.results ?? {}).length ? 'есть результаты' : '—'}`).join(' · ')))));
    body.append(h('div', { class: 'cols' }, h('div', {}, left, h('button', { class: 'btn', style: 'margin-top:8px;width:100%', onclick: printAllResults }, 'Печать: итоги всех категорий')), right));
    const k = cat();
    if (!k) { right.append(h('p', { class: 'muted' }, 'Выберите категорию слева.')); return; }
    const r = await api('GET', `competition/${C.comp.id}/results/${k.id}`);
    right.append(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, `${k.name}: итоговые результаты`),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => printDoc(`Итоговый протокол: ${k.name}`, finalTable(r, k), panelSign(k)) }, 'Печать итогового протокола'),
          h('button', { class: 'btn', onclick: () => printCategoryAll(k) }, 'Печать всех протоколов категории'))),
      r.rows.length ? finalTable(r, k) : h('p', { class: 'muted' }, 'Результатов ещё нет: введите оценки на вкладке «Оценки».')));
    for (const s of k.segments) {
      right.append(h('div', { class: 'card' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, `${s.name}`, h('span', { class: 'muted' }, ` · ${SEG_STATUS[s.status] ?? ''}`)),
          h('div', { class: 'row' },
            h('button', { class: 'btn', onclick: async () => printDoc(`${k.name} — ${s.name}: результаты`, segTable(s, await protocol(k, s), k), panelSign(k, s)) }, 'Печать результатов сегмента'),
            h('button', { class: 'btn', onclick: async () => printDoc(`${k.name} — ${s.name}: судейский протокол`, judgesProtocol(k, s, await protocol(k, s))) }, 'Печать судейского протокола'))),
        Object.keys(s.scores ?? {}).length ? segTable(s, await protocol(k, s), k) : h('p', { class: 'muted' }, 'Оценок нет.')));
    }
  }
  const protocol = (k, s) => api('GET', `competition/${C.comp.id}/protocol/${k.id}/${s.id}`);
  function finalTable(r, k) {
    const byId = new Map((k?.entries ?? []).map((e) => [e.id, e]));
    const notes = r.rows.some((x) => x.note);
    const nseg = r.segments.length;
    const segW = 9, fixed = 6 + 7 + 7 + 8 + nseg * segW + (notes ? 12 : 0);
    const rest = Math.max(30, 100 - fixed);
    return h('table', { class: 't proto' }, cols(6, rest * 0.55, 7, rest * 0.45, 7, 8, ...Array(nseg).fill(segW), ...(notes ? [12] : [])),
      h('tr', {}, h('th', { class: 'n' }, 'Место'), h('th', {}, 'Участник'), h('th', { class: 'c' }, 'Разряд'), h('th', {}, 'Клуб, город'), h('th', { class: 'c' }, 'Регион'), h('th', { class: 'n' }, 'Сумма'),
        r.segments.map((s) => h('th', { class: 'n' }, `${s.short || s.name} (место)`)), notes ? h('th', {}, 'Примечание') : null),
      r.rows.map((x) => { const e = byId.get(x.entryId); return h('tr', {}, h('td', { class: 'n' }, x.place ?? ''), h('td', {}, e ? fullName(e) : x.name), h('td', { class: 'c' }, rankOf(e)), h('td', {}, x.club), h('td', { class: 'c' }, x.region), h('td', { class: 'n' }, h('b', {}, x.place ? f2(x.points) : '')),
        r.segments.map((s) => { const v = x.segments[s.id]; return h('td', { class: 'n' }, v ? `${f2(v.points)} (${v.place})` : ''); }), notes ? h('td', { class: 'muted' }, x.note ?? '') : null); }));
  }
  function segTable(s, pr, k) {
    const byId = new Map((k?.entries ?? []).map((e) => [e.id, e]));
    return h('table', { class: 't proto' }, cols(6, 25, 7, 23, 7, 8, 7, 7, 5, 5),
      h('tr', {}, ['Место', 'Участник', 'Разряд', 'Клуб, город', 'Регион', 'Баллы', 'TES', 'PCS', 'Сниж.', 'Ст. №'].map((t, i) => h('th', { class: i === 0 || i > 4 ? 'n' : i === 2 || i === 4 ? 'c' : '' }, t))),
      pr.rows.map((x) => h('tr', {}, h('td', { class: 'n' }, x.result?.place ?? ''), h('td', {}, byId.get(x.entryId) ? fullName(byId.get(x.entryId)) : x.name), h('td', { class: 'c' }, rankOf(byId.get(x.entryId))), h('td', {}, x.club), h('td', { class: 'c' }, x.region),
        h('td', { class: 'n' }, h('b', {}, x.result ? f2(x.result.points) : PERF_STATUS[x.status] ?? '')), h('td', { class: 'n' }, f2(x.result?.tes)), h('td', { class: 'n' }, f2(x.result?.pcs)),
        h('td', { class: 'n' }, x.result?.ded ? '-' + f2(x.result.ded) : ''), h('td', { class: 'n' }, x.start ?? ''))));
  }
  function panelSign(k, s) {
    const offs = C.comp.officials.filter((o) => ['Главный судья', 'Главный секретарь'].includes(o.role) && o.name);
    const ref = s?.panel.find((o) => o.role === 'Рефери' && o.name);
    return h('div', { class: 'signs' }, [ref, ...offs].filter(Boolean).map((o) => h('p', {}, `${o.role}: ____________ ${offFull(o.name)}${o.qualification ? ` (${o.qualification})` : ''}${o.region ? `, ${o.region}` : ''}`)));
  }
  function panelTable(s) {
    const list = s.panel.filter((o) => o.name);
    return list.length ? h('table', { class: 't proto panel' }, cols(32, 44, 12, 12), h('tr', {}, h('th', {}, 'Должность'), h('th', {}, 'Фамилия, имя, отчество'), h('th', { class: 'c' }, 'Регион'), h('th', { class: 'c' }, 'Категория')),
      list.map((o) => h('tr', {}, h('td', {}, o.role), h('td', {}, offFull(o.name)), h('td', { class: 'c' }, o.region ?? ''), h('td', { class: 'c' }, o.qualification ?? '')))) : null;
  }
  function judgesProtocol(k, s, pr) {
    return [h('p', { class: 'muted' }, [dateRu(s.date), s.verification ? `верификация: ${s.verification}` : ''].filter(Boolean).join(' · ')),
      pr.rows.filter((x) => x.scored).map((x) => perfDetail(s, x.scored, x.perf, x.result,
        h('h3', {}, `${x.result?.place ?? ''}. ${fullName(k.entries.find((e) => e.id === x.entryId)) || x.name}`, h('span', { class: 'muted' }, [rankOf(k.entries.find((e) => e.id === x.entryId)), x.club, x.region].filter(Boolean).map((t) => ' · ' + t).join(''))))),
      h('div', { class: 'print-block' }, h('h3', {}, 'Судейская бригада'), panelTable(s)), panelSign(k, s)];
  }
  async function printCategoryAll(k) {
    const r = await api('GET', `competition/${C.comp.id}/results/${k.id}`);
    const parts = [h('div', { class: 'print-block' }, h('h2', {}, `${k.name}: итоговые результаты`), finalTable(r, k), panelSign(k))];
    for (const s of k.segments) {
      if (!Object.keys(s.scores ?? {}).length) continue;
      const pr = await protocol(k, s);
      parts.push(h('div', { class: 'print-block page' }, h('h2', {}, `${s.name}: результаты`), segTable(s, pr, k)));
      parts.push(h('div', { class: 'page' }, h('h2', {}, `${s.name}: судейский протокол`), judgesProtocol(k, s, pr)));
    }
    printDoc(k.name, parts);
  }
  async function printAllResults() {
    const parts = [];
    for (const k of C.comp.categories) {
      const r = await api('GET', `competition/${C.comp.id}/results/${k.id}`);
      if (r.rows.length) parts.push(h('div', { class: 'print-block' }, h('h2', {}, k.name), finalTable(r, k)));
    }
    printDoc('Итоговые результаты', parts.length ? parts : h('p', {}, 'Результатов ещё нет.'));
  }

  // ---------- Расчёт времени ----------
  async function tabTiming(body) {
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    const dates = [];
    for (let d = new Date(C.comp.dateFrom); d <= new Date(C.comp.dateTo || C.comp.dateFrom) && dates.length < 31; d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
    const redraw = async () => { await flush(); ctx.render(); };
    const num = (obj, key, { scale = 1, step = 1, width = 56, title } = {}) => h('input', { type: 'number', min: 0, step, title, style: `width:${width}px`, value: obj[key] === undefined || obj[key] === null ? '' : +(obj[key] / scale).toFixed(2),
      onchange: (e) => { obj[key] = e.target.value === '' ? 0 : Math.round(Number(e.target.value) * scale); dirty(); redraw(); } });
    // значения для всех категорий сразу
    const all = { between: 20, judging: 30, judgingLast: 60, resurface: 15 };
    const seg0 = C.comp.categories[0]?.segments[0];
    if (seg0) Object.assign(all, { between: seg0.timing.between, judging: seg0.timing.judging, judgingLast: seg0.timing.judgingLast, resurface: seg0.timing.resurface / 60 });
    const allIn = (key, label, w = 60) => field(label, h('input', { type: 'number', min: 0, style: `width:${w}px`, value: all[key], oninput: (e) => (all[key] = Number(e.target.value)) }));
    body.append(flightCard());
    body.append(h('div', { class: 'card noprint' },
      h('p', { class: 'hint', style: 'margin:0 0 6px' }, 'Время выступления участника = выход на старт + время программы (из разряда категории) + работа судей. Последний в разминке — с отдельным временем судей. Перед каждой разминкой — разминка, после указанных разминок и после категории — подготовка льда. Время начала каждой категории задаётся здесь; «Подряд» ставит категории дня одну за другой.'),
      h('div', { class: 'row' }, allIn('between', 'Выход на старт, с'), allIn('judging', 'Работа судей, с'), allIn('judgingLast', 'Судьи после последнего в разминке, с'), allIn('resurface', 'Подготовка льда, мин'),
        h('button', { class: 'btn', onclick: () => {
          if (!confirm('Поставить эти значения всем категориям турнира?')) return;
          for (const k of C.comp.categories) for (const s of k.segments) Object.assign(s.timing, { between: all.between, judging: all.judging, judgingLast: all.judgingLast, resurface: all.resurface * 60 });
          dirty(); redraw();
        } }, 'Применить ко всем категориям'))));
    for (const day of sch.days) {
      const first = h('input', { type: 'time', value: day.items[0] ? hhmm(day.items[0].start) : '09:00' });
      const gap = h('input', { type: 'number', class: 'num', value: 0, title: 'Перерыв между категориями, мин (подготовка льда задаётся в строке категории)' });
      body.append(h('div', { class: 'card' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, day.date ? `${dateRu(day.date)}, ${new Date(day.date).toLocaleDateString('ru', { weekday: 'long' })}` : 'День не указан'),
          day.date ? h('div', { class: 'row' }, field('Начало дня', first), field('Перерыв, мин', gap),
            h('button', { class: 'btn', title: 'Поставить категории дня одну за другой в текущем порядке', onclick: async () => { await act('arrange', { date: day.date, first: first.value, gap: Number(gap.value) * 60 }); ctx.render(); } }, 'Подряд')) : null),
        day.warnings.map((w) => h('p', { class: 'violation' }, w)),
        h('div', { class: 'scroll' }, h('table', { class: 't timing' },
          h('tr', {}, ['День', 'Начало', 'Категория', 'Участн.', 'Программа', 'Выход, с', 'Судьи, с', 'Судьи после послед., с', 'Разминка, мин', 'Макс. в разм.', 'Лёд после разминок №', 'Лёд, мин', 'Лёд после категории, мин', 'Конец']
            .map((t) => h('th', {}, t))),
          day.items.map((it) => {
            const { k, s } = findCatSeg(it.segmentId);
            if (!s) return null;
            const t = s.timing;
            const f = it.flightId && C.comp.flights.find((x) => x.id === it.flightId);
            const times = f ? [...new Set(f.parts.map((p) => findCatSeg(p.segmentId).s?.time).filter(Boolean))].map(mmss).join(', ') : mmss(s.time);
            return h('tr', {},
              h('td', {}, sel(s, 'date', { '': '—', ...Object.fromEntries(dates.map((d) => [d, dateRu(d)])) }, redraw)),
              h('td', {}, inp(s, 'start', { type: 'time' }, redraw)),
              h('td', { style: 'white-space:normal;min-width:150px' }, f ? h('b', {}, '⇉ ' + f.name) : k.name, h('div', { class: 'muted' }, it.short)),
              h('td', { class: 'n' }, it.entries),
              h('td', { class: 'n', title: 'Из разряда категории. Изменить — в окне сегмента.' }, times),
              h('td', {}, num(t, 'between')), h('td', {}, num(t, 'judging')), h('td', {}, num(t, 'judgingLast')),
              h('td', {}, num(t, 'warmup', { step: 0.5 })), h('td', {}, num(t, 'maxGroup', { width: 46 })),
              h('td', {}, h('input', { style: 'width:70px', placeholder: 'нет', value: t.resurfaceAfter.join(', '), title: 'После каких разминок, например 2 или 2, 4', onchange: (e) => { t.resurfaceAfter = e.target.value.split(/[,; ]+/).map(Number).filter((n) => n > 0); dirty(); redraw(); } })),
              h('td', {}, num(t, 'resurface', { scale: 60 })),
              h('td', {}, num(t, 'iceAfter', { scale: 60, title: 'Подготовка льда после этой категории (перед следующей)' })),
              h('td', {}, h('b', {}, hhmm(it.end))));
          })))));
    }
  }

  // ---------- Расписание ----------
  async function tabSchedule(body) {
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    const segById = new Map(C.comp.categories.flatMap((k) => k.segments.map((s) => [s.id, { k, s }])));
    const dates = [];
    for (let d = new Date(C.comp.dateFrom); d <= new Date(C.comp.dateTo || C.comp.dateFrom) && dates.length < 31; d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
    body.append(h('div', { class: 'card noprint' }, h('p', { class: 'hint', style: 'margin:0' },
      'Общее расписание по дням. Начало категорий, выход на старт, работа судей, разминки и подготовка льда задаются на вкладке «Расчёт времени».'),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn', onclick: () => printSchedule(sch, false) }, 'Печать расписания'),
        h('button', { class: 'btn', onclick: () => printSchedule(sch, true) }, 'Печать расписания со стартовым порядком'))));
    for (const day of sch.days) {
      const first = h('input', { type: 'time', value: day.items[0] ? hhmm(day.items[0].start) : '09:00' });
      const gap = h('input', { type: 'number', class: 'num', value: 15 });
      body.append(h('div', { class: 'card' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, day.date ? `${dateRu(day.date)}, ${new Date(day.date).toLocaleDateString('ru', { weekday: 'long' })}` : 'Без даты'),
          day.date ? h('div', { class: 'row noprint' }, field('Начало дня', first), field('Перерыв между сегментами, мин', gap),
            h('button', { class: 'btn', title: 'Поставить сегменты этого дня один за другим в текущем порядке', onclick: async () => { await act('arrange', { date: day.date, first: first.value, gap: Number(gap.value) * 60 }); ctx.render(); } }, 'Подряд')) : null),
        day.warnings.map((w) => h('p', { class: 'violation' }, w)),
        h('table', { class: 't' }, h('tr', {}, h('th', { class: 'c' }, 'Начало'), h('th', { class: 'c' }, 'Конец'), h('th', {}, 'Категория'), h('th', { class: 'c' }, 'Сегмент'),
          h('th', { class: 'c' }, 'Участн.'), h('th', { class: 'c' }, 'Разминок'), h('th', {}, 'Подготовка льда в категории'), h('th', {}, 'День'), h('th', {}, 'Время начала')),
          day.items.map((it) => { const { k, s } = segById.get(it.segmentId); return [h('tr', it.flightId ? {} : { style: `background:${tintOf(k) || ''}` },
            h('td', { class: 'c' }, hhmm(it.start)), h('td', { class: 'c' }, hhmm(it.iceAfter ? it.iceAfter.start : it.end)), h('td', {}, it.flightId ? '⇉ ' + it.category : it.category), h('td', { class: 'c' }, it.short), h('td', { class: 'c' }, it.entries), h('td', { class: 'c' }, it.groups),
            h('td', {}, (it.ice ?? []).map((x) => `${hhmm(x.start)}–${hhmm(x.end)}`).join(', ')),
            h('td', {}, sel(s, 'date', { '': '—', ...Object.fromEntries(dates.map((d) => [d, dateRu(d)])) }, () => ctx.render())),
            h('td', {}, inp(s, 'start', { type: 'time' }, async () => { await flush(); ctx.render(); }))),
            it.iceAfter ? h('tr', { class: 'ice-row' }, h('td', { class: 'c' }, hhmm(it.iceAfter.start)), h('td', { class: 'c' }, hhmm(it.iceAfter.end)), h('td', { colspan: 7 }, 'Подготовка льда')) : null]; }))));
    }
  }

  function printSchedule(sch, withNames) {
    if (withNames) return printDoc('Расписание и стартовый порядок', startProtocol(sch));
    const segById = new Map(C.comp.categories.flatMap((k) => k.segments.map((s) => [s.id, { k, s }])));
    printDoc(withNames ? 'Расписание и стартовый порядок' : 'Расписание соревнований', sch.days.filter((d) => d.date).map((day) => h('div', { class: 'print-block' },
      h('h2', {}, `${dateRu(day.date)}, ${new Date(day.date).toLocaleDateString('ru', { weekday: 'long' })}`),
      withNames ? null
        : h('table', { class: 't proto' }, cols(14, 34, 22, 10, 20),
          h('tr', {}, h('th', { class: 'c' }, 'Время'), h('th', {}, 'Категория'), h('th', {}, 'Сегмент'), h('th', { class: 'c' }, 'Участников'), h('th', {}, 'Разминки')),
          day.items.map((it) => { const k = segById.get(it.segmentId)?.k; const sc = it.flightId ? sch.flights[it.flightId] : sch.segments[it.segmentId]; return [
            h('tr', it.flightId ? {} : tintAttrs(k), h('td', { class: 'c' }, `${hhmm(it.start)}–${hhmm(it.iceAfter ? it.iceAfter.start : it.end)}`), h('td', {}, it.category), h('td', {}, it.segment), h('td', { class: 'c' }, it.entries),
              h('td', {}, (sc?.groups ?? []).flatMap((g) => [`${g.n}: ${hhmm(g.warmupStart)}`, g.resurface ? `лёд ${hhmm(g.resurface.start)}–${hhmm(g.resurface.end)}` : null]).filter(Boolean).join(', '))),
            it.iceAfter ? h('tr', { class: 'ice-row' }, h('td', { class: 'c' }, `${hhmm(it.iceAfter.start)}–${hhmm(it.iceAfter.end)}`), h('td', { colspan: 4 }, 'Подготовка льда')) : null]; })))));
  }

  // =====================================================================
  // Справочники
  // =====================================================================
  async function pageMaster(main) {
    const m = await loadMaster();
    const tab = load('mtab', 'athlete');
    let q = '';
    main.append(h('h1', {}, 'Справочники'), h('p', { class: 'hint' }, 'Спортсмены, судьи и клубы для всех соревнований. Пополняются при переносе турниров из ISUCalcFS и при добавлении участников.'));
    const tabs = { athlete: 'Спортсмены', official: 'Судьи и официальные лица', clubs: 'Клубы' };
    main.append(h('div', { class: 'tabs' }, Object.entries(tabs).map(([k, t]) => h('button', { class: tab === k ? 'active' : '', onclick: () => { save('mtab', k); ctx.render(); } }, t))));
    const box = h('div', { class: 'card' });
    const saveBtn = h('button', { class: 'btn primary', onclick: async () => { await api('PUT', 'master', m); toast('Справочники сохранены'); } }, 'Сохранить');
    main.append(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('input', { placeholder: 'Поиск…', style: 'width:300px', oninput: (e) => { q = e.target.value.toUpperCase(); draw(); } }), saveBtn), box);
    const draw = () => {
      if (tab === 'clubs') {
        const list = m.clubs.filter((c) => !q || c.name.toUpperCase().includes(q)).slice(0, 300);
        fill(box, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Клуб, город'), h('th', {}, 'Регион'), h('th', {})),
          list.map((c) => h('tr', {}, h('td', {}, inp(c, 'name', { class: 'wide' })), h('td', {}, inp(c, 'region', { style: 'width:70px' })),
            h('td', {}, h('button', { class: 'x', onclick: () => { m.clubs.splice(m.clubs.indexOf(c), 1); draw(); } }, '✕'))))),
          h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { m.clubs.unshift({ id: 'c' + Date.now().toString(36), name: '' }); draw(); } }, '+ Клуб'));
        return;
      }
      const list = m.persons.filter((p) => p.kind === tab && (!q || `${p.lastName} ${p.firstName} ${p.club ?? ''}`.toUpperCase().includes(q)));
      fill(box, h('p', { class: 'muted' }, `Найдено: ${list.length}${list.length > 300 ? ' (показаны первые 300, уточните поиск)' : ''}`),
        h('div', { class: 'scroll' }, h('table', { class: 't' }, h('tr', {}, ['Фамилия', 'Имя', 'Отчество', 'Пол', 'Дата рожд.', tab === 'athlete' ? 'Разряд' : 'Категория', 'Клуб', 'Регион', tab === 'athlete' ? 'Тренер' : null, ''].filter((x) => x !== null).map((t) => h('th', {}, t))),
          list.slice(0, 300).map((p) => h('tr', {},
            h('td', {}, inp(p, 'lastName', { style: 'width:130px' })), h('td', {}, inp(p, 'firstName', { style: 'width:110px' })), h('td', {}, inp(p, 'middleName', { style: 'width:110px' })),
            h('td', {}, sel(p, 'gender', { F: 'ж', M: 'м' })), h('td', {}, inp(p, 'birthDate', { type: 'date' })),
            h('td', {}, inp(p, tab === 'athlete' ? 'rank' : 'qualification', { style: 'width:70px' })), h('td', {}, inp(p, 'club', { style: 'width:220px' })), h('td', {}, inp(p, 'region', { style: 'width:60px' })),
            tab === 'athlete' ? h('td', {}, inp(p, 'coach', { style: 'width:130px' })) : null,
            h('td', {}, h('button', { class: 'btn', onclick: () => personCard(p, () => { C.master = m; draw(); }) }, 'Карточка'),
              h('button', { class: 'x', onclick: () => { m.persons.splice(m.persons.indexOf(p), 1); draw(); } }, '✕')))))),
        h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => personCard({ id: newPersonId(), kind: tab, lastName: '', firstName: '', gender: 'F', status: 'active' }, () => draw()) }, '+ Добавить'));
    };
    draw();
  }

  // =====================================================================
  // Правила и ЕВСК
  // =====================================================================
  async function pageRules(main) {
    const { versions, current } = await api('GET', 'rules');
    const v = versions.some((x) => x.valid_from === load('rulesv', '')) ? load('rulesv', '') : current;
    const r = await api('GET', 'rules/' + v);
    const tab = load('rtab', 'presets');
    main.append(h('h1', {}, 'Правила и ЕВСК'), h('p', { class: 'hint' },
      'Разряды, возрастные группы, шаблоны сегментов (время, коэффициенты, компоненты, снижения, верификация), разминки. Каждая редакция действует с указанной даты: когда выходит новая ЕВСК, создайте новую редакцию и внесите изменения. Соревнование берёт редакцию по дате начала.'));
    const nv = { from: v, valid_from: '', title: '' };
    const left = h('div', {},
      h('div', { class: 'list' }, versions.map((x) => h('div', { class: x.valid_from === v ? 'active' : '', onclick: () => { save('rulesv', x.valid_from); ctx.render(); } }, `с ${dateRu(x.valid_from)}`, h('small', {}, x.title)))),
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h3', {}, 'Новая редакция'),
        h('p', { class: 'hint' }, `Копия редакции с ${dateRu(v)}.`),
        field('Действует с', h('input', { type: 'date', id: 'rules-date', onchange: (e) => (nv.valid_from = e.target.value) })),
        field('Название', h('input', { placeholder: 'ЕВСК 2027', oninput: (e) => (nv.title = e.target.value) })),
        h('button', { class: 'btn primary', style: 'margin-top:8px', id: 'rules-create', onclick: async () => {
          try { await api('POST', 'rules', nv); save('rulesv', nv.valid_from); toast('Редакция создана'); ctx.render(); } catch (e) { toast(e.message, true); }
        } }, 'Создать')));
    const right = h('div');
    main.append(h('div', { class: 'cols' }, left, right));
    let changed = false;
    const mark = () => { changed = true; saveBtn.disabled = false; };
    const rin = (obj, key, attrs = {}) => h('input', { ...attrs, value: obj[key] ?? '', onchange: (e) => { obj[key] = attrs.type === 'number' ? Number(e.target.value) : e.target.value; mark(); } });
    const saveBtn = h('button', { class: 'btn primary', disabled: true, id: 'rules-save', onclick: async () => { try { await api('PUT', 'rules/' + v, r); changed = false; saveBtn.disabled = true; toast('Редакция сохранена'); } catch (e) { toast(e.message, true); } } }, 'Сохранить редакцию');
    const tabs = { presets: 'Шаблоны сегментов', levels: 'Разряды', ages: 'Возрастные группы', warmup: 'Разминки', timing: 'Время по умолчанию' };
    right.append(h('div', { class: 'card' }, h('div', { class: 'row' }, field('Название редакции', rin(r, 'title', { style: 'width:520px' })), saveBtn,
      versions.length > 1 ? h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm(`Удалить редакцию с ${dateRu(v)}? Соревнования, созданные по ней, сохранят свои сегменты.`)) return;
        try { await api('DELETE', 'rules/' + v); save('rulesv', ''); ctx.render(); } catch (e) { toast(e.message, true); }
      } }, 'Удалить редакцию') : null)),
      h('div', { class: 'tabs' }, Object.entries(tabs).map(([k, t]) => h('button', { class: tab === k ? 'active' : '', onclick: () => { if (changed && !confirm('Есть несохранённые изменения. Перейти без сохранения?')) return; save('rtab', k); ctx.render(); } }, t))));
    const box = h('div', { class: 'card' });
    right.append(box);
    if (tab === 'levels') {
      const draw = () => fill(box, h('p', { class: 'hint' }, 'Код — как в ISUCalcFS (S — МС, J — КМС, 1–3 — спортивные, 4–6 — юношеские, u — юный фигурист). По коду связаны шаблоны и возрастные группы.'),
        h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Код'), h('th', {}, 'Кратко'), h('th', {}, 'Полностью'), h('th', {})),
          r.levels.map((l, i) => h('tr', {}, h('td', {}, rin(l, 'code', { style: 'width:50px' })), h('td', {}, rin(l, 'name', { style: 'width:220px' })), h('td', {}, rin(l, 'full', { style: 'width:320px' })),
            h('td', {}, h('button', { class: 'x', onclick: () => { r.levels.splice(i, 1); mark(); draw(); } }, '✕'))))),
        h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { r.levels.push({ code: '', name: '', full: '' }); mark(); draw(); } }, '+ Разряд'));
      draw();
    } else if (tab === 'ages') {
      const draw = () => fill(box, h('p', { class: 'hint' }, 'Таблица 2 Правил: возрастные группы, допускаемые к классификационной программе разряда. Слова «юноши/девушки» подставляются в название категории.'),
        Object.entries(DISC).map(([d, dn]) => h('div', {}, h('h3', {}, dn),
          h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Разряд'), h('th', {}, 'Группа'), h('th', {}, 'Мужской пол'), h('th', {}, 'Женский пол'), h('th', {}, 'Возраст'), h('th', {})),
            r.levels.map((l) => { const list = (r.age_groups[d] ??= {})[l.code] ?? []; return [
              list.map((g, i) => h('tr', {}, h('td', {}, i ? '' : l.name), h('td', {}, rin(g, 'name', { style: 'width:160px' })), h('td', {}, rin(g, 'm', { style: 'width:100px' })), h('td', {}, rin(g, 'f', { style: 'width:100px' })), h('td', {}, rin(g, 'ages', { style: 'width:90px' })),
                h('td', {}, h('button', { class: 'x', onclick: () => { list.splice(i, 1); mark(); draw(); } }, '✕')))),
              h('tr', {}, h('td', {}, list.length ? '' : h('span', { class: 'muted' }, l.name)), h('td', { colspan: 5 }, h('button', { class: 'btn', onclick: () => { (r.age_groups[d][l.code] ??= []).push({ name: '', m: '', f: '', ages: '' }); mark(); draw(); } }, '+ группа'))),
            ]; })))));
      draw();
    } else if (tab === 'warmup') {
      const draw = () => fill(box, h('p', { class: 'hint' }, 'П. 13.3: берётся первая подходящая строка. Пустые «Сегменты» или «Разряды» — любые. Сегменты: SP, FS, RD, FD, PD, EL.'),
        h('table', { class: 't fit' }, h('tr', {}, ['Дисциплина', 'Сегменты', 'Разряды (коды)', 'Минут', 'Макс. в группе', 'Примечание', ''].map((t) => h('th', {}, t))),
          r.warmup.map((w, i) => h('tr', {},
            h('td', {}, (() => { const s = h('select', { onchange: () => { w.discipline = s.value; mark(); } }, Object.entries(DISC).map(([k, t]) => h('option', { value: k }, t))); s.value = w.discipline; return s; })()),
            h('td', {}, h('input', { style: 'width:90px', value: w.types.join(', '), onchange: (e) => { w.types = e.target.value.split(/[ ,]+/).filter(Boolean); mark(); } })),
            h('td', {}, h('input', { style: 'width:110px', value: w.levels.join(', '), onchange: (e) => { w.levels = e.target.value.split(/[ ,]+/).filter(Boolean); mark(); } })),
            h('td', {}, rin(w, 'minutes', { type: 'number', step: '0.5', class: 'num' })), h('td', {}, rin(w, 'max', { type: 'number', class: 'num' })), h('td', {}, rin(w, 'note', { style: 'width:240px' })),
            h('td', {}, h('button', { class: 'x', onclick: () => { r.warmup.splice(i, 1); mark(); draw(); } }, '✕'))))),
        h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { r.warmup.push({ discipline: 'singles', types: [], levels: [], minutes: 6, max: 6 }); mark(); draw(); } }, '+ Строка'));
      draw();
    } else if (tab === 'timing') {
      const t = r.timing;
      box.append(h('p', { class: 'hint' }, 'Значения для новых сегментов, секунды. В каждом сегменте их можно поменять.'),
        h('div', { class: 'row' }, field('Представление перед первой разминкой', rin(t, 'intro', { type: 'number', class: 'num' })), field('Выход на старт', rin(t, 'between', { type: 'number', class: 'num' })),
          field('Оценки', rin(t, 'judging', { type: 'number', class: 'num' })), field('Оценки последнего в группе', rin(t, 'judging_last', { type: 'number', class: 'num' })),
          field('Подготовка льда', rin(t, 'resurface', { type: 'number', class: 'num' })), field('Награждение', rin(t, 'victory', { type: 'number', class: 'num' }))));
    } else {
      const f = { discipline: load('rdisc', 'singles'), level: load('rlvl', '') };
      const draw = () => {
        const list = r.presets.filter((p) => p.discipline === f.discipline && (!f.level || p.level === f.level));
        const fs = (k, opts) => { const s = h('select', { onchange: () => { f[k] = s.value; save(k === 'discipline' ? 'rdisc' : 'rlvl', s.value); draw(); } }, Object.entries(opts).map(([a, b]) => h('option', { value: a }, b))); s.value = f[k]; return s; };
        fill(box, h('div', { class: 'row' }, field('Дисциплина', fs('discipline', DISC)), field('Разряд', fs('level', { '': 'все', ...Object.fromEntries(r.levels.map((l) => [l.code, l.name])) })),
          h('button', { class: 'btn', onclick: () => { r.presets.push({ discipline: f.discipline, level: f.level || r.levels[0].code, gender: f.discipline === 'singles' ? 'F' : 'T', type: SEG_BY_DISC[f.discipline][0], name: SEG_TYPES[SEG_BY_DISC[f.discipline][0]], short: '', factor: 1, time: 180, time_2nd_half: 0, factor_2nd_half: 1, verification: '', components: [{ name: 'Мастерство катания', short: 'SK', factor: 1 }], deductions: [{ name: 'Падения', factor: 1 }] }); mark(); draw(); } }, '+ Шаблон')),
          h('div', { class: 'scroll', style: 'margin-top:8px' }, h('table', { class: 't' }, h('tr', {}, ['Разряд', 'Пол', 'Тип', 'Название', 'Кратко', 'Время, с', '2-я пол., с', 'Коэфф.', 'Верификация', 'Компоненты (коэфф.)', 'Снижения (коэфф.)', ''].map((t) => h('th', {}, t))),
            list.map((p) => h('tr', {},
              h('td', {}, levelNameIn(r, p.level)), h('td', {}, { F: 'ж', M: 'м', T: '—' }[p.gender]), h('td', {}, p.type + (p.count > 1 ? ` ×${p.count}` : '')),
              h('td', {}, rin(p, 'name', { style: 'width:170px' })), h('td', {}, rin(p, 'short', { style: 'width:44px' })), h('td', {}, rin(p, 'time', { type: 'number', class: 'num' })),
              h('td', {}, rin(p, 'time_2nd_half', { type: 'number', class: 'num' })), h('td', {}, rin(p, 'factor', { type: 'number', step: '0.01', class: 'num' })),
              h('td', {}, rin(p, 'verification', { style: 'width:110px' })),
              h('td', {}, p.components.map((c) => h('div', {}, c.short || c.name, ' ', rin(c, 'factor', { type: 'number', step: '0.01', class: 'num' })))),
              h('td', {}, p.deductions.map((d) => h('div', { class: 'dedrow' }, h('span', { title: d.name }, d.name), rin(d, 'factor', { type: 'number', step: '0.5', class: 'num', style: 'width:52px' })))),
              h('td', {}, h('button', { class: 'x', onclick: () => { if (confirm('Удалить шаблон?')) { r.presets.splice(r.presets.indexOf(p), 1); mark(); draw(); } } }, '✕')))))));
      };
      draw();
    }
  }
  const levelNameIn = (r, code) => r.levels.find((l) => l.code === code)?.name ?? code;

  return { pageCompetition, pageMaster, pageRules };
}
