// J11 scenarios about when the mic opens (T107 review #1, #7, #15), split into named steps so the spec stays small.
// Each scenario keeps its numbered, named steps; the spec only calls the scenario.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, sayLine } from './mic';
import { expectOneMicAtATime, expectRetiredBeforePlayback, mark, nonChatPlaybacksSince, tracksSince, usedWebAudioSince, voiceProxy } from './next-listen';
import { attempts } from './reading-actions';
import { routeSpeakMode, type SpeakMode, type SpeakRoute } from './speak-route';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tablet = (page: Page) => page.setViewportSize({ width: 820, height: 1180 });
type Voice = Awaited<ReturnType<typeof voiceProxy>>;
type Mark = Awaited<ReturnType<typeof mark>>;
type World = { page: Page; voice: Voice; speak: SpeakRoute; before: unknown[] };
const Q1 = 'Draw a line from each word to what it means.';
const listening = (page: Page) => page.getByText('我在听，你说吧。');
const onQ2 = (page: Page) => expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?');
const writesToQ1 = async (page: Page) => (await attempts(page)).filter(a => a.question === Q1)
  .map(row => ({ ...row, explainedCount: undefined }));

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

const waitPlaying = async (page: Page, from: Mark) => {
  await expect.poll(async () => {
    const ps = await nonChatPlaybacksSince(page, from);
    return ps.length ? ps[ps.length - 1].end : 'missing';
  }, 'step 1 long narration should be playing before tapping 读题目和选项').toBeNull();
  expect(await tracksSince(page, from), 'no mic opened before tapping 读题目和选项').toEqual([]);
  return (await nonChatPlaybacksSince(page, from)).length;
};

const expectEndedAtTap = async (page: Page, from: Mark, count: number, tapAt: number, afterTapAt: number) => {
  const narration = (await nonChatPlaybacksSince(page, from))[count - 1];
  expect(narration?.end, 'long narration ended after tap').not.toBeNull();
  const end = narration.end as number;
  expect(end, 'long narration did not end before tap').toBeGreaterThanOrEqual(tapAt);
  expect(end, 'long narration ended at the tap').toBeLessThanOrEqual(afterTapAt + 2000);
  expect(end - narration.start, 'long narration stopped well before 20 s').toBeLessThan(10_000);
};

const idleNextThenRead = async (w: World) => {
  const from = await mark(w.page);
  w.speak.longOnceFor('Which one is a pet?');
  await button(w.page, '下一题').click(); // idle: the page starts reading question 2 (20 s clip)
  const count = await waitPlaying(w.page, from);
  const tapAt = await w.page.evaluate(() => performance.now());
  await button(w.page, '读题目和选项').click(); // the first full Read after 下一题
  const afterTapAt = await w.page.evaluate(() => performance.now());
  await onQ2(w.page);
  await handoff(w, from);
  await expectEndedAtTap(w.page, from, count, tapAt, afterTapAt);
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
  await expect(page.getByText("Okay, write it down!", { exact: false })).toHaveCount(1);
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

const beginNextReadListen = async (page: Page, mode: SpeakMode) => {
  const errors = consoleErrors(page);
  const speak = await routeSpeakMode(page, mode);
  const voice = await openAutoReading(page);
  await button(page, '学会了，看题目').click();
  await page.getByLabel(/自动模式/).check();
  const started = await mark(page);
  const w: World = { page, voice, speak, before: await writesToQ1(page) };
  return { errors, started, w };
};

const assertMode = async (page: Page, started: Mark, mode: SpeakMode) => {
  expect(await usedWebAudioSince(page, started), `expected /api/speak mode "${mode}"`).toBe(mode === 'streamed');
};

const finishNextReadListen = async (page: Page, started: Mark, mode: SpeakMode, errors: string[]) => {
  await assertMode(page, started, mode);
  await page.unroute('**/api/speak');
  expect(errors).toEqual([]);
};

export const nextReadListen = async (page: Page, info: TestInfo) => {
  const { errors, started, w } = await beginNextReadListen(page, 'saved');
  await step(page, info, 1, 'idle-next-then-read', () => idleNextThenRead(w));
  await assertMode(page, started, 'saved');
  await step(page, info, 2, 'live-next-then-read', () => liveNextThenRead(w));
  await step(page, info, 3, 'connecting-handoff', () => connectingHandoff(w));
  await step(page, info, 4, 'read-after-narration', () => readAfterNarration(w));
  await step(page, info, 5, 'spoken-answer-on-q2', () => spokenAnswerOnQ2(w));
  await finishNextReadListen(page, started, 'saved', errors);
};

export const nextReadListenStreamed = async (page: Page, info: TestInfo) => {
  const { errors, started, w } = await beginNextReadListen(page, 'streamed');
  await step(page, info, 1, 'streamed-idle-next-then-read', () => idleNextThenRead(w));
  await assertMode(page, started, 'streamed');
  await step(page, info, 2, 'streamed-live-next-then-read', () => liveNextThenRead(w));
  await step(page, info, 3, 'streamed-connecting-handoff', () => connectingHandoff(w));
  await step(page, info, 4, 'streamed-read-after-narration', () => readAfterNarration(w));
  await step(page, info, 5, 'streamed-spoken-answer-on-q2', () => spokenAnswerOnQ2(w));
  await finishNextReadListen(page, started, 'streamed', errors);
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
  // Single readable question keeps the card beside its 知识点 (T159 list only exists for 2+ rows).
  await page.route('**/api/read', async (route) => {
    const response = await route.fetch(); const lesson = await response.json();
    await route.fulfill({ response, json: { ...lesson, questions: lesson.questions.slice(0, 1) } });
  });
  const voice = await openAutoReading(page); await page.getByLabel(/自动模式/).check();
  await step(page, info, 1, 'live-chat-on-the-knowledge-point', () => liveChatOnKnowledgePoint(page, voice));
  await step(page, info, 2, 'read-stops-it-for-good', () => readStopsItForGood(page, voice));
  await page.unroute('**/api/read'); expect(errors).toEqual([]);
};
