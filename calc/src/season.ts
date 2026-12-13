import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from './csv.ts';

import { splitSinglesPairs, guessCategory, type Discipline } from './disciplines.ts';
export type { Discipline } from './disciplines.ts';
export const GOE_STEPS = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5] as const;

export interface ElementDef {
  discipline: Discipline;
  category: string;
  code: string;
  name: string;
  base: number;
  /** Стоимость GOE по шагам: goe[-5]..goe[5], goe[0] = 0 */
  goe: Record<number, number>;
  source: 'sov' | 'custom';
  section?: string;
}

export interface ScoringParams {
  rounding_decimals: number;
  trim_highest_lowest: number;
  trim_min_judges: number;
  rep_factor: number;
  rep_applies_to: 'whole_element' | 'repeated_jump';
  seq_factor: number;
  second_half_factor: number;
  /** Сколько последних прыжковых элементов могут получить бонус: { SP: 1, FS: 3 } */
  second_half_last_jumps?: Record<string, number>;
  /** Как считать GOE составного элемента, по дисциплинам */
  combo_goe_from: Record<string, 'highest_base_part' | 'sum_of_parts'> | 'highest_base_part';
  invalid_marker: string;
}

export interface VerificationRule {
  name: string;
  type: string;
  element_types?: string[];
  elements?: string[];
  match?: 'exact' | 'family';
  min?: number;
  max?: number;
  jumps?: number;
  scope?: 'program' | 'combination' | 'solo' | 'all';
  min_rotations?: number;
  max_rotations?: number;
  /** max_repeats: "type" — считать прыжки одного типа независимо от оборотов (2T и 3T — оба тулупы) */
  by?: 'code' | 'type';
  /** max_repeats: одинаковые прыжки в одном каскаде считаются один раз */
  per_element?: boolean;
  comment?: string;
  review?: string;
}

export interface VerificationGroup {
  name: string;
  discipline: string;
  segment: string;
  source?: string;
  rules: VerificationRule[];
}

export interface Season {
  season: string;
  title: string;
  scoring: ScoringParams;
  componentFactors: Record<string, Record<string, number>>;
  /** Ключ: `${discipline}:${code}`. Несколько записей, если код есть в разных таблицах (танцы с ключевыми точками и без). */
  elements: Map<string, ElementDef[]>;
  verification: Map<string, VerificationGroup>;
  warnings: string[];
}

const round = (x: number, d = 2) => Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d;

/** Строка CSV -> элемент. Если колонки GOE пустые, они считаются как goe_percent% от базы за шаг. */
export function elementFromRow(r: Record<string, string>, source: 'sov' | 'custom'): ElementDef {
  const base = Number(r.base);
  if (!r.code || Number.isNaN(base)) throw new Error(`Неверная строка элемента: ${JSON.stringify(r)}`);
  const pct = r.goe_percent ? Number(r.goe_percent) : 10;
  const goe: Record<number, number> = { 0: 0 };
  for (const g of GOE_STEPS) {
    const v = r[`goe${g > 0 ? '+' : ''}${g}`];
    goe[g] = v !== undefined && v !== '' ? Number(v) : round((base * pct * g) / 100);
  }
  return {
    discipline: r.discipline as Discipline, category: r.category || 'other', code: r.code,
    name: r.name || '', base, goe, source, section: r.section,
  };
}

export function loadSeason(dir: string): Season {
  const cfg = JSON.parse(readFileSync(join(dir, 'season.json'), 'utf8'));
  const warnings: string[] = [];
  const elements = new Map<string, ElementDef[]>();
  const add = (e: ElementDef) => {
    const key = `${e.discipline}:${e.code}`;
    const list = elements.get(key) ?? [];
    const same = list.findIndex((x) => x.category === e.category);
    if (same >= 0) {
      if (e.source === 'custom') {
        warnings.push(`Дополнительный элемент ${e.code} заменяет элемент SOV (база ${list[same].base} -> ${e.base})`);
        list[same] = e;
      } else if (list[same].base !== e.base) {
        warnings.push(`Элемент ${e.code} встречается в SOV дважды с разной базой (${list[same].base} и ${e.base})`);
      }
    } else list.push(e);
    elements.set(key, list);
  };
  // Строка с discipline=singles_pairs (общая таблица ISU) попадает в одиночное и/или парное катание
  const addRow = (r: Record<string, string>, source: 'sov' | 'custom') => {
    const e = elementFromRow(r, source);
    if ((e.discipline as string) !== 'singles_pairs') return add(e);
    if (e.category === 'other') e.category = guessCategory(e.code) ?? 'other';
    for (const d of splitSinglesPairs(e.category, e.code)) add({ ...e, discipline: d });
  };
  for (const f of cfg.elements as string[]) {
    for (const r of parseCsv(readFileSync(join(dir, f), 'utf8'))) addRow(r, 'sov');
  }
  const customPath = join(dir, cfg.custom_elements ?? 'custom-elements.csv');
  if (existsSync(customPath)) {
    for (const r of parseCsv(readFileSync(customPath, 'utf8'))) addRow(r, 'custom');
  }
  const verification = new Map<string, VerificationGroup>();
  const vdir = join(dir, cfg.verification_dir ?? 'verification');
  if (existsSync(vdir)) {
    for (const f of readdirSync(vdir).filter((x) => x.endsWith('.json')).sort()) {
      const g = JSON.parse(readFileSync(join(vdir, f), 'utf8')) as VerificationGroup;
      verification.set(g.name, g);
    }
  }
  return {
    season: cfg.season, title: cfg.title, scoring: cfg.scoring,
    componentFactors: cfg.component_factors ?? {}, elements, verification, warnings,
  };
}

/** Найти элемент. prefer — категории в порядке предпочтения (например, ['pattern_kp'] для танца с ключевыми точками). */
export function findElement(season: Season, discipline: Discipline, code: string, prefer: string[] = []): ElementDef | undefined {
  const list = season.elements.get(`${discipline}:${code}`);
  if (!list) return undefined;
  for (const c of prefer) {
    const e = list.find((x) => x.category === c);
    if (e) return e;
  }
  return list[0];
}
