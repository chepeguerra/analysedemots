const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  readDict: () => ipcRenderer.invoke('read-dict'),
  openFile: () => ipcRenderer.invoke('open-file'),
  openDict: () => ipcRenderer.invoke('open-dict'),
  saveText: (name, text) => ipcRenderer.invoke('save-text', { name, text }),
  copy: text => ipcRenderer.invoke('copy', text)
});
