import { z } from 'zod';
import { birthDateRange, normaliseDigits, toISODate } from '../utils/dates';
import {
  medicalItem,
  medicalKeys,
  treatmentKeys,
  treatmentSchema,
  text,
  examinationSchema,
  type Examination,
} from './examination';
export const textPaths = [
  'chiefComplaint',
  'historyOfPresentIllness',
  'medicalHistory.remarks',
  'mucosalLesions.diagnosis',
  'mucosalLesions.treatmentPlan',
] as const;
export const patientPaths = [
  'firstName',
  'lastName',
  'fatherName',
  'gender',
  'maritalStatus',
  'occupation',
  'mobileNumber',
  'nationalId',
  'address',
] as const;
const shared = {
  evidence: z.string().min(1).max(2000),
  reason: z.string().max(1000),
};
export const changeSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('patient'),
      path: z.enum(patientPaths),
      action: z.enum(['replace', 'clear']),
      value: text,
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('date'),
      path: z.enum(['dateOfBirth', 'examinationDate']),
      action: z.enum(['replace', 'clear']),
      value: z
        .object({
          calendar: z.enum(['gregorian', 'jalali']),
          year: z.number().int().min(1).max(9999),
          month: z.number().int().min(1).max(12),
          day: z.number().int().min(1).max(31),
        })
        .strict()
        .nullable(),
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('age'),
      path: z.literal('reportedAge'),
      action: z.enum(['replace', 'clear']),
      value: z
        .object({
          years: z.number().int().min(0).max(130),
          months: z.number().int().min(0).max(11).nullable(),
        })
        .strict()
        .nullable(),
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('examination'),
      path: z.literal('fileNumber'),
      action: z.literal('replace'),
      value: z.string().trim().min(1).max(100),
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('text'),
      path: z.enum(textPaths),
      action: z.enum(['add', 'replace', 'clear']),
      value: text,
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('medical'),
      path: z.enum(medicalKeys),
      action: z.enum(['replace', 'clear']),
      value: medicalItem.nullable(),
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('treatment'),
      path: z.enum(
        treatmentKeys as [
          (typeof treatmentKeys)[number],
          ...(typeof treatmentKeys)[number][],
        ],
      ),
      action: z.enum(['add', 'replace', 'remove', 'clear']),
      value: treatmentSchema.nullable(),
      ...shared,
    })
    .strict(),
]);
export const extractionSchema = z
  .object({
    changes: z.array(changeSchema).max(100),
    warnings: z.array(z.string().max(1000)).max(100),
  })
  .strict();
export type Change = z.infer<typeof changeSchema>;
export function changePath(change: Change) {
  return change.kind === 'patient' || change.kind === 'age'
    ? `patientInformation.${change.path}`
    : change.kind === 'date'
      ? change.path === 'dateOfBirth'
        ? 'patientInformation.dateOfBirth'
        : 'examinationInformation.examinationDate'
      : change.kind === 'examination'
        ? `examinationInformation.${change.path}`
        : change.kind === 'medical'
          ? `medicalHistory.${change.path}`
          : change.kind === 'treatment'
            ? `treatmentPlan.${change.path}`
            : change.path;
}
export function currentValue(exam: Examination, change: Change): unknown {
  return changePath(change)
    .split('.')
    .reduce((v: any, k) => v?.[k], exam);
}
export function applyChanges(original: Examination, changes: Change[]) {
  const data = structuredClone(examinationSchema.parse(original));
  for (const c of changes) {
    if (c.kind === 'patient') {
      let value = c.action === 'clear' ? null : c.value;
      if (value && ['mobileNumber', 'nationalId'].includes(c.path))
        value = normaliseDigits(value).replace(/[\s()-]/g, '');
      Object.assign(data.patientInformation, { [c.path]: value });
    }
    if (c.kind === 'examination')
      data.examinationInformation.fileNumber = normaliseDigits(c.value).trim();
    if (c.kind === 'date') {
      if (c.action === 'replace' && !c.value)
        throw new Error('A replacement date requires a value');
      const value =
        c.action === 'clear'
          ? null
          : toISODate(
              `${c.value!.year}/${c.value!.month}/${c.value!.day}`,
              c.value!.calendar,
            );
      if (c.path === 'dateOfBirth') data.patientInformation.dateOfBirth = value;
      else {
        if (!value) throw new Error('Examination date cannot be cleared');
        data.examinationInformation.examinationDate = value;
      }
    }
    if (c.kind === 'text') {
      const keys = c.path.split('.');
      const target = keys.length === 1 ? data : (data as any)[keys[0]];
      const key = keys.at(-1)!;
      target[key] =
        c.action === 'clear'
          ? null
          : c.action === 'add' && target[key]
            ? `${target[key]}\n${c.value || ''}`
            : c.value;
    }
    if (c.kind === 'medical')
      data.medicalHistory[c.path] =
        c.action === 'clear'
          ? { status: 'unknown', details: null }
          : medicalItem.parse(c.value);
    if (c.kind === 'treatment') {
      const previous = data.treatmentPlan[c.path];
      if (c.action === 'clear')
        data.treatmentPlan[c.path] = {
          status: 'unknown',
          procedures: [],
          description: null,
          consultation: null,
          notes: null,
        };
      else if (c.action === 'replace')
        data.treatmentPlan[c.path] = treatmentSchema.parse(c.value);
      else if (c.action === 'remove') {
        for (const p of c.value?.procedures || []) {
          previous.procedures = previous.procedures.flatMap((old) => {
            if (old.name.toLowerCase() !== p.name.toLowerCase()) return [old];
            if (!p.teeth.length) return [];
            const teeth = old.teeth.filter((t) => !p.teeth.includes(t));
            return teeth.length ? [{ ...old, teeth }] : [];
          });
        }
      } else {
        const extra = treatmentSchema.parse(c.value);
        for (const p of extra.procedures) {
          const existing = previous.procedures.find(
            (x) =>
              x.name.toLowerCase() === p.name.toLowerCase() &&
              x.notes === p.notes,
          );
          if (existing)
            existing.teeth = [...new Set([...existing.teeth, ...p.teeth])];
          else previous.procedures.push(p);
        }
        if (extra.status !== 'unknown') previous.status = extra.status;
        for (const k of ['description', 'consultation', 'notes'] as const)
          if (extra[k])
            previous[k] = [previous[k], extra[k]].filter(Boolean).join('\n');
      }
    }
  }
  // An age refers to the examination date, including a date accepted in this batch.
  for (const c of changes.filter((c) => c.kind === 'age')) {
    if (c.action === 'replace' && !c.value)
      throw new Error('A replacement age requires a value');
    data.patientInformation.reportedAge =
      c.action === 'clear'
        ? null
        : {
            ...c.value!,
            referenceDate: data.examinationInformation.examinationDate,
          };
  }
  if (
    data.patientInformation.dateOfBirth &&
    data.patientInformation.dateOfBirth >
      data.examinationInformation.examinationDate
  )
    throw new Error('Birth date cannot be after the examination date');
  return examinationSchema.parse(data);
}

export function proposedValue(exam: Examination, change: Change): unknown {
  if (change.kind === 'age' && change.action !== 'clear' && change.value) {
    const age = {
      ...change.value,
      referenceDate: exam.examinationInformation.examinationDate,
    };
    return { ...age, possibleGregorianBirthDates: birthDateRange(age) };
  }
  if (change.kind === 'date' && change.action !== 'clear' && change.value)
    return toISODate(
      `${change.value.year}/${change.value.month}/${change.value.day}`,
      change.value.calendar,
    );
  if (change.kind === 'examination')
    return normaliseDigits(change.value).trim();
  if (change.action === 'clear') return null;
  if (
    change.kind === 'patient' &&
    change.value &&
    ['mobileNumber', 'nationalId'].includes(change.path)
  )
    return normaliseDigits(change.value).replace(/[\s()-]/g, '');
  return change.value;
}

export function changeLabel(change: Change) {
  const labels: Record<string, string> = {
    'patientInformation.firstName': 'نام بیمار',
    'patientInformation.lastName': 'نام خانوادگی بیمار',
    'patientInformation.fatherName': 'نام پدر',
    'patientInformation.gender': 'جنسیت',
    'patientInformation.maritalStatus': 'وضعیت تأهل',
    'patientInformation.occupation': 'شغل',
    'patientInformation.mobileNumber': 'شماره همراه',
    'patientInformation.nationalId': 'کد ملی',
    'patientInformation.address': 'نشانی',
    'patientInformation.dateOfBirth': 'تاریخ تولد',
    'patientInformation.reportedAge': 'سن گزارش‌شده',
    'examinationInformation.fileNumber': 'شماره پرونده',
    'examinationInformation.examinationDate': 'تاریخ معاینه',
  };
  return labels[changePath(change)] || changePath(change);
}

export function changeSummary(exam: Examination, change: Change) {
  if (change.kind === 'age' && change.action !== 'clear' && change.value) {
    const age = {
      ...change.value,
      referenceDate: exam.examinationInformation.examinationDate,
    };
    const range = birthDateRange(age);
    return `${age.years} سال${age.months === null ? '' : ` و ${age.months} ماه`} در ${age.referenceDate}؛ بازه احتمالی تولد میلادی: ${range.earliest} تا ${range.latest}؛ تاریخ تولد دقیق از سن تعیین نمی‌شود.`;
  }
  const value = proposedValue(exam, change);
  if (value === null) return 'پاک کردن مقدار';
  const labels: Record<string, string> = {
    Male: 'مرد',
    Female: 'زن',
    Single: 'مجرد',
    Married: 'متأهل',
  };
  return change.kind === 'date'
    ? `تاریخ میلادی: ${value}`
    : labels[String(value)] || String(value);
}

export function identifierChange(change: Change) {
  return (
    change.kind === 'examination' ||
    (change.kind === 'patient' &&
      [
        'firstName',
        'lastName',
        'fatherName',
        'mobileNumber',
        'nationalId',
        'address',
      ].includes(change.path))
  );
}

export function demographicWarnings(exam: Examination, changes: Change[]) {
  const data = applyChanges(exam, changes);
  const age = data.patientInformation.reportedAge;
  if (!age || !changes.some((c) => c.kind === 'age' || c.kind === 'date'))
    return [];
  const range = birthDateRange(age);
  const birth = data.patientInformation.dateOfBirth;
  if (birth && (birth < range.earliest || birth > range.latest))
    return [
      'سن گزارش‌شده با تاریخ تولد موجود سازگار نیست؛ پیش از تأیید بررسی کنید.',
    ];
  if (!birth)
    return [
      `فقط سن گزارش شده است. بازه احتمالی تولد میلادی: ${range.earliest} تا ${range.latest}. تاریخ تولد دقیق نیاز به تأیید دارد.`,
    ];
  return [];
}
