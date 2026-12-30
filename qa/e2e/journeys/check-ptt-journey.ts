// Push-to-talk checks for J28 Teaching Talk on 检查作业 (T176).
import { expect, type Page } from '@playwright/test';
import { injectMic } from './mic';
import { holdAndRelease } from './ptt';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const talk = (page: Page) => page.getByRole('region', { name: '和喵老师讲题' });

const watchTalkSockets = (page: Page) => {
  let count = 0;
  page.on('websocket', (ws) => { if (new URL(ws.url()).pathname.endsWith('/ws/check-talk')) count += 1; });
  return () => count;
};

const watchTranscribe = (page: Page) => {
  let count = 0;
  page.on('request', (req) => { if (new URL(req.url()).pathname === '/api/talk/transcribe') count += 1; });
  return () => count;
};

const assertShortAndCancel = async (page: Page, pttBtn: ReturnType<typeof button>, calls: () => number) => {
  await holdAndRelease(page, pttBtn, 50);
  await expect(talk(page).getByText('说话时间太短，按住再说一次。')).toBeVisible();
  expect(calls()).toBe(0);
  await holdAndRelease(page, pttBtn, 500, 80);
  await page.waitForTimeout(100);
  expect(calls()).toBe(0);
};

const assertHoldSends = async (page: Page, pttBtn: ReturnType<typeof button>) => {
  const transcribed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
  const eventSent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/check/talk/event');
  await holdAndRelease(page, pttBtn, 550);
  const res = await transcribed;
  expect(res.status()).toBe(200);
  const { text } = await res.json() as { text: string };
  expect(text.length).toBeGreaterThan(0);
  expect((await eventSent).postDataJSON()).toMatchObject({ event: { type: 'child', text } });
};

export const checkPttOn = async (page: Page, url: string, check: (url: string) => Promise<void>) => {
  await injectMic(page);
  const sockets = watchTalkSockets(page);
  const calls = watchTranscribe(page);
  const settings = await (await page.request.get(url + '/api/settings')).json();
  expect(settings.settings.pushToTalk).toBe(true);
  await check(url);
  await button(page, '讲给我听').click();
  const pttBtn = button(page, '按住说话');
  await expect(pttBtn).toBeVisible();
  await expect(talk(page).getByRole('textbox', { name: '你的回答' })).toBeVisible();
  await assertShortAndCancel(page, pttBtn, calls);
  await assertHoldSends(page, pttBtn);
  expect(sockets()).toBe(0);
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(page.viewportSize()!.width);
};

export const togglePttInSettings = async (page: Page, url: string, on: boolean) => {
  await page.goto(url + '/parent/settings');
  const toggle = page.getByLabel(/打开后，在检查作业讲题和拍照读题里按住按钮说话/);
  await expect(toggle).toBeVisible();
  const saved = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'PUT');
  await toggle.click(); // the box follows the saved settings, so it updates after the PUT returns
  expect((await (await saved).json()).settings.pushToTalk).toBe(on);
  await expect(toggle).toBeChecked({ checked: on });
};
