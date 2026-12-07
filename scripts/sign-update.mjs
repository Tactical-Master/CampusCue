import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) throw new Error('请在 Windows 发布账户下签署更新清单。');
const keyDirectory = path.join(process.env.LOCALAPPDATA, 'CampusCue', 'ReleaseSigning');
const secretFile = path.join(keyDirectory, 'update-key.dpapi');
const publicFile = path.join(root, 'electron', 'update-public-key.json');

function transformKey(bytes, protect) {
  const method = protect ? 'Protect' : 'Unprotect';
  const command = `$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Console]::Write([Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::${method}($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)))`;
  const result = spawnSync(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { input: bytes.toString('base64'), encoding: 'utf8', timeout: 30000, windowsHide: true });
  if (result.error || result.status !== 0 || !result.stdout.trim()) throw new Error('Windows 无法处理此账户下的更新签名密钥。');
  return Buffer.from(result.stdout.trim(), 'base64');
}

if (process.argv[2] === '--init') {
  const publicExists = await access(publicFile).then(() => true, (error) => { if (error.code === 'ENOENT') return false; throw error; });
  if (publicExists) throw new Error('更新公钥已经存在，不能重新生成发布密钥。');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  await mkdir(keyDirectory, { recursive: true });
  const bytes = privateKey.export({ type: 'pkcs8', format: 'der' });
  try { await writeFile(secretFile, transformKey(bytes, true), { flag: 'wx' }); }
  finally { bytes.fill(0); }
  await writeFile(publicFile, JSON.stringify(publicKey.export({ type: 'spki', format: 'pem' })) + '\n', { flag: 'wx' });
  console.log('更新公钥已写入项目；私钥仅以 Windows 当前用户加密格式保存在本机。');
} else {
  const [, , input, output] = process.argv;
  if (!input || !output) throw new Error('用法：node scripts/sign-update.mjs 安装包.exe CampusCue-update.json');
  const { build: { buildVersion: version } } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const name = `CampusCue-${version}-x64-nsis.exe`;
  if (path.basename(input) !== name) throw new Error('安装包文件名与本次构建版本不匹配。');
  const bytes = transformKey(await readFile(secretFile), false);
  let privateKey;
  try { privateKey = createPrivateKey({ key: bytes, type: 'pkcs8', format: 'der' }); }
  finally { bytes.fill(0); }
  const publicKey = JSON.parse(await readFile(publicFile, 'utf8'));
  if (createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }) !== publicKey) throw new Error('签名密钥与应用内的公钥不匹配。');
  const info = await stat(input);
  if (!info.isFile() || !info.size || info.size > 1024 * 1024 * 1024) throw new Error('安装包大小不符合更新要求。');
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(input)) digest.update(chunk);
  const payload = Buffer.from(JSON.stringify({ version, installer: { name, size: info.size, sha256: digest.digest('hex') } }));
  await writeFile(output, JSON.stringify({ payload: payload.toString('base64'), signature: sign(null, payload, privateKey).toString('base64') }) + '\n', { flag: 'wx' });
}
