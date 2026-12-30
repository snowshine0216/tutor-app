import { expect, type Page } from '@playwright/test';
import { pickPhoto } from './steps';

const meaning = '汤姆有八张卡片，送出两张，还剩几张？';
const question = {
  n: 1, sentence: 'Tom has 8 cards. He gives away 2. How many remain?', meaning,
  keywords: [], options: [], prompt: '你能用减法吗？',
};

export const englishMathJourney = async (page: Page) => {
  await page.route('**/api/read', (route) => route.fulfill({ json: { id: 'math', subject: 'math', questions: [question] } }));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.locator('.question-card .original')).toHaveText(question.sentence);
    await expect(page.getByText(meaning, { exact: true })).toHaveCount(0);
    await expect(page.getByText(question.prompt)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '读题目和选项' })).toBeVisible();
    await expect(page.getByRole('button', { name: '帮我读懂' })).toBeVisible();
    await expect(page.getByRole('button', { name: '听中文题意' })).toHaveCount(0);
  }
  await page.route('**/api/read', (route) => route.abort());
  await page.getByRole('button', { name: '重新识别' }).click();
  await expect(page.getByRole('alert')).toContainText('连不上服务器');
  await expect(page.getByRole('alert')).toHaveClass(/alert-banner/);
};
