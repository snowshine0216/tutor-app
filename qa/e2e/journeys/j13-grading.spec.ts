import { expect, test } from '@playwright/test';
import { checkSheet, consoleErrors, pickPhoto, step } from './steps';

test('J13 grade formula boxes and matching rows without skipping either', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'expressions', async () => {
    await checkSheet(page, 'sheet-8.png');
    await expect(page.locator('.it.ok')).toHaveCount(4);
    await expect(page.getByText('答对 4 / 4 题')).toBeVisible();
    await expect(page.locator('.it.ok .ans b')).toHaveText(['7+7', '15-1', '9+10', '20-1']);
  });
  await step(page, info, 2, 'confirm-lines', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-7.png');
    await page.getByRole('button', { name: '开始检查' }).click();
    await expect(page.locator('.choices-read div')).toHaveText(['b. a fruit', 'a. a pet']);
    await expect(page.locator('.it.unsure input')).toHaveValue('a');
  });
  await step(page, info, 3, 'matched', async () => {
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 2 / 2 题')).toBeVisible();
    await expect(page.locator('.it.ok .ans b')).toHaveText(['a', 'b']);
  });
  expect(errors).toEqual([]);
});
