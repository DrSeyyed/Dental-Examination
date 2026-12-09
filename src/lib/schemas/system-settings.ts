import { z } from 'zod';
const model = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9._:-]+$/);
const price = z.number().finite().min(0).max(1_000_000).nullable();
export const systemSettingsSchema = z
  .object({
    registrationOpen: z.boolean(),
    requiresActivation: z.boolean(),
    transcriptionModel: model,
    extractionModel: model,
    realPatientAIEnabled: z.boolean(),
    maxAudioUploadMB: z.number().int().min(1).max(250),
    maxRecordingDurationSeconds: z.number().int().min(1).max(7200),
    audioRetentionDays: z.number().int().min(1).max(3650),
    aiRequestsPerDay: z.number().int().min(1).max(100000),
    sessionDays: z.number().int().min(1).max(90),
    transcriptionCostPerMinute: price,
    transcriptionAudioInputCostPerMillion: price,
    transcriptionTextInputCostPerMillion: price,
    transcriptionTextOutputCostPerMillion: price,
    extractionInputCostPerMillion: price,
    extractionOutputCostPerMillion: price,
  })
  .strict();
export type SystemSettings = z.infer<typeof systemSettingsSchema>;
export const updateSettingsSchema = systemSettingsSchema
  .partial()
  .extend({
    openaiApiKey: z
      .string()
      .trim()
      .min(10)
      .max(512)
      .regex(/^[\x21-\x7e]+$/)
      .optional(),
    clearApiKey: z.boolean().optional(),
  })
  .strict()
  .refine((v) => !(v.openaiApiKey && v.clearApiKey), {
    message: 'Choose replacement or removal, not both',
    path: ['openaiApiKey'],
  });
export const priceFields = [
  ['transcriptionCostPerMinute', 'تبدیل صوت با مدل‌های فایل · هر دقیقه'],
  [
    'transcriptionAudioInputCostPerMillion',
    'GPT Audio · یک میلیون توکن صوت ورودی',
  ],
  [
    'transcriptionTextInputCostPerMillion',
    'GPT Audio · یک میلیون توکن متن ورودی',
  ],
  [
    'transcriptionTextOutputCostPerMillion',
    'GPT Audio · یک میلیون توکن متن خروجی',
  ],
  ['extractionInputCostPerMillion', 'استخراج بالینی · یک میلیون توکن ورودی'],
  ['extractionOutputCostPerMillion', 'استخراج بالینی · یک میلیون توکن خروجی'],
] as const;
