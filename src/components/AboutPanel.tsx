import { useEffect, useState } from 'react';
import type { UpdateStatus } from '../desktop';
import {
  Check,
  Copy,
  Database,
  GraduationCap,
  HardDrive,
  Link2,
  Info,
  MonitorSmartphone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Badge, Button } from './ui';
import { APP_ENGLISH_NAME, APP_FULL_NAME, APP_ID, APP_NAME, APP_VERSION, PROJECT_MAINTAINER } from '../appInfo';
import { FIELD_KEYS } from '../data';

const platformNames: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

const features = [
  `学生档案与 ${FIELD_KEYS.length} 字段批量导入`,
  '班级照片墙与照片批量识别',
  '认人挑战、自定义标签与班级职务',
  '风险关注、谈心谈话与待办中心',
  '班级对比、学院汇总与数据看板',
  '完整备份恢复与持续操作审计',
];

export default function AboutPanel({
  dataDirectory,
  onOpenDataSettings,
  onNotify,
}: {
  dataDirectory?: string;
  onOpenDataSettings: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const desktop = window.campuscueDesktop;
  const version = desktop?.version || APP_VERSION;
  const platform = desktop ? platformNames[desktop.platform] || desktop.platform : 'Web';
  const runtime = desktop?.runtime;
  const mode = desktop ? `${platform} 桌面版` : '浏览器版';
  const updates = desktop?.platform === 'win32' ? desktop.updates : undefined;
  const [update, setUpdate] = useState<UpdateStatus>({ phase: 'idle' });
  useEffect(() => {
    if (!updates) return;
    let active = true;
    let received = false;
    const unsubscribe = updates.subscribe((status) => {
      received = true;
      setUpdate(status);
    });
    void updates.status().then((status) => {
      if (active && !received) setUpdate(status);
    }, () => {
      if (active && !received) setUpdate({ phase: 'error', message: '暂时无法获取更新状态，请重试。' });
    });
    return () => { active = false; unsubscribe(); };
  }, [updates]);
  const updateBusy = update.phase === 'checking' || update.phase === 'downloading' || update.phase === 'installing';
  const updateLabel = update.phase === 'available' ? `${update.canInstall ? '更新至' : '下载'} v${update.version}`
    : update.phase === 'checking' ? '正在检查…'
    : update.phase === 'downloading' ? `正在下载 ${update.progress}%`
    : update.phase === 'installing' ? '正在保存并安装…'
    : '检查更新';
  const runUpdate = async () => {
    if (!updates || updateBusy) return;
    try {
      setUpdate(await (update.phase === 'available' ? updates.apply() : updates.check()));
    } catch {
      setUpdate({ phase: 'error', message: '更新未能启动，请稍后重试。' });
    }
  };

  const copyVersionInfo = async () => {
    const details = [
      `${APP_FULL_NAME} ${version}`,
      `运行模式：${mode}`,
      `应用标识：${APP_ID}`,
      ...(runtime
        ? [
            `Electron：${runtime.electron}`,
            `Chromium：${runtime.chromium}`,
            `Node.js：${runtime.node}`,
            `架构：${runtime.architecture}`,
          ]
        : []),
      `数据目录：${dataDirectory || '系统应用缓存目录'}`,
    ];
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(details.join('\n'));
      onNotify('版本与运行环境信息已复制，可直接粘贴给技术支持人员。');
    } catch {
      onNotify('复制失败，请手动记录当前版本与运行环境信息。', 'error');
    }
  };

  return (
    <div className="about-content">
      <section className="panel about-hero">
        <div className="about-brand">
          <div className="about-app-icon"><GraduationCap size={34} /></div>
          <div className="about-brand-copy">
            <div className="about-title-line">
              <h2>{APP_NAME}</h2>
              <Badge tone="purple">v{version}</Badge>
              {updates && <Button size="small" variant={update.phase === 'available' ? 'primary' : 'secondary'} disabled={updateBusy} onClick={() => void runUpdate()}>{updateLabel}</Button>}
            </div>
            {updates && <div className="about-update-status" role="status">
              {update.phase === 'current' && '已是最新版本。'}
              {update.phase === 'available' && !update.canInstall && '请从发布页下载适合当前使用方式的版本。'}
              {update.phase === 'error' && <>{update.message} <Button size="small" variant="ghost" onClick={() => void updates.releases().catch(() => onNotify('无法打开发布页。', 'error'))}>打开发布页</Button></>}
            </div>}
            <p>{APP_NAME} · {APP_ENGLISH_NAME}，面向高校辅导员的本地学生工作台</p>
            <div className="about-badges">
              <Badge tone="green" dot>{mode}</Badge>
              <Badge tone="blue">离线优先</Badge>
              <Badge tone="neutral">本地文件存储</Badge>
            </div>
          </div>
        </div>
        <div className="about-hero-actions">
          <Button icon={<Copy size={16} />} onClick={() => void copyVersionInfo()}>复制版本信息</Button>
          <Button variant="ghost" icon={<HardDrive size={16} />} onClick={onOpenDataSettings}>数据与备份</Button>
        </div>
        <div className="about-highlights">
          <div><strong>{FIELD_KEYS.length}</strong><span>标准导入字段</span></div>
          <div><strong>6</strong><span>核心工作模块</span></div>
          <div><strong>100%</strong><span>业务数据本地保存</span></div>
          <div><strong>持续</strong><span>操作日志留痕</span></div>
        </div>
      </section>

      <div className="about-grid">
        <section className="panel about-card">
          <div className="panel-heading"><div><h3>版本与运行环境</h3><p>排查问题时可一并复制给技术支持人员</p></div><MonitorSmartphone size={20} /></div>
          <dl className="about-info-list">
            <div><dt>产品名称</dt><dd>{APP_FULL_NAME}</dd></div>
            <div><dt>详细版本</dt><dd><strong>v{version}</strong></dd></div>
            <div><dt>运行模式</dt><dd>{mode}</dd></div>
            <div><dt>应用标识</dt><dd><code>{APP_ID}</code></dd></div>
            {runtime && <>
              <div><dt>Electron</dt><dd>{runtime.electron}</dd></div>
              <div><dt>Chromium</dt><dd>{runtime.chromium}</dd></div>
              <div><dt>Node.js</dt><dd>{runtime.node}</dd></div>
              <div><dt>系统架构</dt><dd>{runtime.architecture}</dd></div>
            </>}
            <div><dt>数据格式</dt><dd>本地 JSON 与追加式审计日志</dd></div>
          </dl>
        </section>

        <section className="panel about-card">
          <div className="panel-heading"><div><h3>主要功能</h3><p>围绕辅导员日常学生工作流程设计</p></div><Sparkles size={20} /></div>
          <ul className="about-feature-list">
            {features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}
          </ul>
          <div className="about-note"><Info size={16} /><p>角色权限目前用于本机工作流演示，不替代学校统一身份认证与正式服务端授权。</p></div>
        </section>

        <section className="panel about-card">
          <div className="panel-heading"><div><h3>数据与隐私</h3><p>程序文件与业务数据相互独立</p></div><ShieldCheck size={20} /></div>
          <div className="about-privacy-points">
            <div><Database size={18} /><p>学生资料、照片、偏好和审计日志均保存在本机，不提供自动云同步。</p></div>
            <div><HardDrive size={18} /><p>卸载或覆盖升级程序不会主动删除缓存中的业务数据。</p></div>
            <div><ShieldCheck size={18} /><p>完整备份可能包含敏感字段，请按学校要求加密保存并限制访问。</p></div>
          </div>
          <div className="about-directory"><span>当前缓存数据目录</span><code>{dataDirectory || '系统自动创建的应用缓存目录'}</code></div>
        </section>

        <section className="panel about-card">
          <div className="panel-heading"><div><h3>升级与使用提示</h3><p>放心升级，同时保留本机工作记录</p></div><Info size={20} /></div>
          <ol className="about-tips">
            <li><span>1</span><p>升级前先完全退出旧版程序，并建议在“数据与备份”中导出完整备份。</p></li>
            <li><span>2</span><p>安装版使用固定应用标识，后续版本可在原位置覆盖升级；免安装版可直接解压到新文件夹。</p></li>
            <li><span>3</span><p>首次启动仅包含虚构示例数据，正式使用前请导入学生名单、维护照片或恢复自己的备份。</p></li>
            <li><span>4</span><p>如遇保存异常，请先检查缓存目录是否可写，再使用“重新连接 / 重试”。</p></li>
          </ol>
        </section>
      </div>

      <section className="panel about-card" aria-labelledby="about-github-title">
        <div className="panel-heading"><div><h3 id="about-github-title">开发者与 GitHub</h3><p>查看项目维护者主页与代码仓库</p></div><Link2 size={20} aria-hidden="true" /></div>
        <dl className="about-info-list">
          <div><dt>项目维护者</dt><dd>{PROJECT_MAINTAINER.displayName}</dd></div>
          <div><dt>GitHub 主页</dt><dd><a href={PROJECT_MAINTAINER.profileUrl} target="_blank" rel="noopener noreferrer">@{PROJECT_MAINTAINER.githubHandle}</a></dd></div>
          <div><dt>项目仓库</dt><dd><a href={PROJECT_MAINTAINER.repositoryUrl} target="_blank" rel="noopener noreferrer">{PROJECT_MAINTAINER.repositoryUrl}</a></dd></div>
        </dl>
      </section>

      <div className="about-footer-note"><GraduationCap size={15} /><span>{APP_FULL_NAME} · 让信息录入更轻松，让学生工作更有依据。</span></div>
    </div>
  );
}
