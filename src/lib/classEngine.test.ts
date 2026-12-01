import { describe, expect, it } from 'vitest';
import { createSeedState } from '../data';
import { buildClassDrafts, classNamesEqual, createClassDraft, normalizeClassName, resolveClassName, validateClassDraft } from './classEngine';

describe('class management helpers', () => {
  it('normalizes class names and resolves existing canonical names', () => {
    const classes = createSeedState().classes;
    expect(normalizeClassName('  2025 级 运动训练 1 班  ')).toBe('2025级运动训练1班');
    expect(classNamesEqual('2024级体育教育1班', ' 2024 级体育教育 1班 ')).toBe(true);
    expect(resolveClassName(' 测试 班级 甲 ', classes)).toBe('测试班级甲');
  });

  it('infers grade and major while allowing later customization', () => {
    expect(createClassDraft('2025级运动训练1班', '', '测试管理员')).toEqual({
      name: '2025级运动训练1班', grade: '2025级', major: '运动训练', counselor: '测试管理员',
    });
    expect(createClassDraft('研究生卓越班', '体育教育', '测试管理员')).toMatchObject({ grade: '待设置', major: '体育教育' });
  });

  it('deduplicates new classes against existing classes and other candidates', () => {
    const classes = createSeedState().classes;
    const drafts = buildClassDrafts(classes, [
      { name: '测试班级甲', major: '体育教育' },
      { name: ' 2025 级 运动训练 1 班 ', major: '运动训练' },
      { name: '2025级运动训练1班', major: '运动训练' },
    ], '测试管理员');
    expect(drafts).toHaveLength(1);
    expect(drafts[0].name).toBe('2025级运动训练1班');
  });

  it('rejects duplicate names but permits editing the current class', () => {
    const classes = createSeedState().classes;
    const draft = createClassDraft(classes[0].name, classes[0].major, classes[0].counselor);
    expect(validateClassDraft(draft, classes)).toContain('已存在');
    expect(validateClassDraft(draft, classes, classes[0].id)).toBe('');
  });
});
