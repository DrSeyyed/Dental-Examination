import Database from 'better-sqlite3';
import { mkdirSync, readFileSync, readdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config';
import { building } from '$app/env';
mkdirSync(dirname(resolve(config.database)), { recursive: true, mode: 0o700 });
export const db = new Database(building ? ':memory:' : config.database);
if (!building) chmodSync(config.database, 0o600);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.exec(
  'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)',
);
for (const name of readdirSync('migrations')
  .filter((n) => n.endsWith('.sql'))
  .sort())
  if (!db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(name))
    db.transaction(() => {
      db.exec(readFileSync(resolve('migrations', name), 'utf8'));
      db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(
        name,
        new Date().toISOString(),
      );
    })();
export const now = () => new Date().toISOString();
export const id = () => randomUUID();
export function audit(
  user: string | null,
  action: string,
  type: string,
  resource: string | null = null,
) {
  db.prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?)').run(
    id(),
    user,
    action,
    type,
    resource,
    now(),
  );
}
export function setting(key: string) {
  return (
    db.prepare('SELECT value FROM settings WHERE key=?').get(key) as
      { value: string } | undefined
  )?.value;
}
export function setSetting(key: string, value: string) {
  db.prepare(
    'INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
  ).run(key, value);
}
