import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cmpVersion, appVersion, localChanges } from '../src/server/updates.ts';

test('сравнение версий', () => {
  assert.equal(cmpVersion('0.6.0', '0.5.9'), 1);
  assert.equal(cmpVersion('0.10.0', '0.9.0'), 1);
  assert.equal(cmpVersion('1.0', '1.0.0'), 0);
  assert.equal(cmpVersion('0.5.0', '0.6.0'), -1);
});

test('версия поднята и описана в changes.json (иначе обновление не будет замечено)', () => {
  const ch = localChanges();
  assert.ok(ch.length, 'changes.json пуст');
  assert.equal(ch[0].version, appVersion(), 'первая запись changes.json должна быть текущей версией из package.json');
  for (let i = 1; i < ch.length; i++) assert.equal(cmpVersion(ch[i - 1].version, ch[i].version), 1, 'версии в changes.json — от новой к старой');
  const lock = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  assert.match(lock.version, /^\d+\.\d+\.\d+$/);
});
