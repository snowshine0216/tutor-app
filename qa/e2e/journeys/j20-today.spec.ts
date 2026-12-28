import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, step } from './steps';

const monday = '2026-12-28';
const oneOff = 'J20 口算练习';
const daily = 'J20 每天读书';
const travel = 'J20 每天听写';
const retryTitle = 'J20 重试备注';
const tabTitle = 'J20 切换标签';
const note = '第三题有点难，我想了很久。';

test.use({ timezoneId: 'Asia/Singapore' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00+08:00'));
});
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const mark = (page: Page, title: string, done = false) => button(page, `${done ? '取消完成' : '标记完成'}：${title}`);
const card = (page: Page, title: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const open = (page: Page, title: string) => card(page, title).getByRole('button', { name: '记一记' }).click();
const noteBox = (page: Page, title: string) => card(page, title).getByRole('textbox', { name: '备注' });
const saved = (page: Page, title: string) => expect(card(page, title).getByRole('status')).toHaveText('已保存');

const add = async (page: Page, title: string, repeat: 'none' | 'daily' = 'none', startDay = monday) => {
  const res = await page.request.post('/api/tasks', { data: { title, repeat, startDay, subject: 'math' } });
  expect(res.ok()).toBe(true);
  return (await res.json() as { id: string }).id;
};

const counts = async (page: Page) => {
  const res = await page.request.get('/api/tasks?from=2026-12-28&to=2026-12-29');
  expect(res.ok()).toBe(true);
  const { days } = await res.json() as { days: { tasks: { done: boolean }[] }[] };
  const [today, tomorrow] = days.map(({ tasks }) => ({ all: tasks.length, done: tasks.filter((t) => t.done).length }));
  return { today: today!, tomorrow: tomorrow! };
};

const mondayButton = (page: Page, tally: { all: number; done: number }) =>
  button(page, `12月28日 星期一，任务 ${tally.done}/${tally.all}`);

const expectRecord = async (page: Page, title: string, done: boolean) => {
  await expect(mark(page, title, done)).toHaveAttribute('aria-pressed', String(done));
  if (!(await noteBox(page, title).isVisible())) await open(page, title);
  await expect(card(page, title).getByRole('textbox', { name: '用时（分钟）' })).toHaveValue('20');
  await expect(card(page, title).getByRole('button', { name: '🤔 有点难' })).toHaveAttribute('aria-pressed', 'true');
  await expect(noteBox(page, title)).toHaveValue(note);
};
const noHorizontalScroll = async (page: Page) => {
  expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
};

test('J20 saves done, time, difficulty and note through reload and undo', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await add(page, oneOff);
  await add(page, daily, 'daily', monday);
  const baseline = await counts(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/check$/);
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await step(page, info, 1, 'open-today-820', () => checkCalendar(page, baseline));
  await step(page, info, 2, 'record-task-820', () => record(page, baseline.today));
  await page.setViewportSize({ width: 390, height: 844 });
  await step(page, info, 3, 'record-after-reload-390', async () => { await reloadRecord(page, true); });
  await step(page, info, 4, 'undo-and-reload', () => undo(page, baseline.today));
  expect(errors).toEqual([]);
});

const checkCalendar = async (page: Page, { today, tomorrow }: Awaited<ReturnType<typeof counts>>) => {
  await expect(mondayButton(page, today)).toHaveAttribute('aria-current', 'date');
  await expect(button(page, `12月29日 星期二，任务 ${tomorrow.done}/${tomorrow.all}`)).toContainText(`${tomorrow.all} 项`);
  await expect(page.getByText(`今天有 ${today.all} 件事，已经做完 ${today.done} 件。`)).toBeVisible();
};

const record = async (page: Page, tally: { all: number; done: number }) => {
  await mark(page, oneOff).click();
  const detail = card(page, oneOff);
  await detail.getByRole('button', { name: '20 分钟', exact: true }).click();
  await detail.getByRole('button', { name: '🤔 有点难' }).click();
  await noteBox(page, oneOff).fill(note);
  await noteBox(page, oneOff).blur();
  await saved(page, oneOff);
  await expect(mondayButton(page, { ...tally, done: tally.done + 1 })).toBeVisible();
};

const reloadRecord = async (page: Page, done: boolean) => {
  await page.reload();
  await expectRecord(page, oneOff, done);
  await noHorizontalScroll(page);
};

const undo = async (page: Page, tally: { all: number; done: number }) => {
  await mark(page, oneOff, true).click();
  await expect(noteBox(page, oneOff)).toBeVisible();
  await saved(page, oneOff);
  await reloadRecord(page, false);
  await expect(mondayButton(page, tally)).toBeVisible();
};

const isolatedDay = async (page: Page, title: string, bubble: string) => {
  await expect(page.getByRole('heading', { name: /这天的任务/ })).toBeVisible();
  await expect(mark(page, title)).toBeVisible();
  await open(page, title);
  await expect(noteBox(page, title)).toHaveValue('');
  await expect(card(page, title).getByRole('textbox', { name: '用时（分钟）' })).toHaveValue('');
  await expect(page.locator('.bubble')).toHaveText(bubble);
};

const nextWeek = async (page: Page, bubble: string) => {
  await button(page, '回到今天').click();
  await page.getByRole('button', { name: /^1月3日 星期日，任务 / }).click();
  await button(page, '后一天 ›').click();
  await expect(page.getByRole('heading', { name: '1月4日 星期一' })).toBeVisible();
  await isolatedDay(page, travel, bubble);
  await button(page, '回到今天').click();
  await expect(mark(page, travel, true)).toBeVisible();
};

test('J20 visits last week and next week with separate daily records', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await add(page, travel, 'daily', '2026-12-21');
  await page.goto('/today');
  await step(page, info, 1, 'start-daily-record', async () => {
    await mark(page, travel).click();
    await noteBox(page, travel).fill(note);
    await noteBox(page, travel).blur();
    await saved(page, travel);
  });
  const bubble = await page.locator('.bubble').innerText();
  await step(page, info, 2, 'last-week', async () => {
    await button(page, '‹ 前一天').click();
    await expect(page.getByRole('heading', { name: '12月27日 星期日' })).toBeVisible();
    await isolatedDay(page, travel, bubble);
  });
  await step(page, info, 3, 'next-week-and-back', () => nextWeek(page, bubble));
  expect(errors).toEqual([]);
});

test('J20 keeps a failed note and saves it on retry', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const id = await add(page, retryTitle);
  await page.route(`**/api/tasks/${id}/days/${monday}`, (route) => route.abort(), { times: 1 });
  await page.goto('/today');
  await step(page, info, 1, 'note-failed', async () => {
    await open(page, retryTitle);
    await noteBox(page, retryTitle).fill(note);
    await noteBox(page, retryTitle).blur();
    await expect(card(page, retryTitle).getByRole('status')).toHaveText('没保存。');
    await expect(noteBox(page, retryTitle)).toHaveValue(note);
  });
  await step(page, info, 2, 'retry-and-reload', () => retryNote(page));
  expect(errors).toEqual([
    expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/),
    'console: Failed to load resource: net::ERR_FAILED',
  ]);
});
const retryNote = async (page: Page) => {
  await card(page, retryTitle).getByRole('button', { name: '再试一次' }).click();
  await saved(page, retryTitle);
  await page.reload();
  await open(page, retryTitle);
  await expect(noteBox(page, retryTitle)).toHaveValue(note);
};

test('J20 flushes a note on app tab change and keeps it through reload', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const id = await add(page, tabTitle);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/today');
  await step(page, info, 1, 'switch-away-and-back-390', () => switchAway(page, id));
  await step(page, info, 2, 'note-after-reload-390', async () => {
    await page.reload();
    await open(page, tabTitle);
    await expect(noteBox(page, tabTitle)).toHaveValue(note);
    await noHorizontalScroll(page);
  });
  await step(page, info, 3, 'save-when-hidden-390', () => hideWithNote(page, id));
  expect(errors).toEqual([]);
});
const switchAway = async (page: Page, id: string) => {
  await open(page, tabTitle);
  const response = page.waitForResponse((res) => res.url().endsWith(`/${id}/days/${monday}`) && res.ok());
  await noteBox(page, tabTitle).fill(note);
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await expect(page).toHaveURL(/\/check$/);
  await response;
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(noteBox(page, tabTitle)).toHaveValue(note);
};
const hideWithNote = async (page: Page, id: string) => {
  const sent = page.waitForResponse((res) => res.url().endsWith(`/${id}/days/${monday}`) && res.ok(), { timeout: 350 });
  await noteBox(page, tabTitle).fill('页面藏起来时也要保存。');
  await page.evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));`);
  await sent;
  await page.reload();
  await open(page, tabTitle);
  await expect(noteBox(page, tabTitle)).toHaveValue('页面藏起来时也要保存。');
};
