import type { ClassInfo } from '../types';

export type ClassDraft = Omit<ClassInfo, 'id'>;

export const SCHOOL_MAJORS = ['体育教育', '运动训练', '社会体育指导与管理'];

export function normalizeClassName(value: string): string {
  return value.trim().replace(/\s+/g, '');
}

export function classNamesEqual(left: string, right: string): boolean {
  return normalizeClassName(left).toLocaleLowerCase('zh-CN') === normalizeClassName(right).toLocaleLowerCase('zh-CN');
}

export function inferClassGrade(name: string): string {
  const year = /(20\d{2})\s*级?/.exec(name)?.[1];
  return year ? `${year}级` : '待设置';
}

export function resolveClassName(name: string, classes: ClassInfo[]): string {
  return classes.find((item) => classNamesEqual(item.name, name))?.name ?? normalizeClassName(name);
}

export function createClassDraft(name: string, major = '', counselor = ''): ClassDraft {
  const normalizedName = normalizeClassName(name);
  const matchedMajor = SCHOOL_MAJORS.find((item) => normalizedName.includes(item));
  return {
    name: normalizedName,
    grade: inferClassGrade(normalizedName),
    major: major.trim() || matchedMajor || '待设置',
    counselor: counselor.trim() || '待分配',
  };
}

export function validateClassDraft(draft: ClassDraft, classes: ClassInfo[], excludeId = ''): string {
  const name = normalizeClassName(draft.name);
  if (name.length < 2 || name.length > 50) return '班级名称应为2—50个字符。';
  if (classes.some((item) => item.id !== excludeId && classNamesEqual(item.name, name))) return '该班级名称已存在，请使用其他名称。';
  if (!draft.grade.trim()) return '请填写年级。';
  if (!draft.major.trim()) return '请填写专业。';
  if (!draft.counselor.trim()) return '请填写辅导员。';
  return '';
}

export function buildClassDrafts(
  classes: ClassInfo[],
  candidates: { name: string; major?: string }[],
  counselor: string,
): ClassDraft[] {
  const drafts: ClassDraft[] = [];
  candidates.forEach((candidate) => {
    const draft = createClassDraft(candidate.name, candidate.major, counselor);
    if (!draft.name || classes.some((item) => classNamesEqual(item.name, draft.name)) || drafts.some((item) => classNamesEqual(item.name, draft.name))) return;
    drafts.push(draft);
  });
  return drafts;
}
