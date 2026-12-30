import { expect, type Page, type TestInfo } from '@playwright/test';
import { add, button, card, noteBox, open, saved } from './j24-child';
import { atParentWidths, choose, field, openEdit, parent, type Run } from './j24-parent';
import { viewportStep } from './steps';

const banner = (page: Run['page']) => page.locator('.today-unsaved');
const minutesBox = (page: Run['page'], title: string) => card(page, title).getByRole('textbox', { name: '用时（分钟）' });

const checkSplitCarry = async (run: Run) => {
  const { page } = run;
  await add(page, run.title, 'daily', run.day);
  await page.goto('/today');
  await open(page, run.title);
  await minutesBox(page, run.title).fill('601');
  await parent(page);
  await openEdit(page, run.title);
  await field(page, '任务').fill(run.second);
  await choose(page, '保存');
  await expect(card(page, run.second)).toContainText('用时还没保存。');
};

export const minutesFollowSplit = async (run: Run) => {
  const { page } = run;
  await checkSplitCarry(run);
  await button(page, '周').click();
  await expect(banner(page)).toContainText('的用时还没保存。');
  await banner(page).getByRole('button', { name: '去看看', exact: true }).click();
  await expect(minutesBox(page, run.second)).toHaveValue('601');
  await expect(card(page, run.second)).toContainText('请填 1 到 600 的整数。');
  await minutesBox(page, run.second).fill('20');
  await minutesBox(page, run.second).blur();
  await saved(page, run.second);
  await expect(banner(page)).toHaveCount(0);
};

export const minutesGoneDismiss = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'none', run.day);
  await page.goto('/today');
  await open(page, run.title);
  await minutesBox(page, run.title).fill('601');
  const del = await page.request.post(`/api/tasks/${id}/delete`, { data: { day: run.day, scope: 'day' } });
  expect(del.ok()).toBe(true);
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await button(page, '周').click();
  await expect(banner(page)).toContainText('用时还没保存：这个任务这天已经没有了。');
  await expect(banner(page).getByRole('button', { name: '去看看', exact: true })).toHaveCount(0);
  await banner(page).getByRole('button', { name: '不要了', exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
};

export const failedNoteCoveredByForm = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'none', run.day);
  await page.route(`**/api/tasks/${id}/days/${run.day}`, (route) => route.fulfill({ status: 500, json: {} }), { times: 1 });
  await page.goto('/today');
  await open(page, run.title);
  await noteBox(page, run.title).fill('盖住时也要提醒');
  await noteBox(page, run.title).blur();
  await expect(card(page, run.title).getByRole('status')).toHaveText('没保存。');
  await expect(banner(page)).toHaveCount(0);
  await parent(page);
  await openEdit(page, run.title);
  await expect(banner(page)).toContainText(`「${run.title}」还没保存。`);
  await expect(banner(page).getByRole('button', { name: '再试一次', exact: true })).toBeVisible();
  await banner(page).getByRole('button', { name: '去看看', exact: true }).click();
  await expect(noteBox(page, run.title)).toHaveValue('盖住时也要提醒');
  await expect(banner(page)).toHaveCount(0);
};

export const runJ24Followups = async (page: Page, info: TestInfo) => {
  await atParentWidths(page, 67, (run) => viewportStep(page, info, 1, 'minutes-follow-split', () => minutesFollowSplit(run)));
  await atParentWidths(page, 70, (run) => viewportStep(page, info, 2, 'minutes-gone-dismiss', () => minutesGoneDismiss(run)));
  await atParentWidths(page, 73, (run) => viewportStep(page, info, 3, 'failed-note-covered-by-form', () => failedNoteCoveredByForm(run)), true);
};
