// Скриншоты окон калка для инструкции. Ничего не сохраняет в сезон.
//   node docs/guide/shots.mjs <PDF шкалы одиночного/парного> <папка турнира ISUCalcFS>
// Playwright: npm i -D playwright, или путь к нему в PLAYWRIGHT_MODULE
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const { startServer } = await import('../../src/server/server.ts');

const [sovPdf, isuDir] = process.argv.slice(2);
const out = (n) => join(import.meta.dirname, 'shots', n + '.png');
const url = await startServer(0);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => { console.error('Ошибка страницы:', e.message); process.exitCode = 1; });
const go = async (page) => { await p.evaluate((pg) => localStorage.setItem('calc.page', JSON.stringify(pg)), page); await p.reload(); await p.waitForSelector('#season option', { state: 'attached' }); await p.waitForTimeout(300); };

// 1. Подсчёт: пример выступления 1 юн.
await p.goto(url);
const ex = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'examples', '1jun-fs.json'), 'utf8'));
const perf = { name: 'Иванова Анна — пример', discipline: 'singles', segmentType: 'FS', verification: ex.verification, judges: 3,
  elements: ex.elements.map((e) => ({ code: e.code, judges: e.judges, secondHalf: !!e.secondHalf })),
  components: [{ name: 'Мастерство катания', factor: 2.2, marks: [3.25, 3.5, 3] }], deductions: ex.deductions };
await p.evaluate((v) => localStorage.setItem('calc.perf', JSON.stringify(v)), perf);
await go('score');
await p.screenshot({ path: out('10-score-input') });
await p.click('text=Посчитать'); await p.waitForSelector('.protocol');
await (await p.$('.protocol')).screenshot({ path: out('11-score-protocol') });

// 2. Элементы
await p.evaluate(() => localStorage.setItem('calc.elements', JSON.stringify({ disc: 'singles', source: 'all', q: '3Lz', cat: '' })));
await go('elements');
await p.screenshot({ path: out('20-elements') });
await p.click('text=Парное катание'); await p.fill('input[placeholder*="3Lz"]', ''); await p.selectOption('label:has-text("Тип") select', 'death_spiral');
await p.screenshot({ path: out('21-elements-pairs') });
await p.click('text=Одиночное катание');
await p.fill('input[placeholder*="3Lz"]', 'USp');
await p.click('summary:has-text("Добавить свой элемент")');
await p.fill('details input.code', 'USpYF'); await p.fill('details input >> nth=1', 'Вращение стоя (юный фигурист)');
await p.selectOption('details select', 'spin'); await p.fill('details input.num >> nth=0', '0.80');
await p.screenshot({ path: out('22-elements-add') });
await p.click('details button:has-text("Добавить")'); await p.waitForTimeout(200);
await p.screenshot({ path: out('23-elements-added') });

// 3. Верификация
await p.evaluate(() => localStorage.setItem('calc.verif', JSON.stringify({ file: '1_jun.json', disc: 'singles' })));
await go('verification');
await p.screenshot({ path: out('30-verification') });
await p.locator('.rule:has(.badge:text("Обороты прыжков"))').scrollIntoViewIfNeeded();
await (await p.$('.rule:has(.badge:text("Обороты прыжков"))')).screenshot({ path: out('31-verification-rule') });

// 4. Сезоны: загрузка PDF
await go('seasons');
await p.screenshot({ path: out('40-seasons') });
if (sovPdf) {
  await p.setInputFiles('.drop input', sovPdf);
  await p.waitForSelector('text=Шаг 2', { timeout: 60000 });
  await p.waitForTimeout(3000);
  await p.evaluate(() => document.querySelector('.drop')?.scrollIntoView());
  await p.screenshot({ path: out('41-seasons-pdf') });
}

// 5. Сверка
if (isuDir) {
  await go('recalc');
  // считаем по настоящей папке, а в поле потом показываем путь в виде Windows
  await p.evaluate((d) => localStorage.setItem('calc.recalc', JSON.stringify({ dir: d })), isuDir);
  await p.reload(); await p.waitForSelector('input[placeholder*="ISUCalcFS"]');
  await p.click('text=Пересчитать и сравнить'); await p.waitForSelector('text=Совпало', { timeout: 60000 });
  await p.fill('input[placeholder*="ISUCalcFS"]', 'C:\\ISUCalcFS\\NO122026');
  await p.screenshot({ path: out('50-recalc') });
}
await b.close();
console.log('Готово');
process.exit();
