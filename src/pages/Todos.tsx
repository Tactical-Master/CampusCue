import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronRight, CircleDot, Clock3, Download, Eye, Filter, ListTodo, Pencil, Plus, Search, Trash2, UserRound, X } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import { downloadCsv } from '../lib/importEngine';
import type { TodoItem, TodoStatus } from '../types';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, Modal, PageHeader } from '../components/ui';

const statuses: TodoStatus[] = ['待接收', '处理中', '待协同', '待补充', '已完成'];
const statusTones: Record<TodoStatus, 'neutral' | 'blue' | 'purple' | 'orange' | 'green'> = { 待接收: 'neutral', 处理中: 'blue', 待协同: 'purple', 待补充: 'orange', 已完成: 'green' };
const todoTypes = ['日常事务', '风险核验', '风险回访', '谈话回访', '材料审核', '照片维护', '工作统计', '批量任务'];
const todoSources = ['个人工作台', '风险预警', '谈心谈话', '班级照片墙', '资助业务', '帮扶计划', '学生总览'];

export default function Todos({ onOpenStudent, onNavigate }: { onOpenStudent: (studentNo: string) => void; onNavigate: (page: 'risks' | 'talks' | 'photos') => void }) {
  const { state, photoFor, updateTodo, deleteTodo, notify } = useWorkbench();
  const [status, setStatus] = useState<TodoStatus | '全部'>('全部');
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('全部优先级');
  const [source, setSource] = useState('全部来源');
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TodoItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TodoItem | null>(null);
  const [completeTarget, setCompleteTarget] = useState<TodoItem | null>(null);
  const [completionNote, setCompletionNote] = useState('');
  const [sortByDue, setSortByDue] = useState(true);
  const today = '2026-11-28';
  const todos = state.todos;
  const active = todos.filter((todo) => todo.status !== '已完成');
  const overdue = active.filter((todo) => todo.dueDate < today);
  const dueToday = active.filter((todo) => todo.dueDate === today);
  const completed = todos.filter((todo) => todo.status === '已完成').length;
  const completionRate = todos.length ? Math.round((completed / todos.length) * 100) : 0;
  const filtered = useMemo(() => todos.filter((todo) => {
    const student = state.students.find((item) => item.学号 === todo.studentNo);
    return (status === '全部' || todo.status === status)
      && (priority === '全部优先级' || todo.priority === priority)
      && (source === '全部来源' || todo.source === source)
      && `${todo.title}${student?.姓名 ?? ''}${todo.source}`.toLowerCase().includes(query.toLowerCase());
  }).sort((a, b) => sortByDue ? a.dueDate.localeCompare(b.dueDate) : Number(b.priority === '紧急') - Number(a.priority === '紧急')), [todos, state.students, status, priority, source, query, sortByDue]);
  const toggleComplete = (todo: TodoItem) => {
    if (todo.status === '已完成') { updateTodo(todo.id, '待接收'); notify('已恢复为待接收。', 'info'); }
    else { setCompleteTarget(todo); setCompletionNote(''); }
  };
  const complete = () => { if (completeTarget && completionNote.trim()) { updateTodo(completeTarget.id, '已完成', completionNote.trim()); notify('任务已完成，处理结果已记入工作记录。'); } else if (completeTarget) { notify('请填写处理结果后再完成任务。', 'error'); } };
  const exportTodos = () => { downloadCsv('学生工作待办.csv', [['标题', '状态', '优先级', '来源', '截止日期', '关联学生'], ...filtered.map((todo) => [todo.title, todo.status, todo.priority, todo.source, todo.dueDate, state.students.find((student) => student.学号 === todo.studentNo)?.姓名 ?? ''])]); notify(`已导出${filtered.length}项待办。`); };
  const nextAction = (todo: TodoItem) => updateTodo(todo.id, todo.status === '处理中' ? '待接收' : '处理中');

  return <div>
    <PageHeader eyebrow="TASK CENTER" title="待办中心" description="把风险、谈话、照片维护和日常事务汇聚成一条清晰的行动清单。" actions={<><Button icon={<Download size={16} />} onClick={exportTodos}>导出待办</Button><Button variant="primary" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>新建待办</Button></>} />
    <div className="todo-summary-grid"><button className={`todo-summary-card ${status === '全部' ? 'selected' : ''}`} onClick={() => setStatus('全部')}><span className="stat-icon blue"><ListTodo size={21} /></span><div><span>全部待办</span><strong>{todos.length}</strong></div><ArrowRight size={17} /></button><button className={`todo-summary-card ${dueToday.length && status === '待接收' ? 'selected' : ''}`} onClick={() => setStatus('待接收')}><span className="stat-icon orange"><Clock3 size={21} /></span><div><span>今日到期</span><strong>{dueToday.length}</strong></div><Badge tone="orange">优先处理</Badge></button><button className="todo-summary-card" onClick={() => { setStatus('全部'); setPriority('全部优先级'); setSource('全部来源'); setQuery(''); setSortByDue(true); }}><span className="stat-icon red"><AlertTriangle size={21} /></span><div><span>已逾期</span><strong>{overdue.length}</strong></div><Badge tone="red">需关注</Badge></button><div className="todo-summary-card progress-card"><div className="progress-ring" style={{ '--progress': `${completionRate * 3.6}deg` } as React.CSSProperties}><strong>{completionRate}%</strong></div><div><span>本期完成率</span><p>{completed}/{todos.length} 项任务已完成</p></div></div></div>
    <div className="todo-layout"><section className="panel"><div className="list-toolbar todo-toolbar"><div className="segmented-tabs"><button className={status === '全部' ? 'active' : ''} onClick={() => setStatus('全部')}>全部<span>{todos.length}</span></button>{statuses.map((item) => <button key={item} className={status === item ? 'active' : ''} onClick={() => setStatus(item)}>{item}<span>{todos.filter((todo) => todo.status === item).length}</span></button>)}</div></div><div className="todo-filters"><div className="filter-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索任务或学生" />{query && <button onClick={() => setQuery('')}><X size={14} /></button>}</div><div className="filter-select"><Filter size={15} /><select value={priority} onChange={(event) => setPriority(event.target.value)}><option>全部优先级</option><option>紧急</option><option>重要</option><option>普通</option></select></div><div className="filter-select"><select value={source} onChange={(event) => setSource(event.target.value)}><option>全部来源</option>{Array.from(new Set(todos.map((todo) => todo.source))).map((item) => <option key={item}>{item}</option>)}</select></div><button className={`sort-button ${sortByDue ? 'active' : ''}`} onClick={() => setSortByDue(!sortByDue)}><CalendarDays size={15} />{sortByDue ? '按截止日期' : '按优先级'}</button></div>
      <div className="todo-list">{filtered.map((todo) => {
        const student = state.students.find((item) => item.学号 === todo.studentNo);
        const isOverdue = todo.status !== '已完成' && todo.dueDate < today;
        const isDone = todo.status === '已完成';
        return <article className={`todo-item ${isDone ? 'todo-done' : ''}`} key={todo.id}>
          <button className={`todo-checkbox ${isDone ? 'checked' : ''}`} onClick={() => toggleComplete(todo)} aria-label={isDone ? '恢复待办' : '完成待办'}>{isDone ? <Check size={15} /> : null}</button>
          <div className="todo-item-content">
            <div className="todo-title-line"><h3><button className="todo-title-button" onClick={() => setEditTarget(todo)} title="查看或修改待办">{todo.title}<Eye size={13} /></button></h3><Badge tone={todo.priority === '紧急' ? 'red' : todo.priority === '重要' ? 'orange' : 'neutral'}>{todo.priority}</Badge></div>
            <div className="todo-meta"><span className={`todo-due ${isOverdue ? 'overdue' : todo.dueDate === today ? 'today' : ''}`}><CalendarDays size={14} />{isDone ? `${todo.dueDate} 截止` : todo.dueDate === today ? '今天到期' : isOverdue ? `已逾期${Math.ceil((Date.parse(today) - Date.parse(todo.dueDate)) / 86400000)}天` : `${todo.dueDate} 截止`}</span><span><CircleDot size={14} />{todo.type}</span><span><ListTodo size={14} />{todo.source}</span>{student && <button onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="tiny" />{student.姓名}<ChevronRight size={13} /></button>}</div>
            {todo.result && <button className="todo-result-preview" onClick={() => setEditTarget(todo)}><CheckCircle2 size={14} /><span><strong>{isDone ? '处理结果' : '上次处理结果'}：</strong>{todo.result}</span></button>}
          </div>
          <div className="todo-actions"><Badge tone={statusTones[todo.status]}>{todo.status}</Badge>{isDone ? <Button size="small" icon={<Eye size={14} />} onClick={() => setEditTarget(todo)}>查看/修改</Button> : <><Button size="small" variant={todo.status === '处理中' ? 'primary' : 'secondary'} onClick={() => todo.status === '处理中' ? toggleComplete(todo) : nextAction(todo)}>{todo.status === '处理中' ? '完成' : '开始处理'}</Button><button className="icon-button todo-icon-action" onClick={() => setEditTarget(todo)} aria-label={`编辑待办：${todo.title}`} title="查看或修改"><Pencil size={14} /></button></>}<button className="icon-button todo-icon-action todo-delete-action" onClick={() => setDeleteTarget(todo)} aria-label={`删除待办：${todo.title}`} title="删除待办"><Trash2 size={14} /></button></div>
        </article>;
      })}{!filtered.length && <EmptyState title="当前没有符合条件的待办" description="调整筛选条件，或新建一项任务。" action={<Button variant="primary" onClick={() => setAddOpen(true)}>新建待办</Button>} />}</div><div className="table-pagination"><span>显示 {filtered.length} 项，共 {todos.length} 项</span><span className="muted">点击标题或“查看/修改”可维护事项，已完成待办也可编辑</span></div>
    </section><aside className="todo-sidebar"><div className="panel focus-panel"><div className="panel-heading"><div><h3>今日专注</h3><p>建议按优先级推进</p></div><span className="stat-icon purple"><CheckCircle2 size={20} /></span></div><div className="focus-count"><strong>{dueToday.length + overdue.length}</strong><span>项任务需要优先关注</span></div><div className="focus-list">{active.filter((todo) => todo.dueDate <= today).slice(0, 3).map((todo) => <button key={todo.id} onClick={() => { setStatus('全部'); setQuery(todo.title); }}><span className={`focus-dot ${todo.priority === '紧急' ? 'red' : 'orange'}`} /><div><strong>{todo.title}</strong><small>{todo.dueDate === today ? '今天到期' : '已逾期'} · {todo.priority}</small></div><ChevronRight size={15} /></button>)}</div></div><div className="panel quick-create-panel"><h3>按业务快速创建</h3><p>从来源系统带入关联信息</p><button onClick={() => onNavigate('risks')}><span className="message-icon red"><AlertTriangle size={17} /></span><div><strong>风险处置任务</strong><small>从风险事项建立处置计划</small></div><ChevronRight size={16} /></button><button onClick={() => onNavigate('talks')}><span className="message-icon blue"><CheckCircle2 size={17} /></span><div><strong>谈话回访任务</strong><small>为谈话结论设置回访提醒</small></div><ChevronRight size={16} /></button><button onClick={() => onNavigate('photos')}><span className="message-icon orange"><UserRound size={17} /></span><div><strong>照片补录任务</strong><small>按班级生成缺失照片清单</small></div><ChevronRight size={16} /></button></div></aside></div>
    {addOpen && <TodoEditor onClose={() => setAddOpen(false)} onSaved={() => { setAddOpen(false); notify('待办已创建。'); }} />}
    {editTarget && <TodoEditor todo={editTarget} onClose={() => setEditTarget(null)} onSaved={() => setEditTarget(null)} />}
    {deleteTarget && <ConfirmDialog title="删除待办事项" description={`确定删除“${deleteTarget.title}”吗？删除后无法恢复，但不会删除关联的学生、风险或谈话记录。`} confirmText="确认删除" danger onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTodo(deleteTarget.id)} />}
    {completeTarget && <Modal title="完成待办" subtitle="记录处理结果，让工作过程可追溯" onClose={() => setCompleteTarget(null)} width="small" footer={<><Button onClick={() => setCompleteTarget(null)}>取消</Button><Button variant="primary" icon={<Check size={16} />} disabled={!completionNote.trim()} onClick={complete}>确认完成</Button></>}><div className="confirm-task-title"><CheckCircle2 size={21} /><strong>{completeTarget.title}</strong></div><label className="form-field">处理结果<i>*</i><textarea autoFocus value={completionNote} onChange={(event) => setCompletionNote(event.target.value)} rows={4} placeholder="请简要说明处理结果和后续安排" /></label><p className="field-help">处理结果将与完成时间、操作人一同记入待办和审计记录。</p></Modal>}
  </div>;
}

interface TodoForm {
  title: string;
  type: string;
  studentNo: string;
  dueDate: string;
  status: TodoStatus;
  priority: TodoItem['priority'];
  source: string;
  result: string;
}

function TodoEditor({ todo, onClose, onSaved }: { todo?: TodoItem; onClose: () => void; onSaved: () => void }) {
  const { state, addTodo, editTodo } = useWorkbench();
  const [form, setForm] = useState<TodoForm>(() => ({
    title: todo?.title ?? '',
    type: todo?.type ?? '日常事务',
    studentNo: todo?.studentNo ?? '',
    dueDate: todo?.dueDate ?? '2026-12-01',
    status: todo?.status ?? '待接收',
    priority: todo?.priority ?? '普通',
    source: todo?.source ?? '个人工作台',
    result: todo?.result ?? '',
  }));
  const canSave = !!form.title.trim() && !!form.dueDate && (form.status !== '已完成' || !!form.result.trim());
  const save = () => {
    if (!canSave) return;
    const details = {
      title: form.title.trim(),
      type: form.type,
      studentNo: form.studentNo || undefined,
      dueDate: form.dueDate,
      status: form.status,
      priority: form.priority,
      source: form.source.trim(),
      result: form.result.trim() || undefined,
    };
    if (todo) {
      if (editTodo(todo.id, details)) onSaved();
    } else {
      addTodo(details);
      onSaved();
    }
  };
  return <Modal title={todo ? '查看 / 修改待办' : '新建待办'} subtitle={todo ? '已完成事项也可继续查看和维护，保存后会记录到审计日志' : '创建一项清晰、可跟进的工作任务'} onClose={onClose} width="medium" footer={<><Button onClick={onClose}>取消</Button><Button variant="primary" icon={todo ? <Check size={16} /> : <Plus size={16} />} disabled={!canSave} onClick={save}>{todo ? '保存修改' : '创建待办'}</Button></>}>
    <div className="form-stack">
      {todo && <div className="todo-created-at"><span>创建时间</span><strong>{todo.createdAt.replace('T', ' ').slice(0, 16)}</strong><Badge tone={statusTones[form.status]}>{form.status}</Badge></div>}
      <label className="form-field">任务标题<i>*</i><input autoFocus value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="例如：完成重点关注学生回访" /></label>
      <div className="form-grid">
        <label className="form-field">任务类型<select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}>{Array.from(new Set([...todoTypes, form.type])).map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="form-field">当前状态<select value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as TodoStatus }))}>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="form-field">优先级<select value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as TodoItem['priority'] }))}><option>普通</option><option>重要</option><option>紧急</option></select></label>
        <label className="form-field">关联学生<select value={form.studentNo} onChange={(event) => setForm((current) => ({ ...current, studentNo: event.target.value }))}><option value="">不关联学生</option>{state.students.map((student) => <option value={student.学号} key={student.学号}>{student.姓名} · {student.学号}</option>)}</select></label>
        <label className="form-field">截止日期<i>*</i><input type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} /></label>
        <label className="form-field">任务来源<select value={form.source} onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))}>{Array.from(new Set([...todoSources, form.source])).map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      <label className="form-field">处理结果{form.status === '已完成' && <i>*</i>}<textarea value={form.result} onChange={(event) => setForm((current) => ({ ...current, result: event.target.value }))} rows={4} placeholder={form.status === '已完成' ? '请简要说明处理结果和后续安排' : '可先留空，完成待办时再填写'} /></label>
      <p className="field-help">标记为“已完成”时必须填写处理结果；重新打开待办时会保留原处理结果，便于追溯。</p>
    </div>
  </Modal>;
}
