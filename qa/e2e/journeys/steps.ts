// Shared journey helpers: a numbered screenshot per step, and the page's console errors collected for the end check.
import { test, type Page, type TestInfo } from '@playwright/test';

export const shot = async (page: Page, info: TestInfo, n: number, name: string): Promise<void> => {
  const path = info.outputPath(`${String(n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(`${n} ${name}`, { path, contentType: 'image/png' });
};

/** Runs body as a named step and screenshots the page after it. */
export const step = (page: Page, info: TestInfo, n: number, name: string, body: () => Promise<void>): Promise<void> =>
  test.step(`${n} ${name}`, async () => { await body(); await shot(page, info, n, name); });

export const consoleErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
};
