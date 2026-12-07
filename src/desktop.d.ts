export type UpdateStatus =
  | { phase: 'idle' | 'checking' | 'current' | 'installing' }
  | { phase: 'available'; version: string; canInstall: boolean }
  | { phase: 'downloading'; progress: number }
  | { phase: 'error'; message: string };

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
      updates?: {
        status: () => Promise<UpdateStatus>;
        check: () => Promise<UpdateStatus>;
        apply: () => Promise<UpdateStatus>;
        releases: () => Promise<void>;
        subscribe: (listener: (status: UpdateStatus) => void) => () => void;
      };
      onExportBackup: (listener: () => void) => () => void;
    };
    __campuscueFlushSave?: () => Promise<boolean>;
  }
}
