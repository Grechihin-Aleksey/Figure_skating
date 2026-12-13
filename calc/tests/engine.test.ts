import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSeason, findElement, elementFromRow } from '../src/season.ts';
import { scoreElement, scoreSegment } from '../src/scoring.ts';
import { verify } from '../src/verify.ts';

const season = loadSeason(join(import.meta.dirname, '..', 'season', '2026-27'));
const sp = { discipline: 'singles' as const };
const el = (code: string, judges: (number | null)[] = [], secondHalf = false) =>
  scoreElement(season, { code, judges, secondHalf }, sp);

test('шкала 2026/27: новые стоимости из README ФФККР', () => {
  for (const [code, base] of [['FCSp4', 3.8], ['CCoSp4', 4.2], ['StSq4', 4.1], ['3Lz', 5.9], ['3Lz<', 4.72]] as const) {
    assert.equal(findElement(season, 'singles', code)?.base, base, code);
  }
});

test('пример ФФККР: 3Lz+3T+2A с SEQ и REP', () => {
  assert.equal(el('3Lz+3T+2A').base, 13.4);
  assert.equal(el('3Lz+3T+2A+REP').base, 10.72);
  assert.equal(el('3Lz+3T+2A+SEQ').base, 13.4);
  assert.equal(el('3Lz+3T+2A+SEQ+REP').base, 10.72);
});

test('GOE: усечённое среднее значений SOV', () => {
  const r = el('3Lz', [2, 2, 2, 1, 3]);
  assert.equal(r.goe, 1.18);
  assert.equal(r.score, 7.08);
});

test('GOE каскада по самому дорогому прыжку с учётом «<»', () => {
  const r = el('3Lo<+3T', [1, 1, 1]);
  assert.equal(r.goeFrom, '3T'); // 3T = 4.20 дороже 3Lo< = 3.92
  assert.equal(r.goe, 0.42);
});

test('REP не уменьшает GOE', () => {
  assert.equal(el('3Lz+REP', [2, 2, 2]).goe, 1.18);
});

test('бонус второй половины ×1.1', () => {
  assert.equal(el('3Lz', [], true).base, 6.49);
});

test('«*» — прыжок не засчитан', () => {
  assert.equal(el('2Lo+1T*').base, 1.7);
  assert.equal(el('2A*', [3, 3, 3]).score, 0);
});

test('неизвестный элемент — ошибка, а не тихий ноль', () => {
  assert.match(el('7Lz').errors[0], /не найден/);
});

test('дополнительный элемент: GOE по проценту от базы', () => {
  const e = elementFromRow({ discipline: 'singles', category: 'spin', code: 'XSp', base: '1.00', goe_percent: '10' }, 'custom');
  assert.equal(e.goe[3], 0.3);
  assert.equal(e.goe[-5], -0.5);
});

test('дополнительные элементы ФФККР загружены', () => {
  const custom = [...season.elements.values()].flat().filter((e) => e.source === 'custom');
  assert.ok(custom.length > 800);
});

test('танцы: таблица с ключевыми точками и без', () => {
  assert.equal(findElement(season, 'ice_dance', 'FT1SqB', ['pattern_kp'])?.base, 5);
  assert.equal(findElement(season, 'ice_dance', 'FT1SqB', ['pattern'])?.base, 2.5);
});

test('верификация 1 юн.: каскад 2+2, в 2Lo+1T тулуп получает «*»', () => {
  const g = season.verification.get('1 jun')!;
  const v = verify(season, 'singles', g, ['2Lo+1T', '1A', '2T', '2S', '2F', 'CCoSp2', 'SSp1']);
  assert.equal(v.elements[0], '2Lo+1T*');
  assert.ok(v.violations.some((x) => x.element === 0 && x.part === 1 && x.invalidated));
  assert.equal(el(v.elements[0]).base, 1.7);
});

test('верификация: запрещённый прыжок и отсутствие обязательного', () => {
  const g = season.verification.get('1 jun')!;
  const v = verify(season, 'singles', g, ['3T', '2T', '2S', '2F', 'CCoSp2', 'SSp1']);
  assert.equal(v.elements[0], '3T*');
  assert.ok(v.violations.some((x) => x.type === 'required' && x.rule === 'need axel' && !x.invalidated));
});

test('верификация: лишний элемент сверх лимита получает «*»', () => {
  const g = season.verification.get('1 jun')!;
  const v = verify(season, 'singles', g, ['1A', '2T', '2S', '2F', '2Lo', 'CCoSp2', 'SSp1']);
  assert.equal(v.elements[4], '2Lo*'); // пятый прыжковый элемент при лимите 4
});

const vNames = (name: string, els: string[]) => verify(season, 'singles', season.verification.get(name)!, els);
const fsGood = ['3A', '3Lz+3T', '3F+2A+SEQ', '3Lo', '3S', '2A', 'CCoSp4', 'FCSp4', 'ChSp1', 'ChSq1'];

test('2026/27 ПП: чистая программа МС и КМС без нарушений', () => {
  assert.deepEqual(vNames('MS FS', [...fsGood, 'StSq3']).violations, []);
  assert.deepEqual(vNames('KMS FS', fsGood).violations, []);
});

test('2026/27 ПП: дорожка шагов — у МС разрешена, у КМС (юниоры) запрещена', () => {
  assert.equal(vNames('MS FS', [...fsGood, 'StSq3']).elements[10], 'StSq3');
  assert.equal(vNames('KMS FS', [...fsGood, 'StSq3']).elements[10], 'StSq3*');
  assert.ok(vNames('MS FS', fsGood).violations.some((x) => x.rule === 'дорожка шагов'), 'у МС без дорожки — нарушение');
});

test('2026/27 ПП: засчитываются только ChSq1 и ChSp1', () => {
  const v = vNames('KMS FS', ['3A', '3Lz+3T', 'CCoSp4', 'FCSp4', 'ChSp', 'ChSq']);
  assert.ok(v.violations.some((x) => x.rule === 'хореографическое вращение'));
  assert.ok(!vNames('KMS FS', ['3A', 'CCoSp4', 'FCSp4', 'ChSp1']).violations.some((x) => x.rule === 'хореографическое вращение'));
});

test('2026/27 ПП: 6 прыжковых элементов, седьмой получает «*»', () => {
  const v = vNames('KMS FS', [...fsGood.slice(0, 6), '2Lz']);
  assert.equal(v.elements[6], '2Lz*');
});

test('2026/27 ПП: Ойлер не считается в прыжках каскада и разрешён один раз', () => {
  const v = vNames('MS FS', ['3A+Eu+3S', '3Lz+Eu+3F', 'CCoSp4']);
  assert.equal(v.elements[0], '3A+Eu+3S');
  assert.ok(v.elements[1].includes('Eu*'), v.elements[1]);
});

test('2026/27 ПП: прыжок одного типа не больше 3 раз, тройной — не больше 2', () => {
  const v = vNames('MS FS', ['3T', '3T+2T', '2T', '2A']);
  assert.equal(v.elements[2], '2T*'); // четвёртый тулуп
  const w = vNames('MS FS', ['3Lz', '3Lz+2T', '3Lz']);
  assert.equal(w.elements[2], '3Lz*');
});

test('2026/27 КП: Ойлер в каскаде и хореоэлементы запрещены; 3T+3T в каскаде разрешён', () => {
  const v = vNames('MS Women SP', ['2A', '3Lz', '3T+3T', 'FCSp4', 'LSp4', 'CCoSp4', 'StSq3']);
  assert.deepEqual(v.violations, []);
  const w = vNames('MS Women SP', ['2A', '3Lz', '3T+Eu+3S', 'ChSq1']);
  assert.ok(w.elements[2].includes('Eu*'));
  assert.equal(w.elements[3], 'ChSq1*');
});

test('2026/27 КП юниорки: 2A, 2Lz/3Lz, 3A запрещён', () => {
  const v = vNames('KMS Girls SP', ['2A', '3Lz', '2F+2T', 'FCSp4', 'SSp4', 'CCoSp4', 'StSq3']);
  assert.deepEqual(v.violations, []);
  assert.equal(vNames('KMS Girls SP', ['3A', '3Lz', '2F+2T']).elements[0], '3A*');
  assert.ok(vNames('KMS Girls SP', ['2A', '3F', '2F+2T']).violations.some((x) => x.rule === 'двойной или тройной лутц'));
});

test('сегмент: TES + PCS − снижения', () => {
  const r = scoreSegment(season, {
    discipline: 'singles',
    elements: [{ code: '3Lz', judges: [2, 2, 2, 1, 3] }, { code: 'FCSp4', judges: [0, 0, 0, 0, 0] }],
    components: [{ name: 'Композиция', factor: 1.33, marks: [5, 5.25, 5.5, 4.75, 5] }],
    deductions: [{ name: 'Падение', points: -1 }],
  });
  assert.equal(r.tes, 10.88);
  assert.equal(r.components[0].mean, 5.08);
  assert.equal(r.pcs, 6.76);
  assert.equal(r.total, 16.64);
});

test('округление половина вверх, как в ISUCalcFS', async () => {
  const { roundTo } = await import('../src/scoring.ts');
  assert.equal(roundTo(3.5 * 2.67, 2), 9.35);
  assert.equal(roundTo(7.5 * 1.67, 2), 12.53);
  assert.equal(roundTo(-0.345, 2), -0.35);
});

test('3 судьи — без усечения', () => {
  assert.equal(el('ChSq1', [0, 0, 1]).goe, 0.17);
});

test('бонус второй половины: только последние прыжковые элементы', () => {
  const r = scoreSegment(season, {
    discipline: 'singles', segmentType: 'SP', components: [],
    elements: [
      { code: '2A', judges: [], secondHalf: true },
      { code: 'FCSp4', judges: [], secondHalf: true },
      { code: '3Lz', judges: [], secondHalf: true },
    ],
  });
  assert.deepEqual(r.elements.map((e) => e.base), [3.3, 3.8, 6.49]);
});

test('танцы: GOE элемента W+M — сумма частей', () => {
  const w = findElement(season, 'ice_dance', 'SqTwW4')!;
  const m = findElement(season, 'ice_dance', 'SqTwM4')!;
  const r = scoreElement(season, { code: 'SqTwW4+SqTwM4', judges: [2, 2, 2] }, { discipline: 'ice_dance' });
  assert.equal(r.goe, Math.round((w.goe[2] + m.goe[2]) * 100) / 100);
});

test('коэффициент сегмента (паттерн-танец ×0.5)', () => {
  const r = scoreSegment(season, {
    discipline: 'singles', segmentFactor: 0.5, components: [],
    elements: [{ code: '3Lz', judges: [] }],
  });
  assert.equal(r.total, 2.95);
});
