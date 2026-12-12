// J10 识别测试 with word problems (T51b; .claude/skills/verify-tutor/features/j10-lab-two-step.md): the two steps of
// a question (算式 / 答) share its number. Each gets its own row, correcting one step leaves the other alone, the label
// keeps the step names, and each step is scored on its own. sheet-5 is scripted to 4 / 5 = 80% (one 答 misread), the
// same as J8's sheet, so the shared 准确率汇总 stays at 80% whichever journey runs first; scored by number alone it was 2 / 5.
import { expect, test } from '@playwright/test';
import { addedFixtures, labFixtureIds, removeFixtures } from '../lab-cleanup';
import { consoleErrors, MAC, pickPhoto, step } from './steps';

test.use(MAC);

let before: string[] = [];
test.beforeEach(async ({ request }) => { before = await labFixtureIds(request); });
test.afterEach(async ({ request }) => removeFixtures(request, addedFixtures(before, await labFixtureIds(request))));

test('J10 lab word problems: each step has its own row, standard answer and mark', async ({ page, request }, info) => {
  const errors = consoleErrors(page);
  const items = page.locator('table.grid.items tbody tr');

  await step(page, info, 1, 'step-rows', async () => {
    await page.goto('/parent/lab');
    await expect(page.getByText('标准答案（0）')).toBeVisible();
    await pickPhoto(page, 'sheet-5.png');
    const run = page.waitForResponse((r) => r.url().endsWith('/api/lab/run'));
    await page.getByRole('button', { name: '开始识别' }).click();
    const { columns } = await (await run).json();
    expect(columns.map((c: { items: { part: string }[] }) => c.items[0].part)).toEqual(['算式', '答']);
    await expect(page.getByRole('heading', { name: '逐题对比（全部一致）' })).toBeVisible();
    await expect(items).toHaveCount(5); // 1 算式, 1 答, 2 算式, 2 答, 3: no step hides another
    await expect(items.nth(0).locator('th')).toContainText('算式');
    await expect(items.nth(1).locator('th')).toContainText('答');
    await expect(items.nth(0)).toContainText('15-6=9');
    await expect(items.nth(1)).toContainText('读作 8');
  });

  await step(page, info, 2, 'correct-one-step', async () => {
    await page.getByText('保存为标准答案').click();
    const formula = page.getByRole('textbox', { name: '第 1 题（算式）孩子写的答案' });
    const answer = page.getByRole('textbox', { name: '第 1 题（答）孩子写的答案' });
    await expect(answer).toHaveValue('8'); // pre-filled from a model's reading
    await answer.fill('9'); // what she really wrote
    await expect(formula).toHaveValue('15-6=9'); // the other step is untouched
    await page.getByRole('button', { name: '保存标准答案' }).click();
    await expect(page.getByText('标准答案（1）')).toBeVisible();
    await expect(page.locator('ul.fixtures li')).toContainText('数学 · 5 题');
    const { fixtures } = (await (await request.get('/api/lab/fixtures')).json()) as { fixtures: { truth: { part?: string; answer: string }[] }[] };
    expect(fixtures[0].truth.map((t) => [t.part ?? '', t.answer])).toEqual([['算式', '15-6=9'], ['答', '9'], ['算式', '8+5=13'], ['答', '13'], ['', '9']]);
  });

  const aligned = async () => {
    const edges = await Promise.all(['thead tr', 'tbody tr:first-child'].map((row) =>
      page.locator(`table.grid.items ${row} > *`).evaluateAll((cells) =>
        cells.map((cell) => Math.round(cell.getBoundingClientRect().left)))));
    expect(edges[0]).toEqual(edges[1]);
  };

  await step(page, info, 3, 'scored-by-step', async () => {
    await page.getByRole('button', { name: '用所选模型再测' }).click();
    await expect(page.getByRole('heading', { name: '准确率汇总（只算有标准答案的测试）' })).toBeVisible();
    await expect(page.locator('table.grid').first()).toContainText('80%（4/5）');
    await expect(items.nth(0).locator('td').first()).toHaveText('15-6=9'); // 标准答案 per step
    await expect(items.nth(1).locator('td').first()).toHaveText('9');
    await expect(items.nth(0).locator('.read b')).toHaveText(['15-6=9', '15-6=9']);
    await expect(items.nth(0).locator('.misread')).toHaveCount(0);
    await expect(items.nth(1).locator('.misread .read b')).toHaveText(['8', '8']);
    await aligned();
  });

  await step(page, info, 4, 'phone-lab', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(items.nth(1).locator('.misread .read b')).toHaveText(['8', '8']);
    await aligned();
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  });

  expect(errors).toEqual([]);
});
