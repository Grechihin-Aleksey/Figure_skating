// Приложение Калк ФФККР (Electron): запускает сервер калка внутри и открывает окно.
import { app, BrowserWindow, dialog, ipcMain, shell, Menu } from 'electron';
import { join, dirname } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { startServer } from '../src/server/server.ts';

const preload = join(import.meta.dirname, 'preload.cjs');

// Любой непредвиденный сбой — окно с текстом ошибки, а не молчаливое падение
const crash = (e) => { console.error(e); try { dialog.showErrorBox('Калк ФФККР: сбой программы', String(e?.stack || e?.message || e)); } catch { /* до запуска окна */ } };
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

async function createWindow() {
  const url = await startServer(0);
  const win = new BrowserWindow({
    width: 1400, height: 900, title: 'Калк ФФККР',
    webPreferences: { preload, contextIsolation: true, sandbox: true },
  });
  // Ссылки наружу (инструкция и т. п.) открываются в системном браузере / просмотрщике
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    if (u.startsWith(url)) return { action: 'allow' };
    void shell.openExternal(u);
    return { action: 'deny' };
  });
  await win.loadURL(url);
}

ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog({ title: 'Папка турнира ISUCalcFS', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

// Сохранение протоколов: папку, выбранную в прошлый раз, программа помнит до закрытия
let lastDir = '';
const safeName = (n) => String(n || 'Протокол').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
async function askPath(win, name, ext, label) {
  // для автоматической проверки: сохранить без диалога в указанную папку
  if (process.env.CALC_SAVE_DIR) return join(process.env.CALC_SAVE_DIR, `${safeName(name)}.${ext}`);
  const r = await dialog.showSaveDialog(win, {
    title: 'Сохранить как', defaultPath: join(lastDir || app.getPath('documents'), `${safeName(name)}.${ext}`),
    filters: [{ name: label, extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  lastDir = dirname(r.filePath);
  return r.filePath;
}
ipcMain.handle('save-pdf', async (e, { name, landscape }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const pdf = await e.sender.printToPDF({ pageSize: 'A4', landscape: !!landscape, printBackground: true, preferCSSPageSize: true });
  const path = await askPath(win, name, 'pdf', 'PDF');
  if (!path) return null;
  await writeFile(path, pdf);
  return path;
});
ipcMain.handle('save-text', async (e, { name, text, ext, label }) => {
  const path = await askPath(BrowserWindow.fromWebContents(e.sender), name, ext || 'doc', label || 'Документ Word');
  if (!path) return null;
  await writeFile(path, text, 'utf8');
  return path;
});

Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { label: 'Файл', submenu: [{ role: 'reload', label: 'Обновить' }, { type: 'separator' }, { role: 'quit', label: 'Выход' }] },
  { label: 'Правка', submenu: [{ role: 'undo', label: 'Отменить' }, { role: 'redo', label: 'Повторить' }, { type: 'separator' }, { role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить' }, { role: 'selectAll', label: 'Выделить всё' }] },
  { label: 'Вид', submenu: [{ role: 'zoomIn', label: 'Крупнее' }, { role: 'zoomOut', label: 'Мельче' }, { role: 'resetZoom', label: 'Обычный размер' }, { role: 'togglefullscreen', label: 'Во весь экран' }, { role: 'toggleDevTools', label: 'Инструменты разработчика' }] },
]));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
