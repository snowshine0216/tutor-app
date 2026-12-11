// J7 Parent switches the grading model (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j7-model-switch.md):
// 设置 → 批改作业 model Qwen → DeepSeek → the next check is graded by DeepSeek, and 调用记录 shows it. The side effect is
// cross-checked in the call ledger (/api/usage/calls), not only on screen.
import { expect, test } from '@playwright/test';
import { checkSheet, consoleErrors, MAC, step } from './steps';

test.use(MAC);

type Row = { purpose: string; model: string; ok: boolean };

test('J7 parent switches the grading model: the next check uses it, and the call record shows it', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const lastGrade = async (): Promise<Row | undefined> =>
    ((await (await page.request.get('/api/usage/calls?purpose=grade')).json()).rows as Row[])[0];

  await step(page, info, 1, 'graded-by-qwen', async () => {
    await checkSheet(page, 'sheet-1.png');
    expect(await lastGrade()).toMatchObject({ model: 'fake-qwen', ok: true }); // the default grading model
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
    await checkSheet(page, 'sheet-2.png'); // a different photo: the same one would come from the grading cache
    await expect(page.getByText('答对 3 / 5 题')).toBeVisible();
    expect(await lastGrade()).toMatchObject({ model: 'fake-deepseek', ok: true });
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
