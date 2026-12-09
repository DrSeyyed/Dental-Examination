import { beforeEach, describe, it, expect, vi } from 'vitest';
const mocked = vi.hoisted(() => ({ parse: vi.fn(), transcribe: vi.fn() }));
vi.mock('openai', () => ({
  default: class {
    responses = { parse: mocked.parse };
    audio = { transcriptions: { create: mocked.transcribe } };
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
import { extract, redactIdentifiers } from '../src/lib/server/openai';
import { POST, GET, PUT } from '../src/routes/api/[...path]/+server';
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
import type { Cookies } from '@sveltejs/kit';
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
  process.env.OPENAI_API_KEY = 'fictional-test-key';
  mocked.parse.mockReset();
  mocked.transcribe.mockReset();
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
function fictionalWav() {
  const samples = 16000;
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
    const previous = config.maxDuration;
    try {
      config.maxDuration = 0.5;
      await expect(
        uploadAudio(u, e.id, fictionalWav(), 'fictional'),
      ).rejects.toMatchObject({ status: 400, code: 'AUDIO_DURATION' });
    } finally {
      config.maxDuration = previous;
    }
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
  it('redacts known identifiers and never sends student or patient identity objects', async () => {
    const u = await register(profile());
    const sample = sampleExamination();
    sample.patientInformation.nationalId = '0012345678';
    const e = createExam(u, sample);
    mocked.parse.mockResolvedValue({
      status: 'completed',
      output_parsed: { changes: [], warnings: ['Ambiguous quadrant'] },
      usage: {},
    });
    await extract(u, e.id, 'کد 0012345678، دیابت ندارد', 'fictional', 1);
    const input = mocked.parse.mock.calls[0][0].input[1].content;
    expect(input).not.toContain('0012345678');
    expect(input).not.toContain('studentInformation');
    expect(input).not.toContain('patientInformation');
    expect(redactIdentifiers('0012345678', sample)).toContain('removed');
  });
});
