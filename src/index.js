import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { FileSessionStore } from './storage/file-session-store.js';

const config = loadConfig();
const store = new FileSessionStore(config.dataDir);
const server = createApp({ config, store });

server.listen(config.port, config.host, () => {
  console.log(`Chaoxing Assignment API listening on http://${config.host}:${config.port}`);
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down.`);
  server.close(() => process.exit(0));
}
