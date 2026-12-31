// Shared Playwright helpers for push-to-talk journeys (T176).
import { expect, type Locator, type Page } from '@playwright/test';

export const setPushToTalk = async (page: Page, on: boolean): Promise<void> => {
  const res = await page.request.put('/api/settings', { data: { pushToTalk: on } });
  expect(res.ok()).toBe(true);
};

export const holdAndRelease = async (page: Page, btn: Locator, holdMs = 500, slidePx = 0): Promise<void> => {
  const handle = await btn.elementHandle();
  if (!handle) throw new Error('Push-to-talk button not found');
  const box = await handle.boundingBox();
  if (!box) throw new Error('Push-to-talk button has no bounding box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await page.waitForTimeout(holdMs);
  if (slidePx > 0) {
    await handle.dispatchEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - slidePx });
    await page.waitForTimeout(50);
  }
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - slidePx });
  await handle.dispose();
};
