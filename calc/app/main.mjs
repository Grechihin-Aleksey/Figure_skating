// Приложение Калк ФФККР (Electron): запускает сервер калка внутри и открывает окно.
import { app, BrowserWindow, dialog, ipcMain, shell, Menu } from 'electron';
import { join } from 'node:path';
import { startServer } from '../src/server/server.ts';

const preload = join(import.meta.dirname, 'preload.cjs');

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

Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { label: 'Файл', submenu: [{ role: 'reload', label: 'Обновить' }, { type: 'separator' }, { role: 'quit', label: 'Выход' }] },
  { label: 'Правка', submenu: [{ role: 'undo', label: 'Отменить' }, { role: 'redo', label: 'Повторить' }, { type: 'separator' }, { role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить' }, { role: 'selectAll', label: 'Выделить всё' }] },
  { label: 'Вид', submenu: [{ role: 'zoomIn', label: 'Крупнее' }, { role: 'zoomOut', label: 'Мельче' }, { role: 'resetZoom', label: 'Обычный размер' }, { role: 'togglefullscreen', label: 'Во весь экран' }, { role: 'toggleDevTools', label: 'Инструменты разработчика' }] },
]));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
