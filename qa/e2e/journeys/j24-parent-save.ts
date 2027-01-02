import { expect } from '@playwright/test';
import { add, button, expandDone, mark, note, noteBox, open, saved } from './j24-child';
import { at, choose, confirmSave, field, form, openEdit, parent, select, type Run } from './j24-parent';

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

const holdRequest = async (page: Run['page'], path: string) => {
  const gate: { release?: () => void; arrived: boolean } = { arrived: false };
  const pending = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route('**' + path, async (route) => {
    gate.arrived = true;
    await pending;
    await route.continue();
  }, { times: 1 });
  return { release: () => gate.release?.(), arrived: () => gate.arrived };
};

const startRename = async (run: Run) => {
  const { page } = run;
  const id = await add(page, run.title, 'daily', run.day, at(run, 6));
  await page.goto('/today');
  await mark(page, run.title).click();
  await expandDone(page);
  await saved(page, run.title);
  await select(run, 2);
  await open(page, run.title);
  await parent(page);
  const child = await holdRequest(page, `/api/tasks/${id}/days/${at(run, 2)}`);
  const edit = await holdRequest(page, `/api/tasks/${id}`);
  return { id, child, edit };
};

const submitRename = async (run: Run) => {
  const { page } = run;
  await noteBox(page, run.title).fill(note);
  await openEdit(page, run.title);
  await choose(page, '这天和以后');
  await field(page, '任务').fill(run.second);
  await choose(page, '保存');
  await expect(form(page).getByRole('status')).toHaveText('正在保存…');
};

const assertNewId = async (run: Run, id: string) => {
  const res = await run.page.request.get(`/api/tasks?from=${at(run, 2)}&to=${at(run, 2)}`);
  const data = await res.json() as { days: { tasks: { id: string; title: string }[] }[] };
  const edited = data.days[0]?.tasks.find((task) => task.title === run.second);
  expect(edited?.id).toBeDefined();
  expect(edited?.id).not.toBe(id);
};

export const renameWithNote = async (run: Run) => {
  const { page } = run;
  const { id, child, edit } = await startRename(run);
  try {
    await submitRename(run);
    expect(edit.arrived()).toBe(false);
    child.release();
    await expect.poll(edit.arrived).toBe(true);
    await select(run, 3);
    await expect(mark(page, run.title)).toBeDisabled();
  } finally {
    child.release();
    edit.release();
  }
  await expect(mark(page, run.second)).toBeEnabled();
  await assertNewId(run, id);
};

export const verifyRenamedNote = async (run: Run) => {
  const { page, second } = run;
  await page.reload();
  await select(run, 2);
  await open(page, second);
  await expect(noteBox(page, second)).toHaveValue(note);
};
