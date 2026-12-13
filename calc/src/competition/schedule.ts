/**
 * Расчёт времени выступлений: разминки, выходы участников, оценки, подготовка льда.
 */
import type { Category, Competition, Entry, Flight, Segment } from './model.ts';
import { entryName } from './model.ts';
import { checkGroups, splitGroups } from './draw.ts';

export const toSec = (hhmm: string) => { const [h, m = 0, s = 0] = hhmm.split(':').map(Number); return h * 3600 + m * 60 + s; };
export const hhmm = (sec: number) => { const m = Math.round(sec / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const hhmmss = (sec: number) => `${hhmm(sec - (sec % 60))}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export interface SlotRow { num: number; entryId: string; name: string; club: string; region: string; start: number; categoryId?: string; segmentId?: string }
export interface GroupRow { n: number; warmupStart: number; warmupEnd: number; skaters: SlotRow[]; end: number; resurface?: { start: number; end: number } }
export interface SegmentSchedule { start: number; introEnd: number; groups: GroupRow[]; end: number; warnings: string[]; flightId?: string; iceAfter?: { start: number; end: number } }

/** Число участников сегмента: по жеребьёвке, иначе все активные */
export function segmentOrder(cat: Category, seg: Segment): Entry[] {
  const byId = new Map(cat.entries.map((e) => [e.id, e]));
  if (seg.draw?.order.length) return seg.draw.order.map((id) => byId.get(id)).filter((e): e is Entry => !!e && e.status === 'active');
  return cat.entries.filter((e) => e.status === 'active');
}

export function scheduleSegment(cat: Category, seg: Segment): SegmentSchedule {
  const t = seg.timing;
  const order = segmentOrder(cat, seg);
  const groups = seg.draw?.groups.length && seg.draw.groups.reduce((a, b) => a + b, 0) === order.length
    ? seg.draw.groups : splitGroups(order.length, t.maxGroup);
  const warnings = seg.draw ? checkGroups(seg.draw.groups, order.length, t.maxGroup) : ['Жеребьёвка не проведена: время рассчитано по списку участников'];
  const start = toSec(seg.start || '09:00');
  let now = start + t.intro;
  const introEnd = now;
  const rows: GroupRow[] = [];
  let k = 0;
  groups.forEach((size, gi) => {
    const g: GroupRow = { n: gi + 1, warmupStart: now, warmupEnd: now + t.warmup * 60, skaters: [], end: 0 };
    now = g.warmupEnd;
    for (let i = 0; i < size && k < order.length; i++, k++) {
      const e = order[k];
      g.skaters.push({ num: k + 1, entryId: e.id, name: entryName(e), club: e.club, region: e.region, start: now });
      now += t.between + seg.time + (i === size - 1 ? t.judgingLast : t.judging);
    }
    g.end = now;
    if (t.resurfaceAfter.includes(gi + 1) && gi < groups.length - 1) { g.resurface = { start: now, end: now + t.resurface }; now += t.resurface; }
    rows.push(g);
  });
  now += t.victory;
  const iceAfter = t.iceAfter ? { start: now, end: now + t.iceAfter } : undefined;
  if (iceAfter) now = iceAfter.end;
  return { start, introEnd, groups: rows, end: now, iceAfter, warnings };
}

/** Сегменты потока, которые ещё существуют */
export function flightParts(c: Competition, f: Flight): { cat: Category; seg: Segment }[] {
  return f.parts.map((p) => { const cat = c.categories.find((k) => k.id === p.categoryId); const seg = cat?.segments.find((s) => s.id === p.segmentId); return cat && seg ? { cat, seg } : null; })
    .filter((x): x is { cat: Category; seg: Segment } => !!x);
}
export const flightOf = (c: Competition, segId: string) => (c.flights ?? []).find((f) => f.parts.some((p) => p.segmentId === segId));

/** Расписание потока: общий список (категория за категорией), общие разминки, время по программе каждого сегмента */
export function scheduleFlight(c: Competition, f: Flight): SegmentSchedule {
  const parts = flightParts(c, f);
  if (!parts.length) return { start: 0, introEnd: 0, groups: [], end: 0, warnings: ['В объединённой разминке нет сегментов'], flightId: f.id };
  const first = parts[0].seg, t = first.timing;
  const list = parts.flatMap(({ cat, seg }) => segmentOrder(cat, seg).map((e, i) => ({ cat, seg, e, num: i + 1 })));
  const max = Math.min(...parts.map((p) => p.seg.timing.maxGroup));
  const sum = (f.groups ?? []).reduce((a, b) => a + b, 0);
  const groups = f.groups?.length && sum === list.length ? f.groups : splitGroups(list.length, max);
  const warnings = f.groups?.length && sum !== list.length ? [`Группы разминки ${f.groups.join('+')} не совпадают с числом участников (${list.length}): разбито по правилам`] : checkGroups(groups, list.length, max);
  for (const p of parts) if (!p.seg.draw) warnings.push(`«${p.cat.name}, ${p.seg.short}»: жеребьёвка не проведена, порядок по списку`);
  const start = toSec(first.start || '09:00');
  let now = start + t.intro;
  const introEnd = now;
  const rows: GroupRow[] = [];
  let k = 0;
  groups.forEach((size, gi) => {
    const g: GroupRow = { n: gi + 1, warmupStart: now, warmupEnd: now + t.warmup * 60, skaters: [], end: 0 };
    now = g.warmupEnd;
    for (let i = 0; i < size && k < list.length; i++, k++) {
      const x = list[k];
      g.skaters.push({ num: x.num, entryId: x.e.id, name: entryName(x.e), club: x.e.club, region: x.e.region, start: now, categoryId: x.cat.id, segmentId: x.seg.id });
      now += t.between + x.seg.time + (i === size - 1 ? t.judgingLast : t.judging);
    }
    g.end = now;
    if (t.resurfaceAfter.includes(gi + 1) && gi < groups.length - 1) { g.resurface = { start: now, end: now + t.resurface }; now += t.resurface; }
    rows.push(g);
  });
  now += t.victory;
  const iceAfter = t.iceAfter ? { start: now, end: now + t.iceAfter } : undefined;
  if (iceAfter) now = iceAfter.end;
  return { start, introEnd, groups: rows, end: now, iceAfter, warnings, flightId: f.id };
}

/** Часть расписания потока, относящаяся к одному сегменту (номера разминок — общие) */
export function segmentFromFlight(fs: SegmentSchedule, segId: string): SegmentSchedule {
  const groups = fs.groups.map((g) => ({ ...g, skaters: g.skaters.filter((x) => x.segmentId === segId) })).filter((g) => g.skaters.length);
  return { ...fs, groups };
}

/** Дата и время начала потока — у всех его сегментов как у первого */
export function syncFlights(c: Competition) {
  // пустое объединение остаётся (в него добавляют сегменты, его можно удалить); удаляются только ссылки на удалённые сегменты
  c.flights = c.flights ?? [];
  for (const f of c.flights) {
    const parts = flightParts(c, f);
    f.parts = parts.map((p) => ({ categoryId: p.cat.id, segmentId: p.seg.id }));
    for (const p of parts.slice(1)) { p.seg.date = parts[0].seg.date; p.seg.start = parts[0].seg.start; p.seg.timing = { ...parts[0].seg.timing, resurfaceAfter: [...parts[0].seg.timing.resurfaceAfter], maxGroup: p.seg.timing.maxGroup }; }
  }
}

export interface DayItem { categoryId: string; segmentId: string; category: string; segment: string; short: string; start: number; end: number; entries: number; groups: number; flightId?: string;
  /** Подготовка льда после категории (входит в end) */
  iceAfter?: { start: number; end: number };
  /** Подготовка льда между разминками внутри категории */
  ice?: { start: number; end: number }[] }
export interface DayPlan { date: string; items: DayItem[]; warnings: string[] }

/** Расписание по дням: все сегменты с датой, по времени начала; проверка наложений и п. 11.8 */
export function competitionDays(c: Competition): DayPlan[] {
  const byDate = new Map<string, DayItem[]>();
  for (const f of c.flights ?? []) {
    const parts = flightParts(c, f);
    if (!parts.length) continue;
    const s = scheduleFlight(c, f), seg = parts[0].seg, d = seg.date || '';
    const item: DayItem = { categoryId: 'flight:' + f.id, segmentId: seg.id, category: f.name, segment: [...new Set(parts.map((p) => p.seg.name))].join(', '), short: [...new Set(parts.map((p) => p.seg.short))].join(', '), start: s.start, end: s.end, entries: s.groups.reduce((a, g) => a + g.skaters.length, 0), groups: s.groups.length, flightId: f.id, iceAfter: s.iceAfter, ice: s.groups.flatMap((g) => (g.resurface ? [g.resurface] : [])) };
    byDate.set(d, [...(byDate.get(d) ?? []), item]);
  }
  for (const cat of c.categories) for (const seg of cat.segments) {
    if (flightOf(c, seg.id)) continue;
    const d = seg.date || '';
    const s = scheduleSegment(cat, seg);
    const item: DayItem = { categoryId: cat.id, segmentId: seg.id, category: cat.name, segment: seg.name, short: seg.short, start: s.start, end: s.end, entries: s.groups.reduce((a, g) => a + g.skaters.length, 0), groups: s.groups.length, iceAfter: s.iceAfter, ice: s.groups.flatMap((g) => (g.resurface ? [g.resurface] : [])) };
    byDate.set(d, [...(byDate.get(d) ?? []), item]);
  }
  return [...byDate.entries()].sort(([a], [b]) => (a || '9').localeCompare(b || '9')).map(([date, items]) => {
    items.sort((a, b) => a.start - b.start);
    const warnings: string[] = [];
    if (!date) warnings.push('Сегменты без даты: укажите день');
    for (let i = 1; i < items.length; i++) if (items[i].start < items[i - 1].end && date)
      warnings.push(`${hhmm(items[i].start)} «${items[i].category}, ${items[i].short}» начинается раньше, чем заканчивается «${items[i - 1].category}, ${items[i - 1].short}» (${hhmm(items[i - 1].end)})`);
    const perCat = new Map<string, DayItem[]>();
    for (const it of items) perCat.set(it.categoryId, [...(perCat.get(it.categoryId) ?? []), it]);
    if (date) for (const list of perCat.values()) {
      if (list.length > 2) warnings.push(`«${list[0].category}»: ${list.length} сегмента в один день (п. 11.8 — не больше двух)`);
    }
    if (date && items.some((i) => i.start < 9 * 3600 || i.end > 23 * 3600)) warnings.push('Соревнования проводятся с 9:00 до 23:00 (п. 11.9)');
    return { date, items, warnings };
  });
}

/** Поставить сегменты дня подряд: каждый начинается после предыдущего плюс перерыв (сек) */
export function arrangeDay(c: Competition, date: string, first: string, gap: number) {
  syncFlights(c);
  const units: { s: Segment; all: Segment[]; end: () => number }[] = [];
  for (const f of c.flights ?? []) { const parts = flightParts(c, f); if (parts[0]?.seg.date === date) units.push({ s: parts[0].seg, all: parts.map((p) => p.seg), end: () => scheduleFlight(c, f).end }); }
  for (const cat of c.categories) for (const s of cat.segments) if (s.date === date && !flightOf(c, s.id)) units.push({ s, all: [s], end: () => scheduleSegment(cat, s).end });
  units.sort((a, b) => toSec(a.s.start || '00:00') - toSec(b.s.start || '00:00'));
  let now = toSec(first);
  for (const u of units) { for (const x of u.all) x.start = hhmm(now); now = u.end() + gap; }
}
