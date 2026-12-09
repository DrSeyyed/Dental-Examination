import { resolve } from 'node:path';
import { chmodSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { db, databasePath } from './runtime.mjs';
import { encryptionKeyPath } from './settings-store.mjs';
const target = resolve(
  process.argv[2] ||
    'backups/database-' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '.sqlite',
);
mkdirSync(resolve(target, '..'), { recursive: true, mode: 0o700 });
await db.backup(target);
chmodSync(target, 0o600);
const keyFile = encryptionKeyPath(databasePath);
if (existsSync(keyFile)) {
  copyFileSync(keyFile, target + '.key');
  chmodSync(target + '.key', 0o600);
}
db.close();
console.log('Consistent SQLite backup saved: ' + target);
