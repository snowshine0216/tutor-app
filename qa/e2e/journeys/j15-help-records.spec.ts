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

test('J15 B12 a first practice miss survives immediate exit and a correction without duplicate writes', async ({ page }, info) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/check');
    await pickPhoto(page, 'sheet-1.png');
    await page.getByRole('button', { name: '开始检查', exact: true }).click();
    await page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
    await page.getByRole('tab', { name: '练一练', exact: true }).click();
    await expect(page.getByRole('textbox', { name: '在这里写答案' })).toBeVisible();
    const before = (await (await page.request.get('/api/attempts?source=practice&size=100')).json()).total;
    await page.getByRole('textbox', { name: '在这里写答案' }).fill('999');
    const saving = page.waitForResponse(r => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '检查', exact: true }).click();
    // Leave the question on its first hint; saving must not wait for Next or completion.
    await page.getByRole('tab', { name: '家长', exact: true }).click();
    expect((await saving).status()).toBe(200);
    await step(page, info, 4, 'practice-exit-desktop-and-phone', async () => {
      await expect(page.locator('.history .mist').filter({ hasText: '她写的 999' }).first()).toBeVisible();
      const history = await (await page.request.get('/api/attempts?source=practice&size=100')).json();
      expect(history.total).toBe(before + 1);
      expect(history.rows[0]).toMatchObject({ student: '999', right: false });
      await page.screenshot({ path: info.outputPath(`practice-dashboard-${width}.png`), fullPage: true });
    });
    await page.getByRole('tab', { name: '练一练', exact: true }).click();
    await page.getByRole('textbox', { name: '在这里写答案' }).fill(ANSWERS[0]);
    await page.getByRole('button', { name: '检查', exact: true }).click();
    await expect(page.locator('.fb.ok')).toBeVisible();
    await step(page, info, 5, 'practice-correction-desktop-and-phone', async () => {
      await page.getByRole('tab', { name: '家长', exact: true }).click();
      const history = await (await page.request.get('/api/attempts?source=practice&size=100')).json();
      expect(history.total).toBe(before + 1);
      expect(history.rows[0]).toMatchObject({ student: '999', right: false });
      await page.screenshot({ path: info.outputPath(`practice-dashboard-${width}.png`), fullPage: true });
    });
  }
});
