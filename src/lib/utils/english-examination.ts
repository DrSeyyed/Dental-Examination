import { normaliseDigits } from './dates';
import { examinationSchema, type Examination } from '../schemas/examination';

export const needsEnglish = (value: string) =>
  /\p{Script=Arabic}/u.test(normaliseDigits(value));

export type EnglishField = { path: string; original: string };
export type EnglishTranslation = EnglishField & { english: string };

export function englishFieldLabel(path: string) {
  const labels: Record<string, string> = {
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    fatherName: 'نام پدر',
    occupation: 'شغل',
    address: 'نشانی',
  };
  const parts = path.split('.');
  if (parts[0] === 'patientInformation') return labels[parts[1]];
  return path;
}

/** Only patient details are converted; clinical text and review messages are untouched. */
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
        'پیشنهاد انگلیسی با مشخصات فعلی بیمار مطابقت ندارد؛ دوباره تبدیل کنید.',
      );
    seen.add(field.path);
    const keys = field.path.split('.');
    let target: any = result;
    for (const key of keys.slice(0, -1)) target = target[key];
    target[keys.at(-1)!] = normaliseDigits(field.english.trim());
  }
  return examinationSchema.parse(result);
}
