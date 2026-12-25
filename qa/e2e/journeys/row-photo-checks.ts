// Shared low-level helpers, zoom assertions and error filter for the J14 worksheet photo journey (T127).
import { createHash } from 'node:crypto';
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { pickPhoto } from './steps';

export type PhotoRun = { sheetUrl: string; practiceId: string; induced: string[] };
export const rowPhotoRun = (): PhotoRun => ({ sheetUrl: '', practiceId: '', induced: [] });

export const SHEET = 'sheet-4.png';
export const [WRONG_A, WRONG_B, RIGHT_A, RIGHT_B] = ['给“大”注音 (  )', 'tián (  )', 'shān (  )', 'mù (  )'];
export const PRACTICE_Q = 'J14配图练习 6 + 7 =';
export const HELP_Q = '3 + 4 =';
export const DASH_CHINESE = '/parent/dashboard?subject=chinese&result=all';
export const DASH_CHINESE_WRONG = '/parent/dashboard?subject=chinese&result=wrong';
export const DASH_PRACTICE = '/parent/dashboard?skill=J14%E9%85%8D%E5%9B%BE&result=all';

export const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const rowByQ = (page: Page, q: string): Locator => page.locator('.mist').filter({ has: page.getByText(q, { exact: true }) });
export const editRow = (row: Locator) => row.getByRole('button', { name: '编辑', exact: true }).click();
export const formOf = (page: Page) => page.getByRole('form', { name: '编辑答题记录' });

export const checkSheetCaptureHash = async (page: Page): Promise<string> => {
  const gradeReq = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/grade'));
  await page.goto('/check');
  await pickPhoto(page, SHEET);
  await page.getByRole('button', { name: '开始检查' }).click();
  const payload = JSON.parse((await gradeReq).postData() ?? '{}') as { image?: string };
  await page.getByRole('button', { name: '都对，开始批改' }).click();
  await page.getByText('批改结果').waitFor();
  return sha256(Buffer.from(payload.image ?? '', 'base64'));
};

export const apiAttempts = async (page: Page) =>
  (await (await page.request.get('/api/attempts?size=100')).json()).rows as Array<{ id: string; question: string; photo?: { url: string } }>;

export const expectPhotoBytes = async (page: Page, url: string, expectedHash: string) => {
  const res = await page.request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toBe('private, max-age=86400');
  expect(sha256(await res.body())).toBe(expectedHash);
};

export const pageScrollWidth = (page: Page): Promise<number> => page.evaluate('document.documentElement.scrollWidth');

export const measureDialogImage = (dialog: Locator) => dialog.evaluate((el) => {
  const doc = el as unknown as {
    clientWidth: number;
    querySelector: (s: string) => { naturalWidth: number; getBoundingClientRect: () => { width: number; height: number } };
  };
  const img = doc.querySelector('.photo-zoom-body img');
  const g = globalThis as unknown as { getComputedStyle: (x: unknown) => { paddingLeft: string; paddingRight: string }; innerHeight: number };
  const s = g.getComputedStyle(el);
  const innerW = doc.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  const rect = img.getBoundingClientRect();
  return { naturalWidth: img.naturalWidth, width: rect.width, height: rect.height, innerW, vh: g.innerHeight };
}) as Promise<{ naturalWidth: number; width: number; height: number; innerW: number; vh: number }>;

export const scrollFullSize = async (dialog: Locator) => {
  const body = dialog.locator('.photo-zoom-body.full');
  await expect(body).toBeVisible();
  await expect.poll(() => body.evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)).toBe(true);
  const moved = await body.evaluate((el) => {
    el.scrollTop = Math.min(120, Math.max(0, el.scrollHeight - el.clientHeight));
    el.scrollLeft = Math.min(120, Math.max(0, el.scrollWidth - el.clientWidth));
    return el.scrollTop + el.scrollLeft;
  });
  expect(moved).toBeGreaterThan(0);
};

export const checkHiddenInputBoxAndFocus = async (page: Page, editor: Locator, width = 1280) => {
  const fileInput = editor.getByRole('group', { name: '配图' }).locator('input[type="file"]');
  const box = await fileInput.boundingBox();
  expect(box && box.width <= 2 && box.height <= 2, `hidden file input box too large: ${JSON.stringify(box)}`).toBe(true);
  expect(await pageScrollWidth(page)).toBeLessThanOrEqual(width);
  await editor.getByLabel('错误类型').focus();
  await page.keyboard.press('Tab');
  expect(await fileInput.evaluate((el) => (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement === el)).toBe(true);
  const outline = await fileInput.locator('..').evaluate((el) => {
    const s = (globalThis as unknown as { getComputedStyle: (x: unknown) => { outlineStyle: string; outlineWidth: string } }).getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(outline.style !== 'none' && outline.width >= 2, `missing focus ring on button: ${JSON.stringify(outline)}`).toBe(true);
};

export const failOnce = async (page: Page, pattern: string, method: string, run: PhotoRun) => {
  let left = 1;
  const handler = async (route: Route) => {
    if (left > 0 && route.request().method() === method) {
      left -= 1;
      run.induced.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"code":"synthetic"}' });
      return;
    }
    await route.continue();
  };
  await page.route(pattern, handler);
  return handler;
};

// Allow only the exact HTTP 503 responses and matching console messages this journey induced.
export const unexpectedErrors = (errors: readonly string[], run: PhotoRun): string[] => {
  const httpBudget = new Map<string, number>();
  run.induced.forEach((p) => { const k = `HTTP 503 ${p}`; httpBudget.set(k, (httpBudget.get(k) ?? 0) + 1); });
  let consoleBudget = run.induced.length;
  return errors.filter((e) => {
    if (e.includes('status of 503') && consoleBudget > 0) { consoleBudget -= 1; return false; }
    const left = httpBudget.get(e) ?? 0;
    if (left > 0) { httpBudget.set(e, left - 1); return false; }
    return true;
  });
};
