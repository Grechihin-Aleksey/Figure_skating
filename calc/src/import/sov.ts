/**
 * Импорт шкалы стоимостей (SOV) ISU/ФФККР из PDF: текст PDF -> строки CSV пакета сезона.
 * Тот же разбор, что в tools/sov_import.py, но без Python: текст достаётся через pdf.js.
 */
import { splitSinglesPairs, type Discipline } from '../disciplines.ts';

/** Дисциплина таблицы PDF: у ISU одиночное и парное катание в одной таблице */
export type SovTable = 'singles_pairs' | 'ice_dance' | 'synchro';

export const SOV_COLUMNS = ['discipline', 'category', 'section', 'group', 'code', 'name', 'base',
  'goe-5', 'goe-4', 'goe-3', 'goe-2', 'goe-1', 'goe+1', 'goe+2', 'goe+3', 'goe+4', 'goe+5'] as const;
export type SovRow = Record<(typeof SOV_COLUMNS)[number], string>;

const NUM = String.raw`-?\d+,\d+`;
const ROW = new RegExp(String.raw`^(?<head>.*?)(?<code>\S+)\s+(?<nums>(?:${NUM}\s+){10}${NUM})\s*$`);
const SKIP = /^\s*(-\s?5|50%|Element Name|\d+\s*$)/;
// В PDF иногда попадаются русские буквы, похожие на латинские (3А вместо 3A)
const LOOK_FROM = 'АВСЕНКМОРТХаеосрух', LOOK_TO = 'ABCEHKMOPTXaeocpyx';
const latin = (s: string) => [...s].map((c) => { const i = LOOK_FROM.indexOf(c); return i < 0 ? c : LOOK_TO[i]; }).join('');
const num = (s: string) => Number(s.replace(',', '.'));

const CATEGORY: [string, string][] = [
  ['Прыжки', 'jump'], ['Вращ', 'spin'], ['Прыжок во вращение', 'spin'], ['Комбинация вращений', 'spin'],
  ['Дорожка', 'step'], ['Хореограф', 'choreo'], ['Группа', 'lift'], ['Поддержк', 'lift'],
  ['Подкрутки', 'twist'], ['Выбросы', 'throw'], ['Тодесы', 'death_spiral'], ['Парные вращения', 'pair_spin'],
  ['Комбинации парных', 'pair_spin'], ['Обводка', 'pivot'],
];

function category(d: SovTable, section: string, code: string): string {
  if (d === 'singles_pairs') {
    if (code.startsWith('Ch')) return 'choreo';
    for (const [p, c] of CATEGORY) if (section.startsWith(p)) return c;
  }
  if (d === 'ice_dance') return section.includes('WITH KEY POINT') ? 'pattern_kp' : section.includes('PATTERN') ? 'pattern' : 'dance';
  if (d === 'synchro') return section.replace(/^\d+\.\s*/, '').toLowerCase();
  return 'other';
}

/** Разбор строк текста PDF в строки таблицы элементов. */
export function parseSov(lines: string[], d: SovTable): SovRow[] {
  const rows: SovRow[] = [];
  let section = '', sub = '';
  for (const line of lines) {
    if (!line.trim() || SKIP.test(line)) continue;
    const m = ROW.exec(line);
    if (!m) {
      const h = line.trim();
      if (d === 'ice_dance' && /^\d+\. SCALES OF VALUES/.test(h)) { section = h; sub = ''; }
      else if (d === 'ice_dance' && /^\d+\.\s/.test(h)) sub = h.replace(/^\d+\.\s*/, '');
      else if (d !== 'ice_dance' && !h.startsWith('Примечания') && !h.startsWith('Обозначения') && h.length < 90) {
        if (d !== 'synchro' || /^\d+\./.test(h)) { section = h; sub = ''; } else sub = h;
      }
      continue;
    }
    let head = m.groups!.head.trim().replace(/\s+/g, ' ');
    let code = latin(m.groups!.code);
    const lvl = /^Уровень\s+(\S+)\s+(\S+)$/.exec(head);
    if (d === 'synchro' && lvl && (code === '-' || /^(pi|s)[B1-4]$/.test(code))) {
      // Пересечение/NHE: строка таблицы = уровень элемента; код = буквы + уровень (I7, NHE12)
      const [, level, part] = lvl;
      const feature = code === '-' ? '' : code;
      head = `Уровень ${level}: ${part}` + (feature ? ` + ${feature}` : '');
      code = part.replace(/[B1-4]$/, '') + level;
    }
    const v = m.groups!.nums.trim().split(/\s+/).map(num);
    const goe = [...v.slice(0, 5), ...v.slice(6)];
    const steps = ['goe-5', 'goe-4', 'goe-3', 'goe-2', 'goe-1', 'goe+1', 'goe+2', 'goe+3', 'goe+4', 'goe+5'] as const;
    const row = { discipline: d, category: category(d, section, code), section, group: sub, code, name: head, base: v[5].toFixed(2) } as SovRow;
    steps.forEach((s, i) => { row[s] = goe[i].toFixed(2); });
    rows.push(row);
  }
  return rows;
}

/** Текст PDF построчно (строки собираются из фрагментов по вертикали). Нужен пакет pdfjs-dist. */
export async function pdfLines(data: Uint8Array): Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    type Item = { x: number; w: number; y: number; s: string };
    const items: Item[] = (tc.items as { str: string; transform: number[]; width: number }[])
      .filter((it) => it.str?.trim())
      .map((it) => ({ x: it.transform[4], w: it.width, y: it.transform[5], s: it.str.trim() }));
    const lines: { y: number; items: Item[] }[] = [];
    const small = (i: Item) => /^[a-zа-я]{1,3}$/.test(i.s); // надстрочные st/nd/rd/th
    for (const it of items.filter((i) => !small(i))) {
      let l = lines.find((l) => Math.abs(l.y - it.y) <= 2);
      if (!l) lines.push((l = { y: it.y, items: [] }));
      l.items.push(it);
    }
    for (const it of items.filter(small)) {
      let l = lines.find((l) => Math.abs(l.y - it.y) <= 2)
        ?? lines.filter((l) => Math.abs(l.y - it.y) <= 6).sort((a, b) => Math.abs(a.y - it.y) - Math.abs(b.y - it.y))[0];
      if (!l) lines.push((l = { y: it.y, items: [] }));
      l.items.push(it);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      const its = l.items.sort((a, b) => a.x - b.x);
      out.push(its.map((i, k) => (k && i.x - (its[k - 1].x + its[k - 1].w) < 1 ? '' : k ? '  ' : '') + i.s).join(''));
    }
  }
  return out;
}

/** Детектор дисциплины по тексту PDF. */
export function guessTable(lines: string[]): SovTable | undefined {
  const t = lines.slice(0, 40).join(' ').toUpperCase();
  if (t.includes('СИНХРОН') || t.includes('SYNCHRONIZED')) return 'synchro';
  if (t.includes('ТАНЦ') || t.includes('ICE DANCE')) return 'ice_dance';
  if (t.includes('ОДИНОЧН') || t.includes('ПАРН') || t.includes('SINGLE')) return 'singles_pairs';
  return undefined;
}

/** Разложить строки таблицы по дисциплинам: общая таблица ISU делится на одиночное и парное катание. */
export function byDiscipline(rows: SovRow[]): Map<Discipline, SovRow[]> {
  const out = new Map<Discipline, SovRow[]>();
  for (const r of rows) {
    const ds: Discipline[] = r.discipline === 'singles_pairs' ? splitSinglesPairs(r.category, r.code) : [r.discipline as Discipline];
    for (const d of ds) {
      if (!out.has(d)) out.set(d, []);
      out.get(d)!.push({ ...r, discipline: d });
    }
  }
  return out;
}

export function toCsv(rows: Record<string, string>[], columns: readonly string[]): string {
  const q = (v = '') => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [columns.join(','), ...rows.map((r) => columns.map((c) => q(r[c])).join(','))].join('\n') + '\n';
}
