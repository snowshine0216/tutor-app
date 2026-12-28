import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { injectMic, sayLine } from './mic';
import { attempts } from './reading-actions';

const PHOTO = fileURLToPath(new URL('../../evals/grading/synthetic/s19-english-fills.png', import.meta.url));
const BLANK = 'Write the missing letter. s o u ____ . Have some more ____, please.';
const WRITE = "Okay, write it down! We'll check when the page is done.";

const acknowledge = async (page: Page, count: number) => {
  await sayLine(page, 'thirteen.wav');
  await expect(page.locator('.follow-up [aria-live="polite"] > div').filter({ hasText: WRITE })).toHaveCount(count);
};

export const letterBlank = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page); await injectMic(page);
  await page.goto('/read');
  const before = await attempts(page);
  await page.getByLabel('想看哪一题？').fill('第3题');
  await page.locator('input[type=file]:not([capture])').setInputFiles(PHOTO);
  await expect(page.locator('.question-card .original')).toHaveText(BLANK);
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  await step(page, info, 1, 'wrong-letter', () => acknowledge(page, 1));
  await step(page, info, 2, 'another-reply', () => acknowledge(page, 2));
  await step(page, info, 3, 'right-letter', () => acknowledge(page, 3));
  await page.getByRole('button', { name: '结束语音', exact: true }).click();
  expect(await attempts(page)).toEqual(before);
  expect(errors).toEqual([]);
};
