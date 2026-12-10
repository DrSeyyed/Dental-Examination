import { json, type RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { db, now, id, audit } from '#lib/server/db';
import {
  register,
  login,
  createSession,
  endSession,
  requireUser,
  requireAdmin,
  registrationSchema,
  profileSchema,
  passwordSchema,
  publicUser,
} from '#lib/server/auth';
import { ApiError, fail, body, rateLimit } from '#lib/server/security';
import {
  createExam,
  createVoiceExam,
  getExam,
  listExams,
  readExam,
  saveExam,
  revision,
  patientData,
} from '#lib/server/examinations';
import { examinationSchema, reviewSections } from '#lib/schemas/examination';
import {
  applyChanges,
  changePath,
  extractionSchema,
} from '#lib/schemas/ai-extraction';
import { defaultUnmentioned } from '#lib/utils/review-workflow';
import {
  recording,
  recordingList,
  uploadAudio,
  deleteRecording,
} from '#lib/server/audio';
import { audioResponse } from '#lib/server/audio-response';
import {
  extract,
  transcribe,
  translateExamToEnglish,
} from '#lib/server/openai';
import {
  getSystemSettings,
  publicSettings,
  saveSystemSettings,
} from '#lib/server/settings';
import { updateSettingsSchema } from '#lib/schemas/system-settings';
const handler: RequestHandler = async (event) => {
  try {
    const { request, url, cookies, locals, params } = event;
    const method = request.method;
    const path = (params.path || '').split('/');
    const key = path.join('/');
    const ok = (data: unknown, status = 200) => json(data, { status });
    if (key === 'auth/register' && method === 'POST') {
      rateLimit('register:' + event.getClientAddress(), 5, 3600);
      const input = await body(request, registrationSchema);
      const user = await register(input);
      if (user.is_active) createSession(user, cookies);
      return ok({ user, activationRequired: !user.is_active }, 201);
    }
    if (key === 'auth/login' && method === 'POST') {
      rateLimit('login:' + event.getClientAddress(), 15, 900);
      const input = await body(
        request,
        z.object({ email: z.email(), password: z.string().max(1000) }).strict(),
      );
      const user = await login(input.email, input.password);
      createSession(user, cookies);
      return ok({ user });
    }
    if (key === 'auth/logout' && method === 'POST') {
      if (locals.user) audit(locals.user.id, 'logout', 'user', locals.user.id);
      endSession(cookies);
      return ok({ success: true });
    }
    const user = requireUser(locals.user);
    if (key === 'config' && method === 'GET') {
      const settings = getSystemSettings();
      return ok({
        realPatientAIEnabled: settings.realPatientAIEnabled,
        maxRecordingDuration: settings.maxRecordingDurationSeconds,
        maxAudioUploadBytes: settings.maxAudioUploadMB * 1024 * 1024,
      });
    }
    rateLimit('requests:' + user.id, 240);
    if (key === 'profile') {
      if (method === 'GET') return ok({ user });
      if (method === 'PATCH') {
        const p = await body(request, profileSchema);
        try {
          db.prepare(
            'UPDATE users SET first_name=?,last_name=?,english_first_name=?,english_last_name=?,student_id=?,semester=?,university=?,email=?,mobile_number=?,updated_at=? WHERE id=?',
          ).run(
            p.firstName,
            p.lastName,
            p.englishFirstName,
            p.englishLastName,
            p.studentId,
            p.semester,
            p.university,
            p.email,
            p.mobileNumber,
            now(),
            user.id,
          );
        } catch (e: any) {
          if (e.code?.startsWith('SQLITE_CONSTRAINT'))
            fail(
              409,
              'DUPLICATE_ACCOUNT',
              'ایمیل یا شماره دانشجویی تکراری است.',
            );
          throw e;
        }
        audit(user.id, 'edit_profile', 'user', user.id);
        return ok({
          user: publicUser(
            db.prepare('SELECT * FROM users WHERE id=?').get(user.id),
          ),
        });
      }
    }
    if (key === 'profile/password' && method === 'POST') {
      rateLimit('password:' + user.id, 5, 900);
      const p = await body(
        request,
        z
          .object({
            currentPassword: z.string().max(1000),
            newPassword: passwordSchema,
          })
          .strict(),
      );
      const row = db
        .prepare('SELECT password_hash FROM users WHERE id=?')
        .get(user.id) as { password_hash: string };
      if (!(await bcrypt.compare(p.currentPassword, row.password_hash)))
        fail(400, 'PASSWORD_INCORRECT', 'رمز فعلی درست نیست.');
      const hash = await bcrypt.hash(p.newPassword, 12);
      db.transaction(() => {
        db.prepare(
          'UPDATE users SET password_hash=?,updated_at=? WHERE id=?',
        ).run(hash, now(), user.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
        audit(user.id, 'change_password', 'user', user.id);
      })();
      createSession(user, cookies);
      return ok({ success: true });
    }
    if (key === 'access-grants') {
      if (method === 'GET')
        return ok({
          admins: db
            .prepare(
              "SELECT id,english_first_name,english_last_name,email FROM users WHERE role='admin' AND is_active=1",
            )
            .all(),
          grants: db
            .prepare(
              'SELECT g.*,u.email FROM clinical_access_grants g JOIN users u ON u.id=g.admin_user_id WHERE g.owner_user_id=?',
            )
            .all(user.id),
        });
      if (method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              adminId: z.uuid(),
              reason: z.string().min(5).max(500),
              days: z.number().int().min(1).max(30),
            })
            .strict(),
        );
        if (
          !db
            .prepare(
              "SELECT 1 FROM users WHERE id=? AND role='admin' AND is_active=1",
            )
            .get(p.adminId) ||
          p.adminId === user.id
        )
          fail(400, 'INVALID_ADMIN', 'مدیر انتخاب‌شده معتبر نیست.');
        const grantId = id();
        db.prepare(
          'INSERT INTO clinical_access_grants VALUES (?,?,?,?,?,?)',
        ).run(
          grantId,
          user.id,
          p.adminId,
          p.reason,
          new Date(Date.now() + p.days * 86400000).toISOString(),
          now(),
        );
        audit(user.id, 'grant_clinical_access', 'grant', grantId);
        return ok({ id: grantId }, 201);
      }
    }
    if (
      path[0] === 'access-grants' &&
      path.length === 2 &&
      method === 'DELETE'
    ) {
      db.prepare(
        'DELETE FROM clinical_access_grants WHERE id=? AND owner_user_id=?',
      ).run(path[1], user.id);
      audit(user.id, 'revoke_clinical_access', 'grant', path[1]);
      return ok({ success: true });
    }
    if (key === 'patients' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').slice(0, 200);
      const firstName = (url.searchParams.get('firstName') || '')
        .trim()
        .slice(0, 200);
      const lastName = (url.searchParams.get('lastName') || '')
        .trim()
        .slice(0, 200);
      return ok({
        patients: db
          .prepare(
            "SELECT * FROM patients WHERE owner_user_id=? AND (patient_file_number=? OR national_id=? OR (?<>'' AND ?<>'' AND first_name=? AND last_name=?)) LIMIT 10",
          )
          .all(user.id, q, q, firstName, lastName, firstName, lastName)
          .map((p: any) => ({
            id: p.id,
            fileNumber: p.patient_file_number,
            patientInformation: patientData(p),
          })),
      });
    }
    if (path[0] === 'patients' && path.length === 2 && method === 'GET') {
      const p = db
        .prepare('SELECT * FROM patients WHERE id=? AND owner_user_id=?')
        .get(path[1], user.id);
      if (!p) fail(404, 'NOT_FOUND', 'Patient not found.');
      return ok({
        patient: p,
        examinations: db
          .prepare(
            'SELECT id,examination_date,status FROM examinations WHERE patient_id=? AND student_id=?',
          )
          .all(path[1], user.id),
      });
    }
    if (key === 'examinations/start' && method === 'POST') {
      const p = await body(request, z.object({ draftId: z.uuid() }).strict());
      return ok(readExam(createVoiceExam(user, p.draftId)), 201);
    }
    if (key === 'examinations') {
      if (method === 'GET')
        return ok(
          listExams(
            user,
            (url.searchParams.get('q') || '').slice(0, 200),
            Math.max(
              1,
              Math.min(100000, Number(url.searchParams.get('page')) || 1),
            ),
          ),
        );
      if (method === 'POST') {
        const p = await body(
          request,
          z
            .object({ data: examinationSchema, patientId: z.uuid().optional() })
            .strict(),
        );
        return ok(readExam(createExam(user, p.data, p.patientId)), 201);
      }
    }
    if (path[0] === 'examinations' && path.length >= 2) {
      const examId = path[1];
      const e = getExam(user, examId, method !== 'GET');
      if (path.length === 2) {
        if (method === 'GET') return ok(readExam(e));
        if (method === 'PUT') {
          const p = await body(
            request,
            z
              .object({
                data: examinationSchema,
                version: z.number().int().positive(),
              })
              .strict(),
          );
          return ok(readExam(saveExam(user, examId, p.data, p.version)));
        }
        if (method === 'DELETE') {
          const p = await body(
            request,
            z
              .object({ confirm: z.literal(true), version: z.number().int() })
              .strict(),
          );
          if (p.version !== e.version)
            fail(409, 'VERSION_CONFLICT', 'Reload the page.');
          const rs = recordingList(examId) as {
            id: string;
            deleted_at: string | null;
          }[];
          for (const r of rs)
            if (!r.deleted_at) await deleteRecording(user, r.id);
          db.transaction(() => {
            audit(user.id, 'delete', 'examination', examId);
            db.prepare('DELETE FROM examinations WHERE id=?').run(examId);
          })();
          return ok({ success: true });
        }
      }
      if (path[2] === 'confirm-section' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              section: z.enum(reviewSections),
              data: examinationSchema,
              version: z.number().int(),
              patientId: z.uuid().optional(),
            })
            .strict(),
        );
        return ok(
          readExam(
            saveExam(
              user,
              examId,
              p.data,
              p.version,
              `review_${p.section}`,
              true,
              p.section,
              p.patientId,
            ),
          ),
        );
      }
      if (path[2] === 'finalise' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({ reviewed: z.literal(true), version: z.number().int() })
            .strict(),
        );
        if (
          getExam(user, examId, true).version !== e.version ||
          e.version !== p.version ||
          e.status === 'finalised'
        )
          fail(
            409,
            'VERSION_CONFLICT',
            'The examination has changed. Reload the page.',
          );
        const data = examinationSchema.parse(
          JSON.parse(e.structured_data_json),
        );
        if (
          data.workflow.mode === 'voice' &&
          !reviewSections.every((section) =>
            data.workflow.confirmedSections.includes(section),
          )
        )
          fail(
            400,
            'REVIEW_REQUIRED',
            'Review and confirm all sections in order.',
          );
        if (data.reviewWarnings.length)
          fail(
            400,
            'UNRESOLVED_WARNINGS',
            'Review and resolve clinical warnings first.',
          );
        if (
          !data.patientInformation.firstName ||
          !data.patientInformation.lastName ||
          !data.examinationInformation.fileNumber
        )
          fail(
            400,
            'REQUIRED_FIELDS',
            'Complete the patient’s first name, last name and file number.',
          );
        db.transaction(() => {
          db.prepare(
            "UPDATE examinations SET status='finalised',finalised_at=?,updated_at=?,version=version+1 WHERE id=?",
          ).run(now(), now(), examId);
          revision(examId, e.version + 1, data, 'finalised', user.id);
          audit(user.id, 'finalise', 'examination', examId);
        })();
        return ok(readExam(getExam(user, examId)));
      }
      if (path[2] === 'reopen' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              reason: z.string().min(5).max(500),
              version: z.number().int(),
            })
            .strict(),
        );
        if (
          getExam(user, examId, true).version !== e.version ||
          e.status !== 'finalised' ||
          e.version !== p.version
        )
          fail(
            409,
            'VERSION_CONFLICT',
            'The examination has changed. Reload the page.',
          );
        const reopened = examinationSchema.parse(
          JSON.parse(e.structured_data_json),
        );
        reopened.workflow.confirmedSections = [];
        db.transaction(() => {
          db.prepare(
            "UPDATE examinations SET status='draft',finalised_at=NULL,updated_at=?,version=version+1,structured_data_json=? WHERE id=?",
          ).run(now(), JSON.stringify(reopened), examId);
          revision(
            examId,
            e.version + 1,
            reopened,
            'explicit_revision',
            user.id,
          );
          audit(user.id, 'reopen_for_correction', 'examination', examId);
        })();
        return ok(readExam(getExam(user, examId)));
      }
      if (path[2] === 'revisions' && method === 'GET')
        return ok({
          revisions: db
            .prepare(
              'SELECT * FROM examination_revisions WHERE examination_id=? ORDER BY revision_number DESC',
            )
            .all(examId),
        });
      if (path[2] === 'recordings') {
        if (method === 'GET') return ok({ recordings: recordingList(examId) });
        if (method === 'POST') {
          rateLimit('upload:' + user.id, 10);
          if (
            Number(request.headers.get('content-length')) >
            (getSystemSettings().maxAudioUploadMB + 1) * 1024 * 1024
          )
            fail(413, 'AUDIO_SIZE', 'The file is too large.');
          const form = await request.formData();
          const file = form.get('audio');
          if (!(file instanceof File))
            fail(400, 'AUDIO_REQUIRED', 'No audio file selected.');
          return ok(
            await uploadAudio(user, examId, file, String(form.get('consent'))),
            201,
          );
        }
      }
      if (path[2] === 'english' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              consent: z.enum(['fictional', 'deidentified', 'authorised']),
              version: z.number().int(),
            })
            .strict(),
        );
        return ok(
          await translateExamToEnglish(user, examId, p.consent, p.version),
        );
      }
      if (path[2] === 'extract' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              transcript: z.string().trim().min(1).max(50000),
              consent: z.enum(['fictional', 'deidentified', 'authorised']),
              version: z.number().int(),
            })
            .strict(),
        );
        return ok(
          await extract(user, examId, p.transcript, p.consent, p.version),
        );
      }
      if (path[2] === 'apply-changes' && method === 'POST') {
        const p = await body(
          request,
          z
            .object({
              proposalId: z.uuid(),
              accepted: z.array(z.number().int().nonnegative()).max(100),
              version: z.number().int(),
              assumeUnmentioned: z.boolean().optional(),
            })
            .strict(),
        );
        return ok(
          db.transaction(() => {
            const proposal = db
              .prepare(
                "SELECT * FROM ai_proposals WHERE id=? AND examination_id=? AND status='ready'",
              )
              .get(p.proposalId, examId) as any;
            if (
              !proposal ||
              proposal.base_version !== e.version ||
              p.version !== e.version
            )
              fail(
                409,
                'PROPOSAL_STALE',
                'The proposal is outdated. Process the text again.',
              );
            const parsed = extractionSchema.parse({
              changes: JSON.parse(proposal.changes_json),
              warnings: JSON.parse(proposal.warnings_json),
            });
            if (p.accepted.some((i) => i >= parsed.changes.length))
              fail(400, 'INVALID_CHANGE', 'Invalid selected change.');
            const selectedChanges = [...new Set(p.accepted)].map(
              (i) => parsed.changes[i],
            );
            let data = applyChanges(
              JSON.parse(e.structured_data_json),
              selectedChanges,
            );
            if (p.assumeUnmentioned) {
              if (data.workflow.mode !== 'voice')
                fail(
                  400,
                  'REVIEW_MODE',
                  'Defaults are only available in the guided workflow.',
                );
              data = defaultUnmentioned(data, selectedChanges.map(changePath));
            }
            data.reviewWarnings = [
              ...new Set([...data.reviewWarnings, ...parsed.warnings]),
            ];
            const saved = saveExam(
              user,
              examId,
              data,
              p.version,
              p.assumeUnmentioned ? 'voice-ai' : 'ai',
              true,
            );
            db.prepare(
              "UPDATE ai_proposals SET status='applied' WHERE id=?",
            ).run(p.proposalId);
            return readExam(saved);
          })(),
        );
      }
    }
    if (path[0] === 'recordings' && path.length >= 2) {
      const r = recording(user, path[1], !['GET', 'HEAD'].includes(method));
      if (path[2] === 'transcribe' && method === 'POST')
        return ok(await transcribe(user, r.id));
      if (path.length === 2) {
        if (method === 'GET' || method === 'HEAD') {
          if (method === 'GET') audit(user.id, 'play_audio', 'recording', r.id);
          return await audioResponse(r, request);
        }
        if (method === 'DELETE') {
          await deleteRecording(user, r.id);
          return ok({ success: true });
        }
        if (method === 'PATCH') {
          if (getExam(user, r.examination_id, true).status === 'finalised')
            fail(409, 'FINALISED', 'Reopen the examination before editing.');
          if (r.processing_status === 'transcribing')
            fail(409, 'BUSY', 'Transcription is already in progress.');
          const p = await body(
            request,
            z.object({ transcript: z.string().max(50000) }).strict(),
          );
          db.prepare(
            "UPDATE recordings SET transcript=?,processing_status='transcribed' WHERE id=?",
          ).run(p.transcript, r.id);
          audit(user.id, 'edit_transcript', 'recording', r.id);
          return ok({ success: true });
        }
      }
    }
    if (path[0] === 'admin') {
      requireAdmin(user);
      if (key === 'admin/users' && method === 'GET')
        return ok({
          users: db
            .prepare(
              'SELECT id,first_name,last_name,student_id,email,role,is_active,created_at FROM users ORDER BY created_at DESC LIMIT 500',
            )
            .all(),
        });
      if (path[1] === 'users' && path.length === 3 && method === 'PATCH') {
        const p = await body(
          request,
          z.object({ isActive: z.boolean() }).strict(),
        );
        if (path[2] === user.id)
          fail(
            400,
            'SELF_DEACTIVATION',
            'نمی‌توانید حساب خود را غیرفعال کنید.',
          );
        db.transaction(() => {
          db.prepare(
            "UPDATE users SET is_active=?,updated_at=? WHERE id=? AND role='student'",
          ).run(p.isActive ? 1 : 0, now(), path[2]);
          if (!p.isActive)
            db.prepare('DELETE FROM sessions WHERE user_id=?').run(path[2]);
          audit(
            user.id,
            p.isActive ? 'activate' : 'deactivate',
            'user',
            path[2],
          );
        })();
        return ok({ success: true });
      }
      if (key === 'admin/settings') {
        if (method === 'GET') return ok(publicSettings());
        if (method === 'PATCH') {
          const p = await body(request, updateSettingsSchema);
          return ok(saveSystemSettings(user.id, p));
        }
      }
      if (key === 'admin/usage' && method === 'GET')
        return ok({
          usage: db
            .prepare(
              'SELECT model,processing_type,status,count(*) requests,sum(input_tokens) input_tokens,sum(output_tokens) output_tokens,sum(audio_duration) audio_duration,sum(estimated_cost) estimated_cost FROM ai_processing_logs GROUP BY model,processing_type,status',
            )
            .all(),
          errors: db
            .prepare(
              "SELECT id,model,error_code,created_at FROM ai_processing_logs WHERE status='error' ORDER BY created_at DESC LIMIT 100",
            )
            .all(),
          audit: db
            .prepare(
              'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100',
            )
            .all(),
        });
    }
    fail(404, 'NOT_FOUND', 'Request endpoint not found.');
  } catch (e) {
    if (e instanceof ApiError)
      return json(
        { error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    return json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An internal error occurred. Try again.',
        },
      },
      { status: 500 },
    );
  }
};
export const GET = handler;
export const HEAD = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
