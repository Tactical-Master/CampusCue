import { useRef, useState } from 'react';
import JSZip from 'jszip';
import { AlertCircle, Archive, Camera, CheckCircle2, Download, FileArchive, ImagePlus, Info, LoaderCircle, RefreshCw, Search, ShieldCheck, Trash2, UploadCloud, X } from 'lucide-react';
import { downloadBlob, downloadCsv } from '../lib/importEngine';
import { processPhotoArchive, processPhotoFiles, type PhotoCandidate } from '../lib/photoEngine';
import { useWorkbench } from '../store/WorkbenchContext';
import type { PageKey } from '../types';
import { Avatar, Badge, Button, ConfirmDialog, InfoRow, Modal, PageHeader } from '../components/ui';

export default function PhotoManager({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const { state, photoFor, uploadPhotos, removePhoto, notify } = useWorkbench();
  const inputRef = useRef<HTMLInputElement>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const [classFilter, setClassFilter] = useState('全部班级');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('全部状态');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [candidates, setCandidates] = useState<PhotoCandidate[]>([]);
  const [processing, setProcessing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<PhotoCandidate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const classStudents = state.students.filter((student) => classFilter === '全部班级' || student.班级 === classFilter);
  const uploadedCount = classStudents.filter((student) => student.photoUpdatedAt).length;
  const missingCount = classStudents.filter((student) => !photoFor(student)).length;
  const filtered = classStudents.filter((student) => `${student.姓名}${student.学号}`.toLowerCase().includes(query.toLowerCase()) && (statusFilter === '全部状态' || (statusFilter === '照片齐全' ? !!photoFor(student) : !photoFor(student))));
  const validCandidates = candidates.filter((candidate) => !candidate.issue);
  const invalidCandidates = candidates.filter((candidate) => candidate.issue);

  const clearCandidates = () => { candidates.forEach((candidate) => candidate.previewUrl && URL.revokeObjectURL(candidate.previewUrl)); setCandidates([]); setPreview(null); };
  const addCandidates = (next: PhotoCandidate[]) => {
    candidates.forEach((candidate) => candidate.previewUrl && URL.revokeObjectURL(candidate.previewUrl));
    setCandidates(next.map((candidate) => ({ ...candidate, previewUrl: URL.createObjectURL(candidate.blob) })));
  };
  const processFiles = async (files: File[]) => {
    if (!files.length) return;
    setProcessing(true);
    try { addCandidates(await processPhotoFiles(files, state.students, replaceExisting)); }
    catch { notify('照片处理失败，请检查文件格式。', 'error'); }
    finally { setProcessing(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  const processZip = async (file?: File) => {
    if (!file) return;
    setProcessing(true);
    try { addCandidates(await processPhotoArchive(file, state.students, replaceExisting)); }
    catch (error) { notify(error instanceof Error ? error.message : '压缩包读取失败。', 'error'); }
    finally { setProcessing(false); }
  };
  const commitUpload = async () => {
    if (!validCandidates.length) return;
    setProcessing(true);
    try { await uploadPhotos(validCandidates); clearCandidates(); setConfirmOpen(false); }
    catch { notify('照片保存失败，请重试。', 'error'); }
    finally { setProcessing(false); }
  };
  const replaceSingle = async (file?: File) => {
    if (!file || !replaceTarget) return;
    setProcessing(true);
    try {
      const result = await processPhotoFiles([file], state.students, true);
      const candidate = result[0];
      if (candidate.issue) { notify(candidate.issue, 'error'); return; }
      if (candidate.studentNo !== replaceTarget) { notify('文件名识别出的学生与当前学生不一致，请核对照片。', 'error'); return; }
      await uploadPhotos([candidate]); setReplaceTarget(null);
    } finally { setProcessing(false); if (singleInputRef.current) singleInputRef.current.value = ''; }
  };
  const downloadExample = async () => {
    const zip = new JSZip();
    for (const student of state.students.slice(0, 2)) {
      const response = await fetch(student.photoUrl);
      zip.file(`${student.学号}.jpg`, await response.blob());
    }
    zip.file('照片命名说明.txt', '支持三种命名方式：\n1. 学号：TEST-001.jpg\n2. 姓名：测试学生01.jpg（重名时请改用学号或身份证号）\n3. 身份证号：学生身份证号.jpg\n也支持“学号_姓名.jpg”“姓名-定稿.jpg”等包含独立标识的文件名。\n一张学生照片对应一名学生，系统会自动匹配并在保存前展示结果。');
    downloadBlob(await zip.generateAsync({ type: 'blob' }), '学生照片命名示例.zip');
    notify('照片命名示例已下载。');
  };

  const visibleStats = { total: classStudents.length, uploaded: uploadedCount, missing: missingCount };
  const deleteStudent = deleteTarget ? state.students.find((student) => student.学号 === deleteTarget) : undefined;

  return <div>
    <PageHeader eyebrow="PHOTO MANAGEMENT" title="照片批量维护" description="按学号、姓名或身份证号自动匹配学生照片，异常照片进入待处理清单，不直接覆盖已有数据。" actions={<><Button icon={<Download size={16} />} onClick={downloadExample}>下载命名示例</Button><Button variant="primary" icon={<ImagePlus size={17} />} onClick={() => inputRef.current?.click()}>选择照片上传</Button></>} />
    <div className="photo-manager-stats"><div><span className="stat-icon blue"><Camera size={21} /></span><div><span>当前范围</span><strong>{visibleStats.total}<small>人</small></strong></div></div><div><span className="stat-icon green"><CheckCircle2 size={21} /></span><div><span>照片齐全</span><strong>{visibleStats.total - visibleStats.missing}<small>人</small></strong></div></div><div><span className="stat-icon orange"><AlertCircle size={21} /></span><div><span>照片待补</span><strong>{visibleStats.missing}<small>人</small></strong></div></div><div><span className="stat-icon purple"><ShieldCheck size={21} /></span><div><span>本次已上传</span><strong>{visibleStats.uploaded}<small>人</small></strong></div></div></div>
    <div className="photo-manager-grid"><section className="panel photo-upload-panel"><div className="panel-header"><div><h2>批量上传</h2><p>支持多张照片或ZIP压缩包，文件名可使用学号、姓名、身份证号</p></div><Badge tone="blue">自动匹配</Badge></div><div className={`upload-zone compact ${dragActive ? 'drag-active' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={() => setDragActive(false)} onDrop={(event) => { event.preventDefault(); setDragActive(false); const files = Array.from(event.dataTransfer.files); if (files[0]?.name.toLowerCase().endsWith('.zip')) processZip(files[0]); else processFiles(files.filter((file) => /\.(jpe?g|png)$/i.test(file.name))); }}><div className="upload-cloud">{processing ? <LoaderCircle className="spin" size={30} /> : <UploadCloud size={30} />}</div><h3>{processing ? '正在解析与匹配…' : '拖拽照片或ZIP压缩包到这里'}</h3><p>文件名使用学号、姓名或身份证号，例如 张明.jpg</p><div className="upload-buttons"><Button icon={<ImagePlus size={16} />} onClick={() => inputRef.current?.click()}>选择多张照片</Button><Button icon={<FileArchive size={16} />} onClick={() => { const input = document.createElement('input'); input.type = 'file'; input.accept = '.zip'; input.onchange = () => processZip(input.files?.[0]); input.click(); }}>选择ZIP</Button></div><input ref={inputRef} type="file" accept="image/jpeg,image/png" multiple hidden onChange={(event) => processFiles(Array.from(event.target.files ?? []))} /><span className="upload-limit">JPG / JPEG / PNG · 单张≤5MB · ZIP≤100MB</span></div><label className="replace-checkbox"><input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} /><div><strong>允许替换已有上传照片</strong><p>默认不覆盖；替换操作需在预览后再次确认。</p></div></label><div className="photo-rules"><h3>匹配规则</h3><ol><li>支持“学号.jpg”“姓名.jpg”“身份证号.jpg”，也支持“学号_姓名.jpg”等包含独立标识的文件名。</li><li>姓名重名、文件名同时指向不同学生时进入异常清单，请改用唯一标识。</li><li>同一学生出现多张照片、无法匹配、格式不支持或照片损坏时不会入库。</li><li>照片仅存储于当前浏览器演示环境，正式版接入受控文件服务。</li></ol></div></section>
      <section className="panel candidate-panel"><div className="panel-header"><div><h2>匹配预览</h2><p>确认学生身份与照片无误后再保存</p></div>{candidates.length > 0 && <button className="text-button" onClick={clearCandidates}><X size={14} />清空</button>}</div>{!candidates.length ? <div className="candidate-empty"><span><Archive size={34} /></span><h3>尚未选择照片</h3><p>上传后将在这里展示匹配结果、异常原因和预览。</p><Button icon={<Download size={16} />} onClick={downloadExample}>下载示例试试</Button></div> : <><div className="candidate-summary"><span className="text-green"><CheckCircle2 size={16} />可保存 {validCandidates.length} 张</span><span className={invalidCandidates.length ? 'text-danger' : ''}><AlertCircle size={16} />异常 {invalidCandidates.length} 张</span></div><div className="candidate-list">{candidates.map((candidate, index) => {
          const student = state.students.find((item) => item.学号 === candidate.studentNo);
          return <article key={`${candidate.fileName}-${index}`} className={candidate.issue ? 'candidate-invalid' : ''}><button className="candidate-photo" onClick={() => setPreview(candidate)}><img src={candidate.previewUrl} alt={candidate.fileName} /></button><div className="candidate-copy"><strong>{student?.姓名 ?? '未匹配学生'}</strong><span className="mono">{candidate.studentNo || '未识别学生'}{candidate.matchType ? ` · ${candidate.matchType}匹配` : ''}</span><small>{candidate.fileName}</small>{candidate.issue && <p><AlertCircle size={13} />{candidate.issue}</p>}</div><Badge tone={candidate.issue ? 'red' : 'green'}>{candidate.issue ? '异常' : '可保存'}</Badge></article>;
        })}</div><div className="candidate-footer"><span><Info size={15} />异常照片不会写入，保存前可重新选择。</span><Button variant="primary" disabled={!validCandidates.length || processing} onClick={() => setConfirmOpen(true)}>确认保存{validCandidates.length}张照片</Button></div></>}</section></div>
    <section className="panel photo-list-panel"><div className="panel-header"><div><h2>学生照片台账</h2><p>查看上传状态、单张替换和缺失名单</p></div><Button size="small" icon={<Download size={15} />} onClick={() => { const missing = classStudents.filter((student) => !photoFor(student)); downloadCsv('照片缺失名单.csv', [['姓名', '学号', '性别', '班级', '宿舍'], ...missing.map((student) => [student.姓名, student.学号, student.性别, student.班级, student.宿舍])]); notify(`已导出${missing.length}条缺失记录。`); }}>导出缺失名单</Button></div><div className="filter-toolbar"><select value={classFilter} onChange={(event) => setClassFilter(event.target.value)}><option>全部班级</option>{state.classes.map((item) => <option key={item.id}>{item.name}</option>)}</select><div className="filter-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索姓名或学号" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>全部状态</option><option>照片齐全</option><option>照片待补</option></select><div className="toolbar-spacer" /><Button size="small" icon={<RefreshCw size={15} />} onClick={() => { setQuery(''); setClassFilter('全部班级'); setStatusFilter('全部状态'); }}>重置</Button></div><div className="table-scroll"><table className="data-table"><thead><tr><th>学生</th><th>学号</th><th>班级</th><th>照片状态</th><th>上传时间</th><th>操作</th></tr></thead><tbody>{filtered.slice(0, 50).map((student) => <tr key={student.学号}><td><button className="student-cell" onClick={() => onNavigate('students')}><Avatar src={photoFor(student)} name={student.姓名} size="small" /><strong>{student.姓名}</strong></button></td><td className="mono">{student.学号}</td><td>{student.班级}</td><td><Badge tone={photoFor(student) ? 'green' : 'orange'} dot>{photoFor(student) ? '照片齐全' : '照片待补'}</Badge></td><td>{student.photoUpdatedAt ? new Date(student.photoUpdatedAt).toLocaleString('zh-CN') : '演示头像'}</td><td><div className="row-actions"><button onClick={() => { setReplaceTarget(student.学号); singleInputRef.current?.click(); }}><Camera size={14} />{student.photoUpdatedAt ? '替换' : '上传'}</button>{student.photoUpdatedAt && <button className="text-danger" onClick={() => setDeleteTarget(student.学号)}><Trash2 size={14} />删除</button>}</div></td></tr>)}</tbody></table></div><div className="table-pagination"><span>共 {filtered.length} 条记录，当前显示前{Math.min(50, filtered.length)}条</span><Badge tone="neutral">访问受班级权限控制</Badge></div></section>
    <input ref={singleInputRef} type="file" accept="image/jpeg,image/png" hidden onChange={(event) => replaceSingle(event.target.files?.[0])} />
    {preview && <Modal title="照片匹配预览" subtitle={preview.fileName} onClose={() => setPreview(null)} width="small"><div className="photo-preview-large"><img src={preview.previewUrl} alt={preview.fileName} /></div><div className="preview-detail"><InfoRow label="匹配学号">{preview.studentNo || '未识别'}</InfoRow>{preview.matchType && <InfoRow label="匹配方式">{preview.matchType}</InfoRow>}<InfoRow label="文件大小">{`${(preview.size / 1024).toFixed(1)} KB`}</InfoRow>{preview.issue && <div className="validation-callout error"><AlertCircle size={17} /><p>{preview.issue}</p></div>}</div></Modal>}
    {confirmOpen && <ConfirmDialog title="确认保存照片" description={`将按匹配结果保存${validCandidates.length}张照片。${replaceExisting ? '本次允许覆盖已有上传照片。' : '已有上传照片不会被覆盖。'}保存后将记录操作者、时间和匹配结果。`} confirmText="确认保存" onClose={() => setConfirmOpen(false)} onConfirm={commitUpload} />}
    {deleteStudent && <ConfirmDialog title="删除学生照片" description={`确认删除${deleteStudent.姓名}（${deleteStudent.学号}）的上传照片吗？该操作将记录审计日志。`} confirmText="确认删除" danger onClose={() => setDeleteTarget(null)} onConfirm={() => removePhoto(deleteStudent.学号)} />}
  </div>;
}
