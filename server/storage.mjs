import { createHash, randomUUID } from 'node:crypto';
import { appendFile, copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const preferenceKeys = new Set([
  'campuscue-preferences',
  'campuscue-sensitive-masked',
  'campuscue-student-overview-preferences-v1',
  'campuscue-student-overview-groups-v1',
  'campuscue-photo-wall-card-fields-v1',
  'student-workbench-preferences',
  'student-workbench-sensitive-masked',
  'student-overview-preferences-v1',
  'student-overview-groups-v1',
  'student-photo-wall-card-fields-v1',
]);

const stateCollections = ['currentUser', 'students', 'classes', 'risks', 'talks', 'todos', 'batches'];
const maxPhotoSize = 5 * 1024 * 1024;

export class StorageError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'StorageError';
    this.status = status;
  }
}

export class ConflictError extends StorageError {
  constructor(message) {
    super(message, 409);
    this.name = 'ConflictError';
  }
}

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new StorageError(`文件读取失败：${path.basename(file)}`);
  }
}

async function atomicWrite(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, 'utf8');
    try { await copyFile(file, `${file}.bak`); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await rename(temporary, file);
  } catch {
    try { await unlink(temporary); } catch { /* The temporary file may already have been moved. */ }
    throw new StorageError(`文件写入失败：${path.basename(file)}`);
  }
}

async function atomicWriteBinary(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents);
    await rename(temporary, file);
  } catch {
    try { await unlink(temporary); } catch { /* The temporary file may already have been moved. */ }
    throw new StorageError(`文件写入失败：${path.basename(file)}`);
  }
}

function validateState(state) {
  if (!state || state.version !== 1 || !state.currentUser || typeof state.currentUser.name !== 'string') {
    throw new StorageError('工作台数据结构不完整', 400);
  }
  for (const key of ['students', 'classes', 'risks', 'talks', 'todos', 'audit', 'batches']) {
    if (!Array.isArray(state[key])) throw new StorageError(`工作台数据缺少${key}列表`, 400);
  }
  return state;
}

function fingerprint(state) {
  return JSON.stringify(Object.fromEntries(stateCollections.map((key) => [key, state[key]])));
}

function extensionFor(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  throw new StorageError('仅支持 JPG、JPEG、PNG 照片', 400);
}

function validatePhoto(buffer, mime) {
  if (!buffer.length) throw new StorageError('照片文件为空', 400);
  if (buffer.length > maxPhotoSize) throw new StorageError('照片不能超过5MB', 400);
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if ((mime === 'image/jpeg' && !jpeg) || (mime === 'image/png' && !png)) {
    throw new StorageError('照片内容与文件格式不一致', 400);
  }
}

export class FileStore {
  constructor(dataDirectory) {
    this.dataDirectory = path.resolve(dataDirectory);
    this.stateFile = path.join(this.dataDirectory, 'state.json');
    this.preferencesFile = path.join(this.dataDirectory, 'preferences.json');
    this.auditFile = path.join(this.dataDirectory, 'audit.jsonl');
    this.photosDirectory = path.join(this.dataDirectory, 'photos');
    this.photosFile = path.join(this.photosDirectory, 'manifest.json');
    this.queue = Promise.resolve();
    this.auditIds = new Set();
    this.ready = this.initialize();
  }

  async initialize() {
    await mkdir(this.photosDirectory, { recursive: true });
    await this.loadAuditIds();
    const envelope = await readJson(this.stateFile);
    if (envelope?.state) await this.syncAudit(envelope.state, null, false);
  }

  enqueue(operation) {
    const result = this.queue.then(operation, operation);
    this.queue = result.catch(() => {});
    return result;
  }

  async loadAuditIds() {
    try {
      const lines = (await readFile(this.auditFile, 'utf8')).split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        try { this.auditIds.add(JSON.parse(line).id); } catch { /* Preserve malformed lines without discarding the audit file. */ }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw new StorageError('操作日志读取失败');
    }
  }

  async appendAudit(entries) {
    const unique = entries.filter((entry) => entry?.id && !this.auditIds.has(entry.id));
    if (!unique.length) return;
    await appendFile(this.auditFile, unique.map((entry) => JSON.stringify(entry)).join('\n') + '\n', 'utf8');
    unique.forEach((entry) => this.auditIds.add(entry.id));
  }

  async syncAudit(state, previous, detectUnclassified) {
    const incoming = state.audit.filter((entry) => entry?.id && !this.auditIds.has(entry.id)).reverse();
    await this.appendAudit(incoming);
    if (previous && detectUnclassified && !incoming.length && fingerprint(previous) !== fingerprint(state)) {
      const changed = stateCollections.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(state[key]));
      await this.appendAudit([{
        id: randomUUID(),
        action: '系统数据变更',
        target: '工作台数据',
        detail: `变更模块：${changed.join('、') || '未知模块'}`,
        actor: state.currentUser.name,
        createdAt: new Date().toISOString(),
      }]);
    }
  }

  getState() {
    return this.enqueue(async () => {
      const envelope = await readJson(this.stateFile);
      return envelope?.state ? envelope : null;
    });
  }

  initializeState(state, preferences = {}, source = 'browser') {
    return this.enqueue(async () => {
      const existing = await readJson(this.stateFile);
      if (existing?.state) throw new ConflictError('文件数据已经初始化，浏览器旧数据未覆盖现有文件。');
      validateState(state);
      const createdAt = new Date().toISOString();
      const initialized = {
        ...state,
        audit: [{
          id: randomUUID(),
          action: source === 'browser' ? '迁移浏览器数据' : '初始化工作台',
          target: '本地文件系统',
          detail: `已保存${state.students.length}名学生、${state.classes.length}个班级及全部业务记录`,
          actor: state.currentUser.name,
          createdAt,
        }, ...state.audit],
      };
      const envelope = { version: 1, revision: 1, updatedAt: createdAt, state: initialized };
      await atomicWrite(this.stateFile, JSON.stringify(envelope, null, 2));
      await this.syncAudit(initialized, null, false);
      if (Object.keys(preferences).length) await this.writePreferences(preferences);
      return envelope;
    });
  }

  saveState(state, baseRevision) {
    return this.enqueue(async () => {
      validateState(state);
      const previousEnvelope = await readJson(this.stateFile);
      if (!previousEnvelope?.state) throw new ConflictError('本地数据尚未初始化，请重新打开工作台。');
      if (!Number.isInteger(baseRevision) || previousEnvelope.revision !== baseRevision) {
        throw new ConflictError('数据已被另一个窗口修改，请刷新页面后再操作，避免覆盖新数据。');
      }
      await this.syncAudit(state, previousEnvelope.state, true);
      const envelope = {
        version: 1,
        revision: previousEnvelope.revision + 1,
        updatedAt: new Date().toISOString(),
        state,
      };
      await atomicWrite(this.stateFile, JSON.stringify(envelope, null, 2));
      return envelope;
    });
  }

  async readPreferences() {
    const envelope = await readJson(this.preferencesFile, { version: 1, values: {} });
    return envelope.values ?? {};
  }

  getPreferences() {
    return this.enqueue(() => this.readPreferences());
  }

  async writePreferences(values) {
    await atomicWrite(this.preferencesFile, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), values }, null, 2));
  }

  savePreference(key, value) {
    return this.enqueue(async () => {
      if (!preferenceKeys.has(key)) throw new StorageError('不支持的偏好设置项', 400);
      const values = await this.readPreferences();
      await this.writePreferences({ ...values, [key]: value });
      return { key, value, updatedAt: new Date().toISOString() };
    });
  }

  removePreference(key) {
    return this.enqueue(async () => {
      if (!preferenceKeys.has(key)) throw new StorageError('不支持的偏好设置项', 400);
      const values = await this.readPreferences();
      delete values[key];
      await this.writePreferences(values);
      return { key, removed: true };
    });
  }

  async readPhotoManifest() {
    const manifest = await readJson(this.photosFile, { version: 1, items: {} });
    return manifest.items ?? {};
  }

  getPhotos() {
    return this.enqueue(async () => {
      const items = await this.readPhotoManifest();
      return Object.values(items).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    });
  }

  savePhoto(studentNo, fileName, mime, buffer) {
    return this.enqueue(async () => {
      if (!studentNo || studentNo.length > 100) throw new StorageError('学生标识无效', 400);
      const envelope = await readJson(this.stateFile);
      if (!envelope?.state.students.some((student) => student.学号 === studentNo)) throw new StorageError('学生不存在，照片未保存', 404);
      validatePhoto(buffer, mime);
      const extension = extensionFor(mime);
      const storedName = `${createHash('sha256').update(studentNo).digest('hex')}.${extension}`;
      const file = path.join(this.photosDirectory, storedName);
      await atomicWriteBinary(file, buffer);
      const updatedAt = new Date().toISOString();
      const record = {
        studentNo,
        fileName: String(fileName || `photo.${extension}`).slice(0, 255),
        storedName,
        mime,
        size: buffer.length,
        updatedAt,
      };
      const items = await this.readPhotoManifest();
      items[studentNo] = record;
      await atomicWrite(this.photosFile, JSON.stringify({ version: 1, items }, null, 2));
      return record;
    });
  }

  getPhoto(studentNo) {
    return this.enqueue(async () => {
      const items = await this.readPhotoManifest();
      const record = items[studentNo];
      if (!record) throw new StorageError('照片不存在', 404);
      try {
        return { record, buffer: await readFile(path.join(this.photosDirectory, record.storedName)) };
      } catch (error) {
        if (error.code === 'ENOENT') throw new StorageError('照片文件缺失', 404);
        throw error;
      }
    });
  }

  deletePhoto(studentNo) {
    return this.enqueue(async () => {
      const items = await this.readPhotoManifest();
      const record = items[studentNo];
      if (!record) return false;
      try { await unlink(path.join(this.photosDirectory, record.storedName)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      delete items[studentNo];
      await atomicWrite(this.photosFile, JSON.stringify({ version: 1, items }, null, 2));
      return true;
    });
  }

  clearPhotos() {
    return this.enqueue(async () => {
      const items = await this.readPhotoManifest();
      await Promise.all(Object.values(items).map(async (record) => {
        try { await unlink(path.join(this.photosDirectory, record.storedName)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }));
      await atomicWrite(this.photosFile, JSON.stringify({ version: 1, items: {} }, null, 2));
      return Object.keys(items).length;
    });
  }

  getAllAudit() {
    return this.enqueue(async () => {
      try {
        const lines = (await readFile(this.auditFile, 'utf8')).split(/\r?\n/).filter(Boolean);
        return lines.flatMap((line) => {
          try { return [JSON.parse(line)]; }
          catch { return []; }
        }).reverse();
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw new StorageError('操作日志读取失败');
      }
    });
  }

  async health() {
    const envelope = await readJson(this.stateFile);
    const [audit, photos] = await Promise.all([this.getAllAudit(), this.getPhotos()]);
    return {
      ok: true,
      mode: 'file-system',
      dataDirectory: this.dataDirectory,
      initialized: !!envelope?.state,
      revision: envelope?.revision ?? 0,
      updatedAt: envelope?.updatedAt ?? null,
      auditCount: audit.length,
      photoCount: photos.length,
    };
  }
}
