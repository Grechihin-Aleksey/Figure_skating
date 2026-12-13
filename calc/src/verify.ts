import { type Discipline, type Season, type VerificationGroup, type VerificationRule, findElement } from './season.ts';
import { family, isJumpCode, parseElement } from './notation.ts';

/**
 * Верификация программы по правилам разряда.
 *
 * Результат — список нарушений и исправленная запись элементов: что не проходит по правилам,
 * получает «*» (не засчитано, стоимость 0), как это делает техническая бригада.
 *
 * Типы правил (поле "type"):
 *   required                    обязательный элемент: не меньше min элементов из списка
 *   max_elements                не больше max элементов указанных типов (и/или из списка)
 *   forbidden                   запрещённые элементы: получают «*»
 *   allowed_only                разрешены только элементы из списка, остальные указанного типа получают «*»
 *   max_jumps_in_combination    не больше max прыжков в каскаде/секвенции, лишние получают «*»
 *   jump_rotations              ограничение оборотов прыжков: min_rotations / max_rotations,
 *                               scope: "combination" | "solo" | "all". Пример: 1 юн. — каскад 2+2,
 *                               в 2Lo+1T одинарный тулуп получает «*»
 *   max_repeats                 один прыжок/вращение не больше max раз (scope: program | combination);
 *                               by: "type" — прыжки одного типа независимо от оборотов (2T, 3T, 4T — тулупы);
 *                               per_element: true — одинаковые прыжки в одном каскаде (3T+3T) считаются один раз
 *
 * Ойлер (Eu) — прыжок не из списка: не считается в числе прыжков каскада/комбинации.
 *   max_combinations_with_jumps не больше max каскадов, в которых jumps и более прыжков
 *
 * Тип элемента (element_types): jump (любой прыжковый элемент), solo_jump, combination, sequence, spin, step, choreo, lift, twist,
 * throw, death_spiral, pair_spin и др. — категория из шкалы SOV.
 */

export interface Violation {
  rule: string;
  type: string;
  /** Номер элемента (с 0); для required — не задан */
  element?: number;
  /** Номер прыжка внутри каскада (с 0) */
  part?: number;
  message: string;
  /** Элемент/прыжок получает «*» */
  invalidated: boolean;
}

export interface VerificationResult {
  violations: Violation[];
  /** Записи элементов после верификации, со «*» на незасчитанных */
  elements: string[];
}

interface Item {
  index: number;
  type: string;
  parts: { code: string; family: string; invalid: boolean; rotations: number | null }[];
  markers: Set<string>;
}

const isEuler = (code: string) => /^[0-9]?Eu/.test(code);
/** Тип прыжка без оборотов: 3Lz< -> Lz */
const jumpType = (fam: string) => fam.replace(/^[0-9]/, '');

function rotations(code: string): number | null {
  return isJumpCode(code) ? Number(code[0]) : null;
}

function classify(season: Season, discipline: Discipline, raw: string, index: number): Item {
  const p = parseElement(raw, season.scoring.invalid_marker);
  const parts = p.parts.map((x) => ({ code: x.code, family: family(x.code), invalid: x.invalid, rotations: rotations(x.code) }));
  let type: string;
  if (p.markers.has('SEQ')) type = 'sequence';
  else if (parts.length > 1 || p.markers.has('COMBO')) type = 'combination';
  else {
    const def = findElement(season, discipline, parts[0].code);
    const cat = def?.category ?? (isJumpCode(parts[0].code) ? 'jump' : 'other');
    type = cat === 'jump' ? 'solo_jump' : cat;
  }
  return { index, type, parts, markers: p.markers };
}

const jumpLike = (t: string) => t === 'solo_jump' || t === 'combination' || t === 'sequence';

/** Тип "jump" — любой прыжковый элемент (сольный, каскад, секвенция) */
const typeOk = (r: VerificationRule, it: Item) =>
  !r.element_types?.length || r.element_types.includes(it.type) || (r.element_types.includes('jump') && jumpLike(it.type));

function nameOk(r: VerificationRule, code: string, fam: string): boolean {
  if (!r.elements?.length) return true;
  const isJump = isJumpCode(code);
  // Для прыжков сравниваем без отметок (2A< считается 2A); остальное — точно или по семейству
  return r.elements.some((e) => (isJump || r.match === 'family' ? family(e) === fam || e === code : e === code));
}

const itemMatches = (r: VerificationRule, it: Item) =>
  typeOk(r, it) && it.parts.some((p) => !p.invalid && nameOk(r, p.code, p.family));

export function verify(season: Season, discipline: Discipline, group: VerificationGroup, elements: string[]): VerificationResult {
  const items = elements.map((e, i) => classify(season, discipline, e, i));
  const violations: Violation[] = [];
  const star = (r: VerificationRule, it: Item, partIdx: number | undefined, message: string) => {
    const targets = partIdx === undefined ? it.parts.map((_, i) => i) : [partIdx];
    let changed = false;
    for (const t of targets) if (!it.parts[t].invalid) { it.parts[t].invalid = true; changed = true; }
    if (changed) violations.push({ rule: r.name, type: r.type, element: it.index, part: partIdx, message, invalidated: true });
  };

  for (const r of group.rules) {
    switch (r.type) {
      case 'forbidden':
        for (const it of items) {
          if (!typeOk(r, it)) continue;
          it.parts.forEach((p, i) => {
            if (!p.invalid && r.elements?.length && nameOk(r, p.code, p.family))
              star(r, it, it.parts.length > 1 ? i : undefined, `${p.code} запрещён в разряде`);
          });
        }
        break;
      case 'allowed_only':
        for (const it of items) {
          if (!typeOk(r, it)) continue;
          it.parts.forEach((p, i) => {
            if (!p.invalid && !nameOk(r, p.code, p.family))
              star(r, it, it.parts.length > 1 ? i : undefined, `${p.code} не входит в список разрешённых`);
          });
        }
        break;
      case 'jump_rotations': {
        const scope = r.scope ?? 'all';
        const min = r.min_rotations ?? 0;
        const max = r.max_rotations ?? 9;
        for (const it of items) {
          if (!jumpLike(it.type)) continue;
          const multi = it.type !== 'solo_jump';
          if ((scope === 'combination' && !multi) || (scope === 'solo' && multi)) continue;
          it.parts.forEach((p, i) => {
            if (p.invalid || p.rotations === null) return;
            if (p.rotations < min || p.rotations > max)
              star(r, it, multi ? i : undefined, `${p.code}: ${p.rotations} об., разрешено ${min}–${max}`);
          });
        }
        break;
      }
      case 'max_jumps_in_combination':
        for (const it of items) {
          if (it.type !== 'combination' && it.type !== 'sequence') continue;
          let n = 0;
          it.parts.forEach((p, i) => {
            if (p.invalid || isEuler(p.code)) return;
            if (++n > (r.max ?? 0)) star(r, it, i, `в каскаде больше ${r.max} прыжков`);
          });
        }
        break;
      case 'max_elements': {
        let n = 0;
        for (const it of items) {
          if (!itemMatches(r, it)) continue;
          if (++n > (r.max ?? 0)) star(r, it, undefined, `больше ${r.max} элементов (${r.name})`);
        }
        break;
      }
      case 'max_repeats': {
        if ((r.scope ?? 'program') === 'combination') {
          for (const it of items) {
            if (it.type !== 'combination' && it.type !== 'sequence') continue;
            const seen = new Map<string, number>();
            it.parts.forEach((p, i) => {
              if (p.invalid || p.rotations === null || !nameOk(r, p.code, p.family)) return;
              const c = (seen.get(p.family) ?? 0) + 1;
              seen.set(p.family, c);
              if (c > (r.max ?? 0)) star(r, it, i, `${p.family} повторён в каскаде больше ${r.max} раз`);
            });
          }
        } else {
          // Прыжки сравниваются по коду (или по типу при by: "type"), вращения — по обозначению без уровня (CCoSp4 = CCoSp3)
          const seen = new Map<string, number>();
          for (const it of items) {
            if (!typeOk(r, it)) continue;
            const inThis = new Set<string>();
            it.parts.forEach((p, i) => {
              if (p.invalid || !nameOk(r, p.code, p.family)) return;
              if (p.rotations === null && (!r.element_types?.length || r.element_types.includes('jump'))) return;
              const key = r.by === 'type' && p.rotations !== null ? jumpType(p.family) : p.family;
              // per_element: одинаковые прыжки внутри одного каскада (3T+3T) считаются за один раз
              if (r.per_element) { if (inThis.has(key)) return; inThis.add(key); }
              const c = (seen.get(key) ?? 0) + 1;
              seen.set(key, c);
              if (c > (r.max ?? 0)) star(r, it, it.parts.length > 1 ? i : undefined, `${key} исполнен больше ${r.max} раз`);
            });
          }
        }
        break;
      }
      case 'max_combinations_with_jumps': {
        let n = 0;
        for (const it of items) {
          if (it.type !== 'combination' && it.type !== 'sequence') continue;
          if (it.parts.filter((p) => !p.invalid && !isEuler(p.code)).length < (r.jumps ?? 0)) continue;
          if (++n > (r.max ?? 0)) star(r, it, undefined, `больше ${r.max} каскадов из ${r.jumps} прыжков`);
        }
        break;
      }
      case 'required': {
        const n = items.filter((it) => itemMatches(r, it)).length;
        if (n < (r.min ?? 1))
          violations.push({ rule: r.name, type: r.type, message: `нет обязательного элемента: ${r.name}`, invalidated: false });
        break;
      }
      default:
        violations.push({ rule: r.name, type: r.type, message: `неизвестный тип правила "${r.type}"`, invalidated: false });
    }
  }

  const mark = season.scoring.invalid_marker;
  const out = items.map((it) => {
    const codes = it.parts.map((p) => p.code + (p.invalid ? mark : ''));
    return [...codes, ...[...it.markers]].join('+');
  });
  return { violations, elements: out };
}
