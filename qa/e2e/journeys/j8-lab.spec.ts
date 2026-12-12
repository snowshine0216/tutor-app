// J8 Lab (识别测试) (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j8-lab.md):
// a photo → two models read it side by side → the parent saves what she really wrote as the standard answer →
// 用所选模型再测 → accuracy per model (the scripted readers misread 7 + 6 as 12, so 4 / 5 = 80%).
import { expect, test } from '@playwright/test';
import { addedFixtures, labFixtureIds, removeFixtures } from '../lab-cleanup';
import { consoleErrors, MAC, pickPhoto, step } from './steps';

test.use(MAC);

// Remove the standard answers this journey saved, so it can run again on the same server (P2 review #11).
let before: string[] = [];
test.beforeEach(async ({ request }) => { before = await labFixtureIds(request); });
test.afterEach(async ({ request }) => removeFixtures(request, addedFixtures(before, await labFixtureIds(request))));

test('J8 lab: compare two models on a photo, save the standard answer, re-run it and see the accuracy', async ({ page }, info) => {
  const errors = consoleErrors(page);

  await step(page, info, 1, 'empty-lab', async () => {
    await page.goto('/parent/lab');
    await expect(page.getByText('标准答案（0）')).toBeVisible();
    await expect(page.getByText('还没有。识别一张照片后，在结果下面保存标准答案。')).toBeVisible();
    await expect(page.getByRole('button', { name: '开始识别' })).toBeDisabled();
  });

  await step(page, info, 2, 'compared', async () => {
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.getByRole('img', { name: '作业照片预览' })).toBeVisible();
    await page.getByRole('button', { name: '开始识别' }).click();
    await expect(page.getByRole('heading', { name: '逐题对比（全部一致）' })).toBeVisible();
    const summary = page.locator('table.grid').first();
    await expect(summary.locator('tbody tr')).toHaveCount(2); // Qwen and DeepSeek, both at 低
    await expect(summary).toContainText('5 题，1 题需确认');
  });

  await step(page, info, 3, 'standard-answer', async () => {
    await page.getByText('保存为标准答案').click();
    const second = page.getByRole('textbox', { name: '第 2 题孩子写的答案' });
    await expect(second).toHaveValue('12'); // pre-filled from a model's reading
    await second.fill('13'); // what she really wrote
    await page.getByRole('button', { name: '保存标准答案' }).click();
    await expect(page.getByText('标准答案（1）')).toBeVisible();
    await expect(page.locator('ul.fixtures li')).toContainText('数学 · 5 题');
  });

  await step(page, info, 4, 'accuracy', async () => {
    await page.getByRole('button', { name: '用所选模型再测' }).click();
    await expect(page.getByRole('heading', { name: '准确率汇总（只算有标准答案的测试）' })).toBeVisible();
    const stats = page.locator('table.grid').last().locator('tbody tr');
    await expect(stats).toHaveCount(2);
    for (const row of await stats.all()) await expect(row).toContainText('80%');
    await expect(page.locator('table.grid').first()).toContainText('80%（4/5）');
  });

  expect(errors).toEqual([]);
});
