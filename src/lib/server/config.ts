import { existsSync } from 'node:fs';
if (existsSync('.env')) {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* Environment variables may be provided by the host. */
  }
}
export function numberEnv(key: string, fallback: number) {
  const n = Number(process.env[key]);
  return process.env[key] && Number.isFinite(n) && n >= 0 ? n : fallback;
}
export const config = {
  database: process.env.DATABASE_PATH || 'data/database.sqlite',
  audio: process.env.AUDIO_STORAGE_PATH || 'data/recordings',
  production: process.env.NODE_ENV === 'production',
  maxUpload: Math.min(numberEnv('MAX_AUDIO_UPLOAD_MB', 100), 250) * 1024 * 1024,
  maxDuration: numberEnv('MAX_RECORDING_DURATION_SECONDS', 600),
  realAI: process.env.REAL_PATIENT_AI_ENABLED === 'true',
};
