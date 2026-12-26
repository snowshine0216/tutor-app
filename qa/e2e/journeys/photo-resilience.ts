import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { injectMic } from './mic';

const worksheet = fileURLToPath(new URL('../../evals/grading/synthetic/photo-resilience/full-page.png', import.meta.url));
const upload = (page: Page) => page.locator('input[type=file]:not([capture])').setInputFiles(worksheet);
const delayed = (page: Page) => expect(page.getByRole('status')).toContainText('整页题目可能需要一分钟左右', { timeout: 17_000 });

export const slowReadingPhoto = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'slow-full-page', async () => {
    await page.goto('/read');
    await upload(page);
    await expect(page.getByRole('status')).toHaveText('正在读题目和选项…');
    await delayed(page);
  });
  await step(page, info, 2, 'partial-page', async () => {
    await expect(page.getByText('第 1 / 5 题', { exact: false })).toBeVisible();
    await expect(page.getByText('第 24 题。拍近一点再拍这几题。', { exact: false })).toBeVisible();
    await expect(page.locator('.question-card .original')).toHaveText('6 + 7 =');
  });
  expect(errors).toEqual([]);
};

export const slowTalkPhoto = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await step(page, info, 1, 'slow-full-page', async () => {
    await page.goto('/talk');
    await page.getByRole('button', { name: '🎙️ 开始聊天' }).click();
    await expect(page.getByText('说吧，老师在听！')).toBeVisible();
    await upload(page);
    await expect(page.getByRole('status')).toHaveText('喵老师在看你的作业…');
    await delayed(page);
  });
  await step(page, info, 2, 'partial-page', async () => {
    await expect(page.locator('.talk-list li')).toHaveCount(5);
    await expect(page.locator('ol.captions')).toContainText('第24题，请补拍。');
  });
  expect(errors).toEqual([]);
};
