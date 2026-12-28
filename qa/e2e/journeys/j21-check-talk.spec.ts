import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { startFollowupOff } from '../followup-world';
import { checkVoiceJourney } from './check-voice-journey';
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

const hearOpening = async (page: Page, info: TestInfo) => {
  await step(page, info, 2, 'preparing-and-read-aloud', async () => {
    const audio = page.waitForResponse(r => r.url().endsWith('/api/speak') && r.request().postDataJSON().text.includes('够减'));
    await button(page, '讲给我听').dblclick();
    await expect(captions(page)).toContainText('喵老师正在备课…');
    await expect(captions(page)).toContainText('3 够减 8 吗？');
    expect((await (await audio).body()).length).toBeGreaterThan(0);
    await expect(talk(page)).toHaveCount(1);
  });
};

const math = async (page: Page, info: TestInfo, url: string) => {
  await step(page, info, 1, 'hidden-before-talk', () => childCheck(page, url, 'talk-math.png'));
  await hearOpening(page, info);
  await step(page, info, 3, 'interrupt-and-finish', async () => {
    await type(page, '为什么不用 3 减？');
    await expect(captions(page)).toContainText('3 比 8 小');
    await type(page, '不够');
    await expect(captions(page)).toContainText('13 减 8 等于几');
    await type(page, '5');
    await expect(captions(page)).toContainText('你是先从哪个数里减的');
    await expect(mark(page)).not.toContainText('应该是');
    await type(page, '从 10 里减');
    await expect(mark(page)).toContainText('应该是 5');
  });
};

const englishMath = async (page: Page, info: TestInfo, url: string) => {
  await childCheck(page, url, 'talk-math-en.png');
  await step(page, info, 4, 'english-math-keywords', async () => {
    await button(page, '讲给我听').click();
    await expect(captions(page)).toContainText('fall down 是“倒下”');
    await type(page, '变少');
    await expect(captions(page)).toContainText('9 减 3 等于几');
    await type(page, '6');
    await expect(captions(page)).toContainText('你先看了哪个英文词');
    await type(page, 'fall down');
    await expect(mark(page)).toContainText('应该是 6');
  });
};

const english = async (page: Page, info: TestInfo, url: string) => {
  await childCheck(page, url, 'talk-english.png');
  await step(page, info, 5, 'english-then-chinese', async () => {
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
  });
};

const reopen = async (page: Page, info: TestInfo, url: string) => {
  await childCheck(page, url, 'talk-math.png');
  await step(page, info, 6, 'reload-and-tap-reveal', async () => {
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
  });
};

test.use(MIC_LAUNCH);

const runAt = async (page: Page, info: TestInfo, width: number) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 900 });
    const errors = consoleErrors(page);
    expect((await (await page.request.get(world.url + '/api/settings')).json()).features.followup).toBe(false);
    await math(page, info, world.url);
    await englishMath(page, info, world.url);
    await english(page, info, world.url);
    await reopen(page, info, world.url);
    expect(errors).toEqual([]);
  } finally { await world.close(); }
  const voice = await startFollowupOff('check-talk-voice');
  try { await checkVoiceJourney(page, info, () => childCheck(page, voice.url, 'talk-math.png')); }
  finally { await voice.close(); }
};

test('J21 teaching talk with follow-up off at 1280px', ({ page }, info) => runAt(page, info, 1280));
test('J21 teaching talk with follow-up off at 390px', ({ page }, info) => runAt(page, info, 390));
