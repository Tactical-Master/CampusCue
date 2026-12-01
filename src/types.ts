export type FieldKey =
  | '序号' | '姓名' | '学号' | '考生号' | '性别' | '班级' | '宿舍' | '出生年月'
  | '政治面貌' | '专项' | '民族' | '身份证号' | '专业' | '联系方式1' | '联系方式2'
  | '学生生源地' | '邮箱号' | 'QQ号' | '微信号' | '微博账号' | '抖音账号'
  | '小红书账号' | '家庭住址' | '户口所在地' | '班级职务';

export type Student = Record<FieldKey, string> & {
  status: '在读' | '休学' | '毕业';
  riskLevel: '一般' | '关注' | '紧急';
  tags: string[];
  studentTags?: string[];
  cadreRole?: string;
  lastContact: string;
  photoUrl: string;
  photoUpdatedAt?: string;
};

export interface ClassInfo {
  id: string;
  name: string;
  grade: string;
  major: string;
  counselor: string;
}

export type RiskLevel = '一般' | '关注' | '紧急';
export type RiskStatus = '待核验' | '处理中' | '待协同' | '已复盘' | '误报';

export interface RiskItem {
  id: string;
  studentNo: string;
  type: string;
  level: RiskLevel;
  status: RiskStatus;
  title: string;
  reason: string;
  createdAt: string;
  dueDate: string;
  assignee: string;
  result?: string;
  timeline: { time: string; text: string }[];
}

export interface TalkRecord {
  id: string;
  studentNos: string[];
  date: string;
  method: string;
  location: string;
  topic: string;
  summary: string;
  needsAttention: boolean;
  riskLevel?: RiskLevel;
  followUp?: string;
  nextVisit?: string;
  visibility: '本人可见' | '学院协同';
  createdAt: string;
}

export type TodoStatus = '待接收' | '处理中' | '待协同' | '待补充' | '已完成';
export interface TodoItem {
  id: string;
  title: string;
  type: string;
  studentNo?: string;
  dueDate: string;
  status: TodoStatus;
  priority: '普通' | '重要' | '紧急';
  source: string;
  result?: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  target: string;
  detail: string;
  actor: string;
  createdAt: string;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  fileHash: string;
  mode: ImportMode;
  createdAt: string;
  status: '已完成' | '已撤销';
  total: number;
  success: number;
  failed: number;
  ignored: number;
  changes: { studentNo: string; before: Student | null; after: Student | null }[];
  createdClasses?: ClassInfo[];
}

export type ImportMode = '仅新增' | '更新已有' | '新增并更新' | '仅校验不导入';
export type PageKey = 'dashboard' | 'students' | 'photos' | 'recognition' | 'import' | 'photo-manager' | 'risks' | 'talks' | 'todos' | 'analytics' | 'settings';

export interface AppState {
  version: number;
  currentUser: { name: string; role: '辅导员' | '学院管理者'; college: string; office?: string; phone?: string; email?: string; demo?: boolean };
  students: Student[];
  classes: ClassInfo[];
  risks: RiskItem[];
  talks: TalkRecord[];
  todos: TodoItem[];
  audit: AuditLog[];
  batches: ImportBatch[];
}

export interface FieldDefinition {
  key: FieldKey;
  required: boolean;
  sensitivity: '内部' | '敏感' | '高度敏感';
  rule: string;
  placeholder: string;
}

export interface ValidationIssue {
  row: number;
  field: FieldKey;
  message: string;
  severity: '错误' | '冲突';
}
