import { type Discipline, type ElementDef, type Season, findElement } from './season.ts';
import { isJumpCode, parseElement, type ParsedElement } from './notation.ts';

export interface ExecutedElement {
  /** Запись элемента: "3Lz+3T", "2A+REP", "FCSp4" */
  code: string;
  /** Оценки GOE судей (-5..+5). Отсутствующий судья — null. */
  judges: (number | null)[];
  /** Элемент во второй половине программы (бонус) */
  secondHalf?: boolean;
  /** Пометки для протокола (F — падение и т. п.), на подсчёт не влияют */
  info?: string;
}

export interface ElementResult {
  code: string;
  baseRaw: number;
  base: number;
  goe: number;
  score: number;
  factors: string[];
  goeFrom?: string;
  /** Итоговое значение GOE каждого судьи в баллах (для протокола) */
  judgeValues: (number | null)[];
  errors: string[];
}

/** Округление «половина вверх» без ошибок двоичной арифметики (9.345 -> 9.35, как в ISUCalcFS). */
export function roundTo(x: number, d: number): number {
  const f = 10 ** d;
  const scaled = Number((Math.abs(x) * f).toPrecision(12));
  return (Math.sign(x) * Math.round(scaled)) / f;
}

/** Усечённое среднее: убираем по `trim` самых высоких и низких оценок, если судей не меньше minJudges. */
export function trimmedMean(values: number[], trim: number, minJudges: number): number {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return 0;
  const cut = v.length >= minJudges ? trim : 0;
  const kept = v.slice(cut, v.length - cut);
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}

export interface ScoreOptions {
  discipline: Discipline;
  /** Предпочтительные таблицы SOV, например ['pattern_kp'] */
  prefer?: string[];
  /** Коэффициент бонуса второй половины для сегмента (по умолчанию из season.json) */
  secondHalfFactor?: number;
}

export function scoreElement(season: Season, el: ExecutedElement, opt: ScoreOptions): ElementResult {
  const p = season.scoring;
  const d = p.rounding_decimals;
  const parsed: ParsedElement = parseElement(el.code, p.invalid_marker);
  const errors: string[] = [];
  const factors: string[] = [];

  const defs: (ElementDef | undefined)[] = parsed.parts.map((part) => {
    const def = findElement(season, opt.discipline, part.code, opt.prefer);
    if (!def) errors.push(`Элемент ${part.code} не найден в шкале сезона ${season.season}`);
    return def;
  });

  let baseRaw = 0;
  parsed.parts.forEach((part, i) => {
    if (!part.invalid && defs[i]) baseRaw += defs[i]!.base;
  });

  let factor = 1;
  if (parsed.markers.has('SEQ') && p.seq_factor !== 1) { factor *= p.seq_factor; factors.push(`SEQ ×${p.seq_factor}`); }
  if (parsed.markers.has('REP')) { factor *= p.rep_factor; factors.push(`REP ×${p.rep_factor}`); }
  // Бонус второй половины — только прыжковым элементам
  const shf = opt.secondHalfFactor ?? p.second_half_factor;
  const isJumpElement = parsed.parts.some((x) => isJumpCode(x.code));
  if (el.secondHalf && isJumpElement && baseRaw > 0 && shf !== 1) { factor *= shf; factors.push(`x ×${shf}`); }
  const base = roundTo(baseRaw * factor, d);

  // GOE считается по самому дорогому засчитанному прыжку (с учётом <, e, V — у них своя строка SOV).
  // REP не меняет GOE: шкала берётся по исходной стоимости.
  let ref: ElementDef | undefined;
  parsed.parts.forEach((part, i) => {
    const def = defs[i];
    if (!part.invalid && def && (!ref || def.base > ref.base)) ref = def;
  });

  const mode = typeof p.combo_goe_from === 'string' ? p.combo_goe_from : (p.combo_goe_from[opt.discipline] ?? 'highest_base_part');
  const counted = parsed.parts.map((part, i) => (!part.invalid ? defs[i] : undefined)).filter((x): x is ElementDef => !!x);
  const judgeValues = el.judges.map((g) => {
    if (g === null || g === undefined) return null;
    if (!Number.isInteger(g) || g < -5 || g > 5) { errors.push(`Недопустимая оценка GOE: ${g}`); return null; }
    if (mode === 'sum_of_parts' && counted.length > 1) return roundTo(counted.reduce((a, x) => a + x.goe[g], 0), d);
    return ref ? ref.goe[g] : 0;
  });
  const valid = judgeValues.filter((v): v is number => v !== null);
  const goe = ref && base > 0 ? roundTo(trimmedMean(valid, p.trim_highest_lowest, p.trim_min_judges), d) : 0;

  return {
    code: el.code, baseRaw: roundTo(baseRaw, d), base, goe, score: roundTo(base + goe, d),
    factors, goeFrom: ref?.code, judgeValues, errors,
  };
}

export interface Component {
  name: string;
  factor: number;
  /** Оценки судей 0.25..10 с шагом 0.25 */
  marks: (number | null)[];
}

export interface SegmentInput {
  discipline: Discipline;
  /** Коэффициент сегмента (Scp_Factor), например 0.5 для паттерн-танца */
  segmentFactor?: number;
  /** Тип сегмента: SP, FS и т. п. Нужен для бонуса второй половины */
  segmentType?: string;
  prefer?: string[];
  secondHalfFactor?: number;
  elements: ExecutedElement[];
  components: Component[];
  deductions?: { name: string; points: number }[];
}

export interface SegmentResult {
  elements: ElementResult[];
  tes: number;
  components: { name: string; mean: number; factor: number; score: number }[];
  pcs: number;
  deductions: number;
  total: number;
  errors: string[];
}

export function scoreSegment(season: Season, input: SegmentInput): SegmentResult {
  const d = season.scoring.rounding_decimals;
  // Бонус второй половины: только последние N прыжковых элементов программы (N из season.json по типу сегмента)
  const lastN = input.segmentType ? season.scoring.second_half_last_jumps?.[input.segmentType] : undefined;
  const jumpIdx = input.elements.map((e, i) => (parseElement(e.code, season.scoring.invalid_marker).parts.some((x) => isJumpCode(x.code)) ? i : -1)).filter((i) => i >= 0);
  const eligible = new Set(lastN === undefined ? jumpIdx : jumpIdx.slice(-lastN));
  const elements = input.elements.map((e, i) =>
    scoreElement(season, { ...e, secondHalf: !!e.secondHalf && eligible.has(i) },
      { discipline: input.discipline, prefer: input.prefer, secondHalfFactor: input.secondHalfFactor }));
  const tes = roundTo(elements.reduce((a, e) => a + e.score, 0), d);
  const components = input.components.map((c) => {
    const marks = c.marks.filter((m): m is number => m !== null);
    const mean = roundTo(trimmedMean(marks, season.scoring.trim_highest_lowest, season.scoring.trim_min_judges), d);
    return { name: c.name, mean, factor: c.factor, score: roundTo(mean * c.factor, d) };
  });
  const pcs = roundTo(components.reduce((a, c) => a + c.score, 0), d);
  const deductions = roundTo((input.deductions ?? []).reduce((a, x) => a + Math.abs(x.points), 0), d);
  return {
    elements, tes, components, pcs, deductions,
    total: roundTo((tes + pcs - deductions) * (input.segmentFactor ?? 1), d),
    errors: elements.flatMap((e) => e.errors),
  };
}
