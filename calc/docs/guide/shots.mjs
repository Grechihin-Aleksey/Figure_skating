// Скриншоты окон калка для инструкции. Ничего не сохраняет в сезон.
//   node docs/guide/shots.mjs <PDF шкалы одиночного/парного> <папка турнира ISUCalcFS>
// Playwright: npm i -D playwright, или путь к нему в PLAYWRIGHT_MODULE
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
// Соревнования для скриншотов — во временной папке, с вымышленными участниками
process.env.CALC_NO_UPDATE_CHECK = '1';
process.env.CALC_DATA = mkdtempSync(join(tmpdir(), 'calc-guide-'));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const { startServer } = await import('../../src/server/server.ts');

const [sovPdf, isuDir] = process.argv.slice(2);
const out = (n) => join(import.meta.dirname, 'shots', n + '.png');
const url = await startServer(0);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'ru-RU' });
p.on('pageerror', (e) => { console.error('Ошибка страницы:', e.message); process.exitCode = 1; });
const go = async (page) => { await p.evaluate((pg) => localStorage.setItem('calc.page', JSON.stringify(pg)), page); await p.reload(); await p.waitForSelector('#season option', { state: 'attached' }); await p.waitForTimeout(300); };

// 1. Подсчёт: пример выступления 1 юн.
await p.goto(url);
const ex = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'examples', '1jun-fs.json'), 'utf8'));
const perf = { name: 'Иванова Анна — пример', discipline: 'singles', segmentType: 'FS', verification: ex.verification, judges: 3,
  elements: ex.elements.map((e) => ({ code: e.code, judges: e.judges, secondHalf: !!e.secondHalf })),
  components: [{ name: 'Мастерство катания', factor: 2.2, marks: [3.25, 3.5, 3] }], deductions: ex.deductions };
await p.evaluate((v) => localStorage.setItem('calc.perf', JSON.stringify(v)), perf);
await go('score');
await p.screenshot({ path: out('10-score-input') });
await p.click('text=Посчитать'); await p.waitForSelector('.protocol');
await (await p.$('.protocol')).screenshot({ path: out('11-score-protocol') });

// 2. Элементы
await p.evaluate(() => localStorage.setItem('calc.elements', JSON.stringify({ disc: 'singles', source: 'all', q: '3Lz', cat: '' })));
await go('elements');
await p.screenshot({ path: out('20-elements') });
await p.click('text=Парное катание'); await p.fill('input[placeholder*="3Lz"]', ''); await p.selectOption('label:has-text("Тип") select', 'death_spiral');
await p.screenshot({ path: out('21-elements-pairs') });
await p.click('text=Одиночное катание');
await p.fill('input[placeholder*="3Lz"]', 'USp');
await p.click('summary:has-text("Добавить свой элемент")');
await p.fill('details input.code', 'USpYF'); await p.fill('details input >> nth=1', 'Вращение стоя (юный фигурист)');
await p.selectOption('details select', 'spin'); await p.fill('details input.num >> nth=0', '0.80');
await p.screenshot({ path: out('22-elements-add') });
await p.click('details button:has-text("Добавить")'); await p.waitForTimeout(200);
await p.screenshot({ path: out('23-elements-added') });

// 3. Верификация
await p.evaluate(() => localStorage.setItem('calc.verif', JSON.stringify({ file: '1_jun.json', disc: 'singles', detailed: true })));
await go('verification');
await p.screenshot({ path: out('30-verification') });
await p.locator('.rule:has(.badge:text("Обороты прыжков"))').scrollIntoViewIfNeeded();
await (await p.$('.rule:has(.badge:text("Обороты прыжков"))')).screenshot({ path: out('31-verification-rule') });

// 4. Сезоны: загрузка PDF
await go('seasons');
await p.screenshot({ path: out('40-seasons') });
if (sovPdf) {
  await p.setInputFiles('.drop input', sovPdf);
  await p.waitForSelector('text=Шаг 2', { timeout: 60000 });
  await p.waitForTimeout(3000);
  await p.evaluate(() => document.querySelector('.drop')?.scrollIntoView());
  await p.screenshot({ path: out('41-seasons-pdf') });
}

// 5. Сверка
if (isuDir) {
  await go('recalc');
  // считаем по настоящей папке, а в поле потом показываем путь в виде Windows
  await p.evaluate((d) => localStorage.setItem('calc.recalc', JSON.stringify({ dir: d })), isuDir);
  await p.reload(); await p.waitForSelector('input[placeholder*="ISUCalcFS"]');
  await p.click('text=Пересчитать и сравнить'); await p.waitForSelector('text=Совпало', { timeout: 60000 });
  await p.fill('input[placeholder*="ISUCalcFS"]', 'C:\\ISUCalcFS\\NO122026');
  await p.screenshot({ path: out('50-recalc') });
}
// 6. Соревнование (вымышленные участники)
const api = async (m, path, body) => { const r = await fetch(url + 'api/' + path, { method: m, body: body && JSON.stringify(body) }); const v = await r.json(); if (!r.ok) throw new Error(v.error); return v; };
const comp = await api('POST', 'competitions', { name: 'Кубок города (пример)', dateFrom: '2027-02-13', dateTo: '2027-02-14', place: 'Нижний Новгород' });
let r = await api('POST', `competition/${comp.id}/category`, { discipline: 'singles', level: '2', gender: 'F', ageGroup: 'мальчики, девочки' });
const k2 = r.categoryId;
r = await api('POST', `competition/${comp.id}/category`, { discipline: 'singles', level: '6', gender: 'F', ageGroup: 'мальчики, девочки', birthYears: '2017-2018' });
const k6 = r.categoryId;
const FN = ['Анна', 'Мария', 'Ева', 'Софья', 'Алиса', 'Вера', 'Дарья', 'Ника', 'Полина', 'Таисия', 'Ольга', 'Арина', 'Ксения'];
const LN = ['Пример', 'Образцова', 'Тестова', 'Учебная', 'Новикова', 'Звёздная', 'Ледовая', 'Снежная', 'Зимина', 'Морозова', 'Вьюгина', 'Метелица', 'Инеева'];
const CL = ['СШ «Пример», Н. Новгород', 'СШ «Лёд», Дзержинск', 'ФОК «Звезда», Бор'];
for (let i = 0; i < 13; i++) await api('POST', `competition/${comp.id}/entry`, { categoryId: k6, entry: { athletes: [{ lastName: LN[i], firstName: FN[i], birthDate: `201${7 + (i % 2)}-0${1 + (i % 9)}-15`, rank: '3 юн' }], club: CL[i % 3], region: 'ННО', coach: 'Тренер А.А.' } });
for (let i = 0; i < 7; i++) await api('POST', `competition/${comp.id}/entry`, { categoryId: k2, entry: { athletes: [{ lastName: LN[12 - i], firstName: FN[i + 3], birthDate: '2014-05-10', rank: '3 сп' }], club: CL[(i + 1) % 3], region: 'ННО', coach: 'Тренер Б.Б.' } });
let c = (await api('GET', `competition/${comp.id}`));
const seg6 = c.categories.find((k) => k.id === k6).segments[0];
await api('POST', `competition/${comp.id}/draw`, { categoryId: k6, segmentId: seg6.id, method: 'random' });
for (const s of c.categories.find((k) => k.id === k2).segments) await api('POST', `competition/${comp.id}/draw`, { categoryId: k2, segmentId: s.id, method: 'alpha', letter: 'М' });
c = (await api('GET', `competition/${comp.id}`));
const segs = c.categories.flatMap((k) => k.segments);
segs.forEach((s, i) => { s.date = i < 2 ? '2027-02-13' : '2027-02-14'; s.start = i === 0 ? '10:00' : i === 2 ? '10:00' : '11:30'; });
segs[0].timing.resurfaceAfter = [1];
await api('PUT', `competition/${comp.id}`, c);
await api('POST', `competition/${comp.id}/arrange`, { date: '2027-02-13', first: '10:00', gap: 900 });
const setLs = (o) => p.evaluate((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem('calc.' + k, JSON.stringify(v)); }, o);
await setLs({ comp: null }); await go('comp');
await p.screenshot({ path: out('60-comp-list') });
await setLs({ comp: comp.id, ctab: 'cats', ccat: null }); await go('comp');
await p.selectOption('.card:has-text("Новая категория") select >> nth=1', '6');
await p.fill('input[placeholder="2016-2017 гр или 10-12 лет"]', '2019-2020 гр');
await p.screenshot({ path: out('61-category-new') });
const segK2 = c.categories.find((k) => k.id === k2).segments[0].id;
await setLs({ ccat: k2, cseg: segK2, segtab: 'setup' }); await go('comp');
await p.locator('.segwin').scrollIntoViewIfNeeded();
await p.screenshot({ path: out('62-category-segments'), fullPage: true });
await setLs({ segtab: 'judges' }); await go('comp');
await (await p.$('.segwin')).screenshot({ path: out('62b-segment-judges') });
await setLs({ segtab: 'params' }); await go('comp');
await (await p.$('.segwin')).screenshot({ path: out('62c-segment-params') });
await setLs({ ctab: 'entries', ccat: k6 }); await go('comp');
await p.screenshot({ path: out('63-entries') });
await p.click('table.t button:has-text("Карточка") >> nth=0'); await p.waitForSelector('.modal');
await p.fill('.modal label:has-text("Тренер") input', 'Тренер А.А.'); await p.fill('.modal label:has-text("Музыка ПП") input', 'П. Чайковский, «Щелкунчик»');
await (await p.$('.modal .box')).screenshot({ path: out('63b-person') });
await p.click('.modal .tabs >> text=Планируемая программа'); await p.fill('.modal textarea >> nth=1', '1A\n2S+2T\n2Lo\nCSSp2\nStSq1\n2F\nCCoSp2');
await p.click('.modal h3 >> nth=0');
await (await p.$('.modal .box')).screenshot({ path: out('63c-person-planned') });
await p.click('.modal button:has-text("Отмена")');
await setLs({ ctab: 'draw', ccat: k6, cseg: seg6.id }); await go('comp'); await p.waitForTimeout(300);
await p.screenshot({ path: out('64-draw') });
// объединённая разминка: та же категория разряда, другой возраст
{
  r = await api('POST', `competition/${comp.id}/category`, { discipline: 'singles', level: '6', gender: 'F', ageGroup: 'мальчики, девочки', birthYears: '2019-2020' });
  const k6b = r.categoryId;
  for (let i = 0; i < 4; i++) await api('POST', `competition/${comp.id}/entry`, { categoryId: k6b, entry: { athletes: [{ lastName: LN[(i + 5) % 13], firstName: FN[(i + 7) % 13], birthDate: `2019-1${i % 3}-0${i + 1}`, rank: '' }], club: CL[i % 3], region: 'ННО', coach: 'Тренер В.В.' } });
  c = await api('GET', `competition/${comp.id}`);
  const sb = c.categories.find((k) => k.id === k6b).segments[0];
  await api('POST', `competition/${comp.id}/draw`, { categoryId: k6b, segmentId: sb.id, method: 'random' });
  c = await api('GET', `competition/${comp.id}`);
  c.flights = [{ id: 'fl1', name: '3 юношеский разряд, девочки', parts: [{ categoryId: k6, segmentId: seg6.id }, { categoryId: k6b, segmentId: sb.id }] }];
  await api('PUT', `competition/${comp.id}`, c);
  await setLs({ ctab: 'draw', ccat: k6, cseg: seg6.id }); await go('comp'); await p.waitForTimeout(300);
  await p.click('#seglist .flight'); await p.waitForTimeout(500);
  await p.screenshot({ path: out('64b-flight') });
  await p.evaluate(() => { window.print = () => {}; });
  await p.click('button:has-text("Печать стартового протокола")'); await p.waitForSelector('#print-bar'); await p.waitForTimeout(500);
  await p.screenshot({ path: out('64c-start-protocol') });
  await p.click('#print-bar button:has-text("Закрыть")');
}
await setLs({ ctab: 'timing' }); await go('comp'); await p.waitForTimeout(300);
await p.screenshot({ path: out('65a-timing') });
await setLs({ ctab: 'schedule' }); await go('comp'); await p.waitForTimeout(300);
await p.screenshot({ path: out('65-schedule') });
// 7. Оценки и результаты (вымышленные оценки)
{
  c = await api('GET', `competition/${comp.id}`);
  const kk = c.categories.find((k) => k.id === k2), sp = kk.segments[0];
  const n = 5, base = ['1A', '2Lz+2T', 'LSp2', 'StSq2', 'CCoSp2'];
  for (const [i, eid] of sp.draw.order.entries()) {
    const els = base.map((code, j) => ({ code: i === 3 && j === 1 ? '2Lz<+2T' : code, judges: Array.from({ length: n }, (_, q) => ((i * 7 + j * 3 + q) % 5) - 2 + (i % 3 === 0 ? 1 : 0)).map((g) => Math.max(-5, Math.min(5, g))), secondHalf: false, info: i === 3 && j === 1 ? 'F' : '' }));
    const perf = { status: i === 6 ? 'dns' : 'ok', judges: n, elements: els, components: sp.components.map((_, ci) => Array.from({ length: n }, (_, q) => 4 + ((i * 5 + ci + q) % 7) * 0.25 + (i % 4) * 0.25)), deductions: sp.deductions.map((d) => (d.name === 'Падения' && i === 3 ? 1 : 0)) };
    await api('POST', `competition/${comp.id}/score`, { categoryId: k2, segmentId: sp.id, entryId: eid, performance: perf });
  }
  await setLs({ ctab: 'score', ccat: k2, cseg: sp.id }); await go('comp'); await p.waitForTimeout(300);
  await p.click('#score-list tr >> nth=4 >> button'); await p.waitForSelector('#score-form'); await p.waitForTimeout(600);
  await p.screenshot({ path: out('67-score-list') });
  await (await p.$('#score-form')).screenshot({ path: out('67b-score-form') });
  await setLs({ ctab: 'results', ccat: k2 }); await go('comp'); await p.waitForTimeout(800);
  await p.screenshot({ path: out('68-results') });
  await p.click('button:has-text("Печать всех протоколов категории")'); await p.waitForSelector('#print-bar'); await p.waitForTimeout(500);
  await p.screenshot({ path: out('69-print-preview') });
  await p.click('#print-bar button:has-text("Закрыть")');
}
await setLs({ comp: null }); await go('comp');
await (await p.$('.card:has-text("Перенести турнир")')).screenshot({ path: out('66-import') });
await setLs({ rtab: 'presets', rdisc: 'singles', rlvl: '4' }); await go('rules');
await p.screenshot({ path: out('70-rules') });

await b.close();
console.log('Готово');
process.exit();
