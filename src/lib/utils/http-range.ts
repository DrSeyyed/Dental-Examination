export type ByteRange = { start: number; end: number };
/** Single byte ranges used by native media players; multiple ranges are unsupported. */
export function byteRange(
  header: string | null,
  size: number,
): ByteRange | 'invalid' | null {
  if (!header || !/^bytes=/i.test(header)) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size <= 0) return 'invalid';
  if (!match[1]) {
    const suffix = Number(match[2]);
    return Number.isSafeInteger(suffix) && suffix > 0
      ? { start: Math.max(0, size - suffix), end: size - 1 }
      : 'invalid';
  }
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start >= size ||
    end < start
  )
    return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}
