import { expect, type Page, type Request } from '@playwright/test';
import { addDays } from '../../../web/src/today/days';
import { add, button, card, noHorizontalScroll, open } from './j20-child';
import { consoleErrors, sheet } from './steps';

export type PhotoRun = { page: Page; day: string; title: string; id: string; width: number };

export const library = (page: Page, title: string) =>
  card(page, title).locator('input[type=file]:not([capture])');

export const thumb = (page: Page, title: string, count: number) =>
  card(page, title).getByRole('button', { name: `放大做完的练习单 ${count}`, exact: true }).getByAltText(`做完的练习单 ${count}`, { exact: true });

export const photoUrl = (id: string, day: string) => `**/api/tasks/${id}/days/${day}/photos`;

export const uploadOne = async (run: PhotoRun, file: string, count: number) => {
  const saved = run.page.waitForResponse((r) => r.url().includes(`/api/tasks/${run.id}/days/${run.day}/photos`) && r.request().method() === 'POST' && r.ok());
  await library(run.page, run.title).setInputFiles(sheet(file));
  await saved;
  await expect(thumb(run.page, run.title, count)).toBeVisible();
};

const expected500 = (count = 1) => Array.from({ length: count }, () => [
  expect.stringMatching(/^HTTP 500 \/api\/tasks\/.*\/photos/),
  expect.stringMatching(/^console: Failed to load resource:.*500/),
]).flat();

export const trackGrades = (page: Page) => {
  const grades: string[] = [];
  const onReq = (req: Request) => { if (req.url().includes('/api/grade')) grades.push(req.url()); };
  page.on('request', onReq);
  return { list: grades, stop: () => page.off('request', onReq) };
};

export const atPhotoWidths = async (
  page: Page, weekOffset: number, label: string, repeat: 'none' | 'daily',
  body: (run: PhotoRun) => Promise<void>, expectFailure = false,
) => {
  for (const width of [1280, 390]) {
    const day = addDays('2027-07-05', (weekOffset + Number(width === 390)) * 7);
    const title = `J25 ${label} ${width}`;
    const errors = consoleErrors(page);
    const from = errors.length;
    await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
    await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    const id = await add(page, title, repeat, day, repeat === 'daily' ? addDays(day, 6) : undefined);
    await body({ page, day, title, id, width });
    if (width === 390) await noHorizontalScroll(page);
    expect(errors.slice(from)).toEqual(expectFailure ? expected500() : []);
  }
};

export const atPhotoDay = async (
  page: Page, day: string, label: string, repeat: 'none' | 'daily',
  body: (run: PhotoRun) => Promise<void>, failureCount = 0,
) => {
  const title = `J25 ${label} 1280`;
  const errors = consoleErrors(page);
  const from = errors.length;
  const grades = trackGrades(page);
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.setViewportSize({ width: 1280, height: 900 });
  const id = await add(page, title, repeat, day, repeat === 'daily' ? addDays(day, 6) : undefined);
  try { await body({ page, day, title, id, width: 1280 }); }
  finally { grades.stop(); }
  expect(grades.list).toEqual([]);
  expect(errors.slice(from)).toEqual(failureCount ? expected500(failureCount) : []);
};

export const addTwoAndZoom = async (run: PhotoRun) => {
  const grades = trackGrades(run.page);
  try {
    await run.page.goto('/today');
    await open(run.page, run.title);
    await uploadOne(run, 'sheet-1.png', 1);
    await uploadOne(run, 'sheet-2.png', 2);
    await expect(card(run.page, run.title)).toContainText('2 张照片');
    await card(run.page, run.title).getByRole('button', { name: '放大做完的练习单 1', exact: true }).click();
    const dialog = run.page.getByRole('dialog', { name: '做完的练习单 1' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeVisible();
    await run.page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(grades.list).toEqual([]);
  } finally { grades.stop(); }
};

export const reloadAndCheckOtherDay = async (run: PhotoRun) => {
  await run.page.reload();
  await open(run.page, run.title);
  await expect(card(run.page, run.title)).toContainText('2 张照片');
  await expect(thumb(run.page, run.title, 2)).toBeVisible();
  await button(run.page, '后一天 ›').click();
  await open(run.page, run.title);
  await expect(thumb(run.page, run.title, 1)).toHaveCount(0);
  await button(run.page, '‹ 前一天').click();
  await expect(thumb(run.page, run.title, 2)).toBeVisible();
};

const assertFocusInCard = async (page: Page, title: string) => {
  const inCard = await card(page, title).evaluate((el) => el.contains(el.ownerDocument.activeElement) && el.ownerDocument.activeElement?.tagName === 'BUTTON');
  expect(inCard).toBe(true);
};

const cancelFirstRemoval = async (row: ReturnType<typeof card>, title: string, page: Page) => {
  await row.getByRole('button', { name: '删除第 1 张', exact: true }).click();
  await expect(row).toContainText('删掉这张照片吗？');
  await expect(row.getByRole('button', { name: '不删了，第 1 张', exact: true })).toBeFocused();
  await row.getByRole('button', { name: '不删了，第 1 张', exact: true }).click();
  await expect(row.getByRole('button', { name: '删除第 1 张', exact: true })).toBeFocused();
  await expect(thumb(page, title, 2)).toBeVisible();
};

export const removeOneWithConfirm = async (run: PhotoRun) => {
  const row = card(run.page, run.title);
  const firstSrc = await thumb(run.page, run.title, 1).getAttribute('src');
  const secondSrc = await thumb(run.page, run.title, 2).getAttribute('src');
  expect(firstSrc && secondSrc && firstSrc !== secondSrc).toBe(true);
  await cancelFirstRemoval(row, run.title, run.page);
  await row.getByRole('button', { name: '删除第 1 张', exact: true }).click();
  const removed = run.page.waitForResponse((r) => r.url().includes(`/api/tasks/${run.id}/days/${run.day}/photos/`) && r.request().method() === 'DELETE' && r.ok());
  await row.getByRole('button', { name: '删掉第 1 张', exact: true }).click();
  await removed;
  await assertFocusInCard(run.page, run.title);
  await run.page.reload();
  await open(run.page, run.title);
  await expect(card(run.page, run.title)).toContainText('1 张照片');
  expect(await thumb(run.page, run.title, 1).getAttribute('src')).toBe(secondSrc);
  await expect(thumb(run.page, run.title, 2)).toHaveCount(0);
};

export const refuseAndRetryUpload = async (run: PhotoRun) => {
  const grades = trackGrades(run.page);
  try {
    await run.page.route(photoUrl(run.id, run.day), (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"error"}' }), { times: 1 });
    await run.page.goto('/today');
    await open(run.page, run.title);
    await library(run.page, run.title).setInputFiles(sheet('sheet-1.png'));
    const row = card(run.page, run.title);
    await expect(row.locator('.today-photo-status')).toHaveText('照片没保存。');
    await expect(row.getByRole('button', { name: '再试一次', exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: '不要了', exact: true })).toBeVisible();
    await expect(row.locator('input[type=file][capture="environment"]')).toBeDisabled();
    await expect(library(run.page, run.title)).toBeDisabled();
    expect(grades.list).toEqual([]);
  } finally { grades.stop(); }
};

export const completeRetryUpload = async (run: PhotoRun) => {
  const saved = run.page.waitForResponse((r) => r.url().includes(`/api/tasks/${run.id}/days/${run.day}/photos`) && r.request().method() === 'POST' && r.ok());
  await card(run.page, run.title).getByRole('button', { name: '再试一次', exact: true }).click();
  await saved;
  await run.page.reload();
  await open(run.page, run.title);
  await expect(thumb(run.page, run.title, 1)).toBeVisible();
};

export const openCheckWithoutGrading = async (run: PhotoRun) => {
  const grades = trackGrades(run.page);
  try {
    await run.page.goto('/today');
    await open(run.page, run.title);
    await uploadOne(run, 'sheet-1.png', 1);
    await card(run.page, run.title).getByRole('button', { name: '检查这张，第 1 张', exact: true }).click();
    await expect(run.page).toHaveURL(/\/check$/);
    await expect(run.page.locator('.drop img')).toBeVisible();
    await expect(run.page.getByRole('button', { name: '开始检查', exact: true })).toBeEnabled();
    await run.page.waitForTimeout(200);
    expect(grades.list).toEqual([]);
  } finally { grades.stop(); }
};

export const gradeOpenedPhoto = async (run: PhotoRun) => {
  await run.page.getByRole('button', { name: '开始检查', exact: true }).click();
  await expect(run.page.locator('.items .it')).toHaveCount(5);
  await run.page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
  await expect(run.page.getByText('答对 4 / 5 题')).toBeVisible();
};
