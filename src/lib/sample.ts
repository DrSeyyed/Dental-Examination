import { blankExamination } from './schemas/examination';
export function sampleExamination() {
  const e = blankExamination({
    fullName: 'Sara Example',
    studentId: 'DEMO-24001',
    semester: '8',
  });
  e.examinationInformation = {
    fileNumber: 'FICTIONAL-001',
    examinationDate: '2026-12-09',
  };
  e.patientInformation = {
    ...e.patientInformation,
    firstName: 'بیمار',
    lastName: 'نمونه ساختگی',
    fatherName: null,
    dateOfBirth: '1972-05-14',
    gender: 'Female',
    maritalStatus: 'Married',
    occupation: 'Teacher',
    mobileNumber: null,
    nationalId: null,
    address: null,
  };
  e.chiefComplaint = 'Pain in the upper left second molar.';
  e.historyOfPresentIllness =
    'The patient reports pain associated with tooth 27. Further details were not provided.';
  e.medicalHistory.hypertension = { status: 'positive', details: null };
  e.medicalHistory.currentMedications = {
    status: 'positive',
    details: 'Losartan (dose not stated)',
  };
  e.medicalHistory.diabetesMellitus.status = 'negative';
  e.medicalHistory.allergies.status = 'negative';
  e.medicalHistory.remarks =
    'Fictional teaching sample. Unmentioned conditions remain unknown.';
  const procedure = (name: string, teeth: number[]) => ({
    name,
    teeth,
    notes: null,
  });
  e.treatmentPlan.periodontal = {
    status: 'indicated',
    procedures: [procedure('Scaling and root planing', [])],
    description: null,
    consultation: null,
    notes: null,
  };
  e.treatmentPlan.endodontic = {
    status: 'indicated',
    procedures: [procedure('Root canal treatment', [27, 36, 37])],
    description: null,
    consultation: null,
    notes: null,
  };
  e.treatmentPlan.surgical = {
    status: 'indicated',
    procedures: [procedure('Extraction', [22, 38, 48])],
    description: null,
    consultation: null,
    notes: null,
  };
  e.treatmentPlan.restorative = {
    status: 'indicated',
    procedures: [procedure('Restoration', [24, 25, 35])],
    description: null,
    consultation: null,
    notes: null,
  };
  e.treatmentPlan.removableProsthodontic = {
    status: 'indicated',
    procedures: [procedure('Removable partial denture', [])],
    description: null,
    consultation: null,
    notes: null,
  };
  return e;
}
