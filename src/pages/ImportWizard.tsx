import { useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, CalendarDays, Check, CheckCircle2, CircleAlert, Download, FileCheck2, FileSpreadsheet, FileUp, History, Info, LoaderCircle, RefreshCw, RotateCcw, School, ShieldCheck, UploadCloud } from 'lucide-react';
import { FIELD_DEFINITIONS, FIELD_KEYS } from '../data';
import { autoMapHeaders, downloadImportErrors, downloadImportResult, downloadImportTemplate, findNewClassDrafts, hashFile, parseSpreadsheetFile, validateImport, type HeaderMapping, type ImportRecord } from '../lib/importEngine';
import { useWorkbench } from '../store/WorkbenchContext';
import type { FieldKey, ImportBatch, ImportMode, ValidationIssue } from '../types';
import { Badge, Button, ConfirmDialog, EmptyState, Modal, PageHeader, Steps } from '../components/ui';

const steps = ['上传文件', '字段映射', '数据校验', '确认导入', '导入完成'];
const modes: { value: ImportMode; title: string; description: string }[] = [
  { value: '仅新增', title: '仅新增', description: '已存在学号自动跳过，适合首次建立名册' },
  { value: '更新已有', title: '更新已有', description: '仅更新系统中已存在的学生' },
  { value: '新增并更新', title: '新增并更新', description: '新学生新增，已有学生按策略更新' },
  { value: '仅校验不导入', title: '仅校验不导入', description: '只生成校验报告，不写入学生数据' },
];

export default function ImportWizard({ onNavigate }: { onNavigate: (page: 'students' | 'photos') => void }) {
  const { state, importStudents, undoBatch, notify } = useWorkbench();
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [fileHash, setFileHash] = useState('');
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<HeaderMapping>({});
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [mode, setMode] = useState<ImportMode>('新增并更新');
  const [overwrite, setOverwrite] = useState(false);
  const [autoCreateClasses, setAutoCreateClasses] = useState(true);
  const [acceptConflicts, setAcceptConflicts] = useState(false);
  const [duplicateOverride, setDuplicateOverride] = useState(false);
  const [issueFilter, setIssueFilter] = useState<'全部' | '错误' | '冲突'>('全部');
  const [editingIssue, setEditingIssue] = useState<ValidationIssue | null>(null);
  const [editValue, setEditValue] = useState('');
  const [processing, setProcessing] = useState(false);
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [undoTarget, setUndoTarget] = useState<ImportBatch | null>(null);

  const validation = useMemo(() => rows.length ? validateImport(rows, mapping, mode, state.students, state.classes, autoCreateClasses) : { records: [], issues: [] }, [rows, mapping, mode, state.students, state.classes, autoCreateClasses]);
  const newClassDrafts = useMemo(() => findNewClassDrafts(validation.records, state.classes, state.currentUser.name), [validation.records, state.classes, state.currentUser.name]);
  const errors = validation.issues.filter((issue) => issue.severity === '错误');
  const conflicts = validation.issues.filter((issue) => issue.severity === '冲突');
  const errorRows = new Set(errors.map((issue) => issue.row).filter((row) => row > 1));
  const conflictRows = new Set(conflicts.map((issue) => issue.row).filter((row) => row > 1));
  const matchedFields = FIELD_KEYS.filter((key) => mapping[key] != null).length;
  const requiredMapped = FIELD_DEFINITIONS.filter((field) => field.required).every((field) => mapping[field.key] != null);
  const existingCount = validation.records.filter((record) => state.students.some((student) => student.学号 === record.学号)).length;
  const newCount = validation.records.length - existingCount;
  const filteredIssues = validation.issues.filter((issue) => issueFilter === '全部' || issue.severity === issueFilter);
  const duplicateBatch = fileHash ? state.batches.find((item) => item.fileHash === fileHash && item.status === '已完成') : undefined;

  const loadFile = async (selected?: File) => {
    if (!selected) return;
    setProcessing(true);
    try {
      const parsed = await parseSpreadsheetFile(selected);
      if (parsed.length < 2) throw new Error('文件中只有表头，没有可导入的数据行。');
      if (parsed.length > 5001) throw new Error('单次导入不能超过5000行，请拆分文件。');
      const nextRows = parsed.slice(0, 5001);
      const headers = nextRows[0];
      const nextMapping = autoMapHeaders(headers);
      const nextValidation = validateImport(nextRows, nextMapping, mode, state.students, state.classes, autoCreateClasses);
      setFile(selected); setFileHash(await hashFile(selected)); setRows(nextRows); setMapping(nextMapping); setRecords(nextValidation.records); setDuplicateOverride(false);
      setStep(nextValidation.issues.length ? 2 : 3); setBatch(null);
      notify(`已读取${nextRows.length - 1}行数据，自动匹配${FIELD_KEYS.filter((key) => nextMapping[key] != null).length}个字段。`, 'info');
    } catch (error) { notify(error instanceof Error ? error.message : '文件读取失败，请检查文件格式。', 'error'); }
    finally { setProcessing(false); if (inputRef.current) inputRef.current.value = ''; }
  };

  const revalidate = () => {
    const result = validateImport(rows, mapping, mode, state.students, state.classes, autoCreateClasses);
    setRecords(result.records); setAcceptConflicts(false); setEditingIssue(null);
    notify(result.issues.length ? `校验完成，发现${result.issues.length}项需要处理。` : '校验通过，所有数据均符合导入规则。', result.issues.length ? 'info' : 'success');
  };

  const saveIssueEdit = () => {
    if (!editingIssue) return;
    const next = records.map((record, index) => index === editingIssue.row - 2 ? { ...record, [editingIssue.field]: editValue } : record);
    setRecords(next);
    const updatedRows = rows.map((row, rowIndex) => {
      if (rowIndex === 0) return row;
      const record = next[rowIndex - 1];
      const column = mapping[editingIssue.field];
      return column == null ? row : row.map((cell, cellIndex) => cellIndex === column ? record[editingIssue.field] : cell);
    });
    setRows(updatedRows); setEditingIssue(null);
    const result = validateImport(updatedRows, mapping, mode, state.students, state.classes, autoCreateClasses);
    setRecords(result.records);
    notify('修改已保存并重新校验。');
  };

  const runImport = async () => {
    if (duplicateBatch && !duplicateOverride) { notify('该文件已有成功导入批次，请确认重复提交。', 'error'); return; }
    if (errors.length || (conflicts.length && !acceptConflicts)) return;
    setProcessing(true);
    await new Promise((resolve) => setTimeout(resolve, 650));
    try {
      if (mode === '仅校验不导入') {
        const preview = importStudents(records, mode, file?.name ?? '学生信息.csv', fileHash, overwrite, autoCreateClasses);
        setBatch(preview); setStep(5); notify('校验完成，未写入任何学生数据。');
      } else {
        const created = importStudents(records, mode, file?.name ?? '学生信息.csv', fileHash, overwrite, autoCreateClasses);
        setBatch(created); setStep(5); notify(`导入完成：成功${created.success}行，忽略${created.ignored}行${created.createdClasses?.length ? `，自动创建${created.createdClasses.length}个班级` : ''}。`);
      }
    } catch { notify('导入失败，已保留当前文件与校验结果，可重试。', 'error'); }
    finally { setProcessing(false); }
  };

  const reset = () => { setStep(1); setFile(null); setFileHash(''); setRows([]); setMapping({}); setRecords([]); setBatch(null); setAcceptConflicts(false); setDuplicateOverride(false); setAutoCreateClasses(true); };

  return <div>
    <PageHeader eyebrow="DATA IMPORT" title="学生信息一键导入" description="通过标准模板与可视化向导，一次完成字段映射、数据校验和批量入库。" actions={<><Button icon={<Download size={16} />} onClick={() => downloadImportTemplate()}>下载标准模板</Button><Button icon={<History size={16} />} onClick={() => document.getElementById('import-history')?.scrollIntoView({ behavior: 'smooth' })}>导入记录</Button></>} />
    <div className="import-info-strip"><span><ShieldCheck size={17} />{FIELD_KEYS.length}个标准字段</span><span><FileCheck2 size={17} />先校验后写入</span><span><RefreshCw size={17} />学号幂等去重</span><span><CalendarDays size={17} />出生日期以有效身份证为准</span><span><School size={17} />自动创建缺失班级</span><span><RotateCcw size={17} />支持批次撤销</span><span className="import-limit">单次≤5000行 / 20MB</span></div>
    <section className="panel import-wizard"><Steps steps={steps} current={step} />
      {step === 1 && <div className="wizard-step upload-step"><div className={`upload-zone ${dragActive ? 'drag-active' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={() => setDragActive(false)} onDrop={(event) => { event.preventDefault(); setDragActive(false); loadFile(event.dataTransfer.files[0]); }}><div className="upload-cloud"><UploadCloud size={34} /></div><h2>{processing ? '正在读取文件…' : '拖拽 Excel / CSV 文件到这里'}</h2><p>或点击下方按钮选择文件，系统将自动识别表头与字段</p><Button variant="primary" icon={<FileUp size={17} />} disabled={processing} onClick={() => inputRef.current?.click()}>选择导入文件</Button><input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(event) => loadFile(event.target.files?.[0])} /><div className="upload-formats"><Badge>.XLSX</Badge><Badge>.XLS</Badge><Badge>.CSV</Badge><span>文件不超过20MB，数据不超过5000行</span></div></div><div className="upload-bottom-grid"><div className="template-card"><span className="template-icon"><FileSpreadsheet size={25} /></span><div><h3>还没有标准模板？</h3><p>模板包含{FIELD_KEYS.length}个字段（含选填“班级职务”）、填写说明和虚构示例，不含真实学生隐私信息。</p></div><Button icon={<Download size={16} />} onClick={() => downloadImportTemplate()}>下载模板</Button></div><div className="mode-card"><h3>选择导入模式</h3><div className="mode-options">{modes.map((item) => <label className={mode === item.value ? 'selected' : ''} key={item.value}><input type="radio" name="mode" checked={mode === item.value} onChange={() => setMode(item.value)} /><div><strong>{item.title}</strong><span>{item.description}</span></div></label>)}</div></div></div></div>}

      {step === 2 && <div className="wizard-step mapping-step"><div className="file-summary"><span className="file-type-icon"><FileSpreadsheet size={25} /></span><div><strong>{file?.name}</strong><span>{rows.length - 1}行数据 · {((file?.size ?? 0) / 1024).toFixed(1)}KB · 第1个工作表</span></div><Badge tone={matchedFields >= FIELD_KEYS.length ? 'green' : 'orange'}>{matchedFields}/{FIELD_KEYS.length} 已匹配</Badge><button className="text-button" onClick={reset}>重新上传</button></div>{!requiredMapped && <div className="validation-callout error"><AlertCircle size={18} /><p>仍有必填字段未映射：{FIELD_DEFINITIONS.filter((field) => field.required && mapping[field.key] == null).map((field) => field.key).join('、')}。</p></div>}<div className="mapping-table-wrap"><table className="mapping-table"><thead><tr><th>文件列</th><th>系统字段</th><th>必填</th><th>识别结果</th></tr></thead><tbody>{rows[0]?.map((header, columnIndex) => {
        const matchedKey = FIELD_KEYS.find((key) => mapping[key] === columnIndex);
        const definition = FIELD_DEFINITIONS.find((field) => field.key === matchedKey);
        return <tr key={columnIndex}><td><span className="column-letter">{String.fromCharCode(65 + columnIndex)}</span>{header || '（空表头）'}</td><td><select value={matchedKey ?? ''} onChange={(event) => { const next = { ...mapping }; FIELD_KEYS.forEach((key) => { if (next[key] === columnIndex) delete next[key]; }); if (event.target.value) next[event.target.value as FieldKey] = columnIndex; setMapping(next); }}><option value="">不导入此列</option>{FIELD_KEYS.map((key) => <option key={key} value={key}>{key}</option>)}</select></td><td>{definition?.required ? <Badge tone="red">必填</Badge> : <span className="muted">选填</span>}</td><td>{matchedKey ? <span className="mapping-success"><CheckCircle2 size={15} />已匹配</span> : <span className="mapping-warning"><CircleAlert size={15} />待确认</span>}</td></tr>;
      })}</tbody></table></div><div className="wizard-footer"><span><Info size={16} />系统已自动识别同名及常用别名字段；选填字段不因格式被阻断，有效身份证中的出生日期仍会覆盖表格填写值；班级职务将与班委身份同步。</span><div><Button onClick={reset}>上一步</Button><Button variant="primary" disabled={!requiredMapped} onClick={() => { const result = validateImport(rows, mapping, mode, state.students, state.classes, autoCreateClasses); setRecords(result.records); setStep(3); }}>下一步：数据校验<ArrowRight size={16} /></Button></div></div></div>}

      {step === 3 && <div className="wizard-step validation-step">{newClassDrafts.length > 0 && <div className="new-class-preview"><div className="new-class-preview-title"><School size={19} /><div><strong>检测到 {newClassDrafts.length} 个新班级</strong><p>班级名称将按去除首尾及连续空格后的格式保存，并可从导入行中识别年级和专业。</p></div><label className="inline-checkbox"><input type="checkbox" checked={autoCreateClasses} onChange={(event) => setAutoCreateClasses(event.target.checked)} />导入时自动创建</label></div><div className="new-class-chips">{newClassDrafts.map((draft) => <span key={draft.name}><strong>{draft.name}</strong><small>{draft.grade} · {draft.major}</small></span>)}</div></div>}<div className="validation-overview"><div className="validation-stat valid"><CheckCircle2 size={22} /><div><span>有效数据</span><strong>{Math.max(0, records.length - errorRows.size)}<small>行</small></strong></div></div><div className="validation-stat invalid"><AlertCircle size={22} /><div><span>错误数据</span><strong>{errorRows.size}<small>行</small></strong></div></div><div className="validation-stat conflict"><CircleAlert size={22} /><div><span>待确认冲突</span><strong>{conflicts.length}<small>项 / {conflictRows.size}行</small></strong></div></div><div className="validation-stat total"><FileSpreadsheet size={22} /><div><span>总数据行</span><strong>{records.length}<small>行</small></strong></div></div></div>{validation.issues.length > 0 ? <><div className="issue-toolbar"><div className="issue-tabs"><button className={issueFilter === '全部' ? 'active' : ''} onClick={() => setIssueFilter('全部')}>全部 {validation.issues.length}</button><button className={issueFilter === '错误' ? 'active' : ''} onClick={() => setIssueFilter('错误')}>错误 {errors.length}</button><button className={issueFilter === '冲突' ? 'active' : ''} onClick={() => setIssueFilter('冲突')}>冲突 {conflicts.length}</button></div><Button size="small" icon={<Download size={15} />} onClick={() => downloadImportErrors(validation.issues)}>下载异常清单</Button></div><div className="table-scroll issue-table-wrap"><table className="data-table issue-table"><thead><tr><th>行号</th><th>姓名 / 学号</th><th>字段</th><th>当前值</th><th>问题说明</th><th>操作</th></tr></thead><tbody>{filteredIssues.slice(0, 100).map((issue, index) => {
          const record = records[issue.row - 2];
          return <tr key={`${issue.row}-${issue.field}-${index}`}><td><span className="row-number">{issue.row}</span></td><td>{record ? <><strong>{record.姓名 || '未填写'}</strong><span className="table-secondary mono">{record.学号 || '未填写'}</span></> : '表头'}</td><td><Badge tone="blue">{issue.field}</Badge></td><td className="issue-current">{record?.[issue.field] || '—'}</td><td><span className={`issue-message ${issue.severity === '错误' ? 'error' : 'warning'}`}>{issue.message}</span></td><td>{issue.row > 1 && <button className="table-action" onClick={() => { setEditingIssue(issue); setEditValue(record?.[issue.field] ?? ''); }}>修正</button>}</td></tr>;
        })}</tbody></table></div><div className="issue-footnote"><Info size={15} />错误定位到Excel行号与字段；修正后将自动重新校验。</div></> : <div className="validation-success"><span><CheckCircle2 size={38} /></span><h2>数据校验通过</h2><p>{records.length}行数据均符合必填项、必填字段格式和唯一性规则；选填字段不因格式被阻断。</p><Button icon={<RefreshCw size={16} />} onClick={revalidate}>重新校验</Button></div>}<div className="wizard-footer"><span><ShieldCheck size={16} />预检通过前不会写入任何学生数据。</span><div><Button onClick={() => setStep(2)}>上一步</Button><Button variant="primary" disabled={errors.length > 0 || (conflicts.length > 0 && !acceptConflicts)} onClick={() => setStep(4)}>下一步：确认导入<ArrowRight size={16} /></Button></div></div>{conflicts.length > 0 && <label className="conflict-accept"><input type="checkbox" checked={acceptConflicts} onChange={(event) => setAcceptConflicts(event.target.checked)} /><span>我已核对{conflicts.length}项冲突，确认按当前导入模式跳过或更新相关记录。</span></label>}</div>}

      {step === 4 && <div className="wizard-step confirm-step"><div className="confirm-title"><span><FileCheck2 size={28} /></span><div><h2>确认导入差异</h2><p>请核对以下结果。确认后系统将分批写入，并生成可撤销的导入批次。</p></div></div>{duplicateBatch && <div className="validation-callout error"><AlertCircle size={18} /><div><p>该文件已于 {new Date(duplicateBatch.createdAt).toLocaleString('zh-CN')} 导入过（批次：{duplicateBatch.id}）。</p><label className="inline-checkbox"><input type="checkbox" checked={duplicateOverride} onChange={(event) => setDuplicateOverride(event.target.checked)} />确认重新提交，学号仍作为幂等键去重</label></div></div>}<div className="diff-summary"><div><span>新增学生</span><strong className="text-blue">{mode === '更新已有' ? 0 : newCount}<small>人</small></strong><p>{mode === '更新已有' ? '当前模式不新增' : '系统中不存在的学号'}</p></div><div><span>更新学生</span><strong className="text-orange">{mode === '仅新增' ? 0 : existingCount}<small>人</small></strong><p>{mode === '仅新增' ? '当前模式不更新' : '按字段策略更新已有学生'}</p></div><div><span>忽略 / 跳过</span><strong>{mode === '仅新增' ? existingCount : mode === '更新已有' ? newCount : conflicts.length}<small>行</small></strong><p>进入冲突或忽略清单</p></div><div><span>异常阻断</span><strong className={errors.length ? 'text-danger' : 'text-green'}>{errors.length}<small>行</small></strong><p>异常修正后方可导入</p></div></div><div className="confirm-options"><label><input type="checkbox" checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} disabled={mode === '仅新增' || mode === '仅校验不导入'} /><div><strong>允许覆盖已有非空字段</strong><p>默认仅补充空字段；勾选后，导入文件中的非空值将覆盖同字段的已有值。</p></div></label>{newClassDrafts.length > 0 && <label><input type="checkbox" checked={autoCreateClasses} onChange={(event) => setAutoCreateClasses(event.target.checked)} /><div><strong>自动创建缺失班级</strong><p>为实际写入的学生创建 {newClassDrafts.length} 个新班级；创建后可随时在班级管理中修改。</p></div></label>}<div className="confirm-file"><span>导入文件</span><strong>{file?.name}</strong><span>导入模式</span><Badge tone="blue">{mode}</Badge></div></div><div className="security-callout"><ShieldCheck size={18} /><p>身份证号、家庭住址、联系方式和社交账号将按敏感字段保护；是否脱敏可在右上角个人菜单中调整，并记录完整审计日志。</p></div><div className="wizard-footer"><Button onClick={() => setStep(3)}>上一步</Button><Button variant="primary" disabled={processing || errors.length > 0 || (conflicts.length > 0 && !acceptConflicts) || (!!duplicateBatch && !duplicateOverride) || (!!newClassDrafts.length && !autoCreateClasses)} icon={processing ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />} onClick={runImport}>{processing ? '正在分批写入…' : mode === '仅校验不导入' ? '完成校验' : '确认导入'}</Button></div></div>}

      {step === 5 && batch && <div className="wizard-step complete-step"><div className="complete-icon"><CheckCircle2 size={48} /></div><h2>{mode === '仅校验不导入' ? '校验完成，未写入数据' : '学生信息导入完成'}</h2><p>{mode === '仅校验不导入' ? '校验报告已生成，您可以下载异常清单或返回修改。' : '数据已按学号完成去重与入库，可通过批次记录撤销本次变更。'}</p><div className="batch-number"><span>导入批次号</span><strong>{batch.id}</strong><Badge tone="green">{batch.status}</Badge></div><div className="complete-stats"><div><span>总数据</span><strong>{batch.total}</strong></div><div><span>成功</span><strong className="text-green">{batch.success}</strong></div><div><span>忽略</span><strong>{batch.ignored}</strong></div><div><span>失败</span><strong className="text-danger">{batch.failed}</strong></div></div>{!!batch.createdClasses?.length && <div className="import-created-summary"><School size={17} /><span>已自动创建 {batch.createdClasses.length} 个班级：{batch.createdClasses.map((item) => item.name).join('、')}</span></div>}<div className="complete-actions"><Button icon={<Download size={16} />} onClick={() => downloadImportResult(batch, records)}>下载结果清单</Button><Button variant="primary" onClick={() => onNavigate('students')}>查看学生总览<ArrowRight size={16} /></Button></div><button className="text-button" onClick={reset}><RefreshCw size={15} />继续导入其他文件</button></div>}
    </section>

    <section className="panel import-history" id="import-history"><div className="panel-header"><div><h2>最近导入记录</h2><p>按时间倒序显示，支持按权限撤销已确认批次</p></div><Badge tone="neutral">{state.batches.length}个批次</Badge></div>{state.batches.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>批次号</th><th>文件</th><th>模式</th><th>导入时间</th><th>结果</th><th>状态</th><th>操作</th></tr></thead><tbody>{state.batches.slice(0, 10).map((item) => <tr key={item.id}><td className="mono">{item.id}</td><td><strong>{item.fileName}</strong><span className="table-secondary">{item.total}行数据</span></td><td><Badge tone="blue">{item.mode}</Badge></td><td>{new Date(item.createdAt).toLocaleString('zh-CN')}</td><td><span className="text-green">成功{item.success}</span> · 忽略{item.ignored}</td><td><Badge tone={item.status === '已完成' ? 'green' : 'neutral'}>{item.status}</Badge></td><td>{item.status === '已完成' && item.changes.length > 0 ? <button className="table-action" onClick={() => setUndoTarget(item)}><RotateCcw size={14} />撤销</button> : '—'}</td></tr>)}</tbody></table></div> : <EmptyState title="暂无导入记录" description="完成首次导入后，批次结果和撤销入口将显示在这里。" />}</section>

    {undoTarget && <ConfirmDialog title={`确认撤销批次 ${undoTarget.id}？`} description="仅恢复本次导入发生变更的字段；导入后产生的手动修改会保留。此操作不可撤销。" confirmText="确认撤销" danger onConfirm={() => { undoBatch(undoTarget.id); setUndoTarget(null); }} onClose={() => setUndoTarget(null)} />}
    {editingIssue && <Modal title="修正异常数据" subtitle={`Excel第${editingIssue.row}行 · ${editingIssue.field}`} onClose={() => setEditingIssue(null)} width="small" footer={<><Button onClick={() => setEditingIssue(null)}>取消</Button><Button variant="primary" onClick={saveIssueEdit}>保存并重新校验</Button></>}><div className="edit-issue-info"><CircleAlert size={18} /><p>{editingIssue.message}</p></div><label className="form-field">{editingIssue.field}<input autoFocus value={editValue} onChange={(event) => setEditValue(event.target.value)} /></label><small className="form-help">保存后将按原字段映射重新执行整表校验。</small></Modal>}
  </div>;
}
