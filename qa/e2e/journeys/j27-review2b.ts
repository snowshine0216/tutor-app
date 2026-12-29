import { expect, type Page, type TestInfo } from '@playwright/test';
import { addTask, bubbleFromApi, button } from './j27-helpers';
import { sheet, step } from './steps';

const checkGreetingOnFailedRename = async (page: Page, day: string, id: string) => {
  const expected = await bubbleFromApi(page, day);
  let aborted!: () => void; const hit = new Promise<void>((r) => { aborted = r; });
  await page.route('**/api/tasks?from=2028-09-11&to=2028-09-17', async (route) => {
    await new Promise((r) => setTimeout(r, 200)); await route.abort(); aborted();
  }, { times: 1 });
  await button(page, '家长：添加和修改').click();
  await page.getByRole('button', { name: '修改：J27 改名口算' }).click();
  await page.getByPlaceholder('例如：口算练习 1 页').fill('J27 新口算');
  await button(page, '保存').click();
  await expect(page.locator('.bubble')).not.toHaveText('今天没有任务。');
  await button(page, '月').click(); await hit;
  await expect(page.locator('.bubble')).not.toHaveText('今天没有任务。');
  await expect(page.getByText('有几天没加载好。')).toBeVisible();
  await button(page, '再试一次').click();
  await expect(page.locator('.bubble')).toHaveText(expected);
  await button(page, '日').click(); await button(page, '改好了').click(); void id;
};

const checkDiaryRefreshFailedWithCache = async (page: Page, day: string) => {
  expect((await page.request.put(`/api/diary/${day}`, { data: { text: '旧日记', base: 0, writer: 'init', seq: 1 } })).ok()).toBe(true);
  await page.goto('/today');
  await expect(page.getByRole('textbox', { name: '日记' })).toHaveValue('旧日记');
  await page.route('**/api/diary?from=2028-09-11&to=2028-09-17', (route) => route.abort(), { times: 1 });
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  const section = page.getByRole('region', { name: '日记' });
  await expect(section.getByText('日记没有加载出来。')).toBeVisible();
  await expect(section.getByRole('button', { name: '再试一次', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '日记' })).toHaveValue('旧日记');
  await expect(page.getByRole('textbox', { name: '日记' })).toBeEnabled();
  await section.getByRole('button', { name: '再试一次', exact: true }).click();
  await expect(section.getByText('日记没有加载出来。')).toHaveCount(0);
};

export const runB3AndN2 = async (page: Page, info: TestInfo) => {
  const day = '2028-09-12';
  const id = await addTask(page, 'J27 改名口算', day);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width: 1280, height: 800 });
  await step(page, info, 1, 'diary-failed-cache-usable-1280', () => checkDiaryRefreshFailedWithCache(page, day));
  await step(page, info, 2, 'greeting-not-zero-on-rename-1280', () => checkGreetingOnFailedRename(page, day, id));
};

const runDelayedMonthCheck = async (page: Page, card: ReturnType<Page['getByRole']>, requested: Promise<void>, release: () => void) => {
  await card.getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
  await requested;
  await button(page, '月').click(); await button(page, '日').click();
  await button(page, '家长：添加和修改').click(); await button(page, '＋ 添加任务').click();
  await page.getByPlaceholder('例如：口算练习 1 页').fill('周末读书');
  release(); await page.waitForTimeout(250);
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByPlaceholder('例如：口算练习 1 页')).toHaveValue('周末读书');
  await button(page, '取消').click(); await button(page, '改好了').click();
};

const checkSlowPhotoOverMonth = async (page: Page, title: string) => {
  const card = page.getByRole('article').filter({ hasText: title });
  await card.getByRole('button', { name: `记一记：${title}` }).click();
  const saved = page.waitForResponse((r) => r.url().includes('/photos') && r.request().method() === 'POST' && r.ok());
  await card.locator('input[type=file]').last().setInputFiles(sheet('sheet-1.png'));
  await saved;
  let release!: () => void, seen!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const requested = new Promise<void>((r) => { seen = r; });
  await page.route('**/api/photos/**', async (route) => { seen(); await gate; await route.continue().catch(() => undefined); });
  try { await runDelayedMonthCheck(page, card, requested, release); }
  finally { release(); await page.unroute('**/api/photos/**'); }
};

const checkTooManyPhotosInMonth = async (page: Page, title: string) => {
  const card = page.getByRole('article').filter({ hasText: title });
  await page.route('**/photos', async (route) => {
    await new Promise((r) => setTimeout(r, 200));
    await route.fulfill({ status: 409, contentType: 'application/json', body: '{"code":"too_many_photos"}' });
  }, { times: 1 });
  await card.locator('input[type=file]').last().setInputFiles(sheet('sheet-2.png'));
  await button(page, '月').click();
  const banner = page.locator('.today-unsaved');
  await expect(banner).toContainText('最多放 6 张。');
  await banner.getByRole('button', { name: '知道了', exact: true }).click();
  await expect(banner).toHaveCount(0);
};

const checkMicStopsOnMonth = async (page: Page) => {
  await button(page, '日').click();
  await button(page, '🎤 说日记').click();
  await expect(page.getByRole('region', { name: '日记' })).toContainText('正在听……慢慢说');
  await page.waitForTimeout(700);
  await button(page, '月').click();
  await expect(page.getByText('正在听……慢慢说')).toBeHidden();
  await expect(page.locator('.voice-banner, [role="status"]').filter({ hasText: '上一段话还没放好。' }).first()).toBeVisible();
};

export const runB7AndB8AndMic = async (page: Page, info: TestInfo) => {
  const day = '2028-10-10';
  await addTask(page, 'J27 慢查照片', day);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/today');
  await step(page, info, 1, 'slow-check-over-month-1280', () => checkSlowPhotoOverMonth(page, 'J27 慢查照片'));
  await step(page, info, 2, 'too-many-photos-month-1280', () => checkTooManyPhotosInMonth(page, 'J27 慢查照片'));
  await page.route('**/api/dictation', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ heard: '你好', text: '你好', corrected: false }),
  }));
  await step(page, info, 3, 'mic-stops-on-month-1280', () => checkMicStopsOnMonth(page));
};
