/**
 * Разбор записи исполненного элемента, как её вводит техническая бригада:
 *   "3Lz+3T"          каскад
 *   "3Lz+2A+SEQ"      секвенция
 *   "3Lz+3T+REP"      повтор (ФФККР: SEQ и REP могут стоять вместе)
 *   "3F!<+2T*"        «*» — элемент/прыжок не засчитан (стоимость 0)
 *   "CCoSp4V"         вращение с пониженной стоимостью — отдельный код SOV
 */
export const MARKERS = ['SEQ', 'REP', 'COMBO'] as const;
export type Marker = (typeof MARKERS)[number];

export interface ParsedPart {
  code: string;
  invalid: boolean;
}

export interface ParsedElement {
  raw: string;
  parts: ParsedPart[];
  markers: Set<Marker>;
  /** Элемент целиком отмечен «*» */
  invalid: boolean;
}

export function parseElement(raw: string, invalidMarker = '*'): ParsedElement {
  const tokens = raw.trim().split('+').map((t) => t.trim()).filter(Boolean);
  const markers = new Set<Marker>();
  const parts: ParsedPart[] = [];
  for (const t of tokens) {
    if ((MARKERS as readonly string[]).includes(t.toUpperCase())) {
      markers.add(t.toUpperCase() as Marker);
      continue;
    }
    const invalid = t.endsWith(invalidMarker);
    parts.push({ code: invalid ? t.slice(0, -invalidMarker.length) : t, invalid });
  }
  if (parts.length === 0) throw new Error(`Пустой элемент: "${raw}"`);
  return { raw, parts, markers, invalid: parts.length === 1 && parts[0].invalid };
}

const JUMP = /^([1-5])(Lz|Lo|Eu|T|S|F|A)/;

/** Семейство элемента: прыжок без отметок (3Lz< -> 3Lz), остальное без уровня и V (FCSp4V -> FCSp). */
export function family(code: string): string {
  const j = code.match(JUMP);
  if (j) return j[0];
  return code.replace(/V$/, '').replace(/(B|[1-4])$/, '');
}

export function isJumpCode(code: string): boolean {
  return JUMP.test(code);
}
