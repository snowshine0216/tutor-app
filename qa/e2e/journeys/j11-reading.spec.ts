import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, MIC_LAUNCH } from './mic';

test.use(MIC_LAUNCH);

test('J11 read a photo, pause at words, ask by text or voice, review a saved word', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await step(page, info, 1, 'photo', async () => {
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.getByText('先学知识点', { exact: false })).toBeVisible(); // F4 (R61): the knowledge box comes first
    await expect(page.getByText('连线题就是把左边的词')).toBeVisible();
    await button('学会了，看题目').click();
    await expect(page.getByText('画一条线')).toBeVisible();
    await expect(page.getByText('整句的意思')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0); // 视频小演示 is off by default (B2)
  });
  await step(page, info, 2, 'word', async () => {
    await button('下一个词').click();
    await button('记为生词 each').click();
    await expect(page.getByText(/已记入知识库/)).toBeVisible();
  });
  await step(page, info, 3, 'sentence', async () => {
    await button('听懂了，看整句').click();
    await page.getByLabel('继续提问').fill('each 是什么意思？');
    await button('提问').click();
    await expect(page.getByText(/each 是每一个/)).toBeVisible();
    await expect(button('记为生词 each')).toBeVisible();
    await page.getByText('右边的选项', { exact: false }).click();
    await expect(button('b. a fruit')).toBeVisible();
  });
  await step(page, info, 4, 'voice', async () => {
    const socket = page.waitForEvent('websocket');
    await button('语音追问').click();
    expect((await socket).url()).toContain('/ws/voice?reading=');
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('结束语音').click();
  });
  await step(page, info, 5, 'retry-phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel('想看哪一题？').fill('第1题');
    await button('重新识别').click();
    await button('学会了，看题目').click();
    await expect(page.getByText('画一条线')).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 6, 'notebook', async () => {
    await page.getByRole('tab', { name: '家长' }).click();
    await page.getByRole('tab', { name: '知识库' }).click();
    const card = page.getByRole('article').filter({ hasText: 'each' });
    await expect(card).toContainText('还不认识');
    await card.getByRole('button', { name: '已学会' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.reload();
    await expect(card).toContainText('已学会');
  });
  await step(page, info, 7, 'word-practice', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await page.getByRole('article').filter({ hasText: 'each' }).getByRole('button', { name: '生成练习单' }).click();
    expect((await making).postDataJSON()).toMatchObject({ subject: 'english', skill: 'each', focus: 'each · 每一个' });
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
    await expect(page.locator('.print-sheet')).toContainText('Each child');
  });
  expect(errors).toEqual([]);
});
