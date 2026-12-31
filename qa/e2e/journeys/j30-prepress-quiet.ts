// Real-browser B1 check (T189 QUIET): loud tone up to the press, pause 0 ms / 10 ms,
// silence after the press -> beginning of the uploaded WAV has strictly 0 non-zero samples.
import { expect, type Locator, type Page } from '@playwright/test';
import { wavNonZeroCount } from './ptt';

const verifyWavPrefixZero = async (page: Page, done: Promise<import('@playwright/test').Response>) => {
  const res = await done;
  expect(res.status()).toBe(200);
  const { audio } = res.request().postDataJSON() as { audio: string };
  expect(wavNonZeroCount(audio, 2400)).toBe(0);
  expect(wavNonZeroCount(audio)).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: '按住说话', exact: true })).toBeEnabled();
};

const holdWithGap = async (page: Page, pttBtn: Locator, gapMs: number) => {
  const box = await pttBtn.boundingBox();
  const handle = await pttBtn.elementHandle();
  if (!handle || !box) throw new Error('ptt button missing');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
  await page.evaluate(`(async () => { await window.__qaMic.burstTone(260); if (${gapMs} > 0) await new Promise((r) => setTimeout(r, ${gapMs})); })()`);
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await expect(page.locator('.ptt-panel')).toBeVisible();
  await page.waitForTimeout(250);
  await page.evaluate('window.__qaMic.burstTone(200)');
  await page.waitForTimeout(100);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
  await handle.dispose();
  await verifyWavPrefixZero(page, done);
};

const pressAfterTone = (page: Page, x: number, y: number) =>
  page.evaluate(`(async () => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '按住说话');
    if (!btn) throw new Error('ptt button missing');
    await window.__qaMic.burstTone(260);
    btn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true }));
  })()`);

const waitSilentRelease = async (page: Page, handle: import('@playwright/test').ElementHandle, x: number, y: number) => {
  await expect(page.locator('.ptt-panel')).toBeVisible();
  await page.waitForTimeout(550);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
  await expect(page.getByRole('region', { name: '帮我读懂' }).getByText('没有录到声音，再按住说一次。')).toBeVisible();
  await page.waitForTimeout(150);
};

const holdZeroGapSilent = async (page: Page, pttBtn: Locator) => {
  const [box, handle] = [await pttBtn.boundingBox(), await pttBtn.elementHandle()];
  if (!handle || !box) throw new Error('ptt button missing');
  const child = page.getByRole('region', { name: '帮我读懂' }).locator('.talk-from-child');
  const childBefore = await child.count();
  let calls = 0;
  const onReq = (r: import('@playwright/test').Request) => { if (new URL(r.url()).pathname === '/api/talk/transcribe') calls += 1; };
  page.on('request', onReq);
  try {
    await pressAfterTone(page, box.x + box.width / 2, box.y + box.height / 2);
    await waitSilentRelease(page, handle, box.x + box.width / 2, box.y + box.height / 2);
    expect([calls, await child.count()]).toEqual([0, childBefore]);
  } finally { page.off('request', onReq); await handle.dispose(); }
};

export const checkPrepressSilence = async (page: Page, pttBtn: Locator) => {
  // 25 ms and 80 ms prove pre-press buffers/carry stay out of real uploads;
  // 0 ms same-task press followed by silence must be muted to all-zeros (no upload, no child message).
  await holdWithGap(page, pttBtn, 25);
  await holdWithGap(page, pttBtn, 80);
  await holdZeroGapSilent(page, pttBtn);
};
