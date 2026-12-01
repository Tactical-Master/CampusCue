export const preferenceKeys = {
  preferences: 'campuscue-preferences',
  sensitiveMasked: 'campuscue-sensitive-masked',
  studentOverview: 'campuscue-student-overview-preferences-v1',
  studentGroups: 'campuscue-student-overview-groups-v1',
  photoWallFields: 'campuscue-photo-wall-card-fields-v1',
} as const;

export const legacyPreferenceKeys = {
  preferences: 'student-workbench-preferences',
  sensitiveMasked: 'student-workbench-sensitive-masked',
  studentOverview: 'student-overview-preferences-v1',
  studentGroups: 'student-overview-groups-v1',
  photoWallFields: 'student-photo-wall-card-fields-v1',
} as const;

export const filePreferenceKeys = [
  ...Object.values(preferenceKeys),
  ...Object.values(legacyPreferenceKeys),
] as const;

export type FilePreferenceKey = typeof filePreferenceKeys[number];
export type PreferenceKey = keyof typeof preferenceKeys;
type PreferenceValues = Record<string, unknown>;
let preferenceWrites: Promise<void> = Promise.resolve();

export function waitForPreferenceWrites(): Promise<void> {
  return preferenceWrites;
}

export function readPreference(key: PreferenceKey | typeof preferenceKeys[PreferenceKey]): string | null {
  const current = localStorage.getItem(key);
  if (current != null) return current;
  const legacyKey = Object.entries(legacyPreferenceKeys).find(
    ([name]) => preferenceKeys[name as PreferenceKey] === key,
  )?.[1];
  return legacyKey ? localStorage.getItem(legacyKey) : null;
}

function parseStoredValue(value: string): unknown {
  try { return JSON.parse(value); }
  catch { return value; }
}

function encodeValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function collectLegacyPreferences(): PreferenceValues {
  const values: PreferenceValues = {};
  filePreferenceKeys.forEach((key) => {
    const stored = localStorage.getItem(key);
    if (stored != null) values[key] = parseStoredValue(stored);
  });
  return values;
}

export function applyFilePreferences(values: PreferenceValues): void {
  filePreferenceKeys.forEach((key) => {
    const value = values[key];
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, encodeValue(value));
  });
  window.dispatchEvent(new Event('campuscue-preferences-changed'));
}

export async function fetchFilePreferences(): Promise<PreferenceValues> {
  const response = await fetch('/api/preferences', { cache: 'no-store' });
  if (!response.ok) throw new Error('无法读取文件中的显示偏好。');
  const payload = await response.json() as { values?: PreferenceValues };
  return payload.values ?? {};
}

async function writePreference(key: FilePreferenceKey, value: unknown, method: 'PATCH' | 'DELETE') {
  if (!filePreferenceKeys.includes(key)) throw new Error('不支持的偏好设置项。');
  const previous = localStorage.getItem(key);
  try {
    if (method === 'DELETE') localStorage.removeItem(key);
    else localStorage.setItem(key, encodeValue(value));
    const response = await fetch('/api/preferences', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(method === 'DELETE' ? { key } : { key, value }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(payload?.error || '偏好未能保存到文件。');
    }
    window.dispatchEvent(new Event('campuscue-preferences-changed'));
  } catch (error) {
    if (previous == null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
    const message = error instanceof TypeError ? '无法连接本地文件服务，请确认知生 CampusCue 正在运行。' : error instanceof Error ? error.message : '偏好保存失败。';
    window.dispatchEvent(new CustomEvent('campuscue-storage-error', { detail: message }));
    throw error;
  }
}

function queuePreferenceWrite(key: FilePreferenceKey, value: unknown, method: 'PATCH' | 'DELETE') {
  const write = preferenceWrites.catch(() => {}).then(() => writePreference(key, value, method));
  preferenceWrites = write;
  return write;
}

export function savePreferenceToFile(key: FilePreferenceKey, value: unknown): Promise<void> {
  return queuePreferenceWrite(key, value, 'PATCH');
}

export function removePreferenceFromFile(key: FilePreferenceKey): Promise<void> {
  return queuePreferenceWrite(key, undefined, 'DELETE');
}
