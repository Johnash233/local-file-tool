const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fileAPI', {
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scanFolder: (dirPath) => ipcRenderer.invoke('scan-folder', dirPath),
  batchRename: (dirPath, renameList) => ipcRenderer.invoke('batch-rename', dirPath, renameList),
  organizeByExt: (dirPath) => ipcRenderer.invoke('organize-by-ext', dirPath),
  openFolder: (dirPath) => ipcRenderer.invoke('open-folder', dirPath),
  // 收藏夹相关接口
  getFavorites: () => ipcRenderer.invoke('get-favorites'),
  addFavorite: (dirPath) => ipcRenderer.invoke('add-favorite', dirPath),
  removeFavorite: (dirPath) => ipcRenderer.invoke('remove-favorite', dirPath)
});
