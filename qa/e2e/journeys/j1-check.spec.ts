// J1 Child checks a math sheet (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j1-check.md):
// /check → photo → readings → the low-confidence item is yellow ("我看到你写的是 12") → confirm → marks → 听讲解.
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';

test('J1 child checks a math sheet: confirm the unsure reading, see the marks, hear the explanation', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const saves: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/attempts')) saves.push(r.url()); });

  await step(page, info, 1, 'check-page', async () => {
    await page.goto('/check');
    await expect(page.getByRole('button', { name: '开始检查' })).toBeDisabled();
  });

  await step(page, info, 2, 'photo-picked', async () => {
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.drop img')).toBeVisible();
  });

  await step(page, info, 3, 'readings', async () => {
    await page.getByRole('button', { name: '开始检查' }).click();
    await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
    await expect(page.locator('.items .it')).toHaveCount(5);
    const unsure = page.locator('.it.unsure');
    await expect(unsure).toHaveCount(1); // only 7 + 6, read at confidence 0.6, asks her to confirm
    await expect(unsure).toContainText('我看到你写的是');
    await expect(unsure.getByRole('textbox')).toHaveValue('12');
  });

  await step(page, info, 4, 'marks', async () => {
    expect(saves).toEqual([]);
    await expect(page.locator('.it.ok, .it.bad, .it.blank, .stamp, .mark[aria-label]')).toHaveCount(0);
    await expect(page.locator('.it .mark')).toHaveText(['1', '2', '3', '4', '5']);
    const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 4 / 5 题')).toBeVisible();
    const saved = await saving; // side effect: her attempts are stored only after she confirmed (SPEC §4.1)
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual({ saved: 5 });
    const wrong = page.locator('.it.bad');
    await expect(wrong).toHaveCount(1);
    await expect(wrong).toContainText('应该是 13');
    await expect(wrong.locator('.calc-tag')).toBeVisible(); // the calculator re-checked it
  });

  await step(page, info, 5, 'explanation', async () => {
    const spoken = page.waitForResponse((r) => r.url().endsWith('/api/speak') && r.request().method() === 'POST', { timeout: 5000 });
    await page.locator('.it.bad').getByRole('button', { name: '听讲解' }).click();
    await expect(page.locator('.it.bad .ex')).toContainText('凑成 10');
    const audio = await spoken;
    expect(audio.status()).toBe(200);
    expect((await audio.body()).length).toBeGreaterThan(0);
  });

  expect(errors).toEqual([]);
});
