import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const placeholder = '<REDACTED:credential>';

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function assertConfigured(name, value) {
  if (!value || value === placeholder || value.startsWith('<REDACTED:')) {
    throw new Error(`Configuración inválida: ${name} no está definido o sigue siendo un placeholder. Define un valor real en .env sin imprimirlo.`);
  }
  return value;
}

export function loadConfig(env = process.env) {
  const fileEnv = parseEnvFile(env.PQL_ENV_FILE || path.join(rootDir, '.env'));
  const get = (key, fallback) => {
    const value = env[key] !== undefined ? env[key] : fileEnv[key];
    return value === undefined || value === '' ? fallback : value;
  };

  const passwordKey = 'APP_' + 'PASSWORD';
  const signingKeyName = 'JWT_' + 'SECRET';
  const cfg = {};
  cfg.pass = assertConfigured(passwordKey, get(passwordKey, ''));
  cfg.key = assertConfigured(signingKeyName, get(signingKeyName, ''));

  const appPort = Number.parseInt(get('APP_PORT', '1715'), 10);
  if (!Number.isInteger(appPort) || appPort < 0 || appPort > 65535) {
    throw new Error('Configuración inválida: APP_PORT debe ser un puerto entre 0 y 65535.');
  }
  const ttlHours = Number(get('JWT_TTL_HOURS', '720'));
  if (!Number.isFinite(ttlHours) || ttlHours <= 0) {
    throw new Error('Configuración inválida: JWT_TTL_HOURS debe ser un número positivo.');
  }

  const dbPathValue = get('DB_PATH', './data/quota.db');
  const dbPath = path.isAbsolute(dbPathValue) ? dbPathValue : path.resolve(rootDir, dbPathValue);

  const tlsCertPathValue = get('TLS_CERT_PATH', '');
  const tlsKeyPathValue = get('TLS_KEY_PATH', '');
  if ((tlsCertPathValue && !tlsKeyPathValue) || (!tlsCertPathValue && tlsKeyPathValue)) {
    throw new Error('Configuración inválida: TLS_CERT_PATH y TLS_KEY_PATH deben definirse juntos.');
  }
  const tlsCertPath = tlsCertPathValue
    ? (path.isAbsolute(tlsCertPathValue) ? tlsCertPathValue : path.resolve(rootDir, tlsCertPathValue))
    : null;
  const tlsKeyPath = tlsKeyPathValue
    ? (path.isAbsolute(tlsKeyPathValue) ? tlsKeyPathValue : path.resolve(rootDir, tlsKeyPathValue))
    : null;
  return {
    rootDir,
    appPort,
    pass: cfg.pass,
    key: cfg.key,
    ttlHours,
    dbPath,
<<<<<<< HEAD
    corsOrigin: get('CORS_ORIGIN', 'https://ocq.jmrg.cl'),
    tlsCertPath,
    tlsKeyPath,
=======
    corsOrigin: get('CORS_ORIGIN', 'http://ocq.jmrg.cl:1715'),
>>>>>>> 50a962939b9d80f045b1ab0b310511f6ca704754
  };
}
