/**
 * Операции над соревнованием для сервера и интерфейса.
 */
import type { Discipline } from '../disciplines.ts';
import type { Category, Competition, Entry, Gender, SegmentType } from './model.ts';
import { newId } from './model.ts';
import { blankSegment, categoryName, loadRules, presetsFor, rulesVersionFor, segmentFromPreset, segmentsForCategory, type Rules } from './rules.ts';
import { makeDraw, type DrawOptions } from './draw.ts';
import { competitionDays, scheduleSegment, arrangeDay, scheduleFlight, segmentFromFlight, flightOf, syncFlights } from './schedule.ts';

export class UserError extends Error { status = 400; }

export function newCompetition(b: Partial<Competition>, season: string): Competition {
  if (!b.name?.trim()) throw new UserError('Укажите название соревнования');
  const dateFrom = b.dateFrom || new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  return {
    id: newId('t'), name: b.name.trim(), longName: b.longName ?? '', place: b.place ?? '', rink: b.rink ?? '',
    dateFrom, dateTo: b.dateTo || dateFrom, season: b.season || season, rules: b.rules || rulesVersionFor(dateFrom),
    officials: b.officials ?? [], categories: [], created: now, updated: now,
  };
}

export const findCat = (c: Competition, id: string) => {
  const k = c.categories.find((x) => x.id === id);
  if (!k) throw new UserError('Категория не найдена');
  return k;
};
export const findSeg = (k: Category, id: string) => {
  const s = k.segments.find((x) => x.id === id);
  if (!s) throw new UserError('Сегмент не найден');
  return s;
};

export interface NewCategory { discipline: Discipline; level: string; gender: Gender; ageGroup?: string; birthYears?: string; name?: string; withSegments?: boolean }

export function addCategory(c: Competition, b: NewCategory): Category {
  const r = loadRules(c.rules);
  if (!r.levels.some((l) => l.code === b.level)) throw new UserError('Неизвестный разряд');
  const k: Category = {
    id: newId('k'), name: b.name?.trim() || categoryName(r, b), discipline: b.discipline, level: b.level, gender: b.gender,
    ageGroup: b.ageGroup, birthYears: b.birthYears, segments: b.withSegments === false ? [] : segmentsForCategory(r, b.discipline, b.level, b.gender), entries: [],
  };
  // новая категория встаёт в конец своего раздела (дисциплины), а не в конец всего списка
  const last = c.categories.map((x) => x.discipline).lastIndexOf(k.discipline);
  c.categories.splice(last < 0 ? c.categories.length : last + 1, 0, k);
  return k;
}

export function addSegment(c: Competition, catId: string, type: SegmentType) {
  const r = loadRules(c.rules);
  const k = findCat(c, catId);
  const p = presetsFor(r, k.discipline, k.level, k.gender).find((x) => x.type === type);
  const n = k.segments.filter((s) => s.type === type).length + 1;
  const s = p ? segmentFromPreset(r, p, k.level, n) : blankSegment(r, k.discipline, type, k.level);
  if (type === 'PD') s.short = `${n}ОТ`;
  k.segments.push(s);
  return s;
}

export function addEntry(c: Competition, catId: string, e: Partial<Entry>): Entry {
  const k = findCat(c, catId);
  if (!e.athletes?.length && !e.team) throw new UserError('Укажите спортсмена');
  const entry: Entry = {
    id: newId('e'), num: Math.max(0, ...k.entries.map((x) => x.num)) + 1, status: 'active',
    athletes: e.athletes ?? [], team: e.team, club: e.club ?? '', region: e.region ?? '', coach: e.coach ?? '',
  };
  k.entries.push(entry);
  return entry;
}

export function drawSegment(c: Competition, catId: string, segId: string, o: DrawOptions) {
  const k = findCat(c, catId);
  const s = findSeg(k, segId);
  const { draw, warnings } = makeDraw(k, s, o);
  s.draw = draw;
  if (s.status === 'planned') s.status = 'drawn';
  return { draw, warnings };
}

export function resetDraw(c: Competition, catId: string, segId: string) {
  const s = findSeg(findCat(c, catId), segId);
  s.draw = undefined;
  if (s.status === 'drawn') s.status = 'planned';
}

export function schedule(c: Competition) {
  const segments: Record<string, ReturnType<typeof scheduleSegment>> = {};
  const flights: Record<string, ReturnType<typeof scheduleFlight>> = {};
  for (const f of c.flights ?? []) flights[f.id] = scheduleFlight(c, f);
  for (const k of c.categories) for (const s of k.segments) {
    const f = flightOf(c, s.id);
    segments[s.id] = f ? segmentFromFlight(flights[f.id], s.id) : scheduleSegment(k, s);
  }
  return { days: competitionDays(c), segments, flights };
}

export { arrangeDay, syncFlights };
export type { Rules };
