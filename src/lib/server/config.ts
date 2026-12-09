export const config = {
  database: process.env.DATABASE_PATH || 'data/database.sqlite',
  audio: process.env.AUDIO_STORAGE_PATH || 'data/recordings',
  production: process.env.NODE_ENV === 'production',
};
