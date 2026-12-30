import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, MAC, step } from './steps';

test.use(MAC);
// 听过讲解的题 on the same page has a 生成练习单 button for each question that J11 left there.
const makeSheet = (page: Page) => page.getByRole('region', { name: '生成练习单设置' }).getByRole('button', { name: '生成练习单', exact: true });

test('J12 select a specific mistake by variant and generate six printable questions', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const question = '小明给小芳3个后一样多，原来相差多少个？';
  const attempt = { source: 'homework', subject: 'math', skill: '移多补少', question, student: '3', correct: '6', right: false };
  await page.request.post('/api/attempts', { data: { attempts: [attempt] } });
  await step(page, info, 1, 'select-variant', async () => {
    await page.goto('/parent/dashboard');
    await page.getByLabel('移多补少变式').selectOption('求原来相差');
    await expect(page).toHaveURL(/variant=/);
    await page.getByRole('checkbox', { name: '选择错题 ' + question }).first().check();
    const row = page.locator('.mist').filter({ hasText: question }).first();
    await row.getByRole('button', { name: '关联知识点' }).click();
    await row.getByLabel('查找知识点').fill('比较两人原来的数量');
    await row.getByText('将搜索词记入知识库并关联').click();
    await expect(page.locator('.sk').getByText('比较两人原来的数量')).toBeVisible();
    await expect(page.getByText('已选 1 道错题')).toBeVisible();
  });
  await step(page, info, 2, 'phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('button', { name: '用选中的错题出练习' })).toBeEnabled();
    await page.getByRole('button', { name: '用选中的错题出练习' }).click();
    await page.getByLabel('其他出题要求').fill('数字在20以内');
    await page.getByLabel('常用要求名称').fill('20以内');
    await page.getByRole('button', { name: '保存自定义要求' }).click();
    await expect(page.getByText('已保存常用要求“20以内”')).toBeVisible();
    await page.getByLabel('其他出题要求').fill('');
    await page.getByRole('button', { name: '20以内', exact: true }).click();
    await expect(page.getByLabel('其他出题要求')).toHaveValue('数字在20以内');
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 3, 'worksheet', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await makeSheet(page).click();
    expect((await making).postDataJSON()).toMatchObject({ count: 6, requirements: '数字在20以内', skill: '移多补少', mistakes: [{ question, student: '3', correct: '6' }] });
    await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
    await expect(page.locator('.print-sheet')).toContainText('原来相差');
  });
  expect(errors).toEqual([]);
});

test('J12 customize eleven selected mistakes on desktop', async ({ page }, info) => {
  const attempts = Array.from({ length: 11 }, (_, i) => ({
    source: 'practice', subject: 'math', skill: '加法变式练习', question: `${i}+2=?`, student: '0', correct: String(i + 2), right: false,
  }));
  await page.request.post('/api/attempts', { data: { attempts } });
  await step(page, info, 1, 'eleven-selected', async () => {
    await page.goto('/parent/dashboard?skill=' + encodeURIComponent('加法变式练习'));
    await page.getByLabel('全选本页').check();
    await expect(page.getByText('已选 11 道错题')).toBeVisible();
    await page.getByRole('button', { name: '用选中的错题出练习' }).click();
    await expect(page.getByLabel('题目数量')).toHaveValue('11');
    await page.getByLabel('难度').selectOption('basic');
    await page.getByLabel('参考孩子以前的错题').uncheck();
    // Saved prompt persists across visits and can be removed cleanly
    const delBtn = page.getByRole('button', { name: '删除常用要求 20以内' });
    if (await delBtn.count()) {
      await delBtn.click();
      await expect(delBtn).toHaveCount(0);
    }
  });
  await step(page, info, 2, 'eleven-printed', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await makeSheet(page).click();
    const data = (await making).postDataJSON();
    expect(data).toMatchObject({ count: 11, difficulty: 'basic', useMistakes: false });
    expect(data.mistakes).toHaveLength(11);
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(11);
  });
});
