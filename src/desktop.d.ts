export {};

declare global {
  interface Window {
    campuscueDesktop?: {
      version: string;
      platform: string;
      runtime: {
        electron: string;
        chromium: string;
        node: string;
        architecture: string;
      };
      minimizeWindow: () => Promise<void>;
      toggleMaximizeWindow: () => Promise<boolean>;
      closeWindow: () => Promise<void>;
      isWindowMaximized: () => Promise<boolean>;
      onWindowMaximizeChange: (listener: (maximized: boolean) => void) => () => void;
      exportBackup: () => Promise<{ canceled: boolean; filePath?: string }>;
      importBackup: () => Promise<{ canceled: boolean; rollbackDirectory?: string }>;
      openDataDirectory: () => Promise<string>;
      onExportBackup: (listener: () => void) => () => void;
    };
    __campuscueFlushSave?: () => Promise<boolean>;
  }
}
