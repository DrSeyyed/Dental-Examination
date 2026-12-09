import { db } from './db';
import { z } from 'zod';
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function fail(status: number, code: string, message: string): never {
  throw new ApiError(status, code, message);
}
export function rateLimit(key: string, max: number, seconds = 60) {
  const current = Date.now();
  db.transaction(() => {
    const row = db.prepare('SELECT * FROM rate_limits WHERE key=?').get(key) as
      { count: number; reset_at: number } | undefined;
    if (row && row.reset_at > current && row.count >= max)
      fail(
        429,
        'RATE_LIMIT',
        'تعداد درخواست‌ها بیش از حد مجاز است. کمی صبر کنید.',
      );
    db.prepare(
      'INSERT INTO rate_limits VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET count=excluded.count,reset_at=excluded.reset_at',
    ).run(
      key,
      row && row.reset_at > current ? row.count + 1 : 1,
      row && row.reset_at > current ? row.reset_at : current + seconds * 1000,
    );
  })();
}
export async function body<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 1024 * 1024)
    fail(413, 'BODY_TOO_LARGE', 'حجم درخواست زیاد است.');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    fail(400, 'INVALID_JSON', 'ساختار درخواست معتبر نیست.');
  }
  const result = schema.safeParse(value);
  if (!result.success)
    fail(
      400,
      'VALIDATION',
      'اطلاعات واردشده معتبر نیست: ' +
        result.error.issues
          .map((i) => i.path.join('.'))
          .slice(0, 4)
          .join('، '),
    );
  return result.data;
}
