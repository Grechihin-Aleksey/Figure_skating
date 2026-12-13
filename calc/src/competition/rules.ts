/**
 * Редакции правил вида спорта и ЕВСК: rules/<valid_from>/rules.json.
 * Всё, что меняется с новой ЕВСК (разряды, возрастные группы, шаблоны сегментов, разминки, время программ),
 * хранится в данных. Соревнование берёт редакцию, действующую на дату его начала.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Discipline } from '../disciplines.ts';
import type { Category, Component, Deduction, Gender, Segment, SegmentType, Timing } from './model.ts';
import { newId } from './model.ts';

/** Названия снижений из ISUCalcFS (англ.) -> русские */
export const DED_RU: Record<string, string> = {
  'Falls': 'Падения', 'Time violation': 'Нарушение времени', 'Costume/Prop violation': 'Нарушение правил костюма/реквизит',
  'Costume/prop violation': 'Нарушение правил костюма/реквизит', 'Illegal element/movement': 'Запрещённый элемент/движение',
  'Illegal element': 'Запрещённый элемент', 'Interruption in excess': 'Превышение времени остановки',
  'Interruption with allowance': 'Остановка программы (с разрешения)', 'Interruption of the program': 'Остановка программы',
  'Costume failure': 'Неисправность костюма', 'Late start': 'Поздний старт', 'Music requirements violation': 'Нарушение требований к музыке',
  'Extended lifts': 'Затянутые поддержки', 'Extra element by verif.': 'Лишний элемент (верификация)', 'Extra element': 'Лишний элемент',
  'Additional element': 'Дополнительный элемент', 'Ice pattern/cov. req. not met': 'Не выполнены требования к рисунку',
  'Music tempo': 'Темп музыки', 'Non-permitted element': 'Неразрешённый элемент', 'Not According to Requirements (NAR)': 'Не по требованиям (NAR)',
  'Omitted Requirements': 'Пропущенные требования', 'Repeated element shape': 'Повтор формы элемента', 'Separations in excess': 'Лишние разъединения',
  'Stopping in Excess': 'Лишние остановки', 'Violation of choreo restrictions': 'Нарушение ограничений хореографии',
};

/** Допустимые значения снижений (коды ISUCalcFS Ded_ValCat / SCP_DEVC) */
export const DED_VALUES: Record<string, string> = {
  A: '0, -1 за падение (нарастающие)', B: '0 -1', C: '0 -1 -2 -3 -4', D: '0 -2 -4 -6', E: '0 -1 -2', F: '0 -1 -2 -3',
  I: '0 -2 -4', J: '0 -0.5 -1 -1.5 -2', K: '0 -1 -2 -3', L: '0 -1 -2', M: '0 -5', N: '0, -0.5 за падение (нарастающие)',
  O: '0 -2.5', P: '0 -0.5 -1 -1.5', Q: '0 -0.5',
};
/** Кто вносит снижение (коды ISUCalcFS Ded_Edit / SCP_DEED) */
export const DED_BY: Record<string, Deduction['enteredBy']> = { B: 'tech', C: 'referee', D: 'majority', E: 'auto' };

export const RULES_DIR = join(import.meta.dirname, '..', '..', 'rules');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface Level { code: string; name: string; full: string }
export interface AgeGroup { name: string; m: string; f: string; ages: string }
export interface WarmupRule { discipline: Discipline; types: SegmentType[]; levels: string[]; minutes: number; max: number; note?: string }
export interface Preset {
  discipline: Discipline; level: string; gender: Gender; type: SegmentType;
  name: string; short: string; factor: number; time: number; time_2nd_half: number; factor_2nd_half: number;
  keypoints?: boolean; priority?: 'tes' | 'pcs'; component_factor?: number; dance_lift_factor?: number; majority?: number[]; time_tolerance?: number; /** Сколько сегментов создать (паттерн-танцы: 1ОТ, 2ОТ) */ count?: number; verification: string; components: Component[]; deductions: Deduction[];
}
export interface Rules {
  valid_from: string;
  title: string;
  note?: string;
  levels: Level[];
  age_groups: Partial<Record<Discipline, Record<string, AgeGroup[]>>>;
  warmup: WarmupRule[];
  timing: { intro: number; judging: number; judging_last: number; between: number; resurface: number; victory: number };
  presets: Preset[];
}

export function listRules(dir = RULES_DIR): { valid_from: string; title: string }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((d) => DATE.test(d) && existsSync(join(dir, d, 'rules.json'))).sort()
    .map((d) => ({ valid_from: d, title: (JSON.parse(readFileSync(join(dir, d, 'rules.json'), 'utf8')) as Rules).title }));
}

export function loadRules(validFrom: string, dir = RULES_DIR): Rules {
  if (!DATE.test(validFrom)) throw new Error(`Неверная дата редакции: ${validFrom}`);
  const p = join(dir, validFrom, 'rules.json');
  if (!existsSync(p)) throw new Error(`Нет редакции правил от ${validFrom}`);
  return JSON.parse(readFileSync(p, 'utf8'));
}

/** Редакция, действующая на дату (последняя с valid_from <= date; если все позже — самая ранняя) */
export function rulesVersionFor(date: string, dir = RULES_DIR): string {
  const all = listRules(dir).map((r) => r.valid_from);
  if (!all.length) throw new Error('Нет ни одной редакции правил в папке rules/');
  return [...all].reverse().find((v) => v <= date) ?? all[0];
}

/** Новая редакция — копия существующей с другой датой начала действия */
export function createRulesVersion(from: string, validFrom: string, title: string, dir = RULES_DIR): Rules {
  if (!DATE.test(validFrom)) throw new Error('Дата начала действия: ГГГГ-ММ-ДД');
  if (existsSync(join(dir, validFrom, 'rules.json'))) throw new Error(`Редакция от ${validFrom} уже есть`);
  const r = { ...loadRules(from, dir), valid_from: validFrom, title: title || `Редакция с ${validFrom}` };
  saveRules(r, dir);
  return r;
}

export function deleteRules(validFrom: string, dir = RULES_DIR) {
  if (listRules(dir).length < 2) throw new Error('Нельзя удалить единственную редакцию');
  loadRules(validFrom, dir);
  rmSync(join(dir, validFrom), { recursive: true });
}

export function saveRules(r: Rules, dir = RULES_DIR) {
  if (!DATE.test(r.valid_from)) throw new Error('Неверная дата редакции');
  mkdirSync(join(dir, r.valid_from), { recursive: true });
  writeFileSync(join(dir, r.valid_from, 'rules.json'), JSON.stringify(r, null, 1) + '\n');
}

export const levelName = (r: Rules, code: string) => r.levels.find((l) => l.code === code)?.name ?? code;

export function warmupFor(r: Rules, discipline: Discipline, type: SegmentType, level: string): WarmupRule {
  return r.warmup.find((w) => w.discipline === discipline && (!w.types.length || w.types.includes(type)) && (!w.levels.length || w.levels.includes(level)))
    ?? { discipline, types: [], levels: [], minutes: 6, max: 6 };
}

/** Шаблоны сегментов для категории (если для пола нет — берётся любой пол того же разряда) */
export function presetsFor(r: Rules, discipline: Discipline, level: string, gender: Gender): Preset[] {
  const same = r.presets.filter((p) => p.discipline === discipline && p.level === level);
  const g = same.filter((p) => p.gender === gender || p.gender === 'T');
  return g.length ? g : same.filter((p, i) => same.findIndex((q) => q.type === p.type) === i);
}

export function segmentFromPreset(r: Rules, p: Preset, level: string, n = 1): Segment {
  const w = warmupFor(r, p.discipline, p.type, level);
  const timing: Timing = {
    warmup: w.minutes, maxGroup: w.max, intro: r.timing.intro, between: r.timing.between, judging: r.timing.judging,
    judgingLast: r.timing.judging_last, resurface: r.timing.resurface, resurfaceAfter: [], victory: r.timing.victory,
  };
  return {
    id: newId('s'), type: p.type, name: p.name, short: p.type === 'PD' ? `${n}ОТ` : p.short, factor: p.factor, time: p.time,
    time2ndHalf: p.time_2nd_half, factor2ndHalf: p.factor_2nd_half, verification: p.verification,
    components: p.components.map((c) => ({ ...c })), deductions: p.deductions.map((d) => ({ ...d })),
    timing, panel: [], status: 'planned', tvName: p.name, priority: p.priority ?? (p.type === 'SP' || p.type === 'RD' ? 'tes' : 'pcs'),
    componentFactor: p.component_factor ?? 1, danceLiftFactor: p.dance_lift_factor ?? 1, majority: p.majority ?? [],
    timeTolerance: p.time_tolerance ?? 10, qualCrit: 'none', qualCount: 0, panelSize: 0,
    ...(p.type === 'PD' ? { keypoints: !!p.keypoints } : {}),
  };
}

/** Все сегменты новой категории по шаблонам */
export function segmentsForCategory(r: Rules, discipline: Discipline, level: string, gender: Gender): Segment[] {
  const order: SegmentType[] = ['PD', 'EL', 'SP', 'RD', 'FS', 'FD'];
  // Соревнования по элементам (ЭМ) — отдельный вид, добавляются вручную
  const all = presetsFor(r, discipline, level, gender);
  const main = all.filter((p) => p.type !== 'EL');
  return (main.length ? main : all).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
    .flatMap((p) => Array.from({ length: p.count ?? 1 }, (_, i) => segmentFromPreset(r, p, level, i + 1)));
}

/** Пустой сегмент нужного типа, если шаблона нет */
export function blankSegment(r: Rules, discipline: Discipline, type: SegmentType, level: string): Segment {
  const like = r.presets.find((p) => p.discipline === discipline && p.type === type) ?? r.presets.find((p) => p.discipline === discipline);
  const names: Record<SegmentType, [string, string]> = {
    SP: ['Короткая программа', 'КП'], FS: ['Произвольная программа', 'ПП'], RD: ['Ритм-танец', 'РТ'], FD: ['Произвольный танец', 'ПТ'],
    PD: ['Паттерн-танец', '1ОТ'], EL: ['Элементы', 'ЭМ'],
  };
  const base: Preset = like ? { ...like, type } : {
    discipline, level, gender: 'T', type, name: '', short: '', factor: 1, time: 180, time_2nd_half: 0, factor_2nd_half: 1, verification: '',
    components: [{ name: 'Мастерство катания', short: 'SK', factor: 1 }], deductions: [{ name: 'Падения', factor: 1 }],
  };
  return segmentFromPreset(r, { ...base, name: names[type][0], short: names[type][1], verification: '' }, level);
}

/** Название категории как в ISUCalcFS: «3-й юношеский разряд, девочки 2016-2017 гр» */
export function categoryName(r: Rules, c: Pick<Category, 'discipline' | 'level' | 'gender' | 'ageGroup' | 'birthYears'>): string {
  const lvl = levelName(r, c.level);
  const groups = r.age_groups[c.discipline]?.[c.level] ?? [];
  const g = groups.find((x) => x.name === c.ageGroup) ?? groups[0];
  const who = c.discipline === 'singles' || c.discipline === 'synchro'
    ? (g ? (c.gender === 'M' ? g.m : c.gender === 'F' ? g.f : g.name) : '') : '';
  const disc = c.discipline === 'pairs' ? ' (парное катание)' : c.discipline === 'ice_dance' ? ' (танцы на льду)' : c.discipline === 'synchro' ? ' (синхронное катание)' : '';
  const y = c.birthYears?.trim(); const years = y ? ` ${y}${/^\d{4}(\s*-\s*\d{4})?$/.test(y) ? ' гр' : ''}` : '';
  return `${lvl}${disc}${who ? ', ' + who : ''}${years}`;
}
