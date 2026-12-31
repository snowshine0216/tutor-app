import { expect, type Page } from '@playwright/test';
import { sayLine } from './mic';
import { holdAndRelease } from './ptt';
import { pickPhoto } from './steps';

export const MATH_MEANING = '有 13 只鸟，飞走了 5 只，还剩几只？';
export const ENGLISH_MEANING = '把每个单词和它的意思用线连起来。';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const talk = (page: Page) => page.getByRole('region', { name: '帮我读懂' });
const status = (page: Page) => talk(page).getByRole('status');

export type Hold = { texts: string[]; pending: Promise<void>[] };

const keep = (hold: Hold, text: string) => { if (text) hold.texts.push(text); };

export const watchHold = (page: Page): Hold => {
  const hold: Hold = { texts: [], pending: [] };
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (!['/api/read', '/api/read/understand/start', '/api/read/understand/event', '/api/speak'].includes(path)) return;
    hold.pending.push(response.text().then((body) => keep(hold, body)).catch(() => undefined));
    keep(hold, response.request().postData() ?? '');
  });
  return hold;
};

export const assertHeld = async (page: Page, hold: Hold, meaning: string) => {
  await Promise.all(hold.pending);
  expect(await page.locator('body').innerText()).not.toContain(meaning);
  expect(hold.texts.join('\n')).not.toContain(meaning);
};

const type = async (page: Page, text: string) => {
  await talk(page).getByRole('textbox', { name: '你的回答' }).fill(text);
  await button(page, '发送').click();
};

export const openMath = async (page: Page, url: string) => {
  await page.goto(url + '/read');
  await pickPhoto(page, 'read-math-en.png');
  await expect(page.locator('.question-card .original')).toHaveText('There are 13 birds. 5 fly away. How many are left?');
  await expect(button(page, '读题目和选项')).toBeVisible();
  await expect(button(page, '听中文题意')).toHaveCount(0);
  await expect(page.getByText(MATH_MEANING)).toHaveCount(0);
};

export const openEnglish = async (page: Page, url: string) => {
  await page.goto(url + '/read');
  await pickPhoto(page, 'sheet-7.png');
  await button(page, '学会了，看题目').click();
  await expect(page.getByText('第 1 / 2 题')).toBeVisible();
};

export const startTalk = async (page: Page) => {
  const saved = page.waitForResponse(r => r.url().endsWith('/api/read/explained'));
  await button(page, '帮我读懂').click();
  expect((await saved).status()).toBe(200);
  await expect(talk(page)).toBeVisible();
};

const hearMathWords = async (page: Page) => {
  await expect(page.getByText('正在听你说…')).toBeVisible();
  await sayLine(page, 'understand-ok.wav');
  await expect(status(page)).toContainText('fly away 是什么意思');
  await sayLine(page, 'understand-fly.wav');
  await expect(status(page)).toContainText('left 是什么意思');
  await sayLine(page, 'understand-left.wav');
  await expect(status(page)).toContainText('现在看整句话');
};

export const finishMathByVoice = async (page: Page, hold: Hold) => {
  await startTalk(page);
  await expect(talk(page).getByText('fly away 飞走', { exact: true })).toBeVisible();
  await assertHeld(page, hold, MATH_MEANING);
  await hearMathWords(page);
  await assertHeld(page, hold, MATH_MEANING);
  await sayLine(page, 'understand-birds.wav');
  await expect(page.locator('.understand-meaning')).toContainText(MATH_MEANING);
};

export const seeSpokenChat = async (page: Page) => {
  await startTalk(page);
  const reading = page.getByRole('button', { name: '读题目和选项', exact: true });
  await expect(reading).toBeEnabled();
  await expect(reading.locator('.spinner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '帮我读懂', exact: true })).toBeEnabled();
  await expect(page.getByText('正在准备，请稍等…')).toHaveCount(0);
  await expect(page.getByText('正在听你说…')).toBeVisible();
  await sayLine(page, 'understand-ok.wav');
  await expect(talk(page).locator('.talk-from-child').filter({ hasText: '好' })).toBeVisible();
  await expect(status(page)).toContainText('fly away 是什么意思');
  await expect(talk(page).getByLabel('正在听你说')).toHaveCount(0, { timeout: 8_000 });
  await expect(talk(page).locator('.talk-chat-list')).toBeVisible();
};

const forgetFirstWord = async (page: Page) => {
  await type(page, '好');
  await expect(status(page)).toContainText(/Draw a line/);
  await type(page, '不知道');
  await type(page, '不知道');
  await expect(page.getByRole('button', { name: '记为生词 Draw a line' })).toHaveCount(0);
  await type(page, '每一个');
  await expect(status(page)).toContainText(/整句话|whole sentence/);
};

const hardThenRetell = async (page: Page, hold: Hold) => {
  await type(page, '怎么做');
  await expect(status(page)).toContainText(/先试一试|Try first/);
  await assertHeld(page, hold, ENGLISH_MEANING);
  await button(page, '我不懂').click();
  await expect(status(page)).toContainText(/哪里看不懂|Which part is hard/);
  await talk(page).getByRole('button', { name: 'each word', exact: true }).click();
  await expect(status(page)).toContainText(/每个单词|each word/);
  await type(page, '把每个单词和它的意思用线连起来');
  await expect(page.locator('.understand-meaning')).toContainText(ENGLISH_MEANING);
  await expect(page.getByText('这些词再记一记：')).toBeVisible();
  await expect(page.getByRole('button', { name: '记为生词 Draw a line' })).toBeVisible();
};

export const finishEnglishByTap = async (page: Page, hold: Hold) => {
  await startTalk(page);
  await expect(talk(page).getByText('Draw a line 画一条线', { exact: true })).toBeVisible();
  await assertHeld(page, hold, ENGLISH_MEANING);
  await forgetFirstWord(page);
  await hardThenRetell(page, hold);
};

export const checkUnderstandPtt = async (page: Page, url: string) => {
  let sockets = 0;
  page.on('websocket', (ws) => { if (new URL(ws.url()).pathname.endsWith('/ws/read-understand')) sockets += 1; });
  await openMath(page, url);
  await startTalk(page);
  const pttBtn = button(page, '按住说话');
  await expect(pttBtn).toBeVisible();
  await expect(talk(page).getByRole('textbox', { name: '你的回答' })).toBeVisible();
  const transcribed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/talk/transcribe');
  const eventSent = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/read/understand/event');
  await holdAndRelease(page, pttBtn, 550);
  const { text } = await (await transcribed).json() as { text: string };
  expect(text.length).toBeGreaterThan(0);
  expect((await eventSent).postDataJSON()).toMatchObject({ event: { type: 'child', text } });
  expect(sockets).toBe(0);
};
