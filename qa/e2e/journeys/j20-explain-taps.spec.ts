import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { startFollowupOff } from '../followup-world';
import { consoleErrors, pickPhoto, step } from './steps';

const QUESTION = 'Draw a line from each word to what it means.';
const panel = (page: Page) => page.getByRole('region', { name: '听过讲解的题' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const read = async (page: Page, url: string) => {
  await page.goto(url + '/read');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await expect(button(page, '读题目和选项')).toBeEnabled();
};

const explain = async (page: Page, plays: number) => {
  const saved = page.waitForResponse(r => r.url().endsWith('/api/read/explained'));
  await button(page, '看整句意思').click();
  await expect(page.getByText('整句的意思', { exact: true })).toBeVisible();
  expect((await saved).status()).toBe(200);
  for (const _ of Array.from({ length: plays })) {
    const audio = page.waitForResponse(r => r.url().endsWith('/api/speak') && r.request().postDataJSON().text.includes('把每个单词'));
    await button(page, '听讲解').click();
    expect((await audio).status()).toBe(200);
    await expect(button(page, '听讲解')).toBeEnabled();
  }
};

const showCount = async (page: Page, url: string, count: number) => {
  await page.goto(url + '/parent/dashboard');
  await expect(panel(page).getByRole('article')).toHaveCount(1);
  const row = panel(page).getByRole('article');
  await expect(row).toContainText(QUESTION);
  await expect(row).toContainText(`听过讲解 ${count} 次`);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(page.viewportSize()!.width);
};

const openPractice = async (page: Page) => {
  const request = page.waitForRequest(r => r.url().endsWith('/api/practice'));
  const response = page.waitForResponse(r => r.url().endsWith('/api/practice'));
  await panel(page).getByRole('button', { name: '生成练习单' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  expect((await request).postDataJSON()).toMatchObject({ subject: 'english', skill: QUESTION, focus: QUESTION });
  expect((await response).status()).toBe(200);
  await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
};

const remove = async (page: Page, url: string) => {
  await showCount(page, url, 2);
  page.once('dialog', dialog => dialog.dismiss());
  await panel(page).getByRole('button', { name: '删除', exact: true }).click();
  await expect(panel(page).getByText(QUESTION)).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await panel(page).getByRole('button', { name: '删除', exact: true }).click();
  await expect(panel(page).getByText('还没有听过讲解的题。')).toBeVisible();
};

const kpis = async (page: Page, url: string) => (await page.request.get(url + '/api/summary')).json();

const run = async (page: Page, info: TestInfo, url: string) => {
  const errors = consoleErrors(page);
  const before = await kpis(page, url);
  await step(page, info, 1, 'first-reading', () => read(page, url));
  await step(page, info, 2, 'repeated-explanation', () => explain(page, 2));
  await step(page, info, 3, 'count-one', () => showCount(page, url, 1));
  await step(page, info, 4, 'read-again', async () => { await read(page, url); await explain(page, 1); });
  await step(page, info, 5, 'count-two-same-accuracy', async () => {
    await showCount(page, url, 2);
    expect(await kpis(page, url)).toEqual(before);
    await expect(page.locator('.kpi').filter({ hasText: '正确率' }).locator('b')).toHaveText(`${Math.round(before.accuracy * 100)}%`);
  });
  await step(page, info, 6, 'practice', () => openPractice(page));
  await step(page, info, 7, 'delete', () => remove(page, url));
  expect(errors).toEqual([]);
};

const runAt = async (page: Page, info: TestInfo, width: number) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 844 });
    await run(page, info, world.url);
  } finally { await world.close(); }
};

test('J20 explain taps at 1280px', ({ page }, info) => runAt(page, info, 1280));
test('J20 explain taps at 390px', ({ page }, info) => runAt(page, info, 390));
