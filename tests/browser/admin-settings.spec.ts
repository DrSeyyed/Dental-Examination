import { test, expect } from '@playwright/test';
import Database from 'better-sqlite3';
import { resolve, sep } from 'node:path';
import { mkdirSync } from 'node:fs';
test('administrator saves settings, reloads them, replaces/removes a write-only API key and uses the mobile panel', async ({
  page,
}) => {
  const database = process.env.DENTAL_E2E_DATABASE!;
  if (
    !database ||
    !resolve(database).startsWith(resolve('data') + sep) ||
    !database.startsWith('data/e2e-')
  )
    throw Error('Admin fixture requires an isolated e2e database');
  const suffix = Date.now(),
    email = `admin${suffix}@example.test`;
  const response = await page.request.post('/api/auth/register', {
    headers: { Origin: 'http://127.0.0.1:4173' },
    data: {
      firstName: 'مدیر',
      lastName: 'آزمایشی',
      englishFirstName: 'Test',
      englishLastName: 'Administrator',
      studentId: 'ADMIN-E2E-' + suffix,
      semester: '8',
      university: 'Fictional University',
      email,
      mobileNumber: '09000000000',
      password: 'fictional-admin-ui-password',
    },
  });
  expect(response.status()).toBe(201);
  const { user } = await response.json();
  const db = new Database(database);
  db.prepare("UPDATE users SET role='admin' WHERE id=?").run(user.id);
  db.close();
  await page.goto('/admin');
  await expect(
    page.getByRole('heading', { name: 'تنظیمات هوش مصنوعی' }),
  ).toBeVisible();
  const key = 'sk-fictional-admin-browser-test-only';
  await page.getByLabel('کلید OpenAI API', { exact: true }).fill(key);
  await page.getByLabel('مدل تبدیل صوت', { exact: true }).fill('gpt-audio');
  await page.getByLabel('نگهداری فایل صوتی (روز)', { exact: true }).fill('14');
  await page
    .getByLabel('سقف درخواست روزانه هر کاربر', { exact: true })
    .fill('30');
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/admin/settings') &&
      r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'ذخیره تنظیمات سامانه' }).click();
  const result = await (await saved).json();
  expect(result.apiKeyConfigured).toBe(true);
  expect(JSON.stringify(result)).not.toContain(key);
  await expect(page.getByRole('status')).toContainText('ذخیره شد');
  await expect(page.getByLabel('کلید OpenAI API', { exact: true })).toHaveValue(
    '',
  );
  await page.reload();
  await expect(
    page.getByLabel('نگهداری فایل صوتی (روز)', { exact: true }),
  ).toHaveValue('14');
  await expect(
    page.getByLabel('سقف درخواست روزانه هر کاربر', { exact: true }),
  ).toHaveValue('30');
  await expect(page.getByLabel('کلید OpenAI API', { exact: true })).toHaveValue(
    '',
  );
  mkdirSync('artifacts', { recursive: true });
  await page
    .locator('.system-settings section')
    .first()
    .screenshot({ path: 'artifacts/admin-ai-settings.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page
    .locator('.system-settings')
    .screenshot({
      path: 'artifacts/admin-settings-mobile.png',
      animations: 'disabled',
    });
  await page.getByLabel('کلید ذخیره‌شده حذف شود').check();
  await page.getByRole('button', { name: 'ذخیره تنظیمات سامانه' }).click();
  await expect(
    page.getByText('کلید API تنظیم نشده', { exact: true }),
  ).toBeVisible();
  expect(
    (await (await page.request.get('/api/admin/settings')).json())
      .apiKeyConfigured,
  ).toBe(false);
});
