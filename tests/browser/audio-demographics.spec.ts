import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { blankExamination } from '../../src/lib/schemas/examination';
import type { Change } from '../../src/lib/schemas/ai-extraction';

// Mock only the paid model response; proposal review, application and persistence are real.
async function mockExtraction(
  page: Page,
  examId: string,
  changes: Change[],
  warnings: string[] = [],
) {
  await page.route(`**/api/examinations/${examId}/extract`, async (route) => {
    const database = process.env.DENTAL_E2E_DATABASE;
    if (!database || !database.includes('e2e'))
      throw new Error('An isolated E2E database is required');
    const id = randomUUID();
    const { version } = route.request().postDataJSON();
    const db = new Database(resolve(database), { fileMustExist: true });
    try {
      db.prepare(
        "INSERT INTO ai_proposals (id,examination_id,base_version,input_hash,changes_json,warnings_json,status,created_at) VALUES (?,?,?,?,?,?,'ready',?)",
      ).run(
        id,
        examId,
        version,
        randomUUID(),
        JSON.stringify(changes),
        JSON.stringify(warnings),
        new Date().toISOString(),
      );
    } finally {
      db.close();
    }
    await route.fulfill({
      json: { id, changes, warnings, baseVersion: version },
    });
  });
}

test('reviews dictated patient details, preserves Gregorian birth conversion and accepts age alone', async ({
  page,
  baseURL,
}) => {
  const suffix = Date.now();
  const headers = { Origin: baseURL! };
  const registered = await page.request.post('/api/auth/register', {
    headers,
    data: {
      firstName: 'دانشجو',
      lastName: 'ساختگی',
      englishFirstName: 'Fictional',
      englishLastName: 'Student',
      studentId: `VOICE-${suffix}`,
      semester: '8',
      university: 'Fictional University',
      email: `voice-${suffix}@example.test`,
      mobileNumber: '09000000000',
      password: 'fictional-browser-password',
    },
  });
  expect(registered.status()).toBe(201);
  async function create(fileNumber: string) {
    const data = blankExamination();
    data.examinationInformation = { fileNumber, examinationDate: '2026-12-09' };
    const response = await page.request.post('/api/examinations', {
      headers,
      data: { data },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const examId = await create(`VOICE-${suffix}`);
  const details = {
    reason: 'Explicit fictional dictation',
    evidence: 'بیمار علی نمونه، کد ملی ۰۰۱۲۳۴۵۶۷۸، متولد اول فروردین ۱۳۷۰ است',
  };
  await mockExtraction(page, examId, [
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
      path: 'nationalId',
      action: 'replace',
      value: '۰۰۱۲۳۴۵۶۷۸',
      ...details,
    },
    {
      kind: 'date',
      path: 'dateOfBirth',
      action: 'replace',
      value: { calendar: 'jalali', year: 1370, month: 1, day: 1 },
      ...details,
    },
  ]);
  await page.goto(`/examinations/${examId}`);
  await page.getByLabel('متن قابل ویرایش').fill(details.evidence);
  await page
    .getByRole('button', { name: 'استخراج و پیشنهاد تغییرات', exact: true })
    .click();
  await expect(page.locator('.proposal-panel')).toContainText('نام بیمار');
  await expect(page.locator('.proposal-panel')).toContainText(
    'تاریخ میلادی: 1991-03-21',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page
    .locator('.proposal-panel')
    .screenshot({ path: 'artifacts/audio-proposal-mobile.png' });
  await page
    .getByRole('button', { name: 'انتخاب همه تغییرات', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'اعمال 4 تغییر انتخاب‌شده', exact: true })
    .click();
  await expect(page.locator('.proposal-panel')).toHaveCount(0);
  await page.getByRole('tab', { name: 'اطلاعات بیمار', exact: true }).click();
  await expect(page.getByLabel('نام', { exact: true })).toHaveValue('علی');
  await expect(page.getByLabel('کد ملی', { exact: true })).toHaveValue(
    '0012345678',
  );
  await expect(page.getByLabel('سن (سال)', { exact: true })).toHaveValue('35');
  const converted = await (
    await page.request.get(`/api/examinations/${examId}`)
  ).json();
  expect(converted.data.patientInformation.dateOfBirth).toBe('1991-03-21');
  await page.reload();
  await expect(page.getByLabel('نام', { exact: true })).toHaveValue('علی');

  const ageExamId = await create(`VOICE-AGE-${suffix}`);
  await mockExtraction(page, ageExamId, [
    {
      kind: 'age',
      path: 'reportedAge',
      action: 'replace',
      value: { years: 30, months: null },
      evidence: 'بیمار سی ساله است',
      reason: '',
    },
  ]);
  await page.goto(`/examinations/${ageExamId}`);
  await page.getByLabel('متن قابل ویرایش').fill('بیمار سی ساله است');
  await page
    .getByRole('button', { name: 'استخراج و پیشنهاد تغییرات', exact: true })
    .click();
  await expect(page.locator('.proposal-panel')).toContainText('30 سال');
  await expect(page.locator('.proposal-panel')).not.toContainText(
    'بازه احتمالی',
  );
  await page
    .getByRole('button', { name: 'انتخاب همه تغییرات', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'اعمال 1 تغییر انتخاب‌شده', exact: true })
    .click();
  await expect(page.locator('.proposal-panel')).toHaveCount(0);
  await page.getByRole('tab', { name: 'اطلاعات بیمار', exact: true }).click();
  await expect(page.getByLabel('سن (سال)', { exact: true })).toHaveValue('30');
  await expect(page.locator('input[type=date]')).toHaveCount(1);
  await expect(page.getByLabel('تاریخ تولد', { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel('ماه اضافه بر سن (اختیاری)', { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('.editor-content')).not.toContainText(
    'بازه احتمالی',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page
    .locator('.clinical-panel')
    .screenshot({ path: 'artifacts/audio-patient-mobile.png' });
  await page.goto(`/examinations/${ageExamId}/print`);
  await expect(page.locator('.patient-paper-grid')).toContainText(
    'Age: 30 years',
  );
  await expect(page.locator('.patient-paper-grid')).not.toContainText(
    'Exact date of birth unknown.',
  );
  await expect(page.locator('.patient-paper-grid')).not.toContainText(
    'Date of birth:',
  );
});
