// Мост между окном и приложением: выбор папки через системный диалог
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('calc', { pickFolder: () => ipcRenderer.invoke('pick-folder') });
