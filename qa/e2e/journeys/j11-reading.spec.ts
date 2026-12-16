import { expect, test } from '@playwright/test';
import { consoleErrors, pickPhoto, step } from './steps';
import { injectMic, MIC_LAUNCH } from './mic';

test.use(MIC_LAUNCH);

test('J11 read a photo, go question by question, pause at words, ask by text or voice, review a saved word', async ({ page }, info) => {
  const errors = consoleErrors(page);
  await injectMic(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await step(page, info, 1, 'photo', async () => {
    await page.goto('/read');
    await pickPhoto(page, 'sheet-7.png');
    await expect(page.getByText('先学知识点', { exact: false })).toBeVisible(); // F4 (R61): the knowledge box comes first
    await expect(page.getByText('连线题就是把左边的词')).toBeVisible();
    await button('学会了，看题目').click();
    await expect(page.getByText('第 1 / 2 题')).toBeVisible(); // D67: every question on the photo
    await expect(button('b. a fruit')).toBeVisible(); // the options are open, not folded away
    await expect(page.locator('.bubble')).toContainText('Draw a line from each word to what it means. b. a fruit. a. a pet.'); // read on the tap
    await button('看关键词').click();
    await expect(page.getByText('画一条线')).toBeVisible();
    await expect(page.getByText('整句的意思')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /5 秒小演示/ })).toHaveCount(0); // 视频小演示 is off by default (B2)
  });
  await step(page, info, 2, 'word', async () => {
    await button('下一个词').click();
    await button('记为生词 each').click();
    await expect(page.getByText(/已记入知识库/)).toBeVisible();
  });
  await step(page, info, 3, 'sentence', async () => {
    await button('听懂了，看整句').click();
    await page.getByLabel('继续提问').fill('each 是什么意思？');
    await button('提问').click();
    await expect(page.getByText(/each 是每一个/)).toBeVisible();
    const history = await (await page.request.get('/api/attempts')).json();
    expect(history.rows).toContainEqual(expect.objectContaining({ question: 'Draw a line from each word to what it means.', student: '' }));
    await page.getByRole('button', {name: /^记为待复习题/}).click();
    await expect(page.getByText('已记入学习情况')).toBeVisible();
    await expect(button('记为生词 each')).toBeVisible();
  });
  await step(page, info, 4, 'next-question', async () => {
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
  await step(page, info, 5, 'voice', async () => {
    const socket = page.waitForEvent('websocket');
    await button('语音追问').click();
    expect((await socket).url()).toMatch(/\/ws\/voice\?reading=[^&]+&q=2$/); // D70: opens at the question on screen
    await expect(page.getByText('我在听，你说吧。')).toBeVisible();
    await button('结束语音').click();
  });
  await step(page, info, 6, 'retry-phone', async () => {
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
    await button('看关键词').click();
    await expect(page.getByText('画一条线')).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 7, 'notebook', async () => {
    await page.getByRole('tab', { name: '家长' }).click();
    await page.getByRole('tab', { name: '知识库' }).click();
    const card = page.getByRole('article').filter({ hasText: 'each' });
    await expect(card).toContainText('还不认识');
    await card.getByRole('button', { name: '已学会' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.reload();
    await expect(card).toContainText('已学会');
  });
  await step(page, info, 8, 'word-practice', async () => {
    const making = page.waitForRequest(r => r.url().endsWith('/api/practice'));
    await page.getByRole('article').filter({ hasText: 'each' }).getByRole('button', { name: '生成练习单' }).click();
    expect((await making).postDataJSON()).toMatchObject({ subject: 'english', skill: 'each', focus: 'each · 每一个' });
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
  await expect(page.getByRole('alert')).toContainText('连接失败');
});
