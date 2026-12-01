import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createSeedState } from '../data';
import { executeImport, undoImport, type ImportRecord } from '../lib/importEngine';
import { clearAllPhotos, clearLegacyPhotos, deletePhoto, loadAllPhotos, readLegacyPhotos, savePhoto, type PhotoCandidate } from '../lib/photoEngine';
import { applyFilePreferences, collectLegacyPreferences, fetchFilePreferences, preferenceKeys, readPreference, savePreferenceToFile, waitForPreferenceWrites } from '../lib/filePreferences';
import { classNamesEqual, normalizeClassName, validateClassDraft, type ClassDraft } from '../lib/classEngine';
import type { AppState, ClassInfo, ImportBatch, ImportMode, RiskItem, Student, TalkRecord, TodoItem } from '../types';

interface Toast { id: string; message: string; type: 'success' | 'error' | 'info' }

export interface PersistenceStatus {
  status: 'loading' | 'saving' | 'saved' | 'error';
  dataDirectory?: string;
  lastSavedAt?: string;
  error?: string;
}

interface WorkbenchContextValue {
  state: AppState;
  persistence: PersistenceStatus;
  retryStorage: () => void;
  photoUrls: Record<string, string>;
  photosLoading: boolean;
  sensitiveMasked: boolean;
  setSensitiveMasked: (masked: boolean) => void;
  toasts: Toast[];
  notify: (message: string, type?: Toast['type']) => void;
  dismissToast: (id: string) => void;
  getStudent: (studentNo: string) => Student | undefined;
  photoFor: (student: Student) => string;
  updateStudent: (student: Student, detail?: string) => void;
  addClass: (draft: ClassDraft) => string | null;
  updateClass: (id: string, draft: ClassDraft) => boolean;
  deleteClass: (id: string) => boolean;
  deleteStudents: (studentNos: string[]) => Promise<boolean>;
  addTodo: (todo: Omit<TodoItem, 'id' | 'createdAt' | 'status'> & { status?: TodoItem['status'] }) => void;
  updateTodo: (id: string, status: TodoItem['status'], result?: string) => void;
  editTodo: (id: string, details: Omit<TodoItem, 'id' | 'createdAt'>) => boolean;
  deleteTodo: (id: string) => boolean;
  addTalk: (talk: Omit<TalkRecord, 'id' | 'createdAt'>) => void;
  updateRisk: (risk: RiskItem) => void;
  addRisk: (risk: Omit<RiskItem, 'id' | 'createdAt' | 'timeline'>, note: string) => void;
  deleteRisk: (id: string) => boolean;
  importStudents: (records: ImportRecord[], mode: ImportMode, fileName: string, fileHash: string, overwrite: boolean, allowNewClasses?: boolean) => ImportBatch;
  undoBatch: (id: string) => void;
  uploadPhotos: (candidates: PhotoCandidate[]) => Promise<void>;
  removePhoto: (studentNo: string) => Promise<void>;
  addAudit: (action: string, target: string, detail: string) => void;
  resetDemo: () => Promise<void>;
  restoreBackup: (state: AppState) => void;
  setRole: (role: AppState['currentUser']['role']) => void;
  updateCurrentUser: (profile: Partial<Pick<AppState['currentUser'], 'name' | 'college' | 'office' | 'phone' | 'email'>>) => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);
const storageKey = 'campuscue-state-v1';
const legacyStorageKey = 'student-workbench-state-v1';
const privacyKey = preferenceKeys.sensitiveMasked;
const riskTagNames = new Set(['学业风险', '考勤风险', '经济困难', '心理支持', '就业风险', '行为与纪律', '学业预警', '考勤异常', '突发困难']);
const riskLevelWeight: Record<RiskItem['level'], number> = { 一般: 1, 关注: 2, 紧急: 3 };

function loadSensitiveMasked(): boolean {
  try {
    const stored = readPreference(privacyKey);
    if (stored != null) return stored !== 'false';
    const legacy = JSON.parse(readPreference(preferenceKeys.preferences) ?? '{}') as { masked?: boolean };
    return legacy.masked !== false;
  } catch { return true; }
}

function loadState(): AppState {
  try {
    const stored = localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey);
    if (stored) {
      const parsed = JSON.parse(stored) as AppState;
      if (parsed.version === 1 && Array.isArray(parsed.students) && Array.isArray(parsed.classes)) return parsed;
    }
  } catch { /* Fall back to a clean demo when local storage is unavailable. */ }
  return createSeedState();
}

interface StateEnvelope { version: 1; revision: number; updatedAt: string; state: AppState }
interface HealthResponse { mode: string; dataDirectory: string; initialized: boolean; revision: number; updatedAt?: string }

async function responseJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`);
  return payload;
}

function storageErrorMessage(error: unknown): string {
  if (error instanceof TypeError) return window.campuscueDesktop ? '无法连接知生 CampusCue 的本地文件服务，请关闭并重新打开程序。' : '无法连接本地文件服务，请确认已通过“Start CampusCue.bat”打开知生 CampusCue。';
  return error instanceof Error ? error.message : '本地文件操作失败，请稍后重试。';
}

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => createSeedState());
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photosLoading, setPhotosLoading] = useState(true);
  const [sensitiveMasked, setSensitiveMaskedState] = useState(loadSensitiveMasked);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [saveRetry, setSaveRetry] = useState(0);
  const [persistence, setPersistence] = useState<PersistenceStatus>({ status: 'loading' });
  const stateRef = useRef(state);
  const revisionRef = useRef(0);
  const lastSavedStateRef = useRef<AppState | null>(null);
  const hydratedRef = useRef(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const persistenceRef = useRef(persistence);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { persistenceRef.current = persistence; }, [persistence]);

  const notify = useCallback((message: string, type: Toast['type'] = 'success') => {
    const id = crypto.randomUUID();
    setToasts((current) => [...current, { id, message, type }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  useEffect(() => {
    const onStorageError = (event: Event) => {
      const message = (event as CustomEvent<string>).detail || '文件保存失败，请检查本地存储服务。';
      persistenceRef.current = { ...persistenceRef.current, status: 'error', error: message };
      setPersistence((current) => ({ ...current, status: 'error', error: message }));
      notify(message, 'error');
    };
    window.addEventListener('campuscue-storage-error', onStorageError);
    return () => window.removeEventListener('campuscue-storage-error', onStorageError);
  }, [notify]);

  useEffect(() => {
    let active = true;
    hydratedRef.current = false;
    const initialize = async () => {
      const initializeFiles = async () => {
      const healthResponse = await fetch('/api/health');
      const health = await responseJson<HealthResponse>(healthResponse);
      if (health.mode !== 'file-system') throw new Error('文件存储服务未启动，请通过Start CampusCue.bat打开系统。');

      const stateResponse = await fetch('/api/state');
      let envelope: StateEnvelope;
      let migrated = false;
      if (stateResponse.status === 404) {
        const legacy = loadState();
        const hasLegacyState = Boolean(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey));
        const migrationResponse = await fetch('/api/migrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: legacy, preferences: collectLegacyPreferences(), source: hasLegacyState ? 'browser' : 'seed' }),
        });
        if (migrationResponse.status === 409) envelope = await responseJson<StateEnvelope>(await fetch('/api/state'));
        else envelope = await responseJson<StateEnvelope>(migrationResponse);
        migrated = migrationResponse.status !== 409;
      } else {
        envelope = await responseJson<StateEnvelope>(stateResponse);
      }

      const preferences = await fetchFilePreferences();
      applyFilePreferences(preferences);
      if (active) setSensitiveMaskedState(loadSensitiveMasked());

      let migrationWarning = '';
      if (migrated) {
        try {
          const legacyPhotos = await readLegacyPhotos();
          for (const photo of legacyPhotos) {
            await savePhoto({ studentNo: photo.studentNo, fileName: photo.fileName, blob: photo.blob, size: photo.blob.size });
          }
          if (legacyPhotos.length) await clearLegacyPhotos();
          localStorage.removeItem(storageKey);
          localStorage.removeItem(legacyStorageKey);
        } catch {
          migrationWarning = '学生与操作记录已保存到文件；旧浏览器照片迁移未完成，请到“照片批量维护”重新上传。';
        }
      }

      const urls = await loadAllPhotos();
      if (!active) return;
      revisionRef.current = envelope.revision;
      lastSavedStateRef.current = envelope.state;
      stateRef.current = envelope.state;
      setState(envelope.state);
      setPhotoUrls(urls);
      setPhotosLoading(false);
      const savedPersistence = { status: 'saved' as const, dataDirectory: health.dataDirectory, lastSavedAt: envelope.updatedAt };
      persistenceRef.current = savedPersistence;
      setPersistence(savedPersistence);
      hydratedRef.current = true;
      setHydrated(true);
      if (migrated) notify(`已将${envelope.state.students.length}名学生及操作记录迁移到本地文件。`);
      if (migrationWarning) notify(migrationWarning, 'error');
      };
      if (navigator.locks) await navigator.locks.request('campuscue-file-storage', initializeFiles);
      else await initializeFiles();
    };
    initialize().catch((error: unknown) => {
      if (!active) return;
      setPersistence({ status: 'error', error: storageErrorMessage(error) });
      setPhotosLoading(false);
    });
    return () => { active = false; };
  }, [reloadKey, notify]);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot = state;
    if (snapshot === lastSavedStateRef.current) return;
    queueMicrotask(() => {
      persistenceRef.current = { ...persistenceRef.current, status: 'saving', error: undefined };
      setPersistence((current) => ({ ...current, status: 'saving', error: undefined }));
    });
    saveQueueRef.current = saveQueueRef.current.catch(() => {}).then(async () => {
      const response = await fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: snapshot, baseRevision: revisionRef.current }),
      });
      const envelope = await responseJson<StateEnvelope>(response);
      revisionRef.current = envelope.revision;
      lastSavedStateRef.current = snapshot;
      persistenceRef.current = { ...persistenceRef.current, status: 'saved', lastSavedAt: envelope.updatedAt, error: undefined };
      setPersistence((current) => ({ ...current, status: 'saved', lastSavedAt: envelope.updatedAt, error: undefined }));
    }).catch((error: unknown) => {
      const message = storageErrorMessage(error);
      persistenceRef.current = { ...persistenceRef.current, status: 'error', error: message };
      setPersistence((current) => ({ ...current, status: 'error', error: message }));
    });
  }, [state, hydrated, saveRetry]);

  useEffect(() => {
    const flushSave = async () => {
      if (!hydratedRef.current) return true;
      await saveQueueRef.current.catch(() => {});
      await waitForPreferenceWrites();
      return persistenceRef.current.status === 'saved';
    };
    window.__campuscueFlushSave = flushSave;
    return () => {
      if (window.__campuscueFlushSave === flushSave) delete window.__campuscueFlushSave;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const persistOnExit = () => {
      if (persistence.status !== 'saved') {
        const body = JSON.stringify({ state: stateRef.current, baseRevision: revisionRef.current });
        navigator.sendBeacon('/api/state', new Blob([body], { type: 'application/json' }));
      }
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') persistOnExit(); };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      persistOnExit();
      if (persistence.status !== 'saved') { event.preventDefault(); event.returnValue = ''; }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [hydrated, persistence.status]);

  const retryStorage = useCallback(() => {
    if (!hydratedRef.current || persistence.error?.includes('偏好')) {
      setPhotosLoading(true);
      setPersistence({ status: 'loading' });
      setReloadKey((current) => current + 1);
    } else setSaveRetry((current) => current + 1);
  }, [persistence.error]);

  const addAudit = useCallback((action: string, target: string, detail: string) => {
    setState((current) => ({
      ...current,
      audit: [{ id: crypto.randomUUID(), action, target, detail, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
  }, []);

  const getStudent = useCallback((studentNo: string) => state.students.find((student) => student.学号 === studentNo), [state.students]);
  const photoFor = useCallback((student: Student) => photoUrls[student.学号] || student.photoUrl, [photoUrls]);

  const updateStudent = useCallback((student: Student, detail = '更新学生基础信息') => {
    setState((current) => {
      const exists = current.students.some((item) => item.学号 === student.学号);
      return {
        ...current,
        students: exists ? current.students.map((item) => item.学号 === student.学号 ? student : item) : [student, ...current.students],
        audit: [{ id: crypto.randomUUID(), action: exists ? '编辑学生信息' : '新增学生信息', target: student.姓名, detail, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
      };
    });
  }, []);

  const addClass = useCallback((draft: ClassDraft) => {
    const normalized = { ...draft, name: normalizeClassName(draft.name), grade: draft.grade.trim(), major: draft.major.trim(), counselor: draft.counselor.trim() };
    const message = validateClassDraft(normalized, state.classes);
    if (message) { notify(message, 'error'); return null; }
    const classInfo: ClassInfo = { ...normalized, id: `class-${crypto.randomUUID()}` };
    setState((current) => ({
      ...current,
      classes: [...current.classes, classInfo],
      audit: [{ id: crypto.randomUUID(), action: '新增班级', target: classInfo.name, detail: `${classInfo.grade} · ${classInfo.major} · 辅导员：${classInfo.counselor}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify(`已新增班级“${classInfo.name}”。`);
    return classInfo.id;
  }, [notify, state.classes]);

  const updateClass = useCallback((id: string, draft: ClassDraft) => {
    const existing = state.classes.find((item) => item.id === id);
    if (!existing) { notify('未找到需要修改的班级，请刷新后重试。', 'error'); return false; }
    const normalized = { ...draft, name: normalizeClassName(draft.name), grade: draft.grade.trim(), major: draft.major.trim(), counselor: draft.counselor.trim() };
    const message = validateClassDraft(normalized, state.classes, id);
    if (message) { notify(message, 'error'); return false; }
    const renamed = existing.name !== normalized.name;
    setState((current) => ({
      ...current,
      classes: current.classes.map((item) => item.id === id ? { ...normalized, id } : item),
      students: renamed ? current.students.map((student) => classNamesEqual(student.班级, existing.name) ? { ...student, 班级: normalized.name } : student) : current.students,
      audit: [{ id: crypto.randomUUID(), action: '编辑班级', target: normalized.name, detail: renamed ? `班级名称由“${existing.name}”更新，并同步${current.students.filter((student) => classNamesEqual(student.班级, existing.name)).length}名学生` : '更新年级、专业或负责辅导员', actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify(renamed ? `班级已重命名，相关学生的班级信息已同步更新。` : '班级信息已更新。');
    return true;
  }, [notify, state.classes]);

  const deleteClass = useCallback((id: string) => {
    const existing = state.classes.find((item) => item.id === id);
    if (!existing) { notify('未找到需要删除的班级，请刷新后重试。', 'error'); return false; }
    const count = state.students.filter((student) => classNamesEqual(student.班级, existing.name)).length;
    if (count) { notify(`该班级仍有${count}名学生，请先调整学生班级后再删除。`, 'error'); return false; }
    setState((current) => ({
      ...current,
      classes: current.classes.filter((item) => item.id !== id),
      audit: [{ id: crypto.randomUUID(), action: '删除班级', target: existing.name, detail: '删除未关联学生的空班级', actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify(`已删除空班级“${existing.name}”。`);
    return true;
  }, [notify, state.classes, state.students]);

  const deleteStudents = useCallback(async (studentNos: string[]) => {
    const uniqueNos = Array.from(new Set(studentNos));
    const targets = state.students.filter((student) => uniqueNos.includes(student.学号));
    if (!targets.length) {
      notify('未找到需要删除的学生，请刷新后重试。', 'error');
      return false;
    }
    try {
      await Promise.all(uniqueNos.map((studentNo) => deletePhoto(studentNo)));
    } catch {
      notify('本地照片文件清理失败，档案暂未删除，请重试。', 'error');
      return false;
    }
    const deletedNos = new Set(targets.map((student) => student.学号));
    const deletedNames = targets.map((student) => student.姓名).join('、');
    setPhotoUrls((current) => {
      const next = { ...current };
      deletedNos.forEach((studentNo) => { delete next[studentNo]; });
      return next;
    });
    setState((current) => ({
      ...current,
      students: current.students.filter((student) => !deletedNos.has(student.学号)),
      risks: current.risks.filter((risk) => !deletedNos.has(risk.studentNo)),
      todos: current.todos.filter((todo) => !todo.studentNo || !deletedNos.has(todo.studentNo)),
      talks: current.talks
        .map((talk) => ({ ...talk, studentNos: talk.studentNos.filter((studentNo) => !deletedNos.has(studentNo)) }))
        .filter((talk) => talk.studentNos.length > 0),
      batches: current.batches.map((batch) => ({ ...batch, changes: batch.changes.filter((change) => !deletedNos.has(change.studentNo)) })),
      audit: [{ id: crypto.randomUUID(), action: '删除学生档案', target: deletedNames, detail: `删除${targets.length}名学生；同步清理关联风险、待办、谈话引用、照片及导入批次中的档案快照`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify(`已删除${targets.length}名学生，并清理关联业务数据。`);
    return true;
  }, [notify, state.students]);

  const addTodo = useCallback((todo: Omit<TodoItem, 'id' | 'createdAt' | 'status'> & { status?: TodoItem['status'] }) => {
    setState((current) => {
      const created: TodoItem = { ...todo, id: crypto.randomUUID(), status: todo.status ?? '待接收', createdAt: new Date().toISOString() };
      return {
        ...current,
        todos: [created, ...current.todos],
        audit: [{ id: crypto.randomUUID(), action: '新建待办', target: created.title, detail: `${created.priority}优先级；${created.dueDate}截止；来源：${created.source}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
      };
    });
  }, []);
  const updateTodo = useCallback((id: string, status: TodoItem['status'], result?: string) => {
    setState((current) => ({
      ...current,
      todos: current.todos.map((todo) => todo.id === id ? { ...todo, status, result: result ?? todo.result } : todo),
      audit: [{ id: crypto.randomUUID(), action: '更新待办状态', target: current.todos.find((todo) => todo.id === id)?.title ?? id, detail: `状态更新为${status}${result ? `；处理结果：${result}` : ''}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
  }, []);
  const editTodo = useCallback((id: string, details: Omit<TodoItem, 'id' | 'createdAt'>) => {
    const existing = state.todos.find((todo) => todo.id === id);
    const title = details.title.trim();
    if (!existing) { notify('未找到需要修改的待办，请刷新后重试。', 'error'); return false; }
    if (!title || !details.dueDate) { notify('请填写待办标题和截止日期。', 'error'); return false; }
    if (details.status === '已完成' && !details.result?.trim()) { notify('已完成待办需要填写处理结果。', 'error'); return false; }
    const next: TodoItem = { ...existing, ...details, title, source: details.source.trim(), studentNo: details.studentNo || undefined, result: details.result?.trim() || undefined };
    const changes = [
      existing.title !== next.title ? `标题：${existing.title} → ${next.title}` : '',
      existing.status !== next.status ? `状态：${existing.status} → ${next.status}` : '',
      existing.priority !== next.priority ? `优先级：${existing.priority} → ${next.priority}` : '',
      existing.dueDate !== next.dueDate ? `截止日期：${existing.dueDate} → ${next.dueDate}` : '',
      existing.type !== next.type ? `类型：${existing.type} → ${next.type}` : '',
      existing.source !== next.source ? `来源：${existing.source} → ${next.source}` : '',
      (existing.studentNo || '') !== (next.studentNo || '') ? '更新关联学生' : '',
      (existing.result || '') !== (next.result || '') ? '更新处理结果' : '',
    ].filter(Boolean).join('；');
    setState((current) => ({
      ...current,
      todos: current.todos.map((todo) => todo.id === id ? next : todo),
      audit: [{ id: crypto.randomUUID(), action: '编辑待办事项', target: next.title, detail: changes || '保存待办信息，无字段变化', actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify('待办事项已保存。');
    return true;
  }, [notify, state.todos]);
  const deleteTodo = useCallback((id: string) => {
    const existing = state.todos.find((todo) => todo.id === id);
    if (!existing) { notify('未找到需要删除的待办，请刷新后重试。', 'error'); return false; }
    setState((current) => ({
      ...current,
      todos: current.todos.filter((todo) => todo.id !== id),
      audit: [{ id: crypto.randomUUID(), action: '删除待办事项', target: existing.title, detail: `删除${existing.status}待办；保留关联学生、风险和谈话记录`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify(`已删除待办“${existing.title}”。`);
    return true;
  }, [notify, state.todos]);
  const addTalk = useCallback((talk: Omit<TalkRecord, 'id' | 'createdAt'>) => {
    setState((current) => ({
      ...current,
      talks: [{ ...talk, id: crypto.randomUUID(), createdAt: new Date().toISOString() }, ...current.talks],
      students: current.students.map((student) => talk.studentNos.includes(student.学号) ? { ...student, lastContact: talk.date.slice(0, 10) } : student),
      todos: talk.followUp ? [{ id: crypto.randomUUID(), title: talk.followUp, type: '谈话回访', studentNo: talk.studentNos[0], dueDate: talk.nextVisit ?? talk.date.slice(0, 10), status: '待接收', priority: talk.needsAttention ? '重要' : '普通', source: '谈心谈话', createdAt: new Date().toISOString() }, ...current.todos] : current.todos,
      audit: [{ id: crypto.randomUUID(), action: '新增谈话记录', target: talk.studentNos.length === 1 ? getStudentName(current, talk.studentNos[0]) : `${talk.studentNos.length}名学生`, detail: `${talk.topic}主题${talk.method}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
  }, []);
  const updateRisk = useCallback((risk: RiskItem) => {
    setState((current) => ({
      ...current,
      risks: current.risks.map((item) => item.id === risk.id ? risk : item),
      audit: [{ id: crypto.randomUUID(), action: '更新风险处置', target: risk.title, detail: `状态：${current.risks.find((item) => item.id === risk.id)?.status ?? '新建'} → ${risk.status}${risk.result ? `；结果：${risk.result}` : ''}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
  }, []);
  const addRisk = useCallback((risk: Omit<RiskItem, 'id' | 'createdAt' | 'timeline'>, note: string) => {
    setState((current) => ({
      ...current,
      risks: [{ ...risk, id: crypto.randomUUID(), createdAt: new Date().toISOString(), timeline: [{ time: new Date().toISOString(), text: note }] }, ...current.risks],
      students: current.students.map((student) => student.学号 === risk.studentNo ? { ...student, riskLevel: risk.level, tags: Array.from(new Set([...student.tags, risk.type])) } : student),
      audit: [{ id: crypto.randomUUID(), action: '新建风险事项', target: risk.title, detail: `${risk.level}风险；${note}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
  }, []);
  const deleteRisk = useCallback((id: string) => {
    const existing = state.risks.find((risk) => risk.id === id);
    if (!existing) { notify('未找到需要删除的风险事项，请刷新后重试。', 'error'); return false; }
    setState((current) => {
      const target = current.risks.find((risk) => risk.id === id) ?? existing;
      const remainingRisks = current.risks.filter((risk) => risk.id !== id);
      const remainingActive = remainingRisks.filter((risk) => risk.studentNo === target.studentNo && !['已复盘', '误报'].includes(risk.status));
      const highestLevel = remainingActive.reduce<RiskItem['level']>((highest, risk) => riskLevelWeight[risk.level] > riskLevelWeight[highest] ? risk.level : highest, '一般');
      return {
        ...current,
        risks: remainingRisks,
        students: current.students.map((student) => student.学号 === target.studentNo ? {
          ...student,
          riskLevel: highestLevel,
          tags: Array.from(new Set([...student.tags.filter((tag) => !riskTagNames.has(tag)), ...remainingActive.map((risk) => risk.type)])),
        } : student),
        audit: [{ id: crypto.randomUUID(), action: '删除风险事项', target: target.title, detail: `删除${target.status}风险；关联学生、待办、谈话和既有审计日志保留${remainingActive.length ? `；学生仍有${remainingActive.length}项处理中风险` : '；学生关注等级已恢复为一般'}`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
      };
    });
    notify(`已删除风险事项“${existing.title}”。`);
    return true;
  }, [notify, state.risks]);

  const importStudents: WorkbenchContextValue['importStudents'] = useCallback((records, mode, fileName, fileHash, overwrite, allowNewClasses = true) => {
    const result = executeImport(state, records, mode, fileName, fileHash, overwrite, allowNewClasses);
    setState(result.state);
    return result.batch;
  }, [state]);

  const undoBatch = useCallback((id: string) => {
    setState((current) => undoImport(current, id));
    notify('导入批次已撤销；可回退变更已恢复，后续修改已保留。');
  }, [notify]);

  const uploadPhotos = useCallback(async (candidates: PhotoCandidate[]) => {
    const valid = candidates.filter((candidate) => !candidate.issue);
    const records = await Promise.all(valid.map((candidate) => savePhoto(candidate)));
    const urls = Object.fromEntries(records.map((record) => [record.studentNo, `/api/photos/${encodeURIComponent(record.studentNo)}/content?v=${encodeURIComponent(record.updatedAt)}`]));
    setPhotoUrls((current) => ({ ...current, ...urls }));
    const updatedAt = new Date().toISOString();
    setState((current) => ({
      ...current,
      students: current.students.map((student) => valid.some((candidate) => candidate.studentNo === student.学号) ? { ...student, photoUpdatedAt: updatedAt } : student),
      audit: [{ id: crypto.randomUUID(), action: '批量维护学生照片', target: `${valid.length}名学生`, detail: `按学号匹配成功${valid.length}张，异常${candidates.length - valid.length}张；照片文件已保存到本地`, actor: current.currentUser.name, createdAt: updatedAt }, ...current.audit],
    }));
    notify(`已成功匹配并保存${valid.length}张照片。`);
  }, [notify]);

  const removePhoto = useCallback(async (studentNo: string) => {
    try { await deletePhoto(studentNo); }
    catch (error) { notify(error instanceof Error ? error.message : '照片文件删除失败，请重试。', 'error'); return; }
    setPhotoUrls((current) => { const next = { ...current }; delete next[studentNo]; return next; });
    setState((current) => ({
      ...current,
      students: current.students.map((student) => student.学号 === studentNo ? { ...student, photoUpdatedAt: undefined, photoUrl: '' } : student),
      audit: [{ id: crypto.randomUUID(), action: '删除学生照片', target: getStudentName(current, studentNo), detail: '经二次确认删除本地照片文件', actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit],
    }));
    notify('照片已删除，该学生已进入“照片待补”状态。');
  }, [notify]);

  const resetDemo = useCallback(async () => {
    try { await clearAllPhotos(); }
    catch (error) { notify(error instanceof Error ? error.message : '照片清理失败，演示数据未重置。', 'error'); return; }
    setPhotoUrls({});
    setState((current) => {
      const seed = createSeedState();
      const createdAt = new Date().toISOString();
      return { ...seed, audit: [{ id: crypto.randomUUID(), action: '重置演示数据', target: '全部业务数据', detail: `清除${current.students.length}名学生及关联记录，恢复${seed.students.length}名虚构学生示例`, actor: current.currentUser.name, createdAt }, ...seed.audit] };
    });
    notify('演示数据已恢复并保存到文件。');
  }, [notify]);

  const restoreBackup = useCallback((backup: AppState) => {
    setState((current) => {
      const createdAt = new Date().toISOString();
      return { ...backup, version: 1, audit: [{ id: crypto.randomUUID(), action: '恢复数据备份', target: '本地文件系统', detail: `恢复${backup.students.length}名学生、${backup.risks.length}条风险、${backup.todos.length}项待办；原数据已被覆盖`, actor: current.currentUser.name, createdAt }, ...backup.audit] };
    });
    notify('备份数据已恢复；重新打开工作台后仍会保留。');
  }, [notify]);
  const setRole = useCallback((role: AppState['currentUser']['role']) => {
    setState((current) => ({ ...current, currentUser: { ...current.currentUser, role }, audit: [{ id: crypto.randomUUID(), action: '切换演示角色', target: role, detail: `由${current.currentUser.role}切换为${role}视图`, actor: current.currentUser.name, createdAt: new Date().toISOString() }, ...current.audit] }));
    notify(`已切换为${role}视图。`, 'info');
  }, [notify]);

  const updateCurrentUser = useCallback((profile: Partial<Pick<AppState['currentUser'], 'name' | 'college' | 'office' | 'phone' | 'email'>>) => {
    const name = profile.name?.trim();
    if (!name) { notify('姓名不能为空。', 'error'); return; }
    setState((current) => {
      const next = {
        ...current.currentUser,
        name,
        college: profile.college?.trim() || current.currentUser.college,
        office: profile.office?.trim() ?? current.currentUser.office ?? '',
        phone: profile.phone?.trim() ?? current.currentUser.phone ?? '',
        email: profile.email?.trim() ?? current.currentUser.email ?? '',
        demo: false,
      };
      return {
        ...current,
        currentUser: next,
        classes: current.classes.map((item) => item.counselor === current.currentUser.name ? { ...item, counselor: next.name } : item),
        audit: [{ id: crypto.randomUUID(), action: '编辑个人资料', target: next.name, detail: `学院：${next.college}；办公室：${next.office || '未填写'}；联系方式：${next.phone || '未填写'} / ${next.email || '未填写'}`, actor: next.name, createdAt: new Date().toISOString() }, ...current.audit],
      };
    });
    notify('个人资料已保存。');
  }, [notify]);

  const setSensitiveMasked = useCallback((masked: boolean) => {
    setSensitiveMaskedState(masked);
    try {
      localStorage.setItem(privacyKey, String(masked));
      const prefs = JSON.parse(readPreference(preferenceKeys.preferences) ?? '{}') as Record<string, unknown>;
      const serialized = JSON.stringify({ ...prefs, masked });
      localStorage.setItem(preferenceKeys.preferences, serialized);
      void savePreferenceToFile(privacyKey, String(masked)).catch(() => {});
      void savePreferenceToFile(preferenceKeys.preferences, serialized).catch(() => {});
    } catch { /* The current session still honors the selected preference. */ }
    addAudit('调整敏感信息设置', state.currentUser.name, masked ? '开启敏感信息脱敏' : '关闭敏感信息脱敏');
    notify(masked ? '已开启敏感信息脱敏。' : '已关闭敏感信息脱敏，请注意周边环境。', masked ? 'success' : 'info');
  }, [notify, addAudit, state.currentUser.name]);

  const value = useMemo<WorkbenchContextValue>(() => ({
    state, persistence, retryStorage, photoUrls, photosLoading, sensitiveMasked, setSensitiveMasked, toasts, notify, dismissToast, getStudent, photoFor, updateStudent, addClass, updateClass, deleteClass, deleteStudents, addTodo,
    updateTodo, editTodo, deleteTodo, addTalk, updateRisk, addRisk, deleteRisk, importStudents, undoBatch, uploadPhotos, removePhoto,
    addAudit, resetDemo, restoreBackup, setRole, updateCurrentUser,
  }), [state, persistence, retryStorage, photoUrls, photosLoading, sensitiveMasked, setSensitiveMasked, toasts, notify, dismissToast, getStudent, photoFor, updateStudent, addClass, updateClass, deleteClass, deleteStudents, addTodo,
    updateTodo, editTodo, deleteTodo, addTalk, updateRisk, addRisk, deleteRisk, importStudents, undoBatch, uploadPhotos, removePhoto, addAudit, resetDemo, restoreBackup, setRole, updateCurrentUser]);

  if (!hydrated) return <div className="storage-loading"><div className={`page-loading ${persistence.status === 'error' ? 'storage-loading-error' : ''}`}><span />{persistence.status === 'error' ? '暂时无法读取本地文件' : '正在读取本地文件与操作记录…'}</div>{persistence.status === 'error' && <><p>{persistence.error}</p><p>请确认已通过“Start CampusCue.bat”打开系统，而不是直接双击网页文件。</p><button className="button button-primary" onClick={retryStorage}>重新连接</button></>}</div>;

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

function getStudentName(state: AppState, studentNo: string) {
  return state.students.find((student) => student.学号 === studentNo)?.姓名 ?? studentNo;
}

// oxlint-disable-next-line react/only-export-components
export function useWorkbench() {
  const context = useContext(WorkbenchContext);
  if (!context) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return context;
}
