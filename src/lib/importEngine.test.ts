import { describe, expect, it } from 'vitest';
import { blankStudent, createSeedState, getCadreRole } from '../data';
import { autoMapHeaders, birthDateFromId, executeImport, mapRowsToRecords, normalizeBirthDate, normalizeStudentBirthDate, parseCsv, undoImport, validateImport, validateStudentRecord, type ImportRecord } from './importEngine';
import { identify, matchPhoto } from './photoEngine';

function record(overrides: Partial<ImportRecord> = {}): ImportRecord {
  return { ...blankStudent(), 序号: '1', 姓名: '测试学生', 学号: '20249999001', 性别: '男', 班级: '2024级体育教育1班', 专业: '体育教育', ...overrides };
}

describe('CSV and header mapping', () => {
  it('parses quoted commas, escaped quotes, BOM and multiline fields', () => {
    expect(parseCsv('\ufeff姓名,备注\r\n"张,明","他说""你好""\n第二行"')).toEqual([
      ['姓名', '备注'],
      ['张,明', '他说"你好"\n第二行'],
    ]);
  });

  it('maps all 25 fields and common aliases, including optional class roles', () => {
    const headers = ['序号', '学生姓名', '学号', '考生号', '性别', '班级', '宿舍', '出生日期', '政治面貌', '专项', '民族', '身份证号码', '专业', '手机号', '备用联系方式', '生源地', '邮箱', 'QQ', '微信', '微博', '抖音', '小红书', '家庭地址', '户籍所在地', '班委职务'];
    const mapping = autoMapHeaders(headers);
    expect(Object.keys(mapping)).toHaveLength(25);
    expect(mapping.班级职务).toBe(24);
    const rows = mapRowsToRecords([headers, ['1', '张明', '2024010101', '202401011234', '男', '2024级体育教育1班', '502', '2006-08', '共青团员', '篮球', '汉族', '', '体育教育', '13800000000', '', '天津市', 'a@example.com', '100001', '', '', '', '', '', '天津市', '团支书']], mapping);
    expect(rows[0].姓名).toBe('张明');
    expect(rows[0].联系方式1).toBe('13800000000');
    expect(rows[0].小红书账号).toBe('');
    expect(rows[0].班级职务).toBe('团支书');
  });
});

describe('birth date normalization', () => {
  const validId = '11010519491231002X';

  it('normalizes common date formats and Excel serial dates', () => {
    expect(normalizeBirthDate('2006/8/5')).toBe('2006-08-05');
    expect(normalizeBirthDate('2006.08.05')).toBe('2006-08-05');
    expect(normalizeBirthDate('2006年8月5日')).toBe('2006-08-05');
    expect(normalizeBirthDate('20060805')).toBe('2006-08-05');
    expect(normalizeBirthDate('2006-8')).toBe('2006-08');
    expect(normalizeBirthDate('2006年8月')).toBe('2006-08');
    expect(normalizeBirthDate('39209')).toBe('2007-05-07');
  });

  it('uses the valid ID birth date and ignores conflicting or malformed spreadsheet values', () => {
    expect(birthDateFromId(validId)).toBe('1949-12-31');
    expect(normalizeStudentBirthDate(record({ 身份证号: validId, 出生年月: '2000-01-02' })).出生年月).toBe('1949-12-31');
    expect(normalizeStudentBirthDate(record({ 身份证号: validId, 出生年月: '不是日期' })).出生年月).toBe('1949-12-31');
    expect(normalizeStudentBirthDate(record({ 身份证号: 'invalid', 出生年月: '2000/1/2' })).出生年月).toBe('2000-01-02');
  });

  it('normalizes during row mapping and stores the normalized value on import', () => {
    const headers = ['姓名', '学号', '性别', '班级', '专业', '身份证号码', '出生日期'];
    const rows = [headers, ['张明', '20249999001', '男', '2024级体育教育1班', '体育教育', validId, '2000/1/2']];
    const mapping = autoMapHeaders(headers);
    const mapped = mapRowsToRecords(rows, mapping);
    expect(mapped[0].出生年月).toBe('1949-12-31');
    const imported = executeImport(createSeedState(), mapped, '仅新增', 'date.csv', 'date-hash', false);
    expect(imported.state.students.find((student) => student.学号 === '20249999001')?.出生年月).toBe('1949-12-31');
  });

  it('accepts optional values without blocking on their format', () => {
    const classes = createSeedState().classes;
    expect(validateStudentRecord(record({
      序号: '一',
      出生年月: '日期待核对',
      身份证号: '身份证待核对',
      联系方式1: '待补充',
      邮箱号: '不是标准邮箱',
      QQ号: '待补充',
    }), 2, classes)).toHaveLength(0);
  });
});

describe('import validation', () => {
  const state = createSeedState();
  const headers = ['姓名', '学号', '性别', '班级', '专业'];

  it('detects duplicate student numbers and invalid records', () => {
    const rows = [headers, ['张明', '20249999001', '男', '2024级体育教育1班', '体育教育'], ['李雷', '20249999001', '未知', '2024级体育教育1班', '体育教育']];
    const mapping = autoMapHeaders(headers);
    const result = validateImport(rows, mapping, '仅新增', [], state.classes);
    expect(result.issues.some((issue) => issue.field === '学号' && issue.message.includes('重复'))).toBe(true);
    expect(result.issues.some((issue) => issue.field === '性别')).toBe(true);
  });

  it('blocks missing required mapping and accepts optional fields without format validation', () => {
    const result = validateImport([['姓名'], ['张明']], { 姓名: 0 }, '仅新增', [], state.classes);
    expect(result.issues.some((issue) => issue.field === '学号' && issue.severity === '错误')).toBe(true);
    expect(validateImport([headers, ['张明', '20249999001', '男', '2024级体育教育1班', '体育教育']], autoMapHeaders(headers), '仅新增', [], state.classes).issues).toHaveLength(0);
    expect(validateStudentRecord(record({ 身份证号: '110105194912310021' }), 2, state.classes)).toHaveLength(0);
  });

  it('accepts unseen class names by default and blocks them when auto-creation is disabled', () => {
    const rows = [headers, ['张明', '20249999001', '男', '2025级运动训练1班', '运动训练']];
    const mapping = autoMapHeaders(headers);
    expect(validateImport(rows, mapping, '仅新增', [], state.classes).issues).toHaveLength(0);
    expect(validateImport(rows, mapping, '仅新增', [], state.classes, false).issues).toEqual([
      expect.objectContaining({ field: '班级', severity: '错误', message: expect.stringContaining('不存在') }),
    ]);
  });

  it('flags existing-student conflicts by import mode', () => {
    const existing = { ...createSeedState().students[0], 学号: '20249999001' };
    const rows = [headers, ['张明', '20249999001', '男', '2024级体育教育1班', '体育教育']];
    const mapping = autoMapHeaders(headers);
    expect(validateImport(rows, mapping, '仅新增', [existing], state.classes).issues.some((issue) => issue.severity === '冲突')).toBe(true);
    expect(validateImport(rows, mapping, '更新已有', [], state.classes).issues.some((issue) => issue.message.includes('不存在'))).toBe(true);
  });
});

describe('import execution and undo', () => {
  it('adds records idempotently and restores the pre-import state on undo', () => {
    const state = createSeedState();
    const input = record();
    const first = executeImport(state, [input], '新增并更新', 'test.csv', 'hash-1', false);
    expect(first.state.students).toHaveLength(state.students.length + 1);
    expect(first.state.students.find((student) => student.学号 === input.学号)?.姓名).toBe(input.姓名);
    const second = executeImport(first.state, [input], '新增并更新', 'test.csv', 'hash-1', true);
    expect(second.state.students).toHaveLength(first.state.students.length);
    expect(second.state.batches[0].changes[0].before).not.toBeNull();
    const undone = undoImport(second.state, second.batch.id);
    expect(undone.students.find((student) => student.学号 === input.学号)?.姓名).toBe(input.姓名);
    const undoneFirst = undoImport(undone, first.batch.id);
    expect(undoneFirst.students).toHaveLength(state.students.length);
  });

  it('respects overwrite policy and preserves later field edits during undo', () => {
    const state = createSeedState();
    const original = state.students[0];
    const input = record({ 学号: original.学号, 姓名: '导入新名', 微博账号: '导入账号' });
    const filled = executeImport(state, [input], '更新已有', 'a.csv', 'h1', false);
    expect(filled.state.students.find((student) => student.学号 === original.学号)?.姓名).toBe(original.姓名);
    expect(filled.state.students.find((student) => student.学号 === original.学号)?.微博账号).toBe('导入账号');
    const replaced = executeImport(filled.state, [input], '更新已有', 'b.csv', 'h2', true);
    expect(replaced.state.students.find((student) => student.学号 === original.学号)?.姓名).toBe('导入新名');
    replaced.state.students = replaced.state.students.map((student) => student.学号 === original.学号 ? { ...student, 姓名: '后续人工姓名' } : student);
    const undone = undoImport(replaced.state, replaced.batch.id);
    expect(undone.students.find((student) => student.学号 === original.学号)?.姓名).toBe('后续人工姓名');
    expect(undone.students.find((student) => student.学号 === original.学号)?.微博账号).toBe('导入账号');
    const fullyUndone = undoImport(undone, filled.batch.id);
    expect(fullyUndone.students.find((student) => student.学号 === original.学号)?.微博账号).toBe(original.微博账号);
  });

  it('imports optional class roles into the shared cadre identity and defaults missing roles', () => {
    const state = createSeedState();
    const roleInput = record({ 班级职务: ' 团支书 ' });
    const imported = executeImport(state, [roleInput], '仅新增', 'roles.csv', 'h-role', false);
    const added = imported.state.students.find((student) => student.学号 === roleInput.学号)!;
    expect(added.班级职务).toBe('团支书');
    expect(added.cadreRole).toBe('团支书');
    expect(getCadreRole(added)).toBe('团支书');

    const noRole = executeImport(state, [record({ 学号: '20249999002' })], '仅新增', 'no-role.csv', 'h-no-role', false);
    expect(getCadreRole(noRole.state.students.find((student) => student.学号 === '20249999002')!)).toBe('普通学生');
  });

  it('updates and undoes imported class roles while preserving later role edits', () => {
    const state = createSeedState();
    const original = state.students[0];
    const input = record({ 学号: original.学号, 班级职务: '学习委员' });
    const imported = executeImport(state, [input], '更新已有', 'update-role.csv', 'h-update-role', true);
    expect(getCadreRole(imported.state.students.find((student) => student.学号 === original.学号)!)).toBe('学习委员');
    expect(undoImport(imported.state, imported.batch.id).students.find((student) => student.学号 === original.学号)?.cadreRole).toBe(original.cadreRole);

    const laterEdit = executeImport(state, [input], '更新已有', 'later-role.csv', 'h-later-role', true);
    laterEdit.state.students = laterEdit.state.students.map((student) => student.学号 === original.学号 ? { ...student, 班级职务: '体育委员', cadreRole: '体育委员' } : student);
    expect(getCadreRole(undoImport(laterEdit.state, laterEdit.batch.id).students.find((student) => student.学号 === original.学号)!)).toBe('体育委员');
  });

  it('creates missing classes with inferred metadata and canonical student class names', () => {
    const state = createSeedState();
    const input = record({ 学号: '20259999001', 班级: ' 2025 级 运动训练 1 班 ', 专业: '运动训练' });
    const result = executeImport(state, [input], '新增并更新', 'new-class.csv', 'h-class', false);
    expect(result.state.classes).toHaveLength(state.classes.length + 1);
    expect(result.batch.createdClasses).toEqual([
      expect.objectContaining({ name: '2025级运动训练1班', grade: '2025级', major: '运动训练', counselor: '测试管理员' }),
    ]);
    expect(result.state.students.find((student) => student.学号 === input.学号)?.班级).toBe('2025级运动训练1班');
    expect(result.state.audit[0].detail).toContain('自动创建1个班级');
  });

  it('does not duplicate classes or create classes for skipped records', () => {
    const state = createSeedState();
    const existing = state.students[0];
    const input = record({ 学号: existing.学号, 班级: '2025级运动训练1班', 专业: '运动训练' });
    const skipped = executeImport(state, [input], '仅新增', 'skip.csv', 'h-skip', false);
    expect(skipped.batch.ignored).toBe(1);
    expect(skipped.state.classes).toEqual(state.classes);
    const updated = executeImport(state, [input], '更新已有', 'update.csv', 'h-update', true);
    expect(updated.state.classes).toHaveLength(state.classes.length + 1);
    expect(updated.state.students.find((student) => student.学号 === existing.学号)?.班级).toBe('2025级运动训练1班');
  });

  it('removes unused unchanged auto-created classes on undo but preserves later use or edits', () => {
    const state = createSeedState();
    const input = record({ 学号: '20259999001', 班级: '2025级运动训练1班', 专业: '运动训练' });
    const imported = executeImport(state, [input], '新增并更新', 'undo-class.csv', 'h-undo', false);
    const undone = undoImport(imported.state, imported.batch.id);
    expect(undone.classes).toEqual(state.classes);

    const reused = executeImport(state, [input], '新增并更新', 'reuse.csv', 'h-reuse', false);
    reused.state.students.push({ ...reused.state.students[0], 学号: 'MANUAL-001', 班级: '2025级运动训练1班' });
    const keptAfterUndo = undoImport(reused.state, reused.batch.id);
    expect(keptAfterUndo.classes.some((item) => item.name === '2025级运动训练1班')).toBe(true);

    const edited = executeImport(state, [input], '新增并更新', 'edited.csv', 'h-edited', false);
    edited.state.classes = edited.state.classes.map((item) => item.name === '2025级运动训练1班' ? { ...item, counselor: '王老师' } : item);
    const keptAfterEdit = undoImport(edited.state, edited.batch.id);
    expect(keptAfterEdit.classes.find((item) => item.name === '2025级运动训练1班')?.counselor).toBe('王老师');
  });

  it('rejects execution with new classes when automatic creation is disabled', () => {
    const state = createSeedState();
    expect(() => executeImport(state, [record({ 班级: '2025级运动训练1班', 专业: '运动训练' })], '新增并更新', 'blocked.csv', 'h-blocked', false, false)).toThrow('不存在');
    expect(state.classes).toHaveLength(3);
  });

  it('never writes students in validation-only mode', () => {
    const state = createSeedState();
    const result = executeImport(state, [record()], '仅校验不导入', 'check.csv', 'h', false);
    expect(result.state.students).toEqual(state.students);
    expect(result.state.classes).toEqual(state.classes);
    expect(result.batch.success).toBe(0);
    expect(result.batch.changes).toHaveLength(0);
    expect(result.batch.createdClasses).toHaveLength(0);
  });
});

describe('photo filename matching', () => {
  const seed = createSeedState().students;
  const zhang = { ...seed[0], 姓名: '张明', 学号: '20240101001', 身份证号: '11010519491231002X' };
  const li = { ...seed[1], 姓名: '李雷', 学号: '20240101002', 身份证号: '110105194912310021' };
  const students = [zhang, li];

  it('extracts exact and embedded student numbers', () => {
    expect(identify('20240101001.jpg')).toBe('20240101001');
    expect(identify('folder/20240101001_张某.png')).toBe('20240101001');
    expect(identify('照片-20240101001-定稿.jpeg')).toBe('20240101001');
  });

  it('rejects missing, short, or ambiguous numbers', () => {
    expect(identify('张某.jpg')).toBe('');
    expect(identify('12345.jpg')).toBe('');
    expect(identify('abc20240101001def.jpg')).toBe('');
  });

  it('matches student numbers, names and ID numbers from file names', () => {
    expect(matchPhoto('20240101001.jpg', students)).toEqual({ studentNo: zhang.学号, matchType: '学号' });
    expect(matchPhoto('folder/张明_定稿.jpg', students)).toEqual({ studentNo: zhang.学号, matchType: '姓名' });
    expect(matchPhoto('照片-11010519491231002x-定稿.jpeg', students)).toEqual({ studentNo: zhang.学号, matchType: '身份证号' });
  });

  it('uses a unique student number to disambiguate duplicate names', () => {
    const duplicate = { ...zhang, 学号: '20240101003' };
    expect(matchPhoto('张明.jpg', [zhang, duplicate]).issue).toContain('多名学生');
    expect(matchPhoto('张明_20240101003.jpg', [zhang, duplicate])).toEqual({ studentNo: duplicate.学号, matchType: '学号' });
  });

  it('blocks file names that point to different students', () => {
    expect(matchPhoto('20240101001_李雷.jpg', students).issue).toContain('不同学生');
    expect(matchPhoto('王五.jpg', students).issue).toContain('未匹配');
  });
});
