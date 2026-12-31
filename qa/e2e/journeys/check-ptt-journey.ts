// Push-to-talk checks for J28 Teaching Talk on 检查作业 (T176, T189).
import { expect, type Locator, type Page } from '@playwright/test';
import { injectMic, sayLine } from './mic';
import { holdAndRelease, wavNonZeroCount } from './ptt';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const talk = (page: Page) => page.getByRole('region', { name: '和喵老师讲题' });
const watchCount = (fn: (inc: () => void) => void) => { let n = 0; fn(() => { n += 1; }); return () => n; };

const pttCenter = async (btn: Locator) => {
  const handle = await btn.elementHandle();
  const box = await btn.boundingBox();
  if (!handle || !box) throw new Error('ptt button missing');
  return { handle, x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

type Rect = { x: number; y: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

const assertPanelAboveInputs = async (page: Page) => {
  const [panelBox, btnBox, formBox] = await Promise.all([
    page.locator('.ptt-panel').boundingBox(),
    talk(page).locator('.ptt-btn').boundingBox(),
    talk(page).locator('form.row').boundingBox(),
  ]);
  expect(panelBox && btnBox && !overlaps(panelBox, btnBox) && panelBox.y + panelBox.height <= btnBox.y + 1).toBe(true);
  expect(panelBox && formBox && !overlaps(panelBox, formBox) && panelBox.y + panelBox.height <= formBox.y + 1).toBe(true);
};

const assertSlideCancel = async (page: Page, pttBtn: Locator, calls: () => number) => {
  const { handle, x, y, box } = await pttCenter(pttBtn);
  const chatBox = await talk(page).boundingBox();
  expect(chatBox && box.width >= chatBox.width - 4).toBe(true);
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await expect(page.locator('.ptt-panel')).toContainText('松开发送 · 上滑取消');
  await expect(page.locator('.ptt-waves i')).toHaveCount(7);
  await assertPanelAboveInputs(page);
  await sayLine(page, 'understand-ok.wav');
  await page.waitForTimeout(350);
  await handle.dispatchEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - 80 });
  await expect(page.locator('.ptt-panel.is-cancel')).toContainText('松开取消');
  await page.waitForTimeout(50);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - 80 });
  await handle.dispose();
  await expect(page.locator('.ptt-panel')).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(calls()).toBe(0);
};

const assertShortAndCancel = async (page: Page, pttBtn: Locator, calls: () => number) => {
  await holdAndRelease(page, pttBtn, 50);
  await expect(talk(page).getByText('说话时间太短，按住再说一次。')).toBeVisible();
  expect(calls()).toBe(0);
  await talk(page).locator('form.row').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await assertSlideCancel(page, pttBtn, calls);
};

const delayTranscribe = (page: Page) => page.route('**/api/talk/transcribe', async (route) => {
  await page.waitForTimeout(250);
  await route.continue();
});

const holdAndSayLine = async (page: Page, pttBtn: Locator) => {
  const { handle, x, y } = await pttCenter(pttBtn);
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await expect(page.locator('.ptt-panel')).toBeVisible();
  await sayLine(page, 'understand-ok.wav');
  await page.waitForTimeout(350);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
  await handle.dispose();
};

const assertHoldSendsWithBubble = async (page: Page, pttBtn: Locator) => {
  await delayTranscribe(page);
  try {
    const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
    const sent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/check/talk/event');
    await holdAndSayLine(page, pttBtn);
    await expect(talk(page).locator('.talk-from-child .talk-bubble[aria-label="正在听你说"]')).toBeVisible();
    const res = await done;
    expect(res.status()).toBe(200);
    expect(wavNonZeroCount((res.request().postDataJSON() as { audio: string }).audio)).toBeGreaterThan(0);
    const { text } = await res.json() as { text: string };
    expect(text.length).toBeGreaterThan(0);
    expect((await sent).postDataJSON()).toMatchObject({ event: { type: 'child', text } });
    await expect(talk(page).locator('.talk-from-child .talk-bubble[aria-label="正在听你说"]')).toHaveCount(0);
  } finally { await page.unroute('**/api/talk/transcribe'); }
};

const gateFirstEvent = async (page: Page) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let gated = false;
  await page.route('**/api/check/talk/event', async (route) => {
    if (!gated) { gated = true; await gate; }
    await route.continue();
  });
  return release;
};

const assertHoldSurvivesBusy = async (page: Page, pttBtn: Locator) => {
  const release = await gateFirstEvent(page);
  try {
    await talk(page).getByRole('textbox', { name: '你的回答' }).fill('不够');
    await button(page, '发送').click();
    await expect(pttBtn).toBeEnabled();
    const { handle, x, y } = await pttCenter(pttBtn);
    await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
    await expect(page.locator('.ptt-panel')).toBeVisible();
    release(); await sayLine(page, 'understand-ok.wav');
    await expect(page.locator('.ptt-panel')).toBeVisible();
    const secondEvent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/check/talk/event');
    await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
    await handle.dispose(); await secondEvent;
  } finally { release(); await page.unroute('**/api/check/talk/event'); }
};

export const checkPttOn = async (page: Page, url: string, check: (url: string) => Promise<void>) => {
  await injectMic(page);
  const sockets = watchCount((inc) => page.on('websocket', (ws) => { if (new URL(ws.url()).pathname.endsWith('/ws/check-talk')) inc(); }));
  const calls = watchCount((inc) => page.on('request', (req) => { if (new URL(req.url()).pathname === '/api/talk/transcribe') inc(); }));
  expect((await (await page.request.get(url + '/api/settings')).json()).settings.pushToTalk).toBe(true);
  await check(url); await button(page, '讲给我听').click();
  const pttBtn = button(page, '按住说话');
  await expect(pttBtn).toBeVisible();
  await expect(talk(page).getByRole('textbox', { name: '你的回答' })).toBeVisible();
  await assertShortAndCancel(page, pttBtn, calls);
  await assertHoldSendsWithBubble(page, pttBtn);
  await assertHoldSurvivesBusy(page, pttBtn);
  expect(sockets()).toBe(0);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(page.viewportSize()!.width);
};

export const togglePttInSettings = async (page: Page, url: string, on: boolean) => {
  await page.goto(url + '/parent/settings');
  const toggle = page.getByLabel(/打开后，在检查作业讲题和拍照读题里按住按钮说话/);
  await expect(toggle).toBeVisible();
  const saved = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'PUT');
  await toggle.click();
  expect((await (await saved).json()).settings.pushToTalk).toBe(on);
  await expect(toggle).toBeChecked({ checked: on });
};
