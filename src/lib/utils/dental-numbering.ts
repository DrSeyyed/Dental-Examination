export const permanentTeeth = [1, 2, 3, 4].flatMap((q) =>
  Array.from({ length: 8 }, (_, i) => q * 10 + i + 1),
);
export const primaryTeeth = [5, 6, 7, 8].flatMap((q) =>
  Array.from({ length: 5 }, (_, i) => q * 10 + i + 1),
);
export const allTeeth = [...permanentTeeth, ...primaryTeeth];
export function isValidFDI(tooth: number) {
  return Number.isInteger(tooth) && allTeeth.includes(tooth);
}
export function toPalmer(tooth: number) {
  if (!isValidFDI(tooth)) throw new Error('Invalid FDI tooth');
  const q = Math.floor(tooth / 10);
  const n = tooth % 10;
  const quadrant = (q - 1) % 4;
  return {
    tooth,
    quadrant,
    primary: q > 4,
    label: q > 4 ? String.fromCharCode(64 + n) : String(n),
    side: quadrant === 0 || quadrant === 3 ? 'left' : 'right',
    row: quadrant < 2 ? 'upper' : 'lower',
    x: quadrant === 0 || quadrant === 3 ? 150 - n * 15 : 150 + n * 15,
    y: (quadrant < 2 ? 25 : 65) + (q > 4 ? (quadrant < 2 ? -15 : 15) : 0),
  };
}
export function palmerPoints(teeth: number[]) {
  return [...new Set(teeth)].sort((a, b) => a - b).map(toPalmer);
}
export function quadrantRows(primary = false) {
  const q = primary ? [5, 6, 8, 7] : [1, 2, 4, 3];
  const n = primary ? 5 : 8;
  return q.map((v, i) =>
    Array.from({ length: n }, (_, j) => v * 10 + (i % 2 === 0 ? n - j : j + 1)),
  );
}
