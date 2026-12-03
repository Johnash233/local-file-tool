const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fileAPI', {
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scanFolder: (dirPath) => ipcRenderer.invoke('scan-folder', dirPath),
  batchRename: (dirPath, renameList) => ipcRenderer.invoke('batch-rename', dirPath, renameList),
  organizeByExt: (dirPath) => ipcRenderer.invoke('organize-by-ext', dirPath),
  openFolder: (dirPath) => ipcRenderer.invoke('open-folder', dirPath)
});
