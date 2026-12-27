import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS ips (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL CHECK(tag IN ('Consumed','200k','Unknown')),
  note TEXT NOT NULL DEFAULT '',
  limit_reached INTEGER NOT NULL DEFAULT 1 CHECK(limit_reached IN (0,1)),
  limit_reached_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const DEFAULTS = [
  ['tz', 'Etc/GMT+3'],
  ['yellow_threshold_min', '120'],
  ['consumed_reset_time', '21:00'],
  ['green_auto_delete_hours', '2'],
];

export function createDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  const insertDefault = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of DEFAULTS) insertDefault.run(key, value);
  return db;
}

export function closeDb(db) {
  db.close();
}

export function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const row of rows) settings[row.key] = row.value;
  const greenHours = Number(settings.green_auto_delete_hours ?? DEFAULTS[3][1]);
  return {
    tz: settings.tz ?? DEFAULTS[0][1],
    yellow_threshold_min: Number(settings.yellow_threshold_min ?? DEFAULTS[1][1]),
    consumed_reset_time: settings.consumed_reset_time ?? DEFAULTS[2][1],
    green_auto_delete_hours: Number.isFinite(greenHours) && greenHours >= 0 ? greenHours : 2,
  };
}

export function updateSettings(db, patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [key, value] of Object.entries(patch)) stmt.run(key, String(value));
  return getSettings(db);
}

export function listIps(db) {
  return db.prepare('SELECT * FROM ips ORDER BY created_at, ip').all().map(row => ({ ...row }));
}

export function getIpById(db, id) {
  const row = db.prepare('SELECT * FROM ips WHERE id = ?').get(id);
  return row ? { ...row } : null;
}

export function getIpByAddress(db, ip) {
  const row = db.prepare('SELECT id FROM ips WHERE ip = ?').get(ip);
  return row ? row.id : null;
}

export function insertIp(db, record) {
  db.prepare(`INSERT INTO ips (id, ip, tag, note, limit_reached, limit_reached_at, created_at, updated_at)
    VALUES (@id, @ip, @tag, @note, @limit_reached, @limit_reached_at, @created_at, @updated_at)`).run(record);
  return getIpById(db, record.id);
}

export function updateIp(db, id, patch) {
  const fields = Object.keys(patch);
  const sets = fields.map(field => `${field} = @${field}`).join(', ');
  db.prepare(`UPDATE ips SET ${sets} WHERE id = @id`).run({ ...patch, id });
  return getIpById(db, id);
}

export function deleteIp(db, id) {
  return db.prepare('DELETE FROM ips WHERE id = ?').run(id).changes > 0;
}
