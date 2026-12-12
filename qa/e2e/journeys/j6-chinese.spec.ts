// J6 语文 check (docs/SPEC-qa.md Rule 2; .claude/skills/verify-tutor/features/j6-chinese.md):
// a 语文 sheet → marks → 怎么拼 spells the wrong-tone syllable → 怎么写 shows stroke order → 听讲解 explains.
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { serveStrokeData } from './strokes-fixture';

test('J6 语文 check: 怎么拼 spells dà, 怎么写 draws 田 stroke by stroke, 听讲解 explains', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await serveStrokeData(page);

  await step(page, info, 1, 'marks', async () => {
    await page.goto('/check');
    await pickPhoto(page, 'sheet-4.png');
    await page.getByRole('button', { name: '语文' }).click();
    await page.getByRole('button', { name: '开始检查' }).click();
    await page.getByRole('button', { name: '都对，开始批改' }).click();
    await expect(page.getByText('答对 2 / 4 题')).toBeVisible();
    await expect(page.locator('.it.bad')).toHaveCount(2);
  });

  const tone = page.locator('.it.bad').filter({ hasText: '给“大”注音' });
  const char = page.locator('.it.bad').filter({ hasText: 'tián' });

  await step(page, info, 2, 'how-to-spell', async () => {
    await expect(tone).toContainText('应该是 dà');
    await tone.getByRole('button', { name: '🔤 怎么拼' }).click();
    await expect(tone.locator('.pinyin-formula')).toHaveText('d + a → dà');
    await expect(tone.locator('.pinyin-steps')).toContainText('第四声，声调标在 a 上');
  });

  await step(page, info, 3, 'how-to-write', async () => {
    await expect(char).toContainText('应该是 田');
    await char.getByRole('button', { name: '✍️ 怎么写' }).click();
    await expect(char.getByLabel('“田”的笔顺').locator('svg')).toBeVisible();
    await expect(char).not.toContainText('笔顺动画需要联网');
    await char.getByRole('button', { name: /一笔一笔/ }).click();
    await expect(char.getByRole('button', { name: /一笔一笔/ })).toContainText('（第 1 / 2 笔）');
  });

  await step(page, info, 4, 'explanation', async () => {
    const spoken = page.waitForResponse((r) => r.url().endsWith('/api/speak') && r.request().method() === 'POST', { timeout: 5000 });
    await char.getByRole('button', { name: '听讲解' }).click();
    await expect(char.locator('.ex').last()).toContainText('田里面的竖有没有出头');
    await char.getByRole('button', { name: /我试过了/ }).click();
    await expect(char.locator('.ex').last()).toContainText('方方的田地');
    await expect(char.locator('.ex').last()).toContainText('中间是一个“十”');
    const audio = await spoken;
    expect(audio.status()).toBe(200);
    expect((await audio.body()).length).toBeGreaterThan(0);
  });

  expect(errors).toEqual([]);
});
