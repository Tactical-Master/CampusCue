import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { build } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const version = build.buildVersion;
const portableOnly = process.argv.includes('--portable-only');
const release = path.join(root, 'release');
const setupName = `CampusCue-${version}-x64-nsis.exe`;
const portableName = `CampusCue-${version}-x64-portable.zip`;
const manifestName = 'CampusCue-update.json';
const releaseManifest = path.join(release, `v${version}`, manifestName);

if (process.platform !== 'win32') throw new Error('请在 Windows 上构建 CampusCue 桌面分发包。');
if (!/^\d+\.\d+\.\d+\.\d+$/.test(version) || version !== build.extraMetadata?.displayVersion) {
  throw new Error('请在 package.json 中设置一致的四段式 buildVersion 和 displayVersion。');
}

const outputs = portableOnly ? [portableName] : [setupName, portableName, path.join(`v${version}`, manifestName)];
for (const name of outputs) {
  const exists = await access(path.join(release, name)).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  if (exists) throw new Error(`为保护版本备份，不覆盖 ${name}。请先提高版本号，或手动将该版本移入归档。`);
}

function run(entry, args = [], env = process.env) {
  const result = spawnSync(process.execPath, [path.join(root, entry), ...args], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${entry} 失败（${result.status ?? result.signal}）。`);
}

const temporaryRoot = path.join(root, '.tmp');
await mkdir(temporaryRoot, { recursive: true });
const staging = await mkdtemp(path.join(temporaryRoot, 'desktop-build-'));
const unpackedOutput = path.join(staging, 'unpacked');
const unpacked = path.join(unpackedOutput, 'win-unpacked');
const installerInput = path.join(staging, 'installer-input');
const installerOutput = path.join(staging, 'installer-output');
const builder = 'node_modules/electron-builder/cli.js';
try {
  run('node_modules/typescript/bin/tsc', ['-b']);
  run('node_modules/vite/bin/vite.js', ['build']);
  run(builder, ['--win', 'dir', '--x64', '--publish', 'never', `--config.directories.output=${unpackedOutput}`]);
  const env = { ...process.env, CAMPUSCUE_UNPACKED_DIR: unpacked, CAMPUSCUE_PORTABLE_OUTPUT: path.join(staging, portableName) };
  run('scripts/verify-clean-package.mjs', [], env);
  if (!portableOnly) {
    await cp(unpacked, installerInput, { recursive: true });
    run(builder, ['--win', 'nsis', '--x64', '--publish', 'never', `--prepackaged=${installerInput}`, `--config.directories.output=${installerOutput}`, `--config.win.artifactName=${setupName}`]);
    run('scripts/sign-update.mjs', [path.join(installerOutput, setupName), path.join(staging, manifestName)]);
  }
  run('scripts/package-portable.mjs', [], env);
  await mkdir(release, { recursive: true });
  if (!portableOnly) {
    await copyFile(path.join(installerOutput, setupName), path.join(release, setupName), constants.COPYFILE_EXCL);
    await mkdir(path.dirname(releaseManifest), { recursive: true });
    await copyFile(path.join(staging, manifestName), releaseManifest, constants.COPYFILE_EXCL);
  }
  await copyFile(path.join(staging, portableName), path.join(release, portableName), constants.COPYFILE_EXCL);
  console.log(`发布包已保存至 ${release}`);
} finally {
  await rm(staging, { recursive: true, force: true }).catch((error) => {
    console.warn(`临时打包目录暂未清理：${staging}（${error.code}）`);
  });
}
