// Shared Playwright helpers for push-to-talk journeys (T176, T189).
import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';

export const setPushToTalk = async (page: Page, on: boolean): Promise<void> => {
  const res = await page.request.put('/api/settings', { data: { pushToTalk: on } });
  expect(res.ok()).toBe(true);
};

export const wavNonZeroCount = (base64: string, maxSamples?: number): number => {
  const bytes = Buffer.from(base64, 'base64');
  const pcm = new Int16Array(bytes.buffer, bytes.byteOffset + 44, Math.floor((bytes.byteLength - 44) / 2));
  const len = maxSamples === undefined ? pcm.length : Math.min(pcm.length, maxSamples);
  let nonZero = 0;
  for (let i = 0; i < len; i += 1) if (pcm[i] !== 0) nonZero += 1;
  return nonZero;
};

const centerOf = async (btn: Locator) => {
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  if (!box) throw new Error('Push-to-talk button has no bounding box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

export const holdAndRelease = async (page: Page, btn: Locator, holdMs = 500, slidePx = 0): Promise<void> => {
  const handle = await btn.elementHandle();
  if (!handle) throw new Error('Push-to-talk button not found');
  const { x, y } = await centerOf(btn);
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await page.waitForTimeout(holdMs);
  if (slidePx > 0) {
    await handle.dispatchEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - slidePx });
    await page.waitForTimeout(50);
  }
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - slidePx });
  await handle.dispose();
};

const sendTouch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 10, radiusY: 10, force: 1 }],
  });

export const touchTap = async (cdp: CDPSession, target: Locator): Promise<void> => {
  const { x, y } = await centerOf(target);
  await sendTouch(cdp, 'touchStart', x, y);
  await sendTouch(cdp, 'touchEnd', x, y);
};

export const touchHoldAndRelease = async (
  cdp: CDPSession, page: Page, btn: Locator,
  opts: { holdMs?: number; slidePx?: number; during?: () => Promise<void> } = {},
): Promise<void> => {
  const { x, y } = await centerOf(btn);
  await sendTouch(cdp, 'touchStart', x, y);
  if (opts.during) await opts.during();
  if (opts.holdMs) await page.waitForTimeout(opts.holdMs);
  if (opts.slidePx) {
    await sendTouch(cdp, 'touchMove', x, y - opts.slidePx);
    await page.waitForTimeout(60);
  }
  await sendTouch(cdp, 'touchEnd', x, y - (opts.slidePx ?? 0));
};
