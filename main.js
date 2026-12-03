const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 800,
    minHeight: 550,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // 隐藏默认顶部菜单栏，界面更清爽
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

// 1. 选择文件夹
ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择要处理的文件夹',
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// 2. 扫描文件夹内的文件（仅限当前层级的普通文件，不误动子目录）
ipcMain.handle('scan-folder', async (_, dirPath) => {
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
      // 忽略无权限读取的系统隐藏文件
    }
  }

  files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  return files;
});

// 3. 批量重命名（带防覆盖与非法字符检查）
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

    // Windows 文件名不区分大小写：如果不是仅修改大小写且目标已存在，则跳过防止覆盖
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

// 4. 按扩展名自动分类整理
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

// 5. 在 Windows 资源管理器中打开文件夹
ipcMain.handle('open-folder', async (_, dirPath) => {
  if (dirPath) await shell.openPath(dirPath);
});
