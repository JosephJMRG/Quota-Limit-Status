const TOKEN_KEY = 'quota_jwt';

function loadAuth() {
  return window.localStorage.getItem(TOKEN_KEY) || '';
}

export const state = {
  jwt: loadAuth(),
  serverNowMs: null,
  syncedClientMs: 0,
  settings: { tz: 'Etc/GMT+3', yellow_threshold_min: 120, consumed_reset_time: '21:00', green_auto_delete_hours: 2 },
  ips: [],
  highlightId: null,
  highlightUntil: 0,
  editingId: null,
  detectFamily: 'ipv4',
};

export function getToken() {
  return state.jwt;
}

export function setToken(auth) {
  state.jwt = auth ? String(auth) : '';
  if (state.jwt) localStorage.setItem(TOKEN_KEY, state.jwt);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearToken() {
  setToken('');
}

export function applyServerState(data) {
  state.syncedClientMs = Date.now();
  state.serverNowMs = Date.parse(data.server_now) || state.syncedClientMs;
  const greenHours = Number(data.settings?.green_auto_delete_hours ?? state.settings.green_auto_delete_hours);
  state.settings = {
    tz: data.settings?.tz || state.settings.tz,
    yellow_threshold_min: Number(data.settings?.yellow_threshold_min ?? state.settings.yellow_threshold_min),
    consumed_reset_time: data.settings?.consumed_reset_time || state.settings.consumed_reset_time,
    green_auto_delete_hours: Number.isFinite(greenHours) && greenHours >= 0 ? greenHours : 2,
  };
  state.ips = Array.isArray(data.ips) ? data.ips : [];
}

// server_now + delta desde Date.now(): reloj fluido sin desfase del cliente.
export function elapsedSinceSyncSec() {
  return state.syncedClientMs ? (Date.now() - state.syncedClientMs) / 1000 : 0;
}

export function serverNowAtTick() {
  return state.serverNowMs + elapsedSinceSyncSec() * 1000;
}

function tzParts(epochMs, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const parts = {};
  for (const part of dtf.formatToParts(new Date(epochMs))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return parts;
}

function tzOffsetMs(epochMs, tz) {
  const p = tzParts(epochMs, tz);
  const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return localAsUtc - Math.floor(epochMs / 1000) * 1000;
}

function zonedToUtc(year, month, day, hour, minute, tz) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let ts = guess - tzOffsetMs(guess, tz);
  ts = guess - tzOffsetMs(ts, tz);
  return ts;
}

// Primer reset >= referenceMs (momento de registro). Debe coincidir con backend.
export function consumedEndMs(referenceMs, tz, resetTime) {
  const [rh, rm] = String(resetTime || '21:00').split(':').map(Number);
  const hour = Number.isFinite(rh) ? rh : 21;
  const minute = Number.isFinite(rm) ? rm : 0;
  const ref = Number.isFinite(referenceMs) ? referenceMs : Date.now();
  const p = tzParts(ref, tz);
  let target = zonedToUtc(p.year, p.month, p.day, hour, minute, tz);
  if (target < ref) {
    const next = tzParts(ref + 86400000, tz);
    target = zonedToUtc(next.year, next.month, next.day, hour, minute, tz);
  }
  return target;
}

export function nextConsumedResetMs(nowMs, tz, resetTime) {
  const [rh, rm] = String(resetTime || '21:00').split(':').map(Number);
  const hour = Number.isFinite(rh) ? rh : 21;
  const minute = Number.isFinite(rm) ? rm : 0;
  const p = tzParts(nowMs, tz);
  let target = zonedToUtc(p.year, p.month, p.day, hour, minute, tz);
  if (target <= nowMs) {
    const next = tzParts(nowMs + 86400000, tz);
    target = zonedToUtc(next.year, next.month, next.day, hour, minute, tz);
  }
  return target;
}

export function cooldownEndMs(ip, settings, nowMs) {
  if (Number(ip.limit_reached) !== 1 || ip.tag === 'Unknown') return null;
  if (ip.tag === '200k') {
    const start = Date.parse(ip.limit_reached_at);
    return Number.isFinite(start) ? start + 5 * 3600 * 1000 : null;
  }
  if (ip.tag === 'Consumed') {
    const ref = Date.parse(ip.limit_reached_at);
    const refMs = Number.isFinite(ref) ? ref : nowMs;
    return consumedEndMs(refMs, settings.tz, settings.consumed_reset_time);
  }
  return null;
}

function normalizeGroup(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'red' || s === 'rojo') return 'red';
  if (s === 'yellow' || s === 'amarillo') return 'yellow';
  if (s === 'green' || s === 'verde') return 'green';
  return null;
}

export function computeVisual(ip, settings = state.settings, elapsedSec = elapsedSinceSyncSec(), nowMs = serverNowAtTick()) {
  const hasCooldown = Number(ip.limit_reached) === 1 && ip.tag !== 'Unknown';
  let remaining = null;
  if (hasCooldown) {
    if (typeof ip.remaining_seconds === 'number' && Number.isFinite(ip.remaining_seconds)) {
      remaining = Math.max(0, ip.remaining_seconds - elapsedSec);
    } else {
      const end = cooldownEndMs(ip, settings, nowMs);
      remaining = end == null ? null : Math.max(0, (end - nowMs) / 1000);
    }
  }

  const thresholdSec = Math.max(0, Number(settings.yellow_threshold_min) || 0) * 60;
  const serverGroup = normalizeGroup(ip.status);
  let group = 'green';
  if (serverGroup === 'green') {
    group = 'green';
  } else if (remaining != null && remaining > 0) {
    group = serverGroup || (remaining > thresholdSec ? 'red' : 'yellow');
  }
  return { group, remaining: group === 'green' ? null : remaining };
}

export function formatCountdown(seconds) {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

export function formatClockInTz(iso, tz) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(ms));
}

export function formatShortInTz(iso, tz) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(ms));
}

export function formatTzOffset(tz, nowMs = serverNowAtTick()) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(nowMs)).find(p => p.type === 'timeZoneName');
    if (part) return part.value;
  } catch { /* fallback below */ }
  const minutes = Math.round(tzOffsetMs(nowMs, tz) / 60000);
  const sign = minutes < 0 ? '-' : '+';
  return `GMT${sign}${Math.floor(Math.abs(minutes) / 60)}`;
}
