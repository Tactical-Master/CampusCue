import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BarChart3, Bell, BookOpenCheck, CalendarDays, ChevronDown, ChevronRight, CircleHelp, ClipboardCheck, Database, Edit3, Eye, EyeOff, FileUp, GraduationCap, LayoutDashboard, Menu, MessageSquareText, PanelLeftClose, RefreshCcw, ScanFace, Search, Settings, ShieldCheck, Sparkles, Users, X, AlertTriangle, CheckCircle2, Image, ListTodo } from 'lucide-react';
import CounselorProfileEditor from './CounselorProfileEditor';
import WindowTitleBar from './WindowTitleBar';
import { useWorkbench } from '../store/WorkbenchContext';
import type { PageKey, RiskItem, Student, TodoItem } from '../types';
import { Avatar, Badge, Button, Modal, RiskBadge } from './ui';
import { APP_FULL_NAME } from '../appInfo';

interface LayoutProps {
  page: PageKey;
  studentNo?: string | null;
  onNavigate: (page: PageKey) => void;
  onOpenStudent: (studentNo: string) => void;
  children: ReactNode;
}

const navigation: { group: string; items: { key: PageKey; label: string; icon: typeof LayoutDashboard; badge?: string }[] }[] = [
  { group: '工作空间', items: [
    { key: 'dashboard', label: '工作台首页', icon: LayoutDashboard },
    { key: 'todos', label: '待办中心', icon: ListTodo, badge: '5' },
    { key: 'talks', label: '谈心谈话', icon: MessageSquareText },
    { key: 'risks', label: '风险预警', icon: ShieldCheck, badge: '2' },
  ] },
  { group: '学生管理', items: [
    { key: 'students', label: '学生总览', icon: Users },
    { key: 'photos', label: '班级照片墙', icon: Image },
    { key: 'recognition', label: '认人挑战', icon: ScanFace },
    { key: 'import', label: '信息一键导入', icon: FileUp },
    { key: 'photo-manager', label: '照片批量维护', icon: GraduationCap },
  ] },
  { group: '数据与系统', items: [
    { key: 'analytics', label: '数据看板', icon: BarChart3 },
    { key: 'settings', label: '系统设置', icon: Settings },
  ] },
];

const pageLabels: Record<PageKey, string> = {
  dashboard: '工作台首页', students: '学生总览', photos: '班级照片墙', recognition: '认人挑战', import: '信息一键导入',
  'photo-manager': '照片批量维护', risks: '风险预警', talks: '谈心谈话', todos: '待办中心',
  analytics: '数据看板', settings: '系统设置',
};

export default function Layout({ page, studentNo, onNavigate, onOpenStudent, children }: LayoutProps) {
  const { state, setRole, sensitiveMasked, setSensitiveMasked, toasts, dismissToast, persistence, retryStorage } = useWorkbench();
  const desktopWindows = window.campuscueDesktop?.platform === 'win32';
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileEditOpen, setProfileEditOpen] = useState(false);
  const urgentCount = state.risks.filter((risk) => risk.level === '紧急' && !['已复盘', '误报'].includes(risk.status)).length;
  const todoCount = state.todos.filter((todo) => todo.status !== '已完成').length;
  const saveStatusText = persistence.status === 'saving' ? '正在保存到文件…' : persistence.status === 'error' ? '文件保存异常 · 点击重试' : persistence.lastSavedAt ? `已保存 ${new Date(persistence.lastSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}` : '本地文件存储已启用';

  useEffect(() => {
    const closePopovers = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('.global-search-wrap, .popover-wrap')) return;
      setSearchOpen(false);
      setMessagesOpen(false);
      setProfileOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSearchOpen(false);
      setMessagesOpen(false);
      setProfileOpen(false);
    };
    document.addEventListener('pointerdown', closePopovers);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closePopovers);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  const results = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return { students: [] as Student[], todos: [] as typeof state.todos, risks: [] as typeof state.risks };
    return {
      students: state.students.filter((student) => `${student.姓名}${student.学号}${student.班级}`.toLowerCase().includes(keyword)).slice(0, 5),
      todos: state.todos.filter((todo) => todo.title.toLowerCase().includes(keyword)).slice(0, 3),
      risks: state.risks.filter((risk) => risk.title.toLowerCase().includes(keyword)).slice(0, 3),
    };
  }, [query, state]);

  const navigate = (next: PageKey) => { onNavigate(next); setSidebarOpen(false); setSearchOpen(false); setMessagesOpen(false); setProfileOpen(false); setQuery(''); };
  const openStudent = (studentNo: string) => { onOpenStudent(studentNo); setSearchOpen(false); setQuery(''); };

  return <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${desktopWindows ? 'desktop-app' : ''}`}>
    {desktopWindows && <WindowTitleBar />}
    <aside className={`sidebar ${sidebarOpen ? 'sidebar-mobile-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><GraduationCap size={25} /></div><div className="brand-text"><strong>{APP_FULL_NAME}</strong><span>{state.currentUser.college} · 学生工作门户</span></div><button className="mobile-close" aria-label="关闭导航" onClick={() => setSidebarOpen(false)}><X size={20} /></button></div>
      <div className="sidebar-nav">{navigation.map((group) => <div className="nav-group" key={group.group}>
        <div className="nav-group-label">{group.group}</div>
        {group.items.map((item) => {
          const Icon = item.icon;
          const badge = item.key === 'todos' ? todoCount : item.key === 'risks' ? urgentCount : undefined;
          return <button key={item.key} title={collapsed ? item.label : undefined} className={`nav-item ${page === item.key ? 'active' : ''}`} onClick={() => navigate(item.key)}><Icon size={19} /><span>{item.label}</span>{badge ? <em>{badge}</em> : null}</button>;
        })}
      </div>)}</div>
      <div className="sidebar-bottom">
        <button className={`security-note storage-note storage-${persistence.status}`} onClick={persistence.status === 'error' ? retryStorage : undefined} title={persistence.error || persistence.dataDirectory || '本地文件存储'}><Database size={18} /><div><strong>{persistence.status === 'error' ? '需要检查文件存储' : '数据安全运行中'}</strong><span>{saveStatusText}</span></div>{persistence.status === 'error' && <RefreshCcw size={14} />}</button>
        <button className="collapse-button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? '展开导航' : '收起导航'}><PanelLeftClose size={17} /><span>收起导航</span></button>
      </div>
    </aside>
    {sidebarOpen && <div className="sidebar-mask" onClick={() => setSidebarOpen(false)} />}

    <div className="main-shell">
      <header className="topbar">
        <div className="topbar-left"><button className="mobile-menu icon-button" aria-label="打开导航" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button><div className="breadcrumb"><button type="button" className="breadcrumb-home" title="返回工作台首页" onClick={() => navigate('dashboard')}>{APP_FULL_NAME}</button><ChevronRight size={14} />{page === 'students' && studentNo ? <><button type="button" className="breadcrumb-link" title="返回学生总览" onClick={() => navigate('students')}>学生总览</button><ChevronRight size={14} /><strong aria-current="page">学生详情</strong></> : <strong aria-current="page">{pageLabels[page]}</strong>}</div></div>
        <div className="topbar-actions">
          <div className="global-search-wrap">
            <div className={`global-search ${searchOpen ? 'search-focused' : ''}`}><Search size={17} /><input value={query} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} onFocus={() => { setSearchOpen(true); setMessagesOpen(false); setProfileOpen(false); }} placeholder="搜索学生、学号、待办…" aria-label="全局搜索" />{query && <button aria-label="清空搜索" onClick={() => setQuery('')}><X size={14} /></button>}<kbd>⌘ K</kbd></div>
            {searchOpen && <SearchResults query={query} results={results} onStudent={openStudent} onTodo={() => navigate('todos')} onRisk={() => navigate('risks')} onClose={() => setSearchOpen(false)} />}
          </div>
          <div className="semester"><CalendarDays size={16} /><span>2026—2027学年 · 第一学期</span></div>
          <button className="icon-button help-button" aria-label="帮助中心" onClick={() => setHelpOpen(true)}><CircleHelp size={19} /></button>
          <div className="popover-wrap"><button className="icon-button notification-button" aria-label="消息中心" onClick={() => { setMessagesOpen(!messagesOpen); setProfileOpen(false); }}><Bell size={19} />{urgentCount > 0 && <i />}</button>
            {messagesOpen && <div className="popover notification-popover"><div className="popover-title"><strong>消息中心</strong><Badge tone="blue">{urgentCount + todoCount}条未处理</Badge></div>
              <button className="message-item" onClick={() => navigate('risks')}><span className="message-icon red"><AlertTriangle size={18} /></span><div><strong>{urgentCount}项紧急风险需要关注</strong><p>请及时核验并按流程建立处置事项</p><small>今天 08:42</small></div></button>
              <button className="message-item" onClick={() => navigate('todos')}><span className="message-icon orange"><ClipboardCheck size={18} /></span><div><strong>{todoCount}项待办待处理</strong><p>包含今日到期的风险核验与材料补充</p><small>今天 08:30</small></div></button>
              <button className="message-item" onClick={() => navigate('photos')}><span className="message-icon blue"><BookOpenCheck size={18} /></span><div><strong>班级照片墙已更新</strong><p>查看照片缺失名单并批量维护</p><small>昨天 17:20</small></div></button>
              <button className="popover-footer" onClick={() => { setMessagesOpen(false); navigate('todos'); }}>查看全部消息<ChevronRight size={14} /></button>
            </div>}
          </div>
          <div className="popover-wrap"><button className="user-menu-button" onClick={() => { setProfileOpen(!profileOpen); setMessagesOpen(false); }}><Avatar name={state.currentUser.name} size="small" /><div><strong>{state.currentUser.name}</strong><span>{state.currentUser.role}</span></div><ChevronDown size={15} /></button>
            {profileOpen && <div className="popover profile-popover"><div className="profile-summary"><strong>{state.currentUser.name}</strong><span>{state.currentUser.college} · {state.currentUser.role}</span>{state.currentUser.office && <small>{state.currentUser.office}</small>}</div><button onClick={() => { setProfileOpen(false); setProfileEditOpen(true); }}><span className="menu-action"><Edit3 size={15} />编辑个人资料</span><ChevronRight size={14} /></button><div className="profile-privacy-row"><span className="menu-action">{sensitiveMasked ? <EyeOff size={15} /> : <Eye size={15} />}敏感信息受控</span><input type="checkbox" className="switch" role="switch" aria-label="敏感信息受控" checked={sensitiveMasked} onChange={(event) => setSensitiveMasked(event.target.checked)} /></div><p className="profile-privacy-note">{sensitiveMasked ? '身份证、联系方式和详细地址默认脱敏' : '脱敏已关闭，敏感字段将在画像中明文显示'}</p><div className="popover-label">切换演示视图</div><button className={state.currentUser.role === '辅导员' ? 'selected' : ''} onClick={() => { setRole('辅导员'); setProfileOpen(false); }}>辅导员视图{state.currentUser.role === '辅导员' && <CheckCircle2 size={15} />}</button><button className={state.currentUser.role === '学院管理者' ? 'selected' : ''} onClick={() => { setRole('学院管理者'); setProfileOpen(false); }}>学院管理者视图{state.currentUser.role === '学院管理者' && <CheckCircle2 size={15} />}</button><div className="profile-note">正式版将接入学校统一身份认证</div></div>}
          </div>
        </div>
      </header>
      {state.currentUser.demo && <div className="test-data-notice" role="status"><ShieldCheck size={17} /><span><strong>当前使用测试管理员</strong>，内置测试学生为虚构示例；你自行导入的资料不属于示例。请在“系统设置 → 数据与备份”恢复你的完整备份，或通过信息导入与照片维护录入正式数据。</span></div>}
      <main className="page-content">{children}</main>
      <footer className="app-footer"><span>{APP_FULL_NAME} · 本地文件版</span><span><span className="live-dot" />数据、照片与操作日志保存在本机缓存目录</span></footer>
    </div>

    <div className="toast-stack" aria-live="polite">{toasts.map((toast) => <div key={toast.id} className={`toast toast-${toast.type}`}>{toast.type === 'success' ? <CheckCircle2 size={19} /> : toast.type === 'error' ? <AlertTriangle size={19} /> : <Sparkles size={19} />}<span>{toast.message}</span><button aria-label="关闭提示" onClick={() => dismissToast(toast.id)}><X size={15} /></button></div>)}</div>

    <CounselorProfileEditor open={profileEditOpen} onClose={() => setProfileEditOpen(false)} />
    {helpOpen && <Modal title="快速上手" subtitle="用3分钟完成首次班级数据准备" onClose={() => setHelpOpen(false)} footer={<Button variant="primary" onClick={() => setHelpOpen(false)}>开始使用</Button>}>
      <div className="help-grid"><button onClick={() => { setHelpOpen(false); navigate('import'); }}><span>01</span><div><strong>导入学生名册</strong><p>下载24字段模板，上传后按向导完成映射和校验。</p></div><ChevronRight size={17} /></button><button onClick={() => { setHelpOpen(false); navigate('photo-manager'); }}><span>02</span><div><strong>批量上传照片</strong><p>照片按学号命名并压缩为ZIP，系统自动匹配。</p></div><ChevronRight size={17} /></button><button onClick={() => { setHelpOpen(false); navigate('photos'); }}><span>03</span><div><strong>查看班级照片墙</strong><p>按班级查看照片、姓名、学号、性别和关注状态。</p></div><ChevronRight size={17} /></button></div>
    </Modal>}
  </div>;
}

function SearchResults({ query, results, onStudent, onTodo, onRisk, onClose }: { query: string; results: { students: Student[]; todos: TodoItem[]; risks: RiskItem[] }; onStudent: (studentNo: string) => void; onTodo: () => void; onRisk: () => void; onClose: () => void }) {
  const total = results.students.length + results.todos.length + results.risks.length;
  return <div className="popover search-results"><div className="popover-title"><strong>{query ? `“${query}”的搜索结果` : '快速搜索'}</strong><span>{total}项</span></div>
    {!total && <div className="search-empty"><Search size={22} /><p>未找到匹配结果，请尝试姓名、学号或班级。</p></div>}
    {!!results.students.length && <div className="search-group"><div className="popover-label">学生</div>{results.students.map((student) => <button key={student.学号} className="search-result" onClick={() => onStudent(student.学号)}><Avatar src={student.photoUrl} name={student.姓名} size="small" /><div><strong>{student.姓名}</strong><span>{student.学号} · {student.班级}</span></div><RiskBadge level={student.riskLevel} /></button>)}</div>}
    {!!results.todos.length && <div className="search-group"><div className="popover-label">待办</div>{results.todos.map((todo) => <button key={todo.id} className="search-result compact" onClick={onTodo}><ClipboardCheck size={17} /><div><strong>{todo.title}</strong><span>{todo.source} · {todo.dueDate}</span></div></button>)}</div>}
    {!!results.risks.length && <div className="search-group"><div className="popover-label">风险</div>{results.risks.map((risk) => <button key={risk.id} className="search-result compact" onClick={onRisk}><ShieldCheck size={17} /><div><strong>{risk.title}</strong><span>{risk.level}风险</span></div></button>)}</div>}
    <button className="popover-footer" onClick={onClose}>收起搜索</button>
  </div>;
}
