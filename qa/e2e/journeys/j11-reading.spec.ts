import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, sheet, step, viewportStep } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';
import { expectOneMicAtATime, expectRetiredBeforePlayback, mark, voiceProxy } from './next-listen';

import { FRUIT, NEXT, attempts, open, turn, prepareReadingActions } from './reading-actions';
import { askText, delayedVoiceReceipts, expectReceipt, expectSingleAttempt, openQuestion, rowsFor } from './reading-receipts';

test.use(MIC_LAUNCH);

test('J11 read a photo without keywords, auto-add mistakes, use auto/video toggles, ask by text or voice, review a saved word', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await step(page, info, 1, 'photo', async () => {
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.getByText('先学知识点', { exact: false })).toBeVisible(); // F4 (R61): the knowledge box comes first
    await expect(page.getByText('连线题就是把左边的词')).toBeVisible();
    await expect(button('读原文')).toHaveClass(/\bpri\b/); // highlighted 读原文
    await button('学会了，看题目').click();
    await expect(page.getByText('第 1 / 2 题')).toBeVisible(); // D67: every question on the photo
    await expect(button('b. a fruit')).toBeVisible(); // the options are open, not folded away
    await expect(page.locator('.bubble')).toContainText('Draw a line from each word to what it means. b. a fruit. a. a pet.'); // read on the tap
    await expect(page.getByRole('button', { name: '看关键词' })).toHaveCount(0); // keywords section removed
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0); // 视频小演示 is off by default (B2)
    await page.getByLabel('开启视频讲解').check();
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toBeVisible();
    await page.getByLabel('开启视频讲解').uncheck();
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0);
  });
  await step(page, info, 2, 'sentence', async () => {
    await button('看整句意思').click();
    await expect(page.getByText('整句的意思')).toBeVisible();
    await page.getByLabel('继续提问').fill('each 是什么意思？');
    await button('提问').click();
    await expect(page.getByText(/each 是每一个/)).toBeVisible();
    await expect(page.locator('.study-later .receipt .ok')).toHaveText('已自动加入学习情况'); // auto-added mistake hint
    const history = await (await page.request.get('/api/attempts?result=wrong&size=50')).json();
    expect(history.rows).toContainEqual(expect.objectContaining({ question: 'Draw a line from each word to what it means.', student: '', right: false }));
    await button('记为生词 each').click();
    await expect(page.getByText(/已记入知识库/)).toBeVisible();
    await page.getByRole('button', { name: /^记为待复习题/ }).click();
    await expect(page.locator('.study-later .receipt .ok')).toHaveText('已手动加入学习情况');
    await expect(page.locator('.study-later .receipt-count')).toHaveText('（第 1 次）');
    // Questions go strictly to 错题库 (/api/attempts), never to 知识库 (/api/knowledge).
    const knowledge = await (await page.request.get('/api/knowledge')).json();
    expect(knowledge.entries.some((e: { topic: string }) => e.topic.includes('Draw a line'))).toBe(false);
  });
  await step(page, info, 3, 'next-question', async () => {
    await button('下一题').click();
    await expect(page.locator('.question-card h3 small')).toHaveText('第 2 / 2 题 · 纸上第 2(1) 题'); // D71: the paper's sub-question label
    await expect(page.locator('.question-card .original')).toHaveText(['Which one is a pet?']); // question 1 is gone
    await expect(page.locator('.bubble')).toContainText('Which one is a pet? cat. apple.');
    await expect(button('下一题')).toHaveCount(0); // the last question
    const asked = page.waitForRequest(r => r.url().endsWith('/api/read/ask'));
    await page.getByLabel('继续提问').fill('cat 对吗？');
    await button('提问').click();
    expect((await asked).postDataJSON()).toMatchObject({ n: 2, question: 'cat 对吗？' }); // D69: the question on screen
    await expect(page.getByText('Great job, "cat" is right! You finished all the questions!')).toBeVisible();
    await expect(page.getByText(/Shall we do the next one|Do you understand/)).toHaveCount(0); // completed final item
  });
  await step(page, info, 4, 'voice', async () => {
    await expect(button('语音追问')).toHaveClass(/\bpri\b/); // highlighted 语音追问
    await page.getByLabel(/自动模式/).check();
    const socket = page.waitForEvent('websocket');
    await button('语音追问').click();
    expect((await socket).url()).toMatch(/\/ws\/voice\?reading=[^&]+&q=2&auto=1$/); // D70 + auto mode
    await expect(button('语音追问')).toBeDisabled(); // disabled automatically while in talking mode
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('结束语音').click();
    await page.getByLabel(/自动模式/).uncheck();
  });
  await step(page, info, 5, 'retry-phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel('想看哪一题？').fill('第2题');
    await button('重新识别').click();
    await button('学会了，看题目').click();
    await expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?'); // the question she asked for comes first
    await button('语音追问').click();
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('下一题').click(); // D70: while the chat is live the voice tutor reads the next question, not the page
    await expect(page.getByText(/Question one\. Draw a line from each word/)).toBeVisible();
    await expect(page.locator('.bubble')).toContainText('Which one is a pet?');
    await button('结束语音').click();
    await button('看整句意思').click();
    await expect(page.getByText('把每个单词和它的意思用线连起来。')).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 6, 'notebook', async () => {
    await page.getByRole('tab', { name: '家长' }).click();
    await page.getByRole('tab', { name: '知识库' }).click();
    const card = page.getByRole('article').filter({ has: page.getByText('each', { exact: true }) });
    await expect(card).toContainText('还不认识');
    await card.getByRole('button', { name: '已学会' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.reload();
    await expect(card).toContainText('已学会');
  });
  await step(page, info, 7, 'word-practice', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await page.getByRole('article').filter({ has: page.getByText('each', { exact: true }) }).getByRole('button', { name: '生成练习单' }).click();
    expect((await making).postDataJSON()).toMatchObject({ subject: 'english', skill: 'each', focus: 'each' });
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(6);
    await expect(page.locator('.print-sheet')).toContainText('Each child');
  });
  expect(errors).toEqual([]);
});

// Pending read-aloud must be visible and cannot submit another paid request.
test('J11 pending reading shows progress and blocks duplicate taps on desktop and phone', async ({ page }, info) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    let calls = 0;
    let handled: () => void = () => {};
    const finished = new Promise<void>(resolve => { handled = resolve; });
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/speak', async route => {
      calls += 1;
      await pending;
      await route.abort();
      handled();
    });
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByRole('button', { name: '正在准备朗读…', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '请稍等…', exact: true }).first()).toBeDisabled();
    await expect.poll(() => calls).toBe(1);
    await page.screenshot({ path: `${info.outputDir}/pending-${width}.png`, fullPage: true });
    release();
    await finished;
    await page.unroute('**/api/speak');
  }
});

test('J11 English math starts with translation only and photo connection failures are explicit', async ({ page }) => {
  const meaning = '汤姆有八张卡片，送出两张，还剩几张？';
  const question = { n: 1, sentence: 'Tom has 8 cards. He gives away 2. How many remain?', meaning,
    keywords: [], options: [], prompt: '你能用减法吗？' };
  await page.route('**/api/read', route => route.fulfill({ json: { id: 'math', subject: 'math', questions: [question] } }));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.getByText(meaning, {exact:true})).toBeVisible();
    await expect(page.getByText(question.prompt)).toHaveCount(0);
    await expect(page.getByRole('button', {name:'听中文题意'})).toBeVisible();
  }
  await page.route('**/api/read', route => route.abort());
  await page.getByRole('button', {name:'重新识别'}).click();
  await expect(page.getByRole('alert')).toContainText('连不上服务器');
  await expect(page.getByRole('alert')).toHaveClass(/alert-banner/);
});

test('J11 B12 photo and direct voice preserve first misses in the dashboard on desktop and phone', async ({ page }, info) => {
  await injectMic(page);
  const rows = async () => (await (await page.request.get('/api/attempts?subject=english&result=wrong&size=100')).json()).rows
    .filter((r: { question: string }) => r.question === 'Which one is a pet?');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const before = (await rows())[0]?.failCount ?? 0;
    await viewportStep(page, info, 8, 'first-answer', async () => {
      await page.goto('/read');
      await pickPhoto(page, 'sheet-7.png');
      await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
      await page.getByRole('button', { name: '下一题', exact: true }).click();
      const askApple = page.waitForResponse((r) => r.url().endsWith('/api/read/ask'));
      await page.getByLabel('继续提问').fill('apple');
      await page.getByRole('button', { name: '提问', exact: true }).click();
      expect((await askApple).ok()).toBe(true);
      await expect(page.getByText('Not quite, apple is a fruit. Do you understand?')).toBeVisible();
      await expect(page.getByLabel('继续提问')).toHaveValue('');
      await expect.poll(async () => (await rows())[0]?.failCount).toBe(before + 1);
      const askCat = page.waitForResponse((r) => r.url().endsWith('/api/read/ask'));
      await page.getByLabel('继续提问').fill('cat');
      await page.getByRole('button', { name: '提问', exact: true }).click();
      expect((await askCat).ok()).toBe(true);
      await expect(page.getByText('Great job, "cat" is right! You finished all the questions!')).toHaveCount(1);
      // Re-identification is a new occurrence; voice emits ASR only, without check_answer.
      await page.getByRole('button', { name: '重新识别', exact: true }).click();
      await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
      await page.getByRole('button', { name: '下一题', exact: true }).click();
      await page.getByRole('button', { name: '语音追问', exact: true }).click();
      await expect(page.getByText('我在听，你说吧。')).toBeVisible();
      await sayLine(page, 'thirteen.wav');
      await expect.poll(async () => (await rows())[0]?.failCount).toBe(before + 2);
      await sayLine(page, 'thirteen.wav');
      await expect(page.getByText('Great job, "cat" is right!', { exact: false })).toBeVisible();
      await expect(page.getByText('Shall we do the next one?', { exact: false })).toHaveCount(0);
      await page.getByRole('button', { name: '结束语音', exact: true }).click();
      expect(await rows()).toEqual([expect.objectContaining({ student: 'apple', right: false, failCount: before + 2 })]);
      const knowledge = await (await page.request.get('/api/knowledge')).json();
      expect(knowledge.entries.some((e: { topic: string }) => e.topic.includes('Which one is a pet'))).toBe(false);
    });
    await viewportStep(page, info, 9, 'dashboard', async () => {
      await page.goto('/parent/dashboard?subject=english&result=wrong');
      const row = page.locator('.history .mist').filter({ hasText: 'Which one is a pet?' });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('她写的 apple');
      await expect(row).toContainText(`错 ${before + 2} 次`);
      await page.screenshot({ path: info.outputPath(`reading-dashboard-${width}.png`), fullPage: true });
    });
  }
});

test('J11 manual Read stops live voice chat without reopening, and refreshed single-question Read starts listening once', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
  await page.getByLabel(/自动模式/).check();

  // Multi-question auto mode: natural read-aloud completion opens the voice socket/mic once
  const autoWsPromise = page.waitForEvent('websocket');
  await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
  const autoWs = await autoWsPromise;
  let wsClosed = false;
  autoWs.on('close', () => { wsClosed = true; });
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toBeVisible();

  // Clicking manual Read while chat is live stops chat, ends mic tracks, and never reopens after playback finishes
  await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
  await expect.poll(() => wsClosed).toBe(true);
  await expect.poll(() => page.evaluate('Boolean(window.__qaMic?.lastTracks?.length && window.__qaMic.lastTracks.every(t => t.readyState === "ended"))')).toBe(true);
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '语音追问', exact: true })).toBeEnabled();
  await page.waitForTimeout(400);
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('manual-read-stops-chat.png'), fullPage: true });

  // Use a real registered lesson and simulate a one-question extraction in the browser.
  await page.reload();
  let wsOpened = 0;
  page.on('websocket', () => { wsOpened += 1; });
  await page.route('**/api/read', async route => {
    const response = await route.fetch();
    const lesson = await response.json();
    await route.fulfill({ response, json: { ...lesson, points: [], questions: lesson.questions.slice(0, 1) } });
  });
  await pickPhoto(page, 'sheet-7.png');
  await expect(page.getByLabel(/自动模式/)).toBeChecked();
  await expect(page.getByText('第 1 / 1 题')).toBeVisible();
  expect(wsOpened).toBe(0);
  await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  expect(wsOpened).toBe(1);
  await page.getByRole('button', { name: '结束语音', exact: true }).click();
  await page.unroute('**/api/read');
  expect(errors).toEqual([]);
});

// T107 review #7: automatic listening waits for the question's diagram crop. The upload response is held; the page reads the
// question aloud, but no socket opens until the crop settles, and then exactly one does. (That the held crop is linked to the
// attempt is proved server side, backend/src/figures/pending.test.ts: UNPROVEN in the browser.)
test('J11 figure-race: auto listening does not start while the diagram crop uploads, then starts once when it settles', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  let opened = 0;
  page.on('websocket', () => { opened += 1; });
  await page.route('**/api/read', async (route) => {
    const lesson = await (await route.fetch()).json();
    const figure = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.3 }] };
    await route.fulfill({ json: { ...lesson, points: [], questions: lesson.questions.slice(0, 1).map((q: object) => ({ ...q, figure })) } });
  });
  let release: () => void = () => undefined;
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route('**/api/figures', async (route) => { const response = await route.fetch(); await held; await route.fulfill({ response }); });
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await page.getByLabel(/自动模式/).check();
  await step(page, info, 1, 'no-mic-while-crop-uploads', async () => {
    await expect(page.locator('.figure-card')).not.toHaveClass(/staged/);
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await page.waitForTimeout(1500); // the read-aloud has completed by now (fake speech); the crop is still outstanding
    expect(opened).toBe(0);
    await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
  });
  await step(page, info, 2, 'mic-once-after-crop-settles', async () => {
    release();
    await expect(page.locator('.figure-card')).toHaveClass(/staged/);
    await expect(page.getByRole('button', { name: '结束语音', exact: true })).toBeVisible();
    await expect.poll(() => opened).toBe(1);
    await page.waitForTimeout(500);
    expect(opened).toBe(1); // exactly once
  });
  await page.unroute('**/api/figures');
  await page.unroute('**/api/read');
  expect(errors).toEqual([]);
});

test('J11 next-read-listen: 下一题 then 读题目和选项 listens once on the new question, idle or already live', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  const voice = await voiceProxy(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const listening = page.getByText('我在听，你说吧。');
  const onQ2 = () => expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?');
  const q1 = 'Draw a line from each word to what it means.';
  const writesToQ1 = async () => (await attempts(page)).filter(a => a.question === q1);
  const backToQ1 = async () => {
    if (await button('结束语音').count()) await button('结束语音').click();
    await expect.poll(voice.open).toBe(0);
    await button('上一步').click();
    await expect(page.locator('.question-card .original')).toHaveText(q1);
  };
  const handoff = async (from: Awaited<ReturnType<typeof mark>>, generations = 1) => {
    await expect(listening).toBeVisible();
    await page.waitForTimeout(400); // a second, stray start would show now
    expect(voice.open()).toBe(1);
    await expectRetiredBeforePlayback(page, from, generations);
    await expectOneMicAtATime(page, 1);
  };
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await button('学会了，看题目').click();
  await page.getByLabel(/自动模式/).check();
  const before = await writesToQ1();

  await step(page, info, 1, 'idle-next-then-read', async () => {
    const from = await mark(page);
    await button('下一题').click(); // idle: the page starts reading question 2
    await button('读题目和选项').click(); // the first full Read after 下一题
    await onQ2();
    await handoff(from);
    expect(voice.total()).toBe(1);
  });

  await step(page, info, 2, 'live-next-then-read', async () => {
    await backToQ1();
    await button('读题目和选项').click();
    await expect(listening).toBeVisible(); // question 1 is being listened to
    const from = await mark(page);
    await button('下一题').click(); // live: the voice tutor reads question 2
    await onQ2();
    await expect(page.locator('.follow-up [aria-live="polite"]')).toContainText('Which one is a pet?');
    await button('读题目和选项').click();
    await handoff(from);
  });

  await step(page, info, 3, 'connecting-handoff', async () => {
    await backToQ1();
    voice.hold(); // the next socket stays "connecting" until released
    const first = await mark(page);
    const opened = voice.total();
    await button('下一题').click(); // idle: the page reads question 2, then opens the mic and the (held) socket
    await expect.poll(voice.total).toBe(opened + 1);
    await expect(listening).toHaveCount(0);
    const tap = await mark(page);
    await button('读题目和选项').click(); // tapped while connecting: stops it, reads, listens once
    voice.release();
    await handoff({ tracks: first.tracks, playbacks: tap.playbacks }, 2); // the connecting mic, then the new one
  });

  await step(page, info, 4, 'read-after-narration', async () => {
    await backToQ1();
    const first = await mark(page);
    await button('下一题').click(); // idle: the page reads, then listens by itself
    await expect(listening).toBeVisible();
    const tap = await mark(page);
    await button('读题目和选项').click(); // after the automatic narration finished
    await handoff({ tracks: first.tracks, playbacks: tap.playbacks }, 2);
  });

  await step(page, info, 5, 'spoken-answer-on-q2', async () => {
    await sayLine(page, 'check.wav');
    await expect(page.getByText('Great job, "cat" is right!', { exact: false })).toHaveCount(1);
    await onQ2();
    expect(await writesToQ1()).toEqual(before); // nothing written to question 1
    await button('结束语音').click();
    await expect.poll(voice.open).toBe(0);
    await expectOneMicAtATime(page, 0);
  });
  expect(errors).toEqual([]);
});

// T107 review #1: only 下一题 to another question arms the resume. 学会了，看题目 keeps the same question, so a Read during a live
// chat still stops it and does not reopen it (R127).
test('J11 next-read-same-question: 学会了，看题目 then 读题目和选项 during a live chat stops it and never reopens', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  const voice = await voiceProxy(page);
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  await page.getByLabel(/自动模式/).check();
  await step(page, info, 1, 'live-chat-on-the-knowledge-point', async () => {
    await page.getByRole('button', { name: '语音追问', exact: true }).click();
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await page.getByRole('button', { name: '学会了，看题目', exact: true }).click(); // same question: the chat stays live
    await expect(page.locator('.question-card .original')).toHaveText('Draw a line from each word to what it means.');
    expect(voice.open()).toBe(1);
  });
  await step(page, info, 2, 'read-stops-it-for-good', async () => {
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect.poll(voice.open).toBe(0);
    await page.waitForTimeout(1500); // the read-aloud is over by now (fake speech)
    expect(voice.total()).toBe(1); // no second socket
    await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
    await expectOneMicAtATime(page, 0);
  });
  expect(errors).toEqual([]);
});

test('J11 replacing photo A with photo B and back to A while A speech is delayed keeps B controls responsive across desktop, tablet and phone', async ({ page }, info) => {
  const errors = consoleErrors(page);
  for (const width of [1280, 820, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/read');

    // Identify Photo A vs Photo B from the actual uploaded image payload (never by call count).
    let firstImageHash = '';
    let seq = 0;
    await page.route('**/api/read', async (route) => {
      seq += 1;
      const body = route.request().postDataJSON() as { image?: string };
      const img = body?.image ?? '';
      if (!firstImageHash) firstImageHash = img;
      const isB = img !== firstImageHash;
      await route.fulfill({
        json: {
          id: `lesson-${width}-${seq}`,
          subject: 'english',
          points: [],
          questions: [{
            n: 1,
            label: '1',
            sentence: isB ? 'Photo B: Write the missing letter. s o u ____ .' : 'Photo A: Can I have some water?',
            meaning: isB ? '补全单词 soup' : '请问可以给我点水吗？',
            prompt: '请回答？',
            keywords: [],
            options: [],
          }],
        },
      });
    });

    let releaseA: () => void = () => {};
    const holdA = new Promise<void>((resolve) => { releaseA = resolve; });
    const spokenTexts: string[] = [];
    await page.route('**/api/speak', async (route) => {
      const body = route.request().postDataJSON() as { text?: string };
      const text = body?.text ?? '';
      spokenTexts.push(text);
      if (text.includes('Photo A')) {
        await holdA;
        await route.abort();
        return;
      }
      await route.continue();
    });

    // Upload Photo A and trigger its delayed /api/speak request
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByRole('button', { name: '正在准备朗读…', exact: true })).toBeDisabled();
    await expect.poll(() => spokenTexts.some((t) => t.includes('Photo A'))).toBe(true);

    // Replace with Photo B on the same mounted page while A's /api/speak is still held, and PLAY Photo B!
    await pickPhoto(page, 'sheet-1.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo B: Write the missing letter. s o u ____ .');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect.poll(() => spokenTexts.some((t) => t.includes('Photo B'))).toBe(true);
    await expect(page.locator('.bubble')).toContainText('Photo B: Write the missing letter');
    await page.screenshot({ path: info.outputPath(`replace-a-to-b-${width}.png`), fullPage: true });

    // Releasing A's stale request does not alter B's UI, bubble or controls
    releaseA();
    await page.waitForTimeout(100);
    await expect(page.locator('.question-card .original')).toHaveText('Photo B: Write the missing letter. s o u ____ .');
    await expect(page.locator('.bubble')).toContainText('Photo B: Write the missing letter');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();

    // Replace back with Photo A (A -> B -> A) and verify same-file re-selection via camera input works too
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();
    await page.locator('input[type=file][capture]').setInputFiles(sheet('sheet-7.png'));
    await expect(page.locator('.question-card .original')).toHaveText('Photo A: Can I have some water?');
    await expect(page.getByRole('button', { name: '读题目和选项', exact: true })).toBeEnabled();

    await page.unroute('**/api/speak');
    await page.unroute('**/api/read');
  }
  expect(errors).toEqual([]);
});

test('J11 F5/F7: leaving mid-upload restores controls on return, and failed WAV playback never opens mic in auto mode', async ({ page }) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/read');

  // F5: hold /api/read, navigate to 练一练, return to 拍照读题, release request -> uploader and retry must be enabled
  let releaseRead: () => void = () => {};
  const holdRead = new Promise<void>((resolve) => { releaseRead = resolve; });
  let blockedOnce = false;
  await page.route('**/api/read', async (route) => {
    if (!blockedOnce) {
      blockedOnce = true;
      await holdRead;
      await route.abort();
      return;
    }
    await route.continue();
  });
  await pickPhoto(page, 'sheet-7.png');
  await expect(page.getByText('正在读题目和选项…')).toBeVisible();
  await page.getByRole('tab', { name: '练一练' }).click();
  await page.getByRole('tab', { name: '拍照读题' }).click();
  releaseRead();
  await expect(page.getByText('正在读题目和选项…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '重新识别', exact: true })).toBeEnabled();
  await page.unroute('**/api/read');

  // Gap 4: /api/read timeout/network error shows explicit alert and retry recovers cleanly
  let timedOutOnce = false;
  await page.route('**/api/read', async (route) => {
    if (!timedOutOnce) {
      timedOutOnce = true;
      await route.abort('timedout');
      return;
    }
    await route.continue();
  });
  await page.getByRole('button', { name: '重新识别', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: '重新识别', exact: true }).click();
  await expect(page.getByRole('button', { name: '学会了，看题目', exact: true })).toBeVisible();
  await page.unroute('**/api/read');

  // Gap 4: replacing photo while voice chat is live closes old socket, ends mic tracks, and loads replacement cleanly
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
  const liveWsPromise = page.waitForEvent('websocket');
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  const liveWs = await liveWsPromise;
  let liveWsClosed = false;
  liveWs.on('close', () => { liveWsClosed = true; });
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toBeVisible();
  await page.route('**/api/read', (route) => route.fulfill({
    json: {
      id: 'live-replacement-b',
      subject: 'english',
      points: [],
      questions: [{ n: 1, label: '1', sentence: 'Live replacement photo B: s o u ____', meaning: '补全单词 soup', prompt: '缺哪个字母？', keywords: [], options: [] }],
    },
  }));
  await pickPhoto(page, 'sheet-1.png');
  await expect.poll(() => liveWsClosed).toBe(true);
  await expect.poll(() => page.evaluate('Boolean(window.__qaMic?.lastTracks?.length && window.__qaMic.lastTracks.every(t => t.readyState === "ended"))')).toBe(true);
  await expect(page.locator('.question-card .original')).toHaveText('Live replacement photo B: s o u ____');
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
  await page.unroute('**/api/read');

  // F7: multi-question auto mode with HTTP 200 invalid WAV bytes must NOT open voice socket / mic
  await pickPhoto(page, 'sheet-7.png');
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
  await page.getByLabel(/自动模式/).check();
  let wsOpened = 0;
  page.on('websocket', () => { wsOpened += 1; });
  await page.route('**/api/speak', (route) => route.fulfill({
    status: 200,
    contentType: 'audio/wav',
    body: Buffer.from('not-a-valid-wav-payload'),
  }));
  await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
  await page.waitForTimeout(500);
  expect(wsOpened).toBe(0);
  await expect(page.getByRole('button', { name: '结束语音', exact: true })).toHaveCount(0);
  await page.unroute('**/api/speak');
  expect(errors.filter((e) => !e.includes('net::ERR_TIMED_OUT'))).toEqual([]);
});

test('J11 F3: spoken right answer then Yes advances through real readingKit with zero mistakes recorded', async ({ page }) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  const before = (await (await page.request.get('/api/attempts?subject=english&result=wrong&size=100')).json()).total as number;
  await page.goto('/read');
  await page.getByLabel('想看哪一题？').fill('第2题');
  await pickPhoto(page, 'sheet-7.png');
  await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
  // Rotated start: Q2 ("Which one is a pet?") is first, Q1 ("Draw a line...") is next in rotated order!
  await expect(page.locator('.question-card .original')).toHaveText('Which one is a pet?');
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();

  // Turn 1 (check.wav -> picks reading-yes-advance): child says "cat" -> praise, invites next
  await sayLine(page, 'check.wav');
  await expect(page.getByText('Great job, "cat" is right!', { exact: false })).toBeVisible();
  // Turn 2 (thirteen.wav): child says "Yes." -> advances to Q1 in rotated order and reads Q1 aloud once
  await sayLine(page, 'thirteen.wav');
  await expect(page.locator('.question-card .original')).toHaveText('Draw a line from each word to what it means.');
  await expect(page.getByText('Question one. Draw a line from each word to what it means.', { exact: false })).toHaveCount(1);
  await page.getByRole('button', { name: '结束语音', exact: true }).click();

  // Verify ZERO new mistakes recorded in SQLite attempts after "cat" -> "Yes."
  const after = (await (await page.request.get('/api/attempts?subject=english&result=wrong&size=100')).json()).total as number;
  expect(after).toBe(before);
  expect(errors).toEqual([]);
});

test('J11 save receipt appears beside controls and failed review save never implies success', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/read');
  // Use a fresh question. Asking about a previously reviewed item does not create another receipt.
  await page.locator('input[type=file]:not([capture])').setInputFiles(
    fileURLToPath(new URL('../../evals/grading/synthetic/s19-english-fills.png', import.meta.url)));
  await expect(page.locator('.question-card .original')).toContainText('Can I have some water');
  await page.getByLabel('继续提问').fill('water 是什么意思？');
  await page.getByRole('button', { name: '提问', exact: true }).click();
  await expectReceipt(page, 'auto'); // one announcement beside the controls, none in the follow-up or a banner
  await expect(page.locator('.follow-up').getByRole('status')).toHaveCount(0);

  // Failed /api/read/review must show alert and never pretend success
  await page.route('**/api/read/review', (route) => route.fulfill({ status: 500, json: { error: 'db fail' } }));
  await page.getByRole('button', { name: /^记为待复习题/ }).click();
  await expect(page.locator('.study-later').getByRole('alert')).toContainText('没能记下来');
  await expect(page.locator('.study-later')).not.toContainText('生成练习单');
  await page.unroute('**/api/read/review');
});


test('J11 F3 polite confirmation preserves attempt rows and starts next audio once on desktop and phone', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = consoleErrors(page);
  await prepareReadingActions(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const before = await attempts(page);
    await viewportStep(page, info, 1, 'answer-orange', async () => {
      await turn(page, 'check.wav', /Great job/);
      expect(await attempts(page)).toEqual(before);
    });
    await viewportStep(page, info, 2, 'polite-next-once', async () => {
      await turn(page, 'thirteen.wav', /Question (?:5|five)/, NEXT);
      expect(await attempts(page)).toEqual(before);
    });
    await page.getByRole('button', { name: '结束语音', exact: true }).click();
  }
  expect(errors).toEqual([]);
});

test('J11 F3 reread before and after answer preserves attempts and starts audio once on desktop and phone', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = consoleErrors(page);
  await prepareReadingActions(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const before = await attempts(page);
    await viewportStep(page, info, 1, 'repeat-before-answer', async () => {
      await turn(page, 'thirteen.wav', /Amy likes oranges/);
      expect(await attempts(page)).toEqual(before);
    });
    await turn(page, 'thirteen.wav', /Great job/);
    await viewportStep(page, info, 2, 'repeat-after-answer', async () => {
      await turn(page, 'thirteen.wav', /Amy likes oranges/);
      expect(await attempts(page)).toEqual(before);
    });
    await viewportStep(page, info, 3, 'yes-next-one-once', async () => {
      await turn(page, 'thirteen.wav', /Question (?:5|five)/, NEXT);
      expect(await attempts(page)).toEqual(before);
    });
    await page.getByRole('button', { name: '结束语音', exact: true }).click();
  }
  expect(errors).toEqual([]);
});

test('J11 F4 help replaces next invitation and retry keeps current question on desktop and phone', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = consoleErrors(page);
  await prepareReadingActions(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const before = await attempts(page);
    await turn(page, 'read.wav', /Great job/);
    await viewportStep(page, info, 1, 'help-after-praise', async () => {
      await turn(page, 'thirteen.wav', /before.*之前/);
    });
    const afterHelp = await attempts(page);
    const wrong = (rows: typeof before) => rows.filter(row => row.question === FRUIT && !row.right);
    expect(wrong(afterHelp)).toEqual(wrong(before));
    await expectReceipt(page, 'none'); // no automatic notice for a help request after praise or a resolved question
    await viewportStep(page, info, 2, 'yes-retries-current', async () => {
      await turn(page, 'thirteen.wav', /try|试|answer/i);
      expect(await attempts(page)).toEqual(afterHelp);
    });
    await turn(page, 'thirteen.wav', /Great job/);
    const afterAnswer = await attempts(page);
    expect(afterAnswer).toEqual(afterHelp);
    await viewportStep(page, info, 3, 'new-completion-can-advance', async () => {
      await turn(page, 'thirteen.wav', /Question (?:5|five)/, NEXT);
      expect(await attempts(page)).toEqual(afterAnswer);
    });
    await page.getByRole('button', { name: '结束语音', exact: true }).click();
  }
  expect(errors).toEqual([]);
});

test('J11 reload then read both numbered passages and start one conversation', async ({ page }, info) => {
  const pair = JSON.parse(readFileSync(new URL('../../evals/grading/synthetic/s21-two-passages.truth.json', import.meta.url), 'utf8'));
  const errors = consoleErrors(page);
  await injectMic(page);
  await page.goto('/read');
  await page.evaluate(() => localStorage.setItem('tutor.read.autoVoice', '1'));
  let sockets = 0;
  page.on('websocket', () => { sockets++; });
  for (const [index, width] of [1280, 390].entries()) {
    await page.setViewportSize({ width, height: 844 });
    await page.reload();
    if (index) await page.getByLabel('想看哪一题？').fill('20');
    await page.locator('input[type=file]:not([capture])').setInputFiles(
      fileURLToPath(new URL('../../evals/grading/synthetic/s21-two-passages.png', import.meta.url)));
    const card = page.locator('.question-card .original');
    await expect(card).toHaveText(pair.items[index].question);
    expect(sockets).toBe(index);
    await page.getByRole('button', { name: '读题目和选项', exact: true }).click();
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    expect(sockets).toBe(index + 1);
    await page.getByRole('button', { name: '下一题', exact: true }).click();
    await expect(card).toHaveText(pair.items[1 - index].question);
    await page.screenshot({ path: info.outputPath('pair-' + width + '.png'), fullPage: true });
    await page.getByRole('button', { name: '结束语音', exact: true }).click();
  }
  expect(errors).toEqual([]);
});

test('J11 accepts five contextual replies and clears a help receipt without a new miss', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/read');
  const wrong = async () => (await attempts(page)).filter(a => !a.right);
  const before = await wrong();
  await page.locator('input[type=file]:not([capture])').setInputFiles(
    fileURLToPath(new URL('../../evals/grading/synthetic/s22-context.png', import.meta.url)));
  const ask = async (text: string) => {
    const input = page.getByLabel('继续提问');
    await input.fill(text);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  };
  const answers = ['Kind.', 'Sure, here you are, 对吗？', 'He likes chicken dumplings and corn.', 'I have ten fingers.', 'Bandage.'];
  for (const [index, text] of answers.entries()) {
    if (index) await page.getByRole('button', { name: '下一题', exact: true }).click();
    await expect(page.locator('.question-card')).toContainText('第 ' + (index + 1) + ' / 5');
    if (index === 4) {
      await ask('什么意思呀？');
      await expectReceipt(page, 'auto');
    }
    await ask(text);
    await expect(page.locator('.follow-up [aria-live] > div').last()).toContainText('Great job');
    await expectReceipt(page, 'none'); // no automatic notice for a help request after praise or a resolved question
    expect(await wrong()).toEqual(before);
  }
  await page.reload();
  expect(await wrong()).toEqual(before);
  expect(errors).toEqual([]);
});

test('J11 auto mic denial gives a retry and an off setting survives reload', async ({ page }) => {
  await injectMic(page);
  await page.goto('/read');
  await pickPhoto(page, 'sheet-7.png');
  const auto = page.getByLabel(/自动模式/);
  await auto.check();
  await page.evaluate(`(() => {
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async () => {
      navigator.mediaDevices.getUserMedia = open;
      throw new DOMException('denied', 'NotAllowedError');
    };
  })();`);
  const read = page.getByRole('button', { name: '读题目和选项', exact: true });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('需要允许使用麦克风');
  await page.getByRole('button', { name: '语音追问', exact: true }).click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  await page.getByRole('button', { name: '结束语音', exact: true }).click();
  await auto.uncheck();
  await page.reload();
  await pickPhoto(page, 'sheet-7.png');
  await expect(auto).not.toBeChecked();
  await read.click();
  await expect(read).toBeEnabled();
  expect(await page.evaluate('window.__qaMic?.lastTracks.length')).toBe(0);
});

// reading.receipt.source: each scenario owns a question no earlier journey touched, so attempts are counted exactly.
test('J11 manual-review-receipt', async ({ page }, info) => {
  const save = () => page.getByRole('button', { name: /^记为待复习题/ }).click();
  const practice = page.locator('.study-later').getByRole('button', { name: '生成练习单' });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const card = page.locator('.question-card .original');
  await step(page, info, 1, 'fresh-manual-then-late-help', async () => {
    await prepareReadingActions(page);
    const voice = await delayedVoiceReceipts(page);
    const q = await openQuestion(page, 's19-english-fills.png', '第2题');
    await expectReceipt(page, 'none');
    await button('语音追问').click();
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    expect(voice.sockets()).toBe(1);
    const saved = page.waitForResponse(r => r.url().includes('/api/read/review'));
    await save();
    const { mistake } = await (await saved).json();
    await expectReceipt(page, 'manual');
    await expect(practice).toBeVisible();
    await expectSingleAttempt(page, q);
    // The voice route's help receipt, sent before the manual save and delivered after it, never overwrites 已手动.
    voice.deliver({ n: mistake.n, question: mistake.question });
    await expect(page.getByText(/已(?:手动|自动)加入学习情况/)).toHaveCount(1);
    await expectReceipt(page, 'manual');
    await expectSingleAttempt(page, q);
    expect((await rowsFor(page, q))[0]).toMatchObject({ right: false, err: 'review' }); // the stored status is still manual
    await button('结束语音').click();
    await step(page, info, 2, 'navigate-away-and-back', async () => {
      await button('下一题').click();
      await expect(card).not.toHaveText(q);
      await expectReceipt(page, 'none');
      await button('上一步').click();
      await expect(card).toHaveText(q);
      await expectReceipt(page, 'manual'); // the observed bug read 自动 here
      await expect(practice).toBeVisible();
      await button('下一题').click();
      await button('上一步').click();
      await expectReceipt(page, 'manual');
      await expectSingleAttempt(page, q);
    });
  });
  await step(page, info, 3, 'automatic-alone', async () => {
    const q = await openQuestion(page, 's19-english-fills.png', '第3题');
    await askText(page, '什么意思呀？');
    await expectReceipt(page, 'auto');
    await expect(practice).toHaveCount(0);
    await expectSingleAttempt(page, q);
    await step(page, info, 4, 'automatic-then-manual', async () => {
      await save();
      await expectReceipt(page, 'manual');
      await expectSingleAttempt(page, q);
    });
  });
  await step(page, info, 5, 'help-correct-manual', async () => {
    const q = await openQuestion(page, 's21-two-passages.png');
    await askText(page, '什么意思呀？');
    await expectReceipt(page, 'auto');
    await askText(page, 'Mia');
    await expectReceipt(page, 'none'); // resolved clears the provisional notice
    await save();
    await expectReceipt(page, 'manual');
    await expectSingleAttempt(page, q);
  });
  await step(page, info, 6, 'failed-save-then-retry', async () => {
    const q = await openQuestion(page, 's21-two-passages.png', '20'); // the second numbered passage
    const wrongPage = { saved: true, id: 'another-lesson', mistake: { saved: true, status: 'review', n: 1, question: q, failCount: 1, updated: false } };
    const failures = [
      { status: 500, json: { error: 'db fail' } }, { status: 409, json: { saved: false, code: 'not_recorded', retryable: true } },
      { status: 404, json: { code: 'expired' } }, { status: 200, json: { saved: true } }, { status: 200, json: wrongPage },
    ];
    let fake: (typeof failures)[number] | null = null;
    await page.route('**/api/read/review', route => (fake ? route.fulfill(fake) : route.continue()));
    for (const failure of failures) {
      fake = failure;
      await save();
      await expect(page.locator('.study-later').getByRole('alert')).toContainText('没能记下来');
      await expectReceipt(page, 'none');
      await expect(practice).toHaveCount(0);
      expect(await rowsFor(page, q)).toHaveLength(0);
    }
    fake = null;
    await save(); // the retry reaches the server once
    await expectReceipt(page, 'manual');
    await expectSingleAttempt(page, q);
  });
});
