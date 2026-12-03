import type { AppState, FieldDefinition, FieldKey, Student } from './types';

export const FIELD_DEFINITIONS: FieldDefinition[] = [
  { key: '序号', required: false, sensitivity: '内部', rule: '整数，仅用于展示，不作为唯一标识', placeholder: '1' },
  { key: '姓名', required: true, sensitivity: '内部', rule: '2—20个字符', placeholder: '测试学生' },
  { key: '学号', required: true, sensitivity: '内部', rule: '文本格式，唯一，保留前导零', placeholder: '2024010101' },
  { key: '考生号', required: false, sensitivity: '敏感', rule: '文本格式，用于辅助核验', placeholder: '202401011234' },
  { key: '性别', required: true, sensitivity: '内部', rule: '男 / 女 / 其他', placeholder: '男' },
  { key: '班级', required: true, sensitivity: '内部', rule: '填写班级名称；导入时自动创建系统中缺失的班级', placeholder: '测试班级甲' },
  { key: '宿舍', required: false, sensitivity: '内部', rule: '建议：校区-楼栋-房间-床位', placeholder: '测试宿舍-1' },
  { key: '出生年月', required: false, sensitivity: '敏感', rule: '身份证号有效时以身份证出生日期为准；否则统一为 YYYY-MM-DD 或 YYYY-MM，不得晚于今天', placeholder: '2006-08-15' },
  { key: '政治面貌', required: false, sensitivity: '内部', rule: '中共党员 / 共青团员 / 群众等', placeholder: '共青团员' },
  { key: '专项', required: false, sensitivity: '内部', rule: '按学校专项字典填写', placeholder: '篮球' },
  { key: '民族', required: false, sensitivity: '内部', rule: '按国家民族标准字典填写', placeholder: '汉族' },
  { key: '身份证号', required: false, sensitivity: '高度敏感', rule: '18位，校验格式与校验码', placeholder: '' },
  { key: '专业', required: true, sensitivity: '内部', rule: '必须匹配系统专业字典', placeholder: '体育教育' },
  { key: '联系方式1', required: false, sensitivity: '敏感', rule: '手机号或其他合法联系方式', placeholder: '测试联系方式' },
  { key: '联系方式2', required: false, sensitivity: '敏感', rule: '备用联系方式', placeholder: '' },
  { key: '学生生源地', required: false, sensitivity: '内部', rule: '省/市/县或标准地区字典', placeholder: '测试生源地' },
  { key: '邮箱号', required: false, sensitivity: '敏感', rule: '标准邮箱格式', placeholder: 'student@example.edu.cn' },
  { key: 'QQ号', required: false, sensitivity: '敏感', rule: '5—12位数字', placeholder: '' },
  { key: '微信号', required: false, sensitivity: '敏感', rule: '按平台规则填写', placeholder: '' },
  { key: '微博账号', required: false, sensitivity: '敏感', rule: '仅用于授权工作联系', placeholder: '' },
  { key: '抖音账号', required: false, sensitivity: '敏感', rule: '仅用于授权工作联系', placeholder: '' },
  { key: '小红书账号', required: false, sensitivity: '敏感', rule: '仅用于授权工作联系', placeholder: '' },
  { key: '家庭住址', required: false, sensitivity: '高度敏感', rule: '详细地址加密存储并默认脱敏', placeholder: '' },
  { key: '户口所在地', required: false, sensitivity: '敏感', rule: '省/市/县或标准地区字典', placeholder: '测试生源地' },
  { key: '班级职务', required: false, sensitivity: '内部', rule: '普通学生、班长、团支书等；未填写时默认为普通学生', placeholder: '普通学生' },
];

export const FIELD_KEYS = FIELD_DEFINITIONS.map((field) => field.key);

export const PRESET_STUDENT_TAGS = ['学生干部', '训练骨干', '学习标兵', '竞赛获奖', '党员先锋', '志愿服务', '需要回访', '新生适应'];
export const CADRE_ROLES = ['普通学生', '班长', '副班长', '团支书', '学习委员', '文体委员', '生活委员', '体育委员', '组织委员', '宣传委员', '心理委员', '其他班委'];
export function getStudentTags(student: Student): string[] { return student.studentTags ?? []; }
export function getCadreRole(student: Student): string { return student.班级职务?.trim() || student.cadreRole || '普通学生'; }
export function isClassCadre(student: Student): boolean { return getCadreRole(student) !== '普通学生'; }

const names = Array.from({ length: 24 }, (_, index) => `测试学生${String(index + 1).padStart(2, '0')}`);
const specialties = ['测试专项甲', '测试专项乙', '测试专项丙', '测试专项丁'];
const origins = ['测试生源地甲', '测试生源地乙', '测试生源地丙', '测试生源地丁'];
const politics = ['群众', '群众', '群众', '群众'];
const dorms = Array.from({ length: 6 }, (_, index) => `测试宿舍-${index + 1}`);
const cadreRoles = ['班长', '团支书', '', '副班长', '', '学习委员', '文体委员', '', '班长', '团支书', '副班长', '', '生活委员', '体育委员', '', '', '班长', '团支书', '副班长', '', '学习委员', '', '文体委员', ''];
const studentTagSets = [['学生干部', '训练骨干'], ['学习标兵'], [], ['学生干部'], ['需要回访'], ['竞赛获奖'], ['训练骨干'], ['志愿服务'], ['学生干部'], ['学习标兵'], ['学生干部'], [], ['党员先锋'], ['竞赛获奖'], ['训练骨干'], ['志愿服务'], ['学生干部'], ['党员先锋'], ['学生干部'], ['新生适应'], ['学习标兵'], ['志愿服务'], ['学生干部'], ['训练骨干']];

function makeStudents(): Student[] {
  return names.map((name, index) => {
    const classIndex = Math.floor(index / 8);
    const classNames = ['测试班级甲', '测试班级乙', '测试班级丙'];
    const majors = ['体育教育', '运动训练', '社会体育指导与管理'];
    const gender = index % 2 === 0 ? '男' : '女';
    const studentNo = `TEST-${String(index + 1).padStart(3, '0')}`;
    return {
      序号: String(index + 1), 姓名: name, 学号: studentNo, 考生号: `TEST-EXAM-${String(index + 1).padStart(3, '0')}`,
      性别: gender, 班级: classNames[classIndex], 宿舍: dorms[index % dorms.length],
      出生年月: '', 政治面貌: politics[index % politics.length],
      专项: specialties[index % specialties.length], 民族: index % 7 === 0 ? '回族' : '汉族',
      身份证号: '', 专业: majors[classIndex], 联系方式1: '',
      联系方式2: '', 学生生源地: origins[index % origins.length], 邮箱号: '',
      QQ号: '', 微信号: '', 微博账号: '', 抖音账号: '', 小红书账号: '',
      家庭住址: '', 户口所在地: '', 班级职务: cadreRoles[index] || '普通学生',
      status: '在读', riskLevel: index === 2 || index === 11 ? '紧急' : index < 6 ? '关注' : '一般',
      tags: index === 2 ? ['学业预警', '需回访'] : index === 11 ? ['考勤异常'] : index < 6 ? ['重点关注'] : [],
      studentTags: studentTagSets[index], cadreRole: cadreRoles[index] || '普通学生',
      lastContact: `2026-11-${String(25 - (index % 8)).padStart(2, '0')}`,
      photoUrl: `/test-avatars/test-${String(index + 1).padStart(2, '0')}.svg`,
    };
  });
}

const demoStudentsByNumber = new Map(makeStudents().map((student) => [student.学号, student]));

export function isBuiltInDemoStudent(student: Student): boolean {
  const original = demoStudentsByNumber.get(student.学号);
  return !!original && FIELD_KEYS.every((key) => student[key] === original[key]);
}

export function createSeedState(): AppState {
  const students = makeStudents();
  return {
    version: 1,
    currentUser: { name: '测试管理员', role: '辅导员', college: '测试学院', demo: true },
    classes: [
      { id: 'c1', name: '测试班级甲', grade: '测试年级', major: '体育教育', counselor: '测试管理员' },
      { id: 'c2', name: '测试班级乙', grade: '测试年级', major: '运动训练', counselor: '测试管理员' },
      { id: 'c3', name: '测试班级丙', grade: '测试年级', major: '社会体育指导与管理', counselor: '测试管理员' },
    ],
    students,
    risks: [
      { id: 'r1', studentNo: students[2].学号, type: '学业风险', level: '紧急', status: '处理中', title: '连续缺勤并出现学业预警', reason: '近7天缺勤3次，本学期有2门课程不及格。数据更新于2026-11-28 08:30。', createdAt: '2026-11-27 09:20', dueDate: '2026-11-29', assignee: '测试管理员', timeline: [{ time: '2026-11-27 09:20', text: '规则识别并生成候选提醒' }, { time: '2026-11-27 14:10', text: '已完成身份与数据核验，建立风险事项' }] },
      { id: 'r2', studentNo: students[11].学号, type: '考勤风险', level: '紧急', status: '待核验', title: '夜间未归记录待核实', reason: '宿管系统记录11月26日23:40未归，需联系学生核实。', createdAt: '2026-11-28 07:50', dueDate: '2026-11-28', assignee: '测试管理员', timeline: [{ time: '2026-11-28 07:50', text: '宿管数据触发考勤风险提醒' }] },
      { id: 'r3', studentNo: students[0].学号, type: '经济困难', level: '关注', status: '待协同', title: '突发困难补助材料协同', reason: '学生提交突发困难申请，等待资助中心复核家庭情况说明。', createdAt: '2026-11-26 15:30', dueDate: '2026-12-01', assignee: '测试管理员', timeline: [{ time: '2026-11-26 15:30', text: '辅导员发起资助中心协同' }] },
      { id: 'r4', studentNo: students[5].学号, type: '学业风险', level: '一般', status: '已复盘', title: '课程学习计划回访', reason: '本学期高等数学学习压力较大，已建立每周学习计划。', createdAt: '2026-11-10 10:00', dueDate: '2026-11-25', assignee: '测试管理员', result: '学生连续两周完成学习计划，阶段性目标达成。', timeline: [{ time: '2026-11-10 10:00', text: '建立学业帮扶计划' }, { time: '2026-11-25 16:20', text: '完成阶段复盘并关闭事项' }] },
    ],
    talks: [
      { id: 't1', studentNos: [students[0].学号], date: '2026-11-25 10:00', method: '面谈', location: '测试学院203', topic: '学业适应', summary: '了解学生近期课程安排与训练适应情况，学生表示能够跟上进度，建议继续关注期中考试复习。', needsAttention: false, visibility: '本人可见', createdAt: '2026-11-25 10:35' },
      { id: 't2', studentNos: [students[2].学号], date: '2026-11-24 15:30', method: '电话', location: '办公室', topic: '考勤核实', summary: '电话联系学生核实近期缺勤原因，已约定次日面谈并共同制定学习与训练安排。', needsAttention: true, riskLevel: '关注', followUp: '完成面谈并更新风险处置记录', nextVisit: '2026-11-29', visibility: '学院协同', createdAt: '2026-11-24 16:00' },
      { id: 't3', studentNos: [students[7].学号, students[8].学号], date: '2026-11-20 14:00', method: '面谈', location: '田径场', topic: '生活关怀', summary: '了解冬季训练安排与住宿生活情况，提醒注意训练恢复和用电安全。', needsAttention: false, visibility: '本人可见', createdAt: '2026-11-20 14:40' },
    ],
    todos: [
      { id: 'd1', title: '复核运动训练2班夜间未归记录', type: '风险核验', studentNo: students[11].学号, dueDate: '2026-11-28', status: '待接收', priority: '紧急', source: '风险预警', createdAt: '2026-11-28 07:50' },
      { id: 'd2', title: '完成测试学生01同学阶段性回访', type: '风险回访', studentNo: students[0].学号, dueDate: '2026-11-29', status: '处理中', priority: '重要', source: '帮扶计划', createdAt: '2026-11-27 10:00' },
      { id: 'd3', title: '提交家庭经济困难学生认定材料', type: '材料审核', studentNo: students[4].学号, dueDate: '2026-11-30', status: '待补充', priority: '重要', source: '资助业务', createdAt: '2026-11-26 09:00' },
      { id: 'd4', title: '汇总本周谈心谈话记录', type: '工作统计', dueDate: '2026-12-01', status: '待接收', priority: '普通', source: '个人工作台', createdAt: '2026-11-27 16:00' },
      { id: 'd5', title: '确认体育教育1班照片缺失名单', type: '照片维护', dueDate: '2026-12-02', status: '待协同', priority: '普通', source: '班级照片墙', createdAt: '2026-11-27 11:00' },
    ],
    audit: [
      { id: 'a1', action: '查看学生画像', target: students[2].姓名, detail: '查看基本信息和风险摘要', actor: '测试管理员', createdAt: '2026-11-28 08:42' },
      { id: 'a2', action: '风险核验', target: '连续缺勤并出现学业预警', detail: '确认数据准确并建立风险事项', actor: '测试管理员', createdAt: '2026-11-27 14:10' },
      { id: 'a3', action: '新增谈话记录', target: students[0].姓名, detail: '学业适应主题面谈', actor: '测试管理员', createdAt: '2026-11-25 10:35' },
    ],
    batches: [],
  };
}

export function blankStudent(): Record<FieldKey, string> {
  return Object.fromEntries(FIELD_KEYS.map((key) => [key, ''])) as Record<FieldKey, string>;
}
