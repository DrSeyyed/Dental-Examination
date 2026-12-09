import { db, now, id, audit } from './db';
import { requireUser, type PublicUser } from './auth';
import { fail } from './security';
import { normaliseDigits, toISODate } from '../utils/dates';
import {
  examinationSchema,
  normaliseExam,
  blankExamination,
  type Examination,
} from '#lib/schemas/examination';
export type ExamRow = {
  id: string;
  patient_id: string;
  student_id: string;
  student_information_snapshot: string;
  examination_date: string;
  status: 'draft' | 'processing' | 'pending_review' | 'finalised';
  structured_data_json: string;
  version: number;
  created_at: string;
  updated_at: string;
  finalised_at: string | null;
};
export function canRead(user: PublicUser, owner: string) {
  return (
    user.id === owner ||
    (user.role === 'admin' &&
      !!db
        .prepare(
          'SELECT 1 FROM clinical_access_grants WHERE owner_user_id=? AND admin_user_id=? AND expires_at>?',
        )
        .get(owner, user.id, now()))
  );
}
export function getExam(
  user: PublicUser | null,
  examId: string,
  write = false,
) {
  const u = requireUser(user);
  const row = db
    .prepare('SELECT * FROM examinations WHERE id=?')
    .get(examId) as ExamRow | undefined;
  if (!row || !(write ? row.student_id === u.id : canRead(u, row.student_id)))
    fail(404, 'NOT_FOUND', 'پرونده یافت نشد.');
  if (row.student_id !== u.id)
    audit(u.id, 'authorised_clinical_read', 'examination', examId);
  return row;
}
export function readExam(row: ExamRow) {
  return {
    ...row,
    data: examinationSchema.parse(JSON.parse(row.structured_data_json)),
    structured_data_json: undefined,
  };
}
export function snapshot(user: PublicUser) {
  return {
    fullName: `${user.english_first_name} ${user.english_last_name}`,
    studentId: user.student_id,
    semester: user.semester,
  };
}
const patientColumns = [
  'first_name',
  'last_name',
  'father_name',
  'date_of_birth',
  'gender',
  'marital_status',
  'occupation',
  'mobile_number',
  'national_id',
  'address',
  'reported_age_json',
];
const patientKeys = [
  'firstName',
  'lastName',
  'fatherName',
  'dateOfBirth',
  'gender',
  'maritalStatus',
  'occupation',
  'mobileNumber',
  'nationalId',
  'address',
  'reportedAge',
] as const;
export function patientData(row: any) {
  return Object.fromEntries(
    patientKeys.map((k, i) => [
      k,
      k === 'reportedAge'
        ? row.reported_age_json
          ? JSON.parse(row.reported_age_json)
          : null
        : row[patientColumns[i]],
    ]),
  ) as Examination['patientInformation'];
}
function savePatient(owner: string, data: Examination, existingId?: string) {
  const file = data.examinationInformation.fileNumber.trim();
  if (!file) fail(400, 'FILE_REQUIRED', 'شماره پرونده را وارد کنید.');
  const p = data.patientInformation;
  const values = patientKeys.map((k) =>
    k === 'reportedAge' ? (p[k] ? JSON.stringify(p[k]) : null) : p[k] || null,
  );
  const matched = db
    .prepare(
      "SELECT * FROM patients WHERE owner_user_id=? AND (patient_file_number=? OR (national_id=? AND national_id<>''))",
    )
    .all(owner, file, p.nationalId) as any[];
  if (
    matched.some((r) => existingId && r.id !== existingId) ||
    new Set(matched.map((r) => r.id)).size > 1
  )
    fail(
      409,
      'PATIENT_CONFLICT',
      'شماره پرونده یا کد ملی متعلق به بیمار دیگری در حساب شما است.',
    );
  const patientId = existingId || matched[0]?.id || id();
  if (matched.length && !existingId)
    fail(
      409,
      'PATIENT_EXISTS',
      'این بیمار قبلاً ثبت شده است. جستجوی بیمار و استفاده از اطلاعات قبلی را انتخاب کنید.',
    );
  const old = db
    .prepare('SELECT * FROM patients WHERE id=? AND owner_user_id=?')
    .get(patientId, owner);
  if (old)
    db.prepare(
      `UPDATE patients SET patient_file_number=?,${patientColumns.map((c) => c + '=?').join(',')},updated_at=? WHERE id=?`,
    ).run(file, ...values, now(), patientId);
  else
    db.prepare(
      `INSERT INTO patients (id,owner_user_id,patient_file_number,${patientColumns.join(',')},created_at,updated_at) VALUES (${Array(
        patientColumns.length + 5,
      )
        .fill('?')
        .join(',')})`,
    ).run(patientId, owner, file, ...values, now(), now());
  return patientId;
}
export function createExam(
  user: PublicUser,
  data?: Examination,
  patientId?: string,
) {
  return db.transaction(() => {
    let exam = data
      ? normaliseExam(examinationSchema.parse(data))
      : blankExamination(snapshot(user));
    exam.studentInformation = snapshot(user);
    if (patientId) {
      const p = db
        .prepare('SELECT * FROM patients WHERE id=? AND owner_user_id=?')
        .get(patientId, user.id) as any;
      if (!p) fail(404, 'NOT_FOUND', 'بیمار یافت نشد.');
      exam = {
        ...exam,
        patientInformation: patientData(p),
        examinationInformation: {
          ...exam.examinationInformation,
          fileNumber: p.patient_file_number,
        },
      };
    }
    const patient = savePatient(user.id, exam, patientId);
    const examId = id();
    db.prepare(
      'INSERT INTO examinations (id,patient_id,student_id,student_information_snapshot,examination_date,structured_data_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    ).run(
      examId,
      patient,
      user.id,
      JSON.stringify(exam.studentInformation),
      exam.examinationInformation.examinationDate,
      JSON.stringify(exam),
      now(),
      now(),
    );
    revision(examId, 1, exam, 'created', user.id);
    audit(user.id, 'create', 'examination', examId);
    return getExam(user, examId);
  })();
}
export function revision(
  examId: string,
  version: number,
  data: Examination,
  source: string,
  userId: string,
) {
  db.prepare('INSERT INTO examination_revisions VALUES (?,?,?,?,?,?,?)').run(
    id(),
    examId,
    version,
    JSON.stringify(data),
    source,
    userId,
    now(),
  );
}
export function saveExam(
  user: PublicUser,
  examId: string,
  input: Examination,
  version: number,
  source = 'manual',
  pending = false,
) {
  return db.transaction(() => {
    const old = getExam(user, examId, true);
    if (old.status === 'finalised')
      fail(
        409,
        'FINALISED',
        'برای اصلاح پرونده نهایی، ابتدا بازنگری را آغاز کنید.',
      );
    if (old.version !== version)
      fail(
        409,
        'VERSION_CONFLICT',
        'پرونده در پنجره دیگری تغییر کرده است. صفحه را تازه کنید.',
      );
    const data = normaliseExam(examinationSchema.parse(input));
    data.studentInformation = JSON.parse(old.student_information_snapshot);
    savePatient(user.id, data, old.patient_id);
    const next = version + 1;
    db.prepare(
      'UPDATE examinations SET structured_data_json=?,examination_date=?,version=?,status=?,updated_at=? WHERE id=?',
    ).run(
      JSON.stringify(data),
      data.examinationInformation.examinationDate,
      next,
      pending ? 'pending_review' : old.status,
      now(),
      examId,
    );
    revision(examId, next, data, source, user.id);
    audit(
      user.id,
      source === 'ai' ? 'apply_ai_changes' : 'save',
      'examination',
      examId,
    );
    return getExam(user, examId);
  })();
}
export function listExams(user: PublicUser, query = '', page = 1) {
  query = normaliseDigits(query);
  if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(query)) {
    try {
      query = toISODate(
        query,
        Number(query.slice(0, 4)) < 1700 ? 'jalali' : 'gregorian',
      );
    } catch {
      /* Search invalid dates literally. */
    }
  }
  const clause =
    "(e.student_id=? OR (?='admin' AND EXISTS(SELECT 1 FROM clinical_access_grants g WHERE g.owner_user_id=e.student_id AND g.admin_user_id=? AND g.expires_at>?))) AND (p.first_name LIKE ? ESCAPE '!'  OR p.last_name LIKE ? ESCAPE '!'  OR p.patient_file_number LIKE ? ESCAPE '!'  OR p.national_id LIKE ? ESCAPE '!'  OR e.examination_date LIKE ? ESCAPE '!' )";
  const term =
    '%' + query.replace(/[!%_]/g, (character) => '!' + character) + '%';
  const args = [
    user.id,
    user.role,
    user.id,
    now(),
    term,
    term,
    term,
    term,
    term,
  ];
  const total = (
    db
      .prepare(
        `SELECT count(*) n FROM examinations e JOIN patients p ON p.id=e.patient_id WHERE ${clause}`,
      )
      .get(...args) as { n: number }
  ).n;
  const rows = db
    .prepare(
      `SELECT e.id,e.status,e.examination_date,e.updated_at,p.first_name,p.last_name,p.patient_file_number FROM examinations e JOIN patients p ON p.id=e.patient_id WHERE ${clause} ORDER BY e.updated_at DESC LIMIT 15 OFFSET ?`,
    )
    .all(...args, (page - 1) * 15) as {
    id: string;
    status: string;
    examination_date: string;
    updated_at: string;
    first_name: string | null;
    last_name: string | null;
    patient_file_number: string;
  }[];
  if (user.role === 'admin')
    audit(user.id, 'list_authorised_clinical', 'examination');
  return { rows, total, page };
}
