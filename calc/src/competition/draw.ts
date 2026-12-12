/**
 * Жеребьёвка и группы разминки по Правилам вида спорта (п. 12, 13, таблицы 4–6).
 */
import { randomInt } from 'node:crypto';
import type { Category, Draw, DrawMethod, Entry, Segment, SegmentResult } from './model.ts';
import { activeEntries, sortName } from './model.ts';
import { qualified } from './results.ts';

export type Rng = (n: number) => number;
const cryptoRng: Rng = (n) => randomInt(n);

/** Детерминированный генератор для проверок и повторяемой жеребьёвки */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return (n) => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s % n; };
}

export function shuffle<T>(a: T[], rng: Rng = cryptoRng): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = rng(i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/**
 * Деление на группы: минимальное число групп не больше max, размеры как можно ровнее, бо́льшие группы — последними.
 * Таблица 5 (разминки): minGroups = 1. Таблица 4 (порядок ПП по результатам КП): minGroups = 2.
 */
export function splitGroups(n: number, max: number, minGroups = 1): number[] {
  if (n <= 0) return [];
  const g = Math.min(n, Math.max(minGroups, Math.ceil(n / Math.max(1, max))));
  const base = Math.floor(n / g), rem = n % g;
  return Array.from({ length: g }, (_, i) => base + (i >= g - rem ? 1 : 0));
}

const RU = new Intl.Collator('ru');

/** п. 12.1: по алфавиту, начиная с фамилии на вытянутую букву (по кругу) */
export function alphaOrder(entries: Entry[], letter: string): Entry[] {
  const sorted = [...entries].sort((a, b) => RU.compare(sortName(a), sortName(b)));
  const L = letter.toUpperCase();
  const i = sorted.findIndex((e) => RU.compare(sortName(e).slice(0, 1), L) >= 0);
  return i <= 0 ? sorted : [...sorted.slice(i), ...sorted.slice(0, i)];
}

export const RU_LETTERS = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ';

/**
 * п. 12.2: участники делятся по местам предыдущего сегмента на группы (таблица 4), худшие места выступают первыми,
 * внутри группы — жеребьёвка. Поделившие место попадают в одну группу (в более сильную).
 */
export function byResultsOrder(entries: Entry[], results: Record<string, SegmentResult>, max: number, rng: Rng = cryptoRng): { order: Entry[]; missing: Entry[] } {
  const ranked = entries.filter((e) => results[e.id]?.place > 0).sort((a, b) => results[b.id].place - results[a.id].place);
  const missing = entries.filter((e) => !(results[e.id]?.place > 0));
  const sizes = splitGroups(ranked.length, max, 2);
  const order: Entry[] = [];
  let i = 0;
  for (const size of sizes) {
    let end = Math.min(ranked.length, i + size);
    // не разрывать поделивших место: хвост группы с тем же местом, что и начало следующей, уходит в следующую
    while (end < ranked.length && end > i && results[ranked[end - 1].id].place === results[ranked[end].id].place) end--;
    if (end === i) end = Math.min(ranked.length, i + size);
    order.push(...shuffle(ranked.slice(i, end), rng));
    i = end;
  }
  if (i < ranked.length) order.push(...shuffle(ranked.slice(i), rng));
  return { order, missing };
}

/** п. 12.5: в порядке, обратном занятым местам; поделившие место — жеребьёвкой между собой */
export function reverseOrder(entries: Entry[], results: Record<string, SegmentResult>, rng: Rng = cryptoRng) {
  const ranked = shuffle(entries.filter((e) => results[e.id]?.place > 0), rng).sort((a, b) => results[b.id].place - results[a.id].place);
  return { order: ranked, missing: entries.filter((e) => !(results[e.id]?.place > 0)) };
}

/** Результаты предыдущего сегмента категории */
export function previousResults(cat: Category, seg: Segment): Record<string, SegmentResult> | undefined {
  const i = cat.segments.findIndex((s) => s.id === seg.id);
  for (let j = i - 1; j >= 0; j--) if (cat.segments[j].results && Object.keys(cat.segments[j].results!).length) return cat.segments[j].results;
  return undefined;
}

export interface DrawOptions { method: DrawMethod; letter?: string; order?: string[]; rng?: Rng }

/** Провести жеребьёвку сегмента. Возвращает новую жеребьёвку и предупреждения. */
export function makeDraw(cat: Category, seg: Segment, o: DrawOptions): { draw: Draw; warnings: string[] } {
  const q = qualified(cat, seg, activeEntries(cat));
  const entries = q.ok;
  const warnings: string[] = [];
  if (q.out.length) warnings.push(`Не прошли квалификацию и не включены в порядок: ${q.out.length}`);
  let order: Entry[];
  let letter: string | undefined;
  if (o.method === 'random') order = shuffle(entries, o.rng);
  else if (o.method === 'alpha') {
    letter = (o.letter || RU_LETTERS[(o.rng ?? cryptoRng)(RU_LETTERS.length)]).toUpperCase();
    order = alphaOrder(entries, letter);
  } else if (o.method === 'by_results' || o.method === 'reverse') {
    const res = previousResults(cat, seg);
    if (!res) throw new Error('Нет результатов предыдущего сегмента. Сначала проведите и подсчитайте его или выберите другой способ.');
    const r = o.method === 'by_results' ? byResultsOrder(entries, res, seg.timing.maxGroup, o.rng) : reverseOrder(entries, res, o.rng);
    order = r.order;
    if (r.missing.length) warnings.push(`Без результата предыдущего сегмента и не включены в порядок: ${r.missing.length}`);
  } else {
    const byId = new Map(entries.map((e) => [e.id, e]));
    order = (o.order ?? []).map((id) => byId.get(id)).filter((e): e is Entry => !!e);
    for (const e of entries) if (!order.includes(e)) order.push(e);
  }
  const groups = splitGroups(order.length, seg.timing.maxGroup);
  return { draw: { method: o.method, order: order.map((e) => e.id), groups, letter, at: new Date().toISOString() }, warnings };
}

/** Проверка размеров групп разминки (сумма = числу участников, максимум по п. 13.3–13.5) */
export function checkGroups(groups: number[], n: number, max: number): string[] {
  const w: string[] = [];
  const sum = groups.reduce((a, b) => a + b, 0);
  if (sum !== n) w.push(`В группах ${sum} участников, а в порядке выступлений ${n}`);
  groups.forEach((g, i) => { if (g > max + 1) w.push(`Группа ${i + 1}: ${g} участников, максимум ${max} (п. 13.5 — разделить на подгруппы)`); else if (g > max) w.push(`Группа ${i + 1}: ${g} при максимуме ${max} (допустимо только при равенстве мест, п. 13.4)`); });
  return w;
}
