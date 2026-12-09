import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  chmodSync,
  existsSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
export const defaultSettings = Object.freeze({
  registrationOpen: true,
  requiresActivation: false,
  transcriptionModel: 'gpt-audio',
  extractionModel: 'gpt-6.2-astra',
  realPatientAIEnabled: false,
  maxAudioUploadMB: 100,
  maxRecordingDurationSeconds: 600,
  audioRetentionDays: 30,
  aiRequestsPerDay: 40,
  sessionDays: 7,
  transcriptionCostPerMinute: null,
  transcriptionAudioInputCostPerMillion: null,
  transcriptionTextInputCostPerMillion: null,
  transcriptionTextOutputCostPerMillion: null,
  extractionInputCostPerMillion: null,
  extractionOutputCostPerMillion: null,
});
export function encryptionKeyPath(databasePath) {
  return resolve(dirname(resolve(databasePath)), 'application.key');
}
function stored(db, key) {
  return db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value;
}
function store(db, key, value) {
  db.prepare(
    'INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
  ).run(key, value);
}
export function readSystemSettings(db) {
  return {
    ...defaultSettings,
    ...JSON.parse(stored(db, 'system_configuration') || '{}'),
    registrationOpen: stored(db, 'registration_open') !== 'false',
    requiresActivation:
      stored(db, 'registration_requires_activation') === 'true',
  };
}
export function writeSystemSettings(db, value) {
  store(db, 'system_configuration', JSON.stringify(value));
  store(db, 'registration_open', String(value.registrationOpen));
  store(
    db,
    'registration_requires_activation',
    String(value.requiresActivation),
  );
}
function encryptionKey(db, databasePath) {
  const path = encryptionKeyPath(databasePath);
  if (!existsSync(path)) {
    if (
      db
        .prepare(
          "SELECT 1 FROM settings WHERE key IN ('openai_api_key_encrypted','session_secret_encrypted') AND value<>''",
        )
        .get()
    )
      throw new Error(
        'Restore application.key alongside the database before starting',
      );
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    try {
      writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  const key = readFileSync(path);
  if (key.length !== 32) throw new Error('Invalid application encryption key');
  chmodSync(path, 0o600);
  return key;
}
function encrypt(db, databasePath, value) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', encryptionKey(db, databasePath), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  });
}
function decrypt(db, databasePath, value) {
  const blob = JSON.parse(value);
  if (blob.v !== 1) throw new Error('Unsupported credential format');
  const cipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(db, databasePath),
    Buffer.from(blob.iv, 'base64'),
  );
  cipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  return Buffer.concat([
    cipher.update(Buffer.from(blob.data, 'base64')),
    cipher.final(),
  ]).toString('utf8');
}
export function hasOpenAIKey(db) {
  return !!stored(db, 'openai_api_key_encrypted');
}
export function readOpenAIKey(db, databasePath) {
  const value = stored(db, 'openai_api_key_encrypted');
  return value ? decrypt(db, databasePath, value) : null;
}
export function writeOpenAIKey(db, databasePath, value) {
  if (value)
    store(db, 'openai_api_key_encrypted', encrypt(db, databasePath, value));
  else
    db.prepare(
      "DELETE FROM settings WHERE key='openai_api_key_encrypted'",
    ).run();
}
export function sessionSecret(db, databasePath) {
  const legacy = stored(db, 'session_secret_encrypted');
  return legacy
    ? decrypt(db, databasePath, legacy)
    : createHmac('sha256', encryptionKey(db, databasePath))
        .update('dentalnote-session-v1')
        .digest('hex');
}
export function importLegacySettings(db, databasePath, env) {
  const value = readSystemSettings(db);
  const map = {
    OPENAI_TRANSCRIPTION_MODEL: 'transcriptionModel',
    OPENAI_EXTRACTION_MODEL: 'extractionModel',
    MAX_AUDIO_UPLOAD_MB: 'maxAudioUploadMB',
    MAX_RECORDING_DURATION_SECONDS: 'maxRecordingDurationSeconds',
    AUDIO_RETENTION_DAYS: 'audioRetentionDays',
    AI_REQUESTS_PER_DAY: 'aiRequestsPerDay',
    SESSION_DAYS: 'sessionDays',
    TRANSCRIPTION_COST_PER_MINUTE: 'transcriptionCostPerMinute',
    TRANSCRIPTION_AUDIO_INPUT_COST_PER_MILLION:
      'transcriptionAudioInputCostPerMillion',
    TRANSCRIPTION_TEXT_INPUT_COST_PER_MILLION:
      'transcriptionTextInputCostPerMillion',
    TRANSCRIPTION_TEXT_OUTPUT_COST_PER_MILLION:
      'transcriptionTextOutputCostPerMillion',
    EXTRACTION_INPUT_COST_PER_MILLION: 'extractionInputCostPerMillion',
    EXTRACTION_OUTPUT_COST_PER_MILLION: 'extractionOutputCostPerMillion',
  };
  for (const [source, target] of Object.entries(map))
    if (env[source]?.trim()) {
      const item = env[source].trim();
      value[target] = target.endsWith('Model') ? item : Number(item);
    }
  if (env.REAL_PATIENT_AI_ENABLED)
    value.realPatientAIEnabled = env.REAL_PATIENT_AI_ENABLED === 'true';
  for (const key of Object.keys(value))
    if (typeof value[key] === 'number' && !Number.isFinite(value[key]))
      throw new Error('Invalid numeric setting: ' + key);
  const ranges = {
    maxAudioUploadMB: [1, 250],
    maxRecordingDurationSeconds: [1, 7200],
    audioRetentionDays: [1, 3650],
    aiRequestsPerDay: [1, 100000],
    sessionDays: [1, 90],
  };
  for (const [key, [min, max]] of Object.entries(ranges))
    if (!Number.isInteger(value[key]) || value[key] < min || value[key] > max)
      throw new Error('Out-of-range setting: ' + key);
  for (const key of Object.keys(value).filter((k) => k.includes('Cost')))
    if (
      value[key] !== null &&
      (typeof value[key] !== 'number' ||
        value[key] < 0 ||
        value[key] > 1_000_000)
    )
      throw new Error('Invalid price: ' + key);
  for (const key of ['transcriptionModel', 'extractionModel'])
    if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(value[key]))
      throw new Error('Invalid model setting');
  if (
    env.OPENAI_API_KEY?.trim() &&
    !/^[\x21-\x7e]{10,512}$/.test(env.OPENAI_API_KEY.trim())
  )
    throw new Error('Invalid API key');
  db.transaction(() => {
    writeSystemSettings(db, value);
    if (env.OPENAI_API_KEY?.trim())
      writeOpenAIKey(db, databasePath, env.OPENAI_API_KEY.trim());
    if (
      env.SESSION_SECRET?.length >= 32 &&
      !env.SESSION_SECRET.startsWith('replace-')
    )
      store(
        db,
        'session_secret_encrypted',
        encrypt(db, databasePath, env.SESSION_SECRET),
      );
  })();
  return hasOpenAIKey(db);
}
