import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
if (existsSync('.env')) process.loadEnvFile('.env');
export const databasePath = process.env.DATABASE_PATH || 'data/database.sqlite';
mkdirSync(dirname(resolve(databasePath)), { recursive: true, mode: 0o700 });
export const db = new Database(databasePath);
db.pragma('foreign_keys=ON');
db.pragma('journal_mode=WAL');
db.pragma('busy_timeout=5000');
db.exec(
  'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY,applied_at TEXT NOT NULL)',
);
for (const file of readdirSync('migrations')
  .filter((f) => f.endsWith('.sql'))
  .sort())
  if (!db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(file))
    db.transaction(() => {
      db.exec(readFileSync(resolve('migrations', file), 'utf8'));
      db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(
        file,
        new Date().toISOString(),
      );
    })();
