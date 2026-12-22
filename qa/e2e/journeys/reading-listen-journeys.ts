// J11 scenarios about when the mic opens (T107 review #1, #7, #15), split into named steps so the spec stays small.
// Each scenario keeps its numbered, named steps; the spec only calls the scenario.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, sayLine } from './mic';
import { expectOneMicAtATime, expectRetiredBeforePlayback, mark, voiceProxy } from './next-listen';
import { attempts } from './reading-actions';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tablet = (page: Page) => page.setViewportSize({ width: 820, height: 1180 });

// ---- figure-race: automatic listening waits for the question's diagram crop ----
// The upload response is held; the page reads the question aloud, but no socket opens until the crop settles, and then
// exactly one does. (That the held crop is linked to the attempt is proved server side, backend/src/figures/pending.test.ts:
// UNPROVEN in the browser.)
const diagramLesson = async (page: Page) => {
  await page.route('**/api/read', async (route) => {
    const lesson = await (await route.fetch()).json();
    const figure = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.3 }] };
    await route.fulfill({ json: { ...lesson, points: [], questions: lesson.questions.slice(0, 1).map((q: object) => ({ ...q, figure })) } });
  });
};

const holdUploads = async (page: Page): Promise<() => void> => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route('**/api/figures', async (route) => { const response = await route.fetch(); await held; await route.fulfill({ response }); });
  return () => release();
};

const noMicWhileCropUploads = async (page: Page, opened: () => number) => {
  await expect(page.locator('.figure-card')).not.toHaveClass(/staged/);
  await button(page, '读题目和选项').click();
  await page.waitForTimeout(1500); // the read-aloud has completed by now (fake speech); the crop is still outstanding
  expect(opened()).toBe(0);
  await expect(button(page, '结束语音')).toHaveCount(0);
};

const micOnceAfterCropSettles = async (page: Page, opened: () => number, release: () => void) => {
  release();
  await expect(page.locator('.figure-card')).toHaveClass(/staged/);
  await expect(button(page, '结束语音')).toBeVisible();
  await expect.poll(opened).toBe(1);
  await page.waitForTimeout(500);
  expect(opened()).toBe(1); // exactly once
};

export const figureRace = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await tablet(page);
  let count = 0;
  page.on('websocket', () => { count += 1; });
  await diagramLesson(page);
  const release = await holdUploads(page);
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await page.getByLabel(/自动模式/).check();
  await step(page, info, 1, 'no-mic-while-crop-uploads', () => noMicWhileCropUploads(page, () => count));
  await step(page, info, 2, 'mic-once-after-crop-settles', () => micOnceAfterCropSettles(page, () => count, release));
  await page.unroute('**/api/figures');
  await page.unroute('**/api/read');
  expect(errors).toEqual([]);
};

// ---- next-read-listen: 下一题 then 读题目和选项 listens once on the new question, idle or already live ----
type Voice = Awaited<ReturnType<typeof voiceProxy>>;
type Mark = Awaited<ReturnType<typeof mark>>;
type World = { page: Page; voice: Voice; before: unknown[] };
const Q1 = 'Draw a line from each word to what it means.';
const listening = (page: Page) => page.getByText('我在听，你说吧。');
const onQ2 = (page: Page) => expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?');
const writesToQ1 = async (page: Page) => (await attempts(page)).filter(a => a.question === Q1);

const backToQ1 = async ({ page, voice }: World) => {
  if (await button(page, '结束语音').count()) await button(page, '结束语音').click();
  await expect.poll(voice.open).toBe(0);
  await button(page, '上一步').click();
  await expect(page.locator('.question-card .original')).toHaveText(Q1);
};

const handoff = async ({ page, voice }: World, from: Mark, generations = 1) => {
  await expect(listening(page)).toBeVisible();
  await page.waitForTimeout(400); // a second, stray start would show now
  expect(voice.open()).toBe(1);
  await expectRetiredBeforePlayback(page, from, generations);
  await expectOneMicAtATime(page, 1);
};

const idleNextThenRead = async (w: World) => {
  const from = await mark(w.page);
  await button(w.page, '下一题').click(); // idle: the page starts reading question 2
  await button(w.page, '读题目和选项').click(); // the first full Read after 下一题
  await onQ2(w.page);
  await handoff(w, from);
  expect(w.voice.total()).toBe(1);
};

const liveNextThenRead = async (w: World) => {
  const { page } = w;
  await backToQ1(w);
  await button(page, '读题目和选项').click();
  await expect(listening(page)).toBeVisible(); // question 1 is being listened to
  const from = await mark(page);
  await button(page, '下一题').click(); // live: the voice tutor reads question 2
  await onQ2(page);
  await expect(page.locator('.follow-up [aria-live="polite"]')).toContainText('Which one is a pet?');
  await button(page, '读题目和选项').click();
  await handoff(w, from);
};

const connectingHandoff = async (w: World) => {
  const { page, voice } = w;
  await backToQ1(w);
  voice.hold(); // the next socket stays "connecting" until released
  const first = await mark(page);
  const opened = voice.total();
  await button(page, '下一题').click(); // idle: the page reads question 2, then opens the mic and the (held) socket
  await expect.poll(voice.total).toBe(opened + 1);
  await expect(listening(page)).toHaveCount(0);
  const tap = await mark(page);
  await button(page, '读题目和选项').click(); // tapped while connecting: stops it, reads, listens once
  voice.release();
  await handoff(w, { tracks: first.tracks, playbacks: tap.playbacks }, 2); // the connecting mic, then the new one
};

const readAfterNarration = async (w: World) => {
  const { page } = w;
  await backToQ1(w);
  const first = await mark(page);
  await button(page, '下一题').click(); // idle: the page reads, then listens by itself
  await expect(listening(page)).toBeVisible();
  const tap = await mark(page);
  await button(page, '读题目和选项').click(); // after the automatic narration finished
  await handoff(w, { tracks: first.tracks, playbacks: tap.playbacks }, 2);
};

const spokenAnswerOnQ2 = async ({ page, voice, before }: World) => {
  await sayLine(page, 'check.wav');
  await expect(page.getByText('Great job, "cat" is right!', { exact: false })).toHaveCount(1);
  await onQ2(page);
  expect(await writesToQ1(page)).toEqual(before); // nothing written to question 1
  await button(page, '结束语音').click();
  await expect.poll(voice.open).toBe(0);
  await expectOneMicAtATime(page, 0);
};

const openAutoReading = async (page: Page) => {
  await injectMic(page);
  await tablet(page);
  const voice = await voiceProxy(page);
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  return voice;
};

export const nextReadListen = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  const voice = await openAutoReading(page);
  await button(page, '学会了，看题目').click();
  await page.getByLabel(/自动模式/).check();
  const w: World = { page, voice, before: await writesToQ1(page) };
  await step(page, info, 1, 'idle-next-then-read', () => idleNextThenRead(w));
  await step(page, info, 2, 'live-next-then-read', () => liveNextThenRead(w));
  await step(page, info, 3, 'connecting-handoff', () => connectingHandoff(w));
  await step(page, info, 4, 'read-after-narration', () => readAfterNarration(w));
  await step(page, info, 5, 'spoken-answer-on-q2', () => spokenAnswerOnQ2(w));
  expect(errors).toEqual([]);
};

// ---- next-read-same-question (T107 review #1): only 下一题 to another question arms the resume ----
// 学会了，看题目 keeps the same question, so a Read during a live chat still stops it and does not reopen it (R127).
const liveChatOnKnowledgePoint = async (page: Page, voice: Voice) => {
  await button(page, '语音追问').click();
  await expect(listening(page)).toBeVisible();
  await button(page, '学会了，看题目').click(); // same question: the chat stays live
  await expect(page.locator('.question-card .original')).toHaveText(Q1);
  expect(voice.open()).toBe(1);
};

const readStopsItForGood = async (page: Page, voice: Voice) => {
  await button(page, '读题目和选项').click();
  await expect.poll(voice.open).toBe(0);
  await page.waitForTimeout(1500); // the read-aloud is over by now (fake speech)
  expect(voice.total()).toBe(1); // no second socket
  await expect(button(page, '结束语音')).toHaveCount(0);
  await expectOneMicAtATime(page, 0);
};

export const nextReadSameQuestion = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  const voice = await openAutoReading(page);
  await page.getByLabel(/自动模式/).check();
  await step(page, info, 1, 'live-chat-on-the-knowledge-point', () => liveChatOnKnowledgePoint(page, voice));
  await step(page, info, 2, 'read-stops-it-for-good', () => readStopsItForGood(page, voice));
  expect(errors).toEqual([]);
};
