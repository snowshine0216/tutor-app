import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';

const worksheet = fileURLToPath(new URL('../../evals/grading/synthetic/photo-resilience/full-page.png', import.meta.url));
const upload = (page: Page) => page.locator('input[type=file]:not([capture])').setInputFiles(worksheet);
const delayed = (page: Page) => expect(page.getByRole('status')).toContainText('整页题目可能需要一分钟左右', { timeout: 17_000 });

const partialList = async (page: Page) => {
  await expect(page.getByRole('region', { name: '题目列表' })).toContainText('共 6 题', { timeout: 25_000 });
  await expect(page.getByText('第 24 题 · 没读清楚')).toBeVisible();
  await expect(page.getByText('第 24 题我没读清楚。拍近一点再拍这几题吧。', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /第 19 题/ }).click();
  await expect(page.getByText('第 1 / 5 题', { exact: false })).toBeVisible();
  await expect(page.locator('.question-card .original')).toHaveText('6 + 7 =');
  const desk = await page.locator('.photo-desk').boundingBox();
  const lesson = await page.locator('.read-along').boundingBox();
  expect(lesson!.x).toBeGreaterThan(desk!.x + desk!.width);
};

export const slowReadingPhoto = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'slow-full-page', async () => {
    await page.goto('/read');
    await upload(page);
    await expect(page.getByRole('status')).toHaveText('正在读题目和选项…');
    await delayed(page);
  });
  await step(page, info, 2, 'partial-page', () => partialList(page));
  expect(errors).toEqual([]);
};
