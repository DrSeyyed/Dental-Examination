import { describe, it, expect } from 'vitest';
import {
  applyChanges,
  extractionSchema,
  type Change,
} from '../src/lib/schemas/ai-extraction';
import { sampleExamination } from '../src/lib/sample';
const treatment = (teeth: number[]) => ({
  status: 'indicated' as const,
  procedures: [{ name: 'Restoration', teeth, notes: null }],
  description: null,
  consultation: null,
  notes: null,
});
describe('supplementary clinical changes', () => {
  it('adds tooth 16 and penicillin allergy while preserving unrelated information', () => {
    const e = sampleExamination();
    const changes: Change[] = [
      {
        kind: 'treatment',
        path: 'restorative',
        action: 'add',
        value: treatment([16]),
        evidence: 'دندان شش بالا راست هم باید ترمیم شود',
        reason: '',
      },
      {
        kind: 'medical',
        path: 'allergies',
        action: 'replace',
        value: { status: 'positive', details: 'Penicillin' },
        evidence: 'بیمار سابقه حساسیت به پنی‌سیلین دارد',
        reason: '',
      },
    ];
    const next = applyChanges(e, changes);
    expect(next.treatmentPlan.restorative.procedures[0].teeth).toEqual([
      24, 25, 35, 16,
    ]);
    expect(next.medicalHistory.allergies).toEqual({
      status: 'positive',
      details: 'Penicillin',
    });
    expect(next.treatmentPlan.endodontic).toEqual(e.treatmentPlan.endodontic);
    expect(e.medicalHistory.allergies.status).toBe('negative');
  });
  it('honours explicit replace, remove and clear without changing unmentioned fields', () => {
    const e = sampleExamination();
    const next = applyChanges(e, [
      {
        kind: 'treatment',
        path: 'endodontic',
        action: 'replace',
        value: {
          ...treatment([17]),
          procedures: [
            { name: 'Root canal treatment', teeth: [17], notes: null },
          ],
        },
        evidence: 'هفت بالا راست، نه چپ',
        reason: '',
      },
      {
        kind: 'treatment',
        path: 'surgical',
        action: 'remove',
        value: {
          ...treatment([48]),
          procedures: [{ name: 'Extraction', teeth: [48], notes: null }],
        },
        evidence: 'حذف ۴۸',
        reason: '',
      },
      {
        kind: 'text',
        path: 'historyOfPresentIllness',
        action: 'clear',
        value: null,
        evidence: 'شرح حال پاک شود',
        reason: '',
      },
    ]);
    expect(next.treatmentPlan.endodontic.procedures[0].teeth).toEqual([17]);
    expect(next.treatmentPlan.surgical.procedures[0].teeth).toEqual([22, 38]);
    expect(next.historyOfPresentIllness).toBeNull();
    expect(next.chiefComplaint).toBe(e.chiefComplaint);
  });
  it('keeps absent conditions unknown and distinguishes negative from clear', () => {
    const e = sampleExamination();
    const next = applyChanges(e, [
      {
        kind: 'medical',
        path: 'diabetesMellitus',
        action: 'clear',
        value: null,
        evidence: 'نامشخص',
        reason: '',
      },
    ]);
    expect(next.medicalHistory.diabetesMellitus.status).toBe('unknown');
    expect(next.medicalHistory.asthma.status).toBe('unknown');
  });
  it('rejects identity modifications and invalid structured responses', () => {
    expect(
      extractionSchema.safeParse({
        changes: [
          {
            kind: 'text',
            path: 'patientInformation.firstName',
            action: 'replace',
            value: 'Invented',
            evidence: 'x',
            reason: '',
          },
        ],
        warnings: [],
      }).success,
    ).toBe(false);
    expect(
      extractionSchema.safeParse({ changes: [], warnings: [], confidence: 99 })
        .success,
    ).toBe(false);
  });
});
