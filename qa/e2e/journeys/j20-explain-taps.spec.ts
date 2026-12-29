import { expect, test, type Page } from '@playwright/test';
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

type Kpis = { accuracy: number };
const kpis = async (page: Page, url: string): Promise<Kpis> => (await page.request.get(url + '/api/summary')).json();

const readAgain = async (page: Page, url: string) => {
  await read(page, url);
  await explain(page, 1);
};

const showCountAndAccuracy = async (page: Page, url: string, before: Kpis) => {
  await showCount(page, url, 2);
  expect(await kpis(page, url)).toEqual(before);
  await expect(page.locator('.kpi').filter({ hasText: '正确率' }).locator('b')).toHaveText(`${Math.round(before.accuracy * 100)}%`);
};

const keepBothPagesOnReload = async (page: Page) => {
  const world = await startFollowupOff('explanation-pages');
  try {
    await page.goto(world.url + '/parent/dashboard');
    const history = page.getByRole('heading', { name: '答题记录' }).locator('..').getByRole('navigation', { name: '翻页' }).first();
    const explained = panel(page).getByRole('navigation', { name: '翻页' });
    await history.getByRole('button', { name: '下一页' }).click();
    await explained.getByRole('button', { name: '下一页' }).click();
    await expect(explained).toContainText('第 2 / 2 页');
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ page: '2', explainedPage: '2' });
    await page.reload();
    await expect(explained).toContainText('第 2 / 2 页');
    await expect(history).toContainText('第 2 / 2 页');
  } finally { await world.close(); }
};

const runAt = async (page: Page, width: number, run: (url: string, before: Kpis) => Promise<void>) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 844 });
    const errors = consoleErrors(page);
    const before = await kpis(page, world.url);
    await run(world.url, before);
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};

test('J20 explain taps at 1280px', ({ page }, info) => runAt(page, 1280, async (url, before) => {
  await step(page, info, 1, 'first-reading-1280', () => read(page, url));
  await step(page, info, 2, 'repeated-explanation-1280', () => explain(page, 2));
  await step(page, info, 3, 'count-one-1280', () => showCount(page, url, 1));
  await step(page, info, 4, 'read-again-1280', () => readAgain(page, url));
  await step(page, info, 5, 'count-two-same-accuracy-1280', () => showCountAndAccuracy(page, url, before));
  await step(page, info, 6, 'practice-1280', () => openPractice(page));
  await step(page, info, 7, 'delete-1280', () => remove(page, url));
  await step(page, info, 8, 'pages-survive-reload-1280', () => keepBothPagesOnReload(page));
}));

test('J20 explain taps at 390px', ({ page }, info) => runAt(page, 390, async (url, before) => {
  await step(page, info, 1, 'first-reading-390', () => read(page, url));
  await step(page, info, 2, 'repeated-explanation-390', () => explain(page, 2));
  await step(page, info, 3, 'count-one-390', () => showCount(page, url, 1));
  await step(page, info, 4, 'read-again-390', () => readAgain(page, url));
  await step(page, info, 5, 'count-two-same-accuracy-390', () => showCountAndAccuracy(page, url, before));
  await step(page, info, 6, 'practice-390', () => openPractice(page));
  await step(page, info, 7, 'delete-390', () => remove(page, url));
  await step(page, info, 8, 'pages-survive-reload-390', () => keepBothPagesOnReload(page));
}));
