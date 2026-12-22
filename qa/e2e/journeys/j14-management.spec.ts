import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectFigure } from '../figure-probe';
import { png, REATTACH, SHEET_A, SHEET_B, SHEET_C, SHEET_D, SHEET_E, SHEET_R, type FigureSheet } from '../figure-sheets';
import { startFigureWorld } from '../figure-world';
import { consoleErrors, MAC, step, viewportStep } from './steps';

test.use(MAC);

test('J14 parent edits answers and removes individual or selected records', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const base = { source: 'practice', subject: 'math', skill: 'J14管理', correct: '13', right: false, err: 'careless' };
  await page.request.post('/api/attempts', { data: { attempts: [
    { ...base, question: '8 + 5 =', student: '12' },
    { ...base, question: '9 + 4 =', student: '13', right: true },
    { ...base, question: '7 + 6 =', student: '11' },
  ] } });
  await step(page, info, 1, 'edit-and-refresh-statistics', async () => {
    await page.goto('/parent/dashboard?skill=J14%E7%AE%A1%E7%90%86&result=all');
    const row = page.locator('.mist').filter({ has: page.getByText('8 + 5 =', { exact: true }) });
    await row.getByRole('button', { name: '编辑', exact: true }).click();
    const editor = page.getByRole('form', { name: '编辑答题记录' });
    await editor.getByLabel('孩子的答案').fill('13');
    await editor.getByLabel('对错状态').selectOption('true');
    await editor.getByLabel('答题日期').fill('2026-11-01');
    await editor.getByRole('button', { name: '保存修改' }).click();
    await expect(row).toContainText('✓ 13');
    await expect(row).toContainText('2026-11-01');
    await page.reload();
    await expect(row).toContainText('2026-11-01');
  });
  await step(page, info, 2, 'cancel-single-delete', async () => {
    const row = page.locator('.mist').filter({ has: page.getByText('9 + 4 =', { exact: true }) });
    page.once('dialog', dialog => dialog.dismiss());
    await row.getByRole('button', { name: '删除', exact: true }).click();
    await expect(row).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: '删除', exact: true }).click();
    await expect(row).toHaveCount(0);
  });
  await step(page, info, 3, 'phone-multiple-delete', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('checkbox', { name: '全选本页' }).check();
    await expect(page.getByText('已选 2 条记录')).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
    page.once('dialog', async dialog => { expect(dialog.message()).toContain('2 条'); await dialog.accept(); });
    await page.getByRole('button', { name: '批量删除' }).click();
    await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
    const remaining = await page.request.get('/api/attempts?skill=J14%E7%AE%A1%E7%90%86');
    expect((await remaining.json()).total).toBe(0);
  });
  expect(errors).toEqual([]);
});

// T107 C figure-history: five synthetic sheets (three same-stem 数一数 sheets with different solids, a clipped page whose
// figure cannot be placed, a text-only control) go through the real 检查作业 page, then 学习情况 is reloaded, restarted and zoomed.
// A private server (own temp database, restartable) keeps the journeys' shared instance clean. Rows are told apart by the
// answer on screen (应该是 2 / 4 / 3 / 6 / 7), and every image is decoded in the page and compared with independent pixels.
const ALL = [SHEET_A, SHEET_B, SHEET_R, SHEET_D];
const others = (s: FigureSheet) => ALL.filter((x) => x !== s);
const GROWN = { x: 0.49, y: 0.24, w: 0.42, h: 0.44 }; // sheet B's region after one 放大 (+0.02 each side, centred)
const stemRow = (page: Page, answer: number) => page.locator('.mist').filter({ has: page.locator('.should', { hasText: new RegExp(`^✓ 应该是 ${answer}$`) }) });
const photo = (s: FigureSheet) => ({ name: `sheet-${s.id}.png`, mimeType: 'image/png', buffer: png(s) });

const checkAndSave = async (page: Page, base: string, s: FigureSheet, between?: () => Promise<void>) => {
  await page.goto(`${base}/check`);
  await page.locator('input[type=file]:not([capture])').setInputFiles(photo(s));
  await page.getByRole('button', { name: '开始检查', exact: true }).click();
  await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
  await between?.();
  const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
  expect((await saving).status()).toBe(200);
};

const figureUrl = async (page: Page, answer: number) => {
  const thumb = stemRow(page, answer).locator('.figure-thumb img');
  await expect(thumb).toBeVisible();
  await thumb.scrollIntoViewIfNeeded(); // lazy-loaded below the fold
  await expect.poll(() => thumb.evaluate((el) => { const img = el as unknown as { complete: boolean; naturalWidth: number }; return img.complete && img.naturalWidth > 0; }), `row ${answer}: the thumbnail did not decode`).toBe(true);
  return (await thumb.getAttribute('src'))!;
};

const expectRows = async (page: Page, base: string) => {
  await page.goto(`${base}/parent/dashboard?result=all`);
  await expect(page.locator('.history .mist')).toHaveCount(5); // three same-stem sheets stay three rows
  await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
  await expectFigure(page, await figureUrl(page, 4), SHEET_B, others(SHEET_B), { region: GROWN });
  await expectFigure(page, await figureUrl(page, 3), SHEET_R, others(SHEET_R));
  await expect(stemRow(page, 6)).toContainText('配图缺失 · 请补充原图');
  await expect(stemRow(page, 7).locator('.mist-figure')).toHaveCount(0); // the text-only control is left alone
  await expect(page.locator('.figure-retention')).toContainText('删除记录时配图会一起删除');
};

const zoom = async (page: Page, answer: number) => {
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

test('J14 figure-history: same-stem questions keep their own figures through reload, restart, reattachment and deletion', async ({ page }, info) => {
  test.setTimeout(240_000);
  const world = await startFigureWorld(process.env.QA_FIGURE_PORT ? Number(process.env.QA_FIGURE_PORT) : undefined);
  try {
    const base = world.url;
    const errors = consoleErrors(page);
    const staged: number[] = [];
    page.on('response', (r) => { if (r.url().endsWith('/api/figures') && r.request().method() === 'POST') staged.push(r.status()); });
    await page.setViewportSize({ width: 1280, height: 900 });

    await step(page, info, 1, 'sheet-a-crop-preview', async () => {
      await checkAndSave(page, base, SHEET_A, async () => {
        const card = page.locator('.figure-card[data-figure="1"]');
        await expect(card.locator('img.figure-preview')).toBeVisible(); // the crop is previewed before she confirms
        await expect(card).toHaveClass(/staged/);
      });
      expect(staged).toEqual([201]);
    });

    await step(page, info, 2, 'sheet-b-adjust', async () => {
      await checkAndSave(page, base, SHEET_B, async () => {
        const card = page.locator('.figure-card[data-figure="1"]');
        await expect(card).toHaveClass(/staged/);
        const before = await card.locator('img.figure-preview').getAttribute('src');
        await card.getByRole('button', { name: '调整配图' }).click();
        await card.getByRole('group', { name: '调整配图位置' }).getByRole('button', { name: '放大' }).click();
        await expect(card).toHaveClass(/staged/);
        await expect(card.locator('img.figure-preview')).not.toHaveAttribute('src', before!); // a new crop replaced the old one
      });
    });

    await step(page, info, 3, 'rotated-clipped-and-text-only', async () => {
      await checkAndSave(page, base, SHEET_R);
      await checkAndSave(page, base, SHEET_D, async () => {
        await expect(page.locator('.figure-card[data-figure="1"]')).toContainText('配图缺失 · 请补充配图'); // never silently complete
      });
      await checkAndSave(page, base, SHEET_C);
    });

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await viewportStep(page, info, 4, 'history-zoom', async () => {
        await expectRows(page, base);
        await zoom(page, 2);
        await zoom(page, 4);
        const thumb = await stemRow(page, 2).locator('.figure-thumb img').boundingBox();
        expect(thumb!.width).toBeGreaterThan(100); // legible on a phone too
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
      });
    }

    await step(page, info, 5, 'restart-backend', async () => {
      await world.restart(); // same database, same figure folder
      await expectRows(page, base);
      await page.reload();
      await expectRows(page, base);
    });

    await step(page, info, 6, 'reattach-missing-and-clear-traces', async () => {
      const row = stemRow(page, 6);
      await row.locator('input[type=file]').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png(REATTACH) });
      await expect(row.locator('.figure-thumb img')).toBeVisible();
      await expect(row).not.toContainText('配图缺失');
      await expectFigure(page, await figureUrl(page, 6), REATTACH, ALL, { region: { x: 0, y: 0, w: 1, h: 1 }, pad: 0 });
      expect((await page.request.delete(`${base}/api/trace`)).status()).toBe(200); // clearing traces never removes a figure
      await page.reload();
      await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
    });

    await step(page, info, 7, 'delete-one-keeps-the-others', async () => {
      const url = await figureUrl(page, 4);
      expect((await page.request.get(base + url)).status()).toBe(200);
      page.once('dialog', (d) => void d.accept());
      await stemRow(page, 4).getByRole('button', { name: '删除', exact: true }).click();
      await expect(page.locator('.history .mist')).toHaveCount(4);
      expect((await page.request.get(base + url)).status()).toBe(404); // access is revoked with the record
      await expectFigure(page, await figureUrl(page, 2), SHEET_A, others(SHEET_A));
      await expectFigure(page, await figureUrl(page, 3), SHEET_R, others(SHEET_R));
    });

    // T107 review #3: one sheet, two sections that both print question 1 (no part): two occurrences, each with its own figure state.
    await step(page, info, 8, 'two-sections-both-question-1', async () => {
      await checkAndSave(page, base, SHEET_E, async () => {
        const cards = page.locator('.figure-card');
        await expect(cards).toHaveCount(2); // one slot per occurrence id, not one per printed number
        await expect(cards.nth(0)).toHaveClass(/staged/);
        await expect(cards.nth(1)).toContainText('配图缺失 · 请补充配图');
      });
      await page.goto(`${base}/parent/dashboard?result=all`);
      await expect(page.locator('.history .mist')).toHaveCount(6);
      await expectFigure(page, await figureUrl(page, 8), SHEET_E, others(SHEET_E));
      await expect(stemRow(page, 9)).toContainText('配图缺失 · 请补充原图'); // the second occurrence never borrows the first one's picture
      await expect(stemRow(page, 9).locator('.figure-thumb')).toHaveCount(0);
    });

    // T107 review #13: the file disappears from disk while the database link remains: the row says missing and offers reattachment.
    await step(page, info, 9, 'file-removed-on-disk', async () => {
      await page.goto(`${base}/parent/dashboard?result=all`);
      const served = await (await page.request.get(base + await figureUrl(page, 8))).body();
      const folder = join(world.dataDir, 'figures');
      const file = readdirSync(folder).find((f) => readFileSync(join(folder, f)).equals(served));
      expect(file).toBeTruthy();
      rmSync(join(folder, file!));
      await page.reload();
      const row = stemRow(page, 8);
      await expect(row).toContainText('配图缺失 · 请补充原图');
      await expect(row.locator('.figure-thumb')).toHaveCount(0); // no broken picture
      await row.locator('input[type=file]').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png(REATTACH) });
      await expect(row.locator('.figure-thumb img')).toBeVisible();
      await expectFigure(page, await figureUrl(page, 8), REATTACH, ALL, { region: { x: 0, y: 0, w: 1, h: 1 }, pad: 0 });
    });

    expect(errors).toEqual([]);
  } finally { await world.close(); }
});
