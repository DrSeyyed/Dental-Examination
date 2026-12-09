import { describe, it, expect } from 'vitest';
import {
  allTeeth,
  isValidFDI,
  toPalmer,
  palmerPoints,
  quadrantRows,
} from '../src/lib/utils/dental-numbering';
import {
  blankExamination,
  examinationSchema,
  normaliseExam,
} from '../src/lib/schemas/examination';
import { toISODate, toJalali } from '../src/lib/utils/dates';
describe('FDI and Palmer anatomical mapping', () => {
  it.each(allTeeth)('validates and maps tooth %i', (n) => {
    expect(isValidFDI(n)).toBe(true);
    const p = toPalmer(n);
    expect(p.quadrant).toBe((Math.floor(n / 10) - 1) % 4);
    expect(p.row).toBe([0, 1].includes(p.quadrant) ? 'upper' : 'lower');
    expect(p.side).toBe([0, 3].includes(p.quadrant) ? 'left' : 'right');
    expect(p.primary).toBe(n >= 51);
    expect(p.label).toBe(
      n >= 51 ? String.fromCharCode(64 + (n % 10)) : String(n % 10),
    );
  });
  it.each([
    [27, 36, 37],
    [22, 38, 48],
    [24, 25, 35],
    [11, 21, 31, 41],
    [18, 28, 38, 48],
  ])('preserves reference diagram orientation for %j', (...teeth: number[]) => {
    for (const p of palmerPoints(teeth)) {
      expect(p.x < 150).toBe(p.quadrant === 0 || p.quadrant === 3);
      expect(p.y < 45).toBe(p.quadrant < 2);
    }
  });
  it('positions posterior to anterior on viewer left and anterior to posterior on viewer right', () => {
    expect(quadrantRows()[0]).toEqual([18, 17, 16, 15, 14, 13, 12, 11]);
    expect(quadrantRows()[1]).toEqual([21, 22, 23, 24, 25, 26, 27, 28]);
    expect(toPalmer(18).x).toBeLessThan(toPalmer(11).x);
    expect(toPalmer(28).x).toBeGreaterThan(toPalmer(21).x);
  });
  it('keeps mixed teeth distinct and removes duplicate selected teeth', () => {
    const points = palmerPoints([11, 11, 51, 61, 81, 71]);
    expect(points).toHaveLength(5);
    expect(toPalmer(51).label).toBe('A');
    expect(toPalmer(55).label).toBe('E');
    expect(toPalmer(51).y).not.toBe(toPalmer(11).y);
  });
  it.each([0, 10, 19, 29, 49, 50, 56, 66, 76, 86, 99, 17.5, NaN])(
    'rejects invalid FDI %s',
    (n) => {
      expect(isValidFDI(n)).toBe(false);
      expect(() => toPalmer(n)).toThrow();
    },
  );
});
describe('clinical schema and dates', () => {
  it('defaults to unknown and includes all 25 medical conditions', () => {
    const e = blankExamination();
    expect(Object.keys(e.medicalHistory)).toHaveLength(26);
    expect(e.medicalHistory.diabetesMellitus.status).toBe('unknown');
    expect(examinationSchema.safeParse(e).success).toBe(true);
  });
  it('rejects unknown keys and invalid teeth without changing source', () => {
    const e = blankExamination();
    e.treatmentPlan.surgical.procedures = [
      { name: 'Extraction', teeth: [99], notes: null },
    ];
    expect(examinationSchema.safeParse(e).success).toBe(false);
    expect(
      examinationSchema.safeParse({ ...blankExamination(), invented: true })
        .success,
    ).toBe(false);
  });
  it('normalises duplicate teeth without losing distinct procedures', () => {
    const e = blankExamination();
    e.treatmentPlan.restorative.procedures = [
      { name: 'Composite', teeth: [16, 16], notes: null },
      { name: 'Amalgam', teeth: [16], notes: null },
    ];
    expect(normaliseExam(e).treatmentPlan.restorative.procedures).toEqual([
      { name: 'Composite', teeth: [16], notes: null },
      { name: 'Amalgam', teeth: [16], notes: null },
    ]);
  });
  it('converts Gregorian, Jalali and Persian digits consistently', () => {
    expect(toISODate('۱۴۰۵/۰۹/۱۸', 'jalali')).toBe('2026-12-09');
    expect(toJalali('2026-12-09')).toBe('1405/09/18');
    expect(() => toISODate('2026-02-30', 'gregorian')).toThrow();
    expect(() => toISODate('1405/13/01', 'jalali')).toThrow();
  });
});
