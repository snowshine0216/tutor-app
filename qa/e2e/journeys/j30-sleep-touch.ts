// J30 PTT panel and SLEEP real-finger touch checks (T189).
import { expect, type Locator, type Page } from '@playwright/test';
import { sayLine } from './mic';
import { touchHoldAndRelease, touchTap, wavNonZeroCount } from './ptt';
import { checkPrepressSilence } from './j30-prepress-quiet';

type GateCtx = { unlocked: boolean; createdInGesture: boolean; state: string };

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const talk = (page: Page) => page.getByRole('region', { name: '帮我读懂' });

const slideAndRelease = async (page: Page, handle: import('@playwright/test').ElementHandle, x: number, y: number) => {
  await sayLine(page, 'understand-ok.wav');
  await page.waitForTimeout(350);
  await handle.dispatchEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - 80 });
  await expect(page.locator('.ptt-panel.is-cancel')).toContainText('松开取消');
  await page.waitForTimeout(50);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y - 80 });
};

const assertSlideCancel = async (page: Page, pttBtn: Locator, calls: () => number) => {
  const [box, chatBox, handle] = [await pttBtn.boundingBox(), await talk(page).boundingBox(), await pttBtn.elementHandle()];
  expect(box && chatBox && box.width >= chatBox.width - 4).toBe(true);
  if (!handle || !box) throw new Error('ptt button missing');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await expect(page.locator('.ptt-panel')).toContainText('松开发送 · 上滑取消');
  await slideAndRelease(page, handle, x, y);
  await handle.dispose();
  await expect(page.locator('.ptt-panel')).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(calls()).toBe(0);
};

const holdAndSay = async (page: Page, pttBtn: Locator) => {
  const box = await pttBtn.boundingBox();
  const handle = await pttBtn.elementHandle();
  if (!handle || !box) throw new Error('ptt button missing');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await handle.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y });
  await expect(page.locator('.ptt-panel')).toBeVisible();
  await sayLine(page, 'understand-ok.wav');
  await page.waitForTimeout(350);
  await handle.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
  await handle.dispose();
};

const assertHoldBubble = async (page: Page, pttBtn: Locator, sockets: () => number) => {
  await page.route('**/api/talk/transcribe', async (route) => { await page.waitForTimeout(250); await route.continue(); });
  try {
    const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
    const sent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/read/understand/event');
    await holdAndSay(page, pttBtn);
    await expect(talk(page).locator('.talk-from-child .talk-bubble[aria-label="正在听你说"]')).toBeVisible();
    const res = await done;
    expect(res.status()).toBe(200);
    expect(wavNonZeroCount((res.request().postDataJSON() as { audio: string }).audio)).toBeGreaterThan(0);
    const { text } = await res.json() as { text: string };
    expect(text.length).toBeGreaterThan(0);
    expect((await sent).postDataJSON()).toMatchObject({ event: { type: 'child', text } });
    await expect(talk(page).locator('.talk-from-child .talk-bubble[aria-label="正在听你说"]')).toHaveCount(0);
    expect(sockets()).toBe(0);
  } finally { await page.unroute('**/api/talk/transcribe'); }
};

export const checkUnderstandPttPanel = async (page: Page, url: string, open: () => Promise<void>) => {
  let [sockets, calls] = [0, 0];
  page.on('websocket', (ws) => { if (new URL(ws.url()).pathname.endsWith('/ws/read-understand')) sockets += 1; });
  page.on('request', (req) => { if (new URL(req.url()).pathname === '/api/talk/transcribe') calls += 1; });
  await open();
  const pttBtn = button(page, '按住说话');
  await expect(pttBtn).toBeVisible();
  await expect(talk(page).getByRole('textbox', { name: '你的回答' })).toBeVisible();
  await assertSlideCancel(page, pttBtn, () => calls);
  await assertHoldBubble(page, pttBtn, () => sockets);
  await checkPrepressSilence(page, pttBtn);
  void url;
};

const PROBE_SCRIPT = `(() => {
  const btn = document.createElement('button');
  btn.id = 'probe'; btn.textContent = 'probe';
  btn.style.cssText = 'position:fixed;left:10px;top:10px;width:200px;height:80px;z-index:9999';
  document.body.appendChild(btn);
  btn.addEventListener('pointerdown', (e) => {
    const ctx = new AudioContext();
    void ctx.resume();
    window.__probeResult = { pointerType: e.pointerType, isTrusted: e.isTrusted, state: ctx.state };
  }, { once: true });
})()`;

export const proveAudioGateBlocksPointerDown = async (page: Page, url: string) => {
  await page.goto(url + '/read');
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(PROBE_SCRIPT);
  await touchTap(cdp, page.locator('#probe'));
  const result = await page.evaluate('({ probe: window.__probeResult, contexts: window.__qaAudioGate.contexts() })') as {
    probe: { pointerType: string; isTrusted: boolean; state: string }; contexts: GateCtx[];
  };
  expect(result.probe).toEqual({ pointerType: 'touch', isTrusted: true, state: 'suspended' });
  expect(result.contexts.at(-1)).toMatchObject({ unlocked: false, createdInGesture: false, state: 'suspended' });
  await cdp.detach();
};

const waitAndCheckSleepReply = async (page: Page, done: Promise<import('@playwright/test').Response>, sent: Promise<import('@playwright/test').Request>) => {
  const res = await done;
  expect(res.status()).toBe(200);
  expect(wavNonZeroCount((res.request().postDataJSON() as { audio: string }).audio)).toBeGreaterThan(0);
  const { text } = await res.json() as { text: string };
  expect(text.length).toBeGreaterThan(0);
  expect((await sent).postDataJSON()).toMatchObject({ event: { type: 'child', text } });
  const ctxs = await page.evaluate('window.__qaAudioGate.contexts()') as GateCtx[];
  expect(ctxs.some((c) => c.unlocked && c.createdInGesture)).toBe(true);
};

export const checkUnderstandSleepTouch = async (page: Page, open: () => Promise<void>) => {
  const cdp = await page.context().newCDPSession(page);
  await open();
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/read/explained'));
  await touchTap(cdp, button(page, '帮我读懂'));
  expect((await saved).status()).toBe(200);
  const pttBtn = button(page, '按住说话');
  await expect(pttBtn).toBeVisible();
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
  const sent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/read/understand/event');
  await touchHoldAndRelease(cdp, page, pttBtn, {
    holdMs: 350,
    during: async () => { await expect(page.locator('.ptt-panel')).toBeVisible(); await sayLine(page, 'understand-ok.wav'); },
  });
  await waitAndCheckSleepReply(page, done, sent);
  await cdp.detach();
};
