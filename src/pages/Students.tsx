import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckSquare, ChevronLeft, ChevronRight, Download, FileUp, Image, ListFilter, Plus, Save, Search, School, Settings2, SlidersHorizontal, Trash2, UserPlus, X } from 'lucide-react';
import { CADRE_ROLES, FIELD_DEFINITIONS, FIELD_KEYS, blankStudent, getCadreRole, getStudentTags, isClassCadre } from '../data';
import ClassManager from '../components/ClassManager';
import TagPicker from '../components/TagPicker';
import { downloadCsv } from '../lib/importEngine';
import { preferenceKeys, readPreference, savePreferenceToFile } from '../lib/filePreferences';
import { useWorkbench } from '../store/WorkbenchContext';
import type { FieldKey, Student } from '../types';
import { Avatar, Badge, Button, EmptyState, Modal, PageHeader, RiskBadge } from '../components/ui';

type ExtraColumnKey = 'studentTags' | 'riskTags' | 'riskLevel' | 'status' | 'lastContact' | 'photoStatus' | 'photoUpdatedAt';
type ColumnKey = FieldKey | ExtraColumnKey;
type Density = 'comfortable' | 'compact';
interface TableColumn { key: ColumnKey; label: string; group: string; sensitivity?: '内部' | '敏感' | '高度敏感' }
interface OverviewPreferences { pageSize: number; density: Density; columns: Record<ColumnKey, boolean> }
interface StudentFilters { query: string; classFilter: string; riskFilter: string; genderFilter: string; group: string }
interface SavedGroup { id: string; name: string; filters: StudentFilters }

const accountFields = new Set<FieldKey>(['联系方式1', '联系方式2', '邮箱号', 'QQ号', '微信号', '微博账号', '抖音账号', '小红书账号']);
const identityFields = new Set<FieldKey>(['身份证号', '家庭住址', '户口所在地']);
const fieldColumns: TableColumn[] = FIELD_DEFINITIONS.filter((field) => field.key !== '姓名').map((field) => ({
  key: field.key,
  label: field.key,
  group: accountFields.has(field.key) ? '联系与账号' : identityFields.has(field.key) ? '敏感与户籍' : '基础档案',
  sensitivity: field.sensitivity,
}));
const extraColumns: TableColumn[] = [
  { key: 'studentTags', label: '学生标签', group: '工作与状态' },
  { key: 'riskTags', label: '关注标签', group: '工作与状态' },
  { key: 'riskLevel', label: '关注状态', group: '工作与状态' },
  { key: 'status', label: '学籍状态', group: '工作与状态' },
  { key: 'lastContact', label: '最近联系', group: '工作与状态' },
  { key: 'photoStatus', label: '照片状态', group: '工作与状态' },
  { key: 'photoUpdatedAt', label: '照片更新时间', group: '工作与状态' },
];
const columns: TableColumn[] = [...fieldColumns, ...extraColumns];
const columnGroups = Array.from(new Set(columns.map((column) => column.group)));
const commonColumnKeys: ColumnKey[] = ['学号', '班级', '专业', '政治面貌', '班级职务', 'studentTags', '性别', '宿舍', '联系方式1', 'riskLevel', 'lastContact'];
const defaultPreferences: OverviewPreferences = {
  pageSize: 10,
  density: 'comfortable',
  columns: Object.fromEntries(columns.map((column) => [column.key, commonColumnKeys.includes(column.key)])) as Record<ColumnKey, boolean>,
};
const preferencesKey = preferenceKeys.studentOverview;
const groupsKey = preferenceKeys.studentGroups;

function loadPreferences(): OverviewPreferences {
  try {
    const saved = JSON.parse(readPreference(preferencesKey) ?? '{}') as Partial<OverviewPreferences>;
    const legacy = (saved.columns ?? {}) as Record<string, boolean>;
    return {
      pageSize: [10, 20, 50, 100].includes(saved.pageSize ?? 0) ? saved.pageSize! : 10,
      density: saved.density === 'compact' ? 'compact' : 'comfortable',
      columns: {
        ...defaultPreferences.columns,
        ...(legacy.classMajor == null ? {} : { 班级: legacy.classMajor, 专业: legacy.classMajor }),
        ...(legacy.tagsRole == null ? {} : { 班级职务: legacy.tagsRole, 学生标签: legacy.tagsRole }),
        ...(legacy.contact == null ? {} : { 联系方式1: legacy.contact }),
        ...(legacy.risk == null ? {} : { 关注状态: legacy.risk }),
        ...saved.columns,
      },
    };
  } catch { return defaultPreferences; }
}

function loadGroups(): SavedGroup[] {
  try {
    const saved = JSON.parse(readPreference(groupsKey) ?? '[]') as SavedGroup[];
    return Array.isArray(saved) ? saved.filter((group) => group.id && group.name && group.filters).slice(0, 30) : [];
  } catch { return []; }
}

function paginationItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result: (number | 'ellipsis')[] = [];
  sorted.forEach((page, index) => {
    if (index && page - sorted[index - 1] > 1) result.push('ellipsis');
    result.push(page);
  });
  return result;
}

export default function Students({ onOpenStudent, onNavigate }: { onOpenStudent: (studentNo: string) => void; onNavigate: (page: 'photos' | 'import') => void }) {
  const { state, photoFor, updateStudent, deleteStudents, addTodo, notify } = useWorkbench();
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('全部班级');
  const [riskFilter, setRiskFilter] = useState('全部状态');
  const [genderFilter, setGenderFilter] = useState('全部性别');
  const [group, setGroup] = useState('全部学生');
  const [preferences, setPreferences] = useState<OverviewPreferences>(loadPreferences);
  const [savedGroups, setSavedGroups] = useState<SavedGroup[]>(loadGroups);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [classManagerOpen, setClassManagerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('2026-12-03');
  const [newRole, setNewRole] = useState('普通学生');
  const [newTags, setNewTags] = useState<string[]>([]);
  const [deleteTargets, setDeleteTargets] = useState<Student[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [tagEditor, setTagEditor] = useState<{ studentNo: string; anchor: HTMLButtonElement } | null>(null);
  const [roleEditor, setRoleEditor] = useState<{ studentNo: string; anchor: HTMLButtonElement } | null>(null);

  useEffect(() => {
    void savePreferenceToFile(preferencesKey, JSON.stringify(preferences)).catch(() => {});
  }, [preferences]);
  useEffect(() => {
    void savePreferenceToFile(groupsKey, JSON.stringify(savedGroups)).catch(() => {});
  }, [savedGroups]);

  const deleteRiskCount = deleteTargets.filter((target) => state.risks.some((risk) => risk.studentNo === target.学号)).length;
  const deleteTodoCount = deleteTargets.filter((target) => state.todos.some((todo) => todo.studentNo === target.学号)).length;
  const deleteTalkCount = deleteTargets.filter((target) => state.talks.some((talk) => talk.studentNos.includes(target.学号))).length;

  const filtered = useMemo(() => state.students.filter((student) => {
    const keywordMatch = `${student.姓名}${FIELD_KEYS.map((key) => student[key]).join('')}${getCadreRole(student)}${getStudentTags(student).join('')}${student.tags.join('')}${student.status}${student.riskLevel}`.toLowerCase().includes(query.trim().toLowerCase());
    return keywordMatch && (classFilter === '全部班级' || student.班级 === classFilter) && (riskFilter === '全部状态' || student.riskLevel === riskFilter) && (genderFilter === '全部性别' || student.性别 === genderFilter) && (group === '全部学生' || (group === '重点关注' ? student.riskLevel !== '一般' : group === '学生干部' ? isClassCadre(student) : student.tags.includes(group)));
  }), [state.students, query, classFilter, riskFilter, genderFilter, group]);
  const pageSize = preferences.pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const visibleColumns = columns.filter((column) => preferences.columns[column.key]);
  const tagSuggestions = useMemo(() => Array.from(new Set(state.students.flatMap(getStudentTags))), [state.students]);
  const tagEditorStudent = tagEditor ? state.students.find((student) => student.学号 === tagEditor.studentNo) : undefined;
  const roleEditorStudent = roleEditor ? state.students.find((student) => student.学号 === roleEditor.studentNo) : undefined;
  const allVisibleSelected = visible.length > 0 && visible.every((student) => selected.includes(student.学号));

  const toggleSelected = (studentNo: string) => setSelected((current) => current.includes(studentNo) ? current.filter((item) => item !== studentNo) : [...current, studentNo]);
  const toggleAll = () => setSelected((current) => allVisibleSelected ? current.filter((studentNo) => !visible.some((student) => student.学号 === studentNo)) : Array.from(new Set([...current, ...visible.map((student) => student.学号)])));
  const reset = () => { setQuery(''); setClassFilter('全部班级'); setRiskFilter('全部状态'); setGenderFilter('全部性别'); setGroup('全部学生'); setPage(1); };
  const updateFilter = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };

  const exportStudents = (includeSensitive: boolean, source: Student[] = filtered) => {
    const rows = [['姓名', '学号', '性别', '班级', '专业', '宿舍', '班委职务', '学生标签', ...(includeSensitive ? ['联系方式1', '邮箱号'] : []), '关注状态'], ...source.map((student) => [student.姓名, student.学号, student.性别, student.班级, student.专业, student.宿舍, getCadreRole(student), getStudentTags(student).join('、'), ...(includeSensitive ? [student.联系方式1, student.邮箱号] : []), student.riskLevel])];
    downloadCsv(`学生名册-${classFilter}.csv`, rows);
    notify(`已导出${source.length}名学生的授权字段。`);
  };

  const submitNewStudent = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const studentNo = String(data.get('学号')).trim();
    if (state.students.some((student) => student.学号 === studentNo)) { notify('该学号已存在，请核对后重新填写。', 'error'); return; }
    const student: Student = { ...blankStudent(), 姓名: String(data.get('姓名')).trim(), 学号: studentNo, 性别: String(data.get('性别')), 班级: String(data.get('班级')), 专业: String(data.get('专业')), 联系方式1: String(data.get('联系方式1')), 学生生源地: String(data.get('学生生源地')), 班级职务: newRole, status: '在读', riskLevel: '一般', tags: [], studentTags: newTags, cadreRole: newRole, lastContact: '', photoUrl: '' };
    updateStudent(student, '手动新增学生基础信息'); setAddOpen(false); setNewRole('普通学生'); setNewTags([]); notify(`已新增学生“${student.姓名}”。`);
  };

  const createBatchTask = () => {
    if (!taskTitle.trim()) { notify('请填写任务内容。', 'error'); return; }
    if (!taskDue) { notify('请选择截止日期。', 'error'); return; }
    selected.forEach((studentNo) => addTodo({ title: taskTitle.trim(), type: '批量任务', studentNo, dueDate: taskDue, priority: '普通', source: '学生总览' }));
    notify(`已为${selected.length}名学生创建回访任务。`); setTaskOpen(false); setTaskTitle(''); setSelected([]);
  };

  const requestDelete = (students: Student[]) => { if (students.length) setDeleteTargets(students); };
  const confirmDelete = async () => {
    if (deleting || !deleteTargets.length) return;
    setDeleting(true);
    const deletedNos = deleteTargets.map((student) => student.学号);
    const success = await deleteStudents(deletedNos);
    setDeleting(false);
    if (!success) return;
    setSelected((current) => current.filter((studentNo) => !deletedNos.includes(studentNo)));
    setDeleteTargets([]);
  };

  const saveGroup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = groupName.trim();
    if (!name) { notify('请填写群组名称。', 'error'); return; }
    if (savedGroups.some((item) => item.name === name)) { notify('已有同名群组，请换一个名称。', 'error'); return; }
    setSavedGroups((current) => [{ id: crypto.randomUUID(), name, filters: { query, classFilter, riskFilter, genderFilter, group } }, ...current].slice(0, 30));
    setGroupName(''); setGroupOpen(false); notify(`已保存学生群组“${name}”。`);
  };
  const applyGroup = (saved: SavedGroup) => {
    setQuery(saved.filters.query); setClassFilter(saved.filters.classFilter); setRiskFilter(saved.filters.riskFilter);
    setGenderFilter(saved.filters.genderFilter); setGroup(saved.filters.group); setPage(1); setSelected([]); setGroupOpen(false);
    notify(`已应用群组“${saved.name}”。`);
  };
  const filterSummary = (filters: StudentFilters) => [filters.group, filters.classFilter === '全部班级' ? '' : filters.classFilter, filters.riskFilter === '全部状态' ? '' : filters.riskFilter, filters.genderFilter === '全部性别' ? '' : filters.genderFilter, filters.query ? `搜索：${filters.query}` : ''].filter(Boolean).join(' · ') || '全部学生';

  const renderCell = (student: Student, key: ColumnKey) => {
    const field = FIELD_DEFINITIONS.find((item) => item.key === key);
    if (field) {
      if (field.key === '班级职务') return <td key={key} title={getCadreRole(student)}><div className="inline-quick-field"><span className="table-text-cell">{getCadreRole(student)}</span><button type="button" className="quick-add-button" aria-label={`为${student.姓名}设置班级职务`} title="快速设置班级职务" onClick={(event) => setRoleEditor({ studentNo: student.学号, anchor: event.currentTarget })}><Plus size={13} /></button></div></td>;
      const raw = student[field.key];
      const value = raw || '—';
      const mono = ['学号', '考生号', '身份证号', '联系方式1', '联系方式2', '邮箱号', 'QQ号', '微信号', '微博账号', '抖音账号', '小红书账号'].includes(field.key);
      return <td key={key} className={`${mono ? 'mono' : ''} ${field.sensitivity !== '内部' ? 'sensitive-table-cell' : ''}`} title={value}><span className="table-text-cell">{value}</span></td>;
    }
    switch (key) {
      case 'studentTags': return <td key={key}><div className="student-tags-cell"><div className="student-meta-cell">{getStudentTags(student).length ? getStudentTags(student).map((tag) => <span key={tag}>{tag}</span>) : <small>暂无标签</small>}</div><button type="button" className="quick-add-button" aria-label={`为${student.姓名}添加标签`} title="快速添加或修改标签" onClick={(event) => setTagEditor({ studentNo: student.学号, anchor: event.currentTarget })}><Plus size={13} /></button></div></td>;
      case 'riskTags': return <td key={key}><div className="student-meta-cell">{student.tags.length ? student.tags.map((tag) => <span key={tag}>{tag}</span>) : <small>暂无标签</small>}</div></td>;
      case 'riskLevel': return <td key={key}><RiskBadge level={student.riskLevel} /></td>;
      case 'status': return <td key={key}><Badge tone={student.status === '在读' ? 'green' : student.status === '休学' ? 'orange' : 'neutral'}>{student.status}</Badge></td>;
      case 'lastContact': return <td key={key}>{student.lastContact || '暂无记录'}</td>;
      case 'photoStatus': return <td key={key}><Badge tone={photoFor(student) ? 'green' : 'orange'}>{photoFor(student) ? '已上传' : '待补'}</Badge></td>;
      case 'photoUpdatedAt': return <td key={key}>{student.photoUpdatedAt ? student.photoUpdatedAt.replace('T', ' ').slice(0, 16) : '暂无记录'}</td>;
    }
  };

  return <div>
    <PageHeader eyebrow="STUDENT MANAGEMENT" title="学生总览" description="统一查看所带学生底数、关注状态和近期联系情况。" actions={<><Button icon={<School size={17} />} onClick={() => setClassManagerOpen(true)}>班级管理</Button><Button icon={<Image size={17} />} onClick={() => onNavigate('photos')}>班级照片墙</Button><Button variant="primary" icon={<UserPlus size={17} />} onClick={() => setAddOpen(true)}>新增学生</Button></>} />
    <div className="group-tabs">
      <button className={group === '全部学生' ? 'active' : ''} onClick={() => updateFilter(setGroup, '全部学生')}>全部学生<span>{state.students.length}</span></button>
      <button className={group === '重点关注' ? 'active' : ''} onClick={() => updateFilter(setGroup, '重点关注')}>重点关注<span>{state.students.filter((student) => student.riskLevel !== '一般').length}</span></button>
      <button className={group === '学生干部' ? 'active' : ''} onClick={() => updateFilter(setGroup, '学生干部')}>学生干部<span>{state.students.filter(isClassCadre).length}</span></button>
      <button className={group === '学业预警' ? 'active' : ''} onClick={() => updateFilter(setGroup, '学业预警')}>学业预警<span>{state.students.filter((student) => student.tags.includes('学业预警')).length}</span></button>
      <button className={group === '需回访' ? 'active' : ''} onClick={() => updateFilter(setGroup, '需回访')}>需回访<span>{state.students.filter((student) => student.tags.includes('需回访')).length}</span></button>
      {!!savedGroups.length && <select className="saved-group-select" aria-label="应用已保存群组" value="" onChange={(event) => { const saved = savedGroups.find((item) => item.id === event.target.value); if (saved) applyGroup(saved); }}><option value="">已保存群组（{savedGroups.length}）</option>{savedGroups.map((saved) => <option key={saved.id} value={saved.id}>{saved.name}</option>)}</select>}
      <button className="save-group" onClick={() => setGroupOpen(true)}><Plus size={15} />保存群组</button>
    </div>
    <section className="panel table-panel">
      <div className="filter-toolbar">
        <div className="filter-search"><Search size={17} /><input value={query} onChange={(event) => updateFilter(setQuery, event.target.value)} placeholder="搜索姓名、学号、班级、宿舍等全部字段" />{query && <button onClick={() => updateFilter(setQuery, '')} aria-label="清空"><X size={14} /></button>}</div>
        <select value={classFilter} onChange={(event) => updateFilter(setClassFilter, event.target.value)}><option>全部班级</option>{state.classes.map((item) => <option key={item.id}>{item.name}</option>)}</select>
        <select value={genderFilter} onChange={(event) => updateFilter(setGenderFilter, event.target.value)}><option>全部性别</option><option>男</option><option>女</option><option>其他</option></select>
        <select value={riskFilter} onChange={(event) => updateFilter(setRiskFilter, event.target.value)}><option>全部状态</option><option>一般</option><option>关注</option><option>紧急</option></select>
        <Button icon={<SlidersHorizontal size={16} />} onClick={() => setSettingsOpen(true)}>表格设置</Button>
        <div className="filter-spacer" />
        <Button icon={<Download size={16} />} onClick={() => setExportOpen(true)}>导出</Button>
        <Button icon={<FileUpIcon />} onClick={() => onNavigate('import')}>导入</Button>
      </div>
      {selected.length > 0 && <div className="selection-bar"><span><CheckSquare size={16} />已选 <strong>{selected.length}</strong> 人</span><Button size="small" onClick={() => setTaskOpen(true)}>创建任务</Button><Button size="small" onClick={() => notify(`已向${selected.length}名学生发起通知。`)}>发起通知</Button><Button size="small" onClick={() => { exportStudents(false, state.students.filter((student) => selected.includes(student.学号))); setSelected([]); }}>导出选中</Button><Button size="small" variant="danger" icon={<Trash2 size={14} />} onClick={() => requestDelete(state.students.filter((student) => selected.includes(student.学号)))}>删除选中</Button><button className="selection-clear" onClick={() => setSelected([])}>取消选择</button></div>}
      <div className="table-scroll">
        <table className={`data-table student-table ${preferences.density === 'compact' ? 'table-compact' : ''}`} style={{ minWidth: `${Math.max(760, visibleColumns.length * 125 + 230)}px` }}>
          <thead><tr><th className="checkbox-cell"><input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="选择本页全部学生" /></th><th>学生</th>{visibleColumns.map((column) => <th key={column.key}>{column.label}</th>)}<th className="action-cell">操作</th></tr></thead>
          <tbody>{visible.map((student) => <tr key={student.学号} className={selected.includes(student.学号) ? 'row-selected' : ''}>
            <td className="checkbox-cell"><input type="checkbox" checked={selected.includes(student.学号)} onChange={() => toggleSelected(student.学号)} aria-label={`选择${student.姓名}`} /></td>
            <td><button className="student-cell" onClick={() => onOpenStudent(student.学号)}><Avatar src={photoFor(student)} name={student.姓名} size="small" /><div><strong>{student.姓名}</strong><span>点击查看完整档案</span></div></button></td>
            {visibleColumns.map((column) => renderCell(student, column.key))}
            <td><div className="table-row-actions"><button className="table-action" onClick={() => onOpenStudent(student.学号)}>查看<ChevronRight size={14} /></button><button className="table-action table-action-danger" aria-label={`删除${student.姓名}`} title="删除学生" onClick={() => requestDelete([student])}><Trash2 size={14} /></button></div></td>
          </tr>)}</tbody>
        </table>
        {!visible.length && <EmptyState title="没有符合条件的学生" description="尝试调整搜索词或重置筛选条件。" action={<Button onClick={reset}>重置筛选</Button>} />}
      </div>
      <div className="table-pagination">
        <span>共 <strong>{filtered.length}</strong> 名学生，当前显示 {(currentPage - 1) * pageSize + (visible.length ? 1 : 0)}—{(currentPage - 1) * pageSize + visible.length} 条</span>
        <div><select value={pageSize} aria-label="每页条数" onChange={(event) => { setPreferences((current) => ({ ...current, pageSize: Number(event.target.value) })); setPage(1); }}>{[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}条/页</option>)}</select><button aria-label="上一页" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>{paginationItems(currentPage, totalPages).map((item, index) => item === 'ellipsis' ? <span key={`ellipsis-${index}`} className="pagination-ellipsis">…</span> : <button key={item} className={currentPage === item ? 'active' : ''} onClick={() => setPage(item)}>{item}</button>)}<button aria-label="下一页" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button></div>
      </div>
    </section>
    <div className="table-footnote"><ShieldNote />学生总览表格完整展示已录入信息，不受右上角“敏感信息受控”开关影响；导出操作将记录到审计日志。</div>

    {tagEditor && tagEditorStudent && <InlineTagEditor
      student={tagEditorStudent}
      anchor={tagEditor.anchor}
      suggestions={tagSuggestions}
      onClose={() => setTagEditor(null)}
      onSave={(tags) => {
        updateStudent({ ...tagEditorStudent, studentTags: tags }, tags.length ? `快速编辑学生标签：${tags.join('、')}` : '清空学生标签');
        setTagEditor(null);
        notify(`已保存${tagEditorStudent.姓名}的${tags.length}个标签。`);
      }}
    />}

    {roleEditor && roleEditorStudent && <InlineRoleEditor
      student={roleEditorStudent}
      anchor={roleEditor.anchor}
      onClose={() => setRoleEditor(null)}
      onSave={(role) => {
        updateStudent({ ...roleEditorStudent, 班级职务: role, cadreRole: role }, `快速设置班级职务：${role}`);
        setRoleEditor(null);
        notify(`已将${roleEditorStudent.姓名}的班级职务设为“${role}”。`);
      }}
    />}

    {addOpen && <Modal title="新增学生" subtitle="仅录入建立学生档案所需的基础字段" onClose={() => setAddOpen(false)} footer={<><Button onClick={() => setAddOpen(false)}>取消</Button><Button variant="primary" type="submit" form="new-student-form">保存学生</Button></>}><form id="new-student-form" className="form-grid" onSubmit={submitNewStudent}>
      <label>姓名<i>*</i><input name="姓名" required minLength={2} maxLength={20} placeholder="请输入学生姓名" /></label>
      <label>学号<i>*</i><input name="学号" required placeholder="文本格式，保留前导零" /></label>
      <label>性别<i>*</i><select name="性别" required><option>男</option><option>女</option><option>其他</option></select></label>
      <label>班级<i>*</i><select name="班级" required>{state.classes.map((item) => <option key={item.id}>{item.name}</option>)}</select>{!state.classes.length && <small>请先关闭本窗口，在“班级管理”中新增班级。</small>}</label>
      <label>专业<i>*</i><select name="专业" required><option>体育教育</option><option>运动训练</option><option>社会体育指导与管理</option></select></label>
      <label>联系方式1<input name="联系方式1" placeholder="选填，保存后默认脱敏" /></label>
      <label className="span-2">学生生源地<input name="学生生源地" placeholder="省 / 市 / 县" /></label>
      <div className="student-meta-editor span-2"><label className="form-field">班委职务<select value={newRole} onChange={(event) => setNewRole(event.target.value)}>{CADRE_ROLES.map((role) => <option key={role}>{role}</option>)}</select></label><TagPicker value={newTags} onChange={setNewTags} /></div>
    </form></Modal>}

    <ClassManager open={classManagerOpen} onClose={() => setClassManagerOpen(false)} />

    {settingsOpen && <Modal title="学生总览设置" subtitle={`全部${FIELD_KEYS.length}项导入字段及工作状态均可选择显示，设置自动保存`} onClose={() => setSettingsOpen(false)} width="medium" footer={<><Button icon={<ListFilter size={15} />} onClick={() => setPreferences(defaultPreferences)}>恢复默认</Button><Button variant="primary" onClick={() => setSettingsOpen(false)}>完成</Button></>}>
      <div className="overview-settings">
        <section><h3>每页显示条数</h3><div className="settings-segment">{[10, 20, 50, 100].map((size) => <button key={size} className={preferences.pageSize === size ? 'active' : ''} onClick={() => { setPreferences((current) => ({ ...current, pageSize: size })); setPage(1); }}>{size}条</button>)}</div></section>
        <section><h3>表格行距</h3><div className="settings-segment"><button className={preferences.density === 'comfortable' ? 'active' : ''} onClick={() => setPreferences((current) => ({ ...current, density: 'comfortable' }))}>舒适</button><button className={preferences.density === 'compact' ? 'active' : ''} onClick={() => setPreferences((current) => ({ ...current, density: 'compact' }))}>紧凑</button></div></section>
        <section><div className="column-settings-heading"><h3>显示列</h3><div className="column-settings-actions"><span>已选 {visibleColumns.length}/{columns.length}</span><button onClick={() => setPreferences((current) => ({ ...current, columns: Object.fromEntries(columns.map((column) => [column.key, true])) as Record<ColumnKey, boolean> }))}>全选</button><button onClick={() => setPreferences((current) => ({ ...current, columns: Object.fromEntries(columns.map((column) => [column.key, commonColumnKeys.includes(column.key)])) as Record<ColumnKey, boolean> }))}>仅常用</button></div></div><p className="form-help">“学生”和“操作”始终显示；姓名已在学生列固定展示。敏感字段遵循右上角脱敏开关。</p>{columnGroups.map((columnGroup) => <div className="column-settings-group" key={columnGroup}><h4>{columnGroup}</h4><div className="column-settings-grid">{columns.filter((column) => column.group === columnGroup).map((column) => <label key={column.key}><input type="checkbox" checked={preferences.columns[column.key]} onChange={(event) => setPreferences((current) => ({ ...current, columns: { ...current.columns, [column.key]: event.target.checked } }))} /><span>{column.label}</span>{column.sensitivity && column.sensitivity !== '内部' && <small className={`column-sensitivity ${column.sensitivity === '高度敏感' ? 'high' : ''}`}>{column.sensitivity === '高度敏感' ? '高度敏感' : '敏感'}</small>}</label>)}</div></div>)}</section>
      </div>
    </Modal>}

    {groupOpen && <Modal title="保存学生群组" subtitle="保存当前搜索词和筛选条件，下次可一键应用" onClose={() => setGroupOpen(false)} width="small" footer={<><Button onClick={() => setGroupOpen(false)}>取消</Button><Button variant="primary" type="submit" form="save-group-form" icon={<Save size={15} />}>保存当前群组</Button></>}>
      <form id="save-group-form" className="form-stack" onSubmit={saveGroup}><label className="form-field">群组名称<i>*</i><input autoFocus required maxLength={30} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="例如：本周重点关注学生" /></label><div className="saved-filter-summary"><span>当前筛选</span><strong>{filterSummary({ query, classFilter, riskFilter, genderFilter, group })}</strong></div></form>
      {!!savedGroups.length && <div className="saved-group-list"><h3>已保存群组</h3>{savedGroups.map((saved) => <div key={saved.id}><span><strong>{saved.name}</strong><small>{filterSummary(saved.filters)}</small></span><button className="table-action" onClick={() => applyGroup(saved)}>应用</button><button className="table-action table-action-danger" aria-label={`删除群组${saved.name}`} onClick={() => setSavedGroups((current) => current.filter((item) => item.id !== saved.id))}><Trash2 size={14} /></button></div>)}</div>}
    </Modal>}

    {exportOpen && <Modal title="导出预览" subtitle={`将导出当前筛选下的${filtered.length}名学生`} onClose={() => setExportOpen(false)} width="small" footer={<><Button onClick={() => setExportOpen(false)}>取消</Button><Button variant="primary" icon={<Download size={16} />} onClick={() => { exportStudents(false); setExportOpen(false); }}>导出授权字段</Button></>}><div className="export-preview"><div><span>导出范围</span><strong>{classFilter} · {filtered.length}人</strong></div><div><span>默认字段</span><p>姓名、学号、性别、班级、专业、宿舍、班委职务、学生标签、关注状态</p></div><div><span>敏感字段</span><p>联系方式与邮箱默认不导出。如需导出，请先完成学校审批流程。</p></div><div className="security-callout"><ShieldNote />导出文件将记录操作者、时间和字段范围。</div></div></Modal>}
    {taskOpen && <Modal title="批量创建任务" subtitle={`已选择${selected.length}名学生`} onClose={() => setTaskOpen(false)} width="small" footer={<><Button onClick={() => setTaskOpen(false)}>取消</Button><Button variant="primary" onClick={createBatchTask}>创建任务</Button></>}><label className="form-field">任务内容<textarea value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="例如：完成本周学习与训练情况回访" rows={4} /></label><label className="form-field">截止日期<input type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} /></label></Modal>}
    {!!deleteTargets.length && <Modal title={deleteTargets.length === 1 ? '删除学生档案' : '批量删除学生档案'} subtitle={`即将删除 ${deleteTargets.length} 名学生，请再次确认`} onClose={() => { if (!deleting) setDeleteTargets([]); }} width="small" footer={<><Button disabled={deleting} onClick={() => setDeleteTargets([])}>取消</Button><Button variant="danger" icon={<Trash2 size={16} />} disabled={deleting} onClick={confirmDelete}>{deleting ? '正在删除…' : '确认删除'}</Button></>}>
      <div className="confirm-message confirm-danger"><AlertTriangle size={22} /><p>删除后无法直接恢复。学生档案、上传照片及关联业务数据将一并清理。</p></div>
      <div className="delete-student-list">{deleteTargets.slice(0, 8).map((student) => <span key={student.学号}>{student.姓名}<small>{student.学号}</small></span>)}{deleteTargets.length > 8 && <span>等其他 {deleteTargets.length - 8} 人</span>}</div>
      <div className="delete-impact"><div><span>关联风险</span><strong>{deleteRiskCount} 项</strong></div><div><span>关联待办</span><strong>{deleteTodoCount} 项</strong></div><div><span>关联谈话</span><strong>{deleteTalkCount} 条</strong></div></div>
      <p className="delete-note">多人谈话会保留其他学生，仅移除被删除学生；审计日志会保留本次删除记录。</p>
    </Modal>}
  </div>;
}

function InlineTablePopover({ anchor, title, subtitle, ariaLabel, estimatedHeight = 350, focusSelector, onClose, footer, children }: { anchor: HTMLButtonElement; title: string; subtitle: string; ariaLabel: string; estimatedHeight?: number; focusSelector: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  const [position, setPosition] = useState({ top: anchor.getBoundingClientRect().bottom + 8, left: anchor.getBoundingClientRect().left, maxHeight: 380 });
  const popoverRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const updatePosition = () => {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(288, window.innerWidth - 24);
      const margin = 12;
      const gap = 8;
      let top = rect.bottom + gap;
      if (top + estimatedHeight > window.innerHeight - margin && rect.top > estimatedHeight + gap + margin) top = rect.top - estimatedHeight - gap;
      top = Math.max(margin, Math.min(top, window.innerHeight - Math.min(220, estimatedHeight)));
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
      setPosition({ top, left, maxHeight: Math.max(180, Math.min(380, window.innerHeight - top - margin)) });
    };
    updatePosition();
    popoverRef.current?.querySelector<HTMLElement>(focusSelector)?.focus();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchor, estimatedHeight, focusSelector]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !anchor.contains(target)) onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anchor, onClose]);

  return createPortal(<section ref={popoverRef} className="inline-tag-editor" role="dialog" aria-modal="false" aria-label={ariaLabel} style={{ top: position.top, left: position.left, maxHeight: position.maxHeight }}>
    <div className="inline-tag-editor-heading"><div><strong>{title}</strong><span>{subtitle}</span></div><button type="button" className="icon-button" aria-label={`关闭${title}`} onClick={onClose}><X size={16} /></button></div>
    <div className="inline-tag-editor-body">{children}</div>
    <div className="inline-tag-editor-footer">{footer}</div>
  </section>, document.body);
}

function InlineTagEditor({ student, anchor, suggestions, onClose, onSave }: { student: Student; anchor: HTMLButtonElement; suggestions: string[]; onClose: () => void; onSave: (tags: string[]) => void }) {
  const [tags, setTags] = useState(getStudentTags(student));
  const unchanged = tags.length === getStudentTags(student).length && tags.every((tag) => getStudentTags(student).includes(tag));

  return <InlineTablePopover anchor={anchor} title="快速设置标签" subtitle={`${student.姓名} · ${student.学号}`} ariaLabel={`为${student.姓名}编辑标签`} focusSelector="input" onClose={onClose} footer={<><Button size="small" onClick={onClose}>取消</Button><Button size="small" variant="primary" disabled={unchanged} onClick={() => onSave(tags)}>保存标签</Button></>}>
    <TagPicker compact label="学生标签" value={tags} onChange={setTags} suggestions={suggestions} />
  </InlineTablePopover>;
}

function InlineRoleEditor({ student, anchor, onClose, onSave }: { student: Student; anchor: HTMLButtonElement; onClose: () => void; onSave: (role: string) => void }) {
  const [role, setRole] = useState(getCadreRole(student));
  const unchanged = role === getCadreRole(student);

  return <InlineTablePopover anchor={anchor} title="快速设置班级职务" subtitle={`${student.姓名} · ${student.学号}`} ariaLabel={`为${student.姓名}设置班级职务`} estimatedHeight={265} focusSelector="select" onClose={onClose} footer={<><Button size="small" onClick={onClose}>取消</Button><Button size="small" variant="primary" disabled={unchanged} onClick={() => onSave(role)}>保存职务</Button></>}>
    <label className="form-field inline-role-field">班级职务<select value={role} onChange={(event) => setRole(event.target.value)}>{CADRE_ROLES.map((item) => <option key={item}>{item}</option>)}</select><small className="form-help">选择后点击“保存职务”，将同步更新班委身份。</small></label>
  </InlineTablePopover>;
}

function FileUpIcon() { return <FileUp size={16} />; }
function ShieldNote() { return <Settings2 size={15} />; }
