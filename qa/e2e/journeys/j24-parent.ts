import { expect, type Page } from '@playwright/test';
import { addDays, dayLabel } from '../../../web/src/today/days';
import { add, button, card, expandDone, mark, monday, noHorizontalScroll, note, noteBox, open, saved } from './j24-child';
import { consoleErrors } from './steps';

export type Run = { page: Page; day: string; title: string; second: string };
export const at = (run: Run, offset: number) => addDays(run.day, offset);
export const parent = (page: Page) => button(page, '家长：添加和修改').click();
const done = (page: Page) => button(page, '改好了').click();
export const form = (page: Page) => page.getByRole('form');
export const field = (page: Page, name: string) => form(page).getByLabel(name, { exact: true });
export const choose = (page: Page, name: string) => form(page).getByRole('button', { name, exact: true }).click();
export const openEdit = (page: Page, title: string) => card(page, title).getByRole('button', { name: `修改：${title}`, exact: true }).click();
const title = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
export const confirmSave = (page: Page) => expect(page.getByText('已保存。', { exact: true })).toBeVisible();
const confirmDelete = (page: Page) => expect(page.getByText('已删除，以前的记录还在。', { exact: true })).toBeVisible();
export const select = (run: Run, offset: number) =>
  run.page.getByRole('region', { name: '日历' }).getByRole('button', { name: new RegExp('^' + dayLabel(at(run, offset)) + '，') }).click();

const expectedErrors = (failure: boolean | readonly number[]) =>
  (failure === true ? [500] : failure || []).flatMap((code) => [
    expect.stringMatching(new RegExp(`^HTTP ${code} /api/tasks`)),
    expect.stringMatching(new RegExp(`^console: Failed to load resource:.*${code}`)),
  ]);

export const atParentWidths = async (page: Page, weeks: number, body: (run: Run) => Promise<void>, failure: boolean | readonly number[] = false) => {
  for (const width of [1280, 390]) {
    const day = addDays(monday, (weeks + Number(width === 390)) * 7);
    const errors = consoleErrors(page);
    const from = errors.length;
    await page.clock.setFixedTime(new Date(day + 'T10:00:00+08:00'));
    await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    await body({ page, day, title: `J24 ${weeks} 口算 ${width}`, second: `J24 ${weeks} 听写 ${width}` });
    if (width === 390) await noHorizontalScroll(page);
    expect(errors.slice(from)).toEqual(expectedErrors(failure));
  }
};

const enterTitle = async (page: Page, name: string) => {
  await button(page, '＋ 添加任务').click();
  await expect(field(page, '任务')).toBeFocused();
  await field(page, '任务').fill(name);
};

const weekly = async (run: Run) => {
  await enterTitle(run.page, run.second);
  await choose(run.page, '每周');
  await expect(form(run.page).getByRole('button', { name: '周一', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await choose(run.page, '周三');
  await field(run.page, '到哪天为止（可不填）').fill(at(run, 2));
};

export const addBoth = async (run: Run) => {
  const { page } = run;
  await page.goto('/today');
  await parent(page);
  await enterTitle(page, run.title);
  await choose(page, '保存');
  await confirmSave(page);
  await weekly(run);
  await choose(page, '保存');
  await confirmSave(page);
  await expect(title(page, run.second)).toBeVisible();
};

export const verifyAdded = async (run: Run) => {
  const { page } = run;
  await page.reload();
  await expect(button(page, '家长：添加和修改')).toHaveAttribute('aria-pressed', 'false');
  await expect(title(page, run.title)).toBeVisible();
  await expect(title(page, run.second)).toBeVisible();
  await select(run, 1);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
  await select(run, 2);
  await expect(title(page, run.second)).toBeVisible();
  await expect(title(page, run.title)).toHaveCount(0);
  await select(run, 3);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
};

const makeMondayRecord = async (run: Run) => {
  const { page, day, title: name } = run;
  await add(page, name, 'daily', day, at(run, 6));
  await page.goto('/today');
  await mark(page, name).click();
  await expandDone(page);
  await open(page, name);
  await noteBox(page, name).fill(note);
  await noteBox(page, name).blur();
  await saved(page, name);
};

const checkMonday = async (run: Run) => {
  await select(run, 0);
  await expandDone(run.page);
  await expect(mark(run.page, run.title, true)).toBeVisible();
  if (!(await noteBox(run.page, run.title).isVisible())) await open(run.page, run.title);
  await expect(noteBox(run.page, run.title)).toHaveValue(note);
};

export const editOne = async (run: Run) => {
  const { page } = run;
  await makeMondayRecord(run);
  await parent(page);
  await select(run, 2);
  await openEdit(page, run.title);
  await expect(form(page).getByRole('button', { name: '只改这一天' })).toHaveAttribute('aria-pressed', 'true');
  await expect(field(page, '从哪天起')).toBeDisabled();
  await expect(form(page).getByText('重复', { exact: true })).toHaveCount(0);
  await field(page, '任务').fill(run.second);
  await choose(page, '保存');
  await confirmSave(page);
  await expect(title(page, run.second)).toBeVisible();
  await select(run, 1);
  await expect(title(page, run.title)).toBeVisible();
  await select(run, 3);
  await expect(title(page, run.title)).toBeVisible();
};

export const editOnward = async (run: Run) => {
  const { page } = run;
  await openEdit(page, run.title);
  await choose(page, '这天和以后');
  await field(page, '任务').fill(run.second + ' 以后');
  await field(page, '到哪天为止（可不填）').fill(at(run, 4));
  await choose(page, '保存');
  await confirmSave(page);
  await select(run, 4);
  await expect(title(page, run.second + ' 以后')).toBeVisible();
  await select(run, 5);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
  await done(page);
  await checkMonday(run);
};

export const deleteOne = async (run: Run) => {
  const { page } = run;
  await makeMondayRecord(run);
  await add(page, run.second, 'none', at(run, 1));
  await parent(page);
  await select(run, 2);
  await openEdit(page, run.title);
  await choose(page, '删除');
  await choose(page, '不删了');
  await expect(field(page, '任务')).toHaveValue(run.title);
  await choose(page, '删除');
  await choose(page, '只删这一天');
  await confirmDelete(page);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
};

export const askDeleteOnward = async (run: Run) => {
  const { page } = run;
  await select(run, 3);
  await openEdit(page, run.title);
  await choose(page, '删除');
  await expect(page.getByText('这天和以后的照片也会删掉。')).toBeVisible();
};

export const deleteRest = async (run: Run) => {
  const { page } = run;
  await choose(page, '这天和以后都删');
  await confirmDelete(page);
  await select(run, 5);
  await expect(page.getByText('这天没有任务。')).toBeVisible();
  await select(run, 1);
  await openEdit(page, run.second);
  await choose(page, '删除');
  await choose(page, '确定删除');
  await confirmDelete(page);
  await expect(title(page, run.second)).toHaveCount(0);
  await done(page);
  await checkMonday(run);
};
