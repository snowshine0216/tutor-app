import { expect } from '@playwright/test';
import { add, button, mark, note, noteBox, open, saved } from './j20-child';
import { at, choose, confirmSave, field, form, openEdit, parent, select, type Run } from './j20-parent';

const refuseNextPost = async (page: Run['page']) => {
  const failure = { sent: false };
  await page.route('**/api/tasks', (route) => {
    if (failure.sent || route.request().method() !== 'POST') return route.fallback();
    failure.sent = true;
    return route.fulfill({ status: 500, json: {} });
  });
};

export const refusedForm = async (run: Run) => {
  const { page } = run;
  await page.goto('/today');
  await parent(page);
  await button(page, '＋ 添加任务').click();
  await field(page, '任务').fill(run.title);
  await field(page, '说明（可不填）').fill('练习册第 12 页');
  await field(page, '科目').selectOption('english');
  await choose(page, '每周');
  await choose(page, '周三');
  await field(page, '到哪天为止（可不填）').fill(at(run, 4));
  await refuseNextPost(page);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('没有保存好。请再试一次。');
  await checkForm(run);
};
const checkForm = async (run: Run) => {
  const { page } = run;
  await expect(field(page, '任务')).toHaveValue(run.title);
  await expect(field(page, '说明（可不填）')).toHaveValue('练习册第 12 页');
  await expect(field(page, '科目')).toHaveValue('english');
  await expect(field(page, '从哪天起')).toHaveValue(run.day);
  await expect(field(page, '到哪天为止（可不填）')).toHaveValue(at(run, 4));
  for (const name of ['每周', '周一', '周三']) {
    await expect(form(page).getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
};

export const retryForm = async ({ page }: Run) => {
  await choose(page, '保存');
  await confirmSave(page);
  await expect(form(page)).toHaveCount(0);
};

const heldNote = async (run: Run, id: string, selected: string) => {
  const { page } = run;
  const gate: { release?: () => void } = {};
  const pending = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route(`**/api/tasks/${id}/days/${selected}`, async (route) => {
    await pending;
    await route.continue();
  }, { times: 1 });
  return () => gate.release?.();
};

const startRename = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'daily', run.day, at(run, 6));
  await page.goto('/today');
  await mark(page, run.title).click();
  await saved(page, run.title);
  await select(run, 2);
  await open(page, run.title);
  await parent(page);
  return { id, release: await heldNote(run, id, at(run, 2)) };
};

export const renameWithNote = async (run: Run) => {
  const { page } = run;
  const { id, release } = await startRename(run);
  await noteBox(page, run.title).fill(note);
  await openEdit(page, run.title);
  await choose(page, '这天和以后');
  await field(page, '任务').fill(run.second);
  await choose(page, '保存');
  try { await expect(form(page).getByRole('status')).toHaveText('正在保存…'); }
  finally { release(); }
  await confirmSave(page);
  const res = await page.request.get(`/api/tasks?from=${at(run, 2)}&to=${at(run, 2)}`);
  const data = await res.json() as { days: { tasks: { id: string; title: string }[] }[] };
  const edited = data.days[0]?.tasks.find((task) => task.title === run.second);
  expect(edited?.id).toBeDefined();
  expect(edited?.id).not.toBe(id);
};

export const verifyRenamedNote = async (run: Run) => {
  const { page, second } = run;
  await page.reload();
  await select(run, 2);
  await open(page, second);
  await expect(noteBox(page, second)).toHaveValue(note);
};
