import { useState, type FormEvent } from 'react';
import { Pencil, Plus, School, Trash2, Users } from 'lucide-react';
import { SCHOOL_MAJORS, classNamesEqual, normalizeClassName, validateClassDraft, type ClassDraft } from '../lib/classEngine';
import { useWorkbench } from '../store/WorkbenchContext';
import type { ClassInfo } from '../types';
import { Badge, Button, Modal } from './ui';

export default function ClassManager({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (classId: string) => void }) {
  const { state, addClass, updateClass, deleteClass } = useWorkbench();
  const [editing, setEditing] = useState<ClassInfo | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassInfo | null>(null);
  const [error, setError] = useState('');

  if (!open) return null;
  const close = () => { onClose(); setEditing(null); setDeleteTarget(null); setError(''); };
  const showList = () => { setEditing(null); setDeleteTarget(null); setError(''); };
  const targetStudents = deleteTarget ? state.students.filter((student) => classNamesEqual(student.班级, deleteTarget.name)) : [];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const draft: ClassDraft = {
      name: String(data.get('name') ?? ''), grade: String(data.get('grade') ?? ''),
      major: String(data.get('major') ?? ''), counselor: String(data.get('counselor') ?? ''),
    };
    const normalized = { ...draft, name: normalizeClassName(draft.name), grade: draft.grade.trim(), major: draft.major.trim(), counselor: draft.counselor.trim() };
    const message = validateClassDraft(normalized, state.classes, editing && editing !== 'new' ? editing.id : '');
    if (message) { setError(message); return; }
    if (editing === 'new') {
      const id = addClass(normalized);
      if (id) { onCreated?.(id); close(); }
    } else if (editing) {
      if (updateClass(editing.id, normalized)) close();
    }
  };

  const title = deleteTarget ? '删除班级' : editing === 'new' ? '新增班级' : editing ? '编辑班级' : '班级管理';
  const subtitle = deleteTarget ? '删除前会检查班级内是否仍有学生' : editing ? '班级信息修改后会同步到学生总览和照片墙' : `当前共 ${state.classes.length} 个班级，可自由新增、编辑或删除空班级`;

  return <Modal title={title} subtitle={subtitle} onClose={close} width="large" footer={deleteTarget ? <><Button onClick={showList}>返回列表</Button><Button variant="danger" icon={<Trash2 size={16} />} disabled={targetStudents.length > 0} onClick={() => { if (deleteClass(deleteTarget.id)) close(); }}>确认删除</Button></> : editing ? <><Button onClick={showList}>返回列表</Button><Button variant="primary" type="submit" form="class-form">{editing === 'new' ? '创建班级' : '保存修改'}</Button></> : <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setError(''); setEditing('new'); }}>新增班级</Button>}>
    {deleteTarget ? <div className="class-delete-panel">
      <div className={`confirm-message ${targetStudents.length ? 'confirm-danger' : ''}`}><Trash2 size={22} /><p>{targetStudents.length ? `“${deleteTarget.name}”仍有 ${targetStudents.length} 名学生，暂不能删除。请先调整这些学生的班级。` : `确认删除“${deleteTarget.name}”吗？该班级没有学生，删除后无法恢复。`}</p></div>
      <div className="delete-impact"><div><span>班级学生</span><strong>{targetStudents.length} 人</strong></div><div><span>关联照片</span><strong>按学号独立保存</strong></div><div><span>审计记录</span><strong>保留操作日志</strong></div></div>
      {!!targetStudents.length && <div className="delete-student-list">{targetStudents.slice(0, 8).map((student) => <span key={student.学号}>{student.姓名}<small>{student.学号}</small></span>)}{targetStudents.length > 8 && <span>等其他 {targetStudents.length - 8} 人</span>}</div>}
    </div> : editing ? <form id="class-form" className="form-grid class-form" onSubmit={submit}>
      <label className="span-2">班级名称<i>*</i><input name="name" required minLength={2} maxLength={50} autoFocus defaultValue={editing === 'new' ? '' : editing.name} placeholder="例如：2025级运动训练1班" /></label>
      <label>年级<i>*</i><input name="grade" required defaultValue={editing === 'new' ? '' : editing.grade} placeholder="例如：2025级" /></label>
      <label>专业<i>*</i><input name="major" required list="class-major-options" defaultValue={editing === 'new' ? '' : editing.major} placeholder="选择或输入专业" /><datalist id="class-major-options">{SCHOOL_MAJORS.map((major) => <option key={major} value={major} />)}</datalist></label>
      <label className="span-2">负责辅导员<i>*</i><input name="counselor" required defaultValue={editing === 'new' ? state.currentUser.name : editing.counselor} placeholder="请输入辅导员姓名" /></label>
      {error && <p className="class-form-error span-2">{error}</p>}
      <p className="form-help span-2">修改班级名称时，该班学生的“班级”字段会同步更新，照片仍按学号保存，不会丢失。</p>
    </form> : <div className="class-manager-list">
      {state.classes.map((classInfo) => {
        const count = state.students.filter((student) => student.班级 === classInfo.name).length;
        return <article key={classInfo.id} className="class-manager-item"><span className="class-selector-icon"><School size={20} /></span><div className="class-manager-copy"><strong>{classInfo.name}</strong><span>{classInfo.grade} · {classInfo.major} · {classInfo.counselor}</span></div><Badge tone={count ? 'blue' : 'neutral'}><Users size={12} />{count}人</Badge><div className="class-manager-actions"><button className="table-action" onClick={() => { setError(''); setEditing(classInfo); }} aria-label={`编辑${classInfo.name}`}><Pencil size={14} />编辑</button><button className="table-action table-action-danger" onClick={() => { setError(''); setDeleteTarget(classInfo); }} aria-label={`删除${classInfo.name}`}><Trash2 size={14} />删除</button></div></article>;
      })}
      {!state.classes.length && <div className="class-manager-empty"><School size={30} /><strong>还没有班级</strong><p>点击下方“新增班级”开始建立班级。</p></div>}
      <button className="class-manager-add" onClick={() => { setError(''); setEditing('new'); }}><Plus size={18} />新增一个班级</button>
    </div>}
  </Modal>;
}
