// Сборка инструкции: docs/guide/guide.html -> calc/Инструкция.pdf
// Запуск из папки calc: npm run guide  (нужен Playwright с Chromium,
// путь к модулю можно задать в PLAYWRIGHT_MODULE)
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

const html = join(import.meta.dirname, 'guide.html');
const out = join(import.meta.dirname, '..', '..', 'Инструкция.pdf');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(html).href, { waitUntil: 'networkidle' });
await page.pdf({
  path: out, format: 'A4', printBackground: true, preferCSSPageSize: true,
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: '<div style="font:8px DejaVu Sans,sans-serif;color:#888;width:100%;text-align:center">Калк ФФККР · инструкция · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
});
await browser.close();
console.log('Готово:', out);
