// Shared journey helpers: a numbered screenshot per step, and the page's console errors collected for the end check.
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

// Private on purpose: verify counts a numbered picture only when a step() or viewportStep() call declares it.
const shot = async (page: Page, info: TestInfo, n: number, name: string): Promise<void> => {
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
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/') && r.status() >= 400) errors.push(`HTTP ${r.status()} ${path}`);
  });
  // net::ERR_ABORTED is the browser cancelling in-flight requests (fonts) when the journey navigates away: not an app error.
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    if (why !== 'net::ERR_ABORTED') errors.push(`requestfailed: ${r.url().slice(0, 60)} ${why}`);
  });
  return errors;
};

/** A synthetic worksheet from qa/fixtures/images/ (never a real photo of her work). */
export const sheet = (name: string): string => fileURLToPath(new URL(`../../fixtures/images/${name}`, import.meta.url));

/** 从相册选: the photo-library input (the camera input has capture="environment"). */
type PhotoInput = string | { name: string; mimeType: string; buffer: Buffer };

export const pickPhoto = async (page: Page, image: PhotoInput): Promise<void> => {
  const another = page.getByRole('button', { name: '再检查一张', exact: true });
  if (new URL(page.url()).pathname === '/check') {
    await expect(another.or(page.getByRole('button', { name: '开始检查', exact: true }))).toBeVisible();
  }
  if (await another.isVisible()) await another.click();
  await page.locator('input[type=file]:not([capture])').setInputFiles(typeof image === 'string' ? sheet(image) : image);
};

/** The parent's Mac: use in parent-page journeys with test.use(MAC). */
export const MAC = { viewport: { width: 1440, height: 900 }, video: { mode: 'on' as const, size: { width: 1440, height: 900 } } };

/** Grade a synthetic sheet through the child's check page and confirm the readings. */
export const checkSheet = async (page: Page, name: string): Promise<void> => {
  await page.goto('/check');
  await pickPhoto(page, name);
  await page.getByRole('button', { name: '开始检查' }).click();
  await page.getByRole('button', { name: '都对，开始批改' }).click();
  await page.getByText('批改结果').waitFor();
};

export const viewportStep = (page: Page, info: TestInfo, n: number, name: string, body: () => Promise<void>) =>
  step(page, info, n, name + '-' + page.viewportSize()?.width, body);

export const figuresOffResponse = async (page: Page, path: string, action: () => Promise<void>) => {
  const response = page.waitForResponse(r => r.url().endsWith(path));
  await action();
  expect((await (await response).json()).features).toEqual({ figures: false });
};

export const voiceSheet = async (page: Page, name: string) => {
  const settings: string[] = [];
  const track = (r: import('@playwright/test').Request) => { if (r.url().endsWith('/api/settings')) settings.push(r.url()); };
  page.on('request', track);
  await pickPhoto(page, name);
  await expect(page.locator('.talk-panel h3')).toHaveText('加法练习');
  page.off('request', track);
  expect(settings).toEqual([]);
};
