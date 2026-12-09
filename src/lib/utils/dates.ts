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
