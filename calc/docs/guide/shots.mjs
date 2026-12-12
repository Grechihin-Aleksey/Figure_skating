// Скриншоты для инструкции: реальный вывод команд калка, оформленный как окно терминала,
// и вид файлов сезона. Запуск: node shots.mjs <папка с выводом команд>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// Playwright: npm i -D playwright, или путь к нему в PLAYWRIGHT_MODULE
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

const outDir = join(import.meta.dirname, 'shots');
const src = process.argv[2];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = `
  body{margin:0;padding:24px;background:#e9edf2;font-family:'DejaVu Sans',sans-serif}
  .win{width:860px;border-radius:8px;overflow:hidden;box-shadow:0 6px 24px rgba(0,0,0,.25);background:#0c0c0c}
  .bar{background:#2b2b2b;color:#ddd;font-size:13px;padding:8px 14px;display:flex;gap:8px;align-items:center}
  .dot{width:11px;height:11px;border-radius:50%;display:inline-block}
  pre{margin:0;padding:14px 18px;color:#e6e6e6;font:13.5px/1.45 'DejaVu Sans Mono',monospace;white-space:pre}
  .cmd{color:#7ee787}.hl{color:#ffd866}.bad{color:#ff7b72}
  .file{width:900px;background:#fff;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.2);overflow:hidden}
  .file .bar{background:#f3f3f3;color:#333;border-bottom:1px solid #ddd}
  table{border-collapse:collapse;font:13px 'DejaVu Sans',sans-serif;width:100%}
  th,td{border:1px solid #d0d7de;padding:5px 8px;text-align:left}
  th{background:#eef3f8} td.new{background:#fff6cc}
  .json{background:#1e1e1e;color:#d4d4d4} .json pre{color:#d4d4d4} .k{color:#9cdcfe}.s{color:#ce9178}.n{color:#b5cea8}
  .mark{background:#4a4d16}
`;
const term = (title, cmd, out, rules = []) => {
  let body = esc(out);
  for (const [re, cls] of rules) body = body.replace(re, (m) => `<span class="${cls}">${m}</span>`);
  return `<div class="win"><div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span>&nbsp;${esc(title)}</div><pre><span class="cmd">${esc(cmd)}</span>\n${body}</pre></div>`;
};
const clean = (s) => s.replace(/^\n?> .*\n> .*\n\n?/m, '').trimEnd();
const shots = {
  '01-node-version': term('Терминал', 'C:\\ffkkr\\calc> node --version', readFileSync(join(src, 'node.txt'), 'utf8').trim() + '\nC:\\ffkkr\\calc> npm --version\n' + readFileSync(join(src, 'npm.txt'), 'utf8').trim()),
  '02-npm-test': term('Терминал', 'C:\\ffkkr\\calc> npm test', readFileSync(join(src, 'test.txt'), 'utf8').trim(), [[/# pass \d+|# fail 0/g, 'hl']]),
  '03-score': term('Терминал', 'C:\\ffkkr\\calc> npm run score -- examples\\1jun-fs.json', clean(readFileSync(join(src, 'score.txt'), 'utf8')), [[/^ {2}\*.*$/gm, 'bad'], [/ИТОГО:[^\n]*/g, 'hl']]),
  '04-recalc': term('Терминал', 'C:\\ffkkr\\calc> npm run recalc -- C:\\ISUCalcFS\\NO122026', clean(readFileSync(join(src, 'recalc.txt'), 'utf8')), [[/совпало полностью: \d+/g, 'hl']]),
};

// Дополнительные элементы: вид таблицы
const csvAll = readFileSync(join(import.meta.dirname, '..', '..', 'season', '2026-27', 'custom-elements.csv'), 'utf8').split('\n');
const csv = [csvAll[0], ...csvAll.filter((l) => l.startsWith('singles_pairs') && !/,0\.00,/.test(l.split(',').slice(4, 5).join(',') + ',')).slice(0, 4)];
const cols = ['discipline', 'category', 'code', 'name', 'base', 'goe_percent', 'comment'];
const header = csv[0].split(',');
const rows = csv.slice(1).map((l) => { const c = l.split(','); return cols.map((k) => c[header.indexOf(k)] ?? ''); });
rows.push(['singles_pairs', 'spin', 'USpYF', 'Вращение стоя (юный фигурист)', '0.80', '10', 'новый элемент: GOE посчитается сам']);
shots['05-custom-elements'] = `<div class="file"><div class="bar">custom-elements.csv — Excel / LibreOffice (показаны не все колонки)</div><table><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows.map((r, i) => `<tr>${r.map((c) => `<td class="${i === rows.length - 1 ? 'new' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;

// Верификация: файл 1_jun.json, правило оборотов в каскаде
const v = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'season', '2026-27', 'verification', '1_jun.json'), 'utf8'));
const show = { name: v.name, discipline: v.discipline, segment: v.segment, rules: v.rules.slice(2, 4) };
let js = esc(JSON.stringify(show, null, 2))
  .replace(/(&quot;|")([^"\n]+)\1(?=:)/g, '<span class="k">"$2"</span>')
  .replace(/: "([^"\n]*)"/g, ': <span class="s">"$1"</span>')
  .replace(/: (-?\d+(\.\d+)?)/g, ': <span class="n">$1</span>');
js = js.split('\n').map((l) => (/jump_rotations|min_rotations|max_rotations|каскад 2\+2/.test(l) ? `<span class="mark">${l}</span>` : l)).join('\n');
shots['06-verification'] = `<div class="file json"><div class="bar" style="background:#2d2d2d;color:#ccc;border:0">season\\2026-27\\verification\\1_jun.json — Блокнот / VS Code</div><pre>${js}</pre></div>`;

// Структура папок
shots['07-folders'] = term('Папка программы', 'C:\\ffkkr\\calc> tree /a', `calc
+-- Инструкция.pdf                эта инструкция
+-- package.json                  команды: test, score, recalc
+-- examples\\                     примеры выступлений
+-- season\\
|   \\-- 2026-27\\                  ПАКЕТ СЕЗОНА
|       +-- season.json           коэффициенты: REP, SEQ, бонус, судьи
|       +-- custom-elements.csv   дополнительные элементы
|       +-- elements\\             шкала ISU (из PDF)
|       \\-- verification\\         верификация по разрядам
+-- src\\                          код программы (не трогать)
\\-- tools\\                        импорт PDF, сверка с ISUCalcFS`, [[/ПАКЕТ СЕЗОНА|season\.json|custom-elements\.csv|verification\\\\/g, 'hl']]);

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
for (const [name, html] of Object.entries(shots)) {
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style><div id="c" style="display:inline-block">${html}</div>`);
  await (await page.$('#c')).screenshot({ path: join(outDir, `${name}.png`) });
  console.log('shot', name);
}
await browser.close();
