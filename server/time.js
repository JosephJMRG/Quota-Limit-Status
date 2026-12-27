const ianaZones = typeof Intl.supportedValuesOf === 'function'
  ? new Set(Intl.supportedValuesOf('timeZone'))
  : null;

const formatterCache = new Map();

function getFormatter(tz) {
  let fmt = formatterCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(tz, fmt);
  }
  return fmt;
}

export function normalizeTimeZone(tz) {
  if (typeof tz !== 'string') return null;
  let value = tz.trim();
  const offsetMatch = /^([+-])(\d{1,2})(?::?([0-5]\d))?$/.exec(value);
  if (offsetMatch) {
    const hours = Number(offsetMatch[2]);
    const minutes = Number(offsetMatch[3] ?? 0);
    if (hours > 14 || (hours === 14 && minutes !== 0)) return null;
    value = `${offsetMatch[1]}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }
  if (ianaZones && !ianaZones.has(value)) {
    // Etc/GMT±N, UTC, GMT y offsets no aparecen en supportedValuesOf: validar con Intl.
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
    } catch {
      return null;
    }
    return value;
  }
  try {
    getFormatter(value);
    return value;
  } catch {
    return null;
  }
}

export function isTimeZone(tz) {
  return normalizeTimeZone(tz) !== null;
}

export function zonedParts(date, tz) {
  const parts = {};
  for (const part of getFormatter(tz).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  if (parts.hour === 24) parts.hour = 0;
  return parts;
}

export function toIso(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function parseHHMM(value) {
  if (typeof value !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

export function isIsoUtc(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value.trim())
    && Number.isFinite(Date.parse(value));
}

export function normalizeIsoUtc(value) {
  if (!isIsoUtc(value)) return null;
  return toIso(new Date(value.trim()));
}

// Convierte una hora local "wall clock" (en ms como si fuera UTC) a instante UTC.
function wallToUtc(tz, wallMs) {
  let guess = wallMs;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = asUtc - guess;
    const next = wallMs - offset;
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

export function hhmmToUtcIso(hhmm, tz, now = new Date()) {
  const parsed = parseHHMM(hhmm);
  if (!parsed) return null;
  const local = zonedParts(now, tz);
  const wallToday = Date.UTC(local.year, local.month - 1, local.day, parsed.hour, parsed.minute, 0);
  let result = wallToUtc(tz, wallToday);
  if (result.getTime() > now.getTime()) {
    const wallYesterday = Date.UTC(local.year, local.month - 1, local.day - 1, parsed.hour, parsed.minute, 0);
    result = wallToUtc(tz, wallYesterday);
  }
  return toIso(result);
}

// Primer reset >= reference (momento de registro). Si no hay referencia, usa now.
export function consumedEnd(tz, resetHHMM = '21:00', reference = new Date()) {
  const parsed = parseHHMM(resetHHMM);
  if (!parsed) return null;
  const ref = reference instanceof Date ? reference : new Date(reference);
  if (!Number.isFinite(ref.getTime())) return null;
  const local = zonedParts(ref, tz);
  let candidate = wallToUtc(tz, Date.UTC(local.year, local.month - 1, local.day, parsed.hour, parsed.minute, 0));
  if (candidate.getTime() < ref.getTime()) {
    candidate = wallToUtc(tz, Date.UTC(local.year, local.month - 1, local.day + 1, parsed.hour, parsed.minute, 0));
  }
  return candidate;
}

// Compat: siguiente reset desde now (usado por UI legacy / tests).
export function nextConsumedReset(tz, resetHHMM = '21:00', now = new Date()) {
  const parsed = parseHHMM(resetHHMM);
  if (!parsed) return null;
  const local = zonedParts(now, tz);
  const today = wallToUtc(tz, Date.UTC(local.year, local.month - 1, local.day, parsed.hour, parsed.minute, 0));
  if (today.getTime() > now.getTime()) return today;
  return wallToUtc(tz, Date.UTC(local.year, local.month - 1, local.day + 1, parsed.hour, parsed.minute, 0));
}

export function computeStatus(record, settings, now = new Date()) {
  if (record.limit_reached !== 1 || record.tag === 'Unknown') {
    return { ends_at: null, remaining_seconds: null, status: 'GREEN' };
  }

  let end = null;
  if (record.tag === 'Consumed') {
    // El fin se ancla al momento en que se marcó la IP (limit_reached_at).
    // Una vez pasado ese reset, la IP queda GREEN y no reinicia al día siguiente.
    const ref = record.limit_reached_at ? new Date(record.limit_reached_at) : now;
    end = consumedEnd(settings.tz, settings.consumed_reset_time, ref);
  } else if (record.tag === '200k' && record.limit_reached_at) {
    const start = Date.parse(record.limit_reached_at);
    if (Number.isFinite(start)) end = new Date(start + 5 * 3600 * 1000);
  }
  if (!end) {
    return { ends_at: null, remaining_seconds: null, status: 'GREEN' };
  }

  const ms = end.getTime() - now.getTime();
  const remainingSeconds = ms > 0 ? Math.ceil(ms / 1000) : 0;
  const thresholdMs = Number(settings.yellow_threshold_min) * 60 * 1000;
  const status = ms <= 0 ? 'GREEN' : (ms <= thresholdMs ? 'YELLOW' : 'RED');
  return { ends_at: toIso(end), remaining_seconds: remainingSeconds, status };
}
