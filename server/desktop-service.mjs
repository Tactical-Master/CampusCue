import { FileStore } from './storage.mjs';
import { createWorkbenchServer } from './server.mjs';

const dataDirectory = process.env.CAMPUSCUE_DATA_DIR;
if (!dataDirectory) throw new Error('桌面版缺少数据目录。');

const store = new FileStore(dataDirectory);
const server = await createWorkbenchServer(store);
const requestedPort = Number(process.env.CAMPUSCUE_PORT || 0);

server.on('error', (error) => {
  process.send?.({ type: 'error', message: error.message });
  process.exitCode = 1;
});

server.listen(requestedPort, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('本地服务地址无效。');
  process.send?.({ type: 'ready', port: address.port, dataDirectory });
});

process.on('message', (message) => {
  if (message?.type === 'stop') server.close(async (error) => {
    if (error) { process.exit(1); return; }
    await store.queue;
    process.exit(0);
  });
});
