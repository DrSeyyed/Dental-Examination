import { db, audit } from './db';
import { config } from './config';
import {
  systemSettingsSchema,
  updateSettingsSchema,
} from '#lib/schemas/system-settings';
import {
  readSystemSettings,
  writeSystemSettings,
  hasOpenAIKey,
  readOpenAIKey,
  writeOpenAIKey,
} from '../../../scripts/settings-store.mjs';
import type { z } from 'zod';
export function getSystemSettings() {
  return systemSettingsSchema.parse(readSystemSettings(db));
}
export function getOpenAIKey() {
  return readOpenAIKey(db, config.database);
}
export function publicSettings() {
  return { ...getSystemSettings(), apiKeyConfigured: hasOpenAIKey(db) };
}
export function saveSystemSettings(
  userId: string,
  input: z.infer<typeof updateSettingsSchema>,
) {
  const { openaiApiKey, clearApiKey, ...changes } =
    updateSettingsSchema.parse(input);
  const updated = systemSettingsSchema.parse({
    ...getSystemSettings(),
    ...changes,
  });
  db.transaction(() => {
    writeSystemSettings(db, updated);
    if (openaiApiKey) writeOpenAIKey(db, config.database, openaiApiKey);
    else if (clearApiKey) writeOpenAIKey(db, config.database, null);
    audit(userId, 'update_system_settings', 'settings');
    if (openaiApiKey || clearApiKey)
      audit(
        userId,
        clearApiKey ? 'remove_openai_key' : 'replace_openai_key',
        'settings',
      );
  })();
  return publicSettings();
}
