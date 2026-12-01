import JSZip from 'jszip';
import type { Student } from '../types';

export type PhotoMatchType = '学号' | '姓名' | '身份证号';

export interface PhotoMatch {
  studentNo: string;
  matchType?: PhotoMatchType;
  issue?: string;
}

export interface PhotoCandidate {
  studentNo: string;
  fileName: string;
  blob: Blob;
  size: number;
  matchType?: PhotoMatchType;
  issue?: string;
  previewUrl?: string;
}

const supported = ['jpg', 'jpeg', 'png'];
const maxSize = 5 * 1024 * 1024;

function fileBaseName(fileName: string): string {
  return fileName.split('/').pop()?.replace(/\.[^.]+$/, '').trim() ?? '';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsIdentifier(base: string, value: string): boolean {
  return new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(value)}(?:$|[^A-Za-z0-9])`, 'i').test(base);
}

export function identify(fileName: string): string {
  const base = fileBaseName(fileName);
  return /^\d{6,20}$/.exec(base)?.[0] ?? /(?:^|[_\-\s])(\d{6,20})(?:$|[_\-\s])/.exec(base)?.[1] ?? '';
}

function findMatchedName(base: string, students: Student[]): string {
  const normalizedBase = base.toLocaleLowerCase('zh-CN');
  const names = [...new Set(students.map((student) => student.姓名.trim()).filter(Boolean))]
    .sort((left, right) => right.length - left.length);
  return names.find((name) => normalizedBase === name.toLocaleLowerCase('zh-CN') || base.includes(name)) ?? '';
}

export function matchPhoto(fileName: string, students: Student[]): PhotoMatch {
  const base = fileBaseName(fileName);
  if (!base) return { studentNo: '', issue: '文件名为空，无法匹配学生。' };

  const normalizedBase = base.toLocaleLowerCase('zh-CN');
  const studentNoMatches = students.filter((student) => student.学号 && (
    student.学号.toLocaleLowerCase('zh-CN') === normalizedBase || containsIdentifier(base, student.学号)
  ));
  const idMatches = students.filter((student) => student.身份证号 && (
    student.身份证号.toLocaleLowerCase('zh-CN') === normalizedBase || containsIdentifier(base, student.身份证号)
  ));
  const strongMatches = [...studentNoMatches, ...idMatches];
  const strongStudentNos = [...new Set(strongMatches.map((student) => student.学号))];

  if (strongStudentNos.length > 1) {
    return {
      studentNo: '',
      issue: `文件名中的学号或身份证号指向不同学生（${strongStudentNos.join('、')}），请核对。`,
    };
  }
  if (strongStudentNos.length === 1) {
    const matchedName = findMatchedName(base, students);
    const nameMatches = matchedName ? students.filter((student) => student.姓名.trim() === matchedName) : [];
    if (nameMatches.length && !nameMatches.some((student) => student.学号 === strongStudentNos[0])) {
      return {
        studentNo: '',
        issue: `文件名中的学号或身份证号与姓名“${matchedName}”指向不同学生，请核对。`,
      };
    }
    return {
      studentNo: strongStudentNos[0],
      matchType: studentNoMatches.length ? '学号' : '身份证号',
    };
  }

  const matchedName = findMatchedName(base, students);
  if (!matchedName) return { studentNo: '', issue: '文件名未匹配到学号、姓名或身份证号，请检查命名。' };

  const nameMatches = students.filter((student) => student.姓名.trim() === matchedName);
  if (nameMatches.length > 1) {
    return {
      studentNo: '',
      issue: `姓名“${matchedName}”对应多名学生，请改用学号或身份证号命名。`,
    };
  }
  return { studentNo: nameMatches[0].学号, matchType: '姓名' };
}

async function validateBlob(candidate: PhotoCandidate): Promise<PhotoCandidate> {
  const extension = candidate.fileName.split('.').pop()?.toLowerCase() ?? '';
  if (!supported.includes(extension)) return { ...candidate, issue: '仅支持 JPG、JPEG、PNG 格式。' };
  if (candidate.size > maxSize) return { ...candidate, issue: '照片超过5MB，请压缩后重新上传。' };
  if (!candidate.blob.size) return { ...candidate, issue: '照片文件为空或无法读取。' };
  try {
    const bitmap = await createImageBitmap(candidate.blob);
    bitmap.close();
    return candidate;
  } catch {
    return { ...candidate, issue: '照片无法解码，请检查文件是否损坏。' };
  }
}

function checkStudent(candidate: PhotoCandidate, students: Student[], replaceExisting: boolean): PhotoCandidate {
  if (candidate.issue) return candidate;
  if (!candidate.studentNo) return { ...candidate, issue: '文件名未匹配到学号、姓名或身份证号，请检查命名。' };
  const student = students.find((item) => item.学号 === candidate.studentNo);
  if (!student) return { ...candidate, issue: `系统中不存在学号 ${candidate.studentNo}。` };
  if (student.photoUpdatedAt && !replaceExisting) return { ...candidate, issue: '该学生已有上传照片，默认不覆盖；如需替换请勾选覆盖选项。' };
  return candidate;
}

export async function processPhotoFiles(files: File[], students: Student[], replaceExisting: boolean): Promise<PhotoCandidate[]> {
  const seen = new Set<string>();
  const candidates: PhotoCandidate[] = [];
  for (const file of files) {
    const match = matchPhoto(file.name, students);
    let candidate = await validateBlob({ ...match, fileName: file.name, blob: file, size: file.size });
    if (!candidate.issue && candidate.studentNo) {
      if (seen.has(candidate.studentNo)) candidate = { ...candidate, issue: `同一学生（${candidate.studentNo}）存在多张照片，请核对。` };
      else seen.add(candidate.studentNo);
    }
    candidates.push(checkStudent(candidate, students, replaceExisting));
  }
  return candidates;
}

export async function processPhotoArchive(file: File, students: Student[], replaceExisting: boolean): Promise<PhotoCandidate[]> {
  if (file.size > 100 * 1024 * 1024) throw new Error('照片压缩包不能超过100MB，请拆分后上传。');
  const zip = await JSZip.loadAsync(file);
  const files = Object.values(zip.files).filter((entry) => !entry.dir && !entry.name.includes('__MACOSX'));
  if (!files.length) throw new Error('压缩包中没有可读取的照片文件。');
  const seen = new Set<string>();
  const candidates: PhotoCandidate[] = [];
  for (const entry of files) {
    const blob = await entry.async('blob');
    const match = matchPhoto(entry.name, students);
    let candidate = await validateBlob({ ...match, fileName: entry.name, blob, size: blob.size });
    if (!candidate.issue && candidate.studentNo) {
      if (seen.has(candidate.studentNo)) candidate = { ...candidate, issue: `压缩包内同一学生（${candidate.studentNo}）存在多张照片。` };
      else seen.add(candidate.studentNo);
    }
    candidates.push(checkStudent(candidate, students, replaceExisting));
  }
  return candidates;
}

export interface PhotoStorageRecord {
  studentNo: string;
  fileName: string;
  storedName: string;
  mime: string;
  size: number;
  updatedAt: string;
}

interface LegacyPhotoRecord {
  studentNo: string;
  blob: Blob;
  fileName: string;
}

async function photoRequest(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || '照片文件服务暂时不可用。');
  }
  return response;
}

export async function savePhoto(candidate: PhotoCandidate): Promise<PhotoStorageRecord> {
  const mime = candidate.blob.type || (candidate.fileName.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  const response = await photoRequest(`/api/photos/${encodeURIComponent(candidate.studentNo)}`, {
    method: 'POST',
    headers: { 'Content-Type': mime, 'X-File-Name': encodeURIComponent(candidate.fileName) },
    body: candidate.blob,
  });
  const payload = await response.json() as { item: PhotoStorageRecord };
  return payload.item;
}

export async function clearAllPhotos(): Promise<void> {
  await photoRequest('/api/photos', { method: 'DELETE' });
}

export async function loadAllPhotos(): Promise<Record<string, string>> {
  const response = await photoRequest('/api/photos');
  const payload = await response.json() as { items: PhotoStorageRecord[] };
  return Object.fromEntries(payload.items.map((record) => [record.studentNo, `/api/photos/${encodeURIComponent(record.studentNo)}/content?v=${encodeURIComponent(record.updatedAt)}`]));
}

export async function deletePhoto(studentNo: string): Promise<void> {
  await photoRequest(`/api/photos/${encodeURIComponent(studentNo)}`, { method: 'DELETE' });
}

const legacyDatabaseName = 'student-workbench-photos';
function openLegacyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(legacyDatabaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('photos')) request.result.createObjectStore('photos', { keyPath: 'studentNo' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readLegacyPhotos(): Promise<LegacyPhotoRecord[]> {
  if (!('indexedDB' in window)) return [];
  const database = await openLegacyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('photos', 'readonly').objectStore('photos').getAll();
      request.onsuccess = () => resolve(request.result as LegacyPhotoRecord[]);
      request.onerror = () => reject(request.error);
    });
  } finally { database.close(); }
}

export async function clearLegacyPhotos(): Promise<void> {
  if (!('indexedDB' in window)) return;
  const database = await openLegacyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('photos', 'readwrite');
      transaction.objectStore('photos').clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { database.close(); }
}
