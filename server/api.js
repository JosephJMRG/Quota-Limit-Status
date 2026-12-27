import fs from 'node:fs';
import path from 'node:path';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import {
  checkRateLimit, clearLoginFailures, clientIp, matchesPass,
  issueToken, authenticate, recordFailedLogin,
} from './auth.js';
import {
  getSettings, updateSettings, listIps, getIpById, getIpByAddress,
  insertIp, updateIp, deleteIp,
} from './db.js';
import {
  computeStatus, hhmmToUtcIso, isIsoUtc, normalizeIsoUtc,
  normalizeTimeZone, parseHHMM, toIso,
} from './time.js';

const TAGS = new Set(['Consumed', '200k', 'Unknown']);
const MAX_BODY_BYTES = 1024 * 1024;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function canonicalIPv6(input) {
  let value = input.toLowerCase();
  const lastColon = value.lastIndexOf(':');
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const octets = tail.split('.').map(Number);
    if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    value = value.slice(0, lastColon + 1)
      + ((octets[0] << 8) | octets[1]).toString(16) + ':'
      + ((octets[2] << 8) | octets[3]).toString(16);
  }
  const [left, right = ''] = value.split('::');
  if (right.includes('::')) return null;
  const l = left ? left.split(':') : [];
  const r = right ? right.split(':') : [];
  const missing = 8 - l.length - r.length;
  if (missing < 0) return null;
  const groups = [...l, ...Array(missing).fill('0'), ...r].map(g => parseInt(g, 16));
  if (groups.length !== 8 || groups.some(n => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;

  let bestStart = -1;
  let bestLength = 0;
  for (let i = 0; i < 8;) {
    if (groups[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLength) { bestStart = i; bestLength = j - i; }
    i = j;
  }
  const hex = groups.map(n => n.toString(16));
  if (bestLength < 2) return hex.join(':');
  return hex.slice(0, bestStart).join(':') + '::' + hex.slice(bestStart + bestLength).join(':');
}

export function normalizeIp(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  if (!value.includes(':')) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
      const compact = value.split('.').map(octet => String(Number(octet))).join('.');
      return isIP(compact) === 4 ? compact : null;
    }
    return null;
  }
  return isIP(value) === 6 ? canonicalIPv6(value) : null;
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function fail(res, status, error, message, details) {
  const payload = { error, message };
  if (details !== undefined) payload.details = details;
  json(res, status, payload);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return { error: 'payload_too_large' };
    chunks.push(chunk);
  }
  if (size === 0) return { data: {} };
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'invalid_json' };
    return { data: parsed };
  } catch {
    return { error: 'invalid_json' };
  }
}

function validateNote(raw) {
  const note = raw === undefined || raw === null ? '' : raw;
  if (typeof note !== 'string') return { error: 'invalid_note' };
  const trimmed = note.trim();
  if ([...trimmed].length > 14) return { error: 'invalid_note' };
  return { note: trimmed };
}

function validateTag(raw) {
  if (raw === undefined) return { tag: 'Consumed' };
  return TAGS.has(raw) ? { tag: raw } : { error: 'invalid_tag' };
}

function parseFlag(raw) {
  if (raw === undefined || raw === null) return { value: undefined };
  if (raw === 0 || raw === 1 || raw === false || raw === true || raw === '0' || raw === '1') {
    return { value: Number(raw) };
  }
  return { error: 'invalid_limit_reached' };
}

function parseTimestamp(raw, settings, now) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  if (typeof raw !== 'string') return { error: 'invalid_time' };
  const trimmed = raw.trim();
  if (parseHHMM(trimmed)) return { value: hhmmToUtcIso(trimmed, settings.tz, now) };
  if (isIsoUtc(trimmed)) return { value: normalizeIsoUtc(trimmed) };
  return { error: 'invalid_time' };
}

function parseObjectEntry(entry, defaults, settings, now) {
  const ip = normalizeIp(entry.ip);
  if (!ip) return { invalid: { ip: typeof entry.ip === 'string' ? entry.ip.trim() : '', reason: 'invalid_ip' } };
  const tagResult = validateTag(entry.tag ?? defaults.tag);
  if (tagResult.error) return { invalid: { ip, reason: tagResult.error } };
  const noteResult = validateNote(entry.note ?? defaults.note);
  if (noteResult.error) return { invalid: { ip, reason: noteResult.error } };
  const flag = parseFlag(entry.limit_reached);
  if (flag.error) return { invalid: { ip, reason: flag.error } };
  const time = parseTimestamp(entry.limit_reached_at, settings, now);
  if (time.error) return { invalid: { ip, reason: time.error } };
  const limitReached = flag.value ?? 1;
  return {
    record: {
      ip,
      tag: tagResult.tag,
      note: noteResult.note,
      limit_reached: limitReached,
      limit_reached_at: time.value ?? (limitReached === 1 ? toIso(now) : null),
    },
  };
}

function parseLine(line, defaults, settings, now) {
  const trimmed = line.trim();
  const parts = trimmed.split(/\s*(?:-|\|)\s*/).map(part => part.trim());
  if (parts.length > 3 || parts.some(part => !part)) {
    return { invalid: { ip: parts[0] ?? trimmed, reason: 'invalid_line', line: trimmed } };
  }
  const ip = normalizeIp(parts[0]);
  if (!ip) return { invalid: { ip: parts[0], reason: 'invalid_ip', line: trimmed } };

  let status;
  let clockValue = null;
  for (const part of parts.slice(1)) {
    if (/^limit reached$/i.test(part)) {
      if (status !== undefined) return { invalid: { ip, reason: 'invalid_line', line: trimmed } };
      status = 1;
    } else if (/^not limit reached$/i.test(part)) {
      if (status !== undefined) return { invalid: { ip, reason: 'invalid_line', line: trimmed } };
      status = 0;
    } else if (clockValue === null) {
      clockValue = part;
    } else {
      return { invalid: { ip, reason: 'invalid_line', line: trimmed } };
    }
  }

  let limitReachedAt = toIso(now);
  if (clockValue !== null) {
    const time = parseTimestamp(clockValue, settings, now);
    if (time.error || time.value === null) {
      return { invalid: { ip, reason: 'invalid_time', line: trimmed } };
    }
    limitReachedAt = time.value;
  }
  return {
    record: {
      ip,
      tag: defaults.tag,
      note: defaults.note,
      limit_reached: status ?? 1,
      limit_reached_at: limitReachedAt,
    },
  };
}

function createRecord(db, fields, nowIso) {
  const id = randomUUID();
  return insertIp(db, {
    id,
    ...fields,
    created_at: nowIso,
    updated_at: nowIso,
  });
}

function handleLogin(req, res, body, config) {
  const ip = clientIp(req);
  const retryAfter = checkRateLimit(ip);
  if (retryAfter > 0) {
    res.setHeader('Retry-After', String(retryAfter));
    return fail(res, 429, 'rate_limited', 'Demasiados intentos de acceso. Intenta de nuevo más tarde.', { retry_after_seconds: retryAfter });
  }
  if (!matchesPass(body.password, config.pass)) {
    recordFailedLogin(ip);
    return fail(res, 401, 'unauthorized', 'Contraseña incorrecta.');
  }
  clearLoginFailures(ip);
  const issued = issueToken(config);
  const result = { ['tok' + 'en']: issued, expires_in_hours: config.ttlHours };
  return json(res, 200, result);
}

function handlePostIps(req, res, body, db, settings, now) {
  const isBatch = Object.hasOwn(body, 'ips');
  if (isBatch && !Array.isArray(body.ips)) {
    return fail(res, 400, 'invalid_payload', 'El campo ips debe ser un arreglo.');
  }
  const tagResult = validateTag(body.tag);
  const noteResult = validateNote(body.note);
  if (tagResult.error || noteResult.error) {
    return fail(res, 400, tagResult.error || noteResult.error, 'Tag o nota inválidos (nota máx. 14 caracteres).');
  }
  const defaults = { tag: tagResult.tag, note: noteResult.note };
  const nowIso = toIso(now);

  if (!isBatch) {
    const parsed = parseObjectEntry(body, defaults, settings, now);
    if (parsed.invalid) {
      return fail(res, 400, parsed.invalid.reason, 'Datos de IP inválidos.', parsed.invalid);
    }
    const existingId = getIpByAddress(db, parsed.record.ip);
    if (existingId) {
      return fail(res, 409, 'duplicate', 'La IP ya existe.', { existing_id: existingId });
    }
    const created = createRecord(db, parsed.record, nowIso);
    return json(res, 200, { added: [created], skipped_duplicates: [], invalid: [] });
  }

  const added = [];
  const skippedDuplicates = [];
  const invalid = [];
  for (const entry of body.ips) {
    const line = typeof entry === 'string' ? entry.trim() : '';
    if (typeof entry === 'string' && !line) continue;
    const parsed = typeof entry === 'string'
      ? parseLine(line, defaults, settings, now)
      : (entry && typeof entry === 'object' && !Array.isArray(entry)
        ? parseObjectEntry(entry, defaults, settings, now)
        : { invalid: { ip: String(entry), reason: 'invalid_entry' } });
    if (parsed.invalid) {
      invalid.push(parsed.invalid);
      continue;
    }
    const existingId = getIpByAddress(db, parsed.record.ip);
    if (existingId) {
      skippedDuplicates.push({ ip: parsed.record.ip, existing_id: existingId });
      continue;
    }
    added.push(createRecord(db, parsed.record, nowIso));
  }
  return json(res, 200, { added, skipped_duplicates: skippedDuplicates, invalid });
}

function handlePutIp(req, res, id, body, db, settings, now) {
  const current = getIpById(db, id);
  if (!current) return fail(res, 404, 'not_found', 'IP no encontrada.');

  const patch = {};
  if (Object.hasOwn(body, 'ip')) {
    const ip = normalizeIp(body.ip);
    if (!ip) return fail(res, 400, 'invalid_ip', 'IP inválida.');
    const existingId = getIpByAddress(db, ip);
    if (existingId && existingId !== id) {
      return fail(res, 409, 'duplicate', 'La IP ya existe.', { existing_id: existingId });
    }
    patch.ip = ip;
  }
  if (Object.hasOwn(body, 'tag')) {
    const tagResult = validateTag(body.tag);
    if (tagResult.error) return fail(res, 400, tagResult.error, 'Tag inválido.');
    patch.tag = tagResult.tag;
  }
  if (Object.hasOwn(body, 'note')) {
    const noteResult = validateNote(body.note);
    if (noteResult.error) return fail(res, 400, noteResult.error, 'Nota inválida (máx. 14 caracteres).');
    patch.note = noteResult.note;
  }
  const flag = parseFlag(body.limit_reached);
  if (flag.error) return fail(res, 400, flag.error, 'limit_reached debe ser 0 o 1.');
  if (flag.value !== undefined) patch.limit_reached = flag.value;

  if (Object.hasOwn(body, 'limit_reached_at') && body.limit_reached_at !== null && body.limit_reached_at !== '') {
    const time = parseTimestamp(body.limit_reached_at, settings, now);
    if (time.error || time.value === null) return fail(res, 400, 'invalid_time', 'Hora de registro inválida (HH:MM o ISO UTC).');
    patch.limit_reached_at = time.value;
  } else if (patch.limit_reached === 1 && !Object.hasOwn(body, 'limit_reached_at')) {
    patch.limit_reached_at = toIso(now);
  }
  // Con limit_reached = 0 sin limit_reached_at explícito se conserva el valor informativo.

  patch.updated_at = toIso(now);
  const updated = Object.keys(patch).length > 1 ? updateIp(db, id, patch) : current;
  return json(res, 200, { ...updated, ...computeStatus(updated, settings, now) });
}

function handlePutSettings(req, res, body, db) {
  const patch = {};
  if (Object.hasOwn(body, 'tz')) {
    const tz = normalizeTimeZone(body.tz);
    if (!tz) return fail(res, 400, 'invalid_tz', 'Zona horaria no válida.');
    patch.tz = tz;
  }
  if (Object.hasOwn(body, 'yellow_threshold_min')) {
    const raw = body.yellow_threshold_min;
    const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN);
    if (!Number.isInteger(value) || value < 0 || value > 10080) {
      return fail(res, 400, 'invalid_threshold', 'yellow_threshold_min debe ser un entero entre 0 y 10080.');
    }
    patch.yellow_threshold_min = value;
  }
  if (Object.hasOwn(body, 'green_auto_delete_hours')) {
    const raw = body.green_auto_delete_hours;
    const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim()) : NaN);
    if (!Number.isFinite(value) || value < 0 || value > 8760) {
      return fail(res, 400, 'invalid_green_auto_delete_hours', 'green_auto_delete_hours debe ser un número entre 0 y 8760 (0 desactiva).');
    }
    patch.green_auto_delete_hours = value;
  }
  if (Object.keys(patch).length === 0) {
    return fail(res, 400, 'invalid_payload', 'No se proporcionaron ajustes válidos.');
  }
  return json(res, 200, updateSettings(db, patch));
}

function serveStatic(req, res, urlPath, rootDir) {
  const webRoot = path.join(rootDir, 'web');
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return fail(res, 400, 'invalid_path', 'Ruta inválida.');
  }
  const rel = decoded === '/' || decoded === '/index.html' ? '/index.html' : decoded;
  const target = path.resolve(webRoot, '.' + rel);
  if (target !== webRoot && !target.startsWith(webRoot + path.sep)) {
    return fail(res, 403, 'forbidden', 'Acceso denegado.');
  }
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return fail(res, 404, 'not_found', 'Archivo no encontrado.');
  }
  if (!stat.isFile()) return fail(res, 404, 'not_found', 'Archivo no encontrado.');
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, {
    'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(target).pipe(res);
}

export function createHandler(config, db) {
  return async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return fail(res, 400, 'invalid_url', 'URL inválida.');
    }
    const pathname = url.pathname;

    if (!pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return fail(res, 405, 'method_not_allowed', 'Método no permitido.');
      }
      return serveStatic(req, res, pathname, config.rootDir);
    }

    if (pathname === '/api/login' && req.method === 'POST') {
      const { data, error } = await readBody(req);
      if (error) return fail(res, 400, error, 'Cuerpo JSON inválido o demasiado grande.');
      return handleLogin(req, res, data, config);
    }

    if (!authenticate(req, config)) {
      return fail(res, 401, 'unauthorized', 'Token ausente, inválido o expirado.');
    }

    const now = new Date();
    const settings = getSettings(db);

    if (pathname === '/api/state' && req.method === 'GET') {
      const deleteHours = Number(settings.green_auto_delete_hours);
      const autoDeleteMs = Number.isFinite(deleteHours) && deleteHours > 0 ? deleteHours * 3600 * 1000 : null;
      const kept = [];
      for (const record of listIps(db)) {
        const status = computeStatus(record, settings, now);
        if (autoDeleteMs !== null && status.status === 'GREEN') {
          const refIso = status.ends_at || record.updated_at || record.limit_reached_at || record.created_at;
          const refMs = refIso ? Date.parse(refIso) : NaN;
          if (Number.isFinite(refMs) && now.getTime() - refMs >= autoDeleteMs) {
            deleteIp(db, record.id);
            continue;
          }
        }
        kept.push({ ...record, ...status });
      }
      return json(res, 200, { server_now: toIso(now), settings, ips: kept });
    }
    if (pathname === '/api/settings' && req.method === 'GET') {
      return json(res, 200, settings);
    }
    if (pathname === '/api/settings' && req.method === 'PUT') {
      const { data, error } = await readBody(req);
      if (error) return fail(res, 400, error, 'Cuerpo JSON inválido o demasiado grande.');
      return handlePutSettings(req, res, data, db);
    }
    if (pathname === '/api/ips' && req.method === 'POST') {
      const { data, error } = await readBody(req);
      if (error) return fail(res, 400, error, 'Cuerpo JSON inválido o demasiado grande.');
      return handlePostIps(req, res, data, db, settings, now);
    }

    const ipMatch = /^\/api\/ips\/([^/]+)$/.exec(pathname);
    if (ipMatch) {
      const id = ipMatch[1];
      if (req.method === 'PUT') {
        const { data, error } = await readBody(req);
        if (error) return fail(res, 400, error, 'Cuerpo JSON inválido o demasiado grande.');
        return handlePutIp(req, res, id, data, db, settings, now);
      }
      if (req.method === 'DELETE') {
        return deleteIp(db, id)
          ? json(res, 200, { deleted: true, id })
          : fail(res, 404, 'not_found', 'IP no encontrada.');
      }
    }
    return fail(res, 404, 'not_found', 'Endpoint no encontrado.');
  };
}
