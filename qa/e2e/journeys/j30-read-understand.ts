import { expect, type Page } from '@playwright/test';
import { sayLine } from './mic';
import { pickPhoto } from './steps';
import { checkUnderstandPttPanel } from './j30-sleep-touch';

export { checkUnderstandSleepTouch, proveAudioGateBlocksPointerDown } from './j30-sleep-touch';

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
  await expect(page.locator('.talk-dots')).toHaveCount(0);
};

const hearMathFollowUps = async (page: Page) => {
  await expect(page.getByText('正在听你说…')).toBeVisible();
  await sayLine(page, 'understand-ok.wav');
  await expect(status(page)).toContainText('你好呀');
  await sayLine(page, 'understand-fly.wav');
  await expect(status(page)).toContainText('fly 就是飞的意思');
  await sayLine(page, 'understand-left.wav');
  await expect(status(page)).toContainText('left 在这里就是剩下的意思');
};

export const finishMathByVoice = async (page: Page, hold: Hold) => {
  await startTalk(page);
  await expect(talk(page).getByText('fly away 飞走', { exact: true })).toBeVisible();
  await expect(talk(page).getByRole('button', { name: '记为生词 fly away' })).toBeVisible();
  await assertHeld(page, hold, MATH_MEANING);
  await hearMathFollowUps(page);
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
  await expect(talk(page).locator('.talk-from-child').filter({ hasText: '你好' })).toBeVisible();
  await expect(status(page)).toContainText('你好呀');
  await expect(talk(page).getByLabel('正在听你说')).toHaveCount(0, { timeout: 8_000 });
  await expect(talk(page).locator('.talk-chat-list')).toBeVisible();
};

export const finishEnglishByTyping = async (page: Page, hold: Hold) => {
  await startTalk(page);
  await expect(talk(page).getByText('Draw a line 画一条线', { exact: true })).toBeVisible();
  await expect(talk(page).getByRole('button', { name: '记为生词 Draw a line' })).toBeVisible();
  await assertHeld(page, hold, ENGLISH_MEANING);
  await type(page, 'each 什么意思');
  await expect(status(page)).toContainText('each 就是每一个的意思');
  await type(page, '怎么做');
  await expect(status(page)).toContainText('先看看左边的词');
  await type(page, '为什么呀');
  await expect(status(page)).toContainText('因为这道题要我们把每个英文词和它的意思连起来');
  await assertHeld(page, hold, ENGLISH_MEANING);
  await type(page, '这整句话是什么意思');
  await expect(page.locator('.understand-meaning')).toContainText(ENGLISH_MEANING);
};

type SentReq = { path: string; body?: { session?: string; event?: { type?: string; text?: string; id?: string } } };

const abortFirstChild = (sent: SentReq[]) => {
  let failedOnce = false;
  return async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() as SentReq['body'] | null;
    sent.push({ path, body: body ?? undefined });
    if (!failedOnce && path.endsWith('/event') && body?.event?.type === 'child') {
      failedOnce = true;
      return route.abort('aborted');
    }
    return route.continue();
  };
};

export const checkFailureAndRetry = async (page: Page, url: string) => {
  await openMath(page, url);
  await startTalk(page);
  const sent: SentReq[] = [];
  await page.route('**/api/read/understand/*', abortFirstChild(sent));
  await type(page, 'fly 什么意思');
  await expect(status(page)).toContainText('刚才没连上。再试一次吧。');
  await button(page, '再试一次').click();
  await expect(status(page)).toContainText('fly 就是飞的意思');
  expect(sent.filter((r) => r.path.endsWith('/start'))).toHaveLength(0);
  const retried = sent.filter((r) => r.path.endsWith('/event'));
  expect(retried).toHaveLength(2);
  expect(retried[1]!.body?.session).toBe(retried[0]!.body?.session);
  expect(retried[0]!.body?.event?.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(retried[1]!.body?.event).toEqual(retried[0]!.body?.event);
  await page.unroute('**/api/read/understand/*');
};

export const checkWordListFold = async (page: Page, url: string) => {
  await openMath(page, url);
  await startTalk(page);
  const list = talk(page).locator('.understand-words');
  await expect(list).toBeVisible();
  await expect(talk(page).locator('details.understand-words-box')).toHaveCount(0);
  const count = await list.locator('li').count();
  expect(count).toBeGreaterThan(0);
  await expect(list.getByRole('button', { name: '记为生词 fly away' })).toBeVisible();
  await type(page, 'fly 什么意思');
  await expect(status(page)).toContainText('fly 就是飞的意思');
  const box = talk(page).locator('details.understand-words-box');
  await expect(box).not.toHaveAttribute('open', '');
  await expect(box.locator('summary')).toHaveText(`这道题的生词（${count} 个）`);
  await expect(box.getByRole('button', { name: '记为生词 fly away' })).toBeHidden();
  await box.locator('summary').click();
  await expect(box).toHaveAttribute('open', '');
  await expect(box.getByRole('button', { name: '记为生词 fly away' })).toBeVisible();
};

export const checkUnderstandPtt = (page: Page, url: string) =>
  checkUnderstandPttPanel(page, url, async () => { await openMath(page, url); await startTalk(page); });
