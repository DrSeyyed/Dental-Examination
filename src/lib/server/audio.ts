import {
  mkdir,
  writeFile,
  readFile,
  unlink,
  readdir,
  stat,
  chmod,
} from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { config } from './config';
import { getSystemSettings } from './settings';
import { db, id, now, audit } from './db';
import { fail } from './security';
import { getExam } from './examinations';
import type { PublicUser } from './auth';
const require = createRequire(import.meta.url);
const run = promisify(execFile);
export const ffmpeg: string =
  process.env.FFMPEG_PATH || require('ffmpeg-static');
const ffprobe: string =
  process.env.FFPROBE_PATH || require('ffprobe-static').path;
export type Recording = {
  id: string;
  examination_id: string;
  file_path: string;
  mime_type: string;
  file_size: number;
  duration: number;
  transcript: string | null;
  processing_status: string;
  lock_at: string | null;
  created_at: string;
  deleted_at: string | null;
  consent_type: string;
};
export function safeAudioPath(name: string) {
  const root = resolve(config.audio);
  const path = resolve(root, name);
  if (!path.startsWith(root + require('node:path').sep))
    fail(400, 'INVALID_PATH', 'Invalid file path.');
  return path;
}
export function recording(
  user: PublicUser,
  recordingId: string,
  write = false,
) {
  const r = db
    .prepare('SELECT * FROM recordings WHERE id=?')
    .get(recordingId) as Recording | undefined;
  if (!r) fail(404, 'NOT_FOUND', 'Audio recording not found.');
  getExam(user, r.examination_id, write);
  return r;
}
export function recordingList(examId: string) {
  return db
    .prepare(
      'SELECT id,mime_type,file_size,duration,transcript,processing_status,created_at,deleted_at,consent_type FROM recordings WHERE examination_id=? ORDER BY created_at',
    )
    .all(examId);
}
function signature(b: Buffer) {
  if (b.subarray(0, 4).toString('hex') === '1a45dfa3') return 'webm';
  if (b.subarray(4, 8).toString() === 'ftyp') return 'mp4';
  if (
    b.subarray(0, 4).toString() === 'RIFF' &&
    b.subarray(8, 12).toString() === 'WAVE'
  )
    return 'wav';
  if (b.subarray(0, 4).toString() === 'OggS') return 'ogg';
  if (b.subarray(0, 4).toString() === 'fLaC') return 'flac';
  if (
    b.subarray(0, 3).toString() === 'ID3' ||
    (b[0] === 255 && (b[1] & 224) === 224)
  )
    return 'mp3';
  return null;
}
export async function uploadAudio(
  user: PublicUser,
  examId: string,
  file: File,
  consent: string,
) {
  const e = getExam(user, examId, true);
  const settings = getSystemSettings();
  if (e.status === 'finalised')
    fail(409, 'FINALISED', 'Reopen the examination before editing.');
  if (!['fictional', 'deidentified', 'authorised'].includes(consent))
    fail(
      400,
      'CONSENT_REQUIRED',
      'Confirm the data type and processing authorisation.',
    );
  if (consent !== 'fictional' && !settings.realPatientAIEnabled)
    fail(
      403,
      'REAL_PATIENT_AI_DISABLED',
      'Real-patient processing has not been enabled by your institution.',
    );
  if (!file.size || file.size > settings.maxAudioUploadMB * 1024 * 1024)
    fail(413, 'AUDIO_SIZE', 'The audio file size is invalid.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const format = signature(bytes);
  const mime = file.type.split(';')[0];
  const mimes: Record<string, string[]> = {
    webm: ['audio/webm', 'video/webm'],
    mp4: ['audio/mp4', 'video/mp4', 'audio/x-m4a'],
    wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
    ogg: ['audio/ogg', 'application/ogg'],
    flac: ['audio/flac', 'audio/x-flac'],
    mp3: ['audio/mpeg', 'audio/mp3'],
  };
  if (
    !format ||
    (mime &&
      mime !== 'application/octet-stream' &&
      !mimes[format].includes(mime))
  )
    fail(400, 'AUDIO_FORMAT', 'The audio format or content is not supported.');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const duplicate = db
    .prepare(
      'SELECT id FROM recordings WHERE examination_id=? AND content_hash=? AND deleted_at IS NULL',
    )
    .get(examId, hash) as { id: string } | undefined;
  if (duplicate) return duplicate;
  const recordingId = id();
  await mkdir(config.audio, { recursive: true, mode: 0o700 });
  const temp = safeAudioPath(recordingId + '.upload');
  const target = recordingId + '.ogg';
  await writeFile(temp, bytes, { flag: 'wx', mode: 0o600 });
  try {
    await run(
      ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file,pipe',
        '-i',
        temp,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'libopus',
        '-b:a',
        '32k',
        '-t',
        String(settings.maxRecordingDurationSeconds + 1),
        safeAudioPath(target),
      ],
      { timeout: 180000, maxBuffer: 65536, windowsHide: true },
    );
    const probe = await run(
      ffprobe,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'json',
        safeAudioPath(target),
      ],
      { timeout: 15000, windowsHide: true },
    );
    const duration = Number(JSON.parse(probe.stdout).format.duration);
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > settings.maxRecordingDurationSeconds
    )
      fail(
        400,
        'AUDIO_DURATION',
        'The audio duration exceeds the limit or could not be determined.',
      );
    await chmod(safeAudioPath(target), 0o600);
    const size = (await stat(safeAudioPath(target))).size;
    db.prepare(
      'INSERT INTO recordings (id,examination_id,file_path,mime_type,file_size,duration,content_hash,consent_type,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    ).run(
      recordingId,
      examId,
      target,
      'audio/ogg',
      size,
      duration,
      hash,
      consent,
      now(),
    );
    audit(user.id, 'upload_audio', 'recording', recordingId);
    return { id: recordingId };
  } catch (e: any) {
    await unlink(safeAudioPath(target)).catch(() => {});
    if (e.status) throw e;
    fail(400, 'AUDIO_INVALID', 'The audio file could not be processed.');
  } finally {
    await unlink(temp).catch(() => {});
  }
}
export async function chunks(r: Recording, limitDuration = false) {
  if (r.file_size < 24_000_000 && (!limitDuration || r.duration <= 300))
    return [safeAudioPath(r.file_path)];
  const prefix = r.id + '-chunk-';
  const marker = safeAudioPath(prefix + 'complete');
  const old = (await readdir(config.audio))
    .filter((n) => n.startsWith(prefix) && n.endsWith('.ogg'))
    .sort();
  if (
    old.length &&
    (await stat(marker)
      .then(() => true)
      .catch(() => false))
  )
    return old.map(safeAudioPath);
  for (const name of old) await unlink(safeAudioPath(name));
  await run(
    ffmpeg,
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      safeAudioPath(r.file_path),
      '-c',
      'copy',
      '-f',
      'segment',
      '-segment_time',
      '300',
      '-reset_timestamps',
      '1',
      safeAudioPath(prefix + '%04d.ogg'),
    ],
    { timeout: 180000, windowsHide: true },
  );
  const files = (await readdir(config.audio))
    .filter((n) => n.startsWith(prefix) && n.endsWith('.ogg'))
    .sort()
    .map(safeAudioPath);
  if (!files.length)
    fail(400, 'SEGMENTATION_FAILED', 'The audio file could not be split.');
  for (const file of files) await chmod(file, 0o600);
  await writeFile(marker, 'complete', { mode: 0o600 });
  return files;
}
export async function chatAudioInput(file: string) {
  const { stdout } = await run(
    ffmpeg,
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file,pipe',
      '-i',
      file,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le',
      '-f',
      'wav',
      'pipe:1',
    ],
    {
      encoding: 'buffer',
      timeout: 180000,
      maxBuffer: 12_000_000,
      windowsHide: true,
    },
  );
  if (
    stdout.toString('ascii', 0, 4) !== 'RIFF' ||
    stdout.toString('ascii', 8, 12) !== 'WAVE'
  )
    throw new Error('Invalid WAV conversion');
  // FFmpeg cannot seek stdout. Finalise the WAV sizes once the complete buffer is available.
  stdout.writeUInt32LE(stdout.length - 8, 4);
  for (let offset = 12; offset + 8 <= stdout.length;) {
    const size = stdout.readUInt32LE(offset + 4);
    if (stdout.toString('ascii', offset, offset + 4) === 'data') {
      stdout.writeUInt32LE(stdout.length - offset - 8, offset + 4);
      return stdout;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('Missing WAV data');
}
async function removeFile(path: string) {
  try {
    await unlink(path);
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
  }
}
export async function deleteRecording(user: PublicUser, recordingId: string) {
  const r = recording(user, recordingId, true);
  if (r.processing_status === 'transcribing')
    fail(409, 'BUSY', 'The file is already being processed.');
  await removeFile(safeAudioPath(r.file_path));
  for (const n of (
    await readdir(config.audio).catch((e) => {
      if (e.code === 'ENOENT') return [];
      throw e;
    })
  ).filter((n) => n.startsWith(r.id + '-chunk-')))
    await removeFile(join(config.audio, n));
  db.prepare(
    "UPDATE recordings SET deleted_at=?,transcript=NULL,processing_status='deleted',content_hash=? WHERE id=?",
  ).run(now(), id(), r.id);
  db.prepare(
    'DELETE FROM recording_transcript_chunks WHERE recording_id=?',
  ).run(r.id);
  audit(user.id, 'delete_audio', 'recording', r.id);
}
export async function readAudio(r: Recording) {
  if (r.deleted_at) fail(410, 'DELETED', 'The file has been deleted.');
  return readFile(safeAudioPath(r.file_path));
}
