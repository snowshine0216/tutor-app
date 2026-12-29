import { expect, type Page, type TestInfo } from '@playwright/test';
import { addTask, button, noSideScroll, rangeSummary } from './j27-helpers';
import { step } from './steps';

export const checkTabKeepsForm = async (page: Page, width: number, day: string, draft: string) => {
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
  await page.goto('/today');
  await button(page, '家长：添加和修改').click(); await button(page, '＋ 添加任务').click();
  const title = page.getByPlaceholder('例如：口算练习 1 页');
  await title.fill(draft); await button(page, '月').click();
  if (width === 390) await noSideScroll(page);
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await expect(page.getByText(`「${draft}」没有保存好。`)).toBeVisible();
  await button(page, '打开').click();
  await expect(button(page, '日')).toHaveAttribute('aria-pressed', 'true');
  await expect(title).toHaveValue(draft);
  await button(page, '取消').click(); await button(page, '不要了').click(); await button(page, '改好了').click();
};

const checkRefusedFormAcrossZoom = async (page: Page) => {
  await page.route('**/api/tasks', (route) => route.request().method() === 'POST' ? route.abort() : route.continue(), { times: 1 });
  await button(page, '家长：添加和修改').click(); await button(page, '＋ 添加任务').click();
  const title = page.getByPlaceholder('例如：口算练习 1 页');
  await title.fill('周末读书'); await button(page, '保存').click();
  await expect(page.getByText('没有保存好。请再试一次。')).toBeVisible();
  await button(page, '周').click();
  await expect(page.getByText('「周末读书」没有保存好。')).toBeVisible();
  await button(page, '月').click();
  await expect(page.getByText('「周末读书」没有保存好。')).toBeVisible();
  await button(page, '打开').click();
  await expect(button(page, '日')).toHaveAttribute('aria-pressed', 'true');
  await expect(title).toHaveValue('周末读书');
  await expect(page.getByText('没有保存好。请再试一次。')).toBeVisible();
  await button(page, '取消').click(); await button(page, '改好了').click();
};

const checkInvalidMinutesNotice = async (page: Page, title: string) => {
  const card = page.getByRole('article').filter({ hasText: title });
  await card.getByRole('button', { name: `记一记：${title}` }).click();
  await card.getByRole('textbox', { name: '用时（分钟）' }).fill('601');
  await expect(card.getByText('请填 1 到 600 的整数。')).toBeVisible();
  await button(page, '周').click();
  await expect(page.getByText(`「${title}」的用时还没保存。`)).toBeVisible();
  await button(page, '月').click();
  await expect(page.getByText(`「${title}」的用时还没保存。`)).toBeVisible();
  await button(page, '日').click();
  await card.getByRole('textbox', { name: '用时（分钟）' }).fill('');
};

const checkExpandMoreNotices = async (page: Page) => {
  await button(page, '家长：添加和修改').click();
  for (const n of [1, 2, 3, 4]) {
    await button(page, '＋ 添加任务').click();
    await page.getByPlaceholder('例如：口算练习 1 页').fill(`草稿${n}`);
    await button(page, '‹ 前一天').click();
  }
  const more = button(page, '还有 1 条');
  await expect(more).toBeVisible();
  await more.click();
  for (const n of [1, 2, 3, 4]) await expect(page.getByText(`「草稿${n}」没有保存好。`)).toBeVisible();
};

export const runB2B6N3 = async (page: Page, info: TestInfo) => {
  const day = '2028-07-12';
  await addTask(page, 'J27 用时口算', day);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/today');
  await step(page, info, 1, 'refused-form-across-zoom-1280', () => checkRefusedFormAcrossZoom(page));
  await step(page, info, 2, 'invalid-minutes-notice-1280', () => checkInvalidMinutesNotice(page, 'J27 用时口算'));
  await step(page, info, 3, 'expand-more-notices-1280', () => checkExpandMoreNotices(page));
};

const assertCardsHidden = async (page: Page) => {
  await expect(page.locator('.today-day-content')).toBeHidden();
  await expect(page.locator('.today-day-content article:visible')).toHaveCount(0);
  await expect(page.locator('.today-day-content textarea:visible')).toHaveCount(0);
};

const checkRevisitMonth = async (page: Page, day: string, before: string) => {
  await addTask(page, 'J27 别处加的', '2028-08-03');
  expect((await page.request.put('/api/diary/2028-08-02', { data: { text: '别处日记', base: 0, writer: 'other', seq: 1 } })).ok()).toBe(true);
  await button(page, '后一月 ›').click();
  await expect(page.getByRole('heading', { name: '2028年9月' })).toBeVisible();
  await button(page, '‹ 前一月').click();
  const after = await rangeSummary(page, '2028-08-01', day);
  expect(after).not.toBe(before);
  await expect(page.getByText(after)).toBeVisible();
};

export const runRevisitAnd820 = async (page: Page, info: TestInfo) => {
  const day = '2028-08-15';
  await addTask(page, 'J27 初始任务', day);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width: 820, height: 1080 });
  await page.goto('/today');
  await step(page, info, 1, 'day-820', () => expect(page.getByText('J27 初始任务')).toBeVisible());
  await step(page, info, 2, 'week-820', async () => { await button(page, '周').click(); await assertCardsHidden(page); });
  const before = await rangeSummary(page, '2028-08-01', day);
  await step(page, info, 3, 'month-820', async () => { await button(page, '月').click(); await assertCardsHidden(page); await expect(page.getByText(before)).toBeVisible(); });
  await step(page, info, 4, 'revisit-month-fresh-820', () => checkRevisitMonth(page, day, before));
};
