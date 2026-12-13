/**
 * Разовый перенос настроек ФФККР из ISUCalcFS (Segment_Setup.xml) в редакцию правил калка.
 *   node tools/build-rules.ts <Segment_Setup.xml> <valid_from YYYY-MM-DD>
 * Результат: rules/<valid_from>/rules.json. Дальше файл правится в программе (страница «Правила и ЕВСК»).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DED_RU, DED_VALUES, DED_BY } from '../src/competition/rules.ts';

const [xmlPath, validFrom = '2024-10-31'] = process.argv.slice(2);
const xml = readFileSync(xmlPath, 'utf8').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const attrs = (s: string) => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2].trim()]));


const DISC: Record<string, string> = { S: 'singles', P: 'pairs', D: 'ice_dance', T: 'synchro' };
const SHORT: Record<string, string> = { SP: 'КП', FS: 'ПП', RD: 'РТ', FD: 'ПТ', PD: '1ОТ', EL: 'ЭМ' };
const TYPE: Record<string, string> = { S: 'SP', F: 'FS', D: 'PD', C: 'PD', Q: 'EL' };

const presets = [];
/** «ISU rules» в ISUCalcFS — встроенная проверка; у нас её роль играют разряды верификации сезона МС/КМС */
function isuRulesGroup(level: string, gender: string): string {
  const map: Record<string, string> = { 'S|F': 'MS Women SP', 'S|M': 'MS Men SP', 'J|F': 'KMS Girls SP', 'J|M': 'KMS Boys SP' };
  return map[`${level}|${gender}`] ?? 'ISU rules';
}
for (const m of xml.matchAll(/<Segment_Setup ([^>]*)>([\s\S]*?)<\/Segment_Setup>/g)) {
  const h = attrs(m[1]);
  const p = attrs(/<Segment_Parameter ([^>]*)\/>/.exec(m[2])![1]);
  const deds = [...m[2].matchAll(/<Deduction ([^>]*)\/>/g)].map((d) => attrs(d[1]));
  const disc = DISC[h.Cat_Type];
  let type = TYPE[h.Scp_Type];
  if (disc === 'ice_dance' && type === 'SP') type = 'RD';
  if (disc === 'ice_dance' && type === 'FS') type = 'FD';
  presets.push({
    discipline: disc, level: h.Cat_Level, gender: h.Cat_Gender, type,
    name: p.Scp_Name, short: SHORT[type],
    factor: Number(p.Scp_Factor), time: Number(p.Prf_Time), time_2nd_half: Number(p.Prf_Time_2ndHalf || 0),
    factor_2nd_half: Number(p.Factor_2ndHalf || 1), keypoints: h.Scp_Type === 'D' || undefined, count: type === 'PD' ? 2 : undefined,
    verification: p.VerificationGroup === 'No verification' ? '' : p.VerificationGroup === 'ISU rules' ? isuRulesGroup(h.Cat_Level, h.Cat_Gender) : p.VerificationGroup,
    components: [...m[2].matchAll(/<Component ([^>]*)\/>/g)].map((c) => attrs(c[1])).map((c) => ({ name: c.Com_Name, short: c.Com_Short_Name, factor: Number(c.Com_Factor) })),
    deductions: deds.map((d) => ({ name: DED_RU[d.Ded_Name] ?? d.Ded_Name, factor: Number(d.Ded_Factor), enteredBy: DED_BY[d.Ded_Edit] ?? '', values: DED_VALUES[d.Ded_ValCat] ?? '' })),
    majority: deds.map((d, i) => [Number(d.Ded_Majority || 0), i + 1]).filter(([k]) => k > 0).sort((a, b) => a[0] - b[0]).map(([, i]) => i),
    priority: p.Mark_Prio === '1' ? 'tes' : 'pcs', component_factor: Number(p.General_Component_Factor || 1), dance_lift_factor: Number(p.Factor_BaseValue2 || 1),
    time_tolerance: 10,
  });
}

const YOUTH = [
  { name: 'юноши, девушки', m: 'юноши', f: 'девушки', ages: '11-17' },
  { name: 'мальчики, девочки', m: 'мальчики', f: 'девочки', ages: '8-12' },
  { name: 'мальчики, девочки', m: 'мальчики', f: 'девочки', ages: '6-9' },
];
const ADULT = { name: 'мужчины, женщины', m: 'мужчины', f: 'женщины', ages: '16+' };
const JUNIOR = { name: 'юниоры, юниорки', m: 'юниоры', f: 'юниорки', ages: '13-19' };
const PAIR_JUN = { name: 'юниоры, юниорки', m: 'юниоры', f: 'юниорки', ages: '13-21 / 13-19' };
const PAIR_YOUTH = { name: 'юноши, девушки', m: 'юноши', f: 'девушки', ages: '11-19 / 11-17' };
const SYN_YOUTH = { name: 'юноши, девушки', m: 'юноши', f: 'девушки', ages: '10-15' };

const rules = {
  valid_from: validFrom,
  title: 'ЕВСК 2023–2026 (ред. 31.10.2024), Правила вида спорта (16.10.2024)',
  note: 'Редакция действует с даты valid_from до начала следующей. Соревнование берёт редакцию по дате начала. Изменения ЕВСК вносите новой редакцией.',
  levels: [
    { code: 'S', name: 'МС', full: 'Мастер спорта' },
    { code: 'J', name: 'КМС', full: 'Кандидат в мастера спорта' },
    { code: '1', name: '1-й спортивный разряд', full: 'Первый спортивный разряд' },
    { code: '2', name: '2-й спортивный разряд', full: 'Второй спортивный разряд' },
    { code: '3', name: '3-й спортивный разряд', full: 'Третий спортивный разряд' },
    { code: '4', name: '1-й юношеский разряд', full: 'Первый юношеский спортивный разряд' },
    { code: '5', name: '2-й юношеский разряд', full: 'Второй юношеский спортивный разряд' },
    { code: '6', name: '3-й юношеский разряд', full: 'Третий юношеский спортивный разряд' },
    { code: 'u', name: 'Юный фигурист', full: 'Юный фигурист' },
    { code: 'm', name: 'Младшая спецпрограмма', full: 'Младшая специальная программа' },
    { code: 's', name: 'Старшая спецпрограмма', full: 'Старшая специальная программа' },
  ],
  age_groups: {
    singles: { S: [ADULT], J: [JUNIOR, YOUTH[0]], 1: YOUTH.slice(0, 2), 2: YOUTH, 3: YOUTH, 4: YOUTH, 5: YOUTH, 6: YOUTH, u: YOUTH.slice(1), m: YOUTH.slice(0, 2), s: YOUTH.slice(0, 2) },
    pairs: { S: [ADULT], J: [PAIR_JUN, PAIR_YOUTH], 1: [PAIR_YOUTH], 2: [PAIR_YOUTH] },
    ice_dance: { S: [ADULT], J: [PAIR_JUN, PAIR_YOUTH], 1: [PAIR_YOUTH], 2: [PAIR_YOUTH], 3: [PAIR_YOUTH, YOUTH[1], YOUTH[2]] },
    synchro: { S: [ADULT], J: [JUNIOR, SYN_YOUTH], 1: [SYN_YOUTH], 2: [SYN_YOUTH] },
  },
  /** п. 13.3: первая подходящая строка. levels пусто — любой разряд; types пусто — любой сегмент */
  warmup: [
    { discipline: 'singles', types: ['EL'], levels: [], minutes: 7.5, max: 7, note: 'Соревнования по элементам' },
    { discipline: 'singles', types: [], levels: ['3', '4', '5', '6', 'u'], minutes: 5, max: 8, note: 'Юношеские разряды и 3-й спортивный' },
    { discipline: 'singles', types: [], levels: [], minutes: 6, max: 6 },
    { discipline: 'pairs', types: [], levels: [], minutes: 6, max: 4 },
    { discipline: 'ice_dance', types: ['PD'], levels: [], minutes: 3, max: 6 },
    { discipline: 'ice_dance', types: ['FD'], levels: ['1', '2', '3'], minutes: 3, max: 5, note: 'Произвольный танец, спортивные разряды' },
    { discipline: 'ice_dance', types: [], levels: [], minutes: 5, max: 5 },
    { discipline: 'synchro', types: ['FS'], levels: [], minutes: 2, max: 5 },
    { discipline: 'synchro', types: [], levels: [], minutes: 2, max: 6 },
  ],
  /** Параметры расчёта времени по умолчанию (секунды); меняются в расписании каждого сегмента */
  timing: { intro: 120, judging: 30, judging_last: 60, between: 20, resurface: 900, victory: 0 },
  presets,
};
const dir = join(import.meta.dirname, '..', 'rules', validFrom);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'rules.json'), JSON.stringify(rules, null, 1) + '\n');
console.log(`${presets.length} шаблонов сегментов -> ${join(dir, 'rules.json')}`);
