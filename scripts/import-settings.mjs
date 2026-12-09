import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import { db, databasePath } from './runtime.mjs';
import { importLegacySettings } from './settings-store.mjs';
try {
  const env = parseEnv(readFileSync(process.argv[2] || '.env', 'utf8'));
  const configured = importLegacySettings(db, databasePath, env);
  db.prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?)').run(
    randomUUID(),
    null,
    'import_legacy_settings',
    'settings',
    null,
    new Date().toISOString(),
  );
  console.log(
    'Settings imported. API key configured: ' +
      configured +
      '. No secret values were printed.',
  );
} catch {
  console.error(
    'Settings import failed. The source file has not been changed.',
  );
  process.exitCode = 1;
} finally {
  db.close();
}
