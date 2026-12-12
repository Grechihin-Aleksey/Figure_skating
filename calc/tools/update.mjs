// Обновление Калка с GitHub. Запускается файлами «Обновить Калк.cmd» (Windows) и «Обновить Калк.command» (Mac).
//
// Ваши данные не теряются:
//  - data/ (соревнования и справочники) не трогается никогда;
//  - season/ и rules/ перед обновлением копируются в backup/<дата-время>/;
//    файлы, которые вы меняли, остаются вашими, новые сезоны и редакции из обновления добавляются.
//
// Способ выбирается сам:
//  1) папка скачана через git / GitHub Desktop (есть .git) — git pull;
//  2) папка из ZIP-архива — скачивается свежий архив и заменяет файлы программы.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, cpSync, readdirSync, rmSync, readFileSync, writeFileSync, statSync, mkdtempSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const REPO = process.env.CALC_REPO || 'Grechihin-Aleksey/Figure_skating';
const BRANCH = process.env.CALC_BRANCH || 'main';
const CALC = process.env.CALC_DIR || join(import.meta.dirname, '..');
const ROOT = join(CALC, '..');
/** Папки с правками пользователя */
const USER_DIRS = ['season', 'rules'];
/** Не трогаются при обновлении */
const KEEP = new Set(['data', 'backup', 'node_modules', '.git']);

const log = (...a) => console.log(...a);
/** Отпечаток файла как в git (blob) — сравнивается с tools/shipped-hashes.json */
const blob = (p) => { const b = readFileSync(p); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
const hash = (p) => (existsSync(p) ? createHash('sha1').update(readFileSync(p)).digest('hex') : '');
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
const version = () => { try { return JSON.parse(readFileSync(join(CALC, 'package.json'), 'utf8')).version; } catch { return '?'; } };

/** Все файлы папки (относительные пути через /) */
function files(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name), base) : [relative(base, join(dir, e.name)).split('\\').join('/')]));
}

function backup() {
  const dir = join(CALC, 'backup', stamp());
  for (const d of USER_DIRS) if (existsSync(join(CALC, d))) cpSync(join(CALC, d), join(dir, d), { recursive: true });
  log(`Копия сезонов и правил: ${relative(CALC, dir)}`);
}

// ---------- git ----------
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const hasGit = () => spawnSync('git', ['--version']).status === 0;

function updateGit() {
  log('Обновляю через git…');
  const before = git('rev-parse', 'HEAD');
  let stashed = false;
  if (git('status', '--porcelain', '--untracked-files=no')) {
    git('stash', 'push', '-m', 'Калк: правки перед обновлением');
    stashed = true;
  }
  try {
    git('fetch', 'origin', BRANCH);
    git('merge', '--ff-only', 'FETCH_HEAD');
  } catch (e) {
    if (stashed) spawnSync('git', ['stash', 'pop'], { cwd: ROOT });
    throw new Error('Не удалось получить обновление: ' + String(e.stderr || e.message).trim());
  }
  if (stashed) {
    const r = spawnSync('git', ['stash', 'pop'], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) {
      // Правки пользователя пересеклись с обновлением: в спорных файлах оставляем версию пользователя
      const conflicted = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
      for (const f of conflicted) git('checkout', '--theirs', '--', f);
      git('reset', '-q');
      git('stash', 'drop');
      log(`Ваши правки совпали с изменениями в обновлении (${conflicted.length} файл.): оставлены ваши версии. Копия — в папке backup.`);
    }
  }
  return before !== git('rev-parse', 'HEAD');
}

// ---------- ZIP ----------
async function updateZip() {
  const tmp = mkdtempSync(join(tmpdir(), 'calc-update-'));
  try {
    const zip = join(tmp, 'calc.zip');
    if (process.env.CALC_ZIP_FILE) cpSync(process.env.CALC_ZIP_FILE, zip); // для проверки обновления без сети
    else {
      log('Скачиваю последнюю версию с GitHub…');
      const r = await fetch(`https://codeload.github.com/${REPO}/zip/refs/heads/${BRANCH}`);
      if (!r.ok) throw new Error(`GitHub ответил ${r.status}. Проверьте интернет.`);
      writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    }
    // Распаковка: tar (Windows 10+ и macOS умеют zip), иначе unzip или PowerShell
    const tries = [['tar', ['-xf', zip, '-C', tmp]], ['unzip', ['-q', '-o', zip, '-d', tmp]],
      ['powershell', ['-NoProfile', '-Command', `Expand-Archive -Force -LiteralPath '${zip}' -DestinationPath '${tmp}'`]]];
    if (!tries.some(([cmd, args]) => spawnSync(cmd, args, { encoding: 'utf8' }).status === 0)) throw new Error('Не удалось распаковать архив');
    const top = readdirSync(tmp).find((d) => d !== 'calc.zip' && statSync(join(tmp, d)).isDirectory());
    const src = join(tmp, top, 'calc');
    if (!existsSync(join(src, 'package.json'))) throw new Error('В архиве нет папки calc');

    // Файл сезона или правил заменяется, только если это одна из выпущенных версий программы (пользователь его не менял)
    const shippedPath = join(src, 'tools', 'shipped-hashes.json');
    const shipped = existsSync(shippedPath) ? JSON.parse(readFileSync(shippedPath, 'utf8')) : {};
    const untouched = (rel, p) => (shipped[rel] ?? []).includes(blob(p));
    let kept = 0, removed = 0;
    for (const e of readdirSync(src, { withFileTypes: true })) {
      if (KEEP.has(e.name)) continue;
      const from = join(src, e.name), to = join(CALC, e.name);
      if (USER_DIRS.includes(e.name)) {
        const fresh = new Set(files(from));
        for (const f of fresh) {
          const rel = `${e.name}/${f}`, dst = join(to, f);
          if (existsSync(dst) && blob(dst) !== blob(join(from, f)) && !untouched(rel, dst)) { kept++; continue; }
          mkdirSync(dirname(dst), { recursive: true });
          cpSync(join(from, f), dst);
        }
        // файлы, которые программа раньше выпускала, а теперь убрала (и пользователь их не менял)
        for (const f of files(to)) if (!fresh.has(f) && untouched(`${e.name}/${f}`, join(to, f))) { rmSync(join(to, f)); removed++; }
        continue;
      }
      rmSync(to, { recursive: true, force: true });
      cpSync(from, to, { recursive: true });
    }
    if (kept) log(`Ваши изменённые файлы сезонов и правил оставлены как есть: ${kept}. Копия старых — в папке backup.`);
    void removed;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return true;
}

async function main() {
  const v0 = version();
  log(`Калк ФФККР: обновление (сейчас версия ${v0})`);
  const lockBefore = hash(join(CALC, 'package-lock.json'));
  backup();
  const changed = existsSync(join(ROOT, '.git')) && hasGit() ? updateGit() : await updateZip();
  if (!process.env.CALC_SKIP_NPM && (hash(join(CALC, 'package-lock.json')) !== lockBefore || !existsSync(join(CALC, 'node_modules', 'electron', 'dist')))) {
    log('Обновляю компоненты (npm install), это может занять пару минут…');
    const r = spawnSync('npm', ['install'], { cwd: CALC, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) throw new Error('npm install завершился с ошибкой. Проверьте интернет и запустите обновление ещё раз.');
  }
  log(changed && version() !== v0 ? `Готово: версия ${v0} → ${version()}.` : changed ? `Готово, версия ${version()}.` : `Обновлений нет, у вас последняя версия ${version()}.`);
  log('Соревнования и справочники (папка data) не тронуты.');
}

main().catch((e) => { console.error('Ошибка: ' + e.message); process.exitCode = 1; });
