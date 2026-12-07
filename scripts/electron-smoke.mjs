import { _electron as electron } from 'playwright-core';
import { mkdir, readFile, rm, writeFile, access, cp, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { build: { buildVersion: expectedVersion } } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const portableDirectory = process.env.SMOKE_PORTABLE_DIR ? path.resolve(process.env.SMOKE_PORTABLE_DIR) : undefined;
const executable = process.env.SMOKE_EXECUTABLE
  ? path.resolve(process.env.SMOKE_EXECUTABLE)
  : portableDirectory ? path.join(portableDirectory, 'CampusCue.exe') : undefined;
const qaAppData = path.join(root, '.tmp', 'electron-qa-appdata');
const qaRoaming = path.join(qaAppData, 'Roaming');
const qaLocal = path.join(qaAppData, 'Local');
const testData = path.join(qaLocal, 'CampusCue', 'Cache', 'data');
const legacyData = path.join(qaAppData, 'LegacyApp', 'data');
const programDirectory = portableDirectory || (executable ? path.dirname(executable) : root);

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function fingerprintDirectory(directory) {
  if (!(await exists(directory))) return null;
  const hash = createHash('sha256');
  async function visit(current, relative = '') {
    const entries = (await readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const archivePath = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await visit(absolute, archivePath);
      else if (entry.isFile()) {
        hash.update(archivePath);
        hash.update(await readFile(absolute));
      }
    }
  }
  await visit(directory);
  return hash.digest('hex');
}

const programDataDirectory = path.join(programDirectory, 'data');
const programDataBefore = await fingerprintDirectory(programDataDirectory);

await rm(qaAppData, { recursive: true, force: true });
await rm(testData, { recursive: true, force: true });
await mkdir(legacyData, { recursive: true });
const screenshotDirectory = path.join(qaAppData, 'screenshots');
await mkdir(screenshotDirectory, { recursive: true });
const legacyState = {
  version: 1,
  state: {
    currentUser: { name: '旧数据不应自动导入', role: '辅导员', college: '旧数据测试学院' },
    students: [{ 姓名: '旧数据不应自动导入', 学号: 'LEGACY-001', 班级: '旧数据测试班级' }],
    classes: [{ id: 'legacy', name: '旧数据测试班级', grade: '旧数据测试年级', major: '测试专业', counselor: '旧数据不应自动导入' }],
    risks: [], talks: [], todos: [], audit: [], batches: [],
  },
};
await writeFile(path.join(legacyData, 'state.json'), JSON.stringify(legacyState), 'utf8');

const env = portableDirectory
  ? { ...process.env, APPDATA: qaRoaming, LOCALAPPDATA: qaLocal, PORTABLE_EXECUTABLE_DIR: portableDirectory }
  : { ...process.env, APPDATA: qaRoaming, LOCALAPPDATA: qaLocal };
env.CAMPUSCUE_CACHE_DIR = path.join(qaLocal, 'CampusCue', 'Cache');
delete env.CAMPUSCUE_DATA_DIR;
if (!portableDirectory) delete env.PORTABLE_EXECUTABLE_DIR;

const profile = path.join(root, '.tmp', `electron-profile-${Date.now()}-${Math.random().toString(36).slice(2)}`);

async function launch() {
  const instance = await electron.launch({
    executablePath: executable,
    args: [executable ? '' : root, `--user-data-dir=${profile}`].filter(Boolean),
    cwd: portableDirectory || root,
    env,
    timeout: 30000,
  });
  instance.process().stdout?.on('data', (data) => console.log('[electron]', data.toString()));
  instance.process().stderr?.on('data', (data) => console.error('[electron]', data.toString()));
  return instance;
}

let app = await launch();
console.log('Electron launched');
let window = await app.firstWindow();
window.on('console', (message) => console.log('[renderer]', message.type(), message.text(), message.location().url));
window.on('pageerror', (error) => console.error('[renderer error]', error));
window.on('response', (response) => { if (response.status() >= 400) console.error('[renderer HTTP]', response.status(), response.url()); });
await window.waitForSelector('.app-shell', { timeout: 30000 });
await window.locator('main h1').first().waitFor({ timeout: 30000 });
await window.locator('.test-data-notice').waitFor({ timeout: 30000 });
const initial = await window.evaluate(async () => {
  const envelope = await (await fetch('/api/state')).json();
  return {
    title: document.title,
    desktop: Boolean(window.campuscueDesktop),
    desktopVersion: window.campuscueDesktop?.version,
    students: envelope.state.students.length,
    userName: envelope.state.currentUser.name,
    allTestStudents: envelope.state.students.every((student) => student.姓名.startsWith('测试学生') && student.学号.startsWith('TEST-')),
    legacyPresent: envelope.state.students.some((student) => student.学号 === 'LEGACY-001'),
    health: await (await fetch('/api/health')).json(),
  };
});
if (initial.title !== '知生 CampusCue · 学生工作门户' || !initial.desktop || initial.desktopVersion !== expectedVersion || initial.students !== 24 || initial.userName !== '测试管理员' || !initial.allTestStudents || initial.legacyPresent || initial.health.photoCount !== 0) {
  throw new Error(`Clean test-data initialization failed: ${JSON.stringify(initial)}`);
}
const normalizePath = (value) => path.resolve(value).toLowerCase();
if (normalizePath(initial.health.dataDirectory) !== normalizePath(testData)) throw new Error(`数据未写入隔离缓存目录：${initial.health.dataDirectory}`);
if (!programDataBefore && (await exists(programDataDirectory))) throw new Error(`测试运行后在程序目录创建了数据文件夹：${programDirectory}`);

await window.screenshot({ path: path.join(screenshotDirectory, 'desktop-preview.png') });
await window.locator('.window-titlebar').waitFor({ timeout: 10000 });
const titlebarLayout = await window.evaluate(() => {
  const titlebar = document.querySelector('.window-titlebar').getBoundingClientRect();
  const topbar = document.querySelector('.topbar').getBoundingClientRect();
  return { titlebarBottom: titlebar.bottom, topbarTop: topbar.top };
});
if (Math.abs(titlebarLayout.topbarTop - titlebarLayout.titlebarBottom) > 1) throw new Error(`标题栏与顶部导航分离：${JSON.stringify(titlebarLayout)}`);
await window.evaluate(() => { document.querySelector('.main-shell').scrollTop = 320; });
await window.waitForFunction(() => {
  const titlebar = document.querySelector('.window-titlebar').getBoundingClientRect();
  const topbar = document.querySelector('.topbar').getBoundingClientRect();
  return Math.abs(topbar.top - titlebar.bottom) <= 1;
});
await window.evaluate(() => { document.querySelector('.main-shell').scrollTop = 0; });
if (await window.locator('.window-control').count() !== 3) throw new Error('自定义窗口控件不完整。');
await window.getByRole('button', { name: '最大化窗口' }).click();
await window.getByRole('button', { name: '还原窗口' }).waitFor({ timeout: 10000 });
if (!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMaximized()))) throw new Error('最大化窗口失败。');
await window.getByRole('button', { name: '还原窗口' }).click();
await window.getByRole('button', { name: '最大化窗口' }).waitFor({ timeout: 10000 });

try {
  for (const route of ['todos', 'talks', 'risks', 'students', 'photos', 'recognition', 'import', 'photo-manager', 'analytics', 'settings']) {
    await window.evaluate((route) => { window.location.hash = `/${route}`; }, route);
    await window.locator('.page-header h1').waitFor({ timeout: 10000 });
    if (await window.locator('.page-eyebrow').count()) throw new Error(`页面 ${route} 仍有英文眉题。`);
  }
} catch (error) {
  await app.close();
  throw error;
}
await window.locator('.settings-nav').getByRole('button', { name: '关于' }).click();
await window.locator('.about-title-line').getByRole('button', { name: '检查更新', exact: true }).waitFor({ timeout: 10000 });
await window.locator('.about-content').waitFor({ timeout: 10000 });
const about = await window.evaluate(() => ({
  title: document.querySelector('.about-title-line h2')?.textContent,
  version: document.querySelector('.about-title-line .badge')?.textContent,
  desktopVersion: window.campuscueDesktop?.version,
  runtime: window.campuscueDesktop?.runtime,
  featureCount: document.querySelectorAll('.about-feature-list li').length,
  tabCount: document.querySelectorAll('.settings-nav > button').length,
}));
if (about.title !== '知生' || about.version !== `v${expectedVersion}` || about.desktopVersion !== expectedVersion || about.featureCount !== 6 || about.tabCount !== 5 || !about.runtime?.electron) {
  throw new Error(`关于板块信息不完整：${JSON.stringify(about)}`);
}
const github = await window.evaluate(() => {
  const section = document.querySelector('section[aria-labelledby="about-github-title"]');
  if (!section || !section.getClientRects().length) return null;
  return {
    maintainer: ['ZhaoGongZi', 'Tactical-Master'].every((value) => section.textContent.includes(value)),
    hasAccessNotice: /私有仓库|需登录|有访问权限/.test(section.textContent),
    links: Array.from(section.querySelectorAll('a'), (link) => ({
      href: link.href,
      opensExternally: link.target === '_blank' && link.relList.contains('noopener'),
    })),
  };
});
if (!github?.maintainer || github.hasAccessNotice || ![
  'https://github.com/Tactical-Master',
  'https://github.com/Tactical-Master/CampusCue',
].every((href) => github.links.some((link) => link.href === href && link.opensExternally))) {
  await app.close();
  throw new Error(`关于页面未正确显示维护者及 GitHub 链接：${JSON.stringify(github)}`);
}
await window.screenshot({ path: path.join(screenshotDirectory, 'about-preview.png') });
await window.evaluate(() => {
  const shell = document.querySelector('.main-shell');
  shell.scrollTop = shell.scrollHeight;
});
await window.screenshot({ path: path.join(screenshotDirectory, 'about-preview-bottom.png') });
await window.evaluate(() => { document.querySelector('.main-shell').scrollTop = 0; });
await window.locator('.about-hero-actions').getByRole('button', { name: '数据与备份', exact: true }).click();
await window.locator('.file-storage-panel').waitFor({ timeout: 10000 });
await window.locator('.nav-item').filter({ hasText: '工作台首页' }).click();

await window.locator('.user-menu-button').click();
await window.getByRole('switch', { name: '敏感信息受控' }).click();
await window.waitForFunction(async () => document.querySelector('.storage-note')?.textContent?.includes('已保存'));
const changed = await window.evaluate(async () => (await (await fetch('/api/state')).json()).state.audit[0]?.action);
if (changed !== '调整敏感信息设置') throw new Error(`Expected audit record, got ${changed}`);
const persisted = changed;
await window.locator('main h1').first().waitFor({ timeout: 30000 });
await window.screenshot({ path: path.join(screenshotDirectory, 'desktop-preview-restarted.png') });

const riskBefore = await window.evaluate(async () => {
  const current = (await (await fetch('/api/state')).json()).state;
  return {
    item: current.risks[0],
    students: current.students.length,
    todos: current.todos.length,
    talks: current.talks.length,
  };
});
await window.locator('.nav-item').filter({ hasText: '风险预警' }).click();
await window.locator('.risk-center-panel').waitFor({ timeout: 10000 });
await window.screenshot({ path: path.join(screenshotDirectory, 'risk-delete-preview.png') });
await window.getByRole('button', { name: `删除风险：${riskBefore.item.title}` }).click();
await window.screenshot({ path: path.join(screenshotDirectory, 'risk-delete-confirm-preview.png') });
await window.getByRole('button', { name: '确认删除' }).click();
await window.getByRole('button', { name: `删除风险：${riskBefore.item.title}` }).waitFor({ state: 'detached' });
const riskDeletion = await window.evaluate(async (deleted) => {
  const current = (await (await fetch('/api/state')).json()).state;
  const remainingActive = current.risks.filter((risk) => risk.studentNo === deleted.studentNo && !['已复盘', '误报'].includes(risk.status));
  return {
    deleted: !current.risks.some((risk) => risk.id === deleted.id),
    audited: current.audit.some((item) => item.action === '删除风险事项' && item.target === deleted.title),
    students: current.students.length,
    todos: current.todos.length,
    talks: current.talks.length,
    studentRiskLevel: current.students.find((student) => student.学号 === deleted.studentNo)?.riskLevel,
    remainingActive: remainingActive.length,
  };
}, riskBefore.item);
if (!riskDeletion.deleted || !riskDeletion.audited || riskDeletion.students !== riskBefore.students || riskDeletion.todos !== riskBefore.todos || riskDeletion.talks !== riskBefore.talks || (riskDeletion.remainingActive === 0 && riskDeletion.studentRiskLevel !== '一般')) {
  throw new Error(`风险删除或关联数据清理验证失败：${JSON.stringify(riskDeletion)}`);
}
await window.locator('.nav-item').filter({ hasText: '工作台首页' }).click();

const backupPath = path.join(root, '.tmp', 'electron-qa-backup.zip');
await app.evaluate(({ dialog }, filePath) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath });
}, backupPath);
const exported = await window.evaluate(() => window.campuscueDesktop.exportBackup());
if (exported.canceled) throw new Error('Backup export was canceled.');
const archive = await JSZip.loadAsync(await readFile(backupPath));
const photoEntries = Object.keys(archive.files).filter((name) => name.startsWith('photos/') && !archive.files[name].dir);
if (!archive.file('state.json') || !archive.file('audit.jsonl') || photoEntries.length !== 0) throw new Error('Unexpected backup contents.');

await window.evaluate(async () => {
  const envelope = await (await fetch('/api/state')).json();
  envelope.state.audit.unshift({ id: 'qa-restore-marker', action: 'QA待恢复标记', target: 'test', detail: '', actor: '测试管理员', createdAt: new Date().toISOString() });
  const response = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: envelope.state, baseRevision: envelope.revision }) });
  if (!response.ok) throw new Error('Could not create QA restore marker.');
});
await app.evaluate(({ dialog }, filePath) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  dialog.showMessageBox = async () => ({ response: 1 });
}, backupPath);
console.log('Restore dialogs stubbed');
console.log('Starting restore');
const reloaded = window.waitForLoadState('load', { timeout: 30000 });
const restoreCall = window.evaluate(() => window.campuscueDesktop.importBackup()).catch(() => null);
await reloaded;
await restoreCall;
console.log('Restore reload completed');
await window.waitForSelector('.app-shell', { timeout: 30000 });
const restored = await window.evaluate(async () => ({
  markerPresent: (await (await fetch('/api/state')).json()).state.audit.some((item) => item.id === 'qa-restore-marker'),
  health: await (await fetch('/api/health')).json(),
}));
if (restored.markerPresent || restored.health.photoCount !== initial.health.photoCount) throw new Error(`Restore verification failed: ${JSON.stringify(restored)}`);
const legacyAfter = JSON.parse(await readFile(path.join(legacyData, 'state.json'), 'utf8'));
if (legacyAfter.state.students[0].学号 !== 'LEGACY-001') throw new Error('Legacy data was unexpectedly modified.');
if (!(await exists(path.join(testData, 'state.json')))) throw new Error('缓存目录中未找到已保存的数据。');
const programDataAfter = await fingerprintDirectory(programDataDirectory);
if (programDataAfter !== programDataBefore) throw new Error('运行后程序目录中的既有数据被意外修改。');

// Simulate an earlier desktop release, then ensure its known data location is copied into cache.
const userDataDirectory = await app.evaluate(({ app }) => app.getPath('userData'));
const migrationSource = portableDirectory
  ? path.join(portableDirectory, 'data')
  : path.join(userDataDirectory, 'data');
await cp(testData, migrationSource, { recursive: true });
const migrationSourceBefore = await readFile(path.join(migrationSource, 'state.json'));
await rm(testData, { recursive: true, force: true });
await app.close();
app = await launch();
window = await app.firstWindow();
await window.waitForSelector('.app-shell', { timeout: 30000 });
const migrated = await window.evaluate(async ({ expectedAction, deletedRiskTitle }) => {
  const envelope = await (await fetch('/api/state')).json();
  return {
    health: await (await fetch('/api/health')).json(),
    auditPersisted: envelope.state.audit.some((item) => item.action === expectedAction),
    riskDeletionPersisted: envelope.state.audit.some((item) => item.action === '删除风险事项' && item.target === deletedRiskTitle),
  };
}, { expectedAction: persisted, deletedRiskTitle: riskBefore.item.title });
if (normalizePath(migrated.health.dataDirectory) !== normalizePath(testData) || !migrated.auditPersisted || !migrated.riskDeletionPersisted) throw new Error(`旧版数据迁移失败：${JSON.stringify(migrated)}`);
const migrationSourceAfter = await readFile(path.join(migrationSource, 'state.json'));
if (!migrationSourceBefore.equals(migrationSourceAfter)) throw new Error('旧版数据源被意外修改。');
await app.close();

// Verify the previous Chinese product cache directory is migrated after the CampusCue rename.
const previousProductCache = path.join(qaLocal, '大学辅导员工具', 'Cache', 'data');
await cp(testData, previousProductCache, { recursive: true });
const previousProductCacheBefore = await readFile(path.join(previousProductCache, 'state.json'));
await rm(testData, { recursive: true, force: true });
app = await launch();
window = await app.firstWindow();
await window.waitForSelector('.app-shell', { timeout: 30000 });
const renamedProductMigration = await window.evaluate(async ({ expectedAction, deletedRiskTitle }) => {
  const envelope = await (await fetch('/api/state')).json();
  return {
    health: await (await fetch('/api/health')).json(),
    auditPersisted: envelope.state.audit.some((item) => item.action === expectedAction),
    riskDeletionPersisted: envelope.state.audit.some((item) => item.action === '删除风险事项' && item.target === deletedRiskTitle),
  };
}, { expectedAction: persisted, deletedRiskTitle: riskBefore.item.title });
if (normalizePath(renamedProductMigration.health.dataDirectory) !== normalizePath(testData) || !renamedProductMigration.auditPersisted || !renamedProductMigration.riskDeletionPersisted) {
  throw new Error(`更名后的旧缓存迁移失败：${JSON.stringify(renamedProductMigration)}`);
}
const previousProductCacheAfter = await readFile(path.join(previousProductCache, 'state.json'));
if (!previousProductCacheBefore.equals(previousProductCacheAfter)) throw new Error('旧产品缓存数据被意外修改。');

// A real-use record in a workspace that still has the demo account must not inherit sample details.
try {
  await window.evaluate(async () => {
    const { state, revision } = await (await fetch('/api/state')).json();
    const student = { ...state.students[0], 姓名: '虚构正式档案', 学号: 'QA-PROFILE-01', 专项: '游泳', photoUrl: '', tags: ['学业预警'] };
    state.students.push(student);
    state.talks.push({ ...state.talks[0], id: 'qa-profile-talk', studentNos: [student.学号], summary: '仅用于回归验证的本地谈话记录' });
    state.risks.push({ ...state.risks[0], id: 'qa-profile-risk', studentNo: student.学号, title: '仅用于回归验证的本地风险记录' });
    const result = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, baseRevision: revision }) });
    if (!result.ok) throw new Error(`不能写入隔离测试档案：${result.status}`);
  });
  await window.reload();
  await window.evaluate(() => { window.location.hash = '/students/QA-PROFILE-01'; });
  await window.getByRole('heading', { name: '虚构正式档案' }).waitFor({ timeout: 10000 });
  const summary = await window.locator('.summary-facts').innerText();
  if (!summary.includes('学业预警标签') || !summary.includes('已标记') || summary.includes('资助状态')) throw new Error('档案概览未区分学业标签与实际学业、资助记录。');
  const sampleTabs = [['学业', '运动生理学'], ['考勤请假', '运动生理学课程缺勤'], ['资助困难', '国家助学金'], ['班团成长', '累计32小时'], ['就业发展', '继续深造']];
  for (const [tab, example] of sampleTabs) {
    await window.getByRole('tab', { name: tab, exact: true }).click();
    const profile = await window.locator('.profile-main').innerText();
    if (!profile.includes('暂无记录') || profile.includes(example) || /数据来源：/.test(profile)) throw new Error(`未录入的正式档案在“${tab}”仍显示演示内容。`);
  }
  for (const [tab, record] of [['谈话走访', '仅用于回归验证的本地谈话记录'], ['风险帮扶', '仅用于回归验证的本地风险记录']]) {
    await window.getByRole('tab', { name: tab, exact: true }).click();
    await window.getByText(record, { exact: true }).waitFor({ timeout: 10000 });
  }
  await window.evaluate(() => { window.location.hash = '/students/TEST-001'; });
  await window.getByRole('heading', { name: '测试学生01' }).waitFor({ timeout: 10000 });
  for (const tab of ['学业', '考勤请假', '资助困难', '班团成长', '就业发展']) {
    await window.getByRole('tab', { name: tab, exact: true }).click();
    await window.getByText('虚构示例', { exact: true }).waitFor({ timeout: 10000 });
  }
} finally {
  await app.close();
}
console.log(JSON.stringify({ ok: true, initial, cacheDataDirectory: testData, programDataExistedBefore: Boolean(programDataBefore), programDataUnchanged: programDataAfter === programDataBefore, persistedAfterRestart: persisted, riskDeletion, backupPhotoCount: photoEntries.length, restored, migratedToCache: true, riskDeletionPersistedAfterMigration: migrated.riskDeletionPersisted, migrationSourceUntouched: true, legacyDataUntouched: true, renamedProductCacheMigrated: true }, null, 2));
