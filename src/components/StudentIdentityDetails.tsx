import { getCadreRole, getStudentTags } from '../data';
import type { Student } from '../types';

export default function StudentIdentityDetails({ student, showExtra = false, includeIdentity = true }: { student: Student; showExtra?: boolean; includeIdentity?: boolean }) {
  const tags = getStudentTags(student);
  return <dl className="identity-details">
    {includeIdentity && <><div><dt>姓名</dt><dd>{student.姓名 || '未录入'}</dd></div>
    <div><dt>性别</dt><dd>{student.性别 || '未录入'}</dd></div>
    <div className="identity-wide"><dt>学号</dt><dd className="mono">{student.学号 || '未录入'}</dd></div>
    <div className="identity-wide"><dt>班级</dt><dd>{student.班级 || '未录入'}</dd></div></>}
    <div className="identity-wide"><dt>生源地</dt><dd>{student.学生生源地 || '未录入'}</dd></div>
    <div><dt>民族</dt><dd>{student.民族 || '未录入'}</dd></div>
    <div><dt>班委职务</dt><dd>{getCadreRole(student)}</dd></div>
    <div className="identity-wide"><dt>学生标签</dt><dd className="identity-tags">{tags.length ? tags.map((tag) => <span key={tag}>{tag}</span>) : <span className="identity-empty">无标签</span>}</dd></div>
    {showExtra && <><div><dt>宿舍</dt><dd>{student.宿舍 || '未录入'}</dd></div><div><dt>专项</dt><dd>{student.专项 || '未录入'}</dd></div></>}
  </dl>;
}
