import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from './storage.mjs';
import { createWorkbenchServer } from './server.mjs';

function sampleState() {
  return {
    version: 1,
    currentUser: { name: '接口测试辅导员', role: '辅导员', college: '体育学院' },
    students: [{ 学号: '20240001', 姓名: '接口测试学生', 班级: '测试班' }],
    classes: [], risks: [], talks: [], todos: [], batches: [], audit: [],
  };
}

test('本地 API 完成迁移、版本校验、偏好、照片和审计读写', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'workbench-api-'));
  const store = new FileStore(directory);
  const server = await createWorkbenchServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/api/health`).then((response) => response.json());
    assert.equal(health.mode, 'file-system');
    assert.equal(health.initialized, false);
    assert.equal((await fetch(`${base}/api/state`)).status, 404);

    const migration = await fetch(`${base}/api/migrate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: sampleState(), preferences: { compact: true }, source: 'browser' }),
    });
    assert.equal(migration.status, 201);
    const initial = await migration.json();
    assert.equal(initial.revision, 1);

    const next = { ...initial.state, todos: [{ id: 'todo-1', title: '接口保存测试' }] };
    const savedResponse = await fetch(`${base}/api/state`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: next, baseRevision: 1 }),
    });
    assert.equal(savedResponse.status, 200);
    assert.equal((await savedResponse.json()).revision, 2);
    assert.equal((await fetch(`${base}/api/state`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: next, baseRevision: 1 }),
    })).status, 409);

    const preferenceResponse = await fetch(`${base}/api/preferences`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'student-overview-preferences-v1', value: { pageSize: 50 } }),
    });
    assert.equal(preferenceResponse.status, 200);
    assert.deepEqual((await fetch(`${base}/api/preferences`).then((response) => response.json())).values['student-overview-preferences-v1'], { pageSize: 50 });

    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('api-photo')]);
    const upload = await fetch(`${base}/api/photos/20240001`, {
      method: 'POST', headers: { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('测试.png') }, body: png,
    });
    assert.equal(upload.status, 201);
    assert.match((await upload.json()).item.storedName, /^[a-f0-9]{64}\.png$/);
    const photo = await fetch(`${base}/api/photos/20240001/content`);
    assert.equal(photo.status, 200);
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
    assert.equal((await fetch(`${base}/api/photos/20240001`, { method: 'DELETE' })).status, 200);

    const audit = await fetch(`${base}/api/audit`).then((response) => response.json());
    assert.ok(audit.total >= 2);
    assert.equal(audit.items[0].action, '系统数据变更');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
