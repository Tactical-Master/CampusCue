import { createHash } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const unpackedRoot = process.env.CAMPUSCUE_UNPACKED_DIR ? path.resolve(process.env.CAMPUSCUE_UNPACKED_DIR) : path.join(root, 'release', 'win-unpacked');
const appRoot = path.join(unpackedRoot, 'resources', 'app');
const liveData = path.join(root, 'data');

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function walk(directory) {
  const files = [];
  if (!(await exists(directory))) return files;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(absolute));
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}

function hash(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function privateMarkers() {
  const identifiers = new Set();
  const photoHashes = new Set();
  const stateFile = path.join(liveData, 'state.json');
  if (await exists(stateFile)) {
    const state = JSON.parse(await readFile(stateFile, 'utf8')).state;
    if (state?.currentUser?.name && !state.currentUser.name.startsWith('测试')) identifiers.add(state.currentUser.name);
    for (const student of state?.students ?? []) {
      const seedNumber = /^TEST-0(0[1-9]|1[0-9]|2[0-4])$/.exec(String(student.学号 ?? ''));
      const builtInStudent = seedNumber && student.姓名 === `测试学生${seedNumber[1]}`;
      for (const key of ['学号', '身份证号', '联系方式1', '联系方式2', '邮箱号', 'QQ号']) {
        // The shipped demo IDs are public fixtures, not locally imported identifiers.
        if (key === '学号' && builtInStudent) continue;
        const value = String(student[key] ?? '').trim();
        if (value.length >= 5) identifiers.add(value);
      }
    }
  }
  const photos = path.join(liveData, 'photos');
  for (const file of await walk(photos)) {
    if (/manifest\.json(?:\.bak)?$/.test(file)) continue;
    photoHashes.add(hash(await readFile(file)));
  }
  return { identifiers, photoHashes };
}

function assertCleanNames(names) {
  const normalized = names.map((name) => name.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, ''));
  for (const name of normalized) {
    if (!name) continue;
    if (/^data(?:\/|$)/i.test(name) || /^resources\/app\/data(?:\/|$)/i.test(name)) {
      throw new Error(`分发包包含数据目录：${name}`);
    }
    if (/(^|\/)(?:\.tmp|userData|restore-backups)(\/|$)/i.test(name)) {
      throw new Error(`分发包包含临时或用户目录：${name}`);
    }
    if (/(^|\/)(?:state\.json|preferences\.json|audit\.jsonl)$/i.test(name)) {
      throw new Error(`分发包包含数据文件：${name}`);
    }
  }
}

async function assertNoPrivateContent(files, markers) {
  for (const file of files) {
    const relative = path.relative(appRoot, file).replaceAll('\\', '/');
    if (!/^(?:dist|electron|server)\//.test(relative)) continue;
    const buffer = await readFile(file);
    if (markers.photoHashes.has(hash(buffer))) throw new Error(`分发包包含本机上传照片：${relative}`);
    if (/\.(?:js|html|json|mjs|cjs|svg|txt)$/i.test(file)) {
      const text = buffer.toString('utf8');
      for (const identifier of markers.identifiers) {
        if (text.includes(identifier)) throw new Error(`分发包包含本机数据标识：${relative}`);
      }
    }
  }
}

export async function verifyUnpackedPackage() {
  if (!(await exists(path.join(appRoot, 'package.json')))) throw new Error('未找到待检查的桌面应用文件。');
  const files = await walk(unpackedRoot);
  assertCleanNames(files.map((file) => path.relative(unpackedRoot, file)));
  const markers = await privateMarkers();
  await assertNoPrivateContent(files, markers);
  return { files: files.length, privateIdentifiers: markers.identifiers.size, uploadedPhotoHashes: markers.photoHashes.size };
}

export async function verifyPortableArchive(archivePath) {
  const zip = await JSZip.loadAsync(await readFile(archivePath));
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  assertCleanNames(entries.map((entry) => entry.name));
  const markers = await privateMarkers();
  for (const entry of entries) {
    const name = entry.name.replaceAll('\\', '/');
    if (!/^resources\/app\/(?:dist|electron|server)\//.test(name)) continue;
    const buffer = await entry.async('nodebuffer');
    if (markers.photoHashes.has(hash(buffer))) throw new Error(`免安装包包含本机上传照片：${name}`);
    if (/\.(?:js|html|json|mjs|cjs|svg|txt)$/i.test(name)) {
      const text = buffer.toString('utf8');
      for (const identifier of markers.identifiers) {
        if (text.includes(identifier)) throw new Error(`免安装包包含本机数据标识：${name}`);
      }
    }
  }
  return { files: entries.length, privateIdentifiers: markers.identifiers.size, uploadedPhotoHashes: markers.photoHashes.size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await verifyUnpackedPackage();
  console.log(`Clean package verified: ${JSON.stringify(result)}`);
}
