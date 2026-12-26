import http from 'node:http';
import { loadConfig } from './config.js';
import { createDb, closeDb } from './db.js';
import { createHandler } from './api.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const db = createDb(config.dbPath);
const server = http.createServer(createHandler(config, db));

server.listen(config.appPort, '0.0.0.0', () => {
  const port = server.address().port;
  console.log(`Page-QuotaLimit v1.1 escuchando en http://0.0.0.0:${port} (db: ${config.dbPath})`);
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  server.close(() => {
    closeDb(db);
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
