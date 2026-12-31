import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors } from './steps';

const PAIR_TRUTH = new URL('../../evals/grading/synthetic/s21-two-passages.truth.json', import.meta.url);
const PAIR_IMAGE = fileURLToPath(new URL('../../evals/grading/synthetic/s21-two-passages.png', import.meta.url));

const readOnePassage = async (page: Page, info: TestInfo, index: number, width: number, question: string, other: string) => {
  await page.setViewportSize({ width, height: 844 });
  await page.reload();
  if (index) await page.getByLabel('想看哪一题？').fill('20');
  await page.locator('input[type=file]:not([capture])').setInputFiles(PAIR_IMAGE);
  if (!index) await page.locator('button.q-row').first().click();
  const card = page.locator('.question-card .original');
  await expect(card).toHaveText(question);
  const readButton = page.getByRole('button', { name: '读题目和选项', exact: true });
  await expect(readButton).toBeEnabled();
  const spoken = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/speak' && r.request().method() === 'POST');
  await readButton.click();
  expect((await spoken).ok()).toBe(true);
  await expect(page.locator('.bubble')).toContainText(question.slice(0, 30));
  await page.getByRole('button', { name: '下一题', exact: true }).click();
  await expect(card).toHaveText(other);
  await page.screenshot({ path: info.outputPath('pair-' + width + '.png'), fullPage: true });
};

export const twoPassagesJourney = async (page: Page, info: TestInfo) => {
  const pair = JSON.parse(readFileSync(PAIR_TRUTH, 'utf8')) as { items: Array<{ question: string }> };
  const errors = consoleErrors(page);
  await page.goto('/read');
  let sockets = 0;
  page.on('websocket', () => { sockets++; });
  for (const [index, width] of [1280, 390].entries()) {
    await readOnePassage(page, info, index, width, pair.items[index].question, pair.items[1 - index].question);
    expect(sockets).toBe(0);
  }
  expect(errors).toEqual([]);
};
