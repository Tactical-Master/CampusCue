import { AlertTriangle, ArrowRight, BookOpenCheck, CalendarCheck, CheckCircle2, ChevronRight, CircleAlert, ClipboardList, FileUp, Image, MessageSquareText, ScanFace, ShieldCheck, Sparkles, TrendingUp, UserRoundCheck, Users } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import { FIELD_KEYS } from '../data';
import type { PageKey } from '../types';
import { Avatar, Badge, Button, EmptyState, LinkButton, RiskBadge } from '../components/ui';

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

export default function Dashboard({ onNavigate, onOpenStudent }: { onNavigate: (page: PageKey) => void; onOpenStudent: (studentNo: string) => void }) {
  const { state, photoFor } = useWorkbench();
  const activeRisks = state.risks.filter((risk) => !['已复盘', '误报'].includes(risk.status));
  const urgentRisks = activeRisks.filter((risk) => risk.level === '紧急');
  const pendingTodos = state.todos.filter((todo) => todo.status !== '已完成');
  const talkedStudentCount = new Set(state.talks.flatMap((talk) => talk.studentNos)).size;
  const coverage = Math.round((talkedStudentCount / state.students.length) * 100);

  return <div className="dashboard-page">
    <section className="welcome-banner">
      <div className="welcome-copy"><div className="welcome-date">{date} · 新学期工作第13周</div><h1>早上好，{state.currentUser.name}</h1><p>今天有 <strong>{urgentRisks.length}项紧急风险</strong> 和 <strong>{pendingTodos.filter((todo) => todo.dueDate <= '2026-11-28').length}项今日待办</strong> 需要优先处理。</p><div className="welcome-tags"><span><ShieldCheck size={15} />所带{state.classes.length}个班级</span><span><Users size={15} />{state.students.length}名学生</span><span><CalendarCheck size={15} />本学期谈话覆盖率{coverage}%</span></div></div>
      <div className="welcome-actions"><Button variant="primary" icon={<MessageSquareText size={17} />} onClick={() => onNavigate('talks')}>发起谈心谈话</Button><Button icon={<ClipboardList size={17} />} onClick={() => onNavigate('todos')}>查看今日待办</Button></div>
      <div className="welcome-orbit orbit-one" /><div className="welcome-orbit orbit-two" /><div className="welcome-spark"><Sparkles size={28} /></div>
    </section>

    <section className="stats-grid">
      <StatCard label="所带学生" value={state.students.length} suffix="人" icon={<Users size={22} />} tone="blue" footer="覆盖3个班级" onClick={() => onNavigate('students')} />
      <StatCard label="重点关注" value={state.students.filter((student) => student.riskLevel !== '一般').length} suffix="人" icon={<UserRoundCheck size={22} />} tone="orange" footer="较上周 +2 人" onClick={() => onNavigate('risks')} />
      <StatCard label="待处理风险" value={activeRisks.length} suffix="项" icon={<ShieldCheck size={22} />} tone="red" footer={`${urgentRisks.length}项紧急`} onClick={() => onNavigate('risks')} />
      <StatCard label="本月谈话" value={state.talks.length} suffix="次" icon={<MessageSquareText size={22} />} tone="green" footer={`覆盖率 ${coverage}%`} onClick={() => onNavigate('talks')} />
    </section>

    <div className="dashboard-columns">
      <div className="dashboard-main">
        <section className="panel risk-panel">
          <div className="panel-header"><div><h2>今日关注</h2><p>优先处理紧急风险与即将到期事项</p></div><LinkButton onClick={() => onNavigate('risks')}>查看全部</LinkButton></div>
          <div className="risk-list">{activeRisks.slice(0, 3).map((risk) => {
            const student = state.students.find((item) => item.学号 === risk.studentNo);
            if (!student) return null;
            return <button className="risk-list-item" key={risk.id} onClick={() => onOpenStudent(student.学号)}><span className={`risk-symbol ${risk.level === '紧急' ? 'red' : 'orange'}`}>{risk.level === '紧急' ? <AlertTriangle size={19} /> : <CircleAlert size={19} />}</span><div className="risk-list-copy"><div><strong>{risk.title}</strong><RiskBadge level={risk.level} /></div><p>{student.姓名} · {student.学号} · {risk.type}</p><small>{risk.reason}</small></div><div className="risk-list-meta"><span>{risk.dueDate.slice(5)}前处置</span><ChevronRight size={17} /></div></button>;
          })}{!activeRisks.length && <EmptyState title="当前无待处理风险" description="新的风险提醒将在这里集中展示。" />}</div>
        </section>

        <section className="panel todo-panel">
          <div className="panel-header"><div><h2>我的待办</h2><p>按截止时间排序，共{pendingTodos.length}项</p></div><LinkButton onClick={() => onNavigate('todos')}>进入待办中心</LinkButton></div>
          <div className="dashboard-todo-list">{pendingTodos.slice(0, 4).map((todo) => <div className="dashboard-todo" key={todo.id}><span className={`todo-check ${todo.priority === '紧急' ? 'urgent' : ''}`} /><div><strong>{todo.title}</strong><p>{todo.type} · {todo.source}</p></div><div className="todo-date"><span className={todo.dueDate <= '2026-11-28' ? 'text-danger' : ''}>{todo.dueDate === '2026-11-28' ? '今天' : todo.dueDate.slice(5)}</span><Badge tone={todo.priority === '紧急' ? 'red' : todo.priority === '重要' ? 'orange' : 'neutral'}>{todo.priority}</Badge></div><Button size="small" onClick={() => onNavigate('todos')}>处理</Button></div>)}</div>
        </section>

        <section className="quick-section"><div className="section-heading"><h2>常用应用</h2><span>让高频操作更快捷</span></div><div className="quick-grid">
          <QuickAction icon={<ScanFace size={23} />} title="认人挑战" description="看照片猜姓名，轻松记住每位同学" color="purple" wide onClick={() => onNavigate('recognition')} />
          <QuickAction icon={<Image size={23} />} title="班级照片墙" description="按班级快速识别学生" color="blue" onClick={() => onNavigate('photos')} />
          <QuickAction icon={<FileUp size={23} />} title="信息一键导入" description={`${FIELD_KEYS.length}字段模板与批量校验`} color="purple" onClick={() => onNavigate('import')} />
          <QuickAction icon={<MessageSquareText size={23} />} title="谈心谈话" description="记录谈话与后续任务" color="green" onClick={() => onNavigate('talks')} />
          <QuickAction icon={<BookOpenCheck size={23} />} title="数据看板" description="掌握工作覆盖与进度" color="orange" onClick={() => onNavigate('analytics')} />
        </div></section>
      </div>

      <aside className="dashboard-side">
        <section className="panel class-panel"><div className="panel-header"><div><h2>班级概览</h2><p>2024级 · 本人负责</p></div><button className="icon-button" aria-label="查看班级" onClick={() => onNavigate('photos')}><ArrowRight size={17} /></button></div><div className="class-list">{state.classes.map((classInfo, index) => {
          const students = state.students.filter((student) => student.班级 === classInfo.name);
          const hasPhoto = students.filter((student) => photoFor(student)).length;
          return <button className="class-card" key={classInfo.id} onClick={() => onNavigate('photos')}><div className={`class-card-icon class-icon-${index}`}><Users size={20} /></div><div className="class-card-copy"><strong>{classInfo.name}</strong><span>{classInfo.major}</span><div className="class-progress"><i style={{ width: `${(hasPhoto / students.length) * 100}%` }} /></div><small>照片完整率 {students.length ? Math.round((hasPhoto / students.length) * 100) : 0}%</small></div><div className="class-card-count"><strong>{students.length}</strong><span>人</span></div></button>;
        })}</div><Button className="full-width" icon={<Image size={16} />} onClick={() => onNavigate('photos')}>进入班级照片墙</Button></section>

        <section className="panel work-trend"><div className="panel-header"><div><h2>本周工作趋势</h2><p>11月23日—11月29日</p></div><Badge tone="green"><TrendingUp size={13} />较上周 +12%</Badge></div><div className="bar-chart"><div className="chart-y"><span>8</span><span>6</span><span>4</span><span>2</span><span>0</span></div><div className="chart-bars">{[4, 6, 5, 8, 7, 3, 2].map((value, index) => <div className="bar-column" key={index}><div className={`bar ${index === 3 ? 'bar-highlight' : ''}`} style={{ height: `${value * 12}%` }}><span>{value}</span></div><small>{['一', '二', '三', '四', '五', '六', '日'][index]}</small></div>)}</div></div><div className="trend-summary"><span><CheckCircle2 size={16} />已完成事项 <strong>28</strong></span><span>谈话 <strong>12</strong></span><span>风险处置 <strong>6</strong></span></div></section>

        <section className="panel recent-panel"><div className="panel-header"><div><h2>最近访问</h2><p>继续处理最近查看的学生</p></div></div><div className="recent-students">{state.students.slice(0, 4).map((student) => <button key={student.学号} onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="small" /><div><strong>{student.姓名}</strong><span>{student.班级}</span></div><RiskBadge level={student.riskLevel} /></button>)}</div></section>
      </aside>
    </div>
  </div>;
}

function StatCard({ label, value, suffix, icon, tone, footer, onClick }: { label: string; value: number; suffix: string; icon: React.ReactNode; tone: string; footer: string; onClick: () => void }) {
  return <button className={`stat-card stat-${tone}`} onClick={onClick}><div className="stat-card-top"><span>{label}</span><div className="stat-icon">{icon}</div></div><div className="stat-value">{value}<small>{suffix}</small></div><div className="stat-footer">{footer}<ChevronRight size={14} /></div></button>;
}

function QuickAction({ icon, title, description, color, wide = false, onClick }: { icon: React.ReactNode; title: string; description: string; color: string; wide?: boolean; onClick: () => void }) {
  return <button className={`quick-action ${wide ? 'quick-action-game' : ''}`} onClick={onClick}><span className={`quick-icon quick-${color}`}>{icon}</span><div><strong>{title}</strong><p>{description}</p></div><ChevronRight size={17} /></button>;
}
