/**
 * Пересчёт соревнования ISUCalcFS новым калком и сверка с сохранёнными итогами.
 *   node tools/recalc-isucalcfs.ts <папка соревнования> [<папка сезона>]
 */
import { join } from 'node:path';
import { loadSeason } from '../src/season.ts';
import { scoreSegment } from '../src/scoring.ts';
import { readCompetition } from '../src/isucalcfs/competition.ts';

const [dir, seasonDir = join(import.meta.dirname, '..', 'season', '2026-27')] = process.argv.slice(2);
const season = loadSeason(seasonDir);
const perf = readCompetition(dir);
const eq = (a: number, b: number) => Math.abs(a - b) < 0.005;

let ok = 0;
const counts = { base: 0, goe: 0, tes: 0, pcs: 0, total: 0, notFound: 0 };
const samples: string[] = [];
for (const p of perf) {
  const r = scoreSegment(season, p.input);
  let good = true;
  r.elements.forEach((e, i) => {
    const s = p.stored.elements[i];
    // ISUCalcFS иногда не сохраняет построчные значения элементов (оценка и итог = 0), хотя TES посчитан
    const notStored = s.score === 0 && s.goe === 0 && s.base > 0;
    if (e.errors.length) { counts.notFound++; good = false; samples.push(`[${p.prfId}] ${e.code}: ${e.errors.join('; ')}`); return; }
    if (!eq(e.base, s.base)) { counts.base++; good = false; samples.push(`[${p.prfId}] ${p.category} / ${p.segment}: ${e.code} база ${e.base} ≠ ${s.base}`); }
    else if (!notStored && !eq(e.goe, s.goe)) { counts.goe++; good = false; samples.push(`[${p.prfId}] ${p.category} / ${p.segment}: ${e.code} GOE ${e.goe} ≠ ${s.goe}`); }
  });
  if (!eq(r.tes, p.stored.tes)) { counts.tes++; good = false; samples.push(`[${p.prfId}] ${p.category} / ${p.segment}: TES ${r.tes} ≠ ${p.stored.tes}`); }
  if (!eq(r.pcs, p.stored.pcs)) { counts.pcs++; good = false; samples.push(`[${p.prfId}] ${p.category} / ${p.segment}: PCS ${r.pcs} ≠ ${p.stored.pcs} ${JSON.stringify(r.components.map((c) => [c.mean, c.factor]))}`); }
  if (!eq(r.total, p.stored.total)) { counts.total++; good = false; samples.push(`[${p.prfId}] ${p.category} / ${p.segment}: итог ${r.total} ≠ ${p.stored.total} (снижения ${r.deductions} / ${p.stored.deductions})`); }
  if (good) ok++;
}
console.log(`Выступлений: ${perf.length}, совпало полностью: ${ok}`);
console.log('Расхождения:', counts);
const uniq = [...new Set(samples)];
console.log(uniq.slice(0, Number(process.env.SHOW ?? 40)).join('\n'));
