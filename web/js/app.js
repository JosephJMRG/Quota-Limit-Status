import { api, configureApi, ApiError } from './api.js';
import {
  state, getToken, setToken, clearToken, applyServerState,
} from './state.js';
import * as ui from './ui.js';

let syncTimer = null;
let tickTimer = null;
let pendingRender = false;

function stopTimers() {
  clearInterval(syncTimer);
  clearInterval(tickTimer);
  syncTimer = null;
  tickTimer = null;
}

function startTimers() {
  stopTimers();
  syncTimer = setInterval(() => { refreshState(); }, 5000);
  tickTimer = setInterval(onTick, 1000);
}

function onTick() {
  if (state.editingId) {
    if (ui.tickList(state)) pendingRender = true;
    return;
  }
  if (ui.tickList(state)) ui.renderList(state);
}

async function refreshState({ silent = false } = {}) {
  try {
    const data = await api.getState();
    applyServerState(data);
    ui.renderDashboard(state);
    if (document.activeElement !== ui.els.tzInput && document.activeElement !== ui.els.thresholdInput) {
      ui.renderSettings(state.settings);
    }
    ui.renderList(state);
    ui.markSyncPulse();
    if (!silent) ui.setMessage(ui.els.globalMessage, '');
  } catch (err) {
    if (err.status === 401) return;
    if (!silent) ui.setMessage(ui.els.globalMessage, err.message, 'error');
  }
}

function highlightDuplicates(result) {
  const ids = (Array.isArray(result.skipped_duplicates) ? result.skipped_duplicates : [])
    .map(d => d.existing_id).filter(Boolean);
  if (ids.length) ui.highlightRows(ids, state);
}

async function onLogin(event) {
  event.preventDefault();
  ui.setMessage(ui.els.loginError, '');
  ui.els.loginBtn.disabled = true;
  try {
    const data = await api.login(ui.getLoginPassword());
    if (!data.token) throw new ApiError('invalid_response', 'Respuesta de login inválida.');
    setToken(data.token);
    ui.setLoginPassword('');
    ui.showApp();
    startTimers();
    await refreshState();
  } catch (err) {
    const msg = err.status === 401 ? 'Contraseña incorrecta.'
      : err.status === 429 ? 'Demasiados intentos. Espere unos minutos antes de reintentar.'
        : err.message;
    ui.setMessage(ui.els.loginError, msg, 'error');
  } finally {
    ui.els.loginBtn.disabled = false;
  }
}

async function onAdd(event) {
  event.preventDefault();
  ui.setMessage(ui.els.batchSummary, '');
  const { lines, note, tag } = ui.getAddForm();
  if (!lines.length) {
    ui.setMessage(ui.els.batchSummary, 'Ingrese al menos una IP.', 'error');
    return;
  }
  if (note.length > 14) {
    ui.setMessage(ui.els.batchSummary, 'La nota no puede superar 14 caracteres.', 'error');
    return;
  }
  ui.els.addBtn.disabled = true;
  try {
    const result = await api.addIps({ ips: lines, tag, note });
    ui.showBatchSummary(result);
    await refreshState({ silent: true });
    highlightDuplicates(result);
    if (Array.isArray(result.added) && result.added.length) ui.els.ipsInput.value = '';
  } catch (err) {
    ui.setMessage(ui.els.batchSummary, err.message, 'error');
  } finally {
    ui.els.addBtn.disabled = false;
  }
}

async function onDetect(withAdd) {
  ui.setMessage(ui.els.detectMessage, 'Detectando IP pública…');
  ui.els.detectFillBtn.disabled = true;
  ui.els.detectAddBtn.disabled = true;
  try {
    const ip = await api.detectPublicIp(ui.getDetectFamily());
    ui.setMessage(ui.els.detectMessage, `IP detectada: ${ip}`, 'ok');
    if (!withAdd) {
      ui.setAddIps(ip);
      return;
    }
    const { note, tag } = ui.getAddForm();
    const result = await api.addIps({ ip, tag, note });
    const summary = Array.isArray(result.added)
      ? result
      : { added: [result], skipped_duplicates: [], invalid: [] };
    ui.showBatchSummary(summary);
    await refreshState({ silent: true });
    highlightDuplicates(summary);
  } catch (err) {
    ui.setMessage(ui.els.detectMessage, err.message, 'error');
  } finally {
    ui.els.detectFillBtn.disabled = false;
    ui.els.detectAddBtn.disabled = false;
  }
}

async function onListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'edit') {
    if (state.editingId && state.editingId !== id) {
      state.editingId = null;
      ui.renderList(state);
    }
    if (ui.startEditRow(id, state)) {
      state.editingId = id;
      ui.setMessage(ui.els.globalMessage, '');
    }
  } else if (action === 'cancel') {
    state.editingId = null;
    ui.renderList(state);
    if (pendingRender) { pendingRender = false; ui.renderList(state); }
  } else if (action === 'delete') {
    ui.setMessage(ui.els.globalMessage, '');
    try {
      await api.deleteIp(id);
      if (state.editingId === id) state.editingId = null;
      await refreshState({ silent: true });
    } catch (err) {
      ui.setMessage(ui.els.globalMessage, err.message, 'error');
    }
  }
}

async function onListSubmit(event) {
  const form = event.target.closest('form[data-action="save"]');
  if (!form) return;
  event.preventDefault();
  const id = form.dataset.id;
  const values = ui.getEditValues(form);
  if (!values.ip) {
    ui.setMessage(ui.els.globalMessage, 'La IP no puede estar vacía.', 'error');
    return;
  }
  if (values.note.length > 14) {
    ui.setMessage(ui.els.globalMessage, 'La nota no puede superar 14 caracteres.', 'error');
    return;
  }
  if (!ui.isValidHHMM(values.hhmm)) {
    ui.setMessage(ui.els.globalMessage, 'Hora inválida: use HH:MM (00:00–23:59).', 'error');
    return;
  }
  const payload = {
    ip: values.ip,
    note: values.note,
    tag: values.tag,
    limit_reached: values.limitReached,
  };
  if (values.limitReached === 1 && values.hhmm) payload.limit_reached_at = values.hhmm;
  try {
    await api.updateIp(id, payload);
    state.editingId = null;
    pendingRender = false;
    ui.setMessage(ui.els.globalMessage, 'IP actualizada.', 'ok');
    await refreshState({ silent: true });
  } catch (err) {
    if (err.status === 409 && err.data && err.data.existing_id) {
      ui.setMessage(ui.els.globalMessage, 'Ya existe otra IP con esa dirección; se resalta la fila existente.', 'error');
      await refreshState({ silent: true });
      ui.highlightRows([err.data.existing_id], state);
    } else {
      ui.setMessage(ui.els.globalMessage, err.message, 'error');
    }
  }
}

async function onSettingsSubmit(event) {
  event.preventDefault();
  ui.setMessage(ui.els.settingsMessage, '');
  const { tz, yellow_threshold_min, green_auto_delete_hours } = ui.getSettingsForm();
  if (!tz || !Number.isInteger(yellow_threshold_min) || yellow_threshold_min < 0 || !Number.isFinite(green_auto_delete_hours) || green_auto_delete_hours < 0) {
    ui.setMessage(ui.els.settingsMessage, 'Ingrese zona horaria, umbral amarillo y auto-borrado en verde validos (0 desactiva).', 'error');
    return;
  }
  ui.els.settingsBtn.disabled = true;
  try {
    await api.updateSettings({ tz, yellow_threshold_min, green_auto_delete_hours });
    ui.setMessage(ui.els.settingsMessage, 'Configuracion guardada; estados recalculados.', 'ok');
    await refreshState({ silent: true });
  } catch (err) {
    ui.setMessage(ui.els.settingsMessage, err.message, 'error');
  } finally {
    ui.els.settingsBtn.disabled = false;
  }
}

function bindEvents() {
  ui.els.loginForm.addEventListener('submit', onLogin);
  ui.els.refreshBtn.addEventListener('click', () => refreshState());
  ui.els.addForm.addEventListener('submit', onAdd);
  ui.els.detectFillBtn.addEventListener('click', () => onDetect(false));
  ui.els.detectAddBtn.addEventListener('click', () => onDetect(true));
  ui.els.listScroll.addEventListener('click', onListClick);
  ui.els.listScroll.addEventListener('submit', onListSubmit);
  ui.els.settingsForm.addEventListener('submit', onSettingsSubmit);
}

configureApi({
  tokenProvider: getToken,
  unauthorizedHandler: () => {
    clearToken();
    state.editingId = null;
    stopTimers();
    ui.showLogin('Sesión expirada o token inválido. Ingrese nuevamente.');
  },
});

ui.initUI();
bindEvents();

if (getToken()) {
  ui.showApp();
  startTimers();
  refreshState();
} else {
  ui.showLogin();
}
