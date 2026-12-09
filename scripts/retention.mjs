import { resolve, sep } from 'node:path';
import { unlink, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { db } from './runtime.mjs';
import { readSystemSettings } from './settings-store.mjs';
const days = readSystemSettings(db).audioRetentionDays;
if (!Number.isFinite(days) || days < 1)
  throw new Error('AUDIO_RETENTION_DAYS must be at least 1');
const root = resolve(process.env.AUDIO_STORAGE_PATH || 'data/recordings');
const cutoff = new Date(Date.now() - days * 86400000).toISOString();
const rows = db
  .prepare(
    "SELECT id,file_path FROM recordings WHERE created_at<? AND deleted_at IS NULL AND processing_status<>'transcribing'",
  )
  .all(cutoff);
let deleted = 0;
for (const row of rows) {
  const path = resolve(root, row.file_path);
  if (!path.startsWith(root + sep)) throw new Error('Unsafe recording path');
  await unlink(path).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  for (const name of await readdir(root).catch(() => []))
    if (name.startsWith(row.id + '-chunk-')) await unlink(resolve(root, name));
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "UPDATE recordings SET deleted_at=?,transcript=NULL,processing_status='deleted',content_hash=? WHERE id=?",
    ).run(now, randomUUID(), row.id);
    db.prepare(
      'DELETE FROM recording_transcript_chunks WHERE recording_id=?',
    ).run(row.id);
    db.prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?)').run(
      randomUUID(),
      null,
      'audio_retention_delete',
      'recording',
      row.id,
      now,
    );
  })();
  deleted++;
}
db.prepare('DELETE FROM sessions WHERE expires_at<?').run(
  new Date().toISOString(),
);
db.prepare('DELETE FROM rate_limits WHERE reset_at<?').run(Date.now());
db.close();
console.log(
  `Deleted ${deleted} expired recordings and cleaned expired sessions/rate limits.`,
);
