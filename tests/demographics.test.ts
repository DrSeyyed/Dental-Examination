import { describe, expect, it } from 'vitest';
import {
  blankExamination,
  examinationSchema,
} from '../src/lib/schemas/examination';
import {
  applyChanges,
  changePath,
  changeSummary,
  demographicWarnings,
  extractionSchema,
  proposedValue,
  type Change,
} from '../src/lib/schemas/ai-extraction';
import { ageInYears, birthDateRange } from '../src/lib/utils/dates';

const evidence = 'اطلاعات بیمار ساختگی برای آزمون';
const details = { evidence, reason: 'Explicitly dictated' };
const birth = (
  calendar: 'jalali' | 'gregorian',
  year: number,
  month: number,
  day: number,
): Change => ({
  kind: 'date',
  path: 'dateOfBirth',
  action: 'replace',
  value: { calendar, year, month, day },
  ...details,
});
const age = (years: number, months: number | null = null): Change => ({
  kind: 'age',
  path: 'reportedAge',
  action: 'replace',
  value: { years, months },
  ...details,
});
const exam = () => {
  const value = blankExamination({
    fullName: 'Fictional Student',
    studentId: '001',
    semester: '8',
  });
  value.examinationInformation = {
    fileNumber: 'TEST-001',
    examinationDate: '2026-12-09',
  };
  return value;
};

describe('dictated patient details and birth information', () => {
  it('extracts patient details while preserving leading zeros, original names and unrelated information', () => {
    const original = exam();
    original.chiefComplaint = 'Unchanged clinical information';
    const changes: Change[] = [
      {
        kind: 'patient',
        path: 'firstName',
        action: 'replace',
        value: 'علی',
        ...details,
      },
      {
        kind: 'patient',
        path: 'lastName',
        action: 'replace',
        value: 'نمونه',
        ...details,
      },
      {
        kind: 'patient',
        path: 'fatherName',
        action: 'replace',
        value: 'حسن',
        ...details,
      },
      {
        kind: 'patient',
        path: 'gender',
        action: 'replace',
        value: 'Male',
        ...details,
      },
      {
        kind: 'patient',
        path: 'maritalStatus',
        action: 'replace',
        value: 'Married',
        ...details,
      },
      {
        kind: 'patient',
        path: 'occupation',
        action: 'replace',
        value: 'Teacher',
        ...details,
      },
      {
        kind: 'patient',
        path: 'address',
        action: 'replace',
        value: 'نشانی ساختگی',
        ...details,
      },
      {
        kind: 'patient',
        path: 'mobileNumber',
        action: 'replace',
        value: '۰۹۰۰ ۰۰۰-۰۰۰۰',
        ...details,
      },
      {
        kind: 'patient',
        path: 'nationalId',
        action: 'replace',
        value: '٠٠١٢٣٤٥٦٧٨',
        ...details,
      },
      {
        kind: 'examination',
        path: 'fileNumber',
        action: 'replace',
        value: '۰۰۰۴۲',
        ...details,
      },
    ];
    const result = applyChanges(
      original,
      extractionSchema.parse({ changes, warnings: [] }).changes,
    );
    expect(result.patientInformation).toMatchObject({
      firstName: 'علی',
      lastName: 'نمونه',
      fatherName: 'حسن',
      gender: 'Male',
      maritalStatus: 'Married',
      occupation: 'Teacher',
      address: 'نشانی ساختگی',
      mobileNumber: '09000000000',
      nationalId: '0012345678',
    });
    expect(result.examinationInformation.fileNumber).toBe('00042');
    expect(result.studentInformation).toEqual(original.studentInformation);
    expect(result.chiefComplaint).toBe(original.chiefComplaint);
    expect(original.patientInformation.firstName).toBeNull();
    expect(changePath(changes[0])).toBe('patientInformation.firstName');
  });

  it.each([
    ['jalali', 1370, 1, 1, '1991-03-21'],
    ['jalali', 1399, 12, 30, '2021-03-20'],
    ['gregorian', 2000, 2, 29, '2000-02-29'],
  ] as const)(
    'converts %s %i/%i/%i to %s on the server',
    (calendar, year, month, day, expected) => {
      const change = birth(calendar, year, month, day);
      expect(
        applyChanges(exam(), [change]).patientInformation.dateOfBirth,
      ).toBe(expected);
      expect(proposedValue(exam(), change)).toBe(expected);
    },
  );

  it.each([
    ['jalali', 1400, 12, 30],
    ['gregorian', 2001, 2, 29],
    ['gregorian', 2026, 2, 30],
    ['gregorian', 2027, 1, 1],
  ] as const)(
    'rejects impossible or future birth dates: %s %i/%i/%i',
    (calendar, year, month, day) => {
      expect(() =>
        applyChanges(exam(), [birth(calendar, year, month, day)]),
      ).toThrow();
    },
  );

  it('stores an age with its reference date without inventing or replacing an exact birthday', () => {
    const original = exam();
    const result = applyChanges(original, [age(30)]);
    expect(result.patientInformation.dateOfBirth).toBeNull();
    expect(result.patientInformation.reportedAge).toEqual({
      years: 30,
      months: null,
      referenceDate: '2026-12-09',
    });
    expect(birthDateRange(result.patientInformation.reportedAge!)).toEqual({
      earliest: '1995-12-10',
      latest: '1996-12-09',
    });
    expect(demographicWarnings(original, [age(30)])).toEqual([]);
    expect(changeSummary(original, age(30))).toBe('30 years');
    expect(proposedValue(original, age(30))).toEqual({
      years: 30,
      months: null,
      referenceDate: '2026-12-09',
    });
    original.patientInformation.dateOfBirth = '1996-05-14';
    expect(
      applyChanges(original, [age(30)]).patientInformation.dateOfBirth,
    ).toBe('1996-05-14');
    expect(demographicWarnings(original, [age(30)])).toEqual([]);
    expect(demographicWarnings(original, [age(20)]).join(' ')).toContain(
      'conflicts',
    );
  });

  it('displays completed years from legacy birthdays at the examination date', () => {
    expect(ageInYears('1996-12-10', '2026-12-09')).toBe(29);
    expect(ageInYears('1996-12-09', '2026-12-09')).toBe(30);
    expect(ageInYears('2026-12-09', '2026-12-09')).toBe(0);
    expect(ageInYears('2026-12-10', '2026-12-09')).toBeNull();
    expect(ageInYears(null, '2026-12-09')).toBeNull();
  });

  it('drops the obsolete age-only birthday warning while keeping actual review concerns', () => {
    const original = exam();
    original.reviewWarnings = [
      'فقط سن گزارش شده است. بازه احتمالی تولد میلادی: 1995-12-10 تا 1996-12-09. تاریخ تولد دقیق نیاز به تأیید دارد.',
      'سن گزارش‌شده با تاریخ تولد موجود سازگار نیست؛ پیش از تأیید بررسی کنید.',
      'Unclear medication name',
    ];
    expect(examinationSchema.parse(original).reviewWarnings).toEqual(
      original.reviewWarnings.slice(1),
    );
  });

  it('supports months and leap/month boundaries and anchors age after any examination-date change', () => {
    expect(
      birthDateRange({ years: 0, months: 0, referenceDate: '2024-03-31' }),
    ).toEqual({ earliest: '2024-03-01', latest: '2024-03-31' });
    expect(
      birthDateRange({ years: 0, months: 6, referenceDate: '2026-01-31' }),
    ).toEqual({ earliest: '2025-07-01', latest: '2025-07-31' });
    const changed = applyChanges(exam(), [
      age(30, 6),
      {
        kind: 'date',
        path: 'examinationDate',
        action: 'replace',
        value: { calendar: 'gregorian', year: 2026, month: 1, day: 31 },
        ...details,
      },
    ]);
    expect(changed.patientInformation.reportedAge?.referenceDate).toBe(
      '2026-01-31',
    );
  });

  it('supports explicit demographic clears, validates enum values and protects student information', () => {
    const original = exam();
    original.patientInformation.firstName = 'Old';
    const cleared = applyChanges(original, [
      {
        kind: 'patient',
        path: 'firstName',
        action: 'clear',
        value: null,
        ...details,
      },
    ]);
    expect(cleared.patientInformation.firstName).toBeNull();
    expect(() =>
      applyChanges(original, [
        {
          kind: 'patient',
          path: 'gender',
          action: 'replace',
          value: 'invented',
          ...details,
        },
      ]),
    ).toThrow();
    expect(
      extractionSchema.safeParse({
        changes: [
          {
            kind: 'patient',
            path: 'studentId',
            action: 'replace',
            value: 'other',
            ...details,
          },
        ],
        warnings: [],
      }).success,
    ).toBe(false);
    expect(() =>
      applyChanges(original, [
        {
          kind: 'date',
          path: 'examinationDate',
          action: 'clear',
          value: null,
          ...details,
        },
      ]),
    ).toThrow();
  });

  it('reads historical records without reported-age data and rejects invalid ages', () => {
    const historical = JSON.parse(JSON.stringify(exam()));
    delete historical.patientInformation.reportedAge;
    expect(
      examinationSchema.parse(historical).patientInformation.reportedAge,
    ).toBeNull();
    expect(
      extractionSchema.safeParse({ changes: [age(131)], warnings: [] }).success,
    ).toBe(false);
    expect(
      extractionSchema.safeParse({ changes: [age(5, 12)], warnings: [] })
        .success,
    ).toBe(false);
  });
});
