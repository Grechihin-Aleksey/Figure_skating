// Страницы «Соревнования», «Справочники», «Правила и ЕВСК».
// Получают помощники из app.js, чтобы не дублировать их.

export function competitionPages(ctx) {
  const { h, $, api, toast, S, save, load, DISC } = ctx;

  const SEG_TYPES = { SP: 'Короткая программа', FS: 'Произвольная программа', RD: 'Ритм-танец', FD: 'Произвольный танец', PD: 'Паттерн-танец', EL: 'Элементы' };
  const SEG_BY_DISC = { singles: ['SP', 'FS', 'EL'], pairs: ['SP', 'FS'], ice_dance: ['PD', 'RD', 'FD'], synchro: ['SP', 'FS'] };
  const GENDER = { F: 'женский', M: 'мужской', T: 'смешанный' };
  const STATUS = { active: 'участвует', withdrawn: 'снят(а)', dns: 'не вышел(а)', dsq: 'дисквал.' };
  const DRAW = {
    random: 'Жеребьёвка (случайный порядок)',
    alpha: 'По алфавиту с вытянутой буквы (п. 12.1)',
    by_results: 'По результатам предыдущего сегмента, жеребьёвка в группах (п. 12.2)',
    reverse: 'В обратном порядке мест (п. 12.5)',
    manual: 'Вручную',
  };
  const ROLES = ['Главный судья', 'Главный секретарь', 'Технический представитель', 'Рефери', 'Технический контролёр', 'Технический специалист',
    'Помощник технического специалиста', 'Оператор ввода данных', 'Оператор видеоповтора', 'Судья 1', 'Судья 2', 'Судья 3', 'Судья 4', 'Судья 5',
    'Судья 6', 'Судья 7', 'Судья 8', 'Судья 9'];

  const C = { list: [], comp: null, rules: null, rulesList: [], master: null, tab: load('ctab', 'event'), catId: load('ccat', null), segId: load('cseg', null) };

  // ---------- общие помощники ----------
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  const two = (n) => String(n).padStart(2, '0');
  const hhmm = (sec) => { const m = Math.round(sec / 60); return `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`; };
  const mmss = (sec) => `${Math.floor(sec / 60)}:${two(Math.round(sec % 60))}`;
  const dateRu = (d) => (d ? d.split('-').reverse().join('.') : '');
  const entryName = (e) => e.team || e.athletes.map((a) => `${a.firstName} ${(a.lastName || '').toUpperCase()}`.trim()).join(' / ');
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
    fill(p, h('div', { class: 'print-head' }, h('div', { class: 'ev' }, C.comp?.name ?? ''),
      h('div', { class: 'muted' }, [C.comp?.place, [dateRu(C.comp?.dateFrom), dateRu(C.comp?.dateTo)].filter(Boolean).join(' – ')].filter(Boolean).join(', ')),
      h('h1', {}, title)), ...content);
    document.body.classList.add('printing');
    setTimeout(() => { window.print(); document.body.classList.remove('printing'); }, 50);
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
    const tabs = { event: 'Турнир', cats: 'Категории и сегменты', entries: 'Участники', draw: 'Жеребьёвка и разминки', schedule: 'Расписание' };
    main.append(
      h('div', { class: 'row noprint', style: 'justify-content:space-between;align-items:center' },
        h('div', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); flush(); C.comp = null; save('comp', null); ctx.render(); } }, '← Все соревнования'),
          h('h1', {}, C.comp.name), h('p', { class: 'hint' }, [C.comp.place, `${dateRu(C.comp.dateFrom)} – ${dateRu(C.comp.dateTo)}`, `правила с ${dateRu(C.comp.rules)}`].filter(Boolean).join(' · '))),
        h('span', { id: 'csaved', class: 'muted' }, '')),
      h('div', { class: 'tabs noprint' }, Object.entries(tabs).map(([k, t]) => h('button', { class: C.tab === k ? 'active' : '', onclick: async () => { await flush(); C.tab = k; save('ctab', k); ctx.render(); } }, t))),
    );
    const body = h('div');
    main.append(body);
    ({ event: tabEvent, cats: tabCats, entries: tabEntries, draw: tabDraw, schedule: tabSchedule })[C.tab]?.(body);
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
      loadMaster().then((m) => box.append(h('datalist', { id: 'officials' }, m.persons.filter((p) => p.kind === 'official').map((p) => h('option', { value: `${p.firstName} ${p.lastName.toUpperCase()}` })))));
    };
    draw();
    return box;
  }

  // ---------- Категории и сегменты ----------
  function catList(onPick, extra) {
    return h('div', {}, h('div', { class: 'list', id: 'catlist' }, C.comp.categories.map((k) => h('div', { class: k.id === C.catId ? 'active' : '', onclick: () => { C.catId = k.id; save('ccat', k.id); onPick(k); } },
      k.name, h('small', {}, `${DISC[k.discipline]} · ${k.segments.map((s) => s.short).join(', ') || 'нет сегментов'} · ${k.entries.filter((e) => e.status === 'active').length} уч.`)))), extra);
  }

  function tabCats(body) {
    const right = h('div');
    const show = () => { const k = cat(); fill(right, k ? catEditor(k) : newCatForm()); };
    body.append(h('div', { class: 'cols' }, catList(() => ctx.render(), h('button', { class: 'btn primary', style: 'margin-top:8px;width:100%', id: 'cat-new', onclick: () => { C.catId = null; save('ccat', null); ctx.render(); } }, '+ Новая категория')), right));
    show();
  }

  function newCatForm() {
    const r = C.rules;
    const b = { discipline: 'singles', level: '6', gender: 'F', ageGroup: '', birthYears: '', name: '' };
    const box = h('div', { class: 'card' });
    const preview = () => {
      const groups = r.age_groups[b.discipline]?.[b.level] ?? [];
      const g = groups.find((x) => x.name === b.ageGroup) ?? groups[0];
      const who = (b.discipline === 'singles' || b.discipline === 'synchro') && g ? (b.gender === 'M' ? g.m : b.gender === 'F' ? g.f : g.name) : '';
      const disc = { pairs: ' (парное катание)', ice_dance: ' (танцы на льду)', synchro: ' (синхронное катание)' }[b.discipline] ?? '';
      return `${levelName(b.level)}${disc}${who ? ', ' + who : ''}${b.birthYears ? ` ${b.birthYears} гр` : ''}`;
    };
    const draw = () => {
      const levels = r.levels.filter((l) => r.presets.some((p) => p.discipline === b.discipline && p.level === l.code) || r.age_groups[b.discipline]?.[l.code]);
      if (!levels.some((l) => l.code === b.level)) b.level = levels[0]?.code ?? '';
      const genders = b.discipline === 'singles' ? { F: 'девушки/девочки', M: 'юноши/мальчики' } : { T: 'пары/дуэты/команды' };
      if (!genders[b.gender]) b.gender = Object.keys(genders)[0];
      const groups = r.age_groups[b.discipline]?.[b.level] ?? [];
      if (!groups.some((g) => g.name === b.ageGroup)) b.ageGroup = groups[0]?.name ?? '';
      const presets = r.presets.filter((p) => p.type !== 'EL' && p.discipline === b.discipline && p.level === b.level && (p.gender === b.gender || p.gender === 'T'));
      const nameInput = h('input', { style: 'width:440px', value: b.name || preview(), oninput: (e) => (b.name = e.target.value) });
      const local = (k, opts) => { const s = h('select', { onchange: () => { b[k] = s.value; b.name = ''; draw(); } }, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))); s.value = b[k]; return s; };
      fill(box, h('h2', {}, 'Новая категория'),
        h('div', { class: 'row' },
          field('Дисциплина', local('discipline', DISC)),
          field('Разряд', local('level', Object.fromEntries(levels.map((l) => [l.code, l.name])))),
          field('Пол', local('gender', genders)),
          groups.length ? field('Возрастная группа', local('ageGroup', Object.fromEntries(groups.map((g) => [g.name, `${g.name} (${g.ages})`])))) : null,
          field('Годы рождения', h('input', { style: 'width:110px', placeholder: '2016-2017', value: b.birthYears, oninput: (e) => { b.birthYears = e.target.value; b.name = ''; nameInput.value = preview(); } }))),
        h('div', { class: 'row', style: 'margin-top:8px' }, field('Название категории', nameInput)),
        h('p', { class: 'hint' }, presets.length ? `Сегменты по правилам: ${presets.map((p) => `${p.type === 'PD' ? `${p.count ?? 1}× паттерн-танец` : p.name} (${mmss(p.time)})`).join(', ')}` : 'Для этого разряда нет шаблонов сегментов: добавьте сегменты вручную.'),
        h('button', { class: 'btn primary', id: 'cat-create', onclick: async () => {
          try { const res = await act('category', { ...b, name: nameInput.value }); C.catId = res.categoryId; save('ccat', C.catId); ctx.render(); toast('Категория создана'); } catch (e) { toast(e.message, true); }
        } }, 'Создать категорию'));
    };
    draw();
    return box;
  }

  function catEditor(k) {
    const box = h('div');
    const verifs = { '': '— без верификации —', ...Object.fromEntries((S.info?.verification ?? []).map((g) => [g.name, g.name])) };
    const openSeg = new Set();
    const draw = () => {
      const addType = h('select', {}, (SEG_BY_DISC[k.discipline] ?? Object.keys(SEG_TYPES)).map((t) => h('option', { value: t }, SEG_TYPES[t])));
      fill(box, 
        h('div', { class: 'card' }, h('h2', {}, 'Категория'),
          h('div', { class: 'row' }, field('Название', inp(k, 'name', { style: 'width:420px' }, () => ctx.render())),
            field('Дисциплина', h('input', { value: DISC[k.discipline], disabled: true })),
            field('Разряд', sel(k, 'level', Object.fromEntries(C.rules.levels.map((l) => [l.code, l.name])))),
            field('Годы рождения', inp(k, 'birthYears', { style: 'width:110px' })))),
        h('div', { class: 'card' }, h('h2', {}, 'Сегменты'),
          h('div', { style: 'overflow-x:auto' }, h('table', { class: 't' }, h('tr', {}, ['Кратко', 'Название', 'Тип', 'Время, с', '2-я пол., с', 'Коэфф.', 'Верификация', 'День', 'Начало', 'Разминка, мин', 'Макс. в группе', ''].map((t) => h('th', {}, t))),
            k.segments.map((s, i) => [
              h('tr', { class: openSeg.has(s.id) ? 'changed' : '' },
                h('td', {}, inp(s, 'short', { style: 'width:50px' })), h('td', {}, inp(s, 'name', { style: 'width:190px' })), h('td', {}, SEG_TYPES[s.type]),
                h('td', {}, inp(s, 'time', { type: 'number', class: 'num' })), h('td', {}, inp(s, 'time2ndHalf', { type: 'number', class: 'num' })),
                h('td', {}, inp(s, 'factor', { type: 'number', step: '0.01', class: 'num' })),
                h('td', {}, sel(s, 'verification', s.verification && !verifs[s.verification] ? { ...verifs, [s.verification]: s.verification } : verifs)),
                h('td', {}, inp(s, 'date', { type: 'date', min: C.comp.dateFrom, max: C.comp.dateTo })), h('td', {}, inp(s, 'start', { type: 'time' })),
                h('td', {}, inp(s.timing, 'warmup', { type: 'number', step: '0.5', class: 'num' })), h('td', {}, inp(s.timing, 'maxGroup', { type: 'number', class: 'num' })),
                h('td', {}, h('button', { class: 'btn', onclick: () => { openSeg.has(s.id) ? openSeg.delete(s.id) : openSeg.add(s.id); draw(); } }, openSeg.has(s.id) ? 'Скрыть' : 'Подробнее'),
                  h('button', { class: 'x', title: 'Удалить сегмент', onclick: () => { if (confirm(`Удалить сегмент «${s.name}»?`)) { k.segments.splice(i, 1); dirty(); draw(); } } }, '✕'))),
            ]))),
          k.segments.filter((s) => openSeg.has(s.id)).map((s) => h('div', { class: 'segdetails' }, h('h3', {}, `${s.short}: ${s.name} — подробно`), segDetails(s))),
          h('div', { class: 'row', style: 'margin-top:8px' }, addType, h('button', { class: 'btn', onclick: async () => { try { await act('segment', { categoryId: k.id, type: addType.value }); ctx.render(); } catch (e) { toast(e.message, true); } } }, '+ Добавить сегмент'))),
        h('div', { class: 'card' }, h('button', { class: 'btn danger', onclick: () => {
          if (!confirm(`Удалить категорию «${k.name}» вместе с участниками?`)) return;
          C.comp.categories.splice(C.comp.categories.indexOf(k), 1); C.catId = null; dirty(); ctx.render();
        } }, 'Удалить категорию')));
    };
    draw();
    return box;
  }

  function segDetails(s) {
    const box = h('div', { class: 'grid2' });
    const draw = () => {
      const t = s.timing;
      fill(box, 
        h('div', {},
          h('h3', {}, 'Компоненты'), h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Название'), h('th', {}, 'Код'), h('th', {}, 'Коэфф.'), h('th', {})),
            s.components.map((c, i) => h('tr', {}, h('td', {}, inp(c, 'name', { style: 'width:200px' })), h('td', {}, inp(c, 'short', { style: 'width:50px' })),
              h('td', {}, inp(c, 'factor', { type: 'number', step: '0.01', class: 'num' })), h('td', {}, h('button', { class: 'x', onclick: () => { s.components.splice(i, 1); dirty(); draw(); } }, '✕'))))),
          h('button', { class: 'btn', onclick: () => { s.components.push({ name: '', short: '', factor: 1 }); dirty(); draw(); } }, '+ компонент'),
          h('h3', {}, 'Снижения'), h('table', { class: 't fit' }, h('tr', {}, h('th', {}, 'Название'), h('th', {}, 'Коэфф.'), h('th', {})),
            s.deductions.map((d, i) => h('tr', {}, h('td', {}, inp(d, 'name', { style: 'width:260px' })), h('td', {}, inp(d, 'factor', { type: 'number', step: '0.5', class: 'num' })),
              h('td', {}, h('button', { class: 'x', onclick: () => { s.deductions.splice(i, 1); dirty(); draw(); } }, '✕'))))),
          h('button', { class: 'btn', onclick: () => { s.deductions.push({ name: '', factor: 1 }); dirty(); draw(); } }, '+ снижение'),
          s.type === 'PD' ? h('div', { style: 'margin-top:8px' }, field('Паттерн-танец', inp(s, 'dance', { style: 'width:260px', placeholder: 'например, Вальс Вилли' }))) : null),
        h('div', {},
          h('h3', {}, 'Расчёт времени'),
          h('div', { class: 'row' },
            field('Представление, с', inp(t, 'intro', { type: 'number', class: 'num' })), field('Выход на старт, с', inp(t, 'between', { type: 'number', class: 'num' })),
            field('Оценки, с', inp(t, 'judging', { type: 'number', class: 'num' })), field('Оценки посл. в группе, с', inp(t, 'judgingLast', { type: 'number', class: 'num' }))),
          h('div', { class: 'row', style: 'margin-top:8px' },
            field('Подготовка льда, мин', h('input', { type: 'number', class: 'num', value: t.resurface / 60, onchange: (e) => { t.resurface = Number(e.target.value) * 60; dirty(); } })),
            field('Подготовка льда после групп', h('input', { style: 'width:110px', placeholder: '2, 4', value: t.resurfaceAfter.join(', '), onchange: (e) => { t.resurfaceAfter = e.target.value.split(/[,; ]+/).map(Number).filter((n) => n > 0); dirty(); } })),
            field('Награждение, мин', h('input', { type: 'number', class: 'num', value: t.victory / 60, onchange: (e) => { t.victory = Number(e.target.value) * 60; dirty(); } }))),
          h('h3', {}, 'Судейская бригада'), officialsCard('', s.panel, null)));
    };
    draw();
    return box;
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
          h('tr', {}, ['№', n === 0 ? 'Команда' : 'Фамилия', n === 0 ? '' : 'Имя', 'Дата рожд.', 'Разряд', n === 2 ? 'Партнёр: фамилия, имя, дата рожд.' : null, 'Клуб, город', 'Регион', 'Тренер', 'Статус', ''].filter((x) => x !== null).map((t) => h('th', {}, t))),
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
      Object.assign(e.athletes[i], { lastName: p.lastName, firstName: p.firstName, birthDate: p.birthDate ?? '', rank: p.rank ?? '', personId: p.id });
      if (i === 0) { e.club = p.club ?? e.club; e.region = p.region ?? e.region; e.coach = p.coach ?? e.coach; }
      return true;
    };
    const box = h('div', { style: 'margin-top:12px' });
    const draw = () => {
      const person = (i) => h('div', { class: 'row', style: 'margin-bottom:6px' },
        field(n === 2 ? (i ? 'Партнёр' : 'Партнёрша') : 'Фамилия (можно выбрать из справочника)', h('input', { list: 'athletes', style: 'width:300px', value: e.athletes[i].lastName,
          onchange: (ev) => { if (!fromMaster(i, ev.target.value)) e.athletes[i].lastName = ev.target.value; draw(); } })),
        field('Имя', h('input', { style: 'width:120px', value: e.athletes[i].firstName, oninput: (ev) => (e.athletes[i].firstName = ev.target.value) })),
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
              e.athletes = e.athletes.map((a) => ({ ...a, lastName: a.lastName.trim(), firstName: a.firstName.trim(), birthDate: a.birthDate || undefined, rank: a.rank || undefined }));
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
      m.persons.push({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: 'athlete', lastName: a.lastName, firstName: a.firstName, gender: cat()?.gender === 'M' ? 'M' : 'F', birthDate: a.birthDate, rank: a.rank, club: e.club || undefined, region: e.region || undefined, coach: e.coach || undefined });
      changed = true;
    }
    if (e.club && !m.clubs.some((c) => c.name.toUpperCase() === e.club.toUpperCase())) { m.clubs.push({ id: 'c' + Date.now().toString(36), name: e.club, region: e.region || undefined }); changed = true; }
    if (changed) await api('PUT', 'master', m);
  }

  function printEntries() {
    const cats = C.comp.categories;
    printDoc('Списки участников', cats.map((k) => h('div', { class: 'print-block' }, h('h2', {}, k.name),
      h('table', { class: 't' }, h('tr', {}, h('th', {}, '№'), h('th', {}, 'Участник'), h('th', {}, 'Год рожд.'), h('th', {}, 'Разряд'), h('th', {}, 'Клуб, город'), h('th', {}, 'Регион'), h('th', {}, 'Тренер')),
        k.entries.filter((e) => e.status === 'active').map((e) => h('tr', {}, h('td', {}, e.num), h('td', {}, entryName(e)),
          h('td', {}, e.athletes.map((a) => a.birthDate?.slice(0, 4) ?? '').join(' / ')), h('td', {}, e.athletes.map((a) => a.rank ?? '').filter(Boolean).join(' / ')),
          h('td', {}, e.club), h('td', {}, e.region), h('td', {}, e.coach)))))));
  }

  // ---------- Жеребьёвка и разминки ----------
  async function tabDraw(body) {
    const left = h('div', { class: 'list', id: 'seglist' }, C.comp.categories.flatMap((k) => k.segments.map((s) => h('div', { class: s.id === C.segId ? 'active' : '', onclick: () => { C.catId = k.id; C.segId = s.id; save('ccat', k.id); save('cseg', s.id); ctx.render(); } },
      `${k.name}`, h('small', {}, `${s.short} · ${s.draw ? 'жеребьёвка проведена' : 'нет жеребьёвки'}`)))));
    const right = h('div');
    body.append(h('div', { class: 'cols' }, h('div', {}, left, h('button', { class: 'btn', style: 'margin-top:8px;width:100%', onclick: printAllStartLists }, 'Печать: все стартовые листы')), right));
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
        field('Способ', (() => { const x = h('select', { id: 'draw-method', onchange: () => { o.method = x.value; } }, Object.entries(DRAW).filter(([v]) => v !== 'manual').map(([v, t]) => h('option', { value: v }, t))); x.value = o.method; return x; })()),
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
    let gi = 0, left2 = s.draw.groups[0] ?? 0;
    const groupOf = order.map(() => { while (left2 === 0 && gi < s.draw.groups.length - 1) left2 = s.draw.groups[++gi]; left2--; return gi + 1; });
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; s.draw.method = 'manual'; dirty(); ctx.render(); };
    const groupsInput = h('input', { style: 'width:160px', value: s.draw.groups.join('+'), onchange: (e) => { s.draw.groups = e.target.value.split(/[+, ]+/).map(Number).filter((n) => n > 0); dirty(); ctx.render(); } });
    const autoGroups = () => {
      const n = order.length, max = s.timing.maxGroup, g = Math.ceil(n / Math.max(1, max)), base = Math.floor(n / g), rem = n % g;
      s.draw.groups = Array.from({ length: g }, (_, i) => base + (i >= g - rem ? 1 : 0)); dirty(); ctx.render();
    };
    right.append(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('div', {}, h('h2', {}, 'Стартовый порядок и группы разминки'), h('p', { class: 'hint' }, `${DRAW[s.draw.method]}${s.draw.letter ? `, буква «${s.draw.letter}»` : ''}. Стрелками можно поменять порядок вручную.`)),
        h('div', { class: 'row' }, field('Группы разминки', groupsInput), h('button', { class: 'btn', onclick: autoGroups }, 'По правилам (табл. 5)'),
          h('button', { class: 'btn', onclick: () => printStartList(k, s, sched) }, 'Печать стартового листа'))),
      sched.warnings.length ? h('div', {}, sched.warnings.map((w) => h('p', { class: 'violation' }, w))) : null,
      h('table', { class: 't' }, h('tr', {}, ['Ст. №', 'Группа', 'Участник', 'Клуб, город', 'Регион', 'Время', ''].map((t) => h('th', {}, t))),
        order.map((id, i) => { const e = byId.get(id); return h('tr', { class: groupOf[i] % 2 ? '' : 'alt' },
          h('td', { class: 'n' }, i + 1), h('td', { class: 'n' }, groupOf[i]), h('td', {}, e ? entryName(e) : '?'), h('td', {}, e?.club ?? ''), h('td', {}, e?.region ?? ''),
          h('td', {}, times.has(id) ? hhmm(times.get(id)) : ''),
          h('td', {}, h('button', { class: 'x', title: 'Выше', onclick: () => move(i, -1) }, '↑'), h('button', { class: 'x', title: 'Ниже', onclick: () => move(i, 1) }, '↓'))); }))));
  }

  function startListTable(k, s, sched, withTimes = true) {
    const byId = new Map(k.entries.map((e) => [e.id, e]));
    return h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Ст. №'), h('th', {}, 'Участник'), h('th', {}, 'Клуб, город'), h('th', {}, 'Регион'), withTimes ? h('th', {}, 'Время') : null),
      sched.groups.map((g) => [
        h('tr', { class: 'group' }, h('td', { colspan: withTimes ? 5 : 4 }, `Разминка ${g.n}: ${hhmm(g.warmupStart)}–${hhmm(g.warmupEnd)}`)),
        g.skaters.map((x) => { const e = byId.get(x.entryId); return h('tr', {}, h('td', {}, x.num), h('td', {}, x.name), h('td', {}, e?.club ?? ''), h('td', {}, e?.region ?? ''), withTimes ? h('td', {}, hhmm(x.start)) : null); }),
        g.resurface ? h('tr', { class: 'group' }, h('td', { colspan: withTimes ? 5 : 4 }, `Подготовка льда ${hhmm(g.resurface.start)}–${hhmm(g.resurface.end)}`)) : null,
      ]));
  }
  function printStartList(k, s, sched) {
    printDoc(`Стартовый лист: ${k.name}, ${s.name}`, h('p', {}, `${dateRu(s.date)} ${s.start ?? ''}`), startListTable(k, s, sched));
  }
  async function printAllStartLists() {
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    printDoc('Стартовые листы', C.comp.categories.flatMap((k) => k.segments.filter((s) => s.draw).map((s) => h('div', { class: 'print-block' },
      h('h2', {}, `${k.name} — ${s.name}`), h('p', {}, `${dateRu(s.date)} ${s.start ?? ''}`), startListTable(k, s, sch.segments[s.id])))));
  }

  // ---------- Расписание ----------
  async function tabSchedule(body) {
    const sch = await api('GET', `competition/${C.comp.id}/schedule`);
    const segById = new Map(C.comp.categories.flatMap((k) => k.segments.map((s) => [s.id, { k, s }])));
    const dates = [];
    for (let d = new Date(C.comp.dateFrom); d <= new Date(C.comp.dateTo || C.comp.dateFrom) && dates.length < 31; d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
    body.append(h('div', { class: 'card noprint' }, h('p', { class: 'hint', style: 'margin:0' },
      'Укажите для каждого сегмента день и время начала (или нажмите «Подряд»). Время выступлений считается по жеребьёвке: разминка, выход на старт, программа, оценки, подготовка льда. Параметры — в «Категории и сегменты» → «Подробнее».'),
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
        h('table', { class: 't' }, h('tr', {}, ['Начало', 'Конец', 'Категория', 'Сегмент', 'Участн.', 'Разминок', 'День', 'Время начала'].map((t) => h('th', {}, t))),
          day.items.map((it) => { const { s } = segById.get(it.segmentId); return h('tr', {},
            h('td', {}, hhmm(it.start)), h('td', {}, hhmm(it.end)), h('td', {}, it.category), h('td', {}, it.short), h('td', { class: 'n' }, it.entries), h('td', { class: 'n' }, it.groups),
            h('td', {}, sel(s, 'date', { '': '—', ...Object.fromEntries(dates.map((d) => [d, dateRu(d)])) }, () => ctx.render())),
            h('td', {}, inp(s, 'start', { type: 'time' }, async () => { await flush(); ctx.render(); }))); }))));
    }
  }

  function printSchedule(sch, withNames) {
    const segById = new Map(C.comp.categories.flatMap((k) => k.segments.map((s) => [s.id, { k, s }])));
    printDoc(withNames ? 'Расписание и стартовый порядок' : 'Расписание соревнований', sch.days.filter((d) => d.date).map((day) => h('div', { class: 'print-block' },
      h('h2', {}, `${dateRu(day.date)}, ${new Date(day.date).toLocaleDateString('ru', { weekday: 'long' })}`),
      withNames ? day.items.map((it) => { const { k, s } = segById.get(it.segmentId); return h('div', {}, h('h3', {}, `${hhmm(it.start)}–${hhmm(it.end)} ${it.category}, ${it.segment}`), startListTable(k, s, sch.segments[s.id])); })
        : h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Время'), h('th', {}, 'Категория'), h('th', {}, 'Сегмент'), h('th', {}, 'Участников'), h('th', {}, 'Разминки')),
          day.items.map((it) => h('tr', {}, h('td', {}, `${hhmm(it.start)}–${hhmm(it.end)}`), h('td', {}, it.category), h('td', {}, it.segment), h('td', {}, it.entries),
            h('td', {}, sch.segments[it.segmentId].groups.map((g) => `${g.n}: ${hhmm(g.warmupStart)}`).join(', '))))))));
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
            h('td', {}, h('button', { class: 'x', onclick: () => { m.persons.splice(m.persons.indexOf(p), 1); draw(); } }, '✕')))))),
        h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { m.persons.unshift({ id: 'p' + Date.now().toString(36), kind: tab, lastName: '', firstName: '', gender: 'F' }); q = ''; draw(); } }, '+ Добавить'));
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
