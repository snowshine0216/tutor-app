import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { ANSWERS } from '../practice-print';

test('J15 help questions leave answer history and first-try accuracy unchanged', async ({ page, request }, info) => {
  const errors = consoleErrors(page);
  const before = (await (await request.get('/api/summary')).json()).total;
  const saves: unknown[] = [];
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/attempts')) saves.push(r.postDataJSON()); });
  await step(page, info, 1, 'unanswered-photo', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-1.png');
    await page.getByRole('button', { name: '开始检查' }).click();
    await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
    for (let n = 1; n <= 5; n++) await page.getByRole('textbox', { name: `第 ${n} 题的答案`, exact: true }).fill('');
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.locator('.it.blank')).toHaveCount(5);
    expect(saves).toEqual([]);
    expect((await (await request.get('/api/summary')).json()).total).toBe(before);
  });
  await step(page, info, 2, 'typed-help', async () => {
    await page.getByRole('tab', { name: '练一练', exact: true }).click();
    const answer = page.getByRole('textbox', { name: '在这里写答案' });
    await answer.fill('这题怎么做？');
    await page.getByRole('button', { name: '检查', exact: true }).click();
    await expect(page.locator('.fb.help')).toBeVisible();
    await page.getByRole('button', { name: '检查', exact: true }).click();
    await expect(page.getByRole('button', { name: '下一题', exact: true })).toHaveCount(0);
    expect(saves).toEqual([]);
    expect((await (await request.get('/api/summary')).json()).total).toBe(before);
  });
  await step(page, info, 3, 'answer-after-help', async () => {
    const saving = page.waitForResponse(r => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('textbox', { name: '在这里写答案' }).fill(ANSWERS[0]);
    await page.getByRole('button', { name: '检查', exact: true }).click();
    await expect(page.locator('.fb.ok')).toBeVisible();
    expect((await saving).status()).toBe(200);
    expect(saves).toEqual([{ attempts: [expect.objectContaining({ right: true, student: ANSWERS[0] })] }]);
    expect((await (await request.get('/api/summary')).json()).total).toBe(before + 1);
  });
  expect(errors).toEqual([]);
});
