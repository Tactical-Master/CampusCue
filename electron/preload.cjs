const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('campuscueDesktop', {
  version: process.argv.find((argument) => argument.startsWith('--campuscue-version='))?.slice('--campuscue-version='.length) || '1.0.0.1',
  platform: process.platform,
  runtime: {
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    architecture: process.arch,
  },
  minimizeWindow: () => ipcRenderer.invoke('workbench:window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('workbench:window-toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('workbench:window-close'),
  isWindowMaximized: () => ipcRenderer.invoke('workbench:window-is-maximized'),
  onWindowMaximizeChange: (listener) => {
    const handler = (_event, maximized) => listener(maximized);
    ipcRenderer.on('workbench:window-maximized', handler);
    return () => ipcRenderer.removeListener('workbench:window-maximized', handler);
  },
  exportBackup: () => ipcRenderer.invoke('workbench:export-backup'),
  importBackup: () => ipcRenderer.invoke('workbench:import-backup'),
  openDataDirectory: () => ipcRenderer.invoke('workbench:open-data'),
  updates: {
    status: () => ipcRenderer.invoke('campuscue:update-status'),
    check: () => ipcRenderer.invoke('campuscue:update-check'),
    apply: () => ipcRenderer.invoke('campuscue:update-apply'),
    releases: () => ipcRenderer.invoke('campuscue:update-releases'),
    subscribe: (listener) => {
      const handler = (_event, status) => listener(status);
      ipcRenderer.on('campuscue:update-status', handler);
      return () => ipcRenderer.removeListener('campuscue:update-status', handler);
    },
  },
  onExportBackup: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('campuscue-export-backup', handler);
    return () => ipcRenderer.removeListener('campuscue-export-backup', handler);
  },
});
