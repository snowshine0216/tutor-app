import { expect } from '@playwright/test';
import { shortDayLabel } from '../../../web/src/today/days';
import { add, button, card, expandDone, mark, note, noteBox, open, saved } from './j24-child';
import { at, choose, confirmSave, field, form, openEdit, parent, select, type Run } from './j24-parent';

const banner = (page: Run['page']) => page.locator('.today-unsaved');
const holdRoute = async (page: Run['page'], urlPart: string, method: string) => {
  const gate: { release?: () => void; arrived: boolean } = { arrived: false };
  const wait = new Promise<void>((resolve) => { gate.release = resolve; });
  const handler = async (route: Parameters<Parameters<Run['page']['route']>[1]>[0]) => {
    if (route.request().method() !== method) return route.fallback();
    gate.arrived = true;
    await wait;
    return route.fulfill({ status: method === 'POST' ? 500 : 409, json: {} });
  };
  await page.route('**' + urlPart, handler, { times: 1 });
  return { arrived: () => gate.arrived, release: () => gate.release?.() };
};

const recordDays = async (run: Run, offsets: readonly number[]) => {
  for (const offset of offsets) {
    await select(run, offset);
    await mark(run.page, run.title).click();
    await expandDone(run.page);
    await open(run.page, run.title);
    await noteBox(run.page, run.title).fill(`保留${offset}`);
    await noteBox(run.page, run.title).blur();
    await saved(run.page, run.title);
  }
};

const verifyDaysKept = async (run: Run, offsets: readonly number[]) => {
  for (const offset of offsets) {
    await select(run, offset);
    await expandDone(run.page);
    await expect(mark(run.page, run.title, true)).toBeVisible();
    if (!(await noteBox(run.page, run.title).isVisible())) await open(run.page, run.title);
    await expect(noteBox(run.page, run.title)).toHaveValue(`保留${offset}`);
  }
};

export const deleteOneOffKeepsLater = async (run: Run) => {
  const { page } = run;
  await add(page, run.title, 'daily', run.day);
  await page.goto('/today');
  await recordDays(run, [1, 2, 3]);
  await select(run, 0);
  await parent(page);
  await openEdit(page, run.title);
  await choose(page, '这天和以后');
  await choose(page, '不重复');
  await choose(page, '保存');
  await confirmSave(page);
  await openEdit(page, run.title);
  await choose(page, '删除');
  await choose(page, '确定删除');
  await expect(page.getByText('已删除，以前的记录还在。', { exact: true })).toBeVisible();
  await verifyDaysKept(run, [1, 2, 3]);
};

const fillWeekly = async (run: Run) => {
  await button(run.page, '＋ 添加任务').click();
  await field(run.page, '任务').fill(run.title);
  await field(run.page, '说明（可不填）').fill('练习册第 12 页');
  await field(run.page, '科目').selectOption('english');
  await choose(run.page, '每周');
  await choose(run.page, '周三');
  await field(run.page, '到哪天为止（可不填）').fill(at(run, 4));
};

export const leftParentSaveFailed = async (run: Run) => {
  const { page } = run;
  await page.goto('/today');
  await parent(page);
  await fillWeekly(run);
  const gate = await holdRoute(page, '/api/tasks', 'POST');
  await choose(page, '保存');
  await expect.poll(gate.arrived).toBe(true);
  await select(run, 1);
  gate.release();
  await expect(banner(page)).toContainText(`「${run.title}」没有保存好。`);
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await expect(banner(page)).toContainText(`「${run.title}」没有保存好。`);
};

const expectWeeklyFields = async (run: Run) => {
  const { page } = run;
  await expect(field(page, '任务')).toHaveValue(run.title);
  await expect(field(page, '说明（可不填）')).toHaveValue('练习册第 12 页');
  await expect(field(page, '科目')).toHaveValue('english');
  await expect(field(page, '到哪天为止（可不填）')).toHaveValue(at(run, 4));
  for (const name of ['每周', '周一', '周三']) {
    await expect(form(page).getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
};

export const reopenLeftParentForm = async (run: Run) => {
  const { page } = run;
  await parent(page);
  await button(page, '＋ 添加任务').click();
  await field(page, '任务').fill('临时');
  await expect(banner(page).getByRole('button', { name: '打开', exact: true })).toBeDisabled();
  await choose(page, '取消');
  await expect(banner(page).getByRole('button', { name: '打开', exact: true })).toBeEnabled();
  await banner(page).getByRole('button', { name: '打开', exact: true }).click();
  await expectWeeklyFields(run);
  await choose(page, '保存');
  await confirmSave(page);
  await expect(banner(page)).toHaveCount(0);
};

const recordAndLeave = async (run: Run) => {
  const { page } = run;
  await mark(page, run.title).click(); await expandDone(page); await open(page, run.title);
  await card(page, run.title).getByRole('button', { name: '20 分钟', exact: true }).click();
  await card(page, run.title).getByRole('button', { name: '🤔 有点难' }).click();
};

export const goneRecordWhileAway = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'none', run.day);
  await page.goto('/today');
  const gate = await holdRoute(page, `/api/tasks/${id}/days/${run.day}`, 'PUT');
  await recordAndLeave(run);
  await expect.poll(gate.arrived).toBe(true);
  await select(run, 1);
  gate.release();
  await expect(banner(page)).toContainText(`「${run.title}」${shortDayLabel(run.day)}的记录没有保存：这个任务那天已经没有了。`);
  await expect(banner(page)).toContainText('做完了 · 20 分钟 · 有点难');
  await page.getByRole('tab', { name: '检查作业', exact: true }).click();
  await page.getByRole('tab', { name: '今天', exact: true }).click();
  await expect(banner(page)).toContainText('做完了 · 20 分钟 · 有点难');
  await banner(page).getByRole('button', { name: '知道了', exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
};

export const goneNoteWhileAway = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.second, 'none', run.day);
  await page.goto('/today');
  await open(page, run.second);
  const gate = await holdRoute(page, `/api/tasks/${id}/days/${run.day}`, 'PUT');
  await noteBox(page, run.second).fill(note);
  await noteBox(page, run.second).blur();
  await expect.poll(gate.arrived).toBe(true);
  await select(run, 1);
  gate.release();
  await expect(banner(page)).toContainText(`${shortDayLabel(run.day)}「${run.second}」：你写的备注还没有保存。`);
  await banner(page).getByRole('button', { name: '去看看', exact: true }).click();
  await expect(noteBox(page, run.second)).toHaveValue(note);
  await expect(banner(page)).toHaveCount(0);
};

export const failedOtherDayBanner = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'none', run.day);
  await page.route(`**/api/tasks/${id}/days/${run.day}`, (route) => route.abort(), { times: 1 });
  await page.goto('/today');
  await open(page, run.title);
  await noteBox(page, run.title).fill(note);
  await noteBox(page, run.title).blur();
  await expect(card(page, run.title).getByRole('status')).toHaveText('没保存。');
  await expect(banner(page)).toHaveCount(0);
  await select(run, 1);
  await expect(banner(page)).toContainText(`${shortDayLabel(run.day)}的「${run.title}」还没保存。`);
  await banner(page).getByRole('button', { name: '再试一次', exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: new RegExp('^' + shortDayLabel(at(run, 1))) })).toBeVisible();
  await page.reload();
  await open(page, run.title);
  await expect(noteBox(page, run.title)).toHaveValue(note);
};
