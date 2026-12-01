import { describe, expect, it } from 'vitest';
import { createSeedState } from './data';

describe('clean distribution seed data', () => {
  it('uses only clearly fictional administrator, classes and students', () => {
    const state = createSeedState();
    expect(state.currentUser).toMatchObject({ name: '测试管理员', college: '测试学院', demo: true });
    expect(state.classes).toHaveLength(3);
    expect(state.classes.every((item) => item.name.startsWith('测试班级') && item.counselor === '测试管理员')).toBe(true);
    expect(state.students).toHaveLength(24);
    expect(state.students.every((student) => student.姓名.startsWith('测试学生') && student.学号.startsWith('TEST-'))).toBe(true);
    expect(new Set(state.students.map((student) => student.学号)).size).toBe(24);
  });

  it('does not seed sensitive personal information or uploaded photos', () => {
    const state = createSeedState();
    for (const student of state.students) {
      expect(student.身份证号).toBe('');
      expect(student.联系方式1).toBe('');
      expect(student.联系方式2).toBe('');
      expect(student.邮箱号).toBe('');
      expect(student.QQ号).toBe('');
      expect(student.微信号).toBe('');
      expect(student.微博账号).toBe('');
      expect(student.抖音账号).toBe('');
      expect(student.小红书账号).toBe('');
      expect(student.家庭住址).toBe('');
      expect(student.户口所在地).toBe('');
      expect(student.photoUrl).toMatch(/^\/test-avatars\/test-\d{2}\.svg$/);
    }
  });
});
