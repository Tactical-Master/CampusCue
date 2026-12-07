import { useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, BookOpen, BriefcaseBusiness, CalendarDays, Camera, CheckCircle2, ChevronRight, ClipboardList, Edit3, GraduationCap, HeartHandshake, History, Info, LockKeyhole, MessageSquareText, MoreHorizontal, Phone, Plus, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import { CADRE_ROLES, FIELD_DEFINITIONS, getCadreRole, getStudentTags, isBuiltInDemoStudent } from '../data';
import TagPicker from '../components/TagPicker';
import { processPhotoFiles } from '../lib/photoEngine';
import { useWorkbench } from '../store/WorkbenchContext';
import type { PageKey, Student, TalkRecord } from '../types';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, InfoRow, Modal, RiskBadge } from '../components/ui';

const tabs = ['概览', '学业', '考勤请假', '资助困难', '谈话走访', '风险帮扶', '班团成长', '就业发展'];
const sampleDetailTabs = new Set(['学业', '考勤请假', '资助困难', '班团成长', '就业发展']);
const sensitiveStudentFields = FIELD_DEFINITIONS.filter((field) => field.sensitivity !== '内部');

export default function StudentProfile({ studentNo, onBack, onNavigate }: { studentNo: string; onBack: () => void; onNavigate: (page: PageKey) => void }) {
  const { state, getStudent, photoFor, updateStudent, addTalk, addTodo, uploadPhotos, removePhoto, notify, sensitiveMasked, addAudit } = useWorkbench();
  const student = getStudent(studentNo);
  const [tab, setTab] = useState('概览');
  const [editOpen, setEditOpen] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [deletePhotoOpen, setDeletePhotoOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!student) return <div className="not-found"><UserRound size={36} /><h2>未找到该学生</h2><Button onClick={onBack}>返回学生总览</Button></div>;
  const risks = state.risks.filter((risk) => risk.studentNo === student.学号);
  const talks = state.talks.filter((talk) => talk.studentNos.includes(student.学号));
  const todos = state.todos.filter((todo) => todo.studentNo === student.学号 && todo.status !== '已完成');
  const photo = photoFor(student);
  const isManager = state.currentUser.role === '学院管理者';
  const showSampleDetails = state.currentUser.demo === true && isBuiltInDemoStudent(student)
    && !state.batches.some((batch) => batch.status === '已完成' && batch.changes.some((change) => change.studentNo === student.学号));

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    const candidates = await processPhotoFiles([file], state.students, false);
    if (candidates[0]?.issue) { notify(candidates[0].issue, 'error'); if (fileInput.current) fileInput.current.value = ''; return; }
    if (candidates[0]?.studentNo !== student.学号) { notify('文件名识别出的学生与当前学生不一致，请核对照片。', 'error'); if (fileInput.current) fileInput.current.value = ''; return; }
    await uploadPhotos(candidates); notify('学生照片已更新。');
    if (fileInput.current) fileInput.current.value = '';
  };

  return <div>
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} />返回学生总览</button>
    <section className="profile-hero"><div className="profile-identity"><div className="profile-photo-wrap"><Avatar src={photo} name={student.姓名} size="large" status={!photo ? '照片待补' : ''} /><button aria-label="更换照片" onClick={() => fileInput.current?.click()}><Camera size={15} /></button><input ref={fileInput} type="file" accept="image/jpeg,image/png" hidden onChange={(event) => handlePhoto(event.target.files?.[0])} /></div><div><div className="profile-name-row"><h1>{student.姓名}</h1><RiskBadge level={student.riskLevel} /><Badge tone="green" dot>{student.status}</Badge><Badge tone={getCadreRole(student) === '普通学生' ? 'neutral' : 'purple'}>{getCadreRole(student) === '普通学生' ? '普通学生' : `班委 · ${getCadreRole(student)}`}</Badge></div><p>{student.学号} · {student.性别} · {student.班级}</p><div className="profile-tags">{getStudentTags(student).map((tag) => <Badge key={tag} tone="purple">{tag}</Badge>)}{student.tags.map((tag) => <Badge key={tag} tone="orange">{tag}</Badge>)}{!getStudentTags(student).length && !student.tags.length && <span>暂无标签，可在编辑资料中添加</span>}</div></div></div><div className="profile-actions"><Button icon={<Edit3 size={16} />} onClick={() => setEditOpen(true)}>编辑资料</Button><Button icon={<ClipboardList size={16} />} onClick={() => setTaskOpen(true)}>创建任务</Button><Button variant="primary" icon={<MessageSquareText size={17} />} onClick={() => setTalkOpen(true)}>发起谈心谈话</Button><button className="icon-button" aria-label="更多操作" onClick={() => notify('可在编辑资料中维护学生基础信息。', 'info')}><MoreHorizontal size={20} /></button></div></section>
    <section className="profile-summary-strip"><div><span>专业</span><strong>{student.专业}</strong></div><div><span>政治面貌</span><strong>{student.政治面貌 || '未录入'}</strong></div><div><span>专项</span><strong>{student.专项 || '未录入'}</strong></div><div><span>宿舍</span><strong>{student.宿舍 || '未录入'}</strong></div><div><span>最近联系</span><strong>{student.lastContact || '暂无记录'}</strong></div><div><span>待办事项</span><strong className={todos.length ? 'text-danger' : ''}>{todos.length}项</strong></div></section>
    <div className="profile-layout"><aside className="profile-side"><section className="panel profile-side-card"><h3>工作概览</h3><button onClick={() => setTab('风险帮扶')}><span><ShieldCheck size={17} />风险事项</span><strong>{risks.filter((risk) => !['已复盘', '误报'].includes(risk.status)).length}</strong><ChevronRight size={15} /></button><button onClick={() => setTab('谈话走访')}><span><MessageSquareText size={17} />谈话记录</span><strong>{talks.length}</strong><ChevronRight size={15} /></button><button onClick={() => onNavigate('todos')}><span><ClipboardList size={17} />待办事项</span><strong>{todos.length}</strong><ChevronRight size={15} /></button><button onClick={() => setTab('学业')}><span><BookOpen size={17} />学业预警</span><strong>{student.tags.includes('学业预警') ? 1 : 0}</strong><ChevronRight size={15} /></button></section><section className="panel profile-side-card"><h3>快捷操作</h3><button onClick={() => setTalkOpen(true)}><MessageSquareText size={17} /><span>新增谈话记录</span><ChevronRight size={15} /></button><button onClick={() => setTaskOpen(true)}><Plus size={17} /><span>创建跟进任务</span><ChevronRight size={15} /></button><button onClick={() => onNavigate('risks')}><AlertTriangle size={17} /><span>查看风险中心</span><ChevronRight size={15} /></button><button onClick={() => fileInput.current?.click()}><Camera size={17} /><span>{photo ? '更换学生照片' : '补录学生照片'}</span><ChevronRight size={15} /></button>{student.photoUpdatedAt && <button className="text-danger" onClick={() => setDeletePhotoOpen(true)}><Trash2 size={17} /><span>删除上传照片</span><ChevronRight size={15} /></button>}</section><div className="privacy-tip"><LockKeyhole size={18} /><div><strong>{sensitiveMasked ? '敏感信息受控' : '敏感信息明文显示'}</strong><p>{sensitiveMasked ? '身份证号、详细住址等已隐藏，可在右上角菜单调整。' : '脱敏已关闭，请仅在校方授权的范围内查看。'}</p></div></div></aside>
      <div className="profile-main"><div className="profile-tabs" role="tablist">{tabs.map((item) => <button role="tab" aria-selected={tab === item} className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}{item === '风险帮扶' && risks.some((risk) => risk.level === '紧急' && risk.status !== '已复盘') && <i />}</button>)}</div>
        {tab === '概览' && <OverviewTab student={student} risks={risks} talks={talks} onNavigate={onNavigate} isManager={isManager} masked={sensitiveMasked} onToggleSensitive={() => { const next = !sensitiveMasked; addAudit(next ? '开启敏感信息脱敏' : '查看敏感信息', student.姓名, next ? '关闭敏感字段明文显示' : '在授权演示视图中展开明文敏感字段'); }} />}
        {sampleDetailTabs.has(tab) && (showSampleDetails ? <>
          <div className="security-callout"><Info size={18} aria-hidden="true" /><p><strong>虚构示例</strong> · 以下内容仅用于演示，并非从学校系统同步。</p></div>
          {tab === '学业' && <AcademicTab student={student} />}
          {tab === '考勤请假' && <AttendanceTab student={student} />}
          {tab === '资助困难' && <AidTab />}
          {tab === '班团成长' && <GrowthTab student={student} />}
          {tab === '就业发展' && <EmploymentTab />}
        </> : <section className="panel"><EmptyState title="暂无记录" description={`该学生没有可在知生中查看的${tab}记录。`} /></section>)}
        {tab === '谈话走访' && <TalksTab talks={talks} onAdd={() => setTalkOpen(true)} />}
        {tab === '风险帮扶' && <RiskTab student={student} risks={risks} onNavigate={onNavigate} />}
      </div>
    </div>

    {editOpen && <EditStudentModal student={student} onClose={() => setEditOpen(false)} onSave={(next) => {
      const sensitiveChanged = sensitiveStudentFields.some((field) => student[field.key] !== next[field.key]);
      updateStudent(next, sensitiveChanged ? `编辑${next.姓名}的资料（含敏感信息）` : `编辑${next.姓名}的基础信息`);
      setEditOpen(false);
      notify(sensitiveChanged ? '学生资料及敏感信息已保存，并记录审计日志。' : '学生资料已保存。');
    }} />}
    {talkOpen && <QuickTalkModal student={student} onClose={() => setTalkOpen(false)} onSave={(talk) => { addTalk(talk); setTalkOpen(false); notify('谈心谈话记录已归档，并生成后续待办。'); }} />}
    {taskOpen && <Modal title="创建跟进任务" subtitle={`任务对象：${student.姓名} · ${student.学号}`} onClose={() => setTaskOpen(false)} width="small" footer={<><Button onClick={() => setTaskOpen(false)}>取消</Button><Button variant="primary" onClick={(event) => { const form = (event.currentTarget.closest('.modal') as HTMLElement)?.querySelector('form'); form?.requestSubmit(); }}>创建任务</Button></>}><TaskForm studentNo={student.学号} onSave={(title, date) => { addTodo({ title, type: '学生跟进', studentNo: student.学号, dueDate: date, priority: '重要', source: '学生画像' }); setTaskOpen(false); notify('跟进任务已创建。'); }} /></Modal>}
    {deletePhotoOpen && <ConfirmDialog title="删除学生照片" description={`确认删除${student.姓名}的上传照片吗？删除后将从照片墙移除，并记录审计日志。`} confirmText="确认删除" danger onClose={() => setDeletePhotoOpen(false)} onConfirm={() => removePhoto(student.学号)} />}
  </div>;
}

function OverviewTab({ student, risks, talks, onNavigate, isManager, masked, onToggleSensitive }: { student: Student; risks: ReturnType<typeof useWorkbench>['state']['risks']; talks: TalkRecord[]; onNavigate: (page: PageKey) => void; isManager: boolean; masked: boolean; onToggleSensitive: () => void }) {
  const sensitive = FIELD_DEFINITIONS.filter((field) => field.sensitivity !== '内部');
  const academicWarning = student.tags.includes('学业预警');
  const [month] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  });
  return <><div className="profile-overview-grid"><section className="panel summary-card"><div className="card-title"><h3>关键摘要</h3><Badge tone="blue">实时更新</Badge></div><div className={`summary-alert ${student.riskLevel === '紧急' ? 'danger' : 'orange'}`}><AlertTriangle size={20} /><div><strong>{student.riskLevel === '紧急' ? '需要优先关注' : student.riskLevel === '关注' ? '持续关注中' : '当前状态正常'}</strong><p>{student.riskLevel === '紧急' ? '存在待处理风险，请及时核验并建立处置记录。' : student.riskLevel === '关注' ? '按计划完成谈话与回访，关注近期变化。' : '暂无待处理风险，保持常态化联系。'}</p></div><button onClick={() => onNavigate('risks')}>查看风险<ChevronRight size={14} /></button></div><div className="summary-facts"><div><span>学业预警标签</span><strong className={academicWarning ? 'text-orange' : undefined}>{academicWarning ? '已标记' : '未标记'}</strong></div><div><span>本月谈话</span><strong>{talks.filter((talk) => talk.date.startsWith(month)).length}次</strong></div><div><span>照片状态</span><strong className={student.photoUrl || student.photoUpdatedAt ? 'text-green' : 'text-orange'}>{student.photoUrl || student.photoUpdatedAt ? '已上传' : '待补'}</strong></div></div></section>
      <section className="panel contact-card"><div className="card-title"><h3>联系信息</h3><Badge tone={masked ? 'neutral' : 'orange'}>{masked ? '已脱敏' : '明文显示'}</Badge></div><InfoRow label="联系方式1">{masked ? maskPhone(student.联系方式1) : student.联系方式1 || '—'}</InfoRow><InfoRow label="邮箱号">{masked ? maskEmail(student.邮箱号) : student.邮箱号 || '—'}</InfoRow><InfoRow label="生源地">{student.学生生源地 || '—'}</InfoRow><InfoRow label="宿舍">{student.宿舍 || '—'}</InfoRow><div className="contact-note"><Phone size={15} />仅用于授权范围内的学生工作联系</div></section></div>
      <section className="panel basic-info-panel"><div className="card-title"><h3>基础信息</h3><Badge tone={isManager ? 'purple' : 'neutral'}>{isManager ? '学院管理者视图' : '辅导员视图'}</Badge></div><div className="basic-info-grid">{[['姓名', student.姓名], ['学号', student.学号], ['性别', student.性别], ['出生日期', student.出生年月 || '—'], ['民族', student.民族 || '—'], ['政治面貌', student.政治面貌 || '—'], ['班级', student.班级], ['专业', student.专业], ['专项', student.专项 || '—'], ['班委职务', getCadreRole(student)], ['考生号', student.考生号 ? '************' + student.考生号.slice(-4) : '—']].map(([label, value]) => <InfoRow key={label} label={label}>{value}</InfoRow>)}</div><details className="sensitive-details" open={!masked} onToggle={(event) => { if (event.currentTarget.open && !masked) onToggleSensitive(); }}><summary><LockKeyhole size={16} />敏感字段（{sensitive.length}项）<span>{masked ? '默认隐藏，展开需记录访问日志' : '当前明文显示，点击收起'}</span><ChevronRight size={15} /></summary><div className="sensitive-grid">{sensitive.map((field) => <InfoRow key={field.key} label={field.key}>{student[field.key] ? (masked ? (field.sensitivity === '高度敏感' ? '••••••••••••' : maskValue(student[field.key])) : student[field.key]) : '—'}{student[field.key] && <Badge tone="orange">{field.sensitivity}</Badge>}</InfoRow>)}</div></details></section>
      <section className="panel student-meta-panel"><div className="card-title"><h3>学生标签与任职</h3><Badge tone="purple">自定义档案</Badge></div><div className="student-meta-content"><div><span>班委身份</span><Badge tone={getCadreRole(student) === '普通学生' ? 'neutral' : 'purple'}>{getCadreRole(student)}</Badge><p>{getCadreRole(student) === '普通学生' ? '该生目前无班级职务' : '该生为班级学生干部'}</p></div><div><span>学生标签</span><div className="student-meta-tags">{getStudentTags(student).length ? getStudentTags(student).map((tag) => <Badge key={tag} tone="purple">{tag}</Badge>) : <p>暂无标签，可在“编辑资料”中选择常用标签或自行添加。</p>}</div></div></div></section>
      <section className="panel timeline-panel"><div className="card-title"><h3>最近动态</h3><Button size="small" onClick={() => onNavigate('talks')}>全部记录</Button></div><div className="timeline">{[...risks.map((risk) => ({ time: risk.createdAt.replace('T', ' ').slice(0, 16), title: risk.title, type: '风险', tone: risk.level === '紧急' ? 'red' : 'orange' })), ...talks.map((talk) => ({ time: talk.date, title: `${talk.topic}主题${talk.method}`, type: '谈话', tone: 'blue' }))].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 6).map((item, index) => <div className="timeline-item" key={index}><span className={`timeline-dot ${item.tone}`} /><div><strong>{item.title}</strong><p>{item.time} · {item.type}</p></div></div>)}</div></section></>;
}

function AcademicTab({ student }: { student: Student }) {
  const warning = student.tags.includes('学业预警');
  return <div className="tab-stack"><div className="tab-banner"><BookOpen size={22} /><div><h3>本学期学业情况</h3><p>内置课程与成绩示例 · 未接入教务系统</p></div><Badge tone={warning ? 'orange' : 'green'}>{warning ? '学业预警' : '学业正常'}</Badge></div><div className="metric-cards three"><Metric label="已修学分" value={warning ? '21.5' : '26'} unit="/ 32" /><Metric label="平均绩点" value={warning ? '2.18' : '3.26'} unit="" /><Metric label="不及格门数" value={warning ? '2' : '0'} unit="门" alert={warning} /></div><section className="panel"><div className="card-title"><h3>本学期课程</h3></div><div className="table-scroll"><table className="data-table"><thead><tr><th>课程名称</th><th>学分</th><th>成绩</th><th>状态</th></tr></thead><tbody>{[['运动生理学', 3, warning ? 58 : 86], ['学校体育学', 3, warning ? 62 : 90], ['田径专项理论', 2, 78], ['大学英语', 2, warning ? 55 : 82], ['体育统计学', 3, 75]].map(([name, credit, score]) => <tr key={String(name)}><td><strong>{name}</strong></td><td>{credit}</td><td className={Number(score) < 60 ? 'text-danger' : ''}>{score}</td><td><Badge tone={Number(score) < 60 ? 'red' : 'green'}>{Number(score) < 60 ? '不及格' : '通过'}</Badge></td></tr>)}</tbody></table></div></section></div>;
}

function AttendanceTab({ student }: { student: Student }) {
  const abnormal = student.tags.includes('学业预警') || student.tags.includes('考勤异常');
  return <div className="tab-stack"><div className="tab-banner"><CalendarDays size={22} /><div><h3>近30天考勤与请假</h3><p>内置考勤与请假示例 · 未接入教务或宿管系统</p></div><Badge tone={abnormal ? 'orange' : 'green'}>{abnormal ? '存在异常' : '考勤正常'}</Badge></div><div className="metric-cards three"><Metric label="出勤率" value={abnormal ? '86.4' : '98.2'} unit="%" alert={abnormal} /><Metric label="缺勤次数" value={abnormal ? '3' : '1'} unit="次" alert={abnormal} /><Metric label="请假次数" value="2" unit="次" /></div><section className="panel"><div className="card-title"><h3>近期记录</h3></div><div className="record-list"><Record icon={<CalendarDays size={17} />} title="运动生理学课程缺勤" time="2026-11-26 14:00" status="待核实" tone="orange" detail="第3—5节，任课教师提交考勤记录。" /><Record icon={<CalendarDays size={17} />} title="校田径队训练请假" time="2026-11-20 16:30" status="已批准" tone="green" detail="事假2小时，辅导员已审批。" /><Record icon={<CalendarDays size={17} />} title="夜间未归记录" time="2026-11-18 23:40" status={abnormal ? '处理中' : '已核实'} tone={abnormal ? 'red' : 'neutral'} detail="宿管系统记录，已联系学生核实。" /></div></section></div>;
}

function AidTab() {
  return <div className="tab-stack"><div className="tab-banner"><HeartHandshake size={22} /><div><h3>资助与困难帮扶</h3><p>内置资助记录示例 · 未接入学校资助系统</p></div><Badge tone="blue">本学年</Badge></div><section className="panel"><div className="card-title"><h3>资助台账</h3></div><div className="record-list"><Record icon={<HeartHandshake size={17} />} title="家庭经济困难学生认定" time="2026-10-12" status="已通过" tone="green" detail="认定等级按资助系统授权范围展示。" /><Record icon={<HeartHandshake size={17} />} title="国家助学金" time="2026-11-05" status="已发放" tone="green" detail="本学年秋季学期资助已到账。" /><Record icon={<Plus size={17} />} title="临时困难补助申请" time="—" status="未申请" tone="neutral" detail="出现突发困难时可发起补助与关怀任务。" /></div></section><div className="security-callout"><LockKeyhole size={18} /><p>资助等级、家庭经济状况和申请材料仅对授权人员可见，不进入普通班级工作群。</p></div></div>;
}

function TalksTab({ talks, onAdd }: { talks: TalkRecord[]; onAdd: () => void }) {
  return <section className="panel"><div className="card-title"><h3>谈话与走访记录</h3><Button size="small" icon={<Plus size={14} />} onClick={onAdd}>新增谈话</Button></div>{talks.length ? <div className="talk-record-list">{talks.map((talk) => <article key={talk.id}><div className="talk-record-head"><span className="talk-topic-icon"><MessageSquareText size={18} /></span><div><strong>{talk.topic} · {talk.method}</strong><span>{talk.date} · {talk.location}</span></div><Badge tone={talk.needsAttention ? 'orange' : 'green'}>{talk.needsAttention ? '需跟进' : '已完成'}</Badge></div><p>{talk.summary}</p>{talk.followUp && <div className="talk-followup"><ClipboardList size={15} /><span>后续任务：{talk.followUp}</span><strong>{talk.nextVisit}</strong></div>}</article>)}</div> : <div className="inline-empty"><MessageSquareText size={26} /><p>暂无谈话记录</p><Button onClick={onAdd}>发起首次谈话</Button></div>}</section>;
}

function RiskTab(_props: { student: Student; risks: ReturnType<typeof useWorkbench>['state']['risks']; onNavigate: (page: PageKey) => void }) {
  const { risks, onNavigate } = _props;
  return <section className="panel"><div className="card-title"><h3>风险与帮扶记录</h3><Button size="small" onClick={() => onNavigate('risks')}>进入风险中心</Button></div>{risks.length ? <div className="risk-profile-list">{risks.map((risk) => <article key={risk.id}><div className="risk-profile-title"><div><RiskBadge level={risk.level} /><Badge tone="blue">{risk.status}</Badge></div><span>{risk.type}</span></div><h4>{risk.title}</h4><p>{risk.reason}</p><div className="risk-profile-meta"><span>责任人：{risk.assignee}</span><span>截止：{risk.dueDate}</span></div><div className="mini-timeline">{risk.timeline.slice(-3).map((item, index) => <div key={index}><i /><span>{item.time.replace('T', ' ').slice(0, 16)}</span><p>{item.text}</p></div>)}</div></article>)}</div> : <div className="inline-empty success"><CheckCircle2 size={28} /><p>当前无风险与帮扶记录</p></div>}</section>;
}

function GrowthTab({ student }: { student: Student }) {
  return <section className="panel"><div className="card-title"><h3>班级与成长档案</h3></div><div className="growth-grid"><GrowthCard icon={<Users size={21} />} title="班级任职" value={getCadreRole(student)} /><GrowthCard icon={<GraduationCap size={21} />} title="专项训练" value={`${student.专项}专项 · 校队成员`} /><GrowthCard icon={<History size={21} />} title="志愿与实践" value="累计32小时" /><GrowthCard icon={<HeartHandshake size={21} />} title="荣誉记录" value="校级三等奖学金" /></div></section>;
}

function EmploymentTab() {
  return <section className="panel"><div className="card-title"><h3>就业发展跟踪</h3><Badge tone="neutral">本科二年级</Badge></div><div className="employment-banner"><BriefcaseBusiness size={30} /><div><h3>建立早期职业发展意识</h3><p>结合体育专项记录训练实践、职业意向和就业准备情况。</p></div></div><div className="form-grid readonly-grid"><InfoRow label="毕业意向"><span>继续深造</span></InfoRow><InfoRow label="目标方向"><span>中小学体育教师</span></InfoRow><InfoRow label="资格证书"><span>教师资格证备考中</span></InfoRow><InfoRow label="实践经历"><span>校田径队助教</span></InfoRow></div></section>;
}

function EditStudentModal({ student, onClose, onSave }: { student: Student; onClose: () => void; onSave: (student: Student) => void }) {
  const { state, sensitiveMasked } = useWorkbench();
  const [form, setForm] = useState(() => ({ ...student, 班级职务: getCadreRole(student) }));
  const update = (key: keyof Student, value: string | string[]) => setForm((current) => ({ ...current, [key]: value }));
  return <Modal title="编辑学生资料" subtitle={`${student.姓名} · ${student.学号}`} onClose={onClose} width="large" footer={<><Button onClick={onClose}>取消</Button><Button variant="primary" onClick={() => onSave(form)}>保存修改</Button></>}>
    <div className={`edit-notice ${sensitiveMasked ? '' : 'sensitive-edit-notice'}`}><LockKeyhole size={17} />{sensitiveMasked ? '敏感信息受控已开启，敏感字段已收起。如需修改，请先关闭右上角“敏感信息受控”开关。' : '敏感信息受控已关闭，可在学校授权范围内修改；保存后将写入本地文件并记录审计日志。'}</div>
    <div className="form-grid edit-form">
      <label>姓名<input value={form.姓名} onChange={(event) => update('姓名', event.target.value)} /></label>
      <label>性别<select value={form.性别} onChange={(event) => update('性别', event.target.value)}><option>男</option><option>女</option><option>其他</option></select></label>
      <label>班级<select value={form.班级} onChange={(event) => update('班级', event.target.value)}>{state.classes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}{!state.classes.some((item) => item.name === student.班级) && <option>{student.班级}</option>}</select></label>
      <label>专业<input value={form.专业} onChange={(event) => update('专业', event.target.value)} /></label>
      <label>政治面貌<select value={form.政治面貌} onChange={(event) => update('政治面貌', event.target.value)}><option value="">未录入</option><option>中共党员</option><option>共青团员</option><option>群众</option></select></label>
      <label>专项<input value={form.专项} onChange={(event) => update('专项', event.target.value)} /></label>
      <label>民族<input value={form.民族} onChange={(event) => update('民族', event.target.value)} /></label>
      <label>宿舍<input value={form.宿舍} onChange={(event) => update('宿舍', event.target.value)} /></label>
      <label>学生生源地<input value={form.学生生源地} onChange={(event) => update('学生生源地', event.target.value)} /></label>
      <label>关注状态<select value={form.riskLevel} onChange={(event) => update('riskLevel', event.target.value)}><option>一般</option><option>关注</option><option>紧急</option></select></label>
      <label>关注标签<input value={form.tags.join('、')} onChange={(event) => update('tags', event.target.value.split(/[、,，]/).map((tag) => tag.trim()).filter(Boolean))} placeholder="使用顿号分隔" /></label>
      <div className="student-meta-editor span-2">
        <label className="form-field">班委职务<select value={getCadreRole(form)} onChange={(event) => setForm((current) => ({ ...current, cadreRole: event.target.value, 班级职务: event.target.value }))}>{CADRE_ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
        <TagPicker value={getStudentTags(form)} onChange={(tags) => update('studentTags', tags)} />
      </div>
      {!sensitiveMasked && <section className="sensitive-edit-section span-2"><div className="sensitive-edit-heading"><div><LockKeyhole size={16} /><strong>敏感信息编辑</strong></div><span>受控已关闭 · 仅限授权使用</span></div><div className="form-grid sensitive-edit-grid">{sensitiveStudentFields.map((field) => <label key={field.key} className={field.key === '家庭住址' ? 'span-2' : undefined}>{field.key}{field.sensitivity === '高度敏感' && <i>高度敏感</i>}{field.key === '家庭住址' ? <textarea value={form[field.key]} onChange={(event) => update(field.key, event.target.value)} rows={2} autoComplete="off" /> : <input value={form[field.key]} onChange={(event) => update(field.key, event.target.value)} placeholder={field.placeholder} autoComplete="off" />}</label>)}</div></section>}
    </div>
  </Modal>;
}

function QuickTalkModal({ student, onClose, onSave }: { student: Student; onClose: () => void; onSave: (talk: Omit<TalkRecord, 'id' | 'createdAt'>) => void }) {
  const [summary, setSummary] = useState('');
  const [topic, setTopic] = useState('学业适应');
  const [needsAttention, setNeedsAttention] = useState(false);
  return <Modal title="发起谈心谈话" subtitle={`谈话对象：${student.姓名} · ${student.学号}`} onClose={onClose} width="large" footer={<><Button onClick={onClose}>保存草稿</Button><Button variant="primary" disabled={!summary.trim()} onClick={() => onSave({ studentNos: [student.学号], date: new Date().toISOString().slice(0, 16), method: '面谈', location: '测试学院办公室', topic, summary, needsAttention, riskLevel: needsAttention ? '关注' : undefined, followUp: needsAttention ? `完成${student.姓名}同学后续回访` : '', nextVisit: needsAttention ? '2026-12-03' : '', visibility: '本人可见' })}>提交并归档</Button></>}><div className="form-grid"><label>谈话主题<select value={topic} onChange={(event) => setTopic(event.target.value)}><option>学业适应</option><option>生活关怀</option><option>心理支持</option><option>就业指导</option><option>资助帮扶</option><option>纪律教育</option></select></label><label>谈话方式<select><option>面谈</option><option>电话</option><option>视频</option><option>网络文字</option></select></label><label className="span-2">情况摘要<i>*</i><textarea value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={300} rows={6} placeholder="简要记录谈话情况、主要问题和学生反馈，建议不超过300字。" /><small>{summary.length}/300</small></label><label className="span-2 checkbox-label"><input type="checkbox" checked={needsAttention} onChange={(event) => setNeedsAttention(event.target.checked)} /><span>本次谈话需要持续关注，并生成回访任务</span></label></div></Modal>;
}

function TaskForm({ studentNo, onSave }: { studentNo: string; onSave: (title: string, date: string) => void }) {
  return <form className="task-form" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); onSave(String(data.get('title')), String(data.get('date'))); }}><input type="hidden" name="studentNo" value={studentNo} /><label className="form-field">任务内容<i>*</i><textarea name="title" required rows={4} placeholder="请输入需要跟进的事项" /></label><label className="form-field">截止日期<i>*</i><input name="date" type="date" required defaultValue="2026-12-03" /></label><button hidden type="submit">提交</button></form>;
}

function Metric({ label, value, unit, alert = false }: { label: string; value: string; unit: string; alert?: boolean }) { return <div className={`metric-card ${alert ? 'metric-alert' : ''}`}><span>{label}</span><strong className={alert ? 'text-danger' : ''}>{value}<small>{unit}</small></strong></div>; }
function Record({ icon, title, time, status, tone, detail }: { icon: React.ReactNode; title: string; time: string; status: string; tone: string; detail: string }) { return <div className="record-item"><span className={`record-icon ${tone}`}>{icon}</span><div><strong>{title}</strong><p>{detail}</p></div><div className="record-meta"><span>{time}</span><Badge tone={tone as 'red' | 'orange' | 'green' | 'neutral'}>{status}</Badge></div></div>; }
function GrowthCard({ icon, title, value }: { icon: React.ReactNode; title: string; value: string }) { return <div className="growth-card"><span>{icon}</span><div><strong>{title}</strong><p>{value}</p></div></div>; }
function maskPhone(value: string) { return value ? `${value.slice(0, 3)} **** ${value.slice(-4)}` : '—'; }
function maskEmail(value: string) { if (!value) return '—'; const [name, domain] = value.split('@'); return `${name.slice(0, 2)}***@${domain}`; }
function maskValue(value: string) { return value.length <= 4 ? '••••' : `${value.slice(0, 2)}••••${value.slice(-2)}`; }
