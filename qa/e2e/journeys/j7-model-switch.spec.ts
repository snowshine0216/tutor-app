// J7 Parent switches the grading model (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j7-model-switch.md):
// 设置 → 批改作业 model Qwen → DeepSeek → the next check is graded by DeepSeek, and 调用记录 shows it. The side effect is
// cross-checked in the call ledger (/api/usage/calls), not only on screen.
import { expect, test, type Page } from '@playwright/test';
import { blurInput, checkProfileAt1280, checkProfileAt390, expectInline, failProfileSaves, keepDraftAfterReply, keepLatestSaveMessage, openWithTestPacks, saveField, settingsPut, statusLine } from '../profile-settings';
import { checkRefusedAgeGradeChange, checkSelectInvalidBorder, checkSettingsOutOfOrder } from '../profile-settings-edges';
import { checkSheet, consoleErrors, MAC, step } from './steps';

test.use(MAC);

type Row = { ts: number; purpose: string; model: string; ok: boolean };

// Put the default back, so the journey can run again on the same server (--repeat-each, QA_REUSE; P2 review #11).
test.afterEach(async ({ request }) => {
  await request.put('/api/settings', {
    data: { grading: { provider: 'qwen', effort: 'low' }, grade: 'g1', age: 7, textbook: '人教版', learnerNote: '', videoDemos: false },
  });
});

test('J7 parent switches the grading model: the next check uses it, and the call record shows it', async ({ page }, info) => {
  const errors = consoleErrors(page);
  // The newest grade call made after `since`: an older row (J6's grade on the shared server) cannot pass for this one.
  const gradeSince = async (since: number): Promise<Row | undefined> =>
    ((await (await page.request.get('/api/usage/calls?purpose=grade')).json()).rows as Row[]).find((r) => r.ts >= since);

  await step(page, info, 1, 'graded-by-qwen', async () => {
    const since = Date.now();
    await checkSheet(page, 'sheet-1.png');
    expect(await gradeSince(since)).toMatchObject({ model: 'fake-qwen', ok: true }); // the default grading model
  });

  const slot = page.getByRole('group', { name: '批改作业（看照片）' });

  await step(page, info, 2, 'settings-before', async () => {
    await page.goto('/parent/settings');
    await expect(slot.getByLabel('模型')).toHaveValue('qwen');
  });

  await step(page, info, 3, 'switched', async () => {
    const saving = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await slot.getByLabel('模型').selectOption({ label: 'DeepSeek Flash' });
    expect((await saving).request().postDataJSON()).toEqual({ grading: { provider: 'deepseek', effort: 'low' } });
    await expect(page.getByText('已保存，马上生效')).toBeVisible();
    await page.reload(); // saved on the server, not just in the page
    await expect(slot.getByLabel('模型')).toHaveValue('deepseek');
  });

  await step(page, info, 4, 'graded-by-deepseek', async () => {
    const since = Date.now();
    await checkSheet(page, 'sheet-2.png'); // a different photo, so this check cannot be mistaken for step 1's
    await expect(page.getByText('答对 3 / 5 题')).toBeVisible();
    expect(await gradeSince(since)).toMatchObject({ model: 'fake-deepseek', ok: true });
  });

  await step(page, info, 5, 'call-record', async () => {
    await page.goto('/parent/trace?purpose=grade');
    const rows = page.locator('table.trace-list tbody tr');
    await expect(rows.first()).toContainText('fake-deepseek');
    await expect(rows.nth(1)).toContainText('fake-qwen');
    await expect(rows.first()).toContainText('批改作业');
  });

  expect(errors).toEqual([]);
});

test('J7 learner profile saves at 1280px', async ({ page }, info) => checkProfileAt1280(page, info));
test('J7 learner profile saves at 390px', async ({ page }, info) => checkProfileAt390(page, info));

test('J7 keeps a typed age while its save is in flight', { annotation: { type: 'guard', description: 'R364.15' } }, async ({ page }, info) => {
  const ageSave = Promise.withResolvers<void>();
  await openWithTestPacks(page, ageSave.promise);
  await step(page, info, 1, 'age-save-in-flight', async () => {
    const agePut = settingsPut(page);
    await blurInput(page, '年龄', '09');
    expect((await agePut).postDataJSON()).toEqual({ age: 9 });
    const gradePut = settingsPut(page);
    await page.getByLabel('年级').selectOption('g2');
    const patch = (await gradePut).postDataJSON();
    const ageResponse = page.waitForResponse((r) => r.request().postData() === '{"age":9}');
    await expect(page.getByLabel('年级')).toHaveValue('g2');
    ageSave.resolve();
    await ageResponse;
    expect(patch).toEqual({ grade: 'g2' });
    await expect(page.getByLabel('年龄')).toHaveValue('9');
    await expect(page.getByLabel('年级')).toHaveValue('g2');
  });
});

test('J7 a failed age save does not count as a typed age', { annotation: { type: 'guard', description: 'R364.22' } }, async ({ page }, info) => {
  await openWithTestPacks(page, undefined, true);
  await step(page, info, 1, 'failed-age-uses-grade-default', async () => {
    await blurInput(page, '年龄', '9');
    await expect(statusLine(page)).toHaveText('保存失败');
    const gradePut = settingsPut(page);
    await page.getByLabel('年级').selectOption('g2');
    expect((await gradePut).postDataJSON()).toEqual({ grade: 'g2', age: 8 });
    await expect(page.getByLabel('年龄')).toHaveValue('8');
  });
});

test('J7 shows failed profile saves beside the field and keeps typed text', { annotation: { type: 'guard', description: 'R364.20' } }, async ({ page }, info) => {
  await openWithTestPacks(page);
  await failProfileSaves(page);
  await step(page, info, 1, 'profile-save-failure', async () => {
    await blurInput(page, '教材', '北师大版');
    await expect(statusLine(page)).toHaveText('保存失败');
    await expectInline(page, '教材', '保存失败');
    await expect(page.getByLabel('教材')).toHaveValue('北师大版');
    await blurInput(page, '老师要知道的事', '看图快');
    await expectInline(page, '老师要知道的事', '保存失败');
    await expect(page.getByLabel('老师要知道的事')).toHaveValue('看图快');
    await page.getByLabel('年级').selectOption('g2');
    await expectInline(page, '年级', '保存失败');
  });
});

test('J7 clears only the matching status when a profile field is corrected', { annotation: { type: 'guard', description: 'R364.21' } }, async ({ page }, info) => {
  await page.goto('/parent/settings');
  await step(page, info, 1, 'profile-error-corrected', async () => {
    const status = statusLine(page);
    await blurInput(page, '年龄', '70');
    await expect(status).toHaveText('请输入 5 到 12 的整数');
    await blurInput(page, '年龄', '7');
    await expect(page.getByLabel('年龄')).toHaveAttribute('aria-invalid', 'false');
    await expect(status).not.toHaveClass('bad');
    await blurInput(page, '年龄', '70');
    await blurInput(page, '每天时长', 'abc');
    await expect(status).toHaveText('请输入数字');
    await blurInput(page, '年龄', '09');
    await expect(page.getByLabel('年龄')).toHaveAttribute('aria-invalid', 'false');
    await expect(page.getByLabel('年龄')).toHaveValue('9');
    await expect(status).toHaveText('请输入数字');
  });
});

test('J7 reload forgets that the usual age was typed by hand', { annotation: { type: 'guard', description: 'R364.23' } }, async ({ page }, info) => {
  await openWithTestPacks(page);
  await step(page, info, 1, 'usual-age-after-reload', async () => {
    await saveField(page, '年龄', '9', { age: 9 });
    await saveField(page, '年龄', '7', { age: 7 });
    const beforeReload = settingsPut(page);
    await page.getByLabel('年级').selectOption('g2');
    expect((await beforeReload).postDataJSON()).toEqual({ grade: 'g2' });
    await expect(page.getByLabel('年级')).toHaveValue('g2');
    await page.getByLabel('年级').selectOption('g1');
    await expect(page.getByLabel('年级')).toHaveValue('g1');
    await page.reload();
    const afterReload = settingsPut(page);
    await page.getByLabel('年级').selectOption('g2');
    expect((await afterReload).postDataJSON()).toEqual({ grade: 'g2', age: 8 });
  });
});

test('J7 keeps newer profile text when an earlier save replies', { annotation: { type: 'guard', description: 'R364.24' } }, async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWithTestPacks(page);
  await step(page, info, 1, 'profile-draft-after-reply', async () => {
    await keepDraftAfterReply(page, '老师要知道的事', 'learnerNote', '怕黑', '怕黑，喜欢恐龙');
    await keepDraftAfterReply(page, '年龄', 'age', 9, 10);
    await keepDraftAfterReply(page, '教材', 'textbook', '北师大版', '苏教版');
    await page.reload();
    await expect(page.getByLabel('老师要知道的事')).toHaveValue('怕黑，喜欢恐龙');
    await expect(page.getByLabel('年龄')).toHaveValue('10');
    await expect(page.getByLabel('教材')).toHaveValue('苏教版');
  });
});

const expectLatestSaveMessage = async (page: Page, label: string) => {
  await expect.soft(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'false', { timeout: 1000 });
  await expect.soft(statusLine(page)).toHaveText('已保存，马上生效', { timeout: 1000 });
};

test('J7 only shows results from the latest age and grade saves', { annotation: { type: 'guard', description: 'R364.25' } }, async ({ page }, info) => {
  await openWithTestPacks(page);
  await step(page, info, 1, 'profile-latest-save-message', async () => {
    await keepLatestSaveMessage(page, '年龄', 'age', 9, 10);
    await expectLatestSaveMessage(page, '年龄');
    await page.reload();
    await keepLatestSaveMessage(page, '年级', 'grade', 'g2', 'g3');
    await expectLatestSaveMessage(page, '年级');
  });
});

test('J7 shows a profile save alongside an unrelated settings error', { annotation: { type: 'guard', description: 'R364.26' } }, async ({ page }, info) => {
  await page.goto('/parent/settings');
  await step(page, info, 1, 'profile-saved-with-other-error', async () => {
    await blurInput(page, '每天时长', 'abc');
    await expect(statusLine(page)).toHaveText('请输入数字');
    await blurInput(page, '年龄', '09');
    await expect(page.getByLabel('年龄')).toHaveValue('9');
    await expect(page.getByText('年龄已保存，马上生效')).toBeVisible();
    await expect(statusLine(page)).toHaveText('请输入数字');
  });
});

test('J7 keeps newer settings across out-of-order saves', { annotation: { type: 'guard', description: 'R364.27' } }, async ({ page }, info) => { expect(await checkSettingsOutOfOrder(page, info)).toEqual({ age: '10', demo: false }); });
test('J7 keeps a refused age error when grade changes', { annotation: { type: 'guard', description: 'R364.29' } }, async ({ page }, info) => { expect(await checkRefusedAgeGradeChange(page, info)).toEqual({ patch: { grade: 'g2' }, age: '70', invalid: 'true' }); });
test('J7 shows a red border on an invalid grade select', { annotation: { type: 'guard', description: 'R364.30' } }, async ({ page }, info) => { await expect(await checkSelectInvalidBorder(page, info)).toHaveCSS('border-top-color', 'rgb(226, 59, 92)'); });
