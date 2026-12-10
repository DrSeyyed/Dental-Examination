import { normaliseDigits } from './dates';
import {
  examinationSchema,
  medicalColumns,
  treatmentLabels,
  type TreatmentKey,
  type Examination,
} from '../schemas/examination';

export const needsEnglish = (value: string) =>
  /\p{Script=Arabic}/u.test(normaliseDigits(value));

export type EnglishField = { path: string; original: string };
export type EnglishTranslation = EnglishField & { english: string };

export function englishFieldLabel(path: string) {
  const labels: Record<string, string> = {
    firstName: 'First name',
    lastName: 'Last name',
    fatherName: 'Father’s name',
    occupation: 'Occupation',
    address: 'Address',
    chiefComplaint: 'Chief Complaint',
    historyOfPresentIllness: 'History of Present Illness',
    'medicalHistory.remarks': 'Medical Remarks',
    'mucosalLesions.diagnosis': 'Lesion Diagnosis',
    'mucosalLesions.treatmentPlan': 'Mucosal Treatment Plan',
  };
  const parts = path.split('.');
  if (parts[0] === 'patientInformation') return labels[parts[1]];
  if (labels[path]) return labels[path];
  if (parts[0] === 'medicalHistory')
    return `${medicalColumns.flat().find(([key]) => key === parts[1])?.[1]} — details`;
  if (parts[0] === 'treatmentPlan')
    return `${treatmentLabels[parts[1] as TreatmentKey]} — ${parts[2] === 'procedures' ? `procedure ${Number(parts[3]) + 1} ${parts[4]}` : parts[2]}`;
  if (parts[0] === 'reviewWarnings')
    return `Review warning ${Number(parts[1]) + 1}`;
  return path;
}

/** Enumerate text only: translation cannot change statuses, ages, dates or teeth. */
export function englishFields(exam: Examination, includeIdentifiers = true) {
  const fields: EnglishField[] = [];
  function visit(value: unknown, path: string) {
    if (typeof value === 'string' && needsEnglish(value))
      fields.push({ path, original: value });
    else if (value && typeof value === 'object')
      for (const [key, child] of Object.entries(value))
        visit(child, `${path}.${key}`);
  }
  for (const key of [
    'firstName',
    'lastName',
    'fatherName',
    'occupation',
    'address',
  ] as const)
    if (includeIdentifiers || key === 'occupation')
      visit(exam.patientInformation[key], `patientInformation.${key}`);
  for (const key of [
    'chiefComplaint',
    'historyOfPresentIllness',
    'medicalHistory',
    'mucosalLesions',
    'treatmentPlan',
    'reviewWarnings',
  ] as const)
    visit(exam[key], key);
  return fields;
}

export function applyEnglishTranslations(
  exam: Examination,
  translations: EnglishTranslation[],
) {
  const source = new Map(
    englishFields(exam).map((field) => [field.path, field.original]),
  );
  const result = structuredClone(exam);
  const seen = new Set<string>();
  for (const field of translations) {
    if (
      seen.has(field.path) ||
      source.get(field.path) !== field.original ||
      !field.english.trim() ||
      needsEnglish(field.english)
    )
      throw new Error(
        'The English translation does not match the current form.',
      );
    seen.add(field.path);
    const keys = field.path.split('.');
    let target: any = result;
    for (const key of keys.slice(0, -1)) target = target[key];
    target[keys.at(-1)!] = normaliseDigits(field.english.trim());
  }
  return examinationSchema.parse(result);
}
