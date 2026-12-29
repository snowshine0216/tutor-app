import { expect } from '@playwright/test';
import { add, button, card } from './j24-child';
import { at, choose, confirmSave, field, form, openEdit, parent, select, type Run } from './j24-parent';

const edit = (page: Run['page'], title: string) => card(page, title).getByRole('button', { name: `修改：${title}`, exact: true });
const addButton = (page: Run['page']) => button(page, '＋ 添加任务');
const missingText = '这个任务这天已经没有了。';

const removeElsewhere = async (run: Run, id: string) => {
  const response = await run.page.request.post(`/api/tasks/${id}/delete`, { data: { day: run.day, scope: 'day' } });
  expect(response.ok()).toBe(true);
};

const missingEdit = async (run: Run, deleting: boolean) => {
  const { page } = run;
  const name = deleting ? run.second : run.title;
  const id = await add(page, name, 'none', run.day);
  await page.goto('/today');
  await parent(page);
  await openEdit(page, name);
  await field(page, '任务').fill(name + ' 草稿');
  await removeElsewhere(run, id);
  if (deleting) await choose(page, '删除');
  else await page.route(`**/api/tasks/${id}`, (route) => route.fulfill({ status: 404, json: { code: 'not_found' } }), { times: 1 });
  const refreshed = page.waitForResponse((res) => res.request().method() === 'GET' &&
    res.url().includes('/api/tasks?') && res.ok(), { timeout: 7000 });
  await Promise.all([expectMissingAfterAction(run, deleting), refreshed]);
};

const expectMissingAfterAction = async ({ page }: Run, deleting: boolean) => {
  await choose(page, deleting ? '确定删除' : '保存');
  await expect(form(page).getByRole('status')).toHaveText(missingText);
};

export const keepMissingForm = async (run: Run, deleting: boolean) => {
  const name = deleting ? run.second : run.title;
  await missingEdit(run, deleting);
  await expect(field(run.page, '任务')).toHaveValue(name + ' 草稿');
};

export const cancelMissingByKeyboard = async ({ page }: Run) => {
  const cancel = form(page).getByRole('button', { name: '取消', exact: true });
  await cancel.focus();
  await cancel.press('Enter');
  await expect(form(page)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
  await expect(page.locator('.today-parent-error')).toHaveCount(0);
};

export const closeMissingByDay = async (run: Run) => {
  const { page } = run;
  await select(run, 1);
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByText(missingText, { exact: true })).toHaveCount(0);
  await expect(page.locator('.today-parent-status')).toHaveText('');
  await expect(page.locator('.today-parent-error')).toHaveCount(0);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
};

export const focusAfterCancel = async (run: Run) => {
  const { page } = run;
  await add(page, run.title, 'daily', run.day, at(run, 6));
  await page.goto('/today');
  await parent(page);
  await select(run, 2);
  await addButton(page).click();
  await choose(page, '取消');
  await expect(addButton(page)).toBeFocused();
  await openEdit(page, run.title);
  await choose(page, '取消');
  await expect(edit(page, run.title)).toBeFocused();
};

export const focusAfterMutation = async (run: Run) => {
  const { page } = run;
  await openEdit(page, run.title);
  await field(page, '任务').fill(run.second);
  await choose(page, '保存');
  await confirmSave(page);
  await expect(edit(page, run.second)).toBeFocused();
  await openEdit(page, run.second);
  await choose(page, '删除');
  await choose(page, '确定删除');
  await expect(addButton(page)).toBeFocused();
  await addButton(page).click();
  await field(page, '任务').fill(run.title);
  await choose(page, '保存');
  await confirmSave(page);
  await expect(addButton(page)).toBeFocused();
};

const holdReload = async (page: Run['page']) => {
  const gate: { release?: () => void; arrived: boolean } = { arrived: false };
  const pending = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route('**/api/tasks?*', async (route) => {
    gate.arrived = true;
    await pending;
    await route.continue();
  }, { times: 1 });
  return { release: () => gate.release?.(), arrived: () => gate.arrived };
};

const startFreshEdit = async (run: Run) => {
  const { page } = run;
  await add(page, run.title, 'daily', run.day);
  await page.goto('/today');
  await parent(page);
  await select(run, 2);
  await openEdit(page, run.title);
  await choose(page, '这天和以后');
  await field(page, '任务').fill(run.second);
};

export const waitForFreshEdit = async (run: Run) => {
  const { page } = run;
  await startFreshEdit(run);
  const gate = await holdReload(page);
  try {
    await choose(page, '保存');
    await expect.poll(gate.arrived).toBe(true);
    await select(run, 0);
    await expect(edit(page, run.title)).toBeDisabled();
    await expect(addButton(page)).toBeEnabled();
    return gate.release;
  } catch (error) {
    gate.release();
    throw error;
  }
};

export const inspectFreshEdit = async (run: Run) => {
  await openEdit(run.page, run.title);
  await choose(run.page, '这天和以后');
  await expect(field(run.page, '到哪天为止（可不填）')).toHaveValue(at(run, 1));
};
