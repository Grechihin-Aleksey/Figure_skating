import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRules, listRules, segmentsForCategory } from '../src/competition/rules.ts';
import { preferTables } from '../src/competition/results.ts';

test('паттерн-танцы: 1 и 2 сп. разряд — с ключевыми точками, 3 сп. — без', () => {
  const r = loadRules(listRules().at(-1)!.valid_from);
  const pd = (level: string) => segmentsForCategory(r, 'ice_dance', level, 'T').filter((s) => s.type === 'PD');
  for (const l of ['1', '2']) { assert.ok(pd(l).length); for (const s of pd(l)) { assert.equal(s.keypoints, true); assert.deepEqual(preferTables(s), ['pattern_kp', 'pattern']); } }
  assert.ok(pd('3').length);
  for (const s of pd('3')) { assert.equal(s.keypoints, false); assert.deepEqual(preferTables(s), ['pattern', 'pattern_kp']); }
});
