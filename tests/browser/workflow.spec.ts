import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
test('fictional sample prints on A4 with the required treatment layout and fixed LTR Palmer orientation', async ({
  page,
}) => {
  await page.goto('/sample');
  await expect(
    page.getByRole('heading', { name: 'Comprehensive Examination Form' }),
  ).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  expect(await page.locator('.print-toolbar').isVisible()).toBe(false);
  const paper = page.locator('.examination-paper');
  await expect(paper).toHaveCSS('direction', 'ltr');
  expect(
    (await page.locator('.treatment-paper-cell h4').allTextContents()).map(
      (text) => text.trim(),
    ),
  ).toEqual(expect.arrayContaining(['? Fixed Prosthodontic Treatment']));
  const diagrams = page.locator('.palmer-diagram');
  await expect(diagrams).toHaveCount(3);
  const endo = diagrams.nth(0);
  const texts = await endo.locator('text').evaluateAll((nodes) =>
    nodes.map((n) => ({
      text: n.textContent,
      x: Number(n.getAttribute('x')),
      y: Number(n.getAttribute('y')),
    })),
  );
  expect(texts).toEqual([
    { text: '7', x: 255, y: 30 },
    { text: '6', x: 240, y: 70 },
    { text: '7', x: 255, y: 70 },
  ]);
  const size = await paper.boundingBox();
  expect(size!.width).toBeCloseTo(718, 0);
  expect(size!.height).toBeLessThan(1047);
  mkdirSync('artifacts', { recursive: true });
  mkdirSync('output/pdf', { recursive: true });
  await paper.screenshot({ path: 'artifacts/sample-print.png' });
  const pdf = await page.pdf({
    path: 'output/pdf/fictional-examination.pdf',
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'ورود به فضای کار' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'artifacts/mobile-login.png', fullPage: true });
});
test('long clinical content flows onto additional A4 pages without clipping or shrinking', async ({
  page,
}) => {
  await page.goto('/sample');
  await page.emulateMedia({ media: 'print' });
  await page
    .locator('.paper-narrative')
    .nth(1)
    .evaluate((el) => {
      el.textContent =
        'History of Present Illness: ' +
        'Detailed fictional clinical history, recorded for print overflow verification. '.repeat(
          200,
        ) +
        'END OF LONG HISTORY';
    });
  const pdf = await page.pdf({
    path: 'artifacts/long-examination.pdf',
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(
    (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length,
  ).toBeGreaterThan(1);
  await expect(page.locator('.paper-narrative').nth(1)).toHaveCSS(
    'font-size',
    '10px',
  );
  expect(
    await page
      .locator('.examination-paper')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});
test('student can register, manually complete a record, select teeth, finalise, print and log out', async ({
  page,
}) => {
  const suffix = Date.now().toString();
  await page.goto('/register');
  const values = [
    'دانشجو',
    'آزمایشی',
    'Student',
    'Example',
    'BROWSER-' + suffix,
    '8',
    'Fictional University',
    `browser${suffix}@example.test`,
    '09000000000',
  ];
  const inputs = page.locator('form input');
  for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(values[i]);
  await inputs.nth(9).fill('fictional-browser-password');
  await page.getByRole('button', { name: 'ایجاد حساب', exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.locator('a[href="/examinations/new"]').first().click();
  await page
    .getByRole('button', { name: 'Enter details manually', exact: true })
    .click();
  await page
    .getByLabel('Patient file number', { exact: true })
    .fill('BROWSER-' + suffix);
  await page.getByLabel('First name', { exact: true }).fill('Fictional');
  await page.getByLabel('Last name', { exact: true }).fill('Patient');
  await page
    .getByRole('button', { name: 'Save and continue examination' })
    .click();
  await expect(page).toHaveURL(/examinations\/[a-f0-9-]+$/);
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.locator('.recording-status')).toContainText('Recording');
  await expect(page.locator('.record-timer')).toHaveText('00:01');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('.recording-status')).toContainText('Pause');
  await page
    .getByRole('button', { name: 'Resume recording', exact: true })
    .click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.audio-player')).toBeVisible();
  await page.getByRole('button', { name: 'Upload privately' }).click();
  await expect(page.locator('.recording-item')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Clinical Findings' }).click();
  await page
    .getByLabel('Chief Complaint (CC)')
    .fill('Fictional pain in upper left second molar.');
  await page.getByRole('tab', { name: 'Treatment Plan' }).click();
  const endo = page.locator('.treatment-editor').filter({
    has: page.getByRole('heading', {
      name: 'Endodontic Treatment',
      exact: true,
    }),
  });
  await endo.getByRole('button', { name: 'Add procedure' }).click();
  await endo
    .getByLabel('Procedure', { exact: true })
    .fill('Root canal treatment');
  await endo.getByRole('button', { name: 'FDI 27', exact: true }).click();
  expect(
    await endo
      .getByRole('button', { name: 'FDI 27', exact: true })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  await endo
    .getByLabel('Endodontic Treatment status')
    .selectOption('indicated');
  await endo.getByLabel('Dentition').selectOption('mixed');
  await endo.getByRole('button', { name: 'FDI 51', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: 'artifacts/mobile-examination.png',
    animations: 'disabled',
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status')).toContainText('saved');
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page
    .getByLabel(
      'I have reviewed and verified all clinical information, tooth numbers and warnings.',
    )
    .check();
  await page.getByRole('button', { name: 'Confirm and finalise' }).click();
  await expect(
    page.getByRole('heading', { name: 'This examination is finalised.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Preview / print' }).click();
  await expect(
    page.getByRole('heading', { name: 'Comprehensive Examination Form' }),
  ).toBeVisible();
  await page.screenshot({
    path: 'artifacts/completed-preview.png',
    fullPage: true,
  });
  await page.getByRole('link', { name: 'Dashboard and Records' }).click();
  await page.screenshot({ path: 'artifacts/dashboard.png', fullPage: true });
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/login/);
});
