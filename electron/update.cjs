const { createHash, timingSafeEqual, verify } = require('node:crypto');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const repo = 'Tactical-Master/CampusCue';
const api = `https://api.github.com/repos/${repo}/releases/latest`;
const site = `https://github.com/${repo}`;
const manifestName = 'CampusCue-update.json';
const maxInstallerSize = 1024 * 1024 * 1024;
const storageHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com']);

function versionParts(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){3}$/.test(value)) return null;
  const parts = value.split('.').map(Number);
  return parts.every((part) => part <= 65535) ? parts : null;
}

async function request(fetcher, initial, duration) {
  const signal = AbortSignal.timeout(duration);
  let url = initial;
  for (let i = 0; i < 5; i++) {
    const response = await fetcher(url, { signal, redirect: 'manual', credentials: 'omit', headers: { 'User-Agent': 'CampusCue-Updater' } });
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      if (!response.ok) { await response.body?.cancel(); throw new Error(`GitHub 返回错误（${response.status}）`); }
      return response;
    }
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location || initial === api) throw new Error('更新请求返回了意外的重定向。');
    const next = new URL(location, url);
    if (next.protocol !== 'https:' || next.port || next.username || next.password || !storageHosts.has(next.hostname)) throw new Error('更新附件地址不受信任。');
    url = next.href;
  }
  throw new Error('更新请求的重定向次数过多。');
}

async function* limitedBody(response, limit) {
  if (!response.body) throw new Error('更新文件内容为空。');
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.byteLength;
    if (received > limit) throw new Error('更新文件大小超出限制。');
    yield Buffer.from(chunk);
  }
}

async function readJson(fetcher, url, limit) {
  const chunks = [];
  for await (const chunk of limitedBody(await request(fetcher, url, 15000), limit)) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function findUpdate({ currentVersion, publicKey, mode, fetcher = fetch }) {
  const current = versionParts(currentVersion);
  if (!current) throw new Error('本机的版本号无法识别。');
  const release = await readJson(fetcher, api, 1024 * 1024);
  if (release?.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string' || !release.tag_name.startsWith('v')) return null;
  const version = release.tag_name.slice(1);
  const next = versionParts(version);
  if (!next) return null;
  const difference = next.map((value, index) => value - current[index]).find(Boolean);
  if (!(difference > 0)) return null;
  const result = { version, page: `${site}/releases/tag/${release.tag_name}`, notes: typeof release.body === 'string' ? release.body.slice(0, 6000) : '', installer: null };
  if (mode !== 'installed') return result;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const assetUrl = (name) => `${site}/releases/download/${release.tag_name}/${name}`;
  function asset(name) {
    const matches = assets.filter((entry) => entry?.name === name && entry.state === 'uploaded');
    if (!matches.length) return null;
    if (matches.length !== 1 || matches[0].browser_download_url !== assetUrl(name)) throw new Error('发布附件地址或名称不匹配。');
    return matches[0];
  }
  const metadata = asset(manifestName);
  if (!metadata) return result;
  const envelope = await readJson(fetcher, assetUrl(manifestName), 65536);
  const { payload, signature } = envelope ?? {};
  if (typeof payload !== 'string' || typeof signature !== 'string') throw new Error('更新清单签名无效。');
  const raw = Buffer.from(payload, 'base64');
  const signed = Buffer.from(signature, 'base64');
  if (signed.length !== 64 || !verify(null, raw, publicKey, signed)) throw new Error('更新清单签名验证失败。');
  const manifest = JSON.parse(raw.toString('utf8'));
  const expectedName = `CampusCue-${version}-x64-nsis.exe`;
  const published = asset(expectedName);
  const installer = manifest?.installer;
  if (manifest?.version !== version || installer?.name !== expectedName || !published || !Number.isSafeInteger(installer.size) || installer.size <= 0 || installer.size > maxInstallerSize || installer.size !== published.size || typeof installer.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(installer.sha256)) throw new Error('更新清单与版本附件不匹配。');
  result.installer = { ...installer, url: assetUrl(expectedName) };
  return result;
}

async function verifyAndDownload({ installer, destination, fetcher = fetch, onProgress = () => {} }) {
  const temp = `${destination}.part`;
  const response = await request(fetcher, installer.url, 10 * 60 * 1000);
  const hash = createHash('sha256');
  const file = await fs.open(temp, 'wx', 0o600);
  try {
    let received = 0;
    for await (const chunk of limitedBody(response, installer.size)) {
      await file.writeFile(chunk);
      hash.update(chunk);
      received += chunk.length;
      onProgress(Math.floor(received * 100 / installer.size));
    }
    if (received !== installer.size || !timingSafeEqual(hash.digest(), Buffer.from(installer.sha256, 'hex'))) throw new Error('新版安装包完整性校验失败。');
    await file.close();
    await fs.rename(temp, destination);
  } catch (error) {
    await file.close().catch(() => {});
    await fs.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

async function canonicalPath(directory) {
  try { return (await fs.realpath(directory)).toLowerCase(); }
  catch (error) {
    if (error.code !== 'ENOENT' || path.dirname(directory) === directory) throw error;
    return path.join(await canonicalPath(path.dirname(directory)), path.basename(directory).toLowerCase());
  }
}

function containsPath(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

async function installedScope({ packaged, platform, architecture, executable, portableDirectory, locations, elevated = false, protectedPaths = [] }) {
  if (!packaged || platform !== 'win32' || architecture !== 'x64' || portableDirectory || elevated || locations?.allusers) return null;
  const registered = locations?.currentuser;
  if (typeof registered !== 'string' || !path.isAbsolute(registered) || path.basename(executable).toLowerCase() !== 'campuscue.exe') return null;
  try {
    const running = (await fs.realpath(path.dirname(executable))).toLowerCase();
    if ((await fs.realpath(registered)).toLowerCase() !== running) return null;
    for (const directory of protectedPaths) {
      const canonical = await canonicalPath(path.resolve(directory));
      if (containsPath(running, canonical) || containsPath(canonical, running)) return null;
    }
    return 'currentuser';
  } catch { return null; }
}

async function verifyInstallerFile(file, installer) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(file)) {
    size += chunk.length;
    if (size > installer.size) throw new Error('安装包大小校验失败。');
    hash.update(chunk);
  }
  if (size !== installer.size || hash.digest('hex') !== installer.sha256) throw new Error('安装包完整性校验失败。');
}

async function handoffUpdate({ save, stop, launch }) {
  if (!await save()) throw new Error('数据尚未保存，已取消更新。请确认保存成功后再试。');
  if (!await stop()) throw new Error('本地文件服务未能正常停止，未启动安装程序。');
  await launch();
}

module.exports = { findUpdate, verifyAndDownload, installedScope, handoffUpdate, verifyInstallerFile };
