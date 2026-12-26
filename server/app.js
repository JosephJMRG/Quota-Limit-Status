<<<<<<< HEAD
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
=======
import http from 'node:http';
>>>>>>> 50a962939b9d80f045b1ab0b310511f6ca704754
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
const handler = createHandler(config, db);
const server = (config.tlsCertPath && config.tlsKeyPath)
  ? https.createServer({ cert: fs.readFileSync(config.tlsCertPath), key: fs.readFileSync(config.tlsKeyPath) }, handler)
  : http.createServer(handler);

server.listen(config.appPort, '0.0.0.0', () => {
  const port = server.address().port;
  const protocol = (config.tlsCertPath && config.tlsKeyPath) ? 'https' : 'http';
  console.log(`Page-QuotaLimit v1.1 escuchando en ${protocol}://0.0.0.0:${port} (db: ${config.dbPath})`);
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
