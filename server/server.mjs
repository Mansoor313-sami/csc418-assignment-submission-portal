// Starts the portal. Every setting comes from environment variables.
import path from 'node:path';
import { createPortal } from './app.mjs';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || 'data');

const server = await createPortal({ dataDir, commit: process.env.APP_COMMIT, build: process.env.APP_BUILD });
server.listen(port, host, () => console.log(`Portal listening on ${host}:${port} | data directory ${dataDir}`));

// Docker sends SIGTERM on stop. Finish open requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} received, stopping`);
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
