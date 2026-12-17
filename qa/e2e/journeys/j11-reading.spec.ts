import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step, viewportStep } from './steps';
import { injectMic, MIC_LAUNCH, sayLine } from './mic';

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
    await expect(page.getByText(/已自动加入错题本/)).toBeVisible(); // auto-added mistake hint
    const history = await (await page.request.get('/api/attempts?result=wrong&size=50')).json();
    expect(history.rows).toContainEqual(expect.objectContaining({ question: 'Draw a line from each word to what it means.', student: '', right: false }));
    await button('记为生词 each').click();
    await expect(page.getByText(/已记入知识库/)).toBeVisible();
    await page.getByRole('button', { name: /^记为待复习题/ }).click();
    await expect(page.getByText(/已记入学习情况（错题本 · 第 1 次）/)).toBeVisible();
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
    await expect(page.getByText(/对啦！cat 是宠物/)).toBeVisible(); // code checked it; the tutor explains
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
    const card = page.getByRole('article').filter({ hasText: 'each' });
    await expect(card).toContainText('还不认识');
    await card.getByRole('button', { name: '已学会' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.reload();
    await expect(card).toContainText('已学会');
  });
  await step(page, info, 7, 'word-practice', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await page.getByRole('article').filter({ hasText: 'each' }).getByRole('button', { name: '生成练习单' }).click();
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
      await expect(page.getByLabel('继续提问')).toHaveValue('');
      await expect.poll(async () => (await rows())[0]?.failCount).toBe(before + 1);
      const askCat = page.waitForResponse((r) => r.url().endsWith('/api/read/ask'));
      await page.getByLabel('继续提问').fill('cat');
      await page.getByRole('button', { name: '提问', exact: true }).click();
      expect((await askCat).ok()).toBe(true);
      await expect(page.getByText(/对啦！cat 是宠物/)).toHaveCount(2);
      // Re-identification is a new occurrence; voice emits ASR only, without check_answer.
      await page.getByRole('button', { name: '重新识别', exact: true }).click();
      await page.getByRole('button', { name: '学会了，看题目', exact: true }).click();
      await page.getByRole('button', { name: '下一题', exact: true }).click();
      await page.getByRole('button', { name: '语音追问', exact: true }).click();
      await expect(page.getByText('我在听，你说吧。')).toBeVisible();
      await sayLine(page, 'thirteen.wav');
      await expect.poll(async () => (await rows())[0]?.failCount).toBe(before + 2);
      await sayLine(page, 'thirteen.wav');
      await expect(page.getByText('Cat is a pet. Shall we try another one?', { exact: false })).toBeVisible();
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
