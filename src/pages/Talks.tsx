import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Download, MessageSquareText, Plus, Search, Sparkles, Users, X } from 'lucide-react';
import { downloadCsv } from '../lib/importEngine';
import { useWorkbench } from '../store/WorkbenchContext';
import type { TalkRecord } from '../types';
import { Avatar, Badge, Button, EmptyState, Modal, PageHeader, Steps } from '../components/ui';

export default function Talks({ onOpenStudent }: { onOpenStudent: (studentNo: string) => void }) {
  const { state, photoFor, addTalk, notify } = useWorkbench();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('全部主题');
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const topics = ['学业适应', '生活关怀', '心理支持', '就业指导', '资助帮扶', '纪律教育'];
  const filtered = useMemo(() => state.talks.filter((talk) => {
    const names = talk.studentNos.map((studentNo) => state.students.find((student) => student.学号 === studentNo)?.姓名 ?? '').join('、');
    return (topic === '全部主题' || talk.topic === topic) && `${names}${talk.summary}`.toLowerCase().includes(query.toLowerCase());
  }), [state.talks, state.students, topic, query]);
  const monthTalks = state.talks.filter((talk) => talk.date.startsWith('2026-11'));
  const covered = new Set(monthTalks.flatMap((talk) => talk.studentNos)).size;
  const attentionCount = monthTalks.filter((talk) => talk.needsAttention).length;
  const coverage = Math.round((covered / state.students.length) * 100);

  const saveTalk = (talk: Omit<TalkRecord, 'id' | 'createdAt'>) => { addTalk(talk); setAddOpen(false); notify('谈话记录已归档，后续任务已同步到待办中心。'); };
  const exportRecords = () => { downloadCsv('谈心谈话记录.csv', [['时间', '对象', '方式', '主题', '情况摘要', '是否关注', '下次回访'], ...filtered.map((talk) => [talk.date, talk.studentNos.map((no) => state.students.find((student) => student.学号 === no)?.姓名).join('、'), talk.method, talk.topic, talk.summary, talk.needsAttention ? '是' : '否', talk.nextVisit ?? ''])]); notify(`已导出${filtered.length}条谈话记录。`); };

  return <div>
    <PageHeader eyebrow="CONVERSATION RECORDS" title="谈心谈话" description="用最少输入沉淀谈话过程、风险研判与后续回访计划。" actions={<><Button icon={<Download size={16} />} onClick={exportRecords}>导出记录</Button><Button variant="primary" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>新增谈话记录</Button></>} />
    <div className="talk-stats"><div><span className="stat-icon blue"><MessageSquareText size={21} /></span><div><span>本月谈话</span><strong>{monthTalks.length}<small>次</small></strong></div><Badge tone="green">较上月 +3</Badge></div><div><span className="stat-icon green"><Users size={21} /></span><div><span>学生覆盖率</span><strong>{coverage}<small>%</small></strong></div><div className="mini-progress"><i style={{ width: `${coverage}%` }} /></div></div><div><span className="stat-icon orange"><ClipboardList size={21} /></span><div><span>需持续关注</span><strong>{attentionCount}<small>人</small></strong></div><Badge tone="orange">均已生成待办</Badge></div><div><span className="stat-icon purple"><CalendarDays size={21} /></span><div><span>本周计划</span><strong>6<small>人</small></strong></div><Badge tone="neutral">待完成2人</Badge></div></div>
    <section className="panel talk-list-panel"><div className="talk-list-header"><div className="topic-tabs">{['全部主题', ...topics].map((item) => <button key={item} className={topic === item ? 'active' : ''} onClick={() => setTopic(item)}>{item}</button>)}</div><div className="filter-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索学生或谈话内容" />{query && <button onClick={() => setQuery('')}><X size={14} /></button>}</div></div>
      <div className="talk-records">{filtered.map((talk) => {
        const students = talk.studentNos.map((no) => state.students.find((student) => student.学号 === no)).filter(Boolean);
        return <article className={`talk-record-card ${expanded === talk.id ? 'expanded' : ''}`} key={talk.id}><div className="talk-card-main"><div className="talk-date-block"><strong>{talk.date.slice(8, 10)}</strong><span>{talk.date.slice(0, 7)}</span></div><div className="talk-card-body"><div className="talk-card-title"><div><Badge tone="blue">{talk.topic}</Badge><h3>{talk.topic} · {talk.method}</h3></div><Badge tone={talk.needsAttention ? 'orange' : 'green'} dot>{talk.needsAttention ? '需跟进' : '已完成'}</Badge></div><div className="talk-students">{students.map((student) => student && <button key={student.学号} onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="tiny" /><span>{student.姓名}</span></button>)}<span className="talk-location">{talk.location}</span></div><p className="talk-summary">{talk.summary}</p>{talk.followUp && <div className="talk-followup"><ClipboardList size={15} /><span>后续：{talk.followUp}</span><strong>{talk.nextVisit}</strong></div>}</div><button className="talk-expand" aria-label={expanded === talk.id ? '收起详情' : '展开详情'} onClick={() => setExpanded(expanded === talk.id ? null : talk.id)}><ChevronRight size={18} /></button></div>{expanded === talk.id && <div className="talk-card-details"><div><span>记录人</span><strong>林老师</strong></div><div><span>可见范围</span><strong>{talk.visibility}</strong></div><div><span>风险研判</span><strong>{talk.needsAttention ? `${talk.riskLevel}关注` : '无需持续关注'}</strong></div><div><span>创建时间</span><strong>{new Date(talk.createdAt).toLocaleString('zh-CN')}</strong></div></div>}</article>;
      })}{!filtered.length && <EmptyState title="没有符合条件的谈话记录" description="尝试更换主题或搜索词，或创建一条新记录。" action={<Button variant="primary" onClick={() => setAddOpen(true)}>新增谈话</Button>} />}</div><div className="table-pagination"><span>共 {filtered.length} 条记录</span><Badge tone="neutral">记录仅本人及授权协同人员可见</Badge></div>
    </section>
    <div className="talk-coverage-note"><Sparkles size={18} /><div><strong>本月还有 {state.students.length - covered} 名学生尚未完成谈话</strong><p>建议优先覆盖重点关注学生和近30天未联系学生。</p></div><Button size="small" onClick={() => { setQuery(''); setTopic('全部主题'); notify('已按学生画像展示最近联系时间，可逐人安排谈话。', 'info'); }}>查看未覆盖名单<ArrowRight size={14} /></Button></div>
    {addOpen && <TalkWizard onClose={() => setAddOpen(false)} onSave={saveTalk} />}
  </div>;
}

function TalkWizard({ onClose, onSave }: { onClose: () => void; onSave: (talk: Omit<TalkRecord, 'id' | 'createdAt'>) => void }) {
  const { state, photoFor } = useWorkbench();
  const [step, setStep] = useState(1);
  const [studentNos, setStudentNos] = useState<string[]>([]);
  const [studentQuery, setStudentQuery] = useState('');
  const [topic, setTopic] = useState('学业适应');
  const [method, setMethod] = useState('面谈');
  const [location, setLocation] = useState('测试学院办公室');
  const [summary, setSummary] = useState('');
  const [needsAttention, setNeedsAttention] = useState(false);
  const [riskLevel, setRiskLevel] = useState<'一般' | '关注' | '紧急'>('关注');
  const [followUp, setFollowUp] = useState('');
  const [nextVisit, setNextVisit] = useState('2026-12-03');
  const [visibility, setVisibility] = useState<'本人可见' | '学院协同'>('本人可见');
  const students = state.students.filter((student) => `${student.姓名}${student.学号}${student.班级}`.toLowerCase().includes(studentQuery.toLowerCase()));
  const selectedNames = studentNos.map((no) => state.students.find((student) => student.学号 === no)?.姓名).join('、');

  return <Modal title="新增谈心谈话" subtitle="按步骤记录，提交后自动归档并生成后续任务" onClose={onClose} width="large" footer={<>{step > 1 && <Button icon={<ChevronLeft size={16} />} onClick={() => setStep(step - 1)}>上一步</Button>}<div className="footer-spacer" />{step < 3 ? <Button variant="primary" disabled={step === 1 ? !studentNos.length : !summary.trim()} onClick={() => setStep(step + 1)}>下一步<ChevronRight size={16} /></Button> : <Button variant="primary" icon={<Check size={16} />} onClick={() => onSave({ studentNos, date: new Date().toISOString().slice(0, 16), method, location, topic, summary, needsAttention, riskLevel: needsAttention ? riskLevel : undefined, followUp: needsAttention ? followUp : undefined, nextVisit: needsAttention && followUp ? nextVisit : undefined, visibility })}>提交并归档</Button>}</>}>
    <Steps steps={['基本信息', '谈话内容', '后续计划']} current={step} />
    {step === 1 && <div className="talk-wizard-step"><label className="form-field">谈话对象<i>*</i><div className="student-picker-search"><Search size={16} /><input value={studentQuery} onChange={(event) => setStudentQuery(event.target.value)} placeholder="搜索姓名、学号或班级" /></div><div className="student-picker">{students.map((student) => <label key={student.学号} className={studentNos.includes(student.学号) ? 'selected' : ''}><input type="checkbox" checked={studentNos.includes(student.学号)} onChange={() => setStudentNos((current) => current.includes(student.学号) ? current.filter((no) => no !== student.学号) : [...current, student.学号])} /><Avatar src={photoFor(student)} name={student.姓名} size="small" /><div><strong>{student.姓名}</strong><span>{student.学号} · {student.班级}</span></div>{studentNos.includes(student.学号) && <CheckCircle2 size={17} />}</label>)}</div>{studentNos.length > 0 && <div className="selected-students">已选：{selectedNames}</div>}</label><div className="form-grid"><label>谈话方式<select value={method} onChange={(event) => setMethod(event.target.value)}><option>面谈</option><option>电话</option><option>视频</option><option>网络文字</option></select></label><label>谈话地点<input value={location} onChange={(event) => setLocation(event.target.value)} /></label></div></div>}
    {step === 2 && <div className="talk-wizard-step"><div className="form-grid"><label>主题分类<select value={topic} onChange={(event) => setTopic(event.target.value)}><option>学业适应</option><option>生活关怀</option><option>心理支持</option><option>就业指导</option><option>资助帮扶</option><option>纪律教育</option></select></label><label className="span-2">情况摘要<i>*</i><textarea autoFocus value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={300} rows={7} placeholder="简要记录谈话情况、主要问题和学生反馈，建议控制在300字以内。" /><small>{summary.length}/300</small></label></div><div className="template-tip"><Sparkles size={17} /><p>建议包含：学生近期状态、主要诉求、已采取措施、需要继续关注的事项。</p></div></div>}
    {step === 3 && <div className="talk-wizard-step"><label className="attention-toggle"><input type="checkbox" checked={needsAttention} onChange={(event) => setNeedsAttention(event.target.checked)} /><div><strong>本次谈话需要持续关注</strong><p>开启后必须填写风险等级，并可生成回访待办。</p></div></label>{needsAttention && <div className="form-grid"><label>风险等级<select value={riskLevel} onChange={(event) => setRiskLevel(event.target.value as typeof riskLevel)}><option>一般</option><option>关注</option><option>紧急</option></select></label><label>下次回访日期<input type="date" value={nextVisit} onChange={(event) => setNextVisit(event.target.value)} /></label><label className="span-2">后续任务<input value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="例如：完成学业情况回访并更新帮扶计划" /></label></div>}<label className="form-field">可见范围<select value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)}><option>本人可见</option><option>学院协同</option></select></label><div className="security-callout"><CheckCircle2 size={17} /><p>提交前摘要：{studentNos.length}名学生 · {topic} · {method} · {summary.length}字。记录将自动写入创建人和修改历史。</p></div></div>}
  </Modal>;
}
