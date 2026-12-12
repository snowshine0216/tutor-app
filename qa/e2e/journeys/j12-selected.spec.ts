import { expect, test } from '@playwright/test';
import { consoleErrors, MAC, step } from './steps';

test.use(MAC);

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
    await expect(page.getByText('已选 1 道错题')).toBeVisible();
  });
  await step(page, info, 2, 'phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('button', { name: '用选中的错题出练习' })).toBeEnabled();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 3, 'worksheet', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await page.getByRole('button', { name: '用选中的错题出练习' }).click();
    expect((await making).postDataJSON()).toMatchObject({ skill: '移多补少', mistakes: [{ question, student: '3', correct: '6' }] });
    await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
    await expect(page.locator('.print-sheet')).toContainText('原来相差');
  });
  expect(errors).toEqual([]);
});
