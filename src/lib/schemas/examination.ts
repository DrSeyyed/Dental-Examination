import { z } from 'zod';
import { allTeeth } from '../utils/dental-numbering';
import { normaliseDigits } from '../utils/dates';
export const text = z.string().max(10000).nullable();
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    'Invalid date',
  );
export const medicalColumns = [
  [
    ['rheumaticHeartDisease', 'Rheumatic fever / Rheumatic heart disease'],
    ['renalFailure', 'Renal failure'],
    ['pregnancy', 'Pregnancy'],
    ['gastrointestinalDisorders', 'Gastrointestinal disorders'],
    ['currentMedications', 'Current medications'],
    ['bloodTransfusion', 'History of blood transfusion'],
    ['hospitalisation', 'History of hospitalisation'],
    ['familyHistory', 'Family medical history'],
    ['otherConditions', 'Other conditions'],
  ],
  [
    ['bacterialEndocarditis', 'Bacterial endocarditis'],
    ['diabetesMellitus', 'Diabetes mellitus'],
    ['hypertension', 'Hypertension'],
    ['allergies', 'Allergies'],
    ['epilepsy', 'Epilepsy'],
    ['substanceAddiction', 'Substance addiction'],
    ['hepatitis', 'Hepatitis'],
    ['thyroidDisorders', 'Thyroid disorders'],
  ],
  [
    ['coronaryArteryDisease', 'Coronary artery disease'],
    ['haematologicalDisorders', 'Haematological and bleeding disorders'],
    ['chemotherapy', 'Chemotherapy'],
    ['asthma', 'Asthma'],
    ['neurologicalPsychiatric', 'Neurological or psychiatric disorders'],
    ['congenitalCardiovascular', 'Congenital cardiovascular disease'],
    ['infectiousDiseases', 'Infectious diseases, including STIs'],
    ['radiotherapy', 'Radiotherapy'],
  ],
] as const;
export const medicalKeys = medicalColumns.flat().map((x) => x[0]);
export const medicalItem = z
  .object({
    status: z.enum(['positive', 'negative', 'unknown']),
    details: text,
  })
  .strict();
export const medicalSchema = z
  .object(
    Object.fromEntries(medicalKeys.map((k) => [k, medicalItem])) as Record<
      (typeof medicalKeys)[number],
      typeof medicalItem
    >,
  )
  .extend({ remarks: text })
  .strict();
export const treatmentLabels = {
  periodontal: 'Periodontal Treatment',
  surgical: 'Surgical Treatment',
  endodontic: 'Endodontic Treatment',
  restorative: 'Restorative Treatment',
  fixedProsthodontic: 'Fixed Prosthodontic Treatment',
  removableProsthodontic: 'Removable Prosthodontic Treatment',
  orthodontic: 'Orthodontic Treatment',
} as const;
export type TreatmentKey = keyof typeof treatmentLabels;
export const treatmentKeys = Object.keys(treatmentLabels) as TreatmentKey[];
export const printOrder: TreatmentKey[] = [
  'periodontal',
  'endodontic',
  'surgical',
  'fixedProsthodontic',
  'restorative',
  'orthodontic',
  'removableProsthodontic',
];
export const toothSchema = z.union(
  allTeeth.map((n) => z.literal(n)) as [
    z.ZodLiteral<number>,
    z.ZodLiteral<number>,
    ...z.ZodLiteral<number>[],
  ],
);
export const procedureSchema = z
  .object({
    name: z.string().min(1).max(500),
    teeth: z.array(toothSchema).max(52),
    notes: text,
  })
  .strict();
export const treatmentSchema = z
  .object({
    status: z.enum(['indicated', 'not_indicated', 'unknown']),
    procedures: z.array(procedureSchema).max(40),
    description: text,
    consultation: text,
    notes: text,
  })
  .strict();
export const treatmentPlanSchema = z
  .object(
    Object.fromEntries(
      treatmentKeys.map((k) => [k, treatmentSchema]),
    ) as Record<TreatmentKey, typeof treatmentSchema>,
  )
  .strict();
export const reportedAgeSchema = z
  .object({
    years: z.number().int().min(0).max(130),
    months: z.number().int().min(0).max(11).nullable(),
    referenceDate: date,
  })
  .strict();
export const patientSchema = z
  .object({
    firstName: text,
    lastName: text,
    fatherName: text,
    dateOfBirth: date.nullable(),
    reportedAge: reportedAgeSchema.nullable().default(null),
    gender: z.enum(['Male', 'Female']).nullable(),
    maritalStatus: z.enum(['Single', 'Married']).nullable(),
    occupation: text,
    mobileNumber: z.string().max(30).nullable(),
    nationalId: z.string().max(30).nullable(),
    address: text,
  })
  .strict();
export const clinicalSchema = z
  .object({
    chiefComplaint: text,
    historyOfPresentIllness: text,
    medicalHistory: medicalSchema,
    mucosalLesions: z.object({ diagnosis: text, treatmentPlan: text }).strict(),
    treatmentPlan: treatmentPlanSchema,
    reviewWarnings: z
      .array(z.string().max(1000))
      .max(100)
      .transform((warnings) =>
        // Older extractions requested a birthday even though age alone is sufficient.
        warnings.filter(
          (warning) =>
            !/^فقط سن گزارش شده است\. بازه احتمالی تولد میلادی: \d{4}-\d{2}-\d{2} تا \d{4}-\d{2}-\d{2}\. تاریخ تولد دقیق نیاز به تأیید دارد\.$/.test(
              warning,
            ),
        ),
      ),
  })
  .strict();
export const reviewSections = [
  'patient',
  'clinical',
  'medical',
  'treatment',
] as const;
export type ReviewSection = (typeof reviewSections)[number];
export const workflowSchema = z
  .object({
    mode: z.enum(['standard', 'voice']),
    hasExtraction: z.boolean(),
    confirmedSections: z.array(z.enum(reviewSections)).max(4),
    assumedPaths: z.array(z.string().max(120)).max(40),
  })
  .strict();
export const examinationSchema = clinicalSchema
  .extend({
    studentInformation: z
      .object({
        fullName: z.string(),
        studentId: z.string(),
        semester: z.string(),
      })
      .strict(),
    examinationInformation: z
      .object({ fileNumber: z.string().max(100), examinationDate: date })
      .strict(),
    patientInformation: patientSchema,
    workflow: workflowSchema.default({
      mode: 'standard',
      hasExtraction: false,
      confirmedSections: [],
      assumedPaths: [],
    }),
  })
  .strict();
export type Examination = z.infer<typeof examinationSchema>;
export type Clinical = z.infer<typeof clinicalSchema>;
export function blankExamination(
  student = { fullName: '', studentId: '', semester: '' },
): Examination {
  return {
    studentInformation: student,
    workflow: {
      mode: 'standard',
      hasExtraction: false,
      confirmedSections: [],
      assumedPaths: [],
    },
    examinationInformation: {
      fileNumber: '',
      examinationDate: new Date().toISOString().slice(0, 10),
    },
    patientInformation: {
      firstName: null,
      lastName: null,
      fatherName: null,
      dateOfBirth: null,
      reportedAge: null,
      gender: null,
      maritalStatus: null,
      occupation: null,
      mobileNumber: null,
      nationalId: null,
      address: null,
    },
    chiefComplaint: null,
    historyOfPresentIllness: null,
    medicalHistory: {
      ...Object.fromEntries(
        medicalKeys.map((k) => [k, { status: 'unknown', details: null }]),
      ),
      remarks: null,
    } as Clinical['medicalHistory'],
    mucosalLesions: { diagnosis: null, treatmentPlan: null },
    treatmentPlan: Object.fromEntries(
      treatmentKeys.map((k) => [
        k,
        {
          status: 'unknown',
          procedures: [],
          description: null,
          consultation: null,
          notes: null,
        },
      ]),
    ) as unknown as Clinical['treatmentPlan'],
    reviewWarnings: [],
  };
}
export function normaliseExam(data: Examination) {
  function digits(value: any): any {
    if (typeof value === 'string') return normaliseDigits(value);
    if (Array.isArray(value)) return value.map(digits);
    if (value && typeof value === 'object')
      for (const key of Object.keys(value)) value[key] = digits(value[key]);
    return value;
  }
  digits(data);
  for (const key of treatmentKeys)
    for (const p of data.treatmentPlan[key].procedures)
      p.teeth = [...new Set(p.teeth)];
  return data;
}
