import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { addTask, button, checkWavPayload, diaryBox, diarySection, noHorizontalScroll, shortLabel, voiceEditBox } from './j26-helpers';
import { consoleErrors, step } from './steps';

test.use({
  timezoneId: 'Asia/Singapore',
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

const stubFontsAndClock = async (page: Page, day: string) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`));
  await page.goto('/today');
};

const checkOtherDayDiary = async (page: Page) => {
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('今天去了植物园。');
  await button(page, '‹ 前一天').click();
  await expect(diaryBox(page)).toHaveValue('');
  await diaryBox(page).fill('昨天下雨了。');
  await diaryBox(page).blur();
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
  await button(page, '回到今天').click();
  await expect(diaryBox(page)).toHaveValue('今天去了植物园。');
  await noHorizontalScroll(page, 390);
};

const saveDiary = async (page: Page, text: string) => {
  await diaryBox(page).fill(text);
  await diaryBox(page).blur();
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
};

const verifyDiaryRetry = async (page: Page, day: string) => {
  await button(page, '后一天 ›').click();
  await expect(diarySection(page).getByRole('alert')).toContainText(`${shortLabel(day)}的日记还没保存。`);
  await noHorizontalScroll(page, 390);
  await diarySection(page).getByRole('alert').getByRole('button', { name: '再试一次' }).click();
  await expect(diarySection(page).getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('没网时写的话。');
};

const runMergePair = async (pageA: Page, pageB: Page, info: TestInfo) => {
  await step(pageA, info, 1, 'device-a-writes-1280', () => saveDiary(pageA, '妈妈设备写的第一段。'));
  await step(pageB, info, 2, 'device-b-merges-390', async () => {
    await diaryBox(pageB).fill('平板写的第二段。');
    await diaryBox(pageB).blur();
    await expect(diarySection(pageB)).toContainText('另一台设备也写了这天的日记，两段都放在这里了。');
    await expect(diaryBox(pageB)).toHaveValue('平板写的第二段。\n\n妈妈设备写的第一段。');
    await noHorizontalScroll(pageB, 390);
  });
  await pageA.reload();
  await expect(diaryBox(pageA)).toHaveValue('平板写的第二段。\n\n妈妈设备写的第一段。');
};

const recordAndCheckDiary = async (page: Page, readBody: () => string | null) => {
  await button(page, '🎤 说日记').click();
  await expect(diarySection(page)).toContainText('正在听……慢慢说');
  await page.waitForTimeout(700);
  await button(page, '说完了').click();
  await expect(diarySection(page)).toContainText('改好的字用黄色标出来了');
  await expect(diarySection(page).locator('mark')).toHaveText('园');
  checkWavPayload(readBody());
};

const insertVoiceNote = async (page: Page) => {
  const card = page.getByRole('article').filter({ hasText: 'J26 语音备注任务' });
  await card.getByRole('button', { name: '记一记' }).click();
  await card.getByRole('button', { name: '🎤 用说的' }).click();
  await page.waitForTimeout(700);
  await card.getByRole('button', { name: '说完了' }).click();
  await expect(card).toContainText('改好的字用黄色标出来了');
  await card.getByRole('button', { name: '放进备注' }).click();
  await expect(card.getByRole('status').first()).toHaveText('已保存');
};

const failSpeechThenType = async (page: Page) => {
  await button(page, '🎤 说日记').click();
  await page.waitForTimeout(700);
  await button(page, '说完了').click();
  await expect(diarySection(page)).toContainText('没有听成功。可以再说一次，或者打字。');
  await expect(button(page, '再说一次')).toBeVisible();
  await saveDiary(page, '我自己打字写日记。');
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('我自己打字写日记。');
  await noHorizontalScroll(page, 390);
};

test('J26 a diary text survives reload and each day keeps its own entry', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubFontsAndClock(page, '2027-02-15');
  await step(page, info, 1, 'type-diary-1280', () => saveDiary(page, '今天去了植物园。'));
  await page.setViewportSize({ width: 390, height: 844 });
  await step(page, info, 2, 'reload-and-other-day-390', () => checkOtherDayDiary(page));
  expect(errors).toEqual([]);
});

test('J26 b refused diary save warns on another day and retries cleanly', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const day = '2027-02-22';
  await page.route(`**/api/diary/${day}`, (route) => route.abort(), { times: 1 });
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubFontsAndClock(page, day);
  await step(page, info, 1, 'diary-save-failed-1280', async () => {
    await diaryBox(page).fill('没网时写的话。');
    await diaryBox(page).blur();
    await expect(diarySection(page).getByRole('status').first()).toHaveText('没保存。');
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await step(page, info, 2, 'diary-error-banner-other-day-390', () => verifyDiaryRetry(page, day));
  expect(errors).toEqual([expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED']);
});

test('J26 c two devices writing the same day keep both texts', async ({ browser }, info) => {
  const day = '2027-03-01';
  const ctxA = await browser.newContext({ timezoneId: 'Asia/Singapore', viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ timezoneId: 'Asia/Singapore', viewport: { width: 390, height: 844 } });
  const [pageA, pageB] = [await ctxA.newPage(), await ctxB.newPage()];
  const [errorsA, errorsB] = [consoleErrors(pageA), consoleErrors(pageB)];
  try {
    await Promise.all([stubFontsAndClock(pageA, day), stubFontsAndClock(pageB, day)]);
    await runMergePair(pageA, pageB, info);
    expect([errorsA, errorsB]).toEqual([[], []]);
  } finally { await ctxA.close(); await ctxB.close(); }
});

const insertEditedDiary = async (page: Page) => {
  await voiceEditBox(page).fill('今天去公园玩，很开心！');
  await button(page, '放进日记').click();
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('今天去公园玩，很开心！');
  await noHorizontalScroll(page, 390);
};

test('J26 d voice for the diary sends valid WAV, marks corrections and inserts after edit', async ({ page }, info) => {
  const errors = consoleErrors(page);
  let seenBody: string | null = null;
  await page.route('**/api/dictation', async (route) => {
    seenBody = route.request().postData();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ heard: '今天去公圆玩', text: '今天去公园玩', corrected: true }) });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubFontsAndClock(page, '2027-03-08');
  await step(page, info, 1, 'voice-diary-result-1280', () => recordAndCheckDiary(page, () => seenBody));
  await page.setViewportSize({ width: 390, height: 844 });
  await step(page, info, 2, 'voice-diary-insert-390', () => insertEditedDiary(page));
  expect(errors).toEqual([]);
});

test('J26 e voice for a task note inserts into the task and survives reload', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const day = '2027-03-15';
  await addTask(page, 'J26 语音备注任务', day);
  await page.route('**/api/dictation', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ heard: '第三题有点南', text: '第三题有点难', corrected: true }) }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubFontsAndClock(page, day);
  await step(page, info, 1, 'voice-note-insert-1280', () => insertVoiceNote(page));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const card = page.getByRole('article').filter({ hasText: 'J26 语音备注任务' });
  await card.getByRole('button', { name: '记一记' }).click();
  await expect(card.getByRole('textbox', { name: '备注' })).toHaveValue('第三题有点难');
  await noHorizontalScroll(page, 390);
  expect(errors).toEqual([]);
});

test('J26 f speech failure still shows retry and lets her type', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await page.route('**/api/dictation', (route) => route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ code: 'speech_failed' }) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await stubFontsAndClock(page, '2027-03-22');
  await step(page, info, 1, 'voice-failed-then-type-390', () => failSpeechThenType(page));
  expect(errors).toEqual(['HTTP 502 /api/dictation', 'console: Failed to load resource: the server responded with a status of 502 (Bad Gateway)']);
});
