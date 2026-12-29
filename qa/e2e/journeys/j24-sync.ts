import { expect, type Browser, type Page } from '@playwright/test';
import { add, button, card, noHorizontalScroll, noteBox, open, saved } from './j24-child';
import { choose, confirmSave, field, form, openEdit, parent } from './j24-parent';

const stubFonts = (page: Page) =>
  page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));

const openSyncPage = async (page: Page, day: string, title: string) => {
  await stubFonts(page);
  await page.clock.setFixedTime(new Date(day + 'T10:00:00+08:00'));
  await page.goto('/today');
  await open(page, title);
};

const writeAndCheckMerge = async (pageA: Page, pageB: Page, title: string, width: number) => {
  await noteBox(pageA, title).fill('我写的');
  await noteBox(pageA, title).blur();
  await saved(pageA, title);
  await noteBox(pageB, title).fill('另一台');
  await noteBox(pageB, title).blur();
  await expect(card(pageB, title)).toContainText('另一台设备也写了这里的备注，两段都放在这里了。');
  await expect(noteBox(pageB, title)).toHaveValue('另一台\n\n我写的');
  if (width === 390) await noHorizontalScroll(pageB);
  await pageB.reload();
  await open(pageB, title);
  await expect(noteBox(pageB, title)).toHaveValue('另一台\n\n我写的');
};

export const runTwoDevicesNoteMerge = async (browser: Browser, day: string, width: number) => {
  const height = width === 1280 ? 900 : 844;
  const title = `J24 双端备注 ${width}`;
  const ctxA = await browser.newContext({ viewport: { width, height }, timezoneId: 'Asia/Singapore', locale: 'zh-CN' });
  const ctxB = await browser.newContext({ viewport: { width, height }, timezoneId: 'Asia/Singapore', locale: 'zh-CN' });
  try {
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    await add(pageA, title, 'none', day);
    await Promise.all([openSyncPage(pageA, day, title), openSyncPage(pageB, day, title)]);
    await writeAndCheckMerge(pageA, pageB, title, width);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
};

const dropOneAddAnswer = (page: Page) => page.route('**/api/tasks', async (route) => {
  if (route.request().method() !== 'POST') return route.fallback();
  expect((await route.fetch()).ok()).toBe(true);
  return route.fulfill({ status: 500, json: {} });
}, { times: 1 });

export const runLostAddAnswerRetry = async (page: Page, day: string, width: number) => {
  const title = `J24 丢回包添加 ${width}`;
  await stubFonts(page);
  await page.clock.setFixedTime(new Date(day + 'T10:00:00+08:00'));
  await page.goto('/today');
  await parent(page);
  await button(page, '＋ 添加任务').click();
  await field(page, '任务').fill(title);
  await dropOneAddAnswer(page);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('没有保存好。请再试一次。');
  await choose(page, '保存');
  await confirmSave(page);
  const data = (await (await page.request.get(`/api/tasks?from=${day}&to=${day}`)).json()) as { days: { tasks: { title: string }[] }[] };
  expect(data.days[0]?.tasks.filter((t) => t.title === title)).toHaveLength(1);
  if (width === 390) await noHorizontalScroll(page);
};

const dropOnePatchAnswer = (page: Page, id: string) => page.route(`**/api/tasks/${id}`, async (route) => {
  if (route.request().method() !== 'PATCH') return route.fallback();
  expect((await route.fetch()).ok()).toBe(true);
  return route.fulfill({ status: 500, json: {} });
}, { times: 1 });

const verifyRevertedTask = async (page: Page, day: string, title: string, detail: string) => {
  const data = (await (await page.request.get(`/api/tasks?from=${day}&to=${day}`)).json()) as { days: { tasks: { title: string; detail: string }[] }[] };
  expect(data.days[0]?.tasks.filter((t) => t.title === title && t.detail === detail)).toHaveLength(1);
  await page.reload();
  await expect(card(page, title)).toContainText(detail);
};

export const runRevertFieldAfterLostEdit = async (page: Page, day: string) => {
  const title = 'AAA';
  const id = await add(page, title, 'none', day);
  await stubFonts(page);
  await page.clock.setFixedTime(new Date(day + 'T10:00:00+08:00'));
  await page.goto('/today');
  await parent(page);
  await openEdit(page, title);
  await field(page, '任务').fill('AAA new');
  await field(page, '说明（可不填）').fill('p3');
  await dropOnePatchAnswer(page, id);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('没有保存好。请再试一次。');
  await field(page, '任务').fill(title);
  await choose(page, '保存');
  await confirmSave(page);
  await verifyRevertedTask(page, day, title, 'p3');
};
