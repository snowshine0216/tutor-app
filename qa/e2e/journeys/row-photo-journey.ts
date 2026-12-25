// J14 worksheet photo journey steps: drive the shared fake server with FIGURES_ENABLED off (T127).
import { expect, type Page } from '@playwright/test';
import {
  apiAttempts, checkHiddenInputBoxAndFocus, checkSheetCaptureHash,
  DASH_CHINESE, DASH_CHINESE_WRONG, DASH_PRACTICE,
  editRow, expectPhotoBytes, failOnce, formOf, measureDialogImage, pageScrollWidth,
  PRACTICE_Q, RIGHT_A, RIGHT_B, rowByQ, scrollFullSize,
  WRONG_A, WRONG_B, type PhotoRun,
} from './row-photo-checks';
import { sheet } from './steps';

export { rowPhotoRun, unexpectedErrors, type PhotoRun } from './row-photo-checks';

// Step 1: check a sheet with two wrong answers, confirm, verify both rows share its exact bytes, and clear traces.
export const photoAfterCheck = async (page: Page, run: PhotoRun) => {
  const uploadedHash = await checkSheetCaptureHash(page);
  await page.goto(DASH_CHINESE);
  const imgA = rowByQ(page, WRONG_A).locator('[data-photo="image"] .photo-thumb img');
  const imgB = rowByQ(page, WRONG_B).locator('[data-photo="image"] .photo-thumb img');
  await expect(imgA).toBeVisible();
  await expect(imgB).toBeVisible();
  const [urlA, urlB] = [await imgA.getAttribute('src'), await imgB.getAttribute('src')];
  expect(urlA).toBeTruthy();
  expect(urlA).toBe(urlB);
  run.sheetUrl = urlA!;
  await expectPhotoBytes(page, run.sheetUrl, uploadedHash);
  expect((await page.request.delete('/api/trace')).status()).toBe(200);
  await expectPhotoBytes(page, run.sheetUrl, uploadedHash);
};

// Step 2: zoom dialog at 1280 and 390 px: open, 放大, scroll, 缩小, Escape, and no sideways scroll.
export const photoZoom = async (page: Page, run: PhotoRun, width: number) => {
  await page.goto(DASH_CHINESE);
  const row = rowByQ(page, WRONG_A);
  await expect(row.locator('[data-photo="image"] .photo-thumb img')).toHaveAttribute('src', run.sheetUrl);
  await row.locator('button.photo-thumb').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(async () => (await measureDialogImage(dialog)).naturalWidth).toBeGreaterThan(0);
  const fit = await measureDialogImage(dialog);
  expect(fit.width >= fit.innerW * 0.9 || fit.height >= fit.vh * 0.75 - 1).toBe(true);
  expect(await pageScrollWidth(page)).toBeLessThanOrEqual(width);
  await dialog.getByRole('button', { name: '放大' }).click();
  await scrollFullSize(dialog);
  expect(await pageScrollWidth(page)).toBeLessThanOrEqual(width);
  await dialog.getByRole('button', { name: '缩小' }).click();
  await expect(dialog.locator('.photo-zoom-body.full')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
};

const editPracticePhoto = async (page: Page, run: PhotoRun) => {
  const rowData = { source: 'practice', subject: 'math', skill: 'J14配图', question: PRACTICE_Q, student: '12', correct: '13', right: false, err: 'careless' };
  expect((await page.request.post('/api/attempts', { data: { attempts: [rowData] } })).status()).toBe(200);
  run.practiceId = (await apiAttempts(page)).find((r) => r.question === PRACTICE_Q)!.id;
  await page.goto(DASH_PRACTICE);
  const [row, editor] = [rowByQ(page, PRACTICE_Q), formOf(page)];
  await editRow(row);
  await checkHiddenInputBoxAndFocus(page, editor);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-3.png'));
  await expect(editor.getByAltText('配图预览')).toBeVisible();
  await editor.getByRole('button', { name: '取消编辑' }).click();
  await expect(row.locator('[data-photo]')).toHaveCount(0);
  await editRow(row);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-3.png'));
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(row.locator('[data-photo="image"] .photo-thumb img')).toBeVisible();
};

const replaceCheckedPhoto = async (page: Page, run: PhotoRun) => {
  await page.goto(DASH_CHINESE);
  const [rowA, rowB, editor] = [rowByQ(page, WRONG_A), rowByQ(page, WRONG_B), formOf(page)];
  await editRow(rowA);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-2.png'));
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(editor).toBeHidden();
  await expect(rowA.locator('[data-photo="image"] .photo-thumb img')).not.toHaveAttribute('src', run.sheetUrl);
  await expect(rowB.locator('[data-photo="image"] .photo-thumb img')).toHaveAttribute('src', run.sheetUrl);
};

const removeAndRecheckPhoto = async (page: Page, run: PhotoRun) => {
  const [rowA, rowB, editor] = [rowByQ(page, WRONG_A), rowByQ(page, WRONG_B), formOf(page)];
  await editRow(rowA);
  await editor.getByRole('button', { name: '移除图片' }).click();
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(rowA.locator('[data-photo]')).toHaveCount(0);
  await page.reload();
  await expect(rowA.locator('[data-photo]')).toHaveCount(0);
  await checkSheetCaptureHash(page);
  await page.goto(DASH_CHINESE);
  await expect(rowA.locator('[data-photo]')).toHaveCount(0);
  await expect(rowB.locator('[data-photo="image"] .photo-thumb img')).toHaveAttribute('src', run.sheetUrl);
};

// Step 3: add on practice row (cancel then save), replace on one checked row, remove and verify P4 carry-over.
export const photoEdit = async (page: Page, run: PhotoRun) => {
  await editPracticePhoto(page, run);
  await replaceCheckedPhoto(page, run);
  await removeAndRecheckPhoto(page, run);
};

// Step 4: on ?subject=chinese&result=wrong only WRONG_B uses sheetUrl; 503 once -> 图片暂时打不开 -> 重试 loads it.
export const photoRetry = async (page: Page, run: PhotoRun) => {
  const handler = await failOnce(page, `**${run.sheetUrl}`, 'GET', run);
  try {
    await page.goto(DASH_CHINESE_WRONG);
    const row = rowByQ(page, WRONG_B);
    await expect(row.getByText('图片暂时打不开')).toBeVisible();
    await row.getByRole('button', { name: '重试' }).click();
    await expect(row.locator('[data-photo="image"] .photo-thumb img')).toBeVisible();
    await expect.poll(() => row.locator('[data-photo="image"] .photo-thumb img').evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth)).toBeGreaterThan(0);
  } finally { await page.unroute(`**${run.sheetUrl}`, handler); }
};

const retryAfterFail = async (page: Page, pattern: string, run: PhotoRun) => {
  const [row, editor] = [rowByQ(page, PRACTICE_Q), formOf(page)];
  const h = await failOnce(page, pattern, 'PUT', run);
  try {
    await editRow(row);
    await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-5.png'));
    await editor.getByRole('button', { name: '保存修改' }).click();
    await expect(editor.getByRole('alert')).toContainText('图片没保存');
    await editor.getByRole('button', { name: '保存修改' }).click();
    await expect(editor).toBeHidden();
  } finally { await page.unroute(pattern, h); }
};

const cancelAfterFail = async (page: Page, pattern: string, run: PhotoRun) => {
  const [row, editor] = [rowByQ(page, PRACTICE_Q), formOf(page)];
  const h = await failOnce(page, pattern, 'PUT', run);
  try {
    await editRow(row);
    await editor.getByLabel('孩子的答案').fill('11');
    await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-8.png'));
    await editor.getByRole('button', { name: '保存修改' }).click();
    await expect(editor.getByRole('alert')).toContainText('图片没保存');
    await editor.getByRole('button', { name: '取消编辑' }).click();
    await expect(row).toContainText('11');
  } finally { await page.unroute(pattern, h); }
};

// Step 5: PUT fails once with retry saving; then PUT fails once and 取消编辑 refreshes the saved text (fix A).
export const photoSaveFailed = async (page: Page, run: PhotoRun) => {
  const pattern = `**/api/attempts/${run.practiceId}/photo`;
  await page.goto(DASH_PRACTICE);
  await retryAfterFail(page, pattern, run);
  await cancelAfterFail(page, pattern, run);
};

// Step 6: delete one of two rows sharing sheetUrl -> the other keeps it; delete the second -> 404.
export const photoDelete = async (page: Page, run: PhotoRun) => {
  const extra = (await apiAttempts(page)).find((r) => r.question === RIGHT_A && r.photo?.url === run.sheetUrl);
  if (extra) await page.request.post('/api/attempts/delete', { data: { ids: [extra.id] } });
  expect((await apiAttempts(page)).filter((r) => r.photo?.url === run.sheetUrl)).toHaveLength(2);
  await page.goto(DASH_CHINESE);
  page.once('dialog', (d) => d.accept());
  await rowByQ(page, RIGHT_B).getByRole('button', { name: '删除', exact: true }).click();
  await expect(rowByQ(page, RIGHT_B)).toHaveCount(0);
  await expect(rowByQ(page, WRONG_B).locator('[data-photo="image"] .photo-thumb img')).toHaveAttribute('src', run.sheetUrl);
  expect((await page.request.get(run.sheetUrl)).status()).toBe(200);
  page.once('dialog', (d) => d.accept());
  await rowByQ(page, WRONG_B).getByRole('button', { name: '删除', exact: true }).click();
  await expect(rowByQ(page, WRONG_B)).toHaveCount(0);
  expect((await page.request.get(run.sheetUrl)).status()).toBe(404);
};
