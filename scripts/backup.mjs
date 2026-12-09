import { resolve } from 'node:path';
import { chmodSync, mkdirSync } from 'node:fs';
import { db } from './runtime.mjs';
const target = resolve(
  process.argv[2] ||
    'backups/database-' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '.sqlite',
);
mkdirSync(resolve(target, '..'), { recursive: true, mode: 0o700 });
await db.backup(target);
chmodSync(target, 0o600);
db.close();
console.log('Consistent SQLite backup saved: ' + target);
