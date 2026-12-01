import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, CheckSquare, Download, Grid2X2, ImagePlus, List, LoaderCircle, Plus, Printer, School, Search, Settings2, SlidersHorizontal, Upload, UserRound, Users, X } from 'lucide-react';
import { downloadCsv } from '../lib/importEngine';
import { processPhotoFiles } from '../lib/photoEngine';
import { preferenceKeys, readPreference, savePreferenceToFile } from '../lib/filePreferences';
import ClassManager from '../components/ClassManager';
import StudentIdentityDetails from '../components/StudentIdentityDetails';
import { useWorkbench } from '../store/WorkbenchContext';
import { getCadreRole, getStudentTags } from '../data';
import type { FieldKey, PageKey, Student } from '../types';
import { Avatar, Badge, Button, EmptyState, Modal, PageHeader, RiskBadge } from '../components/ui';

type PhotoInfoKey = '性别' | '学号' | '班级' | '政治面貌' | '民族' | '专业' | '宿舍' | '专项' | '学生生源地' | '班级职务' | '学生标签' | '关注标签' | '关注状态' | '学籍状态' | '最近联系' | '照片状态';
interface PhotoInfoOption { key: PhotoInfoKey; label: string; group: string }
const photoInfoOptions: PhotoInfoOption[] = [
  { key: '性别', label: '性别', group: '基础信息' },
  { key: '学号', label: '学号', group: '基础信息' },
  { key: '班级', label: '班级', group: '基础信息' },
  { key: '政治面貌', label: '政治面貌', group: '基础信息' },
  { key: '民族', label: '民族', group: '基础信息' },
  { key: '专业', label: '专业', group: '班级与专项' },
  { key: '宿舍', label: '宿舍', group: '班级与专项' },
  { key: '专项', label: '专项', group: '班级与专项' },
  { key: '学生生源地', label: '生源地', group: '班级与专项' },
  { key: '班级职务', label: '班委职务', group: '班级与专项' },
  { key: '学生标签', label: '学生标签', group: '班级与专项' },
  { key: '关注标签', label: '关注标签', group: '工作与状态' },
  { key: '关注状态', label: '关注状态', group: '工作与状态' },
  { key: '学籍状态', label: '学籍状态', group: '工作与状态' },
  { key: '最近联系', label: '最近联系', group: '工作与状态' },
  { key: '照片状态', label: '照片状态', group: '工作与状态' },
];
const photoInfoGroups = Array.from(new Set(photoInfoOptions.map((option) => option.group)));
const defaultPhotoInfoFields: PhotoInfoKey[] = ['性别', '学号', '学生生源地', '民族', '班级职务', '学生标签', '宿舍', '专项'];
const photoInfoStorageKey = preferenceKeys.photoWallFields;
const widePhotoInfoFields = new Set<PhotoInfoKey>(['班级', '专业', '学生生源地', '学生标签', '关注标签']);

function loadPhotoInfoFields(): PhotoInfoKey[] {
  try {
    const parsed: unknown = JSON.parse(readPreference(photoInfoStorageKey) ?? 'null');
    if (Array.isArray(parsed)) {
      const allowed = new Set(photoInfoOptions.map((option) => option.key));
      return [...new Set(parsed.filter((key): key is PhotoInfoKey => typeof key === 'string' && allowed.has(key as PhotoInfoKey)))];
    }
  } catch { /* Use the default card layout when saved preferences are unavailable. */ }
  return [...defaultPhotoInfoFields];
}

function renderPhotoTags(tags: string[]) {
  return tags.length ? tags.map((tag) => <span key={tag}>{tag}</span>) : <span className="identity-empty">无</span>;
}

function PhotoInfoValue({ field, student, hasPhoto }: { field: PhotoInfoKey; student: Student; hasPhoto: boolean }) {
  switch (field) {
    case '班级职务': return getCadreRole(student);
    case '学生标签': return <span className="identity-tags">{renderPhotoTags(getStudentTags(student))}</span>;
    case '关注标签': return <span className="identity-tags">{renderPhotoTags(student.tags)}</span>;
    case '关注状态': return <RiskBadge level={student.riskLevel} />;
    case '学籍状态': return <Badge tone={student.status === '在读' ? 'green' : 'neutral'}>{student.status}</Badge>;
    case '最近联系': return student.lastContact || '未录入';
    case '照片状态': return <Badge tone={hasPhoto ? 'green' : 'orange'}>{hasPhoto ? '已上传' : '待补'}</Badge>;
    default: return student[field as FieldKey] || '未录入';
  }
}

function PhotoCardDetails({ student, fields, hasPhoto }: { student: Student; fields: PhotoInfoKey[]; hasPhoto: boolean }) {
  const visibleFields = photoInfoOptions.map((option) => option.key).filter((field) => fields.includes(field) && field !== '性别' && field !== '学号');
  if (!visibleFields.length) return null;
  return <dl className="identity-details photo-card-details">{visibleFields.map((field) => {
    const option = photoInfoOptions.find((item) => item.key === field)!;
    return <div key={field} className={widePhotoInfoFields.has(field) ? 'identity-wide' : undefined}><dt>{option.label}</dt><dd className={field === '学号' ? 'mono' : undefined}><PhotoInfoValue field={field} student={student} hasPhoto={hasPhoto} /></dd></div>;
  })}</dl>;
}

export default function PhotoWall({ onOpenStudent, onNavigate }: { onOpenStudent: (studentNo: string) => void; onNavigate: (page: PageKey) => void }) {
  const { state, photoFor, addTodo, uploadPhotos, notify } = useWorkbench();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef('');
  const [uploadTarget, setUploadTarget] = useState('');
  const [uploading, setUploading] = useState(false);
  const [classId, setClassId] = useState(state.classes[0]?.id ?? '');
  const [view, setView] = useState<'wall' | 'list'>('wall');
  const [query, setQuery] = useState('');
  const [gender, setGender] = useState('全部性别');
  const [dorm, setDorm] = useState('全部宿舍');
  const [specialty, setSpecialty] = useState('全部专项');
  const [photoStatus, setPhotoStatus] = useState('全部照片状态');
  const [sort, setSort] = useState('学号排序');
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('完成本周训练与学习情况回访');
  const [taskDue, setTaskDue] = useState('2026-12-03');
  const [classManagerOpen, setClassManagerOpen] = useState(false);
  const [infoSettingsOpen, setInfoSettingsOpen] = useState(false);
  const [photoInfoFields, setPhotoInfoFields] = useState<PhotoInfoKey[]>(loadPhotoInfoFields);

  useEffect(() => {
    void savePreferenceToFile(photoInfoStorageKey, JSON.stringify(photoInfoFields)).catch(() => {});
  }, [photoInfoFields]);

  const togglePhotoInfo = (field: PhotoInfoKey) => setPhotoInfoFields((current) => current.includes(field) ? current.filter((item) => item !== field) : [...current, field]);

  const classInfo = state.classes.find((item) => item.id === classId) ?? state.classes[0];
  const activeClassId = classInfo?.id ?? '';
  const students = useMemo(() => state.students.filter((student) => student.班级 === classInfo?.name), [state.students, classInfo]);
  const dorms = Array.from(new Set(students.map((student) => student.宿舍).filter(Boolean)));
  const specialties = Array.from(new Set(students.map((student) => student.专项).filter(Boolean)));
  const filtered = useMemo(() => {
    const result = students.filter((student) => `${student.姓名}${student.学号}`.toLowerCase().includes(query.toLowerCase().trim()) && (gender === '全部性别' || student.性别 === gender) && (dorm === '全部宿舍' || student.宿舍 === dorm) && (specialty === '全部专项' || student.专项 === specialty) && (photoStatus === '全部照片状态' || (photoStatus === '照片齐全' ? !!photoFor(student) : !photoFor(student))));
    return [...result].sort((a, b) => sort === '姓名排序' ? a.姓名.localeCompare(b.姓名, 'zh-CN') : sort === '宿舍排序' ? a.宿舍.localeCompare(b.宿舍, 'zh-CN') : a.学号.localeCompare(b.学号));
  }, [students, query, gender, dorm, specialty, photoStatus, sort, photoFor]);
  const photoCount = students.filter((student) => photoFor(student)).length;
  const missing = students.filter((student) => !photoFor(student));
  const maleCount = students.filter((student) => student.性别 === '男').length;

  const exportRoster = () => downloadCsv(`${classInfo?.name ?? '班级'}-学生名单.csv`, [['姓名', '学号', '性别', '班级', '专业', '宿舍', '专项', '生源地', '民族', '班级职务', '学生标签', '照片状态'], ...students.map((student) => [student.姓名, student.学号, student.性别, student.班级, student.专业, student.宿舍, student.专项, student.学生生源地, student.民族, getCadreRole(student), getStudentTags(student).join('、'), photoFor(student) ? '已上传' : '待补'])]);
  const exportMissing = () => { downloadCsv(`${classInfo?.name}-照片缺失清单.csv`, [['姓名', '学号', '性别', '班级', '宿舍'], ...missing.map((student) => [student.姓名, student.学号, student.性别, student.班级, student.宿舍])]); notify(`已导出${missing.length}名学生的照片缺失清单。`); };
  const switchClass = (id: string) => { setClassId(id); setSelected([]); setDorm('全部宿舍'); setSpecialty('全部专项'); };
  const toggle = (studentNo: string) => setSelected((current) => current.includes(studentNo) ? current.filter((item) => item !== studentNo) : [...current, studentNo]);
  const previewStudent = preview ? state.students.find((student) => student.学号 === preview) : undefined;

  const openPhotoUpload = (studentNo = '') => {
    if (uploading) return;
    uploadTargetRef.current = studentNo;
    setUploadTarget(studentNo);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
      photoInputRef.current.multiple = !studentNo;
      photoInputRef.current.click();
    }
  };
  const uploadWallPhotos = async (files: File[]) => {
    const target = uploadTargetRef.current;
    if (!files.length || uploading) return;
    setUploading(true);
    try {
      const result = await processPhotoFiles(target ? files.slice(0, 1) : files, state.students, false);
      const candidates = result.map((candidate) => {
        if (target && candidate.studentNo && candidate.studentNo !== target) return { ...candidate, issue: `这张照片匹配的是其他学生，请选择${state.students.find((student) => student.学号 === target)?.姓名 ?? '当前学生'}的照片。` };
        if (!target && selected.length && candidate.studentNo && !selected.includes(candidate.studentNo)) return { ...candidate, issue: '这张照片对应的学生不在当前选择范围内，请重新选择。' };
        return candidate;
      });
      const valid = candidates.filter((candidate) => !candidate.issue);
      const invalid = candidates.filter((candidate) => candidate.issue);
      if (!valid.length) {
        notify(invalid[0]?.issue ?? '没有可保存的照片，请检查文件。', 'error');
        return;
      }
      await uploadPhotos(valid);
      if (invalid.length) notify(`${valid.length}张照片已补录；${invalid.length}张未保存：${invalid[0].issue}`, 'error');
    } catch {
      notify('照片上传失败，请检查文件格式或浏览器存储权限后重试。', 'error');
    } finally {
      setUploading(false);
      setUploadTarget('');
      uploadTargetRef.current = '';
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  return <div>
    <PageHeader eyebrow="CLASS ROSTER" title="班级学生照片墙" description="以照片辨认与姓名对照的方式，快速熟悉每一名学生。" actions={<><Button icon={<SlidersHorizontal size={16} />} onClick={() => setInfoSettingsOpen(true)}>显示信息设置</Button><Button icon={<Settings2 size={16} />} onClick={() => setClassManagerOpen(true)}>班级管理</Button><Button icon={<Printer size={16} />} onClick={() => window.print()}>打印名单</Button><Button variant="primary" icon={<Upload size={17} />} onClick={() => onNavigate('photo-manager')}>批量上传照片</Button></>} />
    <div className="class-selector">{state.classes.map((item) => {
      const count = state.students.filter((student) => student.班级 === item.name).length;
      return <button key={item.id} className={activeClassId === item.id ? 'active' : ''} onClick={() => switchClass(item.id)}><span className="class-selector-icon"><Users size={20} /></span><div><strong>{item.name}</strong><span>{item.major} · {count}人</span></div>{activeClassId === item.id && <span className="selected-dot" />}</button>;
    })}<button className="class-add-card" onClick={() => setClassManagerOpen(true)}><Plus size={20} /><span><strong>新增班级</strong><small>自定义班级名称与信息</small></span></button></div>
    {classInfo && <section className="photo-wall-summary"><div className="class-title-block"><div><h2>{classInfo?.name}</h2><span>辅导员：{classInfo?.counselor} · {classInfo?.grade}</span></div><Badge tone="blue">在册 {students.length} 人</Badge></div><div className="wall-metrics"><div><span>班级人数</span><strong>{students.length}<small>人</small></strong></div><div><span>照片完整率</span><strong className="text-green">{students.length ? Math.round((photoCount / students.length) * 100) : 0}<small>%</small></strong></div><div><span>男生 / 女生</span><strong>{maleCount}<small>/</small>{students.length - maleCount}</strong></div><div><span>重点关注</span><strong className="text-orange">{students.filter((student) => student.riskLevel !== '一般').length}<small>人</small></strong></div></div></section>}
    <section className="panel wall-panel">
      <div className="wall-toolbar"><div className="filter-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索姓名或学号" />{query && <button onClick={() => setQuery('')} aria-label="清空"><X size={14} /></button>}</div><select value={gender} onChange={(event) => setGender(event.target.value)}><option>全部性别</option><option>男</option><option>女</option></select><select value={dorm} onChange={(event) => setDorm(event.target.value)}><option>全部宿舍</option>{dorms.map((item) => <option key={item}>{item}</option>)}</select><select value={specialty} onChange={(event) => setSpecialty(event.target.value)}><option>全部专项</option>{specialties.map((item) => <option key={item}>{item}</option>)}</select><select value={photoStatus} onChange={(event) => setPhotoStatus(event.target.value)}><option>全部照片状态</option><option>照片齐全</option><option>照片待补</option></select><div className="toolbar-spacer" /><div className="sort-select"><ArrowDownUp size={15} /><select value={sort} onChange={(event) => setSort(event.target.value)}><option>学号排序</option><option>姓名排序</option><option>宿舍排序</option></select></div><div className="view-switch"><button className={view === 'wall' ? 'active' : ''} onClick={() => setView('wall')} aria-label="照片墙视图"><Grid2X2 size={17} /></button><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')} aria-label="名单表视图"><List size={18} /></button></div></div>
      <div className="wall-subtoolbar"><span>当前显示 <strong>{filtered.length}</strong> 名学生</span><div><button onClick={exportMissing}><Download size={14} />照片缺失清单</button><button onClick={() => { setSelected(filtered.map((student) => student.学号)); notify(`已选择当前${filtered.length}名学生。`, 'info'); }}><CheckSquare size={14} />全选当前</button><button className="text-danger" disabled={uploading} onClick={() => openPhotoUpload()}>{uploading ? <LoaderCircle className="spin" size={14} /> : <ImagePlus size={14} />}{uploading ? '正在上传' : selected.length ? `补录选中照片（${selected.length}）` : '补录照片'}</button></div></div>
      {selected.length > 0 && <div className="selection-bar wall-selection"><span><CheckSquare size={16} />已选 <strong>{selected.length}</strong> 人</span><Button size="small" onClick={() => setTaskOpen(true)}>创建任务</Button><Button size="small" onClick={() => { exportRoster(); setSelected([]); }}>导出选中名单</Button><button className="selection-clear" onClick={() => setSelected([])}>取消选择</button></div>}
      {view === 'wall' ? <div className="photo-grid">{filtered.map((student) => {
        const src = photoFor(student);
        return <article key={student.学号} className={`student-photo-card ${selected.includes(student.学号) ? 'selected' : ''}`}><div className="photo-card-top"><input type="checkbox" checked={selected.includes(student.学号)} onChange={() => toggle(student.学号)} aria-label={`选择${student.姓名}`} />{student.riskLevel !== '一般' && <RiskBadge level={student.riskLevel} />}</div><button className="photo-main" onClick={() => src ? setPreview(student.学号) : openPhotoUpload(student.学号)} disabled={uploading} aria-label={src ? `查看${student.姓名}大图` : `为${student.姓名}补录照片`}>{src ? <img src={src} alt={`${student.姓名}照片`} /> : <div className="photo-placeholder"><Avatar name={student.姓名} size="portrait" /><span>{uploading && uploadTarget === student.学号 ? '正在上传…' : '照片待补'}</span></div>}<span className="photo-zoom">{src ? '查看大图' : uploading && uploadTarget === student.学号 ? '正在上传' : '点击补录'}</span></button><button className="photo-card-info" onClick={() => onOpenStudent(student.学号)}><div className="photo-name"><strong>{student.姓名}</strong>{photoInfoFields.includes('性别') && <span>{student.性别 || '未录入'}</span>}</div>{photoInfoFields.includes('学号') && <div className="photo-number">{student.学号 || '未录入'}</div>}<PhotoCardDetails student={student} fields={photoInfoFields} hasPhoto={!!src} /></button></article>;
      })}{!filtered.length && <div className="span-full"><EmptyState title={classInfo ? '没有符合条件的学生' : '还没有可显示的班级'} description={classInfo ? '请调整搜索词或筛选条件。' : '先新增一个班级，再通过学生总览或信息导入添加学生。'} action={!classInfo ? <Button variant="primary" icon={<School size={16} />} onClick={() => setClassManagerOpen(true)}>新增班级</Button> : undefined} /></div>}</div> : <div className="table-scroll"><table className="data-table"><thead><tr><th>姓名</th><th>学号</th><th>性别</th><th>班级</th><th>宿舍</th><th>专项</th><th>生源地</th><th>民族</th><th>班级职务</th><th>学生标签</th><th>照片</th><th>状态</th><th>操作</th></tr></thead><tbody>{filtered.map((student) => <tr key={student.学号}><td><button className="student-cell" onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="tiny" /><strong>{student.姓名}</strong></button></td><td className="mono">{student.学号}</td><td>{student.性别}</td><td>{student.班级}</td><td>{student.宿舍 || '—'}</td><td>{student.专项 || '—'}</td><td>{student.学生生源地 || '—'}</td><td>{student.民族 || '—'}</td><td>{getCadreRole(student)}</td><td>{getStudentTags(student).join('、') || '—'}</td><td><Badge tone={photoFor(student) ? 'green' : 'orange'}>{photoFor(student) ? '已上传' : '照片待补'}</Badge></td><td><RiskBadge level={student.riskLevel} /></td><td><div className="row-actions"><button className="table-action" onClick={() => photoFor(student) ? setPreview(student.学号) : openPhotoUpload(student.学号)} disabled={uploading}>{photoFor(student) ? '查看照片' : '补录照片'}</button><button className="table-action" onClick={() => onOpenStudent(student.学号)}>查看档案</button></div></td></tr>)}</tbody></table>{!filtered.length && <EmptyState title="没有符合条件的学生" description="请调整搜索词或筛选条件。" />}</div>}
      <div className="wall-footer"><span><UserRound size={15} />点击待补照片可直接上传；点击已有照片查看大图；点击学生卡片进入360°画像。</span><div><button onClick={exportRoster}><Download size={14} />导出班级名单</button><button onClick={() => window.print()}><Printer size={14} />打印</button></div></div>
    </section>
    <input ref={photoInputRef} type="file" accept="image/jpeg,image/png" hidden aria-label="在照片墙上传学生照片" onChange={(event) => uploadWallPhotos(Array.from(event.target.files ?? []))} />
    <ClassManager open={classManagerOpen} onClose={() => setClassManagerOpen(false)} onCreated={(id) => { switchClass(id); setClassManagerOpen(false); }} />
    {infoSettingsOpen && <Modal
      title="照片下方显示信息"
      subtitle="姓名始终显示；设置对所有班级生效并自动保存。"
      onClose={() => setInfoSettingsOpen(false)}
      footer={<><span className="field-help photo-info-save-note">勾选后立即生效</span><Button variant="primary" onClick={() => setInfoSettingsOpen(false)}>完成</Button></>}
    >
      <div className="column-settings-heading"><strong>选择显示内容</strong><div className="column-settings-actions"><span>已选 {photoInfoFields.length}/{photoInfoOptions.length}</span><button type="button" onClick={() => setPhotoInfoFields(photoInfoOptions.map((option) => option.key))}>全选</button><button type="button" onClick={() => setPhotoInfoFields([...defaultPhotoInfoFields])}>恢复默认</button></div></div>
      {photoInfoGroups.map((group) => <section className="column-settings-group" key={group}><h4>{group}</h4><div className="column-settings-grid">{photoInfoOptions.filter((option) => option.group === group).map((option) => <label key={option.key}><input type="checkbox" checked={photoInfoFields.includes(option.key)} onChange={() => togglePhotoInfo(option.key)} /><span>{option.label}</span></label>)}</div></section>)}
    </Modal>}
    {previewStudent && <Modal title={`${previewStudent.姓名} · 学生照片`} subtitle={`${previewStudent.学号} · ${previewStudent.班级}`} onClose={() => setPreview(null)} width="small"><div className="photo-preview-large">{photoFor(previewStudent) ? <img src={photoFor(previewStudent)} alt={`${previewStudent.姓名}照片`} /> : <Avatar name={previewStudent.姓名} size="portrait" />}</div><div className="photo-preview-details"><StudentIdentityDetails student={previewStudent} showExtra /></div><div className="internal-watermark">内部使用 · {state.currentUser.college}</div></Modal>}
    {taskOpen && <Modal title="批量创建任务" subtitle={`已选择${selected.length}名学生`} onClose={() => setTaskOpen(false)} width="small" footer={<><Button onClick={() => setTaskOpen(false)}>取消</Button><Button variant="primary" disabled={!taskTitle.trim() || !taskDue} onClick={() => { selected.forEach((studentNo) => addTodo({ title: taskTitle.trim(), type: '班级跟进', studentNo, dueDate: taskDue, priority: '普通', source: '班级照片墙' })); notify(`已为${selected.length}名学生创建任务。`); setSelected([]); setTaskOpen(false); }}>创建{selected.length}项任务</Button></>}><label className="form-field">任务内容<i>*</i><textarea value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} rows={4} placeholder="例如：完成本周训练与学习情况回访" /></label><label className="form-field">截止日期<i>*</i><input type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} /></label><p className="field-help">每名学生将生成一项独立待办，可在待办中心统一跟进。</p></Modal>}
  </div>;
}
