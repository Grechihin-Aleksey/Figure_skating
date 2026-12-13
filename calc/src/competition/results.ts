/**
 * Проведение соревнования: подсчёт выступлений по параметрам сегмента, места в сегменте и итоги категории.
 *
 * Как в ISUCalcFS:
 *  - баллы сегмента = (TES + PCS − снижения) × коэффициент сегмента;
 *  - коэффициент компонента = коэффициент компонента × общий коэффициент компонентов сегмента;
 *  - снижение = введённое число (падений, нарушений, баллов) × коэффициент снижения;
 *  - при равенстве баллов в сегменте выше тот, у кого больше техника (TES) или компоненты (PCS) — «приоритет» сегмента;
 *  - итог категории — сумма баллов сегментов; при равенстве выше тот, кто выше в последнем сегменте.
 */
import type { Season } from '../season.ts';
import { roundTo, scoreSegment, type SegmentInput, type SegmentResult as ScoreDetail } from '../scoring.ts';
import { verify, type Violation } from '../verify.ts';
import type { Category, Entry, Performance, Segment, SegmentResult } from './model.ts';
import { entryName } from './model.ts';

/** Сколько судей ставят оценки в сегменте: плановое число, иначе заполненные «Судья N», иначе 5 */
export function judgeCount(seg: Segment): number {
  const named = seg.panel.filter((o) => /^Судья \d+$/.test(o.role) && o.name?.trim()).length;
  return seg.panelSize || named || 5;
}

/** «ISU rules» (встроенная проверка ISUCalcFS) — у нас это разряды верификации МС/КМС короткой программы */
export function verificationAlias(cat: Pick<Category, 'level' | 'gender'>, name: string): string | undefined {
  if (name !== 'ISU rules') return undefined;
  return ({ 'S|F': 'MS Women SP', 'S|M': 'MS Men SP', 'J|F': 'KMS Girls SP', 'J|M': 'KMS Boys SP' } as Record<string, string>)[`${cat.level}|${cat.gender}`];
}

/** Какие таблицы стоимостей предпочесть: паттерн-танцы — с ключевыми точками или без (как задано у сегмента), РТ/ПТ — танцевальные элементы */
export function preferTables(seg: Segment): string[] {
  if (seg.type === 'PD') return seg.keypoints === false ? ['pattern', 'pattern_kp'] : ['pattern_kp', 'pattern'];
  if (seg.type === 'RD' || seg.type === 'FD') return ['dance'];
  return [];
}

export function blankPerformance(seg: Segment, codes: string[] = []): Performance {
  const n = judgeCount(seg);
  return {
    status: 'ok', judges: n,
    elements: codes.map((code) => ({ code, judges: Array(n).fill(null) })),
    components: seg.components.map(() => Array(n).fill(null)),
    deductions: seg.deductions.map(() => 0),
  };
}

export interface ScoredPerformance {
  detail: ScoreDetail;
  violations: Violation[];
  /** Записи элементов после верификации (со «*») */
  codes: string[];
  deductions: { name: string; count: number; points: number }[];
  warnings: string[];
}

/** Посчитать одно выступление по параметрам сегмента */
export function scorePerformance(season: Season, cat: Category, seg: Segment, perf: Performance): ScoredPerformance {
  const warnings: string[] = [];
  const elements = perf.elements.filter((e) => e.code.trim()).map((e) => ({ ...e, code: e.code.trim() }));
  let codes = elements.map((e) => e.code);
  let violations: Violation[] = [];
  if (seg.verification) {
    const g = season.verification.get(seg.verification) ?? season.verification.get(verificationAlias(cat, seg.verification) ?? '');
    if (!g) warnings.push(`В сезоне ${season.season} нет группы верификации «${seg.verification}»: содержание не проверено`);
    else { const v = verify(season, cat.discipline, g, codes); violations = v.violations; codes = v.elements; }
  }
  const cf = seg.componentFactor || 1;
  const deductions = seg.deductions.map((d, i) => {
    const count = Math.abs(Number(perf.deductions[i]) || 0);
    return { name: d.name, count, points: roundTo(count * (d.factor || 1), 2) };
  }).filter((d) => d.count);
  const input: SegmentInput = {
    discipline: cat.discipline,
    segmentFactor: seg.factor || 1,
    segmentType: seg.type,
    prefer: preferTables(seg),
    secondHalfFactor: seg.factor2ndHalf || 1,
    elements: elements.map((e, i) => ({ code: codes[i], judges: e.judges.slice(0, perf.judges), secondHalf: !!e.secondHalf, info: e.info })),
    components: seg.components.map((c, i) => ({ name: c.name, factor: roundTo(c.factor * cf, 4), marks: (perf.components[i] ?? []).slice(0, perf.judges) }))
      .filter((c) => c.marks.some((m) => m !== null && m !== undefined)),
    deductions: deductions.map((d) => ({ name: d.name, points: d.points })),
  };
  return { detail: scoreSegment(season, input), violations, codes, deductions, warnings };
}

interface Rankable { id: string; points: number; tie: number }
/** Места по убыванию баллов; при равенстве — по второму показателю; полное равенство — одно место */
export function rank<T extends Rankable>(items: T[]): (T & { place: number })[] {
  const s = [...items].sort((a, b) => b.points - a.points || b.tie - a.tie);
  let place = 0;
  return s.map((x, i) => {
    if (i === 0 || x.points !== s[i - 1].points || x.tie !== s[i - 1].tie) place = i + 1;
    return { ...x, place };
  });
}

/** Стартовые номера в сегменте по жеребьёвке */
export function startNumbers(seg: Segment): Map<string, number> {
  return new Map((seg.draw?.order ?? []).map((id, i) => [id, i + 1]));
}

/** Пересчитать все выступления сегмента и места. Пишет seg.results (их же берёт жеребьёвка следующего сегмента). */
export function recalcSegment(season: Season, cat: Category, seg: Segment): { warnings: string[] } {
  const start = startNumbers(seg);
  const items: (Rankable & { r: SegmentResult })[] = [];
  const warnings = new Set<string>();
  for (const [id, perf] of Object.entries(seg.scores ?? {})) {
    if (perf.status !== 'ok' || !cat.entries.some((e) => e.id === id)) continue;
    const sp = scorePerformance(season, cat, seg, perf);
    sp.warnings.forEach((w) => warnings.add(w));
    const d = sp.detail;
    // элемент не найден в шкале сезона и т. п. — с именем участника, чтобы было видно, где исправить
    if (d.errors.length) { const e = cat.entries.find((x) => x.id === id)!; d.errors.forEach((err) => warnings.add(`${entryName(e)} (ст. № ${start.get(id) ?? '—'}): ${err}`)); }
    items.push({
      id, points: d.total, tie: seg.priority === 'pcs' ? d.pcs : d.tes,
      r: { points: d.total, place: 0, tes: d.tes, pcs: d.pcs, ded: d.deductions, start: start.get(id) },
    });
  }
  // результаты, перенесённые из ISUCalcFS без оценок, остаются в местах
  for (const [id, r] of Object.entries(seg.results ?? {})) {
    if (!r.imported || seg.scores?.[id] || !cat.entries.some((e) => e.id === id)) continue;
    items.push({ id, points: r.points, tie: (seg.priority === 'pcs' ? r.pcs : r.tes) ?? 0, r: { ...r } });
  }
  seg.results = Object.fromEntries(rank(items).map((x) => [x.id, { ...x.r, place: x.place }]));
  return { warnings: [...warnings] };
}

export interface CategoryRow {
  entryId: string;
  name: string;
  club: string;
  region: string;
  points: number;
  /** Место в итоге; null — без места (снялся, не вышел) */
  place: number | null;
  segments: Record<string, { points: number; place: number } | null>;
  note?: string;
}

/**
 * Итоги категории по сегментам, у которых есть результаты.
 * Не прошедшие квалификацию в следующий сегмент ставятся после прошедших, по месту в последнем своём сегменте.
 */
export function categoryResults(cat: Category): { segments: Segment[]; rows: CategoryRow[] } {
  const segs = cat.segments.filter((s) => s.results && Object.keys(s.results).length);
  const notes = new Map<string, string>();
  for (const s of cat.segments) for (const [id, p] of Object.entries(s.scores ?? {})) {
    if (p.status === 'wd') notes.set(id, `снялся(лась) в сегменте «${s.short || s.name}»`);
    else if (p.status === 'dsq') notes.set(id, 'дисквалифицирован(а)');
    else if (p.status === 'dns' && !notes.has(id)) notes.set(id, `не вышел(ла) на «${s.short || s.name}»`);
  }
  const rows: (CategoryRow & { done: number; lastPlace: number })[] = [];
  for (const e of cat.entries) {
    if (e.status !== 'active' && !segs.some((s) => s.results![e.id]) && !notes.has(e.id)) continue;
    const segments: CategoryRow['segments'] = {};
    let points = 0, done = 0, lastPlace = 0;
    for (const s of segs) {
      const r = s.results![e.id];
      segments[s.id] = r ? { points: r.points, place: r.place } : null;
      if (r) { points += r.points; done++; lastPlace = r.place; }
    }
    if (!done && !notes.has(e.id)) continue;
    rows.push({ entryId: e.id, name: entryName(e), club: e.club, region: e.region, points: roundTo(points, 2), place: null, segments, note: notes.get(e.id) ?? (e.status !== 'active' ? 'снят(а)' : undefined), done, lastPlace });
  }
  const full = rows.filter((r) => r.done === segs.length && !r.note);
  const last = segs[segs.length - 1];
  const ranked = rank(full.map((r) => ({ id: r.entryId, points: r.points, tie: last ? -(last.results![r.entryId]?.place ?? 999) : 0 })));
  const placeOf = new Map(ranked.map((x) => [x.id, x.place]));
  // не прошедшие квалификацию / не дошедшие до последнего сегмента без снятия
  const partial = rows.filter((r) => r.done > 0 && r.done < segs.length && !r.note)
    .sort((a, b) => b.done - a.done || a.lastPlace - b.lastPlace || b.points - a.points);
  let next = full.length;
  let prev: (typeof partial)[number] | undefined;
  partial.forEach((r, i) => {
    if (!prev || prev.done !== r.done || prev.lastPlace !== r.lastPlace) next = full.length + i + 1;
    placeOf.set(r.entryId, next); prev = r;
    r.note = 'не прошёл(ла) в следующий сегмент';
  });
  for (const r of rows) r.place = placeOf.get(r.entryId) ?? null;
  rows.sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || b.points - a.points);
  return { segments: segs, rows: rows.map(({ done: _d, lastPlace: _l, ...r }) => r) };
}

/** Участники, прошедшие в сегмент по квалификации предыдущего (п. «Qualif. crit» в ISUCalcFS) */
export function qualified(cat: Category, seg: Segment, entries: Entry[]): { ok: Entry[]; out: Entry[] } {
  const i = cat.segments.findIndex((s) => s.id === seg.id);
  const prev = cat.segments.slice(0, i).reverse().find((s) => s.results && Object.keys(s.results).length);
  if (!prev || !prev.qualCount || !prev.qualCrit || prev.qualCrit === 'none') return { ok: entries, out: [] };
  const pass = (e: Entry) => {
    const r = prev.results![e.id];
    if (!r) return false;
    return prev.qualCrit === 'places' ? r.place <= prev.qualCount! : r.points >= prev.qualCount!;
  };
  return { ok: entries.filter(pass), out: entries.filter((e) => !pass(e)) };
}
