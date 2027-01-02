import { expect, type Page } from '@playwright/test';

export const monday = '2026-12-28';
export const oneOff = 'J24 口算练习';
export const daily = 'J24 每天读书';
export const travel = 'J24 每天听写';
export const retryTitle = 'J24 重试备注';
export const tabTitle = 'J24 切换标签';
export const note = '第三题有点难，我想了很久。';

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const mark = (page: Page, title: string, done = false) => button(page, `${done ? '取消完成' : '标记完成'}：${title}`);
export const card = (page: Page, title: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
export const open = (page: Page, title: string) => card(page, title).getByRole('button', { name: '记一记' }).click();
export const noteBox = (page: Page, title: string) => card(page, title).getByRole('textbox', { name: '备注' });
export const saved = (page: Page, title: string) => expect(card(page, title).getByRole('status')).toHaveText('已保存');

export const add = async (page: Page, title: string, repeat: 'none' | 'daily' = 'none', startDay = monday, endDay?: string) => {
  const res = await page.request.post('/api/tasks', { data: { title, repeat, startDay, endDay, subject: 'math' } });
  expect(res.ok()).toBe(true);
  return (await res.json() as { id: string }).id;
};

export const counts = async (page: Page) => {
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
export const noHorizontalScroll = async (page: Page) => {
  expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
};

export const checkCalendar = async (page: Page, { today, tomorrow }: Awaited<ReturnType<typeof counts>>) => {
  await expect(mondayButton(page, today)).toHaveAttribute('aria-current', 'date');
  await expect(button(page, `12月29日 星期二，任务 ${tomorrow.done}/${tomorrow.all}`)).toContainText(`${tomorrow.all} 项`);
  await expect(page.getByText(`今天有 ${today.all} 件事，已经做完 ${today.done} 件。`)).toBeVisible();
};

export const expandSection = async (page: Page, name: string) => {
  const toggle = page.locator('.today-section-toggle').filter({ hasText: name }).first();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
};
export const expandDone = (page: Page) => expandSection(page, '已完成');

export const record = async (page: Page, tally: { all: number; done: number }) => {
  await mark(page, oneOff).click();
  await expandDone(page);
  await open(page, oneOff);
  const detail = card(page, oneOff);
  await detail.getByRole('button', { name: '20 分钟', exact: true }).click();
  await detail.getByRole('button', { name: '🤔 有点难' }).click();
  await noteBox(page, oneOff).fill(note);
  await noteBox(page, oneOff).blur();
  await saved(page, oneOff);
  await expect(mondayButton(page, { ...tally, done: tally.done + 1 })).toBeVisible();
};

export const reloadRecord = async (page: Page, done: boolean) => {
  await page.reload();
  if (done) await expandDone(page);
  await expectRecord(page, oneOff, done);
  await noHorizontalScroll(page);
};

export const undo = async (page: Page, tally: { all: number; done: number }) => {
  await mark(page, oneOff, true).click();
  await expect(noteBox(page, oneOff)).toBeVisible();
  await saved(page, oneOff);
  await reloadRecord(page, false);
  await expect(mondayButton(page, tally)).toBeVisible();
};

export const isolatedDay = async (page: Page, title: string, bubble: string) => {
  await expect(page.getByRole('heading', { name: /这天的任务/ })).toBeVisible();
  await expect(mark(page, title)).toBeVisible();
  await open(page, title);
  await expect(noteBox(page, title)).toHaveValue('');
  await expect(card(page, title).getByRole('textbox', { name: '用时（分钟）' })).toHaveValue('');
  await expect(page.locator('.bubble')).toHaveText(bubble);
};

export const nextWeek = async (page: Page, bubble: string) => {
  await button(page, '回到今天').click();
  await page.getByRole('button', { name: /^1月3日 星期日，任务 / }).click();
  await button(page, '后一天 ›').click();
  await expect(page.getByRole('heading', { name: '1月4日 星期一' })).toBeVisible();
  await isolatedDay(page, travel, bubble);
  await button(page, '回到今天').click();
  await expandDone(page);
  await expect(mark(page, travel, true)).toBeVisible();
};

export const retryNote = async (page: Page) => {
  await card(page, retryTitle).getByRole('button', { name: '再试一次' }).click();
  await saved(page, retryTitle);
  await page.reload();
  await open(page, retryTitle);
  await expect(noteBox(page, retryTitle)).toHaveValue(note);
};

export const switchAway = async (page: Page, id: string) => {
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
export const hideWithNote = async (page: Page, id: string) => {
  const sent = page.waitForResponse((res) => res.url().endsWith(`/${id}/days/${monday}`) && res.ok(), { timeout: 350 });
  await noteBox(page, tabTitle).fill('页面藏起来时也要保存。');
  await page.evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));`);
  await sent;
  await page.reload();
  await open(page, tabTitle);
  await expect(noteBox(page, tabTitle)).toHaveValue('页面藏起来时也要保存。');
};
