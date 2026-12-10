import { describe, expect, it } from 'vitest';
import { sampleExamination } from '../src/lib/sample';
import { normaliseExam } from '../src/lib/schemas/examination';
import {
  applyEnglishTranslations,
  englishFields,
  needsEnglish,
} from '../src/lib/utils/english-examination';

describe('English examination conversion', () => {
  it('finds Persian text in names, addresses and nested clinical fields without selecting numbers or tooth data', () => {
    const exam = sampleExamination();
    exam.patientInformation.firstName = 'علی';
    exam.patientInformation.address = 'تهران، پلاک ۱۲';
    exam.treatmentPlan.endodontic.procedures[0].notes = 'بدون درد';
    expect(englishFields(exam).map((field) => field.path)).toEqual([
      'patientInformation.firstName',
      'patientInformation.address',
      'treatmentPlan.endodontic.procedures.0.notes',
    ]);
    expect(englishFields(exam, false).map((field) => field.path)).toEqual([
      'treatmentPlan.endodontic.procedures.0.notes',
    ]);
  });
  it('updates reviewed text while preserving dates, age, clinical statuses and tooth numbers', () => {
    const exam = sampleExamination();
    exam.patientInformation.firstName = 'علی';
    const result = applyEnglishTranslations(exam, [
      { path: 'patientInformation.firstName', original: 'علی', english: 'Ali' },
    ]);
    expect(result.patientInformation.firstName).toBe('Ali');
    expect(result.patientInformation.dateOfBirth).toBe(
      exam.patientInformation.dateOfBirth,
    );
    expect(result.treatmentPlan).toEqual(exam.treatmentPlan);
    expect(result.medicalHistory).toEqual(exam.medicalHistory);
    expect(exam.patientInformation.firstName).toBe('علی');
  });
  it.each([
    { path: '__proto__.polluted', original: 'علی', english: 'Ali' },
    { path: 'patientInformation.firstName', original: 'رضا', english: 'Ali' },
    { path: 'patientInformation.firstName', original: 'علی', english: 'علی' },
    { path: 'patientInformation.firstName', original: 'علی', english: ' ' },
  ])('rejects invalid or stale field conversion: %j', (field) => {
    const exam = sampleExamination();
    exam.patientInformation.firstName = 'علی';
    expect(() => applyEnglishTranslations(exam, [field])).toThrow();
  });
  it('uses Western digits without treating Persian digits alone as untranslated names', () => {
    const exam = sampleExamination();
    exam.patientInformation.mobileNumber = '۰۹۱۲۳۴۵۶۷۸۹';
    exam.treatmentPlan.endodontic.notes = 'Dose ۵ mg';
    const result = normaliseExam(exam);
    expect(result.patientInformation.mobileNumber).toBe('09123456789');
    expect(result.treatmentPlan.endodontic.notes).toBe('Dose 5 mg');
    expect(needsEnglish('Dose ۵ mg')).toBe(false);
    expect(needsEnglish('علی')).toBe(true);
  });
});
