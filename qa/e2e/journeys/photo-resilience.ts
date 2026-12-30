import { fileURLToPath } from 'node:url';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { injectMic } from './mic';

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

const noticeText = '没有听清你说的话，请再说一次。';
const prepareVoiceNotice = async (page: Page) => {
  const notice = Promise.withResolvers<() => void>();
  await page.routeWebSocket(/\/ws\/voice/, socket => {
    socket.connectToServer();
    notice.resolve(() => socket.send(JSON.stringify({ type: 'warning', message: noticeText })));
  });
  return { show: async () => (await notice.promise)() };
};

const startSlowTalk = async (page: Page, notice: Awaited<ReturnType<typeof prepareVoiceNotice>>) => {
  await page.goto('/talk');
  await page.getByRole('button', { name: '🎙️ 开始聊天' }).click();
  await expect(page.getByText('说吧，老师在听！')).toBeVisible();
  await notice.show();
  await expect(page.getByRole('status')).toHaveText(noticeText);
  await upload(page);
  await expect(page.getByRole('status')).toHaveText('喵老师在看你的作业…');
  await delayed(page);
};

export const slowTalkPhoto = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const notice = await prepareVoiceNotice(page);
  await step(page, info, 1, 'slow-full-page', () => startSlowTalk(page, notice));
  await step(page, info, 2, 'partial-page', async () => {
    await expect(page.locator('.talk-list li')).toHaveCount(5, { timeout: 25_000 });
    await expect(page.locator('ol.captions')).toContainText('第24题，请补拍。');
  });
  expect(errors).toEqual([]);
};
