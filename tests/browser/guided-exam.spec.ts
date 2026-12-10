import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import type { Change } from '../../src/lib/schemas/ai-extraction';

test('records first, extracts with one button, retries without another upload, confirms each page and prints', async ({
  page,
  baseURL,
}) => {
  const suffix = Date.now();
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  const registration = await page.request.post('/api/auth/register', {
    headers: { Origin: baseURL! },
    data: {
      firstName: 'دانشجو',
      lastName: 'ساختگی',
      englishFirstName: 'Fictional',
      englishLastName: 'Student',
      studentId: `GUIDED-${suffix}`,
      semester: '8',
      university: 'Fictional University',
      email: `guided-${suffix}@example.test`,
      mobileNumber: '09000000000',
      password: 'fictional-browser-password',
    },
  });
  expect(registration.status()).toBe(201);
  let uploads = 0,
    starts = 0,
    transcriptions = 0,
    extractions = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      /\/api\/examinations\/[^/]+\/recordings$/.test(request.url())
    )
      uploads++;
    if (
      request.method() === 'POST' &&
      request.url().endsWith('/api/examinations/start')
    )
      starts++;
  });
  const transcript =
    'بیمار ساختگی آزمون صوتی به پنی سیلین حساسیت دارد و دندان ۲۷ نیاز به درمان ریشه دارد';
  await page.route('**/api/recordings/*/transcribe', async (route) => {
    transcriptions++;
    if (transcriptions === 1)
      await route.fulfill({
        status: 503,
        json: { error: { message: 'خطای ساختگی؛ دوباره تلاش کنید.' } },
      });
    else await route.fulfill({ json: { transcript, reused: false } });
  });
  await page.route('**/api/examinations/*/extract', async (route) => {
    extractions++;
    const examId = new URL(route.request().url()).pathname.split('/').at(-2)!;
    const { version } = route.request().postDataJSON();
    const shared = {
      evidence: transcript,
      reason: 'Explicit fictional dictation',
    };
    const changes: Change[] = [
      {
        kind: 'patient',
        path: 'firstName',
        action: 'replace',
        value: 'Ali',
        ...shared,
      },
      {
        kind: 'patient',
        path: 'lastName',
        action: 'replace',
        value: 'Rezaei',
        ...shared,
      },
      {
        kind: 'text',
        path: 'chiefComplaint',
        action: 'replace',
        value: 'Fictional pain in the upper left second molar.',
        ...shared,
      },
      {
        kind: 'medical',
        path: 'allergies',
        action: 'replace',
        value: { status: 'positive', details: 'Penicillin' },
        ...shared,
      },
      {
        kind: 'treatment',
        path: 'endodontic',
        action: 'add',
        value: {
          status: 'indicated',
          procedures: [
            { name: 'Root canal treatment', teeth: [27], notes: null },
          ],
          description: null,
          consultation: null,
          notes: null,
        },
        ...shared,
      },
    ];
    const id = randomUUID();
    const database = process.env.DENTAL_E2E_DATABASE;
    if (!database?.includes('e2e'))
      throw new Error('An isolated E2E database is required');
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
        '[]',
        new Date().toISOString(),
      );
    } finally {
      db.close();
    }
    await route.fulfill({
      json: { id, changes, warnings: [], baseVersion: version },
    });
  });
  await page.addInitScript(() => {
    (window as any).printInvocations = 0;
    window.print = () => {
      (window as any).printInvocations++;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/examinations/new');
  await expect(
    page.getByRole('button', { name: 'Start recording' }),
  ).toBeVisible();
  await expect(page.getByLabel('First name', { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel('Patient file number', { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: 'artifacts/voice-first-mobile.png',
    fullPage: true,
  });
  await page.bringToFront();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.locator('.recording-status')).toContainText('Recording');
  await expect(page.locator('.record-timer')).toHaveText('00:01');
  await page
    .getByRole('button', { name: 'Stop recording', exact: true })
    .click();
  await expect(page.locator('.audio-player')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Extract information', exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole('button', { name: 'Extract information', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText('خطای ساختگی');
  await page
    .getByRole('button', { name: 'Extract information', exact: true })
    .click();
  await expect(page).toHaveURL(/\/examinations\/[a-f0-9-]+$/);
  expect(uploads).toBe(1);
  expect(starts).toBe(1);
  expect(transcriptions).toBe(2);
  expect(extractions).toBe(1);
  await expect(page.getByLabel('First name', { exact: true })).toHaveValue(
    'Ali',
  );
  await expect(
    page.getByLabel('Patient file number', { exact: true }),
  ).toHaveValue(/^D-/);
  await expect(
    page.getByRole('button', { name: 'Finalise and print', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('button', {
      name: 'Confirm Patient Details and continue',
      exact: true,
    })
    .click();
  await expect(page.getByLabel('Chief Complaint (CC)')).toHaveValue(
    'Fictional pain in the upper left second molar.',
  );
  await expect(
    page.getByLabel('Lesion Diagnosis', { exact: true }),
  ).toHaveValue('No mucosal lesions reported');
  await expect(page.getByLabel('Treatment Plan', { exact: true })).toHaveValue(
    'Not required',
  );
  await expect(page.locator('.assumption-note')).toHaveCount(0);
  await page
    .getByRole('button', {
      name: 'Confirm Clinical Findings and continue',
      exact: true,
    })
    .click();
  await expect(page.locator('#med-allergies')).toHaveValue('positive');
  await expect(page.locator('#med-diabetesMellitus')).toHaveValue('negative');
  await expect(page.locator('.assumption-label')).toHaveCount(24);
  await page.locator('#med-asthma').selectOption('unknown');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: 'artifacts/guided-medical-mobile.png',
    fullPage: true,
  });
  await page
    .getByRole('button', {
      name: 'Confirm Medical History and continue',
      exact: true,
    })
    .click();
  await page.reload();
  await expect(
    page.getByRole('button', {
      name: 'Confirm Treatment Plan and continue',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('.treatment-review[open]')).toHaveCount(1);
  await expect(
    page
      .locator('.treatment-review')
      .filter({ hasText: 'Surgical Treatment' })
      .locator('summary'),
  ).toContainText('Not indicated');
  await expect(
    page.getByRole('button', { name: 'FDI 27', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('button', {
      name: 'Confirm Treatment Plan and continue',
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Ready for Final Approval' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Finalise and print', exact: true })
    .click();
  await expect(page).toHaveURL(/\/print\?print=1$/);
  await expect(page.locator('.draft-watermark')).toHaveCount(0);
  await expect(page.locator('.paper-assumption-note')).toContainText(
    'confirmed during section review',
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).printInvocations))
    .toBe(1);
  const examId = new URL(page.url()).pathname.split('/')[2];
  const saved = await (
    await page.request.get(`/api/examinations/${examId}`)
  ).json();
  expect(saved.status).toBe('finalised');
  expect(browserErrors).toEqual([]);
  expect(saved.data.workflow.confirmedSections).toHaveLength(4);
  expect(saved.data.medicalHistory.asthma.status).toBe('unknown');
  expect(saved.data.workflow.assumedPaths).not.toContain(
    'medicalHistory.asthma',
  );
});
