import * as jalaali from 'jalaali-js';
export function normaliseDigits(value: string) {
  return value
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}
export function toISODate(value: string, calendar: 'gregorian' | 'jalali') {
  const parts = normaliseDigits(value).split(/[-/]/).map(Number);
  if (parts.length !== 3) throw new Error('Invalid date');
  let [y, m, d] = parts;
  if (calendar === 'jalali') {
    if (!jalaali.isValidJalaaliDate(y, m, d))
      throw new Error('Invalid Jalali date');
    const g = jalaali.toGregorian(y, m, d);
    y = g.gy;
    m = g.gm;
    d = g.gd;
  }
  const result = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    new Date(result + 'T12:00:00Z').toISOString().slice(0, 10) !== result
  )
    throw new Error('Invalid date');
  return result;
}
export function toJalali(value: string) {
  if (!value) return '';
  const [y, m, d] = value.split('-').map(Number);
  const j = jalaali.toJalaali(y, m, d);
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`;
}

export type ReportedAge = {
  years: number;
  months: number | null;
  referenceDate: string;
};

/** Display completed years for older records that only store a birth date. */
export function ageInYears(birthDate: string | null, referenceDate: string) {
  if (!birthDate || birthDate > referenceDate) return null;
  const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
  const [year, month, day] = referenceDate.split('-').map(Number);
  return (
    year -
    birthYear -
    Number(month < birthMonth || (month === birthMonth && day < birthDay))
  );
}

/** Possible birthdays for a completed age; never manufactures an exact birthday. */
export function birthDateRange(age: ReportedAge) {
  const reference = toISODate(age.referenceDate, 'gregorian');
  const [year, month, day] = reference.split('-').map(Number);
  function subtractMonths(count: number) {
    const result = new Date(Date.UTC(year, month - 1 - count, 1, 12));
    const lastDay = new Date(
      Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0, 12),
    ).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
    return result;
  }
  const months = age.years * 12 + (age.months ?? 0);
  const earliest = subtractMonths(months + (age.months === null ? 12 : 1));
  earliest.setUTCDate(earliest.getUTCDate() + 1);
  return {
    earliest: earliest.toISOString().slice(0, 10),
    latest: subtractMonths(months).toISOString().slice(0, 10),
  };
}
