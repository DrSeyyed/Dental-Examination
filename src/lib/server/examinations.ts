import { db, now, id, audit } from './db';
import { requireUser, type PublicUser } from './auth';
import { fail } from './security';
import { normaliseDigits, toISODate } from '../utils/dates';
import {
  examinationSchema,
  normaliseExam,
  blankExamination,
  reviewSections,
  type ReviewSection,
  type Examination,
} from '#lib/schemas/examination';
import { fieldValue, sectionContent } from '#lib/utils/review-workflow';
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
    fail(404, 'NOT_FOUND', 'Examination not found.');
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
  if (!file) fail(400, 'FILE_REQUIRED', 'Enter the patient file number.');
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
      'The file number or National ID belongs to another patient in your account.',
    );
  const patientId = existingId || matched[0]?.id || id();
  if (matched.length && !existingId)
    fail(
      409,
      'PATIENT_EXISTS',
      'This patient already exists. Find and reuse the existing patient record.',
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
  requestedExamId?: string,
) {
  return db.transaction(() => {
    let exam = data
      ? normaliseExam(examinationSchema.parse(data))
      : blankExamination(snapshot(user));
    exam.studentInformation = snapshot(user);
    exam.workflow = {
      mode: requestedExamId ? 'voice' : 'standard',
      hasExtraction: false,
      confirmedSections: [],
      assumedPaths: [],
    };
    if (patientId) {
      const p = db
        .prepare('SELECT * FROM patients WHERE id=? AND owner_user_id=?')
        .get(patientId, user.id) as any;
      if (!p) fail(404, 'NOT_FOUND', 'Patient not found.');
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
    const examId = requestedExamId || id();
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
export function createVoiceExam(user: PublicUser, draftId: string) {
  return db.transaction(() => {
    const existing = db
      .prepare('SELECT id FROM examinations WHERE id=?')
      .get(draftId);
    if (existing) {
      const row = getExam(user, draftId, true);
      if (readExam(row).data.workflow.mode !== 'voice')
        fail(
          409,
          'DRAFT_CONFLICT',
          'This identifier is already used by another examination.',
        );
      return row;
    }
    const exam = blankExamination(snapshot(user));
    exam.examinationInformation.fileNumber = `D-${now().slice(0, 10).replaceAll('-', '')}-${draftId.slice(0, 8).toUpperCase()}`;
    exam.workflow.mode = 'voice';
    return createExam(user, exam, undefined, draftId);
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
  confirmedSection?: ReviewSection,
  selectedPatientId?: string,
) {
  return db.transaction(() => {
    const old = getExam(user, examId, true);
    if (old.status === 'finalised')
      fail(
        409,
        'FINALISED',
        'Reopen the finalised examination before editing.',
      );
    if (old.version !== version)
      fail(
        409,
        'VERSION_CONFLICT',
        'The examination was changed in another window. Reload the page.',
      );
    const data = normaliseExam(examinationSchema.parse(input));
    const previous = examinationSchema.parse(
      JSON.parse(old.structured_data_json),
    );
    const previousWorkflow = previous.workflow;
    data.workflow =
      source === 'voice-ai'
        ? {
            ...previousWorkflow,
            hasExtraction: true,
            confirmedSections: [],
            assumedPaths: data.workflow.assumedPaths,
          }
        : {
            ...previousWorkflow,
            confirmedSections: previousWorkflow.confirmedSections.filter(
              (section) =>
                JSON.stringify(sectionContent(previous, section)) ===
                JSON.stringify(sectionContent(data, section)),
            ),
            assumedPaths: previousWorkflow.assumedPaths.filter(
              (path) =>
                JSON.stringify(fieldValue(previous, path)) ===
                JSON.stringify(fieldValue(data, path)),
            ),
          };
    if (confirmedSection) {
      if (data.workflow.mode !== 'voice')
        fail(
          400,
          'REVIEW_MODE',
          'This examination does not use the guided workflow.',
        );
      const prerequisites = reviewSections.slice(
        0,
        reviewSections.indexOf(confirmedSection),
      );
      if (
        !prerequisites.every((section) =>
          data.workflow.confirmedSections.includes(section),
        )
      )
        fail(
          400,
          'REVIEW_ORDER',
          'Review and confirm the previous sections first.',
        );
      if (
        confirmedSection === 'patient' &&
        (!data.patientInformation.firstName?.trim() ||
          !data.patientInformation.lastName?.trim())
      )
        fail(
          400,
          'REQUIRED_FIELDS',
          'Complete the patient’s first and last name in this section.',
        );
      data.workflow.confirmedSections = [
        ...new Set([...data.workflow.confirmedSections, confirmedSection]),
      ];
    }
    data.studentInformation = JSON.parse(old.student_information_snapshot);
    let patientId = old.patient_id;
    if (selectedPatientId) {
      if (confirmedSection !== 'patient')
        fail(
          400,
          'PATIENT_SELECTION',
          'Select the existing patient in Patient Details.',
        );
      if (
        !db
          .prepare('SELECT 1 FROM patients WHERE id=? AND owner_user_id=?')
          .get(selectedPatientId, user.id)
      )
        fail(404, 'NOT_FOUND', 'Patient not found.');
      patientId = selectedPatientId;
    }
    // Keep dictated identity in the draft until the patient page is confirmed.
    if (
      data.workflow.mode !== 'voice' ||
      data.workflow.confirmedSections.includes('patient')
    )
      savePatient(user.id, data, patientId);
    const next = version + 1;
    db.prepare(
      'UPDATE examinations SET structured_data_json=?,examination_date=?,version=?,status=?,updated_at=?,patient_id=? WHERE id=?',
    ).run(
      JSON.stringify(data),
      data.examinationInformation.examinationDate,
      next,
      pending ? 'pending_review' : old.status,
      now(),
      patientId,
      examId,
    );
    if (patientId !== old.patient_id) {
      audit(user.id, 'reuse_patient', 'patient', patientId);
      db.prepare(
        "DELETE FROM patients WHERE id=? AND owner_user_id=? AND first_name IS NULL AND last_name IS NULL AND patient_file_number LIKE 'D-%' AND NOT EXISTS (SELECT 1 FROM examinations WHERE patient_id=patients.id)",
      ).run(old.patient_id, user.id);
    }
    revision(examId, next, data, source, user.id);
    audit(
      user.id,
      source === 'ai' || source === 'voice-ai'
        ? 'apply_ai_changes'
        : confirmedSection
          ? `confirm_${confirmedSection}`
          : 'save',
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
