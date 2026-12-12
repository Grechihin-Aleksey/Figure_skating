/**
 * Расчёт времени выступлений: разминки, выходы участников, оценки, подготовка льда.
 */
import type { Category, Competition, Entry, Segment } from './model.ts';
import { entryName } from './model.ts';
import { checkGroups, splitGroups } from './draw.ts';

export const toSec = (hhmm: string) => { const [h, m = 0, s = 0] = hhmm.split(':').map(Number); return h * 3600 + m * 60 + s; };
export const hhmm = (sec: number) => { const m = Math.round(sec / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const hhmmss = (sec: number) => `${hhmm(sec - (sec % 60))}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export interface SlotRow { num: number; entryId: string; name: string; club: string; region: string; start: number }
export interface GroupRow { n: number; warmupStart: number; warmupEnd: number; skaters: SlotRow[]; end: number; resurface?: { start: number; end: number } }
export interface SegmentSchedule { start: number; introEnd: number; groups: GroupRow[]; end: number; warnings: string[] }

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
  return { start, introEnd, groups: rows, end: now + t.victory, warnings };
}

export interface DayItem { categoryId: string; segmentId: string; category: string; segment: string; short: string; start: number; end: number; entries: number; groups: number }
export interface DayPlan { date: string; items: DayItem[]; warnings: string[] }

/** Расписание по дням: все сегменты с датой, по времени начала; проверка наложений и п. 11.8 */
export function competitionDays(c: Competition): DayPlan[] {
  const byDate = new Map<string, DayItem[]>();
  for (const cat of c.categories) for (const seg of cat.segments) {
    const d = seg.date || '';
    const s = scheduleSegment(cat, seg);
    const item: DayItem = { categoryId: cat.id, segmentId: seg.id, category: cat.name, segment: seg.name, short: seg.short, start: s.start, end: s.end, entries: s.groups.reduce((a, g) => a + g.skaters.length, 0), groups: s.groups.length };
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
  const segs = c.categories.flatMap((cat) => cat.segments.filter((s) => s.date === date).map((s) => ({ cat, s })));
  segs.sort((a, b) => toSec(a.s.start || '00:00') - toSec(b.s.start || '00:00'));
  let now = toSec(first);
  for (const { cat, s } of segs) { s.start = hhmm(now); now = scheduleSegment(cat, s).end + gap; }
}
