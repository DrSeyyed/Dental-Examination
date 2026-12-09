import { createHmac, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Cookies } from '@sveltejs/kit';
import { db, now, id, audit, setting } from './db';
import { config, numberEnv } from './config';
import { fail } from './security';
import { z } from 'zod';
import { building } from '$app/env';
const secret = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
if (
  config.production &&
  !building &&
  (!process.env.SESSION_SECRET ||
    secret.length < 32 ||
    secret.startsWith('replace-'))
)
  throw new Error('A strong SESSION_SECRET is required in production');
export const profileSchema = z
  .object({
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    englishFirstName: z.string().min(1).max(100),
    englishLastName: z.string().min(1).max(100),
    studentId: z.string().min(1).max(50),
    semester: z.string().min(1).max(20),
    university: z.string().min(1).max(200),
    email: z
      .email()
      .max(200)
      .transform((v) => v.trim().toLowerCase()),
    mobileNumber: z.string().min(1).max(30),
  })
  .strict();
export const passwordSchema = z
  .string()
  .min(12)
  .max(72)
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password too long');
export const registrationSchema = profileSchema.extend({
  password: passwordSchema,
});
export type PublicUser = {
  id: string;
  first_name: string;
  last_name: string;
  english_first_name: string;
  english_last_name: string;
  student_id: string;
  semester: string;
  university: string;
  email: string;
  mobile_number: string;
  role: 'student' | 'admin';
  is_active: number;
};
export function publicUser(user: any): PublicUser {
  const { password_hash: _hash, ...rest } = user;
  return rest;
}
export function sessionHash(token: string) {
  return createHmac('sha256', secret).update(token).digest('hex');
}
export function getUser(token: string | undefined): PublicUser | null {
  if (!token || token.length !== 64) return null;
  const user = db
    .prepare(
      'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.id=? AND s.expires_at>? AND u.is_active=1',
    )
    .get(sessionHash(token), now());
  return user ? publicUser(user) : null;
}
export function requireUser(user: PublicUser | null): PublicUser {
  if (!user) fail(401, 'AUTH_REQUIRED', 'ابتدا وارد حساب کاربری شوید.');
  return user;
}
export function requireAdmin(user: PublicUser | null) {
  const u = requireUser(user);
  if (u.role !== 'admin') fail(403, 'FORBIDDEN', 'دسترسی مجاز نیست.');
  return u;
}
export function createSession(user: PublicUser, cookies: Cookies) {
  const token = randomBytes(32).toString('hex');
  const expiry = new Date(Date.now() + numberEnv('SESSION_DAYS', 7) * 86400000);
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(
    sessionHash(token),
    user.id,
    expiry.toISOString(),
    now(),
  );
  cookies.set('session', token, {
    path: '/',
    httpOnly: true,
    secure: config.production,
    sameSite: 'lax',
    expires: expiry,
  });
}
export function endSession(cookies: Cookies) {
  const token = cookies.get('session');
  if (token)
    db.prepare('DELETE FROM sessions WHERE id=?').run(sessionHash(token));
  cookies.delete('session', { path: '/' });
}
export async function register(input: z.infer<typeof registrationSchema>) {
  if (setting('registration_open') !== 'true')
    fail(403, 'REGISTRATION_CLOSED', 'ثبت‌نام در حال حاضر بسته است.');
  const userId = id();
  const hash = await bcrypt.hash(input.password, 12);
  try {
    db.prepare(
      'INSERT INTO users (id,first_name,last_name,english_first_name,english_last_name,student_id,semester,university,email,mobile_number,password_hash,is_active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      userId,
      input.firstName,
      input.lastName,
      input.englishFirstName,
      input.englishLastName,
      input.studentId,
      input.semester,
      input.university,
      input.email,
      input.mobileNumber,
      hash,
      setting('registration_requires_activation') === 'true' ? 0 : 1,
      now(),
      now(),
    );
  } catch (e: any) {
    if (e.code?.startsWith('SQLITE_CONSTRAINT'))
      fail(
        409,
        'DUPLICATE_ACCOUNT',
        'ایمیل یا شماره دانشجویی قبلاً ثبت شده است.',
      );
    throw e;
  }
  audit(userId, 'register', 'user', userId);
  return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId));
}
const dummyHash = bcrypt.hashSync('invalid-credentials-placeholder', 12);
export async function login(email: string, password: string) {
  const user = db
    .prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE')
    .get(email.trim()) as any;
  const valid = await bcrypt.compare(
    password,
    user?.password_hash || dummyHash,
  );
  if (!valid || !user?.is_active)
    fail(
      401,
      'INVALID_CREDENTIALS',
      'ایمیل، رمز عبور یا وضعیت حساب معتبر نیست.',
    );
  audit(user.id, 'login', 'user', user.id);
  return publicUser(user);
}
