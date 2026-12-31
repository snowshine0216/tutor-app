import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { startOwnServer } from '../own-world';
import { finishByVoice, interruptByVoice, openVoiceCheck } from './check-voice-journey';
import { checkPttOn, togglePttInSettings } from './check-ptt-journey';
import { MIC_LAUNCH } from './mic';
import { consoleErrors, pickPhoto, step } from './steps';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const talk = (page: Page) => page.getByRole('region', { name: '和喵老师讲题' });
const captions = (page: Page) => talk(page).getByRole('status');
const mark = (page: Page) => page.locator('.it.bad');

const type = async (page: Page, text: string) => {
  await talk(page).getByRole('textbox', { name: '你的回答' }).fill(text);
  await button(page, '发送').click();
};

const seeSpokenWords = async (page: Page) => {
  await expect(talk(page).locator('.talk-from-child').filter({ hasText: '从 10 里减' })).toBeVisible();
  await expect(talk(page).getByLabel('正在听你说')).toHaveCount(0, { timeout: 8_000 });
  await expect(talk(page).locator('.talk-chat-list')).toBeVisible();
};

const childCheck = async (page: Page, url: string, image: string) => {
  await page.goto(url + '/check');
  await pickPhoto(page, image);
  for (const [path, label] of [['/api/grade', '开始检查'], ['/api/check/confirm', '都对，开始批改']]) {
    const received = page.waitForResponse(r => r.url().endsWith(path));
    await button(page, label).click();
    const body = await (await received).json();
    expect(body.items[0]).not.toHaveProperty('correct_answer');
    expect(body.items[0]).not.toHaveProperty('accepted_answers');
    expect(body.items[0]).not.toHaveProperty('explain_zh');
  }
  await expect(mark(page)).not.toContainText('应该是');
};

const hearOpening = async (page: Page) => {
  const audio = page.waitForResponse(r => r.url().endsWith('/api/speak') && r.request().postDataJSON().text.includes('够减'));
  await button(page, '讲给我听').dblclick();
  await expect(captions(page)).toContainText('喵老师正在备课…');
  await expect(captions(page)).toContainText('3 够减 8 吗？');
  expect((await (await audio).body()).length).toBeGreaterThan(0);
  await expect(talk(page)).toHaveCount(1);
};

const finishTyping = async (page: Page) => {
  await type(page, '为什么不用 3 减？');
  await expect(captions(page)).toContainText('3 比 8 小');
  await type(page, '不够');
  await expect(captions(page)).toContainText('13 减 8 等于几');
  await type(page, '5');
  await expect(captions(page)).toContainText('你是先从哪个数里减的');
  await expect(mark(page)).not.toContainText('应该是');
  await type(page, '从 10 里减');
  await expect(mark(page)).toContainText('应该是 5');
  await button(page, '再讲一次').click();
  await expect(captions(page)).toContainText('3 够减 8 吗？');
  await expect(mark(page)).not.toContainText('应该是');
  await button(page, '结束').click();
};

const englishMath = async (page: Page, url: string) => {
  await childCheck(page, url, 'talk-math-en.png');
  await button(page, '讲给我听').click();
  await expect(captions(page)).toContainText('fall down 是“倒下”');
  await type(page, '变少');
  await expect(captions(page)).toContainText('9 减 3 等于几');
  await type(page, '6');
  await expect(captions(page)).toContainText('你先看了哪个英文词');
  await type(page, 'fall down');
  await expect(mark(page)).toContainText('应该是 6');
};

const english = async (page: Page, url: string) => {
  await childCheck(page, url, 'talk-english.png');
  await button(page, '讲给我听').click();
  await expect(captions(page)).toContainText('Does snow feel like ice or fire?');
  await button(page, '我不懂').click();
  await expect(captions(page)).toContainText('雪摸起来像冰还是像火？');
  await type(page, '冰');
  await expect(captions(page)).toContainText('Like ice: hot or cold?');
  await type(page, 'cold');
  await expect(captions(page)).toContainText('What helped you pick?');
  await type(page, 'ice');
  await expect(mark(page)).toContainText('应该是 cold');
};

const reopen = async (page: Page, url: string) => {
  await childCheck(page, url, 'talk-math.png');
  await button(page, '讲给我听').click();
  await expect(captions(page)).toContainText('3 够减 8 吗？');
  await page.reload();
  await expect(mark(page)).not.toContainText('应该是');
  await button(page, '讲给我听').click();
  await button(page, '结束').click();
  await expect(mark(page)).not.toContainText('应该是');
  await button(page, '看答案').click();
  await expect(mark(page)).toContainText('应该是 5');
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(page.viewportSize()!.width);
};

test.use(MIC_LAUNCH);

type Talks = { typed: (url: string) => Promise<void>; spoken: (url: string) => Promise<void> };

const runAt = async (page: Page, width: number, { typed, spoken }: Talks) => {
  const world = await startOwnServer();
  try {
    await page.setViewportSize({ width, height: 900 });
    const errors = consoleErrors(page);
    expect((await (await page.request.get(world.url + '/api/settings')).json()).features).not.toHaveProperty('followup');
    await typed(world.url);
    expect(errors).toEqual([]);
  } finally { await world.close(); }
  const voice = await startOwnServer('check-talk-voice');
  try { await spoken(voice.url); } finally { await voice.close(); }
};

const runPtt = async (page: Page, width: number, capture: (p: Page, url: string) => Promise<void>) => {
  const pttWorld = await startOwnServer('check-talk-voice');
  const ptt = await page.context().newPage();
  await ptt.setViewportSize({ width, height: 900 });
  try { await capture(ptt, pttWorld.url); }
  finally { await ptt.close(); await pttWorld.close(); }
};

test('J28 teaching talk at 1280px', ({ page }, info) => runAt(page, 1280, {
  typed: async (url) => {
    await step(page, info, 1, 'hidden-before-talk-1280', () => childCheck(page, url, 'talk-math.png'));
    await step(page, info, 2, 'preparing-and-read-aloud-1280', () => hearOpening(page));
    await step(page, info, 3, 'interrupt-and-finish-1280', () => finishTyping(page));
    await step(page, info, 4, 'english-math-keywords-1280', () => englishMath(page, url));
    await step(page, info, 5, 'english-then-chinese-1280', () => english(page, url));
    await step(page, info, 6, 'reload-and-tap-reveal-1280', () => reopen(page, url));
  },
  spoken: async (url) => {
    await page.request.put(url + '/api/settings', { data: { pushToTalk: false } });
    const heard = await openVoiceCheck(page, () => childCheck(page, url, 'talk-math.png'));
    await step(page, info, 7, 'voice-interrupts-reading-1280', () => interruptByVoice(page));
    await step(page, info, 8, 'voice-finishes-and-disconnects-1280', () => finishByVoice(page, heard));
    await step(page, info, 9, 'spoken-words-1280', () => seeSpokenWords(page));
  },
}));

test('J28 teaching talk at 390px', ({ page }, info) => runAt(page, 390, {
  typed: async (url) => {
    await step(page, info, 1, 'hidden-before-talk-390', () => childCheck(page, url, 'talk-math.png'));
    await step(page, info, 2, 'preparing-and-read-aloud-390', () => hearOpening(page));
    await step(page, info, 3, 'interrupt-and-finish-390', () => finishTyping(page));
    await step(page, info, 4, 'english-math-keywords-390', () => englishMath(page, url));
    await step(page, info, 5, 'english-then-chinese-390', () => english(page, url));
    await step(page, info, 6, 'reload-and-tap-reveal-390', () => reopen(page, url));
  },
  spoken: async (url) => {
    await page.request.put(url + '/api/settings', { data: { pushToTalk: false } });
    const heard = await openVoiceCheck(page, () => childCheck(page, url, 'talk-math.png'));
    await step(page, info, 7, 'voice-interrupts-reading-390', () => interruptByVoice(page));
    await step(page, info, 8, 'voice-finishes-and-disconnects-390', () => finishByVoice(page, heard));
    await step(page, info, 9, 'spoken-words-390', () => seeSpokenWords(page));
  },
}));

test('J28 push-to-talk default ON and toggle OFF at 1280px and 390px', async ({ page }, info) => {
  await runPtt(page, 1280, async (ptt, url) => {
    await step(ptt, info, 10, 'ptt-default-on-1280', () => checkPttOn(ptt, url, (v) => childCheck(ptt, v, 'talk-math.png')));
    await step(ptt, info, 11, 'ptt-toggle-off-1280', () => togglePttInSettings(ptt, url, false));
  });
  await runPtt(page, 390, async (ptt, url) => {
    await step(ptt, info, 10, 'ptt-default-on-390', () => checkPttOn(ptt, url, (v) => childCheck(ptt, v, 'talk-math.png')));
    await step(ptt, info, 11, 'ptt-toggle-off-390', () => togglePttInSettings(ptt, url, false));
  });
});
