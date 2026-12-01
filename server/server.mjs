import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FileStore, StorageError } from './storage.mjs';

const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDirectory = process.env.CAMPUSCUE_DATA_DIR || path.join(projectDirectory, 'data');
const distDirectory = process.env.CAMPUSCUE_DIST_DIR || path.join(projectDirectory, 'dist');
const maxJsonSize = 30 * 1024 * 1024;
const maxPhotoSize = 5 * 1024 * 1024;

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxJsonSize) throw new StorageError('提交的数据过大', 413);
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new StorageError('请求内容不是有效的JSON数据', 400); }
}

async function readPhoto(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxPhotoSize) throw new StorageError('照片不能超过5MB', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

async function serveStatic(request, response, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const file = path.resolve(distDirectory, `.${decodeURIComponent(requested)}`);
  if (!file.startsWith(`${distDirectory}${path.sep}`) && file !== distDirectory) {
    json(response, 403, { error: '访问路径无效' });
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': content.length, 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch {
    try {
      const index = await readFile(path.join(distDirectory, 'index.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : index);
    } catch {
      json(response, 503, { error: '尚未生成生产页面，请先运行 npm run build，或使用 Start CampusCue.bat。' });
    }
  }
}

async function handleApi(request, response, url, fileStore) {
  const { pathname } = url;
  if (request.method === 'GET' && pathname === '/api/health') return json(response, 200, await fileStore.health());
  if (pathname === '/api/state') {
    if (request.method === 'GET') {
      const envelope = await fileStore.getState();
      return envelope ? json(response, 200, envelope) : json(response, 404, { initialized: false });
    }
    if (request.method === 'PUT') {
      const body = await readJson(request);
      const envelope = await fileStore.saveState(body.state, body.baseRevision);
      return json(response, 200, envelope);
    }
  }
  if (pathname === '/api/migrate' && request.method === 'POST') {
    const body = await readJson(request);
    const envelope = await fileStore.initializeState(body.state, body.preferences ?? {}, body.source ?? 'browser');
    return json(response, 201, envelope);
  }
  if (pathname === '/api/preferences') {
    if (request.method === 'GET') return json(response, 200, { values: await fileStore.getPreferences() });
    if (request.method === 'PATCH') {
      const body = await readJson(request);
      return json(response, 200, await fileStore.savePreference(body.key, body.value));
    }
    if (request.method === 'DELETE') {
      const body = await readJson(request);
      return json(response, 200, await fileStore.removePreference(body.key));
    }
  }
  if (pathname === '/api/audit' && request.method === 'GET') {
    const items = await fileStore.getAllAudit();
    return json(response, 200, { items, total: items.length });
  }
  if (pathname === '/api/photos') {
    if (request.method === 'GET') return json(response, 200, { items: await fileStore.getPhotos() });
    if (request.method === 'DELETE') return json(response, 200, { removed: await fileStore.clearPhotos() });
  }
  const photoMatch = /^\/api\/photos\/([^/]+)(\/content)?$/.exec(pathname);
  if (photoMatch) {
    const studentNo = decodeURIComponent(photoMatch[1]);
    if (photoMatch[2] && request.method === 'GET') {
      const { record, buffer } = await fileStore.getPhoto(studentNo);
      response.writeHead(200, {
        'Content-Type': record.mime,
        'Content-Length': buffer.length,
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
      });
      return response.end(buffer);
    }
    if (!photoMatch[2] && request.method === 'POST') {
      const fileName = request.headers['x-file-name'] ? decodeURIComponent(String(request.headers['x-file-name'])) : 'photo';
      const mime = String(request.headers['content-type'] || '').split(';')[0].toLowerCase();
      const record = await fileStore.savePhoto(studentNo, fileName, mime, await readPhoto(request));
      return json(response, 201, { item: record });
    }
    if (!photoMatch[2] && request.method === 'DELETE') return json(response, 200, { removed: await fileStore.deletePhoto(studentNo) });
  }
  json(response, 404, { error: '接口不存在' });
}

export async function createWorkbenchServer(fileStore) {
  const activeStore = fileStore ?? new FileStore(dataDirectory);
  await activeStore.ready;
  return http.createServer(async (request, response) => {
    try {
      const hostHeader = String(request.headers.host || '');
      const hostname = hostHeader.startsWith('[') ? hostHeader.slice(1, hostHeader.indexOf(']')) : hostHeader.split(':')[0].toLowerCase();
      if (!['127.0.0.1', 'localhost', '::1'].includes(hostname)) {
        json(response, 403, { error: '工作台仅允许通过本机地址访问。' });
        return;
      }
      const url = new URL(request.url || '/', `http://${hostHeader || '127.0.0.1'}`);
      if (url.pathname.startsWith('/api/')) await handleApi(request, response, url, activeStore);
      else await serveStatic(request, response, url.pathname);
    } catch (error) {
      const known = error instanceof StorageError;
      if (!known) console.error(error);
      if (!response.headersSent) json(response, known ? error.status : 500, { error: known ? error.message : '本地文件服务暂时不可用，请检查数据文件夹权限。' });
      else response.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  const server = await createWorkbenchServer(new FileStore(dataDirectory));
  server.listen(port, host, () => {
    console.log(`知生 CampusCue 已启动：http://${host}:${port}`);
    console.log(`数据保存位置：${dataDirectory}`);
    console.log('关闭此窗口即可停止工作台；数据文件不会被删除。');
    if (process.env.CAMPUSCUE_OPEN_BROWSER === '1') {
      spawn('cmd.exe', ['/d', '/s', '/c', `start "" "http://${host}:${port}"`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请先关闭已打开的工作台服务器。` : error.message);
    process.exitCode = 1;
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
