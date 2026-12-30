import { expect, type Page } from '@playwright/test';

const file = (text: string) => ({ name: text + '.html', mimeType: 'text/html', buffer: Buffer.from(
  `<!doctype html><!-- <head> --><p>${text}</p><script>try { parent.document.title } catch { document.querySelector('p').append(' ✓') }</script>`) });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

export const addTabs = async (page: Page) => {
  await page.goto('/parent/settings');
  for (const name of ['字卡', '口算']) {
    await page.getByLabel('标签名称').fill(name, { timeout: 5000 });
    await page.getByLabel('HTML 文件', { exact: true }).setInputFiles(file(name));
    await page.getByRole('button', { name: '添加标签' }).click();
    await expect(tab(page, name)).toBeVisible();
  }
  await expect(page.getByText('字卡.html', { exact: true })).toBeVisible();
  await tab(page, '字卡').click();
  await page.waitForURL(/\/html\?id=\d+$/);
  await page.reload();
  await expect(page.frameLocator('iframe').getByText('字卡 ✓')).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  const policy = page.frameLocator('iframe').locator('meta[http-equiv="Content-Security-Policy" i]');
  await expect(policy).toHaveAttribute('content', /default-src 'none'/);
};

export const replaceTab = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/parent/settings');
  const original = await tab(page, '字卡').getAttribute('href');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '替换字卡' }).click();
  await (await picker).setFiles(file('新版'));
  await expect(page.getByText('已替换「字卡」')).toBeVisible();
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  expect(await tab(page, '字卡').getAttribute('href')).toBe(original);
  expect((await page.getByRole('tablist').getByRole('tab').allTextContents()).slice(-3)).toEqual(['字卡', '口算', '家长']);
  await tab(page, '字卡').click();
  await expect(page.frameLocator('iframe').getByText('新版 ✓')).toBeVisible();
  await tab(page, '口算').click();
  await expect(page.frameLocator('iframe').getByText('口算 ✓')).toBeVisible();
  await expect(tab(page, '口算')).toHaveClass(/\bon\b/);
  await expect(tab(page, '字卡')).not.toHaveClass(/\bon\b/);
};

export const removeTabs = async (page: Page) => {
  await page.goto('/parent/settings');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: '删除字卡' }).click();
  await expect(tab(page, '字卡')).toBeVisible();
  for (const name of ['字卡', '口算']) {
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: '删除' + name }).click();
    await expect(tab(page, name)).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel('标签名称')).toBeVisible();
    await expect(tab(page, name)).toHaveCount(0);
  }
};
