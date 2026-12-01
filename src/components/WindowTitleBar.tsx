import { useEffect, useState } from 'react';
import { Copy, GraduationCap, Minus, Square, X } from 'lucide-react';
import { APP_FULL_NAME } from '../appInfo';

export default function WindowTitleBar() {
  const desktop = window.campuscueDesktop;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    void desktop?.isWindowMaximized().then((value) => {
      if (active) setMaximized(value);
    });
    const unsubscribe = desktop?.onWindowMaximizeChange((value) => {
      if (active) setMaximized(value);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [desktop]);

  if (desktop?.platform !== 'win32') return null;

  return <header className="window-titlebar" aria-label="窗口标题栏">
    <div className="window-titlebar-drag" onDoubleClick={() => void desktop.toggleMaximizeWindow()}>
      <div className="window-app-mark"><GraduationCap size={16} /></div>
      <strong>{APP_FULL_NAME}</strong>
      <span className="window-titlebar-divider" />
      <span className="window-titlebar-subtitle">学生工作门户</span>
      <span className="window-local-status"><i />本地安全存储</span>
    </div>
    <div className="window-controls">
      <button className="window-control" type="button" aria-label="最小化窗口" title="最小化" onClick={() => void desktop.minimizeWindow()}><Minus size={15} /></button>
      <button className="window-control" type="button" aria-label={maximized ? '还原窗口' : '最大化窗口'} title={maximized ? '还原' : '最大化'} onClick={() => void desktop.toggleMaximizeWindow()}>{maximized ? <Copy size={13} /> : <Square size={12} />}</button>
      <button className="window-control window-close" type="button" aria-label="关闭窗口" title="关闭" onClick={() => void desktop.closeWindow()}><X size={16} /></button>
    </div>
  </header>;
}
