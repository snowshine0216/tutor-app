// J2 Child corrects a reading (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j2-correct.md):
// the unsure "12" is really "13" → she fixes it → the calculator marks it right, and the explanation fetched for the
// misread "12" is never shown.
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';

test('J2 child corrects a misread answer: the mark changes and the old explanation is dropped', async ({ page }, info) => {
  const errors = consoleErrors(page);

  await step(page, info, 1, 'readings', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-6.png');
    const explaining = page.waitForResponse((r) => r.url().endsWith('/api/explain')); // fetched while she confirms (D27)
    await page.getByRole('button', { name: '开始检查' }).click();
    await expect(page.locator('.it.unsure').getByRole('textbox')).toHaveValue('12');
    const response = await explaining;
    expect(response.status()).toBe(200);
    expect((await response.json()).items).toMatchObject([
      { explain_zh: expect.stringContaining('7 + 6') }, { explain_zh: expect.stringContaining('9 + 4') },
    ]);
  });

  await step(page, info, 2, 'corrected', async () => {
    await page.getByRole('textbox', { name: '第 2 题的答案' }).fill('13');
    await expect(page.getByRole('textbox', { name: '第 2 题的答案' })).toHaveValue('13');
  });

  await step(page, info, 3, 'marks', async () => {
    const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 4 / 5 题')).toBeVisible();
    const wrong = page.locator('.it.bad');
    await expect(wrong).toHaveCount(1);
    await expect(wrong).toContainText('9 + 4');
    await expect(page.locator('.items .it').nth(1)).toContainText('写了 13');
    await expect(page.getByRole('button', { name: '听讲解' })).toHaveCount(1);
    await wrong.getByRole('button', { name: '听讲解' }).click();
    await expect(wrong.locator('.ex')).toContainText('9 + 4');
    await expect(page.locator('.ex')).not.toContainText('7 + 6');
    const saved = await saving;
    expect(await saved.json()).toEqual({ saved: 5 });
    expect(saved.request().postDataJSON().attempts).toContainEqual(expect.objectContaining({ question: '7 + 6 =', student: '13', right: true }));
  });

  expect(errors).toEqual([]);
});
