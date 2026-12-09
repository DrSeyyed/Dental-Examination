import { describe, expect, it } from 'vitest';
import {
  blankExamination,
  medicalKeys,
  treatmentKeys,
} from '../src/lib/schemas/examination';
import { defaultUnmentioned } from '../src/lib/utils/review-workflow';

describe('defaults for unmentioned dictation', () => {
  it('marks all unmentioned medical/treatment/lesion defaults without inventing identity or source quotations', () => {
    const original = blankExamination();
    const exam = defaultUnmentioned(original, []);
    expect(
      medicalKeys.every(
        (key) => exam.medicalHistory[key].status === 'negative',
      ),
    ).toBe(true);
    expect(
      treatmentKeys.every(
        (key) => exam.treatmentPlan[key].status === 'not_indicated',
      ),
    ).toBe(true);
    expect(exam.mucosalLesions).toEqual({
      diagnosis: 'No mucosal lesions reported',
      treatmentPlan: 'Not required',
    });
    expect(exam.workflow.assumedPaths).toHaveLength(34);
    expect(exam.patientInformation).toEqual(original.patientInformation);
    expect(exam.workflow.confirmedSections).toEqual([]);
    expect(original.medicalHistory.diabetesMellitus.status).toBe('unknown');
  });
  it('preserves positives, existing procedures and explicit unknowns or corrections', () => {
    const original = blankExamination();
    original.medicalHistory.allergies = {
      status: 'positive',
      details: 'Penicillin',
    };
    original.treatmentPlan.endodontic = {
      status: 'indicated',
      procedures: [{ name: 'RCT', teeth: [27], notes: null }],
      description: null,
      notes: null,
      consultation: null,
    };
    const exam = defaultUnmentioned(original, [
      'medicalHistory.diabetesMellitus',
      'treatmentPlan.surgical',
    ]);
    expect(exam.medicalHistory.allergies).toEqual(
      original.medicalHistory.allergies,
    );
    expect(exam.treatmentPlan.endodontic).toEqual(
      original.treatmentPlan.endodontic,
    );
    expect(exam.medicalHistory.diabetesMellitus.status).toBe('unknown');
    expect(exam.treatmentPlan.surgical.status).toBe('unknown');
    expect(exam.workflow.assumedPaths).not.toContain(
      'medicalHistory.allergies',
    );
    expect(exam.workflow.assumedPaths).not.toContain(
      'medicalHistory.diabetesMellitus',
    );
  });
  it('does not assign an unmentioned treatment to a dictated lesion or overwrite existing notes', () => {
    const original = blankExamination();
    original.mucosalLesions.diagnosis = 'Dictated lesion';
    original.medicalHistory.currentMedications.details =
      'Medication name unclear';
    original.treatmentPlan.surgical.notes = 'Consultation pending';
    const exam = defaultUnmentioned(original, ['mucosalLesions.diagnosis']);
    expect(exam.mucosalLesions.treatmentPlan).toBeNull();
    expect(exam.medicalHistory.currentMedications.status).toBe('unknown');
    expect(exam.treatmentPlan.surgical.status).toBe('unknown');
  });
});
