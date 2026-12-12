// Мост между окном и приложением: выбор папки и сохранение файлов через системные диалоги
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('calc', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  /** Сохранить текущую страницу в PDF (страница уже в режиме печати). Возвращает путь или null. */
  savePdf: (name, landscape) => ipcRenderer.invoke('save-pdf', { name, landscape }),
  /** Сохранить текст (документ Word) в файл. Возвращает путь или null. */
  saveText: (name, text, ext, label) => ipcRenderer.invoke('save-text', { name, text, ext, label }),
});
