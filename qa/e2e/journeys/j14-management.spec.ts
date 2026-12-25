import { expect, test, type Page } from '@playwright/test';
import * as figure from '../figure-history-steps';
import { photoEdit } from './row-photo-edit';
import * as rowPhoto from './row-photo-journey';
import { consoleErrors, MAC, step, viewportStep } from './steps';

test.use(MAC);

const correctAnswer = async (page: Page) => {
  await page.goto('/parent/dashboard?skill=J14%E7%AE%A1%E7%90%86&result=all');
  const row = page.locator('.mist').filter({ has: page.getByText('8 + 5 =', { exact: true }) });
  await row.getByRole('button', { name: '编辑', exact: true }).click();
  const editor = page.getByRole('form', { name: '编辑答题记录' });
  await editor.getByLabel('孩子的答案').fill('13');
  await editor.getByLabel('对错状态').selectOption('true');
  await editor.getByLabel('答题日期').fill('2026-11-01');
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(row).toContainText('✓ 13');
  await expect(row).toContainText('2026-11-01');
  await page.reload();
  await expect(row).toContainText('2026-11-01');
};

const changeReview = async (page: Page) => {
  const row = page.locator('.mist').filter({ has: page.getByText('7 + 6 =', { exact: true }) });
  const edit = row.getByRole('button', { name: '编辑', exact: true });
  const editor = page.getByRole('form', { name: '编辑答题记录' });
  for (const err of ['review', 'wrong']) {
    await edit.click();
    await editor.getByLabel('错误类型').fill(err);
    await editor.getByRole('button', { name: '保存修改' }).click();
    await expect(editor).toBeHidden();
    await page.reload();
    await edit.click();
    await expect(editor.getByLabel('错误类型')).toHaveValue(err);
    await editor.getByRole('button', { name: '取消编辑' }).click();
  }
};

const removeOne = async (page: Page) => {
  const row = page.locator('.mist').filter({ has: page.getByText('9 + 4 =', { exact: true }) });
  page.once('dialog', dialog => dialog.dismiss());
  await row.getByRole('button', { name: '删除', exact: true }).click();
  await expect(row).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await row.getByRole('button', { name: '删除', exact: true }).click();
  await expect(row).toHaveCount(0);
};

const removePage = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('checkbox', { name: '全选本页' }).check();
  await expect(page.getByText('已选 2 条记录')).toBeVisible();
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  page.once('dialog', async dialog => { expect(dialog.message()).toContain('2 条'); await dialog.accept(); });
  await page.getByRole('button', { name: '批量删除' }).click();
  await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
  const remaining = await page.request.get('/api/attempts?skill=J14%E7%AE%A1%E7%90%86');
  expect((await remaining.json()).total).toBe(0);
};

test('J14 parent edits answers and removes individual or selected records', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const base = { source: 'practice', subject: 'math', skill: 'J14管理', correct: '13', right: false, err: 'careless' };
  await page.request.post('/api/attempts', { data: { attempts: [
    { ...base, question: '8 + 5 =', student: '12' },
    { ...base, question: '9 + 4 =', student: '13', right: true },
    { ...base, question: '7 + 6 =', student: '11' },
  ] } });
  await step(page, info, 1, 'edit-and-refresh-statistics', () => correctAnswer(page));
  await step(page, info, 2, 'cancel-single-delete', () => removeOne(page));
  await step(page, info, 3, 'set-and-clear-review', () => changeReview(page));
  await step(page, info, 4, 'phone-multiple-delete', () => removePage(page));
  expect(errors).toEqual([]);
});

// T107 C figure-history: the steps live in qa/e2e/figure-history-steps.ts (helpers in figure-history.ts). A private server
// (own temp database, restartable) keeps the journeys' shared instance clean.
test('J14 figure-history: same-stem questions keep their own figures through reload, restart, reattachment and deletion', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors = consoleErrors(page);
  await figure.withRun(page, async (run) => {
    await step(page, info, 1, 'sheet-a-crop-preview', () => figure.sheetACropPreview(run));
    await step(page, info, 2, 'sheet-b-adjust', () => figure.sheetBAdjust(run));
    await step(page, info, 3, 'rotated-clipped-and-text-only', () => figure.rotatedClippedAndTextOnly(run));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await viewportStep(page, info, 4, 'history-zoom', () => figure.historyZoom(run, width));
    }
    await step(page, info, 5, 'restart-backend', () => figure.restartBackend(run));
    await step(page, info, 6, 'reattach-missing-and-clear-traces', () => figure.reattachMissingAndClearTraces(run));
    await step(page, info, 7, 'delete-one-keeps-the-others', () => figure.deleteOneKeepsTheOthers(run));
    await step(page, info, 8, 'two-sections-both-question-1', () => figure.twoSectionsBothQuestion1(run));
    await step(page, info, 9, 'file-removed-on-disk', () => figure.fileRemovedOnDisk(run));
  });
  expect(errors).toEqual([]);
});

const WIDTHS = [1280, 390] as const;

test('J14 worksheet photo: a row shows its page, and 编辑 adds, changes and removes the picture', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = consoleErrors(page);
  const run = rowPhoto.rowPhotoRun();
  await step(page, info, 1, 'photo-after-check', () => rowPhoto.photoAfterCheck(page, run));
  for (const w of WIDTHS) { await page.setViewportSize({ width: w, height: 844 }); await viewportStep(page, info, 2, 'photo-zoom', () => rowPhoto.photoZoom(page, info, run, w)); }
  for (const w of WIDTHS) { await page.setViewportSize({ width: w, height: 844 }); await viewportStep(page, info, 3, 'photo-edit', () => photoEdit(page, info, run, w)); }
  for (const w of WIDTHS) { await page.setViewportSize({ width: w, height: 844 }); await viewportStep(page, info, 4, 'photo-retry', () => rowPhoto.photoRetry(page, info, run, w)); }
  await page.setViewportSize({ width: 1280, height: 844 });
  await step(page, info, 5, 'photo-save-failed', () => rowPhoto.photoSaveFailed(page, info, run));
  await step(page, info, 6, 'photo-delete', () => rowPhoto.photoDelete(page, run));
  expect(rowPhoto.unexpectedErrors(errors, run)).toEqual([]);
});
