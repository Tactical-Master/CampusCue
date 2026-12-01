import { useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, ChevronRight, CircleAlert, Clock3, FileCheck2, Filter, Plus, Search, Send, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import type { RiskItem, RiskLevel, RiskStatus } from '../types';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, Modal, PageHeader, RiskBadge } from '../components/ui';

const statuses: ('全部状态' | RiskStatus)[] = ['全部状态', '待核验', '处理中', '待协同', '已复盘', '误报'];

export default function Risks({ onOpenStudent }: { onOpenStudent: (studentNo: string) => void }) {
  const { state, getStudent, photoFor, updateRisk, updateStudent, addRisk, deleteRisk, notify } = useWorkbench();
  const [status, setStatus] = useState<'全部状态' | RiskStatus>('全部状态');
  const [level, setLevel] = useState('全部等级');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [action, setAction] = useState<{ risk: RiskItem; type: 'verify' | 'collaborate' | 'close' | 'false' } | null>(null);
  const [note, setNote] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RiskItem | null>(null);

  const filtered = useMemo(() => state.risks.filter((risk) => {
    const student = getStudent(risk.studentNo);
    return (status === '全部状态' || risk.status === status) && (level === '全部等级' || risk.level === level) && `${risk.title}${student?.姓名 ?? ''}${student?.学号 ?? ''}`.toLowerCase().includes(query.toLowerCase());
  }), [state.risks, status, level, query, getStudent]);
  const active = state.risks.filter((risk) => !['已复盘', '误报'].includes(risk.status));
  const selectedRisk = state.risks.find((risk) => risk.id === selected);
  const selectedStudent = selectedRisk ? getStudent(selectedRisk.studentNo) : undefined;

  const performAction = () => {
    if (!action || !note.trim()) { notify('请填写处理说明，操作将记录到处置时间线。', 'error'); return; }
    const time = new Date().toISOString();
    const next = { ...action.risk, timeline: [...action.risk.timeline, { time, text: note.trim() }] };
    if (action.type === 'verify') next.status = '处理中';
    if (action.type === 'collaborate') next.status = '待协同';
    if (action.type === 'close') { next.status = '已复盘'; next.result = note.trim(); }
    if (action.type === 'false') { next.status = '误报'; next.result = note.trim(); }
    updateRisk(next);
    if (action.type === 'close') {
      const student = getStudent(action.risk.studentNo);
      if (student) updateStudentSafe(student, action.risk.id);
    }
    notify(action.type === 'close' ? '风险事项已复盘归档。' : action.type === 'false' ? '已标记为误报，将用于规则评估。' : '处置记录已更新。');
    setAction(null); setNote('');
  };
  const updateStudentSafe = (student: NonNullable<ReturnType<typeof getStudent>>, riskId: string) => {
    const otherActive = active.some((risk) => risk.id !== riskId && risk.studentNo === student.学号);
    if (!otherActive) {
      updateStudent({ ...student, riskLevel: '一般', tags: student.tags.filter((tag) => !['学业预警', '考勤异常', '突发困难'].includes(tag)) }, '关闭风险后更新关注状态');
    }
  };

  return <div>
    <PageHeader eyebrow="RISK GOVERNANCE" title="风险预警中心" description="以“识别—核验—研判—建单—干预—跟踪—复盘”形成风险闭环。" actions={<><Button icon={<FileCheck2 size={16} />} onClick={() => notify('当前启用4条校级规则，最近评估于2026-11-20。', 'info')}>规则说明</Button><Button variant="primary" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>新建风险事项</Button></>} />
    <div className="risk-overview"><RiskMetric label="待核验" value={state.risks.filter((risk) => risk.status === '待核验').length} icon={<UserCheck size={22} />} tone="orange" note="需要确认数据与学生实际情况" /><RiskMetric label="处理中" value={state.risks.filter((risk) => risk.status === '处理中').length} icon={<ShieldCheck size={22} />} tone="blue" note="已建单并进入干预阶段" /><RiskMetric label="待协同" value={state.risks.filter((risk) => risk.status === '待协同').length} icon={<Send size={22} />} tone="purple" note="等待业务部门反馈" /><RiskMetric label="本月已复盘" value={state.risks.filter((risk) => risk.status === '已复盘').length} icon={<CheckCircle2 size={22} />} tone="green" note="形成结果、经验与后续建议" /></div>
    <section className="panel risk-center-panel"><div className="risk-status-tabs">{statuses.map((item) => <button className={status === item ? 'active' : ''} key={item} onClick={() => setStatus(item)}>{item}<span>{item === '全部状态' ? state.risks.length : state.risks.filter((risk) => risk.status === item).length}</span></button>)}</div><div className="filter-toolbar"><div className="filter-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索学生、学号或风险事项" />{query && <button onClick={() => setQuery('')}><X size={14} /></button>}</div><select value={level} onChange={(event) => setLevel(event.target.value)}><option>全部等级</option><option>紧急</option><option>关注</option><option>一般</option></select><Button icon={<Filter size={16} />} onClick={() => notify('当前已展示全部风险类型，可按状态和等级组合筛选。', 'info')}>风险类型</Button><div className="toolbar-spacer" /><span className="update-note"><Clock3 size={14} />更新于今天 08:45</span></div><div className="table-scroll"><table className="data-table risk-table"><thead><tr><th>风险事项</th><th>学生</th><th>类型</th><th>等级</th><th>状态</th><th>触发时间</th><th>截止时间</th><th>责任人</th><th>操作</th></tr></thead><tbody>{filtered.map((risk) => {
      const student = getStudent(risk.studentNo);
      return <tr key={risk.id}><td><button className="risk-title-button" onClick={() => setSelected(risk.id)}><span className={`risk-mini-icon ${risk.level === '紧急' ? 'red' : 'orange'}`}>{risk.level === '紧急' ? <AlertOctagon size={17} /> : <CircleAlert size={17} />}</span><div><strong>{risk.title}</strong><span>{risk.reason}</span></div></button></td><td>{student && <button className="student-cell" onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="tiny" /><div><strong>{student.姓名}</strong><span className="mono">{student.学号}</span></div></button>}</td><td><Badge tone="neutral">{risk.type}</Badge></td><td><RiskBadge level={risk.level} /></td><td><Badge tone={risk.status === '处理中' ? 'blue' : risk.status === '待核验' ? 'orange' : risk.status === '已复盘' ? 'green' : 'purple'} dot>{risk.status}</Badge></td><td>{risk.createdAt.replace('T', ' ').slice(0, 16)}</td><td><span className={risk.dueDate <= '2026-11-28' && risk.status !== '已复盘' ? 'text-danger' : ''}>{risk.dueDate}</span></td><td>{risk.assignee}</td><td><div className="table-row-actions"><button className="table-action" onClick={() => setSelected(risk.id)}>处置<ChevronRight size={14} /></button><button className="table-action table-action-danger" aria-label={`删除风险：${risk.title}`} title="删除风险事项" onClick={() => setDeleteTarget(risk)}><Trash2 size={14} /></button></div></td></tr>;
    })}</tbody></table>{!filtered.length && <EmptyState title="当前筛选下没有风险事项" description="可切换状态、等级或清空搜索条件。" />}</div><div className="table-pagination"><span>共 {filtered.length} 项风险，{active.length} 项处于处理周期</span><Badge tone="green"><ShieldCheck size={13} />高风险事项100%建单</Badge></div></section>
    <div className="risk-principles"><div><ShieldCheck size={21} /><h3>可解释预警</h3><p>展示触发原因、依据数据和最近更新时间。</p></div><div><UserCheck size={21} /><h3>人工核验优先</h3><p>风险标签仅作为工作辅助，不用于自动处分。</p></div><div><CheckCircle2 size={21} /><h3>结果闭环</h3><p>关闭前必须填写处置结果，回访未完成不得提前关闭。</p></div></div>

    {selectedRisk && selectedStudent && <Modal title="风险处置详情" subtitle={`${selectedRisk.id} · ${selectedRisk.type}`} onClose={() => setSelected(null)} side width="medium"><div className="risk-detail-hero"><Avatar src={photoFor(selectedStudent)} name={selectedStudent.姓名} size="medium" /><div><button onClick={() => { setSelected(null); onOpenStudent(selectedStudent.学号); }}><strong>{selectedStudent.姓名}</strong><ChevronRight size={14} /></button><span>{selectedStudent.学号} · {selectedStudent.班级}</span></div><RiskBadge level={selectedRisk.level} /></div><div className="risk-detail-block"><div className="detail-label">风险概述</div><h3>{selectedRisk.title}</h3><p>{selectedRisk.reason}</p><div className="risk-detail-meta"><span>状态 <Badge tone="blue">{selectedRisk.status}</Badge></span><span>责任人 <strong>{selectedRisk.assignee}</strong></span><span>截止 <strong className={selectedRisk.dueDate <= '2026-11-28' ? 'text-danger' : ''}>{selectedRisk.dueDate}</strong></span></div></div><div className="risk-detail-block"><div className="detail-label">处置时间线</div><div className="detail-timeline">{selectedRisk.timeline.map((item, index) => <div key={index}><i /><time>{item.time.replace('T', ' ').slice(0, 16)}</time><p>{item.text}</p></div>)}</div></div>{selectedRisk.result && <div className="risk-detail-block result-block"><div className="detail-label">处置结果</div><p>{selectedRisk.result}</p></div>}<div className="risk-detail-actions"><Button variant="danger" icon={<Trash2 size={16} />} onClick={() => { setDeleteTarget(selectedRisk); setSelected(null); }}>删除事项</Button>{selectedRisk.status === '待核验' && <><Button variant="primary" icon={<UserCheck size={16} />} onClick={() => { setAction({ risk: selectedRisk, type: 'verify' }); setNote(''); }}>核验并建单</Button><Button onClick={() => { setAction({ risk: selectedRisk, type: 'false' }); setNote(''); }}>标记误报</Button></>}{selectedRisk.status === '处理中' && <><Button variant="primary" icon={<Send size={16} />} onClick={() => { setAction({ risk: selectedRisk, type: 'collaborate' }); setNote(''); }}>发起协同</Button><Button icon={<CheckCircle2 size={16} />} onClick={() => { setAction({ risk: selectedRisk, type: 'close' }); setNote(''); }}>完成复盘</Button></>}{selectedRisk.status === '待协同' && <Button variant="primary" icon={<CheckCircle2 size={16} />} onClick={() => { setAction({ risk: selectedRisk, type: 'close' }); setNote(''); }}>记录结果并关闭</Button>}{['已复盘', '误报'].includes(selectedRisk.status) && <Badge tone="green"><CheckCircle2 size={14} />该事项已归档</Badge>}</div></Modal>}

    {action && <Modal title={action.type === 'verify' ? '核验并建立风险事项' : action.type === 'collaborate' ? '发起跨部门协同' : action.type === 'close' ? '完成复盘并关闭' : '标记为误报'} subtitle={action.risk.title} onClose={() => setAction(null)} width="small" footer={<><Button onClick={() => setAction(null)}>取消</Button><Button variant={action.type === 'false' ? 'danger' : 'primary'} disabled={!note.trim()} onClick={performAction}>确认提交</Button></>}><label className="form-field">{action.type === 'false' ? '误报原因' : action.type === 'close' ? '处置结果与复盘' : '处理说明'}<i>*</i><textarea autoFocus rows={5} value={note} onChange={(event) => setNote(event.target.value)} placeholder={action.type === 'close' ? '填写干预措施、学生反馈、回访结果与后续建议…' : '请填写已核实的情况与下一步安排…'} /></label><div className="security-callout"><ShieldCheck size={17} /><p>操作者、时间和处理说明将写入不可篡改的审计与处置时间线。</p></div></Modal>}

    {deleteTarget && <ConfirmDialog title="删除风险事项" description={`确定删除“${deleteTarget.title}”吗？删除后无法恢复。关联学生、待办、谈话和审计日志会保留；如该学生没有其他风险，关注等级将自动恢复为一般。`} confirmText="确认删除" danger onClose={() => setDeleteTarget(null)} onConfirm={() => { if (deleteRisk(deleteTarget.id)) setSelected(null); }} />}

    {addOpen && <NewRiskModal onClose={() => setAddOpen(false)} onSave={(data) => { addRisk(data, '辅导员手动创建风险事项'); setAddOpen(false); notify('风险事项已创建，并加入学生关注标签。'); }} />}
  </div>;
}

function RiskMetric({ label, value, icon, tone, note }: { label: string; value: number; icon: React.ReactNode; tone: string; note: string }) { return <div className={`risk-metric ${tone}`}><span className="risk-metric-icon">{icon}</span><div><span>{label}</span><strong>{value}<small>项</small></strong><p>{note}</p></div></div>; }

function NewRiskModal({ onClose, onSave }: { onClose: () => void; onSave: (risk: Omit<RiskItem, 'id' | 'createdAt' | 'timeline'>) => void }) {
  const { state } = useWorkbench();
  return <Modal title="新建风险事项" subtitle="创建后将进入待核验流程" onClose={onClose} width="medium" footer={<><Button onClick={onClose}>取消</Button><Button variant="primary" type="submit" form="new-risk-form">创建事项</Button></>}><form id="new-risk-form" className="form-grid" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); onSave({ studentNo: String(data.get('studentNo')), type: String(data.get('type')), level: String(data.get('level')) as RiskLevel, status: '待核验', title: String(data.get('title')), reason: String(data.get('reason')), dueDate: String(data.get('dueDate')), assignee: '林老师' }); }}><label>学生<i>*</i><select name="studentNo" required>{state.students.map((student) => <option key={student.学号} value={student.学号}>{student.姓名} · {student.学号}</option>)}</select></label><label>风险类型<i>*</i><select name="type"><option>学业风险</option><option>考勤风险</option><option>经济困难</option><option>心理支持</option><option>就业风险</option><option>行为与纪律</option></select></label><label>风险等级<i>*</i><select name="level"><option>一般</option><option>关注</option><option>紧急</option></select></label><label>截止日期<i>*</i><input name="dueDate" type="date" required defaultValue="2026-12-01" /></label><label className="span-2">事项标题<i>*</i><input name="title" required placeholder="简要描述风险事项" /></label><label className="span-2">触发原因与依据<i>*</i><textarea name="reason" required rows={4} placeholder="说明触发原因、数据来源和需要核实的情况" /></label></form></Modal>;
}
