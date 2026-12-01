import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import { FIELD_DEFINITIONS, FIELD_KEYS, blankStudent } from '../data';
import { buildClassDrafts, classNamesEqual, normalizeClassName, resolveClassName, type ClassDraft } from './classEngine';
import type { AppState, AuditLog, ClassInfo, FieldKey, ImportBatch, ImportMode, Student, ValidationIssue } from '../types';

export type HeaderMapping = Partial<Record<FieldKey, number>>;
export type ImportRecord = Record<FieldKey, string>;

const aliases: Record<FieldKey, string[]> = {
  序号: ['序号', '编号'], 姓名: ['姓名', '学生姓名', '名字'], 学号: ['学号', '学生学号', '学籍号'],
  考生号: ['考生号', '准考证号'], 性别: ['性别', '男女'], 班级: ['班级', '班级名称', '行政班'],
  宿舍: ['宿舍', '宿舍号', '寝室'], 出生年月: ['出生年月', '出生日期', '生日'],
  政治面貌: ['政治面貌', '政治面貌代码'], 专项: ['专项', '专项名称'], 民族: ['民族', '民族代码'],
  身份证号: ['身份证号', '身份证号码', '证件号码'], 专业: ['专业', '专业名称'],
  联系方式1: ['联系方式1', '联系方式', '联系电话', '手机号', '联系方式一'],
  联系方式2: ['联系方式2', '备用联系方式', '联系电话2', '联系方式二'],
  学生生源地: ['学生生源地', '生源地', '生源所在地'], 邮箱号: ['邮箱号', '邮箱', '电子邮件'],
  QQ号: ['qq号', 'qq'], 微信号: ['微信号', '微信'], 微博账号: ['微博账号', '微博'], 抖音账号: ['抖音账号', '抖音'],
  小红书账号: ['小红书账号', '小红书'], 家庭住址: ['家庭住址', '家庭地址', '住址'], 户口所在地: ['户口所在地', '户籍所在地', '户口'],
  班级职务: ['班级职务', '班委职务', '职务', '班委', '任职'],
};

export function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[\s_（）()【】[\]:：-]/g, '');
}

export function autoMapHeaders(headers: string[]): HeaderMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: HeaderMapping = {};
  FIELD_KEYS.forEach((key) => {
    const options = [key, ...aliases[key]].map(normalizeHeader);
    const index = normalized.findIndex((header) => options.includes(header));
    if (index >= 0) mapping[key] = index;
  });
  return mapping;
}

export function parseCsv(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (quoted) {
      if (char === '"' && content[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  row.push(cell.replace(/\r$/, ''));
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function cellToText(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  return String(value).trim();
}

export async function parseSpreadsheetFile(file: File): Promise<string[][]> {
  if (file.size > 20 * 1024 * 1024) throw new Error('文件超过20MB，请拆分后重新上传。');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'csv') {
    const rows = parseCsv(await file.text());
    return cleanRows(rows);
  }
  if (!['xlsx', 'xls'].includes(extension ?? '')) throw new Error('仅支持 .xlsx、.xls 和 .csv 文件。');
  const sheets = await readXlsxFile(file);
  return cleanRows(sheets[0].data.map((row) => row.map(cellToText)));
}

function cleanRows(rows: string[][]): string[][] {
  const firstContentRow = rows.findIndex((row) => row.some((cell) => cell.trim()));
  if (firstContentRow < 0) throw new Error('文件中没有可读取的数据。');
  return rows.slice(firstContentRow).filter((row) => row.some((cell) => cell.trim()));
}

export async function hashFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let first = 2166136261;
  let second = 2246822507;
  for (let index = 0; index < bytes.length; index += 1) {
    first ^= bytes[index]; first = Math.imul(first, 16777619);
    second ^= bytes[index]; second = Math.imul(second, 3266489917);
  }
  return `${(first >>> 0).toString(16)}${(second >>> 0).toString(16)}`;
}

function idChecksumValid(id: string): boolean {
  if (!/^\d{17}[\dXx]$/.test(id)) return false;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = '10X98765432';
  const sum = weights.reduce((total, weight, index) => total + Number(id[index]) * weight, 0);
  return codes[sum % 11] === id[17].toUpperCase();
}

function validDateParts(year: number, month: number, day = 1): boolean {
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeBirthDate(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  let match = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[T\s].*)?$/.exec(raw);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : undefined;
    if (validDateParts(year, month, day)) {
      const base = `${year}-${String(month).padStart(2, '0')}`;
      return day ? `${base}-${String(day).padStart(2, '0')}` : base;
    }
    return raw;
  }
  match = /^(\d{4})年(\d{1,2})月(?:(\d{1,2})日?)?$/.exec(raw);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : undefined;
    if (validDateParts(year, month, day)) {
      const base = `${year}-${String(month).padStart(2, '0')}`;
      return day ? `${base}-${String(day).padStart(2, '0')}` : base;
    }
    return raw;
  }
  if (/^\d{8}$/.test(raw)) {
    const year = Number(raw.slice(0, 4));
    const month = Number(raw.slice(4, 6));
    const day = Number(raw.slice(6, 8));
    return validDateParts(year, month, day) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw;
  }
  if (/^\d{5}$/.test(raw)) {
    const serial = Number(raw);
    const date = new Date(Date.UTC(1899, 11, 30 + serial));
    if (date.getUTCFullYear() >= 1900) {
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    }
  }
  return raw;
}

export function birthDateFromId(id: string): string {
  const normalized = id.trim().toUpperCase();
  if (!idChecksumValid(normalized)) return '';
  const value = `${normalized.slice(6, 10)}-${normalized.slice(10, 12)}-${normalized.slice(12, 14)}`;
  return normalizeBirthDate(value) === value ? value : '';
}

export function normalizeStudentBirthDate(record: ImportRecord): ImportRecord {
  const identity = record.身份证号.trim();
  return {
    ...record,
    身份证号: identity,
    出生年月: birthDateFromId(identity) || normalizeBirthDate(record.出生年月),
  };
}

export function validateStudentRecord(
  record: ImportRecord,
  row: number,
  classes: AppState['classes'],
  allowNewClasses = true,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  FIELD_DEFINITIONS.forEach((definition) => {
    const value = record[definition.key]?.trim() ?? '';
    if (definition.required && !value) issues.push({ row, field: definition.key, message: `${definition.key}为必填项，请补充后重新校验。`, severity: '错误' });
    if (!value || !definition.required) return;
    switch (definition.key) {
      case '姓名': if (value.length < 2 || value.length > 20) issues.push({ row, field: '姓名', message: '姓名长度应为2—20个字符。', severity: '错误' }); break;
      case '性别': if (!['男', '女', '其他'].includes(value)) issues.push({ row, field: '性别', message: '性别应为男、女或其他。', severity: '错误' }); break;
      case '班级': {
        const normalized = normalizeClassName(value);
        if (normalized.length < 2 || normalized.length > 50) issues.push({ row, field: '班级', message: '班级名称应为2—50个字符。', severity: '错误' });
        if (classes.filter((item) => classNamesEqual(item.name, value)).length > 1) issues.push({ row, field: '班级', message: '班级字典中存在同名班级，请先在班级管理中修正。', severity: '错误' });
        if (!allowNewClasses && !classes.some((item) => classNamesEqual(item.name, value))) issues.push({ row, field: '班级', message: '系统中不存在该班级，请勾选自动创建或先在班级管理中新增。', severity: '错误' });
        break;
      }
      case '专业': if (!['体育教育', '运动训练', '社会体育指导与管理'].includes(value)) issues.push({ row, field: '专业', message: '专业未匹配学校专业字典。', severity: '错误' }); break;
      default: break;
    }
  });
  return issues;
}

export function mapRowsToRecords(rows: string[][], mapping: HeaderMapping): ImportRecord[] {
  return rows.slice(1).map((row) => normalizeStudentBirthDate(
    Object.fromEntries(FIELD_KEYS.map((key) => [key, mapping[key] == null ? '' : cellToText(row[mapping[key]!])])) as ImportRecord,
  ));
}

export function validateImport(
  rows: string[][],
  mapping: HeaderMapping,
  mode: ImportMode,
  students: Student[],
  classes: AppState['classes'],
  allowNewClasses = true,
): { records: ImportRecord[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  FIELD_DEFINITIONS.filter((field) => field.required).forEach((field) => {
    if (mapping[field.key] == null) issues.push({ row: 1, field: field.key, message: `未映射必填字段“${field.key}”。`, severity: '错误' });
  });
  const records = mapRowsToRecords(rows, mapping);
  if (records.length > 5000) issues.push({ row: 1, field: '序号', message: '单次导入不能超过5000行，请拆分文件。', severity: '错误' });
  const seen = new Map<string, number>();
  const idSeen = new Map<string, number>();
  records.forEach((record, index) => {
    const row = index + 2;
    issues.push(...validateStudentRecord(record, row, classes, allowNewClasses));
    const studentNo = record.学号;
    if (studentNo) {
      if (seen.has(studentNo)) issues.push({ row, field: '学号', message: `学号与第${seen.get(studentNo)}行重复，请合并或核对。`, severity: '错误' });
      else seen.set(studentNo, row);
      const existing = students.find((student) => student.学号 === studentNo);
      if (existing && mode === '仅新增') issues.push({ row, field: '学号', message: `学号已存在（${existing.姓名}），仅新增模式将跳过该学生。`, severity: '冲突' });
      if (!existing && mode === '更新已有') issues.push({ row, field: '学号', message: '系统中不存在该学号，更新已有模式无法处理。', severity: '冲突' });
      const identity = record.身份证号;
      if (identity) {
        const conflict = students.find((student) => student.身份证号 && student.身份证号 === identity && student.学号 !== studentNo);
        if (conflict) issues.push({ row, field: '身份证号', message: `身份证号与学生“${conflict.姓名}”重复，请人工确认。`, severity: '冲突' });
        if (idSeen.has(identity)) issues.push({ row, field: '身份证号', message: `身份证号与第${idSeen.get(identity)}行重复。`, severity: '冲突' });
        else idSeen.set(identity, row);
      }
    }
  });
  return { records, issues };
}

function auditEntry(action: string, target: string, detail: string, actor: string): AuditLog {
  return { id: crypto.randomUUID(), action, target, detail, actor, createdAt: new Date().toISOString() };
}

export function findNewClassDrafts(records: ImportRecord[], classes: AppState['classes'], counselor: string): ClassDraft[] {
  return buildClassDrafts(classes, records.map((record) => ({ name: record.班级, major: record.专业 })), counselor);
}

export function executeImport(
  state: AppState,
  records: ImportRecord[],
  mode: ImportMode,
  fileName: string,
  fileHash: string,
  overwriteExisting: boolean,
  allowNewClasses = true,
): { state: AppState; batch: ImportBatch } {
  const batchId = `IMP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(state.batches.length + 1).padStart(3, '0')}`;
  let students = [...state.students];
  let success = 0;
  let ignored = 0;
  const changes: ImportBatch['changes'] = [];
  const normalizedRecords = records.map(normalizeStudentBirthDate);
  normalizedRecords.forEach((record) => {
    const index = students.findIndex((student) => student.学号 === record.学号);
    const before = index >= 0 ? students[index] : null;
    if (mode === '仅校验不导入') return;
    if (mode === '仅新增' && before) { ignored += 1; return; }
    if (mode === '更新已有' && !before) { ignored += 1; return; }
    if (!before) {
      const after: Student = { ...blankStudent(), ...record, 班级: resolveClassName(record.班级, state.classes), 班级职务: record.班级职务.trim() || '普通学生', status: '在读', riskLevel: '一般', tags: [], studentTags: [], cadreRole: record.班级职务.trim() || '普通学生', lastContact: '', photoUrl: '' };
      students.push(after); changes.push({ studentNo: record.学号, before: null, after }); success += 1;
    } else {
      const after = { ...before };
      FIELD_KEYS.forEach((key) => {
        if (!record[key]) return;
        if (key === '序号' || key === '学号') return;
        if (overwriteExisting || !before[key]) after[key] = key === '班级' ? resolveClassName(record[key], state.classes) : record[key];
      });
      if (record.班级职务.trim() && (overwriteExisting || !before.班级职务?.trim())) {
        after.班级职务 = record.班级职务.trim();
        after.cadreRole = after.班级职务;
      }
      students[index] = after;
      changes.push({ studentNo: record.学号, before, after }); success += 1;
    }
  });
  const newClassDrafts = mode === '仅校验不导入' ? [] : findNewClassDrafts(
    changes.flatMap((change) => change.after ? [{ ...blankStudent(), ...change.after }] : []),
    state.classes,
    state.currentUser.name,
  );
  if (!allowNewClasses && newClassDrafts.length) throw new Error('导入数据包含系统中不存在的班级，请先新增班级或允许自动创建。');
  const createdClasses: ClassInfo[] = newClassDrafts.map((draft) => ({ ...draft, id: `class-${crypto.randomUUID()}` }));
  const classDetail = createdClasses.length ? `；自动创建${createdClasses.length}个班级：${createdClasses.map((item) => item.name).join('、')}` : '';
  const batch: ImportBatch = {
    id: batchId, fileName, fileHash, mode, createdAt: new Date().toISOString(), status: '已完成',
    total: records.length, success, failed: 0, ignored, changes, createdClasses,
  };
  return {
    state: { ...state, students, classes: [...state.classes, ...createdClasses], batches: [batch, ...state.batches], audit: [auditEntry('学生信息导入', batchId, `${mode}：共${records.length}行，成功${success}行，忽略${ignored}行${classDetail}`, state.currentUser.name), ...state.audit] },
    batch,
  };
}

export function undoImport(state: AppState, batchId: string): AppState {
  const batch = state.batches.find((item) => item.id === batchId);
  if (!batch || batch.status === '已撤销') return state;
  let students = [...state.students];
  batch.changes.forEach((change) => {
    const index = students.findIndex((student) => student.学号 === change.studentNo);
    if (change.before == null) {
      // Do not remove a newly imported student if a later operation has modified it.
      if (index >= 0 && FIELD_KEYS.every((key) => students[index][key] === change.after?.[key]) && students[index].cadreRole === change.after?.cadreRole) students.splice(index, 1);
      return;
    }
    if (index < 0) return;
    const current = students[index];
    const restored = { ...current };
    FIELD_KEYS.forEach((key) => {
      if (change.after && current[key] === change.after[key]) restored[key] = change.before![key];
    });
    if (change.after && change.after.cadreRole === current.cadreRole && change.after.班级职务 === current.班级职务) {
      restored.cadreRole = change.before.cadreRole;
      restored.班级职务 = change.before.班级职务;
    }
    students[index] = restored;
  });
  const createdIds = new Set((batch.createdClasses ?? []).map((item) => item.id));
  const classes = state.classes.filter((item) => {
    if (!createdIds.has(item.id)) return true;
    const snapshot = batch.createdClasses?.find((created) => created.id === item.id);
    const unchanged = snapshot && item.name === snapshot.name && item.grade === snapshot.grade && item.major === snapshot.major && item.counselor === snapshot.counselor;
    return !unchanged || students.some((student) => classNamesEqual(student.班级, item.name));
  });
  const removedClassCount = state.classes.length - classes.length;
  return {
    ...state, students, classes,
    batches: state.batches.map((item) => item.id === batchId ? { ...item, status: '已撤销' } : item),
    audit: [auditEntry('撤销导入批次', batchId, `恢复${batch.changes.length}名学生的可回退变更，保留后续修改${removedClassCount ? `；移除${removedClassCount}个未再使用且未修改的自动创建班级` : ''}`, state.currentUser.name), ...state.audit],
  };
}

export async function downloadImportTemplate() {
  const example: ImportRecord = { ...blankStudent(), 序号: '1', 姓名: '测试学生01', 学号: 'TEST-001', 考生号: 'TEST-EXAM-001', 性别: '男', 班级: '测试班级甲', 宿舍: '测试宿舍-1', 出生年月: '', 政治面貌: '群众', 专项: '测试专项甲', 民族: '汉族', 专业: '体育教育', 联系方式1: '', 学生生源地: '测试生源地甲', 邮箱号: '', QQ号: '', 户口所在地: '', 班级职务: '班长' };
  const blob = await writeXlsxFile([
    { sheet: '学生信息', data: [FIELD_KEYS, FIELD_KEYS.map((key) => example[key])], stickyRowsCount: 1, columns: FIELD_KEYS.map(() => ({ width: 18 })) },
    { sheet: '填写说明', data: [['字段', '必填', '格式与校验规则', '敏感级别'], ...FIELD_DEFINITIONS.map((field) => [field.key, field.required ? '是' : '否', field.rule, field.sensitivity])], stickyRowsCount: 1, columns: [{ width: 18 }, { width: 10 }, { width: 50 }, { width: 14 }] },
  ]);
  downloadBlob(await blob.toBlob(), '学生信息标准导入模板.xlsx');
}

export async function downloadImportResult(batch: ImportBatch, records: ImportRecord[]) {
  const rows = [['批次号', batch.id], ['文件', batch.fileName], ['模式', batch.mode], ['处理时间', batch.createdAt], ['总行数', String(batch.total)], ['成功', String(batch.success)], ['忽略', String(batch.ignored)], [], ['行号', '姓名', '学号', '班级', '处理结果'], ...records.map((record, index) => {
    const change = batch.changes.find((item) => item.studentNo === record.学号);
    const result = batch.mode === '仅校验不导入' ? '校验通过，未写入' : change ? (change.before ? '更新已有' : '新增学生') : '忽略';
    return [String(index + 2), record.姓名, record.学号, record.班级, result];
  })];
  downloadCsv(`导入结果_${batch.id}.csv`, rows);
}

export async function downloadImportErrors(issues: ValidationIssue[]) {
  const rows = [['Excel行号', '字段', '级别', '错误说明'], ...issues.map((issue) => [issue.row, issue.field, issue.severity, issue.message])];
  const csv = '\uFEFF' + rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), '导入异常清单.csv');
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = '\uFEFF' + rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
}
