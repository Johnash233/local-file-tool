const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 900,
    minHeight: 560,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ===== 收藏数据持久化（存放在系统 AppData 目录，绿色版重启也不丢失）=====
function getFavoritesFilePath() {
  return path.join(app.getPath('userData'), 'favorites.json');
}

async function readFavorites() {
  const filePath = getFavoritesFilePath();
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = await fsp.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeFavorites(list) {
  const filePath = getFavoritesFilePath();
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, JSON.stringify(list, null, 2), 'utf-8');
}

// 获取收藏列表
ipcMain.handle('get-favorites', async () => {
  return await readFavorites();
});

// 添加收藏
ipcMain.handle('add-favorite', async (_, dirPath) => {
  if (!dirPath) return await readFavorites();
  const normalized = path.normalize(dirPath);
  const list = await readFavorites();
  const exists = list.some(item => item.path.toLowerCase() === normalized.toLowerCase());

  if (!exists) {
    const folderName = path.basename(normalized) || normalized;
    list.push({ name: folderName, path: normalized });
    await writeFavorites(list);
  }
  return list;
});

// 取消收藏
ipcMain.handle('remove-favorite', async (_, dirPath) => {
  const normalized = path.normalize(dirPath);
  const list = await readFavorites();
  const nextList = list.filter(item => item.path.toLowerCase() !== normalized.toLowerCase());
  await writeFavorites(nextList);
  return nextList;
});

// ===== 原有文件处理功能 =====
ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择要处理的文件夹',
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('scan-folder', async (_, dirPath) => {
  if (!fs.existsSync(dirPath)) {
    throw new Error('该文件夹不存在或已被移动/删除');
  }

  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      const stat = await fsp.stat(fullPath);
      const ext = path.extname(entry.name);
      const baseName = path.basename(entry.name, ext);
      files.push({
        name: entry.name,
        baseName,
        ext,
        size: stat.size,
        mtime: stat.mtimeMs
      });
    } catch {
      // 忽略无权限读取的系统文件
    }
  }

  files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  return files;
});

ipcMain.handle('batch-rename', async (_, dirPath, renameList) => {
  const invalidChars = /[<>:"/\\|?*]/;
  let successCount = 0;
  const skipped = [];
  const errors = [];

  for (const item of renameList) {
    const { oldName, newName } = item;
    if (!newName || oldName === newName) continue;

    if (invalidChars.test(newName) || path.basename(newName) !== newName) {
      errors.push(`${oldName} -> 包含 Windows 非法文件名字符`);
      continue;
    }

    const oldPath = path.join(dirPath, oldName);
    const newPath = path.join(dirPath, newName);

    const isCaseOnlyChange = oldName.toLowerCase() === newName.toLowerCase();
    if (!isCaseOnlyChange && fs.existsSync(newPath)) {
      skipped.push(`${oldName} -> 目标文件 ${newName} 已存在，已跳过`);
      continue;
    }

    try {
      await fsp.rename(oldPath, newPath);
      successCount++;
    } catch (err) {
      errors.push(`${oldName} -> 失败: ${err.message}`);
    }
  }

  return { successCount, skipped, errors };
});

ipcMain.handle('organize-by-ext', async (_, dirPath) => {
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  let movedCount = 0;
  const skipped = [];
  const errors = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name).slice(1).toUpperCase();
    const folderName = ext || '无扩展名';
    const targetDir = path.join(dirPath, folderName);
    const oldPath = path.join(dirPath, entry.name);
    const newPath = path.join(targetDir, entry.name);

    try {
      await fsp.mkdir(targetDir, { recursive: true });
      if (fs.existsSync(newPath)) {
        skipped.push(`${entry.name} -> 文件夹 ${folderName} 中已存在同名文件`);
        continue;
      }
      await fsp.rename(oldPath, newPath);
      movedCount++;
    } catch (err) {
      errors.push(`${entry.name} -> 失败: ${err.message}`);
    }
  }

  return { movedCount, skipped, errors };
});

ipcMain.handle('open-folder', async (_, dirPath) => {
  if (dirPath) await shell.openPath(dirPath);
});
