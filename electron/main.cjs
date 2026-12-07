const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const { fork, spawn } = require('node:child_process');
const { registerUpdates } = require('./update-controller.cjs');
const { handoffUpdate } = require('./update.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const JSZip = require('jszip');

const PRODUCT_NAME = '知生 CampusCue';
const PRODUCT_DIRECTORY = 'CampusCue';
const PRODUCT_VERSION = require('../package.json').displayVersion || require('../package.json').build?.buildVersion || app.getVersion();
const MAX_BACKUP_BYTES = 500 * 1024 * 1024;
let mainWindow = null;
let service = null;
let serviceUrl = '';
let serviceStopPromise = null;
let quitting = false;
let closing = false;
let updateHandoff = false;
let operationQueue = Promise.resolve();

function runExclusive(operation) {
  const result = operationQueue.then(operation, operation);
  operationQueue = result.catch(() => {});
  return result;
}

function cacheDirectory() {
  if (process.env.CAMPUSCUE_CACHE_DIR) return path.resolve(process.env.CAMPUSCUE_CACHE_DIR);
  if (process.platform === 'win32') {
    if (!process.env.LOCALAPPDATA) throw new Error('无法获取 Windows 本地应用数据目录。');
    return path.join(process.env.LOCALAPPDATA, PRODUCT_DIRECTORY, 'Cache');
  }
  return path.join(app.getPath('cache'), PRODUCT_DIRECTORY);
}

function dataDirectory() {
  if (process.env.CAMPUSCUE_DATA_DIR) return path.resolve(process.env.CAMPUSCUE_DATA_DIR);
  return path.join(app.getPath('cache'), 'data');
}

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

async function copyDirectory(source, destination) {
  await fs.mkdir(destination, { recursive: true });
  const entries = await fs.readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to);
    else if (entry.isFile()) await fs.copyFile(from, to);
  }
}

async function prepareDataDirectory() {
  const target = dataDirectory();
  await fs.mkdir(path.dirname(target), { recursive: true });
  if (await exists(path.join(target, 'state.json'))) return target;

  // Preserve data created by earlier desktop versions without searching the computer.
  const previousLocations = [path.join(app.getPath('userData'), 'data')];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    previousLocations.push(path.join(process.env.LOCALAPPDATA, '大学辅导员工具', 'Cache', 'data'));
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) previousLocations.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data'));
  for (const source of previousLocations) {
    if (path.resolve(source) === path.resolve(target) || !(await exists(path.join(source, 'state.json')))) continue;
    const staging = `${target}.migrating-${Date.now()}`;
    await copyDirectory(source, staging);
    try {
      await fs.rename(staging, target);
      console.log(`已将旧版数据复制到独立缓存目录：${source} -> ${target}`);
      return target;
    } catch (error) {
      await fs.rm(staging, { recursive: true, force: true });
      if (await exists(path.join(target, 'state.json'))) return target;
      throw error;
    }
  }

  await fs.mkdir(target, { recursive: true });
  return target;
}

function startService(directory, port = 0) {
  return new Promise((resolve, reject) => {
    if (service) throw new Error('本地文件服务已经在运行。');
    const servicePath = path.join(__dirname, '..', 'server', 'desktop-service.mjs');
    const child = fork(servicePath, [], {
      cwd: app.getAppPath(),
      stdio: 'pipe',
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        CAMPUSCUE_DATA_DIR: directory,
        CAMPUSCUE_DIST_DIR: path.join(app.getAppPath(), 'dist'),
        CAMPUSCUE_PORT: String(port),
      },
    });
    service = child;
    serviceStopPromise = null;
    let settled = false;
    const timeout = setTimeout(() => finish(new Error('本地文件服务启动超时，请重试。')), 20000);
    const onMessage = (message) => {
      if (message?.type === 'ready') {
        settled = true;
        clearTimeout(timeout);
        serviceUrl = `http://127.0.0.1:${message.port}`;
        resolve(serviceUrl);
      } else if (message?.type === 'error') finish(new Error(`本地文件服务启动失败：${message.message}`));
    };
    const onExit = (code) => {
      service = null;
      if (!settled) finish(new Error(`本地文件服务提前退出（${code}）。`));
    };
    const cleanup = () => {
      clearTimeout(timeout);
      child.off('message', onMessage);
      child.off('exit', onExit);
    };
    const finish = (error, url) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) {
        try { child.kill(); } catch {}
        if (service === child) service = null;
        reject(error);
      } else resolve(url);
    };
    child.on('message', onMessage);
    child.on('exit', onExit);
    child.stdout?.on('data', (data) => console.log('[file-service]', data.toString().trim()));
    child.stderr?.on('data', (data) => console.error('[file-service]', data.toString().trim()));
  });
}

function stopService({ strict = false } = {}) {
  if (serviceStopPromise) return serviceStopPromise;
  serviceStopPromise = new Promise((resolve) => {
    if (!service) return resolve(true);
    const child = service;
    const timeout = setTimeout(() => {
      if (!strict) { try { child.kill(); } catch {} }
      resolve(false);
    }, strict ? 15000 : 5000);
    child.once('exit', (code) => { clearTimeout(timeout); if (service === child) service = null; resolve(code === 0); });
    if (child.connected) child.send({ type: 'stop' }, (error) => { if (error) { clearTimeout(timeout); resolve(false); } });
    else if (!strict) child.kill();
  });
  const pending = serviceStopPromise;
  void pending.then((stopped) => {
    if (!stopped && serviceStopPromise === pending) serviceStopPromise = null;
  });
  return pending;
}

function createMenu() {
  const template = [
    { label: '文件', submenu: [
      { label: '导出完整备份…', accelerator: 'CmdOrCtrl+Shift+E', click: () => mainWindow?.webContents.send('campuscue-export-backup') },
      { label: '打开缓存数据目录', click: () => void shell.openPath(dataDirectory()) },
      { type: 'separator' },
      { label: '退出', accelerator: 'Alt+F4', click: () => requestQuit() },
    ] },
    { label: '视图', submenu: [
      { role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
    ] },
    { label: '帮助', submenu: [{ label: `关于${PRODUCT_NAME}`, click: () => void dialog.showMessageBox(mainWindow, { type: 'info', title: `关于${PRODUCT_NAME}`, message: PRODUCT_NAME, detail: `版本 ${PRODUCT_VERSION}\n本地文件桌面版 · 数据保存在系统缓存目录\n\n程序与数据分离，关闭程序不会删除数据。`, buttons: ['确定'] }) }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function flushRenderer() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
  try {
    const saved = await mainWindow.webContents.executeJavaScript('(async () => window.__campuscueFlushSave ? Boolean(await window.__campuscueFlushSave()) : true)()', true);
    if (!saved) throw new Error('数据尚未成功保存，请到“系统设置 → 数据与备份”检查保存状态后重试。');
  } catch (error) {
    const answer = await dialog.showMessageBox(mainWindow, {
      type: 'warning', buttons: ['返回检查', '仍然退出'], defaultId: 0, cancelId: 0,
      title: '数据保存未完成', message: '还有修改没有可靠地写入文件。',
      detail: error instanceof Error ? error.message : String(error),
    });
    if (answer.response !== 1) throw error;
  }
}

async function startUpdateRunner(file, installer) {
  const code = await fs.readFile(path.join(__dirname, 'update-runner.ps1'), 'utf8');
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await new Promise((resolve, reject) => {
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], {
      detached: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], cwd: path.dirname(file),
      env: {
        ...process.env,
        CAMPUSCUE_UPDATE_FILE: file, CAMPUSCUE_UPDATE_PARENT: String(process.pid),
        CAMPUSCUE_UPDATE_SIZE: String(installer.size), CAMPUSCUE_UPDATE_SHA256: installer.sha256,
        CAMPUSCUE_UPDATE_EXE: process.execPath, CAMPUSCUE_UPDATE_VERSION: installer.name.match(/^CampusCue-(\d+\.\d+\.\d+\.\d+)-x64-nsis\.exe$/)?.[1] ?? '',
        CAMPUSCUE_UPDATE_PROTECTED: JSON.stringify([app.getPath('cache'), app.getPath('userData'), dataDirectory()]),
      },
    });
    let ready = false;
    let output = '';
    const fail = (error) => {
      if (ready) return;
      clearTimeout(timeout);
      child.kill();
      reject(error);
    };
    const timeout = setTimeout(() => fail(new Error('安装程序准备超时，未开始更新。')), 20000);
    child.once('error', () => fail(new Error('无法启动更新程序。')));
    child.once('exit', () => fail(new Error('安装包最终校验未通过，未开始更新。')));
    child.stdout.on('data', (chunk) => {
      output += chunk.toString('utf8');
      if (!output.includes('\n') || output.trim() !== 'READY') return;
      ready = true;
      clearTimeout(timeout);
      child.stdout.destroy();
      child.unref();
      resolve();
    });
  });
}

async function installVerifiedUpdate(file, scope, installer) {
  if (quitting || closing || updateHandoff || !mainWindow || mainWindow.isDestroyed()) throw new Error('程序正在关闭，请稍后重试。');
  updateHandoff = true;
  const window = mainWindow;
  const directory = dataDirectory();
  const port = Number(new URL(serviceUrl).port);
  const previousService = service;
  const reconnectService = () => {
    if (quitting || closing || service) return Promise.resolve();
    return startService(directory, port);
  };
  window.setEnabled(false);
  try {
    if (scope !== 'currentuser') throw new Error('当前安装方式不支持原地更新，请从发布页手动下载。');
    await handoffUpdate({
      save: () => window.webContents.executeJavaScript('Boolean(window.__campuscueFlushSave) && window.__campuscueFlushSave()', true),
      stop: () => stopService({ strict: true }),
      launch: () => startUpdateRunner(file, installer),
    });
    quitting = true;
    window.destroy();
    app.quit();
  } catch (error) {
    try {
      if (service && service === previousService) {
        previousService.once('exit', () => {
          void reconnectService().catch(() => dialog.showErrorBox('本地服务未恢复', '更新已取消。请重启知生，重新连接本地数据。'));
        });
      } else await reconnectService();
    } catch { throw new Error('更新未启动，且本地文件服务无法重新连接。请重启知生后再试。'); }
    throw error;
  } finally {
    updateHandoff = false;
    if (!window.isDestroyed()) window.setEnabled(true);
  }
}

async function requestQuit() {
  if (quitting || closing || updateHandoff) return;
  closing = true;
  try {
    await runExclusive(async () => {
      try { await flushRenderer(); } catch { return; }
      quitting = true;
      await stopService();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
      app.quit();
    });
  } finally { closing = false; }
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 680, show: false,
    title: PRODUCT_NAME, backgroundColor: '#f5f6fa', autoHideMenuBar: true,
    frame: process.platform !== 'win32', titleBarStyle: process.platform === 'win32' ? 'hidden' : 'default', roundedCorners: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'), webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      additionalArguments: [`--campuscue-version=${PRODUCT_VERSION}`],
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('close', (event) => { if (!quitting) { event.preventDefault(); void requestQuit(); } });
  mainWindow.on('closed', () => { mainWindow = null; });
  const notifyMaximizeState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('workbench:window-maximized', mainWindow.isMaximized());
  };
  mainWindow.on('maximize', notifyMaximizeState);
  mainWindow.on('unmaximize', notifyMaximizeState);
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => { void shell.openExternal(target); return { action: 'deny' }; });
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(url)) { event.preventDefault(); void shell.openExternal(target); }
  });
  void mainWindow.loadURL(url);
}

function normalizeArchiveEntry(name) {
  const normalized = name.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('备份中包含无效文件路径。');
  if (normalized === 'backup-info.json' || normalized === 'state.json' || normalized === 'preferences.json' || normalized === 'audit.jsonl') return normalized;
  if (/^photos\/[A-Za-z0-9._-]+$/.test(normalized)) return normalized;
  throw new Error(`备份中包含不支持的文件：${normalized}`);
}

async function writeAtomic(file, buffer) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${Date.now()}.${process.pid}.tmp`;
  await fs.writeFile(temporary, buffer);
  await fs.rename(temporary, file);
}

async function exportBackup() {
  await flushRenderer();
  const directory = dataDirectory();
  const state = JSON.parse(await fs.readFile(path.join(directory, 'state.json'), 'utf8'));
  if (!state.state || !Array.isArray(state.state.students)) throw new Error('当前数据尚未初始化，无法导出。');
  const zip = new JSZip();
  zip.file('backup-info.json', JSON.stringify({ product: PRODUCT_NAME, version: PRODUCT_VERSION, createdAt: new Date().toISOString(), format: 1 }, null, 2));
  zip.file('state.json', await fs.readFile(path.join(directory, 'state.json')));
  if (await exists(path.join(directory, 'preferences.json'))) zip.file('preferences.json', await fs.readFile(path.join(directory, 'preferences.json')));
  if (await exists(path.join(directory, 'audit.jsonl'))) zip.file('audit.jsonl', await fs.readFile(path.join(directory, 'audit.jsonl')));
  const photos = path.join(directory, 'photos');
  if (await exists(photos)) {
    for (const name of await fs.readdir(photos)) {
      if (!/^[A-Za-z0-9._-]+$/.test(name)) continue;
      const file = path.join(photos, name);
      zip.file(`photos/${name}`, await fs.readFile(file));
    }
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出完整数据备份', defaultPath: `CampusCue-Backup-${new Date().toISOString().slice(0, 10)}.zip`,
    filters: [{ name: 'CampusCue 完整备份', extensions: ['zip'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  await fs.writeFile(result.filePath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return { canceled: false, filePath: result.filePath };
}

async function importBackup() {
  await flushRenderer();
  const selected = await dialog.showOpenDialog(mainWindow, { title: '选择完整备份', properties: ['openFile'], filters: [{ name: 'CampusCue 完整备份', extensions: ['zip'] }] });
  if (selected.canceled || !selected.filePaths[0]) return { canceled: true };
  const archivePath = selected.filePaths[0];
  const info = await fs.stat(archivePath);
  if (info.size > MAX_BACKUP_BYTES) throw new Error('备份文件超过500MB，无法恢复。');
  const zip = await JSZip.loadAsync(await fs.readFile(archivePath));
  if (!zip.file('state.json')) throw new Error('备份缺少 state.json，无法识别。');
  const parsed = JSON.parse(await zip.file('state.json').async('string'));
  if (parsed.version !== 1 || !parsed.state || !Array.isArray(parsed.state.students) || !Array.isArray(parsed.state.classes) || !Array.isArray(parsed.state.audit)) throw new Error('备份数据格式不正确。');
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  // Validate every destination before stopping the live service or touching current data.
  const preparedEntries = [];
  for (const entry of entries) {
    const name = normalizeArchiveEntry(entry.name);
    preparedEntries.push({ name, buffer: await entry.async('nodebuffer') });
  }
  let total = 0;
  for (const entry of entries) total += entry._data?.uncompressedSize || 0;
  if (total > MAX_BACKUP_BYTES) throw new Error('备份解压后超过500MB，无法恢复。');
  const confirm = await dialog.showMessageBox(mainWindow, {
    type: 'warning', buttons: ['取消', '确认恢复'], defaultId: 0, cancelId: 0,
    title: '确认恢复完整备份？', message: '当前数据会被备份后替换。',
    detail: `备份包含 ${parsed.state.students.length} 名学生。恢复前会自动保存当前数据的回滚副本，包含全部照片和操作日志。`,
  });
  if (confirm.response !== 1) return { canceled: true };
  const directory = dataDirectory();
  const oldUrl = serviceUrl;
  const oldPort = Number(new URL(oldUrl).port);
  await stopService();
  const rollback = path.join(app.getPath('cache'), 'restore-backups', new Date().toISOString().replaceAll(':', '-'));
  if (await exists(directory)) await copyDirectory(directory, rollback);
  await fs.rm(directory, { recursive: true, force: true });
  await fs.mkdir(directory, { recursive: true });
  for (const entry of preparedEntries) {
    await writeAtomic(path.join(directory, entry.name), entry.buffer);
  }
  await fs.writeFile(path.join(directory, 'restore-source.json'), JSON.stringify({ restoredAt: new Date().toISOString(), rollbackDirectory: rollback }, null, 2));
  serviceUrl = await startService(directory, oldPort);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload();
  return { canceled: false, rollbackDirectory: rollback };
}

async function bootstrap() {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  await app.whenReady();
  app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.setAppUserModelId('com.campuscue.desktop');
  app.setPath('cache', cacheDirectory());
  const directory = await prepareDataDirectory();
  await startService(directory);
  createMenu();
  ipcMain.handle('workbench:export-backup', () => runExclusive(exportBackup));
  ipcMain.handle('workbench:import-backup', () => runExclusive(importBackup));
  ipcMain.handle('workbench:open-data', () => shell.openPath(dataDirectory()));
  ipcMain.handle('workbench:window-minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });
  ipcMain.handle('workbench:window-toggle-maximize', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) return false;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
    return window.isMaximized();
  });
  ipcMain.handle('workbench:window-close', () => { void requestQuit(); });
  ipcMain.handle('workbench:window-is-maximized', (event) => BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false);
  const updates = registerUpdates({
    app, ipcMain, shell, version: PRODUCT_VERSION, getWindow: () => mainWindow,
    getServiceUrl: () => serviceUrl, getDataDirectory: dataDirectory,
    install: (file, scope, installer) => runExclusive(() => installVerifiedUpdate(file, scope, installer)),
  });
  createWindow(serviceUrl);
  if (app.isPackaged && process.platform === 'win32') {
    mainWindow.webContents.once('did-finish-load', () => { void updates.check(); });
  }
}

bootstrap().catch(async (error) => {
  console.error(error);
  await stopService();
  dialog.showErrorBox('知生 CampusCue 启动失败', error instanceof Error ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; void stopService(); });
