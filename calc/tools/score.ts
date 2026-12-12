/**
 * Подсчёт одного выступления из JSON-файла с проверкой по верификации разряда.
 *   node tools/score.ts examples/1jun-fs.json [<папка сезона>]
 */
import { readFileSync } from 'node:fs';
import { loadSeason } from '../src/season.ts';
import { scoreSegment } from '../src/scoring.ts';
import { verify } from '../src/verify.ts';
import { seasonDir } from './current-season.ts';

const file = process.argv[2];
if (!file) { console.error('Укажите файл выступления, например: npm run score -- examples/1jun-fs.json'); process.exit(1); }
const input = JSON.parse(readFileSync(file, 'utf8'));
const season = loadSeason(seasonDir(process.argv[3]));
console.log(`Сезон: ${season.title ?? season.season}`);

if (input.verification) {
  const group = season.verification.get(input.verification);
  if (!group) { console.error(`Нет группы верификации "${input.verification}"`); process.exit(1); }
  const v = verify(season, input.discipline, group, input.elements.map((e: { code: string }) => e.code));
  console.log(`Верификация: ${group.name}`);
  if (!v.violations.length) console.log('  нарушений нет');
  for (const x of v.violations) console.log(`  ${x.invalidated ? '*' : '!'} ${x.element !== undefined ? `элемент ${x.element + 1}: ` : ''}${x.message}`);
  input.elements.forEach((e: { code: string }, i: number) => { e.code = v.elements[i]; });
  console.log('');
}

const r = scoreSegment(season, input);
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const num = (x: number, n = 7) => x.toFixed(2).padStart(n);
console.log(`${pad('№', 3)}${pad('Элемент', 18)}${pad('Бонус', 7)}${'База'.padStart(7)}${'GOE'.padStart(7)}${'Судьи'.padStart(14)}${'Итог'.padStart(8)}`);
r.elements.forEach((e, i) => {
  const judges = input.elements[i].judges.map((g: number) => (g > 0 ? `+${g}` : String(g))).join(' ');
  console.log(`${pad(i + 1, 3)}${pad(e.code, 18)}${pad(e.factors.some((f) => f.startsWith('x')) ? 'x' : '', 7)}${num(e.base)}${num(e.goe)}${judges.padStart(14)}${num(e.score, 8)}`);
});
console.log(`${''.padEnd(42)}Техника (TES): ${num(r.tes)}`);
for (const c of r.components) console.log(`${pad(c.name, 30)} среднее ${c.mean.toFixed(2)} × ${c.factor} = ${num(c.score)}`);
console.log(`${''.padEnd(42)}Компоненты (PCS): ${num(r.pcs)}`);
console.log(`${''.padEnd(42)}Снижения: ${num(-r.deductions)}`);
console.log(`${''.padEnd(42)}ИТОГО: ${num(r.total)}`);
if (r.errors.length) { console.log('\nОшибки:'); for (const e of r.errors) console.log('  ' + e); }
