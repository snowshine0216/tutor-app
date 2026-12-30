import { expect, type Page, type TestInfo } from '@playwright/test';
import { figuresOffResponse, consoleErrors, pickPhoto, step } from './steps';
import { injectMic } from './mic';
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

const typedHelp = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 2, 'sentence', async () => {
    await button('帮我读懂').click();
    await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
    await expect(page.getByText('把每个单词和它的意思用线连起来。')).toHaveCount(0);
    await page.getByLabel('继续提问').fill('each 是什么意思？');
    await button('提问').click();
    await expect(page.getByText(/each 是每一个/)).toBeVisible();
    await expectReceipt(page, 'none');
    const history = await (await page.request.get('/api/attempts?result=wrong&size=50')).json();
    expect(history.rows).not.toContainEqual(expect.objectContaining({ question: 'Draw a line from each word to what it means.' }));
    await button('记为生词 each').click();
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
    const asked = page.waitForRequest(r => r.url().endsWith('/api/read/ask'));
    await page.getByLabel('继续提问').fill('cat 对吗？');
    await button('提问').click();
    expect((await asked).postDataJSON()).toMatchObject({ n: 2, question: 'cat 对吗？' }); // D69: the question on screen
    await expect(page.getByText("Let's finish this page first, then check it together, okay?")).toBeVisible();
    await expect(page.getByText(/Shall we do the next one|Do you understand/)).toHaveCount(0); // completed final item
  });
};

const voice = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 4, 'voice', async () => {
    await expect(button('语音追问')).toHaveClass(/\bpri\b/); // highlighted 语音追问
    await page.getByLabel(/自动模式/).check();
    const socket = page.waitForEvent('websocket');
    await button('语音追问').click();
    expect((await socket).url()).toMatch(/\/ws\/voice\?reading=[^&]+&q=2&auto=1$/); // D70 + auto mode
    await expect(button('语音追问')).toBeDisabled(); // disabled automatically while in talking mode
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('结束语音').click();
    await page.getByLabel(/自动模式/).uncheck();
  });
};

const retry = async (page: Page, info: TestInfo) => {
  const button = controls(page);
  await step(page, info, 5, 'retry-phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel('想看哪一题？').fill('第2题');
    await button('重新识别').click();
    await button('学会了，看题目').click();
    await expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?'); // the question she asked for comes first
    await button('语音追问').click();
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('下一题').click(); // D70: while the chat is live the voice tutor reads the next question, not the page
    await expect(page.getByText(/Question one\. Draw a line from each word/)).toBeVisible();
    await expect(page.locator('.bubble')).toContainText('Which one is a pet?');
    await button('结束语音').click();
    await button('帮我读懂').click();
    await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
};

export const photoReading = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await photo(page, info);
  await expect(controls(page)('看关键词')).toHaveCount(0);
  await typedHelp(page, info);
  const knowledge = await (await page.request.get('/api/knowledge')).json();
  expect(knowledge.entries.some((e: { topic: string }) => e.topic.includes('Draw a line'))).toBe(false);
  await nextQuestion(page, info);
  await voice(page, info);
  await retry(page, info);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  await step(page, info, 6, 'notebook', () => reviewSavedWord(page));
  await step(page, info, 7, 'word-practice', () => practiceFromSavedWord(page));
  expect(errors).toEqual([]);
};
