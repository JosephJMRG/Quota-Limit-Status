import {
  computeVisual, elapsedSinceSyncSec, serverNowAtTick, formatCountdown,
  formatClockInTz, formatShortInTz, formatTzOffset,
} from './state.js';

const GROUPS = ['red', 'yellow', 'green'];
const NOTE_MAX = 14;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const els = {};

function byId(id) {
  return document.getElementById(id);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function timezoneOptions() {
  const zones = new Set();
  if (typeof Intl.supportedValuesOf === 'function') {
    try { Intl.supportedValuesOf('timeZone').forEach(z => zones.add(z)); } catch { /* fallback below */ }
  }
  if (zones.size === 0) {
    ['UTC', 'Etc/GMT+3', 'America/Santiago', 'America/Argentina/Buenos_Aires', 'America/Lima',
      'America/Bogota', 'America/Mexico_City', 'America/New_York', 'Europe/London',
      'Europe/Madrid', 'Asia/Tokyo', 'Australia/Sydney'].forEach(z => zones.add(z));
  }
  zones.add('UTC');
  zones.add('GMT');
  zones.add('Etc/GMT+3');
  for (let h = -12; h <= 14; h++) {
    for (const m of (h === 14 ? [0] : [0, 30])) {
      const sign = h < 0 ? '-' : '+';
      const offset = `${sign}${String(Math.abs(h)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      zones.add(offset);
      zones.add(`UTC${offset}`);
    }
  }
  return [...zones].sort((a, b) => a.localeCompare(b));
}

export function initUI() {
  const pwField = document.getElementById('login-password');
  Object.assign(els, {
    loginView: byId('login-view'),
    appView: byId('app-view'),
    loginForm: byId('login-form'),
    pwInput: pwField,
    loginBtn: byId('login-btn'),
    loginError: byId('login-error'),
    dashboardSubtitle: byId('dashboard-subtitle'),
    refreshIndicator: byId('refresh-indicator'),
    refreshBtn: byId('refresh-btn'),
    countTotal: byId('count-total'),
    countConsumed: byId('count-consumed'),
    count200k: byId('count-200k'),
    countUnknown: byId('count-unknown'),
    globalMessage: byId('global-message'),
    addForm: byId('add-form'),
    ipsInput: byId('ips-input'),
    noteInput: byId('note-input'),
    tagInput: byId('tag-input'),
    addBtn: byId('add-btn'),
    detectFamily: byId('detect-family'),
    detectFillBtn: byId('detect-fill-btn'),
    detectAddBtn: byId('detect-add-btn'),
    detectMessage: byId('detect-message'),
    batchSummary: byId('batch-summary'),
    listScroll: byId('list-scroll'),
    groupBodies: { red: byId('group-red'), yellow: byId('group-yellow'), green: byId('group-green') },
    groupCounts: { red: byId('group-count-red'), yellow: byId('group-count-yellow'), green: byId('group-count-green') },
    settingsForm: byId('settings-form'),
    tzInput: byId('tz-input'),
    thresholdInput: byId('threshold-input'),
    greenDeleteInput: byId('green-delete-input'),
    settingsBtn: byId('settings-btn'),
    settingsMessage: byId('settings-message'),
  });

  els.tzInput.replaceChildren(...timezoneOptions().map(z => el('option', '', z)));
  return els;
}

export function setMessage(node, text, kind = '') {
  node.textContent = text || '';
  node.className = 'msg' + (kind ? ` msg-${kind}` : '');
}

export function showLogin(message = '') {
  els.loginView.hidden = false;
  els.appView.hidden = true;
  setMessage(els.loginError, message, message ? 'error' : '');
  els.pwInput.focus();
}

export function showApp() {
  els.loginView.hidden = true;
  els.appView.hidden = false;
}

export function setLoginPassword(value) {
  els.pwInput.value = value;
}

export function getLoginPassword() {
  return els.pwInput.value;
}

export function renderDashboard(appState) {
  const ips = appState.ips;
  els.countTotal.textContent = String(ips.length);
  els.countConsumed.textContent = String(ips.filter(i => i.tag === 'Consumed').length);
  els.count200k.textContent = String(ips.filter(i => i.tag === '200k').length);
  els.countUnknown.textContent = String(ips.filter(i => i.tag === 'Unknown').length);
  const { tz, consumed_reset_time } = appState.settings;
  els.dashboardSubtitle.textContent =
    `Reset Consumed: ${consumed_reset_time || '21:00'} (${tz} · ${formatTzOffset(tz)})`;
  const syncTime = formatClockInTz(new Date(appState.serverNowMs || Date.now()).toISOString(), tz);
  els.refreshIndicator.textContent = `Auto-refresco: 5 s · sinc. ${syncTime}`;
}

export function markSyncPulse() {
  els.refreshIndicator.classList.remove('pulse');
  void els.refreshIndicator.offsetWidth;
  els.refreshIndicator.classList.add('pulse');
}

export function renderSettings(settings) {
  const options = [...els.tzInput.options].some(o => o.value === settings.tz);
  if (!options) els.tzInput.append(el('option', '', settings.tz));
  els.tzInput.value = settings.tz;
  els.thresholdInput.value = String(settings.yellow_threshold_min);
  els.greenDeleteInput.value = String(settings.green_auto_delete_hours ?? 2);
}

export function getSettingsForm() {
  const threshold = Number(els.thresholdInput.value);
  const greenDelete = Number(els.greenDeleteInput.value);
  return { tz: els.tzInput.value, yellow_threshold_min: threshold, green_auto_delete_hours: greenDelete };
}

export function getAddForm() {
  const lines = els.ipsInput.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return { raw: els.ipsInput.value, lines, note: els.noteInput.value.trim(), tag: els.tagInput.value };
}

export function setAddIps(text) {
  els.ipsInput.value = text;
}

export function getDetectFamily() {
  return els.detectFamily.value;
}

export function showBatchSummary(result) {
  const added = Array.isArray(result.added) ? result.added.length : 0;
  const duplicates = Array.isArray(result.skipped_duplicates) ? result.skipped_duplicates : [];
  const invalid = Array.isArray(result.invalid) ? result.invalid : [];
  const summary = `Agregadas: ${added} · Duplicadas omitidas: ${duplicates.length} · Inválidas: ${invalid.length}`;
  setMessage(els.batchSummary, summary, added ? 'ok' : (duplicates.length || invalid.length ? 'warn' : 'info'));
  if (invalid.length) {
    els.batchSummary.append(el('small', 'batch-detail',
      `Inválidas: ${invalid.map(i => `${i.ip || 'línea'}${i.reason ? ` (${i.reason})` : ''}`).join(', ')}`));
  }
  if (duplicates.length) {
    els.batchSummary.append(el('small', 'batch-detail',
      `Duplicadas: ${duplicates.map(d => d.ip).filter(Boolean).join(', ')}`));
  }
}

function findRow(id) {
  for (const row of els.listScroll.querySelectorAll('.ip-row')) {
    if (row.dataset.id === id) return row;
  }
  return null;
}

function createEditForm(ip, settings) {
  const form = el('form', 'edit-form');
  form.dataset.action = 'save';
  form.dataset.id = ip.id;

  const fields = [
    ['ip', 'IP', 'text', ip.ip],
    ['note', 'Nota', 'text', ip.note || ''],
  ];
  for (const [name, label, type, value] of fields) {
    const wrap = el('label', 'edit-field');
    wrap.append(el('span', '', label));
    const input = el('input');
    input.type = type;
    input.name = name;
    input.value = value;
    if (name === 'note') input.maxLength = NOTE_MAX;
    wrap.append(input);
    form.append(wrap);
  }

  const tagWrap = el('label', 'edit-field');
  tagWrap.append(el('span', '', 'Tag'));
  const tagSelect = el('select');
  tagSelect.name = 'tag';
  for (const tag of ['Consumed', '200k', 'Unknown']) {
    const opt = el('option', '', tag);
    opt.value = tag;
    opt.selected = ip.tag === tag;
    tagSelect.append(opt);
  }
  tagWrap.append(tagSelect);
  form.append(tagWrap);

  const stateWrap = el('label', 'edit-field');
  stateWrap.append(el('span', '', 'Estado'));
  const stateSelect = el('select');
  stateSelect.name = 'limit_reached';
  for (const [value, label] of [['1', 'Limit reached'], ['0', 'Not Limit reached']]) {
    const opt = el('option', '', label);
    opt.value = value;
    opt.selected = String(Number(ip.limit_reached)) === value;
    stateSelect.append(opt);
  }
  stateWrap.append(stateSelect);
  form.append(stateWrap);

  const timeWrap = el('label', 'edit-field');
  timeWrap.append(el('span', '', 'HH:MM (opcional)'));
  const timeInput = el('input');
  timeInput.type = 'text';
  timeInput.name = 'limit_reached_at';
  timeInput.placeholder = 'HH:MM';
  timeInput.value = formatClockInTz(ip.limit_reached_at, settings.tz);
  timeWrap.append(timeInput);
  form.append(timeWrap);

  const actions = el('div', 'edit-actions');
  const save = el('button', 'btn btn-primary btn-sm', 'Guardar');
  save.type = 'submit';
  const cancel = el('button', 'btn btn-sm', 'Cancelar');
  cancel.type = 'button';
  cancel.dataset.action = 'cancel';
  cancel.dataset.id = ip.id;
  actions.append(save, cancel);
  form.append(actions);
  return form;
}

function createRow(ip, visual, settings) {
  const row = el('div', 'ip-row');
  row.dataset.id = ip.id;
  row.dataset.group = visual.group;
  row.append(el('span', 'cell ip-cell', ip.ip));
  row.append(el('span', 'cell note-cell', ip.note || '—'));
  row.append(el('span', 'cell tag-cell', ip.tag));
  const limitText = Number(ip.limit_reached) === 1 ? 'Limit reached' : 'Not Limit reached';
  row.append(el('span', `cell state-cell ${Number(ip.limit_reached) === 1 ? 'state-limit' : 'state-free'}`, limitText));
  const registered = formatClockInTz(ip.limit_reached_at, settings.tz);
  row.append(el('span', 'cell reg-cell', registered ? `registrado a las ${registered}` : '—'));
  row.append(el('span', 'cell cd-cell', visual.group === 'green' ? '—' : formatCountdown(visual.remaining)));
  const updated = formatShortInTz(ip.updated_at || ip.created_at, settings.tz);
  const updCell = el('span', 'cell upd-cell', updated ? `act. ${updated}` : '');
  if (updated) updCell.title = `Actualizado: ${updated}`;
  row.append(updCell);

  const actions = el('span', 'cell actions-cell');
  const editBtn = el('button', 'btn btn-sm', 'Editar');
  editBtn.type = 'button';
  editBtn.dataset.action = 'edit';
  editBtn.dataset.id = ip.id;
  const deleteBtn = el('button', 'btn-icon', '×');
  deleteBtn.type = 'button';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.dataset.id = ip.id;
  deleteBtn.title = 'Borrar';
  deleteBtn.setAttribute('aria-label', `Borrar ${ip.ip}`);
  actions.append(editBtn, deleteBtn);
  row.append(actions);
  return row;
}

export function renderList(appState) {
  const elapsedSec = elapsedSinceSyncSec();
  const nowMs = serverNowAtTick();
  const grouped = { red: [], yellow: [], green: [] };
  for (const ip of appState.ips) {
    const visual = computeVisual(ip, appState.settings, elapsedSec, nowMs);
    grouped[visual.group].push({ ip, visual });
  }

  const existingEdit = appState.editingId ? findRow(appState.editingId) : null;
  const keepEditing = Boolean(existingEdit && existingEdit.classList.contains('editing'));

  for (const group of GROUPS) {
    els.groupCounts[group].textContent = String(grouped[group].length);
    const nodes = grouped[group].map(({ ip, visual }) => {
      if (keepEditing && ip.id === appState.editingId) return existingEdit;
      return createRow(ip, visual, appState.settings);
    });
    els.groupBodies[group].replaceChildren(...nodes);
  }
  if (appState.highlightId && Date.now() < appState.highlightUntil) {
    highlightRows([appState.highlightId], appState, false);
  }
}

// Actualiza cuentas regresivas en sitio; devuelve true si alguna fila cambió de grupo.
export function tickList(appState) {
  const elapsedSec = elapsedSinceSyncSec();
  const nowMs = serverNowAtTick();
  let changed = false;
  for (const row of els.listScroll.querySelectorAll('.ip-row:not(.editing)')) {
    const ip = appState.ips.find(item => item.id === row.dataset.id);
    if (!ip) { changed = true; break; }
    const visual = computeVisual(ip, appState.settings, elapsedSec, nowMs);
    if (visual.group !== row.dataset.group) { changed = true; break; }
    row.querySelector('.cd-cell').textContent = visual.group === 'green' ? '—' : formatCountdown(visual.remaining);
  }
  return changed;
}

export function startEditRow(id, appState) {
  const ip = appState.ips.find(item => item.id === id);
  const row = findRow(id);
  if (!ip || !row) return false;
  row.classList.add('editing');
  row.replaceChildren(createEditForm(ip, appState.settings));
  return true;
}

export function getEditValues(form) {
  const data = new FormData(form);
  return {
    ip: String(data.get('ip') || '').trim(),
    note: String(data.get('note') || '').trim(),
    tag: String(data.get('tag') || ''),
    limitReached: Number(data.get('limit_reached')) === 1 ? 1 : 0,
    hhmm: String(data.get('limit_reached_at') || '').trim(),
  };
}

export function isValidHHMM(value) {
  return !value || HHMM_RE.test(value);
}

export function highlightRows(ids, appState, scrollToFirst = true) {
  const valid = ids.filter(Boolean);
  if (!valid.length) return;
  appState.highlightId = valid[0];
  appState.highlightUntil = Date.now() + 2000;
  valid.forEach((id, index) => {
    const row = findRow(id);
    if (!row) return;
    row.classList.remove('highlight');
    void row.offsetWidth;
    row.classList.add('highlight');
    if (index === 0 && scrollToFirst) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => row.classList.remove('highlight'), 2000);
  });
}
