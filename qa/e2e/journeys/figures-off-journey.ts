// J1 figures-off (T108): with FIGURES_ENABLED off, the production default, a synthetic diagram sheet is checked, confirmed and
// saved exactly as before the figure feature: no crop preview, no staging request, no 配图 text on the check page or in 学习情况.
// The sheet's scripted reply does carry a diagram region (qa/e2e/figure-sheets.ts); the server must ignore it.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';
import { photo } from '../figure-history';
import { startFigureWorld } from '../figure-world';
import { SHEET_A } from '../figure-sheets';

const FIGURE_TEXT = /配图|调整配图|补充原图|配图缺失/;
const noFigureText = (page: Page) => expect(page.locator('body')).not.toContainText(FIGURE_TEXT);

const readings = async (page: Page, base: string) => {
  await page.goto(`${base}/check`);
  await page.locator('input[type=file]:not([capture])').setInputFiles(photo(SHEET_A));
  await page.getByRole('button', { name: '开始检查', exact: true }).click();
  await expect(page.getByRole('button', { name: '都对，开始批改' })).toBeVisible();
  await expect(page.locator('.items .it')).toHaveCount(1);
  await expect(page.locator('.figure-card')).toHaveCount(0);
  await expect(page.locator('img.figure-preview')).toHaveCount(0);
  await noFigureText(page);
};

const saveAndHistory = async (page: Page, base: string, saves: unknown[]) => {
  const saving = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '都对，开始批改', exact: true }).click();
  expect((await saving).status()).toBe(200);
  expect(saves).toHaveLength(1);
  expect(JSON.stringify(saves[0])).not.toMatch(/figure|occ/); // the save carries no figure binding
  await page.goto(`${base}/parent/dashboard?result=all`);
  await expect(page.locator('.history .mist')).toHaveCount(1);
  await expect(page.locator('.mist-figure, .figure-retention')).toHaveCount(0);
  await noFigureText(page);
};

export const figuresOff = async (page: Page, info: TestInfo) => {
  const world = await startFigureWorld({ figures: false });
  try {
    const errors = consoleErrors(page);
    const staging: string[] = [];
    const saves: unknown[] = [];
    await page.route('**/api/figures', async (route) => { staging.push(route.request().method()); await route.continue(); }); // the route spy
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/attempts')) saves.push(r.postDataJSON()); });
    await step(page, info, 1, 'diagram-sheet-readings', () => readings(page, world.url));
    await step(page, info, 2, 'save-and-history', () => saveAndHistory(page, world.url, saves));
    expect(staging).toEqual([]); // no staging request at any point
    const probe = await page.request.get(`${world.url}/api/attempts/any/figure`);
    expect(probe.status()).toBe(404);
    await page.unroute('**/api/figures');
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};
