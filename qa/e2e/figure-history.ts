// J14 figure-history helpers (T107 C figure-history): five synthetic sheets (three same-stem 数一数 sheets with different
// solids, a clipped page whose figure cannot be placed, a text-only control) go through the real 检查作业 page, then 学习情况
// is reloaded, restarted and zoomed. Rows are told apart by the answer on screen (应该是 2 / 4 / 3 / 6 / 7), and every image is
// decoded in the page and compared with independent pixels.
import { expect, type Page } from '@playwright/test';
import { expectFigure } from './figure-probe';
import { png, SHEET_A, SHEET_B, SHEET_D, SHEET_R, type FigureSheet } from './figure-sheets';

export const ALL = [SHEET_A, SHEET_B, SHEET_R, SHEET_D];
export const others = (s: FigureSheet) => ALL.filter((x) => x !== s);
export const GROWN = { x: 0.49, y: 0.24, w: 0.42, h: 0.44 }; // sheet B's region after one 放大 (+0.02 each side, centred)
export const FULL = { region: { x: 0, y: 0, w: 1, h: 1 }, pad: 0 }; // the whole 补充原图 upload is the figure
export const stemRow = (page: Page, answer: number) => page.locator('.mist').filter({ has: page.locator('.should', { hasText: new RegExp(`^✓ 应该是 ${answer}$`) }) });
export const photo = (s: FigureSheet) => ({ name: `sheet-${s.id}.png`, mimeType: 'image/png', buffer: png(s) });

export const checkAndSave = async (page: Page, base: string, s: FigureSheet, between?: () => Promise<void>) => {
  await page.goto(`${base}/check`);
  await page.locator('input[type=file]:not([capture])').setInputFiles(photo(s));
  await page.getByRole('button', { name: '开始检查', exact: true }).click();
  await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
  await between?.();
  const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
  expect((await saving).status()).toBe(200);
};

export const figureUrl = async (page: Page, answer: number) => {
  const thumb = stemRow(page, answer).locator('.figure-thumb img');
  await expect(thumb).toBeVisible();
  await thumb.scrollIntoViewIfNeeded(); // lazy-loaded below the fold
  await expect.poll(() => thumb.evaluate((el) => { const img = el as unknown as { complete: boolean; naturalWidth: number }; return img.complete && img.naturalWidth > 0; }), `row ${answer}: the thumbnail did not decode`).toBe(true);
  return (await thumb.getAttribute('src'))!;
};

export const expectRows = async (page: Page, base: string) => {
  await page.goto(`${base}/parent/dashboard?result=all`);
  await expect(page.locator('.history .mist')).toHaveCount(5); // three same-stem sheets stay three rows
  await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
  await expectFigure(page, await figureUrl(page, 4), SHEET_B, others(SHEET_B), { region: GROWN });
  await expectFigure(page, await figureUrl(page, 3), SHEET_R, others(SHEET_R));
  await expect(stemRow(page, 6)).toContainText('配图缺失 · 请补充原图');
  await expect(stemRow(page, 7).locator('.mist-figure')).toHaveCount(0); // the text-only control is left alone
  await expect(page.locator('.figure-retention')).toContainText('删除记录时配图会一起删除');
};

export const zoom = async (page: Page, answer: number) => {
  const row = stemRow(page, answer);
  const open = row.getByRole('button', { name: '放大配图：数一数，有几个正方体？' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '配图：数一数，有几个正方体？' });
  await expect(dialog).toBeVisible();
  const box = await dialog.locator('img').boundingBox();
  const view = page.viewportSize()!;
  expect(box!.width).toBeLessThanOrEqual(view.width);
  expect(box!.width).toBeGreaterThan(100);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused(); // keyboard users land back on the thumbnail
};
