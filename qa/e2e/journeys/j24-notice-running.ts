import { expect } from '@playwright/test';
import { add, card, open } from './j24-child';
import { choose, field, form, openEdit, parent, select, type Run } from './j24-parent';

const banner = (page: Run['page']) => page.locator('.today-unsaved');

const holdPatch500 = async (page: Run['page'], id: string) => {
  const gate: { release?: () => void; arrived: boolean } = { arrived: false };
  const wait = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route(`**/api/tasks/${id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    gate.arrived = true;
    await wait;
    return route.fulfill({ status: 500, json: {} });
  }, { times: 1 });
  return { arrived: () => gate.arrived, release: () => gate.release?.() };
};

const failFirstTitle = async (run: Run, id: string, titleA: string) => {
  const { page } = run;
  await page.route(`**/api/tasks/${id}`, (route) => (
    route.request().method() === 'PATCH' ? route.fulfill({ status: 500, json: {} }) : route.fallback()
  ), { times: 1 });
  await parent(page);
  await openEdit(page, run.title);
  await field(page, '任务').fill(titleA);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('没有保存好。请再试一次。');
  await select(run, 1);
  await expect(banner(page)).toContainText(`「${titleA}」没有保存好。`);
};

const checkRunningAcrossTabs = async (run: Run, titleB: string) => {
  const { page } = run;
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await expect(banner(page)).toContainText(`「${titleB}」正在保存…`);
  await expect(banner(page)).not.toContainText('没有保存好');
  await expect(banner(page).getByRole('button', { name: '打开', exact: true })).toBeDisabled();
  await expect(banner(page).getByRole('button', { name: '不要了', exact: true })).toBeDisabled();
  await parent(page);
  await expect(card(page, run.title).getByRole('button', { name: `修改：${run.title}`, exact: true })).toBeDisabled();
};

const assertRecovered = async (page: Run['page'], titleB: string) => {
  await expect(banner(page)).toContainText(`「${titleB}」没有保存好。`);
  await expect(banner(page).getByRole('button', { name: '打开', exact: true })).toBeEnabled();
  await expect(banner(page).getByRole('button', { name: '不要了', exact: true })).toBeEnabled();
};

export const runningNoticeAcrossTab = async (run: Run) => {
  const { page } = run;
  const titleA = `${run.title} a`; const titleB = `${run.title} b`;
  const id = await add(page, run.title, 'none', run.day);
  await page.goto('/today');
  await failFirstTitle(run, id, titleA);
  await banner(page).getByRole('button', { name: '打开', exact: true }).click();
  await expect(field(page, '任务')).toHaveValue(titleA);
  await field(page, '任务').fill(titleB);
  const gate = await holdPatch500(page, id);
  await choose(page, '保存');
  await expect.poll(gate.arrived).toBe(true);
  await checkRunningAcrossTabs(run, titleB);
  gate.release();
  await assertRecovered(page, titleB);
  await open(page, run.title);
};

const noticeRow = (page: Run['page'], text: string) => banner(page).locator('li', { hasText: text });

const seedLostRename = async (run: Run, id: string, changedTitle: string) => {
  const { page } = run;
  await page.route(`**/api/tasks/${id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const res = await route.fetch();
    expect(res.ok()).toBe(true);
    return route.fulfill({ status: 500, json: {} });
  }, { times: 1 });
  await openEdit(page, run.title);
  await field(page, '任务').fill(changedTitle);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('没有保存好。请再试一次。');
  await page.getByRole('button', { name: '改好了', exact: true }).click();
  await expect(noticeRow(page, changedTitle)).toContainText(`「${changedTitle}」没有保存好。`);
};

const checkRevertedRoundTrip = async (run: Run, changedTitle: string) => {
  const { page } = run;
  await noticeRow(page, changedTitle).getByRole('button', { name: '打开', exact: true }).click();
  await expect(field(page, '任务')).toHaveValue(changedTitle);
  await field(page, '任务').fill(run.title);
  await noticeRow(page, run.second).getByRole('button', { name: '打开', exact: true }).click();
  await expect(field(page, '任务')).toHaveValue(run.second);
  await expect(noticeRow(page, run.title)).toContainText(`「${run.title}」没有保存好。`);
  await expect(noticeRow(page, changedTitle)).toHaveCount(0);
  await page.getByRole('button', { name: '改好了', exact: true }).click();
  await noticeRow(page, run.title).getByRole('button', { name: '打开', exact: true }).click();
  await expect(field(page, '任务')).toHaveValue(run.title);
};

export const revertReopenedNotice = async (run: Run) => {
  const { page } = run;
  const changedTitle = `${run.title} 改`;
  const id = await add(page, run.title, 'none', run.day);
  await page.goto('/today');
  await parent(page);
  await page.getByRole('button', { name: '＋ 添加任务', exact: true }).click();
  await field(page, '任务').fill(run.second);
  await page.getByRole('button', { name: '改好了', exact: true }).click();
  await expect(noticeRow(page, run.second)).toBeVisible();
  await parent(page);
  await seedLostRename(run, id, changedTitle);
  await checkRevertedRoundTrip(run, changedTitle);
};
