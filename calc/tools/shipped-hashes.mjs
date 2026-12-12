// Отпечатки всех версий файлов season/ и rules/, когда-либо выпущенных в репозитории.
// По ним обновление из ZIP отличает файлы, которые пользователь менял, от старых файлов программы.
//   node tools/shipped-hashes.mjs        — пересчитать tools/shipped-hashes.json (перед выпуском версии)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const out = {};
for (const commit of git('rev-list', 'HEAD', '--', 'calc/season', 'calc/rules').split('\n').filter(Boolean)) {
  for (const line of git('ls-tree', '-r', commit, '--', 'calc/season', 'calc/rules').split('\n').filter(Boolean)) {
    const [meta, path] = line.split('\t');
    const sha = meta.split(' ')[2];
    const rel = path.replace(/^calc\//, '');
    (out[rel] ??= []).includes(sha) || out[rel].push(sha);
  }
}
// текущие (рабочие) файлы тоже — чтобы список был полным до коммита
for (const line of git('ls-files', '-s', '--', 'calc/season', 'calc/rules').split('\n').filter(Boolean)) {
  const [meta, path] = line.split('\t');
  const rel = path.replace(/^calc\//, '');
  const sha = meta.split(' ')[1];
  (out[rel] ??= []).includes(sha) || out[rel].push(sha);
}
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
writeFileSync(join(import.meta.dirname, 'shipped-hashes.json'), JSON.stringify(sorted, null, 1) + '\n');
console.log(`${Object.keys(sorted).length} файлов`);
