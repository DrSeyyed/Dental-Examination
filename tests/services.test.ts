import { beforeEach, describe, it, expect, vi } from 'vitest';
const mocked = vi.hoisted(() => ({
  parse: vi.fn(),
  transcribe: vi.fn(),
  chat: vi.fn(),
  client: vi.fn(),
}));
vi.mock('openai', () => ({
  default: class {
    constructor(options: any) {
      mocked.client(options);
    }
    responses = { parse: mocked.parse };
    audio = { transcriptions: { create: mocked.transcribe } };
    chat = { completions: { create: mocked.chat } };
  },
}));
import { db, id, now, setSetting } from '../src/lib/server/db';
import {
  register,
  login,
  getUser,
  sessionHash,
  createSession,
  endSession,
  type PublicUser,
} from '../src/lib/server/auth';
import {
  createExam,
  getExam,
  saveExam,
  readExam,
  canRead,
} from '../src/lib/server/examinations';
import { sampleExamination } from '../src/lib/sample';
import {
  applyEnglishTranslations,
  englishFields,
} from '../src/lib/utils/english-examination';
import {
  extract,
  redactIdentifiers,
  translateExamToEnglish,
} from '../src/lib/server/openai';
import { POST, GET, PUT, HEAD } from '../src/routes/api/[...path]/+server';
import { handle } from '../src/hooks.server';
import {
  uploadAudio,
  recording,
  deleteRecording,
  safeAudioPath,
  chunks,
} from '../src/lib/server/audio';
import { stat, readFile, writeFile } from 'node:fs/promises';
import { transcribe } from '../src/lib/server/openai';
import { config } from '../src/lib/server/config';
import {
  getSystemSettings,
  getOpenAIKey,
  saveSystemSettings,
} from '../src/lib/server/settings';
import {
  defaultSettings,
  writeSystemSettings,
  writeOpenAIKey,
  readSystemSettings,
  sessionSecret,
} from '../scripts/settings-store.mjs';
import type { Cookies } from '@sveltejs/kit';
import Database from 'better-sqlite3';
import {
  importLegacySettings,
  readOpenAIKey,
} from '../scripts/settings-store.mjs';
const profile = (n = 1) => ({
  firstName: 'دانشجو',
  lastName: 'نمونه',
  englishFirstName: 'Student',
  englishLastName: 'Example',
  studentId: 'STUDENT-' + n,
  semester: '8',
  university: 'Fictional University',
  email: `student${n}@example.test`,
  mobileNumber: '09000000000',
  password: 'fictional-test-password',
});
beforeEach(() => {
  db.exec(
    'DELETE FROM recording_transcript_chunks;DELETE FROM ai_processing_logs;DELETE FROM audit_logs;DELETE FROM clinical_access_grants;DELETE FROM sessions;DELETE FROM ai_proposals;DELETE FROM examination_revisions;DELETE FROM recordings;DELETE FROM examinations;DELETE FROM patients;DELETE FROM users;DELETE FROM rate_limits;',
  );
  setSetting('registration_open', 'true');
  setSetting('registration_requires_activation', 'false');
  db.prepare(
    "DELETE FROM settings WHERE key IN ('system_configuration','openai_api_key_encrypted')",
  ).run();
  writeSystemSettings(db, {
    ...defaultSettings,
    transcriptionModel: 'gpt-transcribe',
  });
  writeOpenAIKey(db, config.database, 'fictional-test-key');
  mocked.parse.mockReset();
  mocked.transcribe.mockReset();
  mocked.chat.mockReset();
  mocked.client.mockReset();
});
describe('English-only forms and saved-record conversion', () => {
  it('converts only patient details to English, preserving clinical text and requiring explicit application', async () => {
    const u = await register(profile());
    const original = sampleExamination();
    original.patientInformation.firstName = 'علی';
    original.patientInformation.occupation = 'معلم';
    original.mucosalLesions.diagnosis = 'ضایعه ندارد';
    const obsolete =
      'فقط سن گزارش شده است. بازه احتمالی تولد میلادی: 1995-12-10 تا 1996-12-09. تاریخ تولد دقیق نیاز به تأیید دارد.';
    const e = createExam(u, original);
    const historical = structuredClone(original);
    historical.reviewWarnings = [obsolete];
    db.prepare('UPDATE examinations SET structured_data_json=? WHERE id=?').run(
      JSON.stringify(historical),
      e.id,
    );
    const translations = englishFields(original).map((field, i) => ({
      ...field,
      english: ['Ali', 'Teacher'][i],
    }));
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { translations },
      usage: {},
    });
    const result = await translateExamToEnglish(u, e.id, 'fictional', 1);
    expect(result.translations).toEqual(translations);
    expect(mocked.parse.mock.calls[0][0].input[1].content).not.toContain(
      'ضایعه ندارد',
    );
    expect(readExam(getExam(u, e.id)).data.patientInformation.firstName).toBe(
      'علی',
    );
    const applied = await request(u, `examinations/${e.id}`, 'PUT', {
      data: applyEnglishTranslations(original, result.translations),
      version: result.version,
    });
    expect(applied.status).toBe(200);
    expect(applied.body.data.patientInformation.firstName).toBe('Ali');
    expect(applied.body.data.treatmentPlan).toEqual(original.treatmentPlan);
    expect(applied.body.data.medicalHistory).toEqual(original.medicalHistory);
    expect(applied.body.data.mucosalLesions).toEqual(original.mucosalLesions);
    expect(
      db
        .prepare(
          'SELECT count(*) n FROM examination_revisions WHERE examination_id=?',
        )
        .get(e.id),
    ).toEqual({ n: 2 });
  });
  it('enforces ownership, version and real-patient consent before any conversion request', async () => {
    const u = await register(profile());
    const other = await register(profile(2));
    const original = sampleExamination();
    original.patientInformation.firstName = 'علی';
    const e = createExam(u, original);
    await expect(
      translateExamToEnglish(other, e.id, 'fictional', 1),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      translateExamToEnglish(u, e.id, 'fictional', 2),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    await expect(
      translateExamToEnglish(u, e.id, 'authorised', 1),
    ).rejects.toMatchObject({ code: 'REAL_PATIENT_AI_DISABLED' });
    expect(mocked.parse).not.toHaveBeenCalled();
  });
  it('does not send native names in deidentified mode after English conversion', async () => {
    const u = await register(profile());
    const original = sampleExamination();
    original.patientInformation.firstName = 'علی';
    const e = createExam(u, original);
    const next = structuredClone(original);
    next.patientInformation.firstName = 'Ali';
    saveExam(u, e.id, next, 1);
    writeSystemSettings(db, {
      ...getSystemSettings(),
      realPatientAIEnabled: true,
    });
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: [] },
      usage: {},
    });
    await extract(u, e.id, 'علی درد ندارد', 'deidentified', 2);
    expect(mocked.parse.mock.calls[0][0].input[1].content).not.toContain('علی');
    const converted = await translateExamToEnglish(u, e.id, 'deidentified', 2);
    expect(converted.translations).toEqual([]);
    expect(mocked.parse).toHaveBeenCalledTimes(1);
  });
  it.each(['wrong-path', 'missing-field', 'non-English'])(
    'rejects invalid conversion output: %s',
    async (caseName) => {
      const u = await register(profile());
      const original = sampleExamination();
      original.patientInformation.firstName = 'علی';
      const e = createExam(u, original);
      const translations =
        caseName === 'missing-field'
          ? []
          : [
              {
                path:
                  caseName === 'wrong-path'
                    ? 'medicalHistory.allergies.status'
                    : 'patientInformation.firstName',
                original: 'علی',
                english: caseName === 'non-English' ? 'علی' : 'Ali',
              },
            ];
      mocked.parse.mockResolvedValue({
        status: 'completed',
        output_parsed: { translations },
        usage: {},
      });
      await expect(
        translateExamToEnglish(u, e.id, 'fictional', 1),
      ).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
      expect(getExam(u, e.id).structured_data_json).toBe(
        e.structured_data_json,
      );
    },
  );
  it('rejects a new dictated form value that remains in Persian while preserving Persian evidence', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: {
        changes: [
          {
            kind: 'patient',
            path: 'firstName',
            action: 'replace',
            value: 'علی',
            evidence: 'علی',
            reason: '',
          },
        ],
        warnings: [],
      },
      usage: {},
    });
    await expect(extract(u, e.id, 'علی', 'fictional', 1)).rejects.toMatchObject(
      { code: 'INVALID_OUTPUT' },
    );
    expect(getExam(u, e.id).structured_data_json).toBe(e.structured_data_json);
  });
});

function cookieJar() {
  const values = new Map<string, string>();
  return {
    values,
    cookies: {
      get: (k: string) => values.get(k),
      set: (k: string, v: string) => values.set(k, v),
      delete: (k: string) => values.delete(k),
    } as unknown as Cookies,
  };
}
async function request(
  user: PublicUser | null,
  path: string,
  method = 'GET',
  data?: unknown,
) {
  const url = new URL('http://localhost:4173/api/' + path);
  const event: any = {
    request: new Request(url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: url.origin },
      body: data === undefined ? undefined : JSON.stringify(data),
    }),
    url,
    params: { path: path.split('?')[0] },
    locals: { user },
    cookies: cookieJar().cookies,
    getClientAddress: () => 'test',
  };
  const response = await (
    method === 'GET' ? GET : method === 'PUT' ? PUT : POST
  )(event);
  return { status: response.status, body: await response.json() };
}
describe('authentication and record isolation', () => {
  it('registers, hashes passwords, logs in, and hashes session tokens', async () => {
    const u = await register(profile());
    const stored = db
      .prepare('SELECT password_hash FROM users WHERE id=?')
      .get(u.id) as any;
    expect(stored.password_hash).not.toBe(profile().password);
    expect(u).not.toHaveProperty('password_hash');
    expect((await login(u.email, profile().password)).id).toBe(u.id);
    await expect(login(u.email, 'incorrect')).rejects.toMatchObject({
      status: 401,
    });
    const jar = cookieJar();
    createSession(u, jar.cookies);
    const token = jar.values.get('session')!;
    expect(getUser(token)?.id).toBe(u.id);
    expect(db.prepare('SELECT id FROM sessions').get()).toEqual({
      id: sessionHash(token),
    });
    endSession(jar.cookies);
    expect(getUser(token)).toBeNull();
  });
  it('rejects duplicate student IDs and emails', async () => {
    await register(profile());
    await expect(
      register({ ...profile(2), studentId: profile().studentId }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      register({ ...profile(2), email: profile().email }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('enforces registration closure and activation', async () => {
    setSetting('registration_open', 'false');
    await expect(register(profile())).rejects.toMatchObject({ status: 403 });
    setSetting('registration_open', 'true');
    setSetting('registration_requires_activation', 'true');
    const u = await register(profile());
    expect(u.is_active).toBe(0);
    await expect(login(u.email, profile().password)).rejects.toMatchObject({
      status: 401,
    });
  });
  it('blocks cross-user access, patient search and unauthenticated API calls', async () => {
    const one = await register(profile(1)),
      two = await register(profile(2));
    const e = createExam(one, sampleExamination());
    expect(() => getExam(two, e.id)).toThrow();
    expect((await request(two, 'examinations/' + e.id)).status).toBe(404);
    expect(
      (await request(two, 'patients?q=FICTIONAL-001')).body.patients,
    ).toEqual([]);
    expect((await request(null, 'examinations')).status).toBe(401);
    expect((await request(two, 'admin/users')).status).toBe(403);
  });
  it('requires explicit expiring grants for administrator reads and audits them', async () => {
    const owner = await register(profile(1)),
      other = await register(profile(2));
    db.prepare("UPDATE users SET role='admin' WHERE id=?").run(other.id);
    const admin = { ...other, role: 'admin' as const };
    const e = createExam(owner, sampleExamination());
    expect(canRead(admin, owner.id)).toBe(false);
    db.prepare('INSERT INTO clinical_access_grants VALUES (?,?,?,?,?,?)').run(
      id(),
      owner.id,
      admin.id,
      'Faculty supervision',
      new Date(Date.now() + 60000).toISOString(),
      now(),
    );
    expect(getExam(admin, e.id).id).toBe(e.id);
    expect(() => getExam(admin, e.id, true)).toThrow();
    expect(
      db
        .prepare(
          "SELECT count(*) n FROM audit_logs WHERE action='authorised_clinical_read'",
        )
        .get(),
    ).toEqual({ n: 1 });
    db.prepare('UPDATE clinical_access_grants SET expires_at=?').run(
      '2000-01-01T00:00:00Z',
    );
    expect(canRead(admin, owner.id)).toBe(false);
  });
  it('rejects cross-origin writes before route execution', async () => {
    const url = new URL('http://localhost:4173/api/auth/register');
    const response = await handle({
      event: {
        request: new Request(url, {
          method: 'POST',
          headers: { Origin: 'https://evil.example' },
        }),
        url,
        locals: {},
        cookies: cookieJar().cookies,
      } as any,
      resolve: vi.fn(),
    } as any);
    expect(response.status).toBe(403);
  });
});
describe('administrator runtime settings', () => {
  it('rejects invalid legacy settings before changing the destination configuration', () => {
    const isolated = new Database(':memory:');
    isolated.exec(
      'CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)',
    );
    writeSystemSettings(isolated, { ...defaultSettings });
    expect(() =>
      importLegacySettings(isolated, config.database, {
        MAX_AUDIO_UPLOAD_MB: '0',
        OPENAI_API_KEY: 'sk-invalid-import-example',
      }),
    ).toThrow();
    expect(readSystemSettings(isolated)).toEqual(defaultSettings);
    expect(readOpenAIKey(isolated, config.database)).toBeNull();
    isolated.close();
  });
  it('detects tampering with an encrypted API key', () => {
    const isolated = new Database(':memory:');
    isolated.exec(
      'CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)',
    );
    writeOpenAIKey(isolated, config.database, 'sk-tampering-test-fixture');
    const row = isolated
      .prepare(
        "SELECT value FROM settings WHERE key='openai_api_key_encrypted'",
      )
      .get() as any;
    const cipher = JSON.parse(row.value),
      bytes = Buffer.from(cipher.data, 'base64');
    bytes[0] ^= 1;
    cipher.data = bytes.toString('base64');
    isolated
      .prepare(
        "UPDATE settings SET value=? WHERE key='openai_api_key_encrypted'",
      )
      .run(JSON.stringify(cipher));
    expect(() => readOpenAIKey(isolated, config.database)).toThrow();
    isolated.close();
  });
  async function admin() {
    const u = await register(profile());
    db.prepare("UPDATE users SET role='admin' WHERE id=?").run(u.id);
    return { ...u, role: 'admin' as const };
  }
  it('denies students access to system settings and never includes credentials in public configuration', async () => {
    const u = await register(profile());
    expect((await request(u, 'admin/settings')).status).toBe(403);
    expect(
      (
        await request(u, 'admin/settings', 'PATCH', {
          openaiApiKey: 'sk-rejected-example',
        })
      ).status,
    ).toBe(403);
    expect((await request(null, 'admin/settings')).status).toBe(401);
    expect(JSON.stringify((await request(u, 'config')).body)).not.toContain(
      'fictional-test-key',
    );
    expect(getOpenAIKey()).toBe('fictional-test-key');
  });
  it('encrypts API keys, persists model/limit/pricing settings and never returns the secret', async () => {
    const u = await admin(),
      key = 'sk-admin-settings-fictional-key-012345';
    const saved = await request(u, 'admin/settings', 'PATCH', {
      openaiApiKey: key,
      transcriptionModel: 'gpt-audio',
      extractionModel: 'gpt-6.2-astra',
      maxAudioUploadMB: 20,
      audioRetentionDays: 14,
      aiRequestsPerDay: 12,
      transcriptionAudioInputCostPerMillion: 1,
      transcriptionTextInputCostPerMillion: 0,
      transcriptionTextOutputCostPerMillion: 2,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.apiKeyConfigured).toBe(true);
    expect(saved.body.transcriptionModel).toBe('gpt-audio');
    expect(JSON.stringify(saved.body)).not.toContain(key);
    expect(
      JSON.stringify((await request(u, 'admin/settings')).body),
    ).not.toContain(key);
    const ciphertext = (
      db
        .prepare(
          "SELECT value FROM settings WHERE key='openai_api_key_encrypted'",
        )
        .get() as any
    ).value;
    expect(ciphertext).not.toContain(key);
    expect(JSON.parse(ciphertext)).toMatchObject({ v: 1 });
    expect(getOpenAIKey()).toBe(key);
    const reopened = new Database(config.database, { readonly: true });
    expect(readSystemSettings(reopened).audioRetentionDays).toBe(14);
    expect(readOpenAIKey(reopened, config.database)).toBe(key);
    reopened.close();
    const e = createExam(u, sampleExamination());
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: [] },
    });
    await extract(u, e.id, 'اطلاعات ساختگی برای بررسی تنظیمات', 'fictional', 1);
    expect(mocked.client).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: key }),
    );
    expect(
      JSON.stringify(db.prepare('SELECT * FROM audit_logs').all()),
    ).not.toContain(key);
  });
  it('keeps the API key when omitted and permits explicit removal without changing the session secret', async () => {
    const u = await admin(),
      secret = sessionSecret(db, config.database);
    await request(u, 'admin/settings', 'PATCH', {
      transcriptionModel: 'gpt-audio',
    });
    expect(getOpenAIKey()).toBe('fictional-test-key');
    const result = await request(u, 'admin/settings', 'PATCH', {
      clearApiKey: true,
    });
    expect(result.body.apiKeyConfigured).toBe(false);
    expect(getOpenAIKey()).toBeNull();
    expect(sessionSecret(db, config.database)).toBe(secret);
    const e = createExam(u, sampleExamination());
    await expect(
      extract(u, e.id, 'متن ساختگی', 'fictional', 1),
    ).rejects.toMatchObject({ status: 503, code: 'AI_NOT_CONFIGURED' });
  });
  it.each([
    { maxAudioUploadMB: 251 },
    { maxRecordingDurationSeconds: 0 },
    { sessionDays: 0 },
    { extractionInputCostPerMillion: -1 },
    { openaiApiKey: 'sk-contains\nnewline' },
    { database: 'outside.sqlite' },
    { openaiApiKey: 'sk-fictional-replacement', clearApiKey: true },
  ])('rejects invalid settings atomically: %j', async (values) => {
    const u = await admin(),
      previous = getSystemSettings();
    const result = await request(u, 'admin/settings', 'PATCH', values);
    expect(result.status).toBe(400);
    expect(getSystemSettings()).toEqual(previous);
    expect(getOpenAIKey()).toBe('fictional-test-key');
  });
  it('applies new session duration and daily limits immediately', async () => {
    const u = await admin();
    saveSystemSettings(u.id, { sessionDays: 2, aiRequestsPerDay: 1 });
    const jar = cookieJar();
    createSession(u, jar.cookies);
    const session = db
      .prepare('SELECT expires_at FROM sessions WHERE user_id=?')
      .get(u.id) as any;
    expect(
      Math.abs(Date.parse(session.expires_at) - Date.now() - 2 * 86400000),
    ).toBeLessThan(5000);
    const e = createExam(u, sampleExamination());
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: [] },
    });
    await extract(u, e.id, 'اولین متن ساختگی', 'fictional', 1);
    await expect(
      extract(u, e.id, 'دومین متن ساختگی', 'fictional', 1),
    ).rejects.toMatchObject({ status: 429, code: 'DAILY_LIMIT' });
  });
  it('imports legacy credentials and models without storing the key or previous session secret as plaintext', () => {
    const isolated = new Database(':memory:');
    isolated.exec(
      'CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)',
    );
    const oldSecret = 'previous-session-secret-for-fixtures-only';
    importLegacySettings(isolated, config.database, {
      OPENAI_API_KEY: 'sk-legacy-fictional-key',
      OPENAI_TRANSCRIPTION_MODEL: 'gpt-audio',
      MAX_AUDIO_UPLOAD_MB: '50',
      SESSION_SECRET: oldSecret,
    });
    expect(readSystemSettings(isolated).maxAudioUploadMB).toBe(50);
    expect(readOpenAIKey(isolated, config.database)).toBe(
      'sk-legacy-fictional-key',
    );
    expect(sessionSecret(isolated, config.database)).toBe(oldSecret);
    const records = JSON.stringify(
      isolated.prepare('SELECT * FROM settings').all(),
    );
    expect(records).not.toContain('sk-legacy-fictional-key');
    expect(records).not.toContain(oldSecret);
    isolated.close();
  });
});
describe('examination persistence and finalisation', () => {
  it('requires explicit patient reuse instead of replacing an existing patient silently', async () => {
    const u = await register(profile());
    const first = createExam(u, sampleExamination());
    expect(() => createExam(u, sampleExamination())).toThrow();
    expect(getExam(u, first.id).version).toBe(1);
  });
  it('prevents finalisation while clinical warnings remain unresolved', async () => {
    const u = await register(profile());
    const sample = sampleExamination();
    sample.reviewWarnings = ['Uncertain tooth quadrant'];
    const e = createExam(u, sample);
    const result = await request(u, `examinations/${e.id}/finalise`, 'POST', {
      reviewed: true,
      version: 1,
    });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('UNRESOLVED_WARNINGS');
    expect(getExam(u, e.id).status).toBe('draft');
  });
  it('reuses own patients across examinations and freezes student snapshots', async () => {
    const u = await register(profile());
    const first = createExam(u, sampleExamination());
    const second = createExam(u, sampleExamination(), first.patient_id);
    expect(second.patient_id).toBe(first.patient_id);
    expect(first.student_information_snapshot).toContain('Student Example');
    db.prepare("UPDATE users SET english_first_name='Updated' WHERE id=?").run(
      u.id,
    );
    expect(
      readExam(getExam(u, first.id)).data.studentInformation.fullName,
    ).toBe('Student Example');
  });
  it('uses optimistic concurrency, revisions and explicit correction workflow', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    const next = sampleExamination();
    next.chiefComplaint = 'Updated explicit complaint';
    const saved = saveExam(u, e.id, next, 1);
    expect(saved.version).toBe(2);
    expect(() => saveExam(u, e.id, next, 1)).toThrow();
    const final = await request(u, `examinations/${e.id}/finalise`, 'POST', {
      reviewed: true,
      version: 2,
    });
    expect(final.status).toBe(200);
    expect(final.body.status).toBe('finalised');
    expect(() => saveExam(u, e.id, next, 3)).toThrow();
    const reopened = await request(u, `examinations/${e.id}/reopen`, 'POST', {
      reason: 'Explicit clinical correction',
      version: 3,
    });
    expect(reopened.body.status).toBe('draft');
    expect(
      db
        .prepare(
          'SELECT count(*) n FROM examination_revisions WHERE examination_id=?',
        )
        .get(e.id),
    ).toEqual({ n: 4 });
  });
  it('rejects missing finalisation confirmation and invalid data', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    expect(
      (
        await request(u, `examinations/${e.id}/finalise`, 'POST', {
          reviewed: false,
          version: 1,
        })
      ).status,
    ).toBe(400);
    const invalid = sampleExamination();
    invalid.treatmentPlan.surgical.procedures[0].teeth = [99];
    expect(
      (
        await request(u, `examinations/${e.id}`, 'PUT', {
          data: invalid,
          version: 1,
        })
      ).status,
    ).toBe(400);
    expect(getExam(u, e.id).version).toBe(1);
  });
});
function fictionalWav(seconds = 1) {
  const samples = 16000 * seconds;
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    b.writeInt16LE(
      Math.round(Math.sin((i / 16000) * 440 * 2 * Math.PI) * 1000),
      44 + i * 2,
    );
  return new File([b], 'fictional-tone.wav', { type: 'audio/wav' });
}
describe('private audio pipeline', () => {
  it('serves authenticated byte ranges and HEAD metadata for seeking without exposing deleted or other users audio', async () => {
    const owner = await register(profile());
    const other = await register(profile(2));
    const exam = createExam(owner, sampleExamination());
    const uploaded = await uploadAudio(
      owner,
      exam.id,
      fictionalWav(),
      'fictional',
    );
    const stored = recording(owner, uploaded.id);
    const bytes = await readFile(safeAudioPath(stored.file_path));
    async function serve(
      user: PublicUser,
      method = 'GET',
      headers: Record<string, string> = {},
    ) {
      const url = new URL(`http://localhost:4173/api/recordings/${stored.id}`);
      const event: any = {
        request: new Request(url, { method, headers }),
        url,
        params: { path: `recordings/${stored.id}` },
        locals: { user },
        cookies: cookieJar().cookies,
        getClientAddress: () => 'test',
      };
      return (method === 'HEAD' ? HEAD : GET)(event);
    }
    const partial = await serve(owner, 'GET', { Range: 'bytes=0-127' });
    expect(partial.status).toBe(206);
    expect(partial.headers.get('accept-ranges')).toBe('bytes');
    expect(partial.headers.get('content-range')).toBe(
      `bytes 0-127/${bytes.length}`,
    );
    expect(partial.headers.get('content-length')).toBe('128');
    expect(Buffer.from(await partial.arrayBuffer())).toEqual(
      bytes.subarray(0, 128),
    );
    const suffix = await serve(owner, 'GET', { Range: 'bytes=-64' });
    expect(Buffer.from(await suffix.arrayBuffer())).toEqual(
      bytes.subarray(-64),
    );
    const head = await serve(owner, 'HEAD');
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(String(bytes.length));
    expect(await head.text()).toBe('');
    const stale = await serve(owner, 'GET', {
      Range: 'bytes=0-127',
      'If-Range': '"obsolete"',
    });
    expect(stale.status).toBe(200);
    expect(Buffer.from(await stale.arrayBuffer())).toEqual(bytes);
    const invalid = await serve(owner, 'GET', {
      Range: `bytes=${bytes.length}-`,
    });
    expect(invalid.status).toBe(416);
    expect(invalid.headers.get('content-range')).toBe(
      `bytes */${bytes.length}`,
    );
    expect((await serve(other, 'GET', { Range: 'bytes=0-10' })).status).toBe(
      404,
    );
    await deleteRecording(owner, stored.id);
    expect((await serve(owner)).status).toBe(410);
  });
  it('transcribes with gpt-audio using text-only Chat Completions and valid WAV input, reusing completed segments', async () => {
    writeSystemSettings(db, {
      ...readSystemSettings(db),
      transcriptionModel: 'gpt-audio',
    });
    const u = await register(profile()),
      e = createExam(u, sampleExamination());
    const uploaded = await uploadAudio(u, e.id, fictionalWav(), 'fictional');
    mocked.chat.mockResolvedValue({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: 'بیمار دیابت ندارد. دندان ۲۷ نیاز به درمان ریشه دارد.',
          },
        },
      ],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 30,
        prompt_tokens_details: { audio_tokens: 100 },
      },
    });
    const result = await transcribe(u, uploaded.id);
    expect(result.transcript).toContain('دیابت ندارد');
    const request = mocked.chat.mock.calls[0][0];
    expect(request).toMatchObject({
      model: 'gpt-audio',
      modalities: ['text'],
      store: false,
    });
    const input = request.messages[1].content[0].input_audio;
    expect(input.format).toBe('wav');
    const wav = Buffer.from(input.data, 'base64');
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    expect(wav.subarray(8, 12).toString()).toBe('WAVE');
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(mocked.transcribe).not.toHaveBeenCalled();
    expect((await transcribe(u, uploaded.id)).reused).toBe(true);
    db.prepare(
      "UPDATE recordings SET transcript=NULL,processing_status='error' WHERE id=?",
    ).run(uploaded.id);
    expect((await transcribe(u, uploaded.id)).transcript).toBe(
      result.transcript,
    );
    expect(mocked.chat).toHaveBeenCalledTimes(1);
    expect(
      db
        .prepare(
          'SELECT input_tokens,output_tokens,estimated_cost FROM ai_processing_logs WHERE recording_id=?',
        )
        .get(uploaded.id),
    ).toEqual({ input_tokens: 120, output_tokens: 30, estimated_cost: null });
    await deleteRecording(u, uploaded.id);
  });
  it.each([
    { finish_reason: 'length', message: { content: 'Partial transcript' } },
    { finish_reason: 'stop', message: { content: null, refusal: 'Refused' } },
    { finish_reason: 'stop', message: { content: '   ' } },
  ])(
    'preserves clinical data when gpt-audio returns incomplete, refused or empty text: %j',
    async (choice) => {
      writeSystemSettings(db, {
        ...readSystemSettings(db),
        transcriptionModel: 'gpt-audio',
      });
      const u = await register(profile()),
        e = createExam(u, sampleExamination());
      const uploaded = await uploadAudio(u, e.id, fictionalWav(), 'fictional');
      mocked.chat.mockResolvedValue({ choices: [choice] });
      await expect(transcribe(u, uploaded.id)).rejects.toMatchObject({
        status: 502,
        code: 'INVALID_OUTPUT',
      });
      expect(getExam(u, e.id).structured_data_json).toBe(
        e.structured_data_json,
      );
      expect(recording(u, uploaded.id).processing_status).toBe('error');
      await deleteRecording(u, uploaded.id);
    },
  );
  it('validates audio, normalises and probes it, reuses transcripts and deletes privately stored audio', async () => {
    const u = await register(profile()),
      other = await register(profile(2));
    const e = createExam(u, sampleExamination());
    const uploaded = await uploadAudio(u, e.id, fictionalWav(), 'fictional');
    const r = recording(u, uploaded.id);
    expect(r.mime_type).toBe('audio/ogg');
    expect(r.duration).toBeGreaterThan(0.9);
    await writeFile(
      safeAudioPath(r.id + '-chunk-9999.ogg'),
      'partial failed segmentation',
    );
    const segments = await chunks({ ...r, file_size: 24_000_000 });
    expect(segments).toHaveLength(1);
    expect(segments[0]).toContain('0000.ogg');
    expect(await chunks({ ...r, file_size: 24_000_000 })).toEqual(segments);
    expect(
      (await readFile(safeAudioPath(r.file_path))).subarray(0, 4).toString(),
    ).toBe('OggS');
    expect((await uploadAudio(u, e.id, fictionalWav(), 'fictional')).id).toBe(
      r.id,
    );
    expect(() => recording(other, r.id)).toThrow();
    mocked.transcribe.mockImplementation(async ({ file }: any) => {
      for await (const _chunk of file) {
        /* Consume the mocked upload before deleting it. */
      }
      return { text: 'اطلاعات بالینی ساختگی' };
    });
    expect((await transcribe(u, r.id)).transcript).toBe(
      'اطلاعات بالینی ساختگی',
    );
    expect((await transcribe(u, r.id)).reused).toBe(true);
    expect(mocked.transcribe).toHaveBeenCalledTimes(1);
    await deleteRecording(u, r.id);
    await expect(stat(safeAudioPath(r.file_path))).rejects.toThrow();
    expect(recording(u, r.id).deleted_at).toBeTruthy();
  });
  it('rejects fake formats, excessive duration and unapproved real-patient uploads', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    await expect(
      uploadAudio(
        u,
        e.id,
        new File(['not audio'], 'fake.wav', { type: 'audio/wav' }),
        'fictional',
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      uploadAudio(u, e.id, fictionalWav(), 'authorised'),
    ).rejects.toMatchObject({ status: 403 });
    saveSystemSettings(u.id, { maxRecordingDurationSeconds: 1 });
    await expect(
      uploadAudio(u, e.id, fictionalWav(2), 'fictional'),
    ).rejects.toMatchObject({ status: 400, code: 'AUDIO_DURATION' });
  });
});
describe('voice-first examination review', () => {
  it('stages an existing patient identity for explicit reuse instead of blocking voice extraction', async () => {
    const user = await register(profile());
    const original = sampleExamination();
    original.patientInformation.nationalId = '0012345678';
    const existing = createExam(user, original);
    let row = (
      await request(user, 'examinations/start', 'POST', { draftId: id() })
    ).body;
    const placeholderId = row.patient_id;
    row.data.patientInformation = original.patientInformation;
    row.data.examinationInformation.fileNumber =
      original.examinationInformation.fileNumber;
    row = (
      await request(user, `examinations/${row.id}`, 'PUT', {
        data: row.data,
        version: row.version,
      })
    ).body;
    expect(row.id).toBeDefined();
    expect(row.patient_id).toBe(placeholderId);
    const withoutSelection = await request(
      user,
      `examinations/${row.id}/confirm-section`,
      'POST',
      { section: 'patient', data: row.data, version: row.version },
    );
    expect(withoutSelection.body.error.code).toBe('PATIENT_CONFLICT');
    const confirmed = await request(
      user,
      `examinations/${row.id}/confirm-section`,
      'POST',
      {
        section: 'patient',
        patientId: existing.patient_id,
        data: row.data,
        version: row.version,
      },
    );
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.patient_id).toBe(existing.patient_id);
    expect(
      db.prepare('SELECT 1 FROM patients WHERE id=?').get(placeholderId),
    ).toBeUndefined();
    expect(getExam(user, existing.id).structured_data_json).toBe(
      existing.structured_data_json,
    );
    const matches = await request(user, 'patients?q=0012345678');
    expect(matches.body.patients).toHaveLength(1);
  });
  it('starts without patient data, generates a file number and retries the same draft without duplicates', async () => {
    const user = await register(profile());
    const draftId = id();
    const first = await request(user, 'examinations/start', 'POST', {
      draftId,
    });
    expect(first.status).toBe(201);
    expect(first.body.data.patientInformation.firstName).toBeNull();
    expect(first.body.data.examinationInformation.fileNumber).toMatch(
      /^D-\d{8}-[A-F0-9]{8}$/,
    );
    expect(first.body.data.workflow).toMatchObject({
      mode: 'voice',
      confirmedSections: [],
      hasExtraction: false,
    });
    const repeated = await request(user, 'examinations/start', 'POST', {
      draftId,
    });
    expect(repeated.body.id).toBe(first.body.id);
    expect(
      (db.prepare('SELECT count(*) n FROM examinations').get() as any).n,
    ).toBe(1);
    const other = await register(profile(2));
    expect(
      (await request(other, 'examinations/start', 'POST', { draftId })).status,
    ).toBe(404);
  });

  it('enforces section order, ignores forged confirmations, and invalidates edited sections', async () => {
    const user = await register(profile());
    let row = (
      await request(user, 'examinations/start', 'POST', { draftId: id() })
    ).body;
    expect(
      (
        await request(user, `examinations/${row.id}/confirm-section`, 'POST', {
          section: 'patient',
          data: row.data,
          version: row.version,
        })
      ).body.error.code,
    ).toBe('REQUIRED_FIELDS');
    expect(
      (
        await request(user, `examinations/${row.id}/confirm-section`, 'POST', {
          section: 'medical',
          data: row.data,
          version: row.version,
        })
      ).body.error.code,
    ).toBe('REVIEW_ORDER');
    row.data.workflow = {
      mode: 'standard',
      hasExtraction: true,
      confirmedSections: ['patient', 'clinical', 'medical', 'treatment'],
      assumedPaths: [],
    };
    row = (
      await request(user, `examinations/${row.id}`, 'PUT', {
        data: row.data,
        version: row.version,
      })
    ).body;
    expect(row.data.workflow.mode).toBe('voice');
    expect(row.data.workflow.confirmedSections).toEqual([]);
    expect(row.data.workflow.hasExtraction).toBe(false);
    expect(
      (
        await request(user, `examinations/${row.id}/finalise`, 'POST', {
          reviewed: true,
          version: row.version,
        })
      ).body.error.code,
    ).toBe('REVIEW_REQUIRED');
    row.data.patientInformation.firstName = 'Fictional';
    row.data.patientInformation.lastName = 'Patient';
    for (const section of ['patient', 'clinical', 'medical', 'treatment']) {
      const confirmed = await request(
        user,
        `examinations/${row.id}/confirm-section`,
        'POST',
        { section, data: row.data, version: row.version },
      );
      expect(confirmed.status).toBe(200);
      row = confirmed.body;
    }
    const stale = await request(
      user,
      `examinations/${row.id}/confirm-section`,
      'POST',
      { section: 'patient', data: row.data, version: row.version - 1 },
    );
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    row.data.medicalHistory.asthma = {
      status: 'positive',
      details: 'New explicit finding',
    };
    row = (
      await request(user, `examinations/${row.id}`, 'PUT', {
        data: row.data,
        version: row.version,
      })
    ).body;
    expect(row.data.workflow.confirmedSections).not.toContain('medical');
    expect(row.data.workflow.confirmedSections).toContain('patient');
    expect(
      (
        await request(user, `examinations/${row.id}/finalise`, 'POST', {
          reviewed: true,
          version: row.version,
        })
      ).body.error.code,
    ).toBe('REVIEW_REQUIRED');
  });

  it('applies dictation and marked defaults to a draft, confirms each section and resets reviews on correction', async () => {
    const user = await register(profile());
    let row = (
      await request(user, 'examinations/start', 'POST', { draftId: id() })
    ).body;
    const transcript =
      'بیمار ساختگی آزمایشی به پنی سیلین حساسیت دارد و دندان ۲۷ نیاز به درمان ریشه دارد';
    const shared = {
      evidence: transcript,
      reason: 'Explicit fictional dictation',
    };
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: {
        changes: [
          {
            kind: 'patient',
            path: 'firstName',
            action: 'replace',
            value: 'Sakhtegi',
            ...shared,
          },
          {
            kind: 'patient',
            path: 'lastName',
            action: 'replace',
            value: 'Azmayeshi',
            ...shared,
          },
          {
            kind: 'medical',
            path: 'allergies',
            action: 'replace',
            value: { status: 'positive', details: 'Penicillin' },
            ...shared,
          },
          {
            kind: 'treatment',
            path: 'endodontic',
            action: 'add',
            value: {
              status: 'indicated',
              procedures: [
                { name: 'Root canal treatment', teeth: [27], notes: null },
              ],
              description: null,
              notes: null,
              consultation: null,
            },
            ...shared,
          },
        ],
        warnings: [],
      },
      usage: {},
    });
    const proposal = await extract(
      user,
      row.id,
      transcript,
      'fictional',
      row.version,
    );
    const applied = await request(
      user,
      `examinations/${row.id}/apply-changes`,
      'POST',
      {
        proposalId: proposal.id,
        accepted: [0, 1, 2, 3],
        version: row.version,
        assumeUnmentioned: true,
      },
    );
    expect(applied.status).toBe(200);
    row = applied.body;
    expect(row.status).toBe('pending_review');
    expect(row.data.workflow).toMatchObject({
      mode: 'voice',
      hasExtraction: true,
      confirmedSections: [],
    });
    expect(row.data.workflow.assumedPaths).toHaveLength(32);
    expect(row.data.patientInformation.dateOfBirth).toBeNull();
    expect(row.data.medicalHistory.allergies.status).toBe('positive');
    expect(row.data.medicalHistory.diabetesMellitus.status).toBe('negative');
    expect(row.data.treatmentPlan.endodontic.procedures[0].teeth).toEqual([27]);
    expect(row.data.treatmentPlan.surgical.status).toBe('not_indicated');
    expect(row.data.workflow.assumedPaths).not.toContain(
      'medicalHistory.allergies',
    );
    for (const section of ['patient', 'clinical', 'medical', 'treatment']) {
      const confirmed = await request(
        user,
        `examinations/${row.id}/confirm-section`,
        'POST',
        { section, data: row.data, version: row.version },
      );
      expect(confirmed.status).toBe(200);
      row = confirmed.body;
    }
    const final = await request(
      user,
      `examinations/${row.id}/finalise`,
      'POST',
      { reviewed: true, version: row.version },
    );
    expect(final.status).toBe(200);
    expect(final.body.status).toBe('finalised');
    const audit = db
      .prepare(
        "SELECT action FROM audit_logs WHERE resource_id=? AND action LIKE 'confirm_%'",
      )
      .all(row.id);
    expect(audit).toHaveLength(4);
    const reopened = await request(
      user,
      `examinations/${row.id}/reopen`,
      'POST',
      {
        reason: 'Fictional correction for testing',
        version: final.body.version,
      },
    );
    expect(reopened.status).toBe(200);
    expect(reopened.body.data.workflow.confirmedSections).toEqual([]);
    expect(reopened.body.data.medicalHistory.allergies.status).toBe('positive');
  });
});

describe('mocked strict extraction', () => {
  it('proposes supported Persian findings without applying until accepted; duplicate extraction reuses proposal', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    const transcript = 'دیابت ندارد';
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: {
        changes: [
          {
            kind: 'medical',
            path: 'diabetesMellitus',
            action: 'replace',
            value: { status: 'negative', details: null },
            evidence: transcript,
            reason: 'Explicit negative history',
          },
        ],
        warnings: [],
      },
      usage: { input_tokens: 200, output_tokens: 60 },
    });
    const result = await extract(u, e.id, transcript, 'fictional', 1);
    expect(getExam(u, e.id).version).toBe(1);
    await extract(u, e.id, transcript, 'fictional', 1);
    expect(mocked.parse).toHaveBeenCalledTimes(1);
    const applied = await request(
      u,
      `examinations/${e.id}/apply-changes`,
      'POST',
      { proposalId: result.id, accepted: [0], version: 1 },
    );
    expect(applied.body.status).toBe('pending_review');
    expect(applied.body.data.medicalHistory.diabetesMellitus.status).toBe(
      'negative',
    );
    expect(applied.body.data.medicalHistory.asthma.status).toBe('unknown');
    expect(
      (
        await request(u, `examinations/${e.id}/apply-changes`, 'POST', {
          proposalId: result.id,
          accepted: [0],
          version: 1,
        })
      ).status,
    ).toBe(409);
  });
  it.each([
    { status: 'incomplete', output_parsed: null },
    { status: 'completed', output_parsed: null },
    {
      status: 'completed',
      output_parsed: { changes: [], warnings: [], unexpected: true },
    },
  ])(
    'preserves the examination on refusal, truncation or invalid output: %j',
    async (output) => {
      const u = await register(profile());
      const e = createExam(u, sampleExamination());
      mocked.parse.mockResolvedValue(output);
      await expect(
        extract(u, e.id, 'اطلاعات مبهم', 'fictional', 1),
      ).rejects.toMatchObject({ status: 502 });
      expect(getExam(u, e.id).structured_data_json).toBe(
        e.structured_data_json,
      );
      expect(getExam(u, e.id).status).toBe('draft');
    },
  );
  it('redacts known identifiers in deidentified mode and never sends student or patient identity objects', async () => {
    const u = await register(profile());
    const sample = sampleExamination();
    sample.patientInformation.nationalId = '0012345678';
    const e = createExam(u, sample);
    writeSystemSettings(db, {
      ...getSystemSettings(),
      realPatientAIEnabled: true,
    });
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: ['Ambiguous quadrant'] },
      usage: {},
    });
    await extract(u, e.id, 'کد 0012345678، دیابت ندارد', 'deidentified', 1);
    const input = mocked.parse.mock.calls[0][0].input[1].content;
    expect(input).not.toContain('0012345678');
    expect(input).not.toContain('studentInformation');
    expect(input).not.toContain('patientInformation');
    expect(redactIdentifiers('0012345678', sample)).toContain('removed');
    expect(redactIdentifiers('۰۰۱۲۳۴۵۶۷۸', sample)).toContain('removed');
  });
  it('extracts demographics with consent, converts birth dates and persists selected age data for patient reuse', async () => {
    const u = await register(profile());
    const original = sampleExamination();
    original.patientInformation.dateOfBirth = null;
    const e = createExam(u, original);
    const transcript =
      'نام بیمار علی نمونه است، کد ملی ۰۰۱۲۳۴۵۶۷۸، متولد اول فروردین ۱۳۷۰ و ۳۵ ساله است';
    const changes = [
      {
        kind: 'patient',
        path: 'firstName',
        action: 'replace',
        value: 'Ali',
        evidence: 'نام بیمار علی نمونه است',
        reason: 'Stated first name',
      },
      {
        kind: 'patient',
        path: 'lastName',
        action: 'replace',
        value: 'Nemouneh',
        evidence: 'نام بیمار علی نمونه است',
        reason: 'Stated surname',
      },
      {
        kind: 'patient',
        path: 'nationalId',
        action: 'replace',
        value: '۰۰۱۲۳۴۵۶۷۸',
        evidence: 'کد ملی ۰۰۱۲۳۴۵۶۷۸',
        reason: 'Stated identifier',
      },
      {
        kind: 'date',
        path: 'dateOfBirth',
        action: 'replace',
        value: { calendar: 'jalali', year: 1370, month: 1, day: 1 },
        evidence: 'متولد اول فروردین ۱۳۷۰',
        reason: 'Stated Jalali birthday',
      },
      {
        kind: 'age',
        path: 'reportedAge',
        action: 'replace',
        value: { years: 35, months: null },
        evidence: '۳۵ ساله است',
        reason: 'Stated age',
      },
    ];
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes, warnings: [] },
      usage: {},
    });
    const proposal = await extract(u, e.id, transcript, 'fictional', 1);
    const input = JSON.parse(mocked.parse.mock.calls[0][0].input[1].content);
    expect(input.transcript).toBe(transcript);
    expect(input.identityExtractionAllowed).toBe(true);
    expect(input.referenceExaminationDate).toBe('2026-12-09');
    expect(input.existingPatientInformation).toBeDefined();
    expect(input.studentInformation).toBeUndefined();
    expect(
      readExam(getExam(u, e.id)).data.patientInformation.dateOfBirth,
    ).toBeNull();
    const applied = await request(
      u,
      `examinations/${e.id}/apply-changes`,
      'POST',
      {
        proposalId: proposal.id,
        accepted: [0, 1, 2, 3, 4],
        version: 1,
      },
    );
    expect(applied.status).toBe(200);
    expect(applied.body.data.patientInformation).toMatchObject({
      firstName: 'Ali',
      lastName: 'Nemouneh',
      nationalId: '0012345678',
      dateOfBirth: '1991-03-21',
      reportedAge: { years: 35, months: null, referenceDate: '2026-12-09' },
    });
    expect(applied.body.data.studentInformation).toEqual(
      readExam(e).data.studentInformation,
    );
    expect(applied.body.data.chiefComplaint).toBe(original.chiefComplaint);
    const reused = readExam(createExam(u, sampleExamination(), e.patient_id));
    expect(reused.data.patientInformation).toEqual(
      applied.body.data.patientInformation,
    );
    const firstRevision = db
      .prepare(
        'SELECT structured_data_json FROM examination_revisions WHERE examination_id=? AND revision_number=1',
      )
      .get(e.id) as any;
    expect(
      JSON.parse(firstRevision.structured_data_json).patientInformation
        .dateOfBirth,
    ).toBeNull();
  });
  it('accepts age alone without a birthday warning and leaves unaccepted identifiers unchanged', async () => {
    const u = await register(profile());
    const original = sampleExamination();
    original.patientInformation.dateOfBirth = null;
    const e = createExam(u, original);
    const transcript = 'علی سی ساله است';
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: {
        changes: [
          {
            kind: 'patient',
            path: 'firstName',
            action: 'replace',
            value: 'Ali',
            evidence: 'علی',
            reason: '',
          },
          {
            kind: 'age',
            path: 'reportedAge',
            action: 'replace',
            value: { years: 30, months: null },
            evidence: 'سی ساله است',
            reason: '',
          },
        ],
        warnings: [],
      },
      usage: {},
    });
    const proposal = await extract(u, e.id, transcript, 'fictional', 1);
    expect(proposal.warnings).toEqual([]);
    const applied = await request(
      u,
      `examinations/${e.id}/apply-changes`,
      'POST',
      { proposalId: proposal.id, accepted: [1], version: 1 },
    );
    expect(applied.status).toBe(200);
    expect(applied.body.data.patientInformation.firstName).toBe(
      original.patientInformation.firstName,
    );
    expect(applied.body.data.patientInformation.dateOfBirth).toBeNull();
    expect(applied.body.data.patientInformation.reportedAge.years).toBe(30);
  });
  it('rejects direct identifiers in deidentified proposals and isolates the cache by consent mode', async () => {
    const u = await register(profile());
    const e = createExam(u, sampleExamination());
    writeSystemSettings(db, {
      ...getSystemSettings(),
      realPatientAIEnabled: true,
    });
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: [] },
      usage: {},
    });
    await extract(u, e.id, 'علی', 'fictional', 1);
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: {
        changes: [
          {
            kind: 'patient',
            path: 'firstName',
            action: 'replace',
            value: 'Ali',
            evidence: 'علی',
            reason: '',
          },
        ],
        warnings: [],
      },
      usage: {},
    });
    await expect(
      extract(u, e.id, 'علی', 'deidentified', 1),
    ).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
    expect(mocked.parse).toHaveBeenCalledTimes(2);
    expect(readExam(getExam(u, e.id)).data.patientInformation.firstName).toBe(
      'Fictional',
    );
  });
  it.each([
    {
      kind: 'date',
      path: 'dateOfBirth',
      action: 'replace',
      value: { calendar: 'gregorian', year: 2001, month: 2, day: 29 },
      evidence: 'تاریخ ساختگی',
      reason: '',
    },
    {
      kind: 'patient',
      path: 'firstName',
      action: 'replace',
      value: 'Ali',
      evidence: 'not in transcript',
      reason: '',
    },
  ])(
    'rejects invalid dates or unsupported evidence without changing records',
    async (change) => {
      const u = await register(profile());
      const e = createExam(u, sampleExamination());
      mocked.parse.mockResolvedValue({
        status: 'completed',
        output_parsed: { changes: [change], warnings: [] },
        usage: {},
      });
      await expect(
        extract(u, e.id, 'تاریخ ساختگی', 'fictional', 1),
      ).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
      expect(getExam(u, e.id).structured_data_json).toBe(
        e.structured_data_json,
      );
    },
  );
});
