import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitGroups, byResultsOrder, alphaOrder, seededRng, makeDraw, checkGroups } from '../src/competition/draw.ts';
import { scheduleSegment, competitionDays, hhmm } from '../src/competition/schedule.ts';
import { loadRules, rulesVersionFor, createRulesVersion, listRules, categoryName, RULES_DIR } from '../src/competition/rules.ts';
import { newCompetition, addCategory, addEntry, addSegment, drawSegment } from '../src/competition/service.ts';
import { fixLookalikes, type Entry } from '../src/competition/model.ts';
import { importIsuCalcFs } from '../src/competition/import-isucalcfs.ts';

const ent = (id: string, last = id): Entry => ({ id, num: 0, status: 'active', athletes: [{ lastName: last, firstName: 'А' }], club: '', region: '', coach: '' });

test('группы разминки по таблицам 4 и 5 правил', () => {
  // Таблица 5, одиночное (макс. 6)
  assert.deepEqual(splitGroups(6, 6), [6]);
  assert.deepEqual(splitGroups(7, 6), [3, 4]);
  assert.deepEqual(splitGroups(13, 6), [4, 4, 5]);
  assert.deepEqual(splitGroups(19, 6), [4, 5, 5, 5]);
  // Таблица 5, парное (макс. 4)
  assert.deepEqual(splitGroups(5, 4), [2, 3]);
  assert.deepEqual(splitGroups(9, 4), [3, 3, 3]);
  assert.deepEqual(splitGroups(17, 4), [3, 3, 3, 4, 4]);
  // Таблица 5, танцы РТ/ПТ (макс. 5)
  assert.deepEqual(splitGroups(11, 5), [3, 4, 4]);
  // Таблица 4 (ПП по результатам КП): минимум две группы
  assert.deepEqual(splitGroups(2, 6, 2), [1, 1]);
  assert.deepEqual(splitGroups(6, 6, 2), [3, 3]);
  assert.deepEqual(splitGroups(36, 5, 2), [4, 4, 4, 4, 5, 5, 5, 5]);
  assert.deepEqual(checkGroups([8, 1], 9, 6).length, 1);
});

test('п. 12.2: по результатам — худшие места первыми, поделившие место в одной группе', () => {
  const es = Array.from({ length: 6 }, (_, i) => ent('e' + (i + 1)));
  const res = { e1: { points: 50, place: 1 }, e2: { points: 40, place: 2 }, e3: { points: 30, place: 3 }, e4: { points: 30, place: 3 }, e5: { points: 20, place: 5 }, e6: { points: 10, place: 6 } };
  const { order } = byResultsOrder(es, res, 6, seededRng(7));
  const ids = order.map((e) => e.id);
  // группы 3+3: худшая (e6,e5,+одна из 3-х мест) — но e3 и e4 делят место, поэтому обе уходят во вторую группу
  assert.deepEqual(new Set(ids.slice(0, 2)), new Set(['e6', 'e5']));
  assert.deepEqual(new Set(ids.slice(2)), new Set(['e1', 'e2', 'e3', 'e4']));
});

test('п. 12.1: по алфавиту с вытянутой буквы, по кругу', () => {
  const es = ['Яковлева', 'Абрамова', 'Иванова', 'Петрова', 'Козлова'].map((n) => ent(n, n));
  assert.deepEqual(alphaOrder(es, 'К').map((e) => e.id), ['Козлова', 'Петрова', 'Яковлева', 'Абрамова', 'Иванова']);
});

test('редакции правил: выбор по дате и новая редакция', () => {
  assert.equal(rulesVersionFor('2026-12-07'), '2024-10-31');
  const dir = mkdtempSync(join(tmpdir(), 'rules-'));
  cpSync(RULES_DIR, dir, { recursive: true });
  createRulesVersion('2024-10-31', '2027-01-01', 'ЕВСК 2027', dir);
  assert.deepEqual(listRules(dir).map((r) => r.valid_from), ['2024-10-31', '2027-01-01']);
  assert.equal(rulesVersionFor('2026-12-31', dir), '2024-10-31');
  assert.equal(rulesVersionFor('2027-01-01', dir), '2027-01-01');
  assert.throws(() => createRulesVersion('2024-10-31', '2027-01-01', '', dir));
});

test('категория по шаблону ФФККР: сегменты, разминка, название', () => {
  const r = loadRules('2024-10-31');
  assert.equal(categoryName(r, { discipline: 'singles', level: '6', gender: 'F', ageGroup: 'мальчики, девочки', birthYears: '2016-2017' }), '3-й юношеский разряд, девочки 2016-2017 гр');
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-12-07' }, '2026-27');
  const k = addCategory(c, { discipline: 'singles', level: '6', gender: 'F' });
  assert.deepEqual(k.segments.map((s) => [s.short, s.time, s.timing.warmup, s.timing.maxGroup]), [['ПП', 120, 5, 8]]);
  const d = addCategory(c, { discipline: 'ice_dance', level: '2', gender: 'T' });
  assert.deepEqual(d.segments.map((s) => s.short), ['1ОТ', '2ОТ', 'ПТ']);
  assert.equal(d.segments[0].factor, 0.75);
  const kms = addCategory(c, { discipline: 'singles', level: 'J', gender: 'M' });
  assert.deepEqual(kms.segments.map((s) => s.short), ['КП', 'ПП']);
  addSegment(c, kms.id, 'EL');
  assert.equal(kms.segments.at(-1)!.type, 'EL');
});

test('жеребьёвка и время выступлений', () => {
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-12-07' }, '2026-27');
  const k = addCategory(c, { discipline: 'singles', level: '6', gender: 'F' });
  for (let i = 0; i < 11; i++) addEntry(c, k.id, { athletes: [{ lastName: 'Ф' + i, firstName: 'И' }] });
  const s = k.segments[0];
  drawSegment(c, k.id, s.id, { method: 'random', rng: seededRng(1) });
  assert.equal(s.draw!.order.length, 11);
  assert.deepEqual(s.draw!.groups, [5, 6]);
  s.start = '10:00';
  s.timing = { ...s.timing, intro: 0, between: 20, judging: 30, judgingLast: 60, resurfaceAfter: [1], resurface: 600, victory: 0 };
  const sch = scheduleSegment(k, s);
  // разминка 5 мин; участник: 20 + 120 + 30 = 170 с; последний в группе +60
  assert.equal(hhmm(sch.groups[0].skaters[0].start), '10:05');
  assert.equal(sch.groups[0].skaters[1].start - sch.groups[0].skaters[0].start, 170);
  const g1end = 300 + 4 * 170 + 200;
  assert.equal(sch.groups[0].end - sch.start, g1end);
  assert.equal(sch.groups[1].warmupStart - sch.start, g1end + 600);
  s.date = '2026-12-07';
  assert.deepEqual(competitionDays(c)[0].items.length, 1);
  assert.throws(() => drawSegment(c, k.id, s.id, { method: 'by_results' }), /Нет результатов/);
  const r = makeDraw(k, s, { method: 'manual', order: [...s.draw!.order].reverse() });
  assert.equal(r.draw.order[0], s.draw!.order[10]);
});

test('латинские буквы-двойники в названиях из ISUCalcFS', () => {
  assert.equal(fixLookalikes('ЮНЫЙ ФИГУРИCТ, дeвочки'), 'ЮНЫЙ ФИГУРИСТ, девочки');
  assert.equal(fixLookalikes('KMC, юнoши'), 'КМС, юноши');
  assert.equal(fixLookalikes('Judge No.1'), 'Judge No.1');
});

const DB = process.env.ISUCALCFS_DB ?? '/tmp/db/b/NO122026';
test('перенос турнира из ISUCalcFS', { skip: !existsSync(join(DB, 'EVT.DBF')) && 'нет базы ISUCalcFS' }, () => {
  const r = importIsuCalcFs(DB, loadRules('2024-10-31'), '2026-27');
  assert.equal(r.stats.categories, 19);
  assert.equal(r.stats.entries, 264);
  const dance = r.competition.categories.find((k) => k.discipline === 'ice_dance' && k.level === '3')!;
  assert.deepEqual(dance.segments.map((s) => s.short), ['1ОТ', '2ОТ', 'ПТ']);
  assert.ok(dance.segments[0].deductions.some((d) => d.name === 'Падения'));
  assert.ok(r.competition.categories.every((k) => !/[A-Za-z]/.test(k.name)));
  const fs = r.competition.categories.find((k) => k.segments.some((s) => s.draw && s.results))!;
  assert.ok(Object.keys(fs.segments[0].results!).length > 0);
});

test('объединённая разминка: две категории одного разряда в общих разминках, номера свои', async () => {
  const { scheduleFlight, competitionDays, arrangeDay } = await import('../src/competition/schedule.ts');
  const { schedule } = await import('../src/competition/service.ts');
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-11-07' }, '2026-27');
  const a = addCategory(c, { discipline: 'singles', level: '5', gender: 'F', birthYears: '6-8 лет' });
  const b = addCategory(c, { discipline: 'singles', level: '5', gender: 'F', birthYears: '9-12 лет' });
  for (let i = 0; i < 9; i++) addEntry(c, a.id, { athletes: [{ lastName: 'А' + i, firstName: 'Анна' }] });
  for (let i = 0; i < 3; i++) addEntry(c, b.id, { athletes: [{ lastName: 'Б' + i, firstName: 'Вера' }] });
  const sa = a.segments[0], sb = b.segments[0];
  sa.date = '2026-11-07'; sa.start = '14:25';
  c.flights = [{ id: 'f1', name: '2 юношеский разряд', parts: [{ categoryId: a.id, segmentId: sa.id }, { categoryId: b.id, segmentId: sb.id }] }];
  const fs = scheduleFlight(c, c.flights[0]);
  assert.deepEqual(fs.groups.map((g) => g.skaters.length), [6, 6]);
  assert.deepEqual(fs.groups[1].skaters.map((x) => x.num), [7, 8, 9, 1, 2, 3]);
  const sch = schedule(c);
  assert.equal(sch.segments[sb.id].groups.length, 1);
  assert.equal(sch.segments[sb.id].groups[0].n, 2);
  arrangeDay(c, '2026-11-07', '14:25', 900);
  assert.equal(sb.start, '14:25');
  const day = competitionDays(c).find((d) => d.date === '2026-11-07')!;
  assert.equal(day.items.length, 1);
  assert.equal(day.items[0].category, '2 юношеский разряд');
  assert.equal(day.items[0].entries, 12);
});

test('пустое объединение разминок: сохраняется, расписание считается, ссылки на удалённые сегменты убираются', async () => {
  const { schedule, syncFlights } = await import('../src/competition/service.ts');
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-11-07' }, '2026-27');
  const a = addCategory(c, { discipline: 'singles', level: '5', gender: 'F' });
  addEntry(c, a.id, { athletes: [{ lastName: 'А', firstName: 'Анна' }] });
  c.flights = [{ id: 'e', name: 'Пустая', parts: [] }, { id: 'd', name: 'С удалённым', parts: [{ categoryId: a.id, segmentId: 'нет' }] }];
  syncFlights(c);
  assert.deepEqual(c.flights.map((f) => [f.id, f.parts.length]), [['e', 0], ['d', 0]]);
  const s = schedule(c);
  assert.deepEqual(s.flights.e.groups, []);
  assert.ok(Array.isArray(s.flights.e.warnings));
  assert.ok(!s.days.flatMap((d) => d.items).some((it) => it.flightId));
});

test('порядок категорий: новая встаёт в свой раздел; перестановка и удаление из середины не ломают расписание', async () => {
  const { schedule, syncFlights } = await import('../src/competition/service.ts');
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-11-07' }, '2026-27');
  const s1 = addCategory(c, { discipline: 'singles', level: '1', gender: 'F' });
  const d1 = addCategory(c, { discipline: 'ice_dance', level: '1', gender: 'T' });
  const ms = addCategory(c, { discipline: 'singles', level: 'S', gender: 'F' });
  assert.deepEqual(c.categories.map((k) => k.id), [s1.id, ms.id, d1.id]);
  for (const k of [s1, ms]) for (let i = 0; i < 4; i++) addEntry(c, k.id, { athletes: [{ lastName: k.level + i, firstName: 'А' }] });
  for (const k of [s1, ms]) for (const s of k.segments) { drawSegment(c, k.id, s.id, { method: 'random', rng: seededRng(1) }); s.date = '2026-11-07'; }
  c.flights = [{ id: 'f', name: 'КП', parts: [{ categoryId: s1.id, segmentId: s1.segments[0].id }, { categoryId: ms.id, segmentId: ms.segments[0].id }] }];
  // перестановка
  c.categories.reverse();
  syncFlights(c);
  assert.equal(schedule(c).days[0].items.length, 3);
  // удаление категории из середины
  c.categories.splice(1, 1);
  syncFlights(c);
  const sch = schedule(c);
  assert.equal(c.flights[0].parts.length, 1);
  assert.ok(sch.days.flatMap((d) => d.items).length >= 1);
  assert.ok(Object.keys(sch.segments).every((id) => c.categories.some((k) => k.segments.some((s) => s.id === id))));
});
