/**
 * Пересчёт соревнования ISUCalcFS новым калком и сверка с сохранёнными итогами.
 *   node tools/recalc-isucalcfs.ts <папка соревнования> [<папка сезона>]
 */
import { loadSeason } from '../src/season.ts';
import { recalcCompetition } from '../src/isucalcfs/recalc.ts';
import { seasonDir } from './current-season.ts';

const [dir, seasonArg] = process.argv.slice(2);
const r = recalcCompetition(loadSeason(seasonDir(seasonArg)), dir);
console.log(`Выступлений: ${r.total}, совпало полностью: ${r.ok}`);
console.log('Расхождения:', r.counts);
console.log(r.samples.slice(0, Number(process.env.SHOW ?? 40)).join('\n'));
