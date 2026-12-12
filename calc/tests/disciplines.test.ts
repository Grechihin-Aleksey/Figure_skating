import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSeason, findElement } from '../src/season.ts';
import { splitSinglesPairs } from '../src/disciplines.ts';
import { parseSov, byDiscipline } from '../src/import/sov.ts';

const season = loadSeason(join(import.meta.dirname, '..', 'season', '2026-27'));

test('одиночное и парное катание — разные дисциплины со своими элементами', () => {
  assert.equal(findElement(season, 'singles', '3Lz')?.base, 5.9);
  assert.equal(findElement(season, 'pairs', '3Lz')?.base, 5.9);
  assert.ok(findElement(season, 'pairs', 'BoDs4'));
  assert.equal(findElement(season, 'singles', 'BoDs4'), undefined);
  assert.equal(findElement(season, 'singles', '3LzTh'), undefined);
  assert.ok(findElement(season, 'pairs', 'ChPLi1'));
  assert.equal(findElement(season, 'singles', 'ChPLi1'), undefined);
});

test('разделение общей таблицы ISU', () => {
  assert.deepEqual(splitSinglesPairs('jump', '2A'), ['singles', 'pairs']);
  assert.deepEqual(splitSinglesPairs('lift', '5ALi4'), ['pairs']);
  assert.deepEqual(splitSinglesPairs('choreo', 'ChSp1'), ['singles']);
  assert.deepEqual(splitSinglesPairs('choreo', 'ChSq1'), ['singles', 'pairs']);
});

test('разбор строк PDF со стоимостями', () => {
  const rows = parseSov([
    'Прыжки',
    '3Lz  -2,95  -2,36  -1,77  -1,18  -0,59  5,90  0,59  1,18  1,77  2,36  2,95',
    'Тодесы',
    'BoDs4  -2,40  -1,92  -1,44  -0,96  -0,48  4,80  0,48  0,96  1,44  1,92  2,40',
  ], 'singles_pairs');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].base, '5.90');
  assert.equal(rows[0]['goe-5'], '-2.95');
  const d = byDiscipline(rows);
  assert.deepEqual(d.get('singles')!.map((r) => r.code), ['3Lz']);
  assert.deepEqual(d.get('pairs')!.map((r) => r.code), ['3Lz', 'BoDs4']);
});
