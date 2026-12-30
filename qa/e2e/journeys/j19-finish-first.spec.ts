import { expect, test, type Page } from '@playwright/test';
import { startFollowupOff } from '../followup-world';
import { injectMic, MIC_LAUNCH } from './mic';
import { consoleErrors, pickPhoto, step } from './steps';

test.use(MIC_LAUNCH);
const AUTO_KEY = 'tutor.read.autoVoice';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const noFollowup = async (page: Page) => {
  await expect(page.getByRole('tab', { name: '聊一聊' })).toHaveCount(0);
  await expect(page.getByLabel('继续提问')).toHaveCount(0);
  await expect(button(page, '提问')).toHaveCount(0);
  await expect(button(page, '语音追问')).toHaveCount(0);
  await expect(page.getByLabel(/自动模式/)).toHaveCount(0);
};

const directTalk = async (page: Page, url: string) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route('**/api/settings', async (route) => { await promise; await route.continue(); }, { times: 1 });
  try {
    await page.goto(url + '/talk');
    await expect(page.getByRole('tab', { name: '检查作业' })).toBeVisible();
    await expect(page).toHaveURL(url + '/talk');
    await expect(page.getByRole('heading', { name: '聊一聊' })).toHaveCount(0);
    await noFollowup(page);
  } finally { resolve(); }
  await expect(page).toHaveURL(url + '/check');
  await expect(button(page, '开始检查')).toBeVisible();
};

const speak = async (page: Page, name: string, text: string) => {
  const spoken = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/speak' && r.request().postDataJSON()?.text.includes(text));
  await button(page, name).click();
  expect((await spoken).status()).toBe(200);
  await expect(button(page, name)).toBeEnabled();
};

const firstQuestion = async (page: Page) => {
  const spoken = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/speak' && r.request().postDataJSON()?.text.includes('Draw a line from each word'));
  await button(page, '学会了，看题目').click();
  expect((await spoken).status()).toBe(200);
  await expect(page.getByText('第 1 / 2 题')).toBeVisible();
  await speak(page, '读题目和选项', 'Draw a line from each word');
  await noFollowup(page);
  await expect(page.getByRole('button', { name: /^记为待复习题/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^记为生词/ }).first()).toBeVisible();
  await expect(page.getByLabel('开启视频讲解')).toBeEnabled();
};

const lastQuestion = async (page: Page) => {
  await button(page, '下一题').click();
  await expect(page.getByText('第 2 / 2 题', { exact: false })).toBeVisible();
  await expect(button(page, '下一题')).toHaveCount(0);
  await button(page, '帮我读懂').click();
  await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
  await expect(page.getByText('问哪一个是宠物。', { exact: true })).toHaveCount(0);
  await button(page, '结束').click();
  await noFollowup(page);
};

const noFollowupTraffic = (page: Page) => {
  const traffic = new Set<string>();
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/read/ask') traffic.add(r.url()); });
  page.on('websocket', (ws) => { if (new URL(ws.url()).pathname === '/ws/voice') traffic.add(ws.url()); });
  return async () => {
    expect([...traffic]).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('tutor.read.autoVoice'))).toBe('1');
    expect(await page.evaluate('window.__qaMic.tracks.filter(t => t.ended === null).length')).toBe(0);
  };
};

const checkSettings = async (page: Page) => {
  await page.getByRole('tab', { name: '家长' }).click();
  await page.getByRole('tab', { name: '设置' }).click();
  await expect(page.getByText(/关着时不会生成任何视频/)).toBeVisible();
  await expect(page.getByText(/聊一聊/)).toHaveCount(0);
};

const readPhoto = async (page: Page) => {
  await page.evaluate((key) => localStorage.setItem(key, '1'), AUTO_KEY);
  await page.getByRole('tab', { name: '拍照读题' }).click();
  await expect(page.getByRole('heading', { name: '拍照读题' })).toBeVisible();
  await pickPhoto(page, 'sheet-7.png');
  await expect(page.getByRole('img', { name: '这次拍下的题目' })).toBeVisible();
  await speak(page, '读原文', '知识点总结');
};

const finishFirst = async (page: Page, width: number, run: (url: string) => Promise<void>) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 844 });
    const errors = consoleErrors(page);
    const assertQuiet = noFollowupTraffic(page);
    await injectMic(page);
    await run(world.url);
    await assertQuiet();
    expect(errors).toEqual([]);
  } finally { await world.close(); }
};

// Each case drives one width. The map exports both widths for every viewportStep declaration.
test('J19 finish first at 1280px', async ({ page }, info) => finishFirst(page, 1280, async (url) => {
  await step(page, info, 1, 'talk-redirect-1280', () => directTalk(page, url));
  await step(page, info, 2, 'knowledge-point-1280', () => readPhoto(page));
  await step(page, info, 3, 'first-question-1280', () => firstQuestion(page));
  await step(page, info, 4, 'last-question-1280', () => lastQuestion(page));
  await step(page, info, 5, 'settings-video-copy-1280', () => checkSettings(page));
}));

test('J19 finish first at 390px', async ({ page }, info) => finishFirst(page, 390, async (url) => {
  await step(page, info, 1, 'talk-redirect-390', () => directTalk(page, url));
  await step(page, info, 2, 'knowledge-point-390', () => readPhoto(page));
  await step(page, info, 3, 'first-question-390', () => firstQuestion(page));
  await step(page, info, 4, 'last-question-390', () => lastQuestion(page));
  await step(page, info, 5, 'settings-video-copy-390', () => checkSettings(page));
}));

const FINISH_FIRST = '先把作业写完，再来检查吧。';
// The page believes the switch is on (it was opened before the server turned it off); the server refuses.
const oldPage = (page: Page) => page.route('**/api/settings', async (route) => {
  const response = await route.fetch();
  const body = await response.json();
  await route.fulfill({ response, json: { ...body, features: { ...body.features, followup: true } } });
});

const askOnOldPage = async (page: Page, url: string) => {
  await page.goto(url + '/read');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await page.getByLabel('继续提问').fill('怎么做');
  await button(page, '提问').click();
  await expect(page.getByRole('alert')).toHaveText(FINISH_FIRST);
  await expect(page.getByLabel('继续提问')).toHaveValue('怎么做');
};

const readingVoiceAfterNetworkError = async (page: Page) => {
  await page.route('**/api/read/ask', (route) => route.abort('connectionrefused'), { times: 1 });
  await button(page, '提问').click();
  await expect(page.getByRole('alert')).toHaveText('连接服务器失败，问题没有发送成功。请检查网络后重试。');
  await button(page, '语音追问').click();
  await expect(page.getByRole('alert')).toHaveText(FINISH_FIRST);
};

const voiceOnOldPage = async (page: Page, url: string) => {
  await page.goto(url + '/talk');
  await page.getByRole('button', { name: /开始聊天/ }).click();
  await expect(page.getByText(FINISH_FIRST)).toBeVisible();
};

const settingsFail = async (page: Page, url: string) => {
  await page.unroute('**/api/settings');
  await page.route('**/api/settings', (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto(url + '/talk');
  await expect(page).toHaveURL(url + '/check');
  await noFollowup(page);
};

test('J19 page left open and failed settings', async ({ page }, info) => {
  const world = await startFollowupOff();
  try {
    await injectMic(page);
    await oldPage(page);
    await step(page, info, 1, 'old-page-typed', () => askOnOldPage(page, world.url));
    await step(page, info, 2, 'old-page-reading-voice', () => readingVoiceAfterNetworkError(page));
    await step(page, info, 3, 'old-page-voice', () => voiceOnOldPage(page, world.url));
    await step(page, info, 4, 'settings-fail', () => settingsFail(page, world.url));
  } finally { await world.close(); }
});
