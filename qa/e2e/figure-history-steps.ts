// The nine numbered steps of J14 figure-history, one named function each (T107 review #17: no 100-line callback).
// The spec runs them in order through `step(...)`, so the screenshots and step names are unchanged.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { expectFigure } from './figure-probe';
import { png, REATTACH, SHEET_A, SHEET_B, SHEET_C, SHEET_D, SHEET_E, SHEET_R } from './figure-sheets';
import { startFigureWorld } from './figure-world';
import { ALL, checkAndSave, figureUrl, FULL, expectRows, others, stemRow, zoom } from './figure-history';

export type Run = { page: Page; base: string; world: Awaited<ReturnType<typeof startFigureWorld>>; staged: number[] };
const MISSING_CROP = '配图缺失 · 请补充配图';
const MISSING_ORIGINAL = '配图缺失 · 请补充原图';

// Runs `body` on a private figure server (own temp database, restartable) that is always closed afterwards. Every crop
// upload status is recorded in `run.staged`, and the page starts at desktop width.
export const withRun = async (page: Page, body: (run: Run) => Promise<void>) => {
  const world = await startFigureWorld({ figures: true, port: process.env.QA_FIGURE_PORT ? Number(process.env.QA_FIGURE_PORT) : undefined });
  try {
    const run: Run = { page, base: world.url, world, staged: [] };
    page.on('response', (r) => { if (r.url().endsWith('/api/figures') && r.request().method() === 'POST') run.staged.push(r.status()); });
    await page.setViewportSize({ width: 1280, height: 900 });
    await body(run);
  } finally { await world.close(); }
};

export const sheetACropPreview = async ({ page, base, staged }: Run) => {
  await checkAndSave(page, base, SHEET_A, async () => {
    const card = page.locator('.figure-card[data-figure="1"]');
    await expect(card.locator('img.figure-preview')).toBeVisible(); // the crop is previewed before she confirms
    await expect(card).toHaveClass(/staged/);
  });
  expect(staged).toEqual([201]);
};

export const sheetBAdjust = async ({ page, base }: Run) => {
  await checkAndSave(page, base, SHEET_B, async () => {
    const card = page.locator('.figure-card[data-figure="1"]');
    await expect(card).toHaveClass(/staged/);
    const before = await card.locator('img.figure-preview').getAttribute('src');
    await card.getByRole('button', { name: '调整配图' }).click();
    await card.getByRole('group', { name: '调整配图位置' }).getByRole('button', { name: '放大' }).click();
    await expect(card).toHaveClass(/staged/);
    await expect(card.locator('img.figure-preview')).not.toHaveAttribute('src', before!); // a new crop replaced the old one
  });
};

export const rotatedClippedAndTextOnly = async ({ page, base }: Run) => {
  await checkAndSave(page, base, SHEET_R);
  await checkAndSave(page, base, SHEET_D, async () => {
    await expect(page.locator('.figure-card[data-figure="1"]')).toContainText(MISSING_CROP); // never silently complete
  });
  await checkAndSave(page, base, SHEET_C);
};

export const historyZoom = async ({ page, base }: Run, width: number) => {
  await expectRows(page, base);
  await zoom(page, 2);
  await zoom(page, 4);
  const thumb = await stemRow(page, 2).locator('.figure-thumb img').boundingBox();
  expect(thumb!.width).toBeGreaterThan(100); // legible on a phone too
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

export const restartBackend = async ({ page, base, world }: Run) => {
  await world.restart(); // same database, same figure folder
  await expectRows(page, base);
  await page.reload();
  await expectRows(page, base);
};

export const reattachMissingAndClearTraces = async ({ page, base }: Run) => {
  const row = stemRow(page, 6);
  await row.locator('input[type=file]').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png(REATTACH) });
  await expect(row.locator('.figure-thumb img')).toBeVisible();
  await expect(row).not.toContainText('配图缺失');
  await expectFigure(page, await figureUrl(page, 6), REATTACH, ALL, FULL);
  expect((await page.request.delete(`${base}/api/trace`)).status()).toBe(200); // clearing traces never removes a figure
  await page.reload();
  await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
};

export const deleteOneKeepsTheOthers = async ({ page, base }: Run) => {
  const url = await figureUrl(page, 4);
  expect((await page.request.get(base + url)).status()).toBe(200);
  page.once('dialog', (d) => void d.accept());
  await stemRow(page, 4).getByRole('button', { name: '删除', exact: true }).click();
  await expect(page.locator('.history .mist')).toHaveCount(4);
  expect((await page.request.get(base + url)).status()).toBe(404); // access is revoked with the record
  await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
  await expectFigure(page, await figureUrl(page, 3), SHEET_R, others(SHEET_R));
};

// T107 review #3: one sheet, two sections that both print question 1 (no part): two occurrences, each with its own figure state.
export const twoSectionsBothQuestion1 = async ({ page, base }: Run) => {
  await checkAndSave(page, base, SHEET_E, async () => {
    const cards = page.locator('.figure-card');
    await expect(cards).toHaveCount(2); // one slot per occurrence id, not one per printed number
    await expect(cards.nth(0)).toHaveClass(/staged/);
    await expect(cards.nth(1)).toContainText(MISSING_CROP);
  });
  await page.goto(`${base}/parent/dashboard?result=all`);
  await expect(page.locator('.history .mist')).toHaveCount(6);
  await expectFigure(page, await figureUrl(page, 8), SHEET_E, others(SHEET_E));
  await expect(stemRow(page, 9)).toContainText(MISSING_ORIGINAL); // the second occurrence never borrows the first one's picture
  await expect(stemRow(page, 9).locator('.figure-thumb')).toHaveCount(0);
};

// T107 review #13: the file disappears from disk while the database link remains: the row says missing and offers reattachment.
export const fileRemovedOnDisk = async ({ page, base, world }: Run) => {
  await page.goto(`${base}/parent/dashboard?result=all`);
  const served = await (await page.request.get(base + await figureUrl(page, 8))).body();
  const folder = join(world.dataDir, 'figures');
  const file = readdirSync(folder).find((f) => readFileSync(join(folder, f)).equals(served));
  expect(file).toBeTruthy();
  rmSync(join(folder, file!));
  await page.reload();
  const row = stemRow(page, 8);
  await expect(row).toContainText(MISSING_ORIGINAL);
  await expect(row.locator('.figure-thumb')).toHaveCount(0); // no broken picture
  await row.locator('input[type=file]').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png(REATTACH) });
  await expect(row.locator('.figure-thumb img')).toBeVisible();
  await expectFigure(page, await figureUrl(page, 8), REATTACH, ALL, FULL);
};
