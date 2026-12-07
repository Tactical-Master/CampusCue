const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { findUpdate, verifyAndDownload, installedScope, handoffUpdate, verifyInstallerFile } = require('./update.cjs');
const { registerUpdates } = require('./update-controller.cjs');
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const api = 'https://api.github.com/repos/Tactical-Master/CampusCue/releases/latest';
const version = '1.0.0.10';
const tag = `v${version}`;
const releasePage = `https://github.com/Tactical-Master/CampusCue/releases/tag/${tag}`;
const bytes = Buffer.from('QA fixture, not an executable');
const file = `CampusCue-${version}-x64-nsis.exe`;
const installer = { name: file, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const manifestName = 'CampusCue-update.json';
const assetUrl = (name) => `https://github.com/Tactical-Master/CampusCue/releases/download/${tag}/${name}`;
function envelope(payload, signed = payload) {
  return JSON.stringify({ payload: Buffer.from(payload).toString('base64'), signature: sign(null, Buffer.from(signed), privateKey).toString('base64') });
}
const manifest = JSON.stringify({ version, installer });
function fakeFetch({ meta = envelope(manifest), draft = false, wrongUrl = false, withoutManifest = false, download = bytes } = {}) {
  return async (url) => {
    if (url === api) return Response.json({ tag_name:tag, draft, prerelease:false, body:'修复与体验改进', assets:[
      {name:file,state:'uploaded',size:bytes.length,browser_download_url:wrongUrl?'https://example.invalid/installer.exe':assetUrl(file)},
      ...(!withoutManifest?[{name:manifestName,state:'uploaded',size:Buffer.byteLength(meta),browser_download_url:assetUrl(manifestName)}]:[]),
    ] });
    if (url === assetUrl(manifestName)) return new Response(meta);
    if (url === assetUrl(file)) return new Response(download);
    assert.fail(`Unexpected request: ${url}`);
  };
}
const lookup = (options, mode = 'installed', currentVersion = '1.0.0.9') => findUpdate({currentVersion,publicKey,mode,fetcher:fakeFetch(options)});

test('accepts a newer stable four-part version with verified release metadata', async () => {
  const result = await lookup();
  assert.equal(result.version, version);
  assert.equal(result.page, releasePage);
  assert.equal(result.notes, '修复与体验改进');
  assert.equal(result.installer.sha256, installer.sha256);
  assert.equal(await lookup({}, 'installed', version), null);
  assert.equal(await lookup({draft:true}), null);
});

test('does not authorize installation for portable, unsigned, or tampered updates', async () => {
  assert.equal((await lookup({}, 'portable')).installer, null);
  assert.equal((await lookup({withoutManifest:true})).installer, null);
  await assert.rejects(lookup({meta:envelope(manifest.replace(version, '1.0.0.11'),manifest)}), /签名/);
  await assert.rejects(lookup({wrongUrl:true}), /附件/);
});

test('matches the running executable to a registered install, not an extracted copy', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'campuscue-install-'));
  try {
    const registered = path.join(root, 'installed');
    const portable = path.join(root, 'portable');
    await Promise.all([fs.mkdir(registered), fs.mkdir(portable)]);
    const config = { packaged: true, platform: 'win32', architecture: 'x64', executable: path.join(registered, 'CampusCue.exe'), locations: { currentuser: registered } };
    assert.equal(await installedScope(config), 'currentuser');
    assert.equal(await installedScope({ ...config, executable: path.join(portable, 'CampusCue.exe') }), null);
    assert.equal(await installedScope({ ...config, portableDirectory: registered }), null);
    assert.equal(await installedScope({ ...config, locations: { allusers: registered, currentuser: registered } }), null);
    assert.equal(await installedScope({ ...config, locations: { allusers: registered } }), null);
    assert.equal(await installedScope({ ...config, protectedPaths: [path.join(registered, 'Cache', 'data')] }), null);
    assert.equal(await installedScope({ ...config, protectedPaths: [portable] }), 'currentuser');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('does not launch an installer unless local data is saved and the service has stopped', async () => {
  const calls = [];
  const save = async () => { calls.push('save'); return true; };
  const stop = async () => { calls.push('stop'); return true; };
  const launch = async () => { calls.push('launch'); };
  await assert.rejects(handoffUpdate({ save: async () => false, stop, launch }), /保存/);
  assert.deepEqual(calls, []);
  await assert.rejects(handoffUpdate({ save, stop: async () => false, launch }), /停止/);
  assert.deepEqual(calls, ['save']);
  calls.length = 0;
  await handoffUpdate({ save, stop, launch });
  assert.deepEqual(calls, ['save', 'stop', 'launch']);
});

test('requires a click from the application window before handing off a verified download', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'campuscue-controller-'));
  try {
    const handlers = new Map();
    const statuses = [];
    const installed = [];
    const origin = 'http://127.0.0.1:4173';
    const frame = { url: `${origin}/#/settings` };
    const webContents = { mainFrame: frame, send: (_channel, status) => statuses.push(status) };
    const { check } = registerUpdates({
      app: { getPath: () => root }, ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
      shell: { openExternal: () => assert.fail('Signed update must not open a browser') },
      getWindow: () => ({ isDestroyed: () => false, webContents }), getServiceUrl: () => origin,
      version: '1.0.0.9', fetcher: fakeFetch(), resolveScope: async () => 'currentuser', updatePublicKey: publicKey,
      install: async (file, scope, metadata) => {
        await verifyInstallerFile(file, metadata);
        installed.push({ file, scope });
      },
    });
    assert.deepEqual(await check(), { phase: 'available', version, canInstall: true });
    assert.deepEqual(await check(), { phase: 'available', version, canInstall: true });
    assert.equal(installed.length, 0);
    const apply = handlers.get('campuscue:update-apply');
    assert.throws(() => apply({ sender: webContents, senderFrame: { url: frame.url } }), /不允许/);
    await apply({ sender: webContents, senderFrame: frame });
    assert.equal(installed.length, 1);
    assert.equal(installed[0].scope, 'currentuser');
    assert.deepEqual(await fs.readFile(installed[0].file), bytes);
    assert(statuses.some((status) => status.phase === 'downloading' && status.progress === 100));
    assert.equal(statuses.at(-1).phase, 'installing');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('only keeps the verified download and rejects corrupt or oversized files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'campuscue-updater-'));
  try {
    const {installer:verified} = await lookup();
    const good = path.join(root, file);
    await verifyAndDownload({installer:verified, destination:good,fetcher:fakeFetch()});
    assert.deepEqual(await fs.readFile(good), bytes);
    for (const bad of [Buffer.alloc(bytes.length),Buffer.alloc(bytes.length+1)]) {
      const filename = path.join(root, 'bad.exe');
      await assert.rejects(verifyAndDownload({installer:verified,destination:filename,fetcher:fakeFetch({download:bad})}),/校验|大小/);
      await assert.rejects(fs.access(filename),{code:'ENOENT'});
    }
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
