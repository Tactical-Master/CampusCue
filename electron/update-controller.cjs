const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const { findUpdate, verifyAndDownload, installedScope } = require('./update.cjs');
const publicKey = require('./update-public-key.json');

const execAsync = promisify(execFile);
const releases = 'https://github.com/Tactical-Master/CampusCue/releases';
const registryKey = 'Software\\1bc3611e-eb1b-51bc-93b5-c3354f29b3de';

async function getInstallScope(app, dataDirectory) {
  if (!app.isPackaged || process.platform !== 'win32' || process.arch !== 'x64' || process.env.PORTABLE_EXECUTABLE_DIR) return null;
  // Use PowerShell's UTF-8 output so custom installation paths can contain Chinese characters.
  const command = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()); @{elevated=$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); locations=@{currentuser=(Get-ItemPropertyValue -LiteralPath 'HKCU:\\${registryKey}' -Name InstallLocation -ErrorAction SilentlyContinue); allusers=(Get-ItemPropertyValue -LiteralPath 'HKLM:\\${registryKey}' -Name InstallLocation -ErrorAction SilentlyContinue)}} | ConvertTo-Json -Compress`;
  try {
    const systemPowerShell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await execAsync(systemPowerShell, ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 5000 });
    const { locations, elevated } = JSON.parse(stdout.replace(/^\uFEFF/, ''));
    return await installedScope({ packaged: true, platform: process.platform, architecture: process.arch, executable: process.execPath, locations, elevated: elevated !== false, protectedPaths: [app.getPath('cache'), app.getPath('userData'), dataDirectory] });
  } catch { return null; }
}

function registerUpdates({ app, ipcMain, shell, getWindow, getServiceUrl, getDataDirectory, version, install, fetcher = fetch, resolveScope = (instance) => getInstallScope(instance, getDataDirectory()), updatePublicKey = publicKey }) {
  let status = { phase: 'idle' };
  let candidate = null;
  let activeCheck = null;
  let updating = false;
  function publish(next) {
    status = next;
    const window = getWindow();
    if (window && !window.isDestroyed()) window.webContents.send('campuscue:update-status', status);
  }
  async function check() {
    if (updating) return status;
    if (activeCheck) return activeCheck;
    activeCheck = (async () => {
      candidate = null;
      publish({ phase: 'checking' });
      try {
        const scope = await resolveScope(app);
        candidate = await findUpdate({ currentVersion: version, publicKey: updatePublicKey, mode: scope ? 'installed' : 'portable', fetcher });
        if (!candidate) publish({ phase: 'current' });
        else publish({ phase: 'available', version: candidate.version, canInstall: !!candidate.installer });
      } catch {
        publish({ phase: 'error', message: '无法检查更新，请检查网络后重试。若仍失败，可前往发布页查看。' });
      }
      return status;
    })().finally(() => { activeCheck = null; });
    return activeCheck;
  }
  async function apply() {
    if (updating || activeCheck || !candidate) return status;
    const update = candidate;
    if (!update.installer) {
      await shell.openExternal(update.page);
      return status;
    }
    updating = true;
    let staging;
    try {
      const scope = await resolveScope(app);
      if (!scope) throw new Error('无法确认当前安装目录，请从发布页手动下载更新。');
      publish({ phase: 'downloading', progress: 0 });
      const cache = path.join(app.getPath('cache'), 'updates');
      await fs.mkdir(cache, { recursive: true });
      staging = await fs.mkdtemp(path.join(cache, 'download-'));
      const destination = path.join(staging, update.installer.name);
      await verifyAndDownload({ installer: update.installer, destination, fetcher, onProgress: (progress) => {
        if (status.progress !== progress) publish({ phase: 'downloading', progress });
      } });
      if (await resolveScope(app) !== scope) throw new Error('安装位置已变化，已取消更新。');
      publish({ phase: 'installing' });
      await install(destination, scope, update.installer);
    } catch (error) {
      if (staging) await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
      publish({ phase: 'error', message: error instanceof Error ? error.message : '更新失败，请稍后重试。' });
    } finally { updating = false; }
    return status;
  }
  for (const [name, handler] of Object.entries({ status: () => status, check, apply, releases: () => shell.openExternal(releases) })) {
    ipcMain.handle(`campuscue:update-${name}`, (event) => {
      const window = getWindow();
      const frame = event.senderFrame;
      if (!window || window.isDestroyed() || event.sender !== window.webContents || !frame || frame !== window.webContents.mainFrame || new URL(frame.url).origin !== getServiceUrl()) throw new Error('不允许的更新请求。');
      return handler();
    });
  }
  return { check };
}

module.exports = { registerUpdates };
