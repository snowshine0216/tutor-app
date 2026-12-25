// Edit-flow steps (add, change, remove) for the J14 worksheet photo journey at 1280 and 390 px (T127).
import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  apiAttempts, checkHiddenInputBoxAndFocus, checkSheetCaptureHash, DASH_CHINESE, DASH_PRACTICE,
  editRow, formOf, HELP_Q, pageScrollWidth, PRACTICE_Q, rowByQ, WRONG_A, WRONG_B, type PhotoRun,
} from './row-photo-checks';
import { sheet, step } from './steps';

const seedPracticeRow = async (page: Page, run: PhotoRun) => {
  const rowData = { source: 'practice', subject: 'math', skill: 'J14配图', question: PRACTICE_Q, student: '12', correct: '13', right: false, err: 'careless' };
  expect((await page.request.post('/api/attempts', { data: { attempts: [rowData] } })).status()).toBe(200);
  run.practiceId = (await apiAttempts(page)).find((r) => r.question === PRACTICE_Q)!.id;
};

const editPracticePhoto = async (page: Page, info: TestInfo, run: PhotoRun) => {
  await seedPracticeRow(page, run);
  await page.goto(DASH_PRACTICE);
  const [row, editor] = [rowByQ(page, PRACTICE_Q), formOf(page)];
  await editRow(row);
  await checkHiddenInputBoxAndFocus(page, editor, 1280);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-3.png'));
  await step(page, info, 3, 'photo-edit-chosen-1280', () => expect(editor.getByAltText('配图预览')).toBeVisible());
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

const changeAndRemoveAtPhone = async (page: Page, firstSrc: string) => {
  const [row, editor] = [rowByQ(page, HELP_Q), formOf(page)];
  await editRow(row);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-7.png'));
  expect(await pageScrollWidth(page)).toBeLessThanOrEqual(390);
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(row.locator('[data-photo="image"] .photo-thumb img')).not.toHaveAttribute('src', firstSrc);
  await editRow(row);
  await editor.getByRole('button', { name: '移除图片' }).click();
  expect(await pageScrollWidth(page)).toBeLessThanOrEqual(390);
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(row.locator('[data-photo]')).toHaveCount(0);
};

const editMathHelpAtPhone = async (page: Page, info: TestInfo) => {
  // Maths help row with blank answers fails PATCH (calculator_conflict); unchanged text must still save photo at 390 px.
  const helpRow = { source: 'homework', subject: 'math', skill: 'J14配图', question: HELP_Q, student: '', correct: '', right: true, err: '' };
  expect((await page.request.post('/api/attempts', { data: { attempts: [helpRow] } })).status()).toBe(200);
  await page.goto(DASH_PRACTICE);
  const [row, editor] = [rowByQ(page, HELP_Q), formOf(page)];
  await editRow(row);
  await editor.locator('input[type="file"]').setInputFiles(sheet('sheet-6.png'));
  await step(page, info, 3, 'photo-edit-chosen-390', async () => {
    await expect(editor.getByAltText('配图预览')).toBeVisible();
    expect(await pageScrollWidth(page)).toBeLessThanOrEqual(390);
  });
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(editor).toBeHidden();
  const firstSrc = await row.locator('[data-photo="image"] .photo-thumb img').getAttribute('src');
  expect(firstSrc).toBeTruthy();
  await changeAndRemoveAtPhone(page, firstSrc!);
};

// Step 3: at 1280 edit practice + checked rows (P4 carry-over); at 390 add/change/remove on a maths help row.
export const photoEdit = async (page: Page, info: TestInfo, run: PhotoRun, width: number) => {
  if (width === 390) { await editMathHelpAtPhone(page, info); return; }
  await editPracticePhoto(page, info, run);
  await replaceCheckedPhoto(page, run);
  await removeAndRecheckPhoto(page, run);
};
