import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { addTask, bubbleFromApi, button, dayAriaFromApi, noSideScroll, rangeSummary, tapSizesOk } from './j27-helpers';
import { runFormAndPlus1280, runPhotoAndRepeat1280, runRepairs390 } from './j27-repairs';
import { checkTabKeepsForm, runB2B6N3, runRevisitAnd820 } from './j27-review2';
import { runB3AndN2, runB7AndB8AndMic } from './j27-review2b';
import { consoleErrors, step } from './steps';

test.use({ timezoneId: 'Asia/Singapore', launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

const runRootAndZoom = async (page: Page, info: TestInfo) => {
  const weekText = await rangeSummary(page, '2027-04-12', '2027-04-14');
  const monLabel = await dayAriaFromApi(page, '2027-04-12', '4月12日 星期一');
  const bubble = await bubbleFromApi(page, '2027-04-14');
  await step(page, info, 1, 'open-root-1280', async () => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('tab').first()).toHaveText('今天');
    await expect(page.getByText(bubble)).toBeVisible();
    await expect(button(page, '放大：看一天')).toBeDisabled();
  });
  await step(page, info, 2, 'week-view-1280', async () => {
    await button(page, '缩小：看更多天').click();
    await expect(page.getByText(weekText)).toBeVisible();
    await expect(page.getByRole('button', { name: monLabel })).toBeVisible();
    await expect(page.getByText('📔 星期一去了图书馆。')).toBeVisible();
  });
};

const runMonthAndFuture = async (page: Page, info: TestInfo) => {
  const monthText = await rangeSummary(page, '2027-04-01', '2027-04-14');
  await step(page, info, 3, 'month-view-1280', async () => {
    await button(page, '缩小：看更多天').click();
    await expect(button(page, '缩小：看更多天')).toBeDisabled();
    await expect(page.getByRole('heading', { name: '2027年4月' })).toBeVisible();
    await expect(page.getByText(monthText)).toBeVisible();
    await page.getByRole('tab', { name: '检查作业', exact: true }).click();
    await page.getByRole('tab', { name: '今天', exact: true }).click();
    await expect(button(page, '月')).toHaveAttribute('aria-pressed', 'true');
  });
  await step(page, info, 4, 'future-month-1280', async () => {
    await button(page, '后一月 ›').click();
    await expect(page.getByRole('heading', { name: '2027年5月' })).toBeVisible();
    await expect(page.getByText('还没到呢。')).toBeVisible();
    await button(page, '回到今天').click();
    await expect(button(page, '日')).toHaveAttribute('aria-pressed', 'true');
  });
};

const tapMonthDay = async (page: Page) => {
  const monthText = await rangeSummary(page, '2027-07-01', '2027-07-21');
  const tueLabel = await dayAriaFromApi(page, '2027-07-20', '7月20日 星期二');
  await button(page, '月').click();
  await expect(page.getByText(monthText)).toBeVisible();
  await noSideScroll(page); await tapSizesOk(page);
  await page.getByRole('button', { name: tueLabel }).click();
  await expect(page.getByRole('heading', { name: '7月20日 星期二' })).toBeVisible();
};

const runSync390 = async (page: Page, info: TestInfo) => {
  await step(page, info, 1, 'mark-done-390', async () => {
    await button(page, '标记完成：J27 跳绳').click();
    await page.locator('.today-section-toggle').filter({ hasText: '已完成' }).click();
    await button(page, '记一记：J27 跳绳').click(); await button(page, '30 分钟').click();
    await expect(page.getByRole('article').filter({ hasText: 'J27 跳绳' }).getByRole('status')).toHaveText('已保存');
    await noSideScroll(page);
  });
  const weekText = await rangeSummary(page, '2027-07-19', '2027-07-21');
  await step(page, info, 2, 'week-after-mark-390', async () => {
    await button(page, '周').click();
    await expect(page.getByText(weekText)).toBeVisible();
    await noSideScroll(page); await tapSizesOk(page);
  });
  await step(page, info, 3, 'month-tap-day-390', () => tapMonthDay(page));
};

const checkUnsavedDiary = async (page: Page, today: string) => {
  await button(page, '日').click();
  await page.route(`**/api/diary/${today}`, (route) => route.abort(), { times: 1 });
  await page.getByRole('textbox', { name: '日记' }).fill('切到月视图前写的字');
  await button(page, '月').click();
  await expect(page.getByText('6月15日的日记还没保存。')).toBeVisible();
  await expect(page.getByRole('button', { name: /^6月15日 星期二，任务 .*，有日记$/ })).toBeVisible();
  await button(page, '日').click();
  await expect(page.getByRole('textbox', { name: '日记' })).toHaveValue('切到月视图前写的字');
};

const runFailedAndUnsaved = async (page: Page, info: TestInfo, today: string) => {
  const monthText = await rangeSummary(page, '2027-06-01', today);
  await step(page, info, 1, 'failed-month-week-1280', async () => {
    await button(page, '月').click();
    await expect(page.getByText('有几天没加载好。')).toBeVisible();
    await expect(page.getByText(/到今天为止/)).toHaveCount(0);
    await button(page, '再试一次').click();
    await expect(page.getByText(monthText)).toBeVisible();
  });
  await step(page, info, 2, 'unsaved-diary-across-month-1280', () => checkUnsavedDiary(page, today));
};

test('J27 opens root on 今天 with week and month totals', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const id = await addTask(page, 'J27 每天口算', '2027-04-12', 'daily', '2027-04-16');
  expect((await page.request.put(`/api/tasks/${id}/days/2027-04-12`, { data: { done: true, minutes: 20 } })).ok()).toBe(true);
  expect((await page.request.put('/api/diary/2027-04-12', { data: { text: '星期一去了图书馆。', base: 0, writer: 'j27', seq: 1 } })).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2027-04-14T10:00:00+08:00'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await runRootAndZoom(page, info);
  await runMonthAndFuture(page, info);
  expect(errors).toEqual([]);
});

test('J27 syncs a done mark to week and month and taps a day from month at 390px', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await addTask(page, 'J27 跳绳', '2027-07-21');
  await page.clock.setFixedTime(new Date('2027-07-21T10:00:00+08:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/today');
  await runSync390(page, info);
  expect(errors).toEqual([]);
});

test('J27 shows retry without zeros on a failed week and keeps unsaved diary across month view', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await page.clock.setFixedTime(new Date('2027-06-15T10:00:00+08:00'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/tasks?from=2027-05-31&to=2027-06-06', (route) => route.abort(), { times: 1 });
  await page.goto('/today');
  await runFailedAndUnsaved(page, info, '2027-06-15');
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
  ]);
});

test('J27 keeps form text over zoom changes and restores focus on plus and day open at 1280px', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await page.clock.setFixedTime(new Date('2027-10-12T10:00:00+08:00'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/today');
  await runFormAndPlus1280(page, info);
  expect(errors).toEqual([]);
});

test('J27 names a failed photo in month and refreshes month total after adding a repeating task at 1280px', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runPhotoAndRepeat1280(page, info);
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
  ]);
});

test('J27 preserves form, names failed photo, refreshes repeating total and restores focus at 390px', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runRepairs390(page, info);
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
  ]);
});

test('J27 keeps a changed parent form across tab switches at 1280 and 390px', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'tab-keeps-form-1280', () => checkTabKeepsForm(page, 1280, '2028-06-14', '周末读书'));
  await step(page, info, 2, 'tab-keeps-form-390', () => checkTabKeepsForm(page, 390, '2028-06-21', '手机读书'));
  expect(errors).toEqual([]);
});

test('J27 keeps refused form across zoom, names 601 minutes and expands more notices', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runB2B6N3(page, info);
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
  ]);
});

test('J27 hides day cards in week/month, updates revisited month and renders 820px views', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runRevisitAnd820(page, info);
  expect(errors).toEqual([]);
});

test('J27 keeps greeting off zero on failed rename and shows cached diary retry banner', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runB3AndN2(page, info);
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED',
  ]);
});

test('J27 cancels slow check over month, shows 6-photo limit in month and stops mic on zoom', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await runB7AndB8AndMic(page, info);
  expect(errors).toEqual([
    expect.stringMatching(/^HTTP 409 .*\/photos$/), 'console: Failed to load resource: the server responded with a status of 409 (Conflict)',
  ]);
});
