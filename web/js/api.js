let tokenProvider = () => '';
let unauthorizedHandler = () => {};

export function configureApi({ tokenProvider: getToken, unauthorizedHandler: onUnauthorized }) {
  tokenProvider = getToken;
  unauthorizedHandler = onUnauthorized;
}

export class ApiError extends Error {
  constructor(code, message, status = 0, data = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const authValue = tokenProvider();
    if (authValue) headers['Authorization'] = `Bearer ${authValue}`;
  }
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network', 'No se pudo conectar con el servidor.');
  }
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (res.status === 401 && auth) {
    unauthorizedHandler();
    throw new ApiError('unauthorized', data.message || 'Sesión expirada. Ingrese nuevamente.', 401, data);
  }
  if (!res.ok) {
    throw new ApiError(data.error || 'error', data.message || `Error ${res.status} en la solicitud.`, res.status, data);
  }
  return data;
}

function isValidIPv4(s) {
  const parts = s.split('.');
  return parts.length === 4 && parts.every(p =>
    /^\d{1,3}$/.test(p) && Number(p) <= 255 && (p === '0' || !p.startsWith('0')));
}

function isValidIPv6(s) {
  if (!s.includes(':') || /[^0-9a-fA-F:]/.test(s) || s.includes(':::')) return false;
  const halves = s.split('::');
  if (halves.length > 2) return false;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1) return left.length === 8 && left.every(g => /^[0-9a-fA-F]{1,4}$/.test(g));
  if ([...left, ...right].some(g => !/^[0-9a-fA-F]{1,4}$/.test(g))) return false;
  return left.length + right.length < 8;
}

export function isValidIp(ip) {
  return isValidIPv4(ip) || isValidIPv6(ip);
}

export const api = {
  login: password => request('/api/login', { method: 'POST', body: { password }, auth: false }),
  getState: () => request('/api/state'),
  addIps: payload => request('/api/ips', { method: 'POST', body: payload }),
  updateIp: (id, payload) => request(`/api/ips/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
  deleteIp: id => request(`/api/ips/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateSettings: payload => request('/api/settings', { method: 'PUT', body: payload }),
  async detectPublicIp(family) {
    const url = family === 'ipv6' ? 'https://api64.ipify.org?format=text' : 'https://api4.ipify.org?format=text';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('respuesta inválida');
      const ip = (await res.text()).trim();
      if (!isValidIp(ip)) throw new Error('IP inválida');
      return ip;
    } catch {
      throw new ApiError('detect', 'No se pudo detectar la IP pública (tiempo agotado o red no disponible).');
    } finally {
      clearTimeout(timer);
    }
  },
};
