import { expect, type Page, type TestInfo } from '@playwright/test';
import { injectMic, sayLine } from './mic';
import { consoleErrors, pickPhoto, viewportStep } from './steps';
import { attempts } from './reading-actions';

const WRITE = "Okay, write it down! We'll check when the page is done.";
const CHECK = "Let's finish this page first, then check it together, okay?";
const FIRST = 'Which one is a pet?';
const NEXT = 'Draw a line from each word to what it means.';
const reply = (page: Page) => page.locator('.follow-up [aria-live="polite"] > div').last();
const question = (page: Page) => page.locator('.question-card .original');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const open = async (page: Page) => {
  await page.goto('/read');
  await page.getByLabel('想看哪一题？').fill('第2题');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await expect(question(page)).toHaveText(FIRST);
  await expect(button(page, '语音追问')).toBeEnabled();
};

const type = async (page: Page, text: string) => {
  const input = page.getByLabel('继续提问');
  await input.fill(text);
  await input.press('Enter');
  await expect(input).toHaveValue('');
};

const typed = async (page: Page, info: TestInfo) => {
  await open(page);
  await viewportStep(page, info, 1, 'typed-answer', async () => {
    await type(page, 'cat');
    await expect(reply(page)).toContainText(WRITE);
  });
  await viewportStep(page, info, 2, 'typed-check', async () => {
    await type(page, '这个答案对吗');
    await expect(reply(page)).toContainText(CHECK);
  });
  await viewportStep(page, info, 3, 'typed-next', async () => {
    await type(page, '下一题');
    await expect(question(page)).toHaveText(NEXT);
  });
};

const voice = async (page: Page, info: TestInfo) => {
  await open(page);
  await button(page, '语音追问').click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  await viewportStep(page, info, 4, 'voice-answer', async () => {
    await sayLine(page, 'read.wav');
    await expect(reply(page)).toContainText(WRITE);
  });
  await viewportStep(page, info, 5, 'voice-check', async () => {
    await sayLine(page, 'thirteen.wav');
    await expect(reply(page)).toContainText(CHECK);
  });
  await viewportStep(page, info, 6, 'voice-next', async () => {
    await sayLine(page, 'thirteen.wav');
    await expect(question(page)).toHaveText(NEXT);
  });
  await button(page, '结束语音').click();
};

export const noJudging = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const before = await attempts(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await typed(page, info);
    await voice(page, info);
  }
  expect(await attempts(page)).toEqual(before);
  expect(errors).toEqual([]);
};
