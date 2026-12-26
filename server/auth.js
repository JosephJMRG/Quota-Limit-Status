import crypto from 'node:crypto';

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 10;
const attempts = new Map();

function b64url(data) {
  return Buffer.from(data).toString('base64url');
}

export function clientIp(req) {
  const raw = req.socket.remoteAddress || '';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

export function checkRateLimit(ip, now = Date.now()) {
  const entry = attempts.get(ip);
  if (entry && entry.resetAt > now && entry.count >= RATE_LIMIT_MAX_FAILURES) {
    return Math.ceil((entry.resetAt - now) / 1000);
  }
  return 0;
}

export function recordFailedLogin(ip, now = Date.now()) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip) {
  attempts.delete(ip);
}

export function matchesPass(candidate, expected) {
  const a = crypto.createHash('sha256').update(String(candidate ?? '')).digest();
  const b = crypto.createHash('sha256').update(String(expected ?? '')).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueToken(config, nowSec = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ iat: nowSec, exp: nowSec + Math.round(config.ttlHours * 3600) }));
  const signingInput = `${header}.${payload}`;
  const signature = crypto.createHmac('sha256', config.key).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyToken(token, config, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (header.alg !== 'HS256') return false;
    const expected = crypto.createHmac('sha256', config.key)
      .update(`${parts[0]}.${parts[1]}`).digest();
    const received = Buffer.from(parts[2], 'base64url');
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return false;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return Number.isFinite(payload.exp) && payload.exp > nowSec;
  } catch {
    return false;
  }
}

export function bearerToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function authenticate(req, config) {
  return verifyToken(bearerToken(req), config);
}
