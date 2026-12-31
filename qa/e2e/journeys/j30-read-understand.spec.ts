import { expect, test, type Page } from '@playwright/test';
import { startOwnServer } from '../own-world';
import { injectMic, MIC_LAUNCH } from './mic';
import { consoleErrors, step } from './steps';
import {
  checkUnderstandPtt, ENGLISH_MEANING, finishEnglishByTap, finishMathByVoice, openEnglish, openMath, seeSpokenChat, watchHold,
} from './j30-read-understand';

test.use(MIC_LAUNCH);

const runAt = async (page: Page, width: number, body: (url: string) => Promise<void>, seed?: 'read-understand-voice') => {
  const world = await startOwnServer(seed);
  try {
    await page.setViewportSize({ width, height: 900 });
    await injectMic(page);
    if (seed === 'read-understand-voice') await page.request.put(world.url + '/api/settings', { data: { pushToTalk: false } });
    const errors = consoleErrors(page);
    expect((await (await page.request.get(world.url + '/api/settings')).json()).features).not.toHaveProperty('followup');
    await body(world.url);
    expect(errors).toEqual([]);
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
  } finally { await world.close(); }
};

test('J30 read understand at 1280px', async ({ page }, info) => {
  await runAt(page, 1280, async (url) => {
    const hold = watchHold(page);
    await step(page, info, 1, 'math-open-1280', () => openMath(page, url));
    await step(page, info, 2, 'math-voice-1280', () => finishMathByVoice(page, hold));
    await step(page, info, 6, 'chat-words-1280', () => seeSpokenChat(page));
  }, 'read-understand-voice');
  await runAt(page, 1280, async (url) => {
    const hold = watchHold(page);
    await step(page, info, 3, 'english-open-1280', () => openEnglish(page, url));
    await step(page, info, 4, 'english-tap-1280', () => finishEnglishByTap(page, hold));
    await step(page, info, 5, 'held-until-end-1280', async () => {
      await expect(page.locator('.understand-meaning')).toContainText(ENGLISH_MEANING);
      await expect(page.getByRole('region', { name: '帮我读懂' })).toBeVisible();
    });
  });
});

test('J30 read understand at 390px', async ({ page }, info) => {
  await runAt(page, 390, async (url) => {
    const hold = watchHold(page);
    await step(page, info, 1, 'math-open-390', () => openMath(page, url));
    await step(page, info, 2, 'math-voice-390', () => finishMathByVoice(page, hold));
    await step(page, info, 6, 'chat-words-390', () => seeSpokenChat(page));
  }, 'read-understand-voice');
  await runAt(page, 390, async (url) => {
    const hold = watchHold(page);
    await step(page, info, 3, 'english-open-390', () => openEnglish(page, url));
    await step(page, info, 4, 'english-tap-390', () => finishEnglishByTap(page, hold));
    await step(page, info, 5, 'held-until-end-390', async () => {
      await expect(page.locator('.understand-meaning')).toContainText(ENGLISH_MEANING);
    });
  });
});

test('J30 push-to-talk in 帮我读懂 at 1280px and 390px', async ({ page }, info) => {
  await runAt(page, 1280, (url) => step(page, info, 7, 'understand-ptt-1280', () => checkUnderstandPtt(page, url)));
  await runAt(page, 390, (url) => step(page, info, 7, 'understand-ptt-390', () => checkUnderstandPtt(page, url)));
});
