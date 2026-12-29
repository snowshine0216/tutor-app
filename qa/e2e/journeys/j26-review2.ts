import { expect, type Page } from '@playwright/test';
import { addTask, diaryBox, diarySection, noHorizontalScroll } from './j26-helpers';
import { stubFontsAndClock } from './j26-repairs';

const holdPutAfterFetch = async (page: Page, day: string) => {
  let seen!: () => void;
  let release!: () => void;
  const started = new Promise<void>((res) => { seen = res; });
  const gate = new Promise<void>((res) => { release = res; });
  await page.route(`**/api/diary/${day}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    const res = await route.fetch();
    seen();
    await gate;
    return route.fulfill({ response: res });
  }, { times: 1 });
  return { started, release };
};

const expectAllThree = (val: string) => {
  expect(val).toContain('雨天');
  expect(val).toContain('晴天');
  expect(val).toContain('小猫');
};

export const runIdenticalParagraphMerge = async (pageA: Page, pageB: Page, day: string, width: number) => {
  await pageA.setViewportSize({ width: 1280, height: 800 });
  await pageB.setViewportSize({ width, height: 844 });
  await Promise.all([stubFontsAndClock(pageA, day), stubFontsAndClock(pageB, day)]);
  await diaryBox(pageA).fill('晴天\n\n小猫'); await diaryBox(pageA).blur();
  await expect(diarySection(pageA).getByRole('status').first()).toHaveText('已保存');
  const put = await holdPutAfterFetch(pageB, day);
  await diaryBox(pageB).fill('晴天'); await diaryBox(pageB).blur();
  await put.started;
  await diaryBox(pageB).fill('雨天'); put.release();
  await expect(diarySection(pageB)).toContainText('另一台设备也写了这天的日记，两段都放在这里了。');
  await expect(diarySection(pageB).getByRole('status').first()).toHaveText('已保存');
  expectAllThree(await diaryBox(pageB).inputValue());
  await pageA.reload(); expectAllThree(await diaryBox(pageA).inputValue());
  await noHorizontalScroll(pageB, width);
};

const trackMedia = async (page: Page) => {
  await page.addInitScript(`(() => {
    const tracks = [];
    window.__tracks = tracks;
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await orig(c);
      tracks.push(...stream.getTracks());
      return stream;
    };
  })()`);
};

const holdNextTasksGet = async (page: Page) => {
  let seen!: () => void;
  let release!: () => void;
  const started = new Promise<void>((res) => { seen = res; });
  const gate = new Promise<void>((res) => { release = res; });
  await page.route('**/api/tasks?*', async (route) => {
    seen();
    await gate;
    const res = await route.fetch();
    return route.fulfill({ response: res });
  }, { times: 1 });
  return { started, release };
};

const readTrackStates = (page: Page) => page.evaluate<string[]>('window.__tracks.map((t) => t.readyState)');
const mockDictationOk = (page: Page) => page.route('**/api/dictation', (route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ heard: '说完啦', text: '说完啦', corrected: false }) }));

export const runCardRemovedStopsMic = async (page: Page, day: string, width: number) => {
  await trackMedia(page);
  const id = await addTask(page, 'J26 刷新消失任务', day);
  await mockDictationOk(page);
  await page.setViewportSize({ width, height: 844 }); await stubFontsAndClock(page, day);
  const card = page.getByRole('article').filter({ hasText: 'J26 刷新消失任务' });
  await card.getByRole('button', { name: '记一记' }).click();
  const refresh = await holdNextTasksGet(page);
  await page.evaluate('window.dispatchEvent(new Event("pageshow"))'); await refresh.started;
  expect((await page.request.post(`/api/tasks/${id}/delete`, { data: { day, scope: 'day' } })).ok()).toBe(true);
  await card.getByRole('button', { name: '🎤 用说的' }).click();
  await expect(card).toContainText('正在听……慢慢说');
  expect(await readTrackStates(page)).toContain('live');
  refresh.release();
  await expect(card).toHaveCount(0);
  expect((await readTrackStates(page)).every((s) => s === 'ended')).toBe(true);
  await noHorizontalScroll(page, width);
};

const holdDictation = async (page: Page, text: string) => {
  let seen!: () => void;
  let release!: () => void;
  const started = new Promise<void>((res) => { seen = res; });
  const gate = new Promise<void>((res) => { release = res; });
  await page.route('**/api/dictation', async (route) => {
    seen();
    await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ heard: text, text, corrected: false }) });
  }, { times: 1 });
  return { started, release };
};

const startNoteSpeech = async (card: ReturnType<Page['getByRole']>, page: Page) => {
  await card.getByRole('button', { name: '记一记' }).click();
  await card.getByRole('button', { name: '🎤 用说的' }).click();
  await expect(card).toContainText('正在听……慢慢说');
  await page.waitForTimeout(600);
  await card.getByRole('button', { name: '说完了' }).click();
};

export const runVoiceFocusStaysInDiary = async (page: Page, day: string, width: number) => {
  await addTask(page, 'J26 焦点保护任务', day);
  const reply = await holdDictation(page, '任务语音备注');
  await page.setViewportSize({ width, height: 800 });
  await stubFontsAndClock(page, day);
  const card = page.getByRole('article').filter({ hasText: 'J26 焦点保护任务' });
  await startNoteSpeech(card, page);
  await reply.started;
  await diaryBox(page).click();
  await page.keyboard.type('写日记中，');
  reply.release();
  await expect(card.getByRole('textbox', { name: '可以自己再改' })).toHaveValue('任务语音备注');
  await expect(diaryBox(page)).toBeFocused();
  await page.keyboard.type('继续写。');
  await expect(diaryBox(page)).toHaveValue('写日记中，继续写。');
  await expect(card.getByRole('button', { name: '放进备注' })).toBeVisible();
};

const abortAfterPutReachesServer = async (page: Page, day: string) => {
  let seen!: () => void;
  const done = new Promise<void>((res) => { seen = res; });
  await page.route(`**/api/diary/${day}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    await route.fetch();
    await route.abort();
    seen();
  }, { times: 1 });
  return { done };
};

const expectServerDiary = async (page: Page, day: string, expected: string) => {
  const res = await page.request.get(`/api/diary?from=${day}&to=${day}`);
  expect((await res.json() as { days: { text: string }[] }).days[0]?.text).toBe(expected);
};

export const runUndoAfterLostSave = async (page: Page, day: string, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await stubFontsAndClock(page, day);
  await diaryBox(page).fill('旧的日记。'); await diaryBox(page).blur();
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
  const lost = await abortAfterPutReachesServer(page, day);
  await diaryBox(page).fill('新的日记。'); await diaryBox(page).blur();
  await lost.done;
  await expect(diarySection(page).getByRole('status').first()).toHaveText('没保存。');
  await expectServerDiary(page, day, '新的日记。');
  const resent = page.waitForResponse((r) => r.url().endsWith(`/api/diary/${day}`) && r.request().method() === 'PUT' && r.status() === 200);
  await diaryBox(page).fill('旧的日记。');
  await expect(diarySection(page).getByRole('status').first()).not.toHaveText('已保存');
  await resent;
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
  await page.reload(); await expect(diaryBox(page)).toHaveValue('旧的日记。');
  await noHorizontalScroll(page, width);
};
