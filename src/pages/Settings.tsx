import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Bell, Check, ChevronRight, Database, FileClock, HardDrive, Info, LockKeyhole, MonitorSmartphone, RefreshCcw, Search, Settings2, ShieldCheck, SlidersHorizontal, Trash2, UserCog, Users, type LucideIcon } from 'lucide-react';
import { useWorkbench } from '../store/WorkbenchContext';
import type { AppState } from '../types';
import { downloadBlob } from '../lib/importEngine';
import { legacyPreferenceKeys, preferenceKeys, readPreference, removePreferenceFromFile, savePreferenceToFile } from '../lib/filePreferences';
import { Badge, Button, ConfirmDialog, Modal, PageHeader } from '../components/ui';
import CounselorProfileEditor from '../components/CounselorProfileEditor';
import AboutPanel from '../components/AboutPanel';
import { FIELD_KEYS } from '../data';

type SettingsTab = '角色与权限' | '使用偏好' | '数据与备份' | '审计日志' | '关于';
const tabs: SettingsTab[] = ['角色与权限', '使用偏好', '数据与备份', '审计日志', '关于'];
const tabIcons: Record<SettingsTab, LucideIcon> = {
  角色与权限: UserCog,
  使用偏好: SlidersHorizontal,
  数据与备份: Database,
  审计日志: FileClock,
  关于: Info,
};

export default function Settings({ onNotify }: { onNotify: (message: string, type?: 'success' | 'error' | 'info') => void }) {
  const { state, setRole, restoreBackup, resetDemo, sensitiveMasked, setSensitiveMasked, persistence, retryStorage } = useWorkbench();
  const [tab, setTab] = useState<SettingsTab>('角色与权限');
  const [resetOpen, setResetOpen] = useState(false);
  const [profileEditOpen, setProfileEditOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<AppState | null>(null);
  const [desktopBackupBusy, setDesktopBackupBusy] = useState(false);
  const desktop = window.campuscueDesktop;
  const [auditQuery, setAuditQuery] = useState('');
  const [auditAction, setAuditAction] = useState('全部操作');
  const audit = state.audit;
  const [prefs, setPrefs] = useState(() => {
    try { return { weekly: true, risk: true, photo: true, compact: false, ...JSON.parse(readPreference(preferenceKeys.preferences) ?? '{}') }; }
    catch { return { weekly: true, risk: true, photo: true, compact: false }; }
  });
  const filteredAudit = audit.filter((item) => (auditAction === '全部操作' || item.action.includes(auditAction)) && `${item.action}${item.target}${item.detail}${item.actor}`.toLowerCase().includes(auditQuery.toLowerCase()));
  const lastSavedText = persistence.lastSavedAt ? new Date(persistence.lastSavedAt).toLocaleString('zh-CN', { hour12: false }) : '尚未保存';
  const savePrefs = () => {
    void savePreferenceToFile(preferenceKeys.preferences, JSON.stringify(prefs))
      .then(() => onNotify('使用偏好已保存到本地文件，重新打开后仍会保留。'))
      .catch(() => onNotify('使用偏好保存失败，请检查文件存储服务后重试。', 'error'));
  };
  const exportBackup = () => {
    const payload = { ...state, exportedAt: new Date().toISOString(), note: '知生 CampusCue 本地数据备份；上传照片请一并备份 data/photos 文件夹。' };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `CampusCue-Backup-${new Date().toISOString().slice(0, 10)}.json`);
    onNotify('备份文件已导出，请妥善保管。'); setBackupOpen(false);
  };
  const readBackup = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as AppState;
      if (data.version !== 1 || !Array.isArray(data.students) || !Array.isArray(data.classes) || !Array.isArray(data.risks) || !Array.isArray(data.todos) || !Array.isArray(data.talks) || !Array.isArray(data.audit) || !Array.isArray(data.batches)) throw new Error('结构不完整');
      if (data.students.some((student) => !student.学号 || !student.姓名 || !student.班级)) throw new Error('学生数据缺少关键字段');
      setPendingBackup(data);
    } catch { onNotify('备份文件无法识别，请选择由本系统导出的JSON备份。'); }
  };
  const exportAudit = () => {
    const csv = '\ufeff' + [['时间', '操作', '对象', '详情', '操作人'], ...filteredAudit.map((item) => [item.createdAt, item.action, item.target, item.detail, item.actor])].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), '操作审计日志.csv'); onNotify('审计日志已导出。');
  };
  const exportDesktopBackup = useCallback(async () => {
    if (!desktop || desktopBackupBusy) return;
    setDesktopBackupBusy(true);
    try {
      const result = await desktop.exportBackup();
      if (!result.canceled) onNotify('完整备份已导出，包含学生资料、照片、偏好和全部操作日志。');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '完整备份导出失败，请重试。', 'error');
    } finally { setDesktopBackupBusy(false); }
  }, [desktop, desktopBackupBusy, onNotify]);
  const importDesktopBackup = async () => {
    if (!desktop || desktopBackupBusy) return;
    setDesktopBackupBusy(true);
    try {
      const result = await desktop.importBackup();
      if (!result.canceled) onNotify('完整备份已恢复，原数据已保留回滚副本。');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '完整备份恢复失败，请重试。', 'error');
    } finally { setDesktopBackupBusy(false); }
  };
  useEffect(() => desktop?.onExportBackup(() => { void exportDesktopBackup(); }), [desktop, exportDesktopBackup]);

  return <div>
    <PageHeader eyebrow="SYSTEM & GOVERNANCE" title="系统设置" description="管理本地文件存储、演示角色、使用偏好、数据备份与完整操作留痕。" actions={<Badge tone="green" dot>本地文件系统</Badge>} />
    <div className="settings-layout"><aside className="panel settings-nav">{tabs.map((item) => { const Icon = tabIcons[item]; return <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}><Icon size={18} /><span>{item}</span><ChevronRight size={15} /></button>; })}<div className="settings-nav-note"><ShieldCheck size={19} /><strong>文件持久化已启用</strong><p>数据、照片、偏好和审计日志均保存到系统自动创建的应用缓存目录，与程序文件完全分离。</p></div></aside>
      <div className="settings-content">{tab === '角色与权限' && <><section className="panel"><div className="panel-heading"><div><h3>当前演示角色</h3><p>切换角色查看不同的数据范围与操作权限</p></div><UserCog size={20} /></div><div className="role-cards"><button className={state.currentUser.role === '辅导员' ? 'selected' : ''} onClick={() => setRole('辅导员')}><div className="role-card-icon blue"><Users size={24} /></div><div><h4>辅导员{state.currentUser.role === '辅导员' && <Badge tone="blue">当前角色</Badge>}</h4><p>查看本人负责学生，维护信息、处理风险、记录谈话与待办。</p></div><span className="radio-indicator">{state.currentUser.role === '辅导员' && <i />}</span></button><button className={state.currentUser.role === '学院管理者' ? 'selected' : ''} onClick={() => setRole('学院管理者')}><div className="role-card-icon purple"><ShieldCheck size={24} /></div><div><h4>学院管理者{state.currentUser.role === '学院管理者' && <Badge tone="purple">当前角色</Badge>}</h4><p>查看学院汇总数据、班级对比、工作质量与风险处置情况。</p></div><span className="radio-indicator">{state.currentUser.role === '学院管理者' && <i />}</span></button></div><div className="inline-info"><Info size={16} /><span>这是前端权限演示，不替代真实身份认证与后端授权。正式版需接入学校统一身份认证和服务端权限校验。</span></div></section><section className="panel account-settings"><div className="panel-heading"><div><h3>个人资料与隐私</h3><p>资料可从本页或右上角个人菜单修改</p></div><UserCog size={20} /></div><div className="account-summary"><div><strong>{state.currentUser.name}</strong><span>{state.currentUser.college} · {state.currentUser.role}</span><small>{[state.currentUser.office, state.currentUser.phone, state.currentUser.email].filter(Boolean).join(' · ') || '办公地点和联系方式尚未填写'}</small></div><Button icon={<UserCog size={16} />} onClick={() => setProfileEditOpen(true)}>编辑个人资料</Button></div><div className="account-setting-row"><div><strong>敏感信息受控</strong><p>开启后，学生画像中的身份证、联系方式和详细地址默认脱敏。</p></div><input type="checkbox" className="switch" role="switch" aria-label="系统设置敏感信息受控" checked={sensitiveMasked} onChange={(event) => setSensitiveMasked(event.target.checked)} /></div></section><section className="panel"><div className="panel-heading"><div><h3>权限矩阵</h3><p>一期版本角色能力说明</p></div><LockKeyhole size={20} /></div><div className="permission-table"><div className="permission-head"><span>功能</span><span>辅导员</span><span>学院管理者</span></div>{[['查看学生基本画像', true, true], [`编辑学生${FIELD_KEYS.length}字段信息`, true, true], ['批量导入与照片维护', true, true], ['处理风险与谈心谈话', true, true], ['查看学院汇总数据看板', false, true], ['导出本地数据备份', true, true], ['管理正式用户与授权', false, false]].map(([name, counselor, manager]) => <div className="permission-row" key={String(name)}><span>{name}</span><span>{counselor ? <Check size={17} className="text-green" /> : '—'}</span><span>{manager ? <Check size={17} className="text-green" /> : '—'}</span></div>)}</div></section></>}
      {tab === '使用偏好' && <section className="panel"><div className="panel-heading"><div><h3>工作台偏好</h3><p>保存并同步当前电脑上的显示与提醒设置</p></div><Settings2 size={20} /></div><div className="preference-section"><h4><Bell size={17} />消息提醒</h4>{[{ key: 'risk' as const, title: '紧急风险提醒', desc: '有新的紧急风险时显示消息提示' }, { key: 'weekly' as const, title: '每周工作总结', desc: '每周一汇总上周谈话、风险和待办进展' }, { key: 'photo' as const, title: '照片缺失提醒', desc: '照片完整率低于95%时提醒维护' }].map((item) => <label className="preference-row" key={item.key}><div><strong>{item.title}</strong><p>{item.desc}</p></div><input type="checkbox" className="switch" checked={prefs[item.key]} onChange={(event) => setPrefs({ ...prefs, [item.key]: event.target.checked })} /></label>)}</div><div className="preference-section"><h4><MonitorSmartphone size={17} />显示与隐私</h4><label className="preference-row"><div><strong>紧凑表格模式</strong><p>减少学生列表和待办列表的行间距</p></div><input type="checkbox" className="switch" checked={prefs.compact} onChange={(event) => setPrefs({ ...prefs, compact: event.target.checked })} /></label><label className="preference-row"><div><strong>敏感信息受控</strong><p>在右上角辅导员下拉菜单中调整；开启后隐藏身份证、联系方式和详细地址</p></div><input type="checkbox" className="switch" checked={sensitiveMasked} onChange={(event) => setSensitiveMasked(event.target.checked)} /></label></div><div className="settings-save-bar"><span>偏好保存到本地文件，不修改学生业务数据；重新打开工作台后仍会保留。</span><Button variant="primary" icon={<Check size={16} />} onClick={savePrefs}>保存偏好</Button></div></section>}
      {tab === '数据与备份' && <><section className="panel file-storage-panel"><div className="panel-heading"><div><h3>本地文件存储状态</h3><p>关闭浏览器或电脑后，已保存的数据不会丢失；桌面版不会把数据写入安装目录</p></div><HardDrive size={20} /></div><div className="file-storage-summary"><div><span>保存状态</span><Badge tone={persistence.status === 'error' ? 'red' : persistence.status === 'saving' ? 'orange' : 'green'} dot>{persistence.status === 'saving' ? '正在保存' : persistence.status === 'error' ? '保存异常' : '已保存到文件'}</Badge></div><div><span>最近保存</span><strong>{lastSavedText}</strong></div><div className="file-directory"><span>缓存数据目录</span><code>{persistence.dataDirectory || 'data/'}</code></div>{persistence.error && <p className="storage-error-text">{persistence.error}。若提示版本冲突，请先备份其他窗口中的操作，再刷新页面读取最新文件。</p>}<Button size="small" icon={<RefreshCcw size={15} />} onClick={retryStorage}>重新连接 / 重试</Button></div></section>{desktop && <section className="panel desktop-backup-panel"><div className="panel-heading"><div><h3>桌面版完整备份</h3><p>一个 ZIP 文件保存资料、照片、偏好与完整操作日志</p></div><Badge tone="purple">桌面版 v{desktop.version}</Badge></div><div className="data-action-list"><button disabled={desktopBackupBusy} onClick={() => void exportDesktopBackup()}><span className="data-action-icon blue"><ArrowDownToLine size={21} /></span><div><strong>{desktopBackupBusy ? '正在处理，请稍候…' : '导出完整备份（含照片）'}</strong><p>建议定期保存到加密磁盘或学校允许的安全位置</p></div><ChevronRight size={18} /></button><button disabled={desktopBackupBusy} onClick={() => void importDesktopBackup()}><span className="data-action-icon purple"><ArrowUpFromLine size={21} /></span><div><strong>从完整备份恢复</strong><p>自动保留当前数据回滚副本，再恢复资料和照片</p></div><ChevronRight size={18} /></button><button onClick={() => void desktop.openDataDirectory()}><span className="data-action-icon orange"><HardDrive size={21} /></span><div><strong>打开缓存数据目录</strong><p>{persistence.dataDirectory || '本地 data 文件夹'}</p></div><ChevronRight size={18} /></button></div></section>}<section className="panel"><div className="panel-heading"><div><h3>数据备份与恢复</h3><p>导出学生、风险、谈话、待办和审计数据</p></div><HardDrive size={20} /></div><div className="storage-summary"><div className="storage-icon"><Database size={28} /></div><div><strong>本地演示数据</strong><p>{state.students.length}名学生 · {state.risks.length}条风险 · {state.talks.length}条谈话 · {state.todos.length}项待办</p><small>当前数据约 {(new Blob([JSON.stringify(state)]).size / 1024).toFixed(1)} KB；照片文件保存在 data/photos，审计日志保存在 data/audit.jsonl。</small></div><Badge tone="green">运行正常</Badge></div><div className="data-action-list"><button onClick={() => setBackupOpen(true)}><span className="data-action-icon blue"><ArrowDownToLine size={21} /></span><div><strong>导出完整数据备份</strong><p>生成JSON备份文件，包含全部业务数据和导入批次</p></div><ChevronRight size={18} /></button><button onClick={() => fileInput.current?.click()}><span className="data-action-icon purple"><ArrowUpFromLine size={21} /></span><div><strong>从备份恢复数据</strong><p>覆盖当前本地文件中的业务数据，建议先导出备份</p></div><ChevronRight size={18} /></button><button onClick={() => { void removePreferenceFromFile(preferenceKeys.preferences).then(() => removePreferenceFromFile(preferenceKeys.sensitiveMasked)).then(() => removePreferenceFromFile(legacyPreferenceKeys.preferences)).then(() => removePreferenceFromFile(legacyPreferenceKeys.sensitiveMasked)).then(() => { setPrefs({ weekly: true, risk: true, photo: true, compact: false }); setSensitiveMasked(true); window.dispatchEvent(new Event('campuscue-preferences-changed')); onNotify('使用偏好与脱敏设置已恢复默认并保存到文件。'); }).catch(() => onNotify('默认偏好恢复失败，请重试。', 'error')); }}><span className="data-action-icon orange"><RefreshCcw size={21} /></span><div><strong>恢复默认使用偏好</strong><p>不影响学生、风险、谈话、待办和照片数据</p></div><ChevronRight size={18} /></button><button className="danger-action" onClick={() => setResetOpen(true)}><span className="data-action-icon red"><Trash2 size={21} /></span><div><strong>重置全部演示数据</strong><p>清空当前文件中的业务数据并恢复24名虚构学生示例</p></div><ChevronRight size={18} /></button></div><input hidden ref={fileInput} type="file" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readBackup(file); event.target.value = ''; }} /></section><div className="security-callout"><ShieldCheck size={18} /><p>JSON备份和缓存数据文件夹可能包含敏感字段，请按学校要求加密存储、限制访问并及时清理。JSON备份不含照片文件，完整备份请复制整个缓存数据文件夹。</p></div></>}
      {tab === '审计日志' && <section className="panel"><div className="panel-heading"><div><h3>操作审计日志</h3><p>记录关键业务操作与数据变更</p></div><Button size="small" icon={<ArrowDownToLine size={15} />} onClick={exportAudit}>导出日志</Button></div><div className="audit-toolbar"><div className="filter-search"><Search size={16} /><input value={auditQuery} onChange={(event) => setAuditQuery(event.target.value)} placeholder="搜索操作、对象或详情" /></div><select value={auditAction} onChange={(event) => setAuditAction(event.target.value)}><option>全部操作</option>{Array.from(new Set(audit.map((item) => item.action))).map((action) => <option key={action}>{action}</option>)}</select><Badge tone="neutral">{filteredAudit.length}条记录</Badge></div><div className="audit-table"><div className="audit-head"><span>时间</span><span>操作</span><span>对象与详情</span><span>操作人</span></div>{filteredAudit.map((item) => <div className="audit-row" key={item.id}><span>{item.createdAt.replace('T', ' ').slice(0, 16)}</span><span><Badge tone="blue">{item.action}</Badge></span><div><strong>{item.target}</strong><p>{item.detail}</p></div><span>{item.actor}</span></div>)}{!filteredAudit.length && <div className="inline-empty-note"><Info size={16} />没有匹配的审计记录。</div>}</div><p className="audit-footnote">操作日志持续追加到 data/audit.jsonl，不设500条上限；正式部署仍应由后端不可篡改日志系统集中保存。</p></section>}
      {tab === '关于' && <AboutPanel dataDirectory={persistence.dataDirectory} onOpenDataSettings={() => setTab('数据与备份')} onNotify={onNotify} />}
      </div></div>
    <CounselorProfileEditor open={profileEditOpen} onClose={() => setProfileEditOpen(false)} />
    {resetOpen && <ConfirmDialog title="确认重置全部演示数据？" description="此操作将清除本地文件中的学生、风险、谈话、待办和审计数据，并恢复初始虚构示例。该操作不可撤销，建议先导出备份。" confirmText="确认重置" danger onConfirm={() => void resetDemo()} onClose={() => setResetOpen(false)} />}
    {backupOpen && <Modal title="导出数据备份" subtitle="请将备份文件保存到学校允许的安全位置" onClose={() => setBackupOpen(false)} width="small" footer={<><Button onClick={() => setBackupOpen(false)}>取消</Button><Button variant="primary" icon={<ArrowDownToLine size={16} />} onClick={exportBackup}>导出JSON备份</Button></>}><div className="backup-warning"><AlertTriangle size={21} /><p>备份包含身份证号、联系方式和家庭地址等敏感字段，请勿通过个人网盘或公共聊天工具传输。</p></div><div className="backup-contents"><strong>备份内容包括</strong><span>学生信息与{FIELD_KEYS.length}个导入字段（含选填班级职务）</span><span>风险、谈话、待办及处理记录</span><span>导入批次、撤销快照和审计日志</span><span>不含上传照片文件；照片请一并复制 data/photos 文件夹</span></div></Modal>}
    {pendingBackup && <Modal title="确认恢复备份？" subtitle={`${pendingBackup.students.length}名学生 · ${pendingBackup.risks.length}条风险 · ${pendingBackup.todos.length}项待办`} onClose={() => setPendingBackup(null)} width="small" footer={<><Button onClick={() => setPendingBackup(null)}>取消</Button><Button variant="primary" icon={<ArrowUpFromLine size={16} />} onClick={() => { restoreBackup(pendingBackup); setPendingBackup(null); }}>确认覆盖并恢复</Button></>}><div className="backup-warning"><AlertTriangle size={21} /><p>恢复后将覆盖本地文件中的当前业务数据。已上传照片不会被JSON备份覆盖；如需恢复照片，请重新上传或使用完整 data 文件夹备份。</p></div></Modal>}
  </div>;
}
