import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { injectMic, sayLine } from './mic';

export const FRUIT = 'Amy likes oranges very much. What fruit does Amy like? ___';
export const NEXT = 'Lucy washes her hands before dinner. What does Lucy do before dinner? ___';
const photo = fileURLToPath(new URL('../../evals/grading/synthetic/s19-english-fills.png', import.meta.url));

type Attempt = { question: string; student: string; right: boolean; failCount: number; id: string };
export const attempts = async (page: Page): Promise<Attempt[]> =>
  (await (await page.request.get('/api/attempts?subject=english&size=100')).json()).rows;
const starts = (page: Page): Promise<number> => page.evaluate('window.__qaPlaybackStarts');

export const prepareReadingActions = async (page: Page) => {
  await injectMic(page);
  // Observe actual speaker-bound source starts without changing audio data or scheduling.
  await page.addInitScript(`(() => {
    window.__qaPlaybackStarts = 0;
    const speakers = new WeakSet();
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(destination, ...rest) {
      if (this instanceof AudioBufferSourceNode && destination instanceof AudioDestinationNode) speakers.add(this);
      return connect.call(this, destination, ...rest);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (speakers.has(this)) window.__qaPlaybackStarts += 1;
      return start.apply(this, args);
    };
  })();`);
};

export const open = async (page: Page) => {
  await page.goto('/read');
  await page.getByLabel('想看哪一题？').fill('第4题');
  await page.locator('input[type=file]:not([capture])').setInputFiles(photo);
  await expect(page.locator('.question-card .original')).toHaveText(FRUIT);
  await page.getByLabel(/自动模式/).check();
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
};

export const turn = async (page: Page, clip: string, expected: string | RegExp, question = FRUIT) => {
  const before = await starts(page);
  await sayLine(page, clip);
  await expect.poll(() => starts(page)).toBe(before + 1);
  await expect(page.locator('.follow-up [aria-live="polite"] > div').last()).toContainText(expected);
  await expect(page.locator('.question-card .original')).toHaveText(question);
  await page.waitForTimeout(150); // expose a second provider/controlled playback after the expected start
  expect(await starts(page)).toBe(before + 1);
};

