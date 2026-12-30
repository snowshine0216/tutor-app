import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { addTask, button, checkOtherDayDiary, checkWavPayload, diaryBox, diarySection, failSpeechThenType, noHorizontalScroll, saveDiary, verifyDiaryRetry, voiceEditBox } from './j26-helpers';
import { runDoubleTapInsert, runImeDiary, runOverlapMerge, runVoiceSwitchGuard, stubFontsAndClock } from './j26-repairs';
import { runCardRemovedStopsMic, runIdenticalParagraphMerge, runUndoAfterLostSave, runVoiceFocusStaysInDiary } from './j26-review2';
import { consoleErrors, step } from './steps';

test.use({ timezoneId: 'Asia/Singapore', launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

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
  await page.waitForTimeout(2_500); // Chrome's fake mic only beeps now and then: a slow machine must still record one
  await button(page, '说完了').click();
  await expect(diarySection(page)).toContainText('改好的字用黄色标出来了');
  await expect(diarySection(page).locator('mark')).toHaveText('园');
  checkWavPayload(readBody());
};

const insertEditedDiary = async (page: Page) => {
  await voiceEditBox(page).fill('今天去公园玩，很开心！');
  await button(page, '放进日记').click();
  await expect(diarySection(page).getByRole('status').first()).toHaveText('已保存');
  await page.reload();
  await expect(diaryBox(page)).toHaveValue('今天去公园玩，很开心！');
  await noHorizontalScroll(page, 390);
};

const insertVoiceNote = async (page: Page) => {
  const card = page.getByRole('article').filter({ hasText: 'J26 语音备注任务' });
  await card.getByRole('button', { name: '记一记' }).click();
  await card.getByRole('button', { name: '🎤 用说的' }).click();
  await expect(card).toContainText('正在听……慢慢说');
  await page.waitForTimeout(700);
  await card.getByRole('button', { name: '说完了' }).click();
  await expect(card).toContainText('改好的字用黄色标出来了');
  await card.getByRole('button', { name: '放进备注' }).click();
  await expect(card.getByRole('status').first()).toHaveText('已保存');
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
  const [ctxA, ctxB] = [await browser.newContext({ timezoneId: 'Asia/Singapore', viewport: { width: 1280, height: 800 } }), await browser.newContext({ timezoneId: 'Asia/Singapore', viewport: { width: 390, height: 844 } })];
  const [pageA, pageB] = [await ctxA.newPage(), await ctxB.newPage()];
  const [errorsA, errorsB] = [consoleErrors(pageA), consoleErrors(pageB)];
  try {
    await Promise.all([stubFontsAndClock(pageA, day), stubFontsAndClock(pageB, day)]);
    await runMergePair(pageA, pageB, info);
    expect([errorsA, errorsB]).toEqual([[], []]);
  } finally { await ctxA.close(); await ctxB.close(); }
});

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

test('J26 g overlapping two-device merge keeps every character', async ({ browser }, info) => {
  const [ctxA, ctxB] = [await browser.newContext({ timezoneId: 'Asia/Singapore' }), await browser.newContext({ timezoneId: 'Asia/Singapore' })];
  const [pageA, pageB] = [await ctxA.newPage(), await ctxB.newPage()];
  const [errorsA, errorsB] = [consoleErrors(pageA), consoleErrors(pageB)];
  try {
    await step(pageB, info, 1, 'overlap-merge-1280', () => runOverlapMerge(pageA, pageB, '2027-04-05', 1280));
    await step(pageB, info, 2, 'overlap-merge-390', () => runOverlapMerge(pageA, pageB, '2027-04-06', 390));
    expect([errorsA, errorsB]).toEqual([[], []]);
  } finally { await ctxA.close(); await ctxB.close(); }
});

test('J26 h diary Chinese composition saves chosen text and skips open syllable', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'ime-diary-1280', () => runImeDiary(page, '2027-08-16', 1280));
  await step(page, info, 2, 'ime-diary-390', () => runImeDiary(page, '2027-08-17', 390));
  expect(errors).toEqual([]);
});

test('J26 i unused voice result asks before replacing across diary and note', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'voice-switch-guard-1280', () => runVoiceSwitchGuard(page, '2027-04-19', 1280));
  await step(page, info, 2, 'voice-switch-guard-390', () => runVoiceSwitchGuard(page, '2027-04-20', 390));
  expect(errors).toEqual([]);
});

test('J26 j double tap on 放进日记 inserts once and never starts recording', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'double-tap-insert-1280', () => runDoubleTapInsert(page, '2027-04-26', 1280));
  await step(page, info, 2, 'double-tap-insert-820', () => runDoubleTapInsert(page, '2027-04-27', 820));
  expect(errors).toEqual([]);
});

test('J26 k identical paragraph on two devices keeps both when edited in flight', async ({ browser }, info) => {
  const [ctxA, ctxB] = [await browser.newContext({ timezoneId: 'Asia/Singapore' }), await browser.newContext({ timezoneId: 'Asia/Singapore' })];
  const [pageA, pageB] = [await ctxA.newPage(), await ctxB.newPage()];
  const [errorsA, errorsB] = [consoleErrors(pageA), consoleErrors(pageB)];
  try {
    await step(pageB, info, 1, 'identical-paragraph-merge-1280', () => runIdenticalParagraphMerge(pageA, pageB, '2027-09-06', 1280));
    expect([errorsA, errorsB]).toEqual([[], []]);
  } finally { await ctxA.close(); await ctxB.close(); }
});

test('J26 l removing a task card while recording stops the microphone immediately', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'voice-card-removed-390', () => runCardRemovedStopsMic(page, '2027-09-27', 390));
  expect(errors).toEqual([]);
});
test('J26 m slow speech reply for a task note never steals focus from the diary', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'voice-focus-stays-in-diary-1280', () => runVoiceFocusStaysInDiary(page, '2027-05-10', 1280));
  expect(errors).toEqual([]);
});

test('J26 n undoing to previous saved text after a lost save answer resends and persists it', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await step(page, info, 1, 'diary-undo-after-lost-save-1280', () => runUndoAfterLostSave(page, '2027-05-17', 1280));
  expect(errors).toEqual([expect.stringMatching(/^requestfailed: .*net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED']);
});
