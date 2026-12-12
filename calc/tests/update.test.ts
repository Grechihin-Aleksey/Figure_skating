import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const CALC = join(import.meta.dirname, '..');
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const blob = (p: string) => { const b = readFileSync(p); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };

// Проверка для разработчика перед выпуском версии: CALC_RELEASE_CHECK=1 npm test
test('tools/shipped-hashes.json знает текущие файлы сезонов и правил (иначе: node tools/shipped-hashes.mjs)', { skip: !process.env.CALC_RELEASE_CHECK && 'только перед выпуском' }, () => {
  const shipped: Record<string, string[]> = JSON.parse(readFileSync(join(CALC, 'tools', 'shipped-hashes.json'), 'utf8'));
  for (const d of ['season', 'rules']) for (const f of files(join(CALC, d))) {
    const rel = relative(CALC, f).split('\\').join('/');
    assert.ok(shipped[rel]?.includes(blob(f)), `нет отпечатка ${rel}`);
  }
});
