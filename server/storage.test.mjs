import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ConflictError, FileStore } from './storage.mjs';

function sampleState() {
  return {
    version: 1,
    currentUser: { name: '测试辅导员', role: '辅导员', college: '体育学院' },
    students: [{ 学号: '20240001', 姓名: '测试学生', 班级: '测试班' }],
    classes: [], risks: [], talks: [], todos: [], batches: [], audit: [],
  };
}

async function withStore(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'workbench-store-'));
  try { await run(new FileStore(directory), directory); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

test('初始化、版本冲突和操作日志持久化', async () => withStore(async (store) => {
  const initial = await store.initializeState(sampleState(), { compact: true }, 'browser');
  assert.equal(initial.revision, 1);
  assert.equal(initial.state.audit[0].action, '迁移浏览器数据');
  assert.deepEqual(await store.getPreferences(), { compact: true });

  const next = { ...initial.state, todos: [{ id: 'todo-1', title: '文件保存测试' }], audit: [{ id: 'audit-1', action: '新建待办', target: '文件保存测试', detail: '测试', actor: '测试辅导员', createdAt: new Date().toISOString() }, ...initial.state.audit] };
  const saved = await store.saveState(next, 1);
  assert.equal(saved.revision, 2);
  assert.equal((await store.getAllAudit())[0].id, 'audit-1');
  await assert.rejects(store.saveState(next, 1), ConflictError);
  assert.equal((await store.health()).auditCount, 2);
}));

test('偏好设置按文件保存且可恢复默认', async () => withStore(async (store) => {
  await store.initializeState(sampleState());
  await store.savePreference('student-overview-preferences-v1', { pageSize: 100 });
  assert.deepEqual((await store.getPreferences())['student-overview-preferences-v1'], { pageSize: 100 });
  await store.removePreference('student-overview-preferences-v1');
  assert.equal((await store.getPreferences())['student-overview-preferences-v1'], undefined);
}));

test('照片使用安全文件名保存到数据目录', async () => withStore(async (store, directory) => {
  await store.initializeState(sampleState());
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('photo')]);
  const record = await store.savePhoto('20240001', '../原始照片.png', 'image/png', png);
  assert.match(record.storedName, /^[a-f0-9]{64}\.png$/);
  assert.equal((await store.getPhoto('20240001')).buffer.equals(png), true);
  assert.equal((await store.getPhotos()).length, 1);
  assert.equal(await store.deletePhoto('20240001'), true);
  assert.equal((await store.getPhotos()).length, 0);
  assert.equal(await readFile(path.join(directory, 'photos', 'manifest.json'), 'utf8').then((text) => text.includes('20240001')), false);
}));

test('审计日志不受界面500条限制', async () => withStore(async (store) => {
  const initial = await store.initializeState(sampleState());
  const entries = Array.from({ length: 600 }, (_, index) => ({ id: `bulk-${index}`, action: '批量测试', target: String(index), detail: '', actor: '测试辅导员', createdAt: new Date().toISOString() }));
  await store.saveState({ ...initial.state, audit: [...entries, ...initial.state.audit] }, 1);
  assert.equal((await store.getAllAudit()).length, 601);
}));
