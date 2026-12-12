import { expect, test } from '@playwright/test';
import { consoleErrors, MAC, step } from './steps';

test.use(MAC);

test('J14 parent edits answers and removes individual or selected records', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const base = { source: 'practice', subject: 'math', skill: 'J14管理', correct: '13', right: false, err: 'careless' };
  await page.request.post('/api/attempts', { data: { attempts: [
    { ...base, question: '8 + 5 =', student: '12' },
    { ...base, question: '9 + 4 =', student: '13', right: true },
    { ...base, question: '7 + 6 =', student: '11' },
  ] } });
  await step(page, info, 1, 'edit-and-refresh-statistics', async () => {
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
  });
  await step(page, info, 2, 'cancel-single-delete', async () => {
    const row = page.locator('.mist').filter({ has: page.getByText('9 + 4 =', { exact: true }) });
    page.once('dialog', dialog => dialog.dismiss());
    await row.getByRole('button', { name: '删除', exact: true }).click();
    await expect(row).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: '删除', exact: true }).click();
    await expect(row).toHaveCount(0);
  });
  await step(page, info, 3, 'phone-multiple-delete', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('checkbox', { name: '全选本页' }).check();
    await expect(page.getByText('已选 2 条记录')).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
    page.once('dialog', async dialog => { expect(dialog.message()).toContain('2 条'); await dialog.accept(); });
    await page.getByRole('button', { name: '批量删除' }).click();
    await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
    const remaining = await page.request.get('/api/attempts?skill=J14%E7%AE%A1%E7%90%86');
    expect((await remaining.json()).total).toBe(0);
  });
  expect(errors).toEqual([]);
});
