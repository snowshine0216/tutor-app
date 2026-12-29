import { expect, type Page, type TestInfo } from '@playwright/test';
import { pickPhoto, viewportStep } from './steps';
import { injectMic, sayLine } from './mic';
import { attempts } from './reading-actions';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const write = "Okay, write it down! We'll check when the page is done.";
const replies = (page: Page) => page.locator('.follow-up [aria-live="polite"] > div');

const askText = async (page: Page, text: string) => {
  const asked = page.waitForResponse((r) => r.url().endsWith('/api/read/ask'));
  const input = page.getByLabel('继续提问');
  await input.fill(text);
  await button(page, '提问').click();
  expect((await asked).ok()).toBe(true);
  await expect(input).toHaveValue('');
  await expect(replies(page).last()).toContainText(write);
};

const answers = async (page: Page) => {
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await button(page, '下一题').click();
  await askText(page, 'apple');
  await askText(page, 'cat');
  await button(page, '语音追问').click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  for (const count of [3, 4]) {
    await sayLine(page, 'thirteen.wav');
    await expect(replies(page).filter({ hasText: write })).toHaveCount(count);
  }
  await button(page, '结束语音').click();
};

export const firstMisses = async (page: Page, info: TestInfo) => {
  await injectMic(page);
  for (const width of [1280, 390]) {
    const before = await attempts(page);
    await page.setViewportSize({ width, height: 844 });
    await viewportStep(page, info, 8, 'first-answer', () => answers(page));
    await viewportStep(page, info, 9, 'dashboard', async () => {
      await page.goto('/parent/dashboard?subject=english&result=wrong');
      expect(await attempts(page)).toEqual(before);
    });
  }
};
