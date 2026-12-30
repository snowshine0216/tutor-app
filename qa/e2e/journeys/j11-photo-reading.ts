import { expect, type Page, type TestInfo } from '@playwright/test';
import { figuresOffResponse, consoleErrors, pickPhoto, step } from './steps';
import { expectReceipt } from './reading-receipts';
import { practiceFromSavedWord, reviewSavedWord } from './j11-notebook';

const controls = (page: Page) => (name: string) => page.getByRole('button', { name, exact: true });

const photo = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 1, 'photo', async () => {
    await page.goto('/read');
    await figuresOffResponse(page, '/api/read', () => pickPhoto(page, 'sheet-7.png'));
    await expect(page.getByText('先学知识点', { exact: false })).toBeVisible(); // F4 (R61): the knowledge box comes first
    await expect(page.getByText('连线题就是把左边的词')).toBeVisible();
    await expect(button('读原文')).toHaveClass(/\bpri\b/); // highlighted 读原文
    await button('学会了，看题目').click();
    await expect(page.getByText('第 1 / 2 题')).toBeVisible(); // D67: every question on the photo
    await expect(button('b. a fruit')).toBeVisible(); // the options are open, not folded away
    await expect(page.locator('.bubble')).toContainText('Draw a line from each word to what it means. b. a fruit. a. a pet.'); // read on the tap
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0); // 视频小演示 is off by default (B2)
    await page.getByLabel('开启视频讲解').check();
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toBeVisible();
    await page.getByLabel('开启视频讲解').uncheck();
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0);
  });
};

const sentenceHelp = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 2, 'sentence', async () => {
    await button('帮我读懂').click();
    await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
    await expect(page.getByText('把每个单词和它的意思用线连起来。')).toHaveCount(0);
    await expectReceipt(page, 'none');
    const history = await (await page.request.get('/api/attempts?result=wrong&size=50')).json();
    expect(history.rows).not.toContainEqual(expect.objectContaining({ question: 'Draw a line from each word to what it means.' }));
    await button('记为生词 a fruit').click();
    await expect(page.getByText(/已记入知识库/)).toBeVisible();
    await page.getByRole('button', { name: /^记为待复习题/ }).click();
    await expect(page.locator('.study-later .receipt .ok')).toHaveText('已手动加入学习情况');
    await expect(page.locator('.study-later .receipt-count')).toHaveText('（第 1 次）');
  });
};

const nextQuestion = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 3, 'next-question', async () => {
    await button('下一题').click();
    await expect(page.locator('.question-card h3 small')).toHaveText('第 2 / 2 题 · 纸上第 2(1) 题'); // D71: the paper's sub-question label
    await expect(page.locator('.question-card .original')).toHaveText(['Which one is a pet?']); // question 1 is gone
    await expect(page.locator('.bubble')).toContainText('Which one is a pet? cat. apple.');
    await expect(button('下一题')).toHaveCount(0); // the last question
    await expect(page.getByRole('region', { name: '帮我读懂' })).toHaveCount(0); // closed when the question changed
  });
};

const retry = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 5, 'retry-phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel('想看哪一题？').fill('第2题');
    await button('重新识别').click();
    await expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?'); // the question she asked for opens directly
    await button('帮我读懂').click();
    await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
};

export const photoReading = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await photo(page, info);
  await expect(controls(page)('看关键词')).toHaveCount(0);
  await sentenceHelp(page, info);
  const knowledge = await (await page.request.get('/api/knowledge')).json();
  expect(knowledge.entries.some((e: { topic: string }) => e.topic.includes('Draw a line'))).toBe(false);
  await nextQuestion(page, info);
  await retry(page, info);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  await step(page, info, 6, 'notebook', () => reviewSavedWord(page));
  await step(page, info, 7, 'word-practice', () => practiceFromSavedWord(page));
  expect(errors).toEqual([]);
};
