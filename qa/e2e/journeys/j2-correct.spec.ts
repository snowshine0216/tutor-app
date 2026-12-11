// J2 Child corrects a reading (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j2-correct.md):
// the unsure "12" is really "13" → she fixes it → the calculator marks it right, and the explanation fetched for the
// misread "12" is never shown.
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';

test('J2 child corrects a misread answer: the mark changes and the old explanation is dropped', async ({ page }, info) => {
  const errors = consoleErrors(page);

  await step(page, info, 1, 'readings', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-1.png');
    const explaining = page.waitForResponse((r) => r.url().endsWith('/api/explain')); // fetched while she confirms (D27)
    await page.getByRole('button', { name: '开始检查' }).click();
    await expect(page.locator('.it.unsure').getByRole('textbox')).toHaveValue('12');
    expect((await explaining).status()).toBe(200); // an explanation for the misread "12" is already waiting
  });

  await step(page, info, 2, 'corrected', async () => {
    await page.getByRole('textbox', { name: '第 2 题的答案' }).fill('13');
    await expect(page.getByRole('textbox', { name: '第 2 题的答案' })).toHaveValue('13');
  });

  await step(page, info, 3, 'marks', async () => {
    const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 5 / 5 题')).toBeVisible();
    await expect(page.locator('.stamp')).toHaveText('棒');
    await expect(page.locator('.it.bad')).toHaveCount(0);
    await expect(page.locator('.items .it').nth(1)).toContainText('写了 13');
    await expect(page.getByRole('button', { name: '听讲解' })).toHaveCount(0); // the "12" explanation is dropped
    await expect(page.locator('.ex')).toHaveCount(0);
    const saved = await saving;
    expect(await saved.json()).toEqual({ saved: 5 });
    expect(saved.request().postDataJSON().attempts).toContainEqual(expect.objectContaining({ question: '7 + 6 =', student: '13', right: true }));
  });

  expect(errors).toEqual([]);
});
