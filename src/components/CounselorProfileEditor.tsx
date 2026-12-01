import { useState } from 'react';
import { UserRound } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import { Button, Modal } from './ui';

export default function CounselorProfileEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, updateCurrentUser } = useWorkbench();
  const [form, setForm] = useState(() => ({
    name: state.currentUser.name,
    college: state.currentUser.college,
    office: state.currentUser.office ?? '',
    phone: state.currentUser.phone ?? '',
    email: state.currentUser.email ?? '',
  }));
  if (!open) return null;
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  return <Modal title="编辑个人资料" subtitle="修改后将同步到个人菜单和负责班级" onClose={onClose} width="small" footer={<><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={!form.name.trim() || !form.college.trim()} onClick={() => { updateCurrentUser(form); onClose(); }}>保存资料</Button></>}>
    <div className="profile-editor-note"><UserRound size={18} /><p>此处修改的是当前演示账号资料；正式账号信息以学校统一身份认证为准。</p></div>
    <div className="form-grid profile-editor-form">
      <label>姓名<i>*</i><input autoFocus value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={30} /></label>
      <label>学院 / 部门<i>*</i><input value={form.college} onChange={(event) => update('college', event.target.value)} maxLength={50} /></label>
      <label className="span-2">办公室地点<input value={form.office} onChange={(event) => update('office', event.target.value)} placeholder="例如：测试学院203室" maxLength={80} /></label>
      <label>联系电话<input value={form.phone} onChange={(event) => update('phone', event.target.value)} placeholder="办公电话或工作手机" maxLength={30} /></label>
      <label>工作邮箱<input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="name@example.edu.cn" maxLength={80} /></label>
    </div>
  </Modal>;
}
