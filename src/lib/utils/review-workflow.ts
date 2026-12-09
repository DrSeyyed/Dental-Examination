import {
  examinationSchema,
  medicalKeys,
  treatmentKeys,
  type Examination,
  type ReviewSection,
} from '../schemas/examination';

export function sectionContent(exam: Examination, section: ReviewSection) {
  switch (section) {
    case 'patient':
      return {
        patient: exam.patientInformation,
        examination: exam.examinationInformation,
      };
    case 'clinical':
      return {
        chiefComplaint: exam.chiefComplaint,
        historyOfPresentIllness: exam.historyOfPresentIllness,
        mucosalLesions: exam.mucosalLesions,
      };
    case 'medical':
      return exam.medicalHistory;
    case 'treatment':
      return exam.treatmentPlan;
  }
}

export function fieldValue(exam: Examination, path: string): unknown {
  return path.split('.').reduce((value: any, key) => value?.[key], exam);
}

/** Workflow defaults have their own provenance; they are never fabricated transcript quotes. */
export function defaultUnmentioned(
  original: Examination,
  mentionedPaths: string[],
) {
  const exam = examinationSchema.parse(structuredClone(original));
  const mentioned = new Set(mentionedPaths);
  const assumed = new Set(
    exam.workflow.assumedPaths.filter((path) => !mentioned.has(path)),
  );
  for (const key of medicalKeys) {
    const path = `medicalHistory.${key}`;
    if (
      !mentioned.has(path) &&
      exam.medicalHistory[key].status === 'unknown' &&
      !exam.medicalHistory[key].details
    ) {
      exam.medicalHistory[key].status = 'negative';
      assumed.add(path);
    }
  }
  for (const key of treatmentKeys) {
    const path = `treatmentPlan.${key}`;
    const treatment = exam.treatmentPlan[key];
    if (
      !mentioned.has(path) &&
      treatment.status === 'unknown' &&
      !treatment.procedures.length &&
      !treatment.description &&
      !treatment.consultation &&
      !treatment.notes
    ) {
      treatment.status = 'not_indicated';
      assumed.add(path);
    }
  }
  // Defaults apply to an unmentioned lesion record, never to a dictated lesion with an unspecified plan.
  if (
    !exam.mucosalLesions.diagnosis &&
    !exam.mucosalLesions.treatmentPlan &&
    !mentioned.has('mucosalLesions.diagnosis') &&
    !mentioned.has('mucosalLesions.treatmentPlan')
  ) {
    exam.mucosalLesions = {
      diagnosis: 'No mucosal lesions reported',
      treatmentPlan: 'Not required',
    };
    assumed.add('mucosalLesions.diagnosis');
    assumed.add('mucosalLesions.treatmentPlan');
  }
  exam.workflow.assumedPaths = [...assumed];
  return exam;
}
