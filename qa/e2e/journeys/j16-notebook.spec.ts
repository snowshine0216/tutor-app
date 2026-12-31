import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { consoleErrors, MAC, step } from './steps';
import { runJ16Terms } from './j16-terms';

test.use(MAC);

test('J16 backfill, link and combine topics across pages into a worksheet', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const topic = '应用题 · 求相差';
  const note = '🎈 小明比小芳多几个？\n先摆一排，再对齐。\n'.repeat(12);
  const data = { subject: 'math', state: 'review', learnedOn: '2024-04-05' };
  const question = '小芳有9个球，小明有5个球。他们相差多少？';
  await page.request.post('/api/attempts', { data: { attempts: [
    { subject: 'math', source: 'practice', skill: topic, question, student: '14', correct: '4', right: false },
  ] } });
  for (let i = 1; i <= 44; i++) {
    const res = await page.request.post('/api/knowledge', { data: { ...data, topic: '应用题 · 练习 ' + i } });
    expect(res.ok()).toBeTruthy();
  }
  const card = page.getByRole('article').filter({ hasText: topic });
  await step(page, info, 1, 'long-lesson', async () => {
    await page.goto('/parent/knowledge');
    await page.getByLabel('学习日期', { exact: true }).fill('2024-04-06', { timeout: 4000 });
    await page.getByLabel('知识点、词语或题目', { exact: true }).fill(topic);
    await page.getByLabel('熟悉的方法或例子（可选）', { exact: true }).fill(note);
    await page.getByLabel('易错点（可选）', { exact: true }).fill('看到“多”就加');
    await button('保存记录').click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.getByLabel('搜索知识点').fill('应用题 ·');
    await expect(page.getByRole('navigation', { name: '翻页' })).toContainText('共 45 条');
    await page.reload();
    await expect(card).toContainText('2024-04-06');
    await card.getByRole('button', { name: '编辑' }).click();
    await expect(page.getByLabel('熟悉的方法或例子（可选）', { exact: true })).toHaveValue(note);
    await expect(page.getByLabel('学习日期', { exact: true })).toHaveValue('2024-04-06');
  });
  await step(page, info, 2, 'linked-mistake', async () => {
    const title = page.getByLabel('知识点、词语或题目', { exact: true });
    await title.fill(topic + '（上）');
    await button('保存修改').click();
    await expect(card).toContainText(topic + '（上）');
    await card.getByRole('button', { name: '编辑' }).click();
    await title.fill(topic);
    await button('保存修改').click();
    await expect(card).toContainText('2024-04-06');
    await card.getByRole('link', { name: '关联错题 1 道' }).click();
    await expect(page.getByText(question, { exact: true })).toBeVisible();
    await expect(page.getByText('关联知识点').first()).toBeVisible();
    await page.getByRole('button', { name: '修改关联' }).first().click();
    await button('取消关联').first().click();
    await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
    await page.goto('/parent/dashboard');
    const row = page.locator('.mist').filter({ hasText: question }).first();
    await row.getByRole('button', { name: '关联知识点' }).click();
    await row.getByLabel('查找知识点').fill(topic);
    await row.getByRole('button', { name: '关联', exact: true }).first().click();
    await expect(row.getByRole('link', { name: topic })).toBeVisible();
  });
  await step(page, info, 3, 'multi-page', async () => {
    await page.goto('/parent/knowledge');
    await page.getByLabel('搜索知识点').fill('应用题 ·');
    await expect(page.getByRole('navigation', { name: '翻页' })).toContainText('共 45 条');
    await card.getByRole('checkbox').check();
    await button('下一页').click();
    await expect(page.getByRole('navigation', { name: '翻页' })).toContainText('第 2 / 3 页');
    await page.getByRole('article').first().getByRole('checkbox').check();
    await button('下一页').click();
    await expect(page.getByRole('article')).toHaveCount(5);
    await page.getByRole('article').first().getByRole('checkbox').check();
    await expect(page.getByText('已选 3 项', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 4, 'worksheet-options', async () => {
    await button('设置练习单').click();
    const panel = page.getByRole('region', { name: '生成练习单设置' });
    await panel.getByLabel('题目数量').fill('2');
    await expect(panel.getByRole('button', { name: '生成练习单' })).toBeDisabled();
    await panel.getByLabel('题目数量').fill('12');
    await panel.getByLabel('其他出题要求').fill('数字控制在20以内');
    await panel.getByLabel('示例讲解').check();
    await panel.scrollIntoViewIfNeeded();
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
  });
  await step(page, info, 5, 'worksheet-print', async () => {
    await page.setViewportSize({ width: 820, height: 1180 });
    const response = page.waitForResponse(r => r.url().endsWith('/api/practice'));
    await page.getByRole('region', { name: '生成练习单设置' }).getByRole('button', { name: '生成练习单' }).click();
    const res = await response;
    const opts = res.request().postDataJSON();
    expect(opts).toMatchObject({ count: 12, includeSummary: true, includeExamples: true, requirements: '数字控制在20以内' });
    const { items } = await res.json();
    expect(items).toHaveLength(12);
    expect(new Set(items.map((it: { q_zh: string }) => it.q_zh)).size).toBe(12);
    for (const id of opts.knowledgeIds) expect(items.filter((it: { knowledgeId: number }) => it.knowledgeId === id)).toHaveLength(4);
    await expect(page.getByRole('region', { name: '卷首内容' })).toContainText('解题方法提示');
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(12);
    await expect(page.locator('.print-sheet .qcard .qs')).toHaveCount(0);
    await expect(page.locator('.pcard')).not.toContainText('知识点 ·');
    await expect(page.locator('.print-sheet .key li')).toHaveCount(12);
    const pdf = info.outputPath('three-topics.pdf');
    await page.pdf({ path: pdf, format: 'A4', preferCSSPageSize: true, printBackground: true });
    const metadata = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' });
    expect(metadata).toContain('A4');
    expect(Number(metadata.match(/Pages:\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(3);
    const printed = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' }).replace(/\s/g, '');
    expect(printed).toContain('知识点总结');
    expect(printed).toContain('解题方法提示');
    expect(printed).toContain('示例讲解');
    await info.attach('three-topics.pdf', { path: pdf, contentType: 'application/pdf' });
    const saved = page.waitForResponse(r => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
    await page.getByLabel('在这里写答案').fill(items[0].answer);
    await button('检查').click();
    expect((await saved).ok()).toBeTruthy();
    const history = await page.request.get('/api/attempts?knowledgeId=' + items[0].knowledgeId + '&result=right');
    expect((await history.json()).total).toBe(1);
  });
  expect(errors).toEqual([]);
});

test('J16 English custom-prompt worksheet has zero Chinese, no question subtitles, and diverse open-ended + choice questions', async ({ page }, info) => {
  const errors = consoleErrors(page);
  const foodTopic = 'Food – orange, bread, salad, dumplings, peaches';
  const toysTopic = 'My toys – robot, car, plane, doll';
  const customReq = '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - without or without options provided 3) Reading 4) spelling';
  for (const [topic, note, pitfalls] of [
    [foodTopic, 'I like bread and salad. 我喜欢吃面包。', 'dumplings 拼写'],
    [toysTopic, 'This is a red car. My favorite toy is a robot.', 'car 和 cat 区别'],
    ['people – polite, kind', 'What is Tom like?', ''],
    ['My body – fingers, shoulders', 'I have ten fingers.', ''],
    ['Unselected – telescope', 'Look at the stars.', ''],
  ]) {
    const res = await page.request.post('/api/knowledge', { data: { subject: 'english', state: 'learned', learnedOn: '2026-12-16', topic, note, pitfalls } });
    expect(res.ok()).toBeTruthy();
  }
  await step(page, info, 1, 'english-worksheet-options', async () => {
    await page.goto('/parent/knowledge');
    await page.getByLabel('搜索知识点').fill('Food – orange');
    await page.getByRole('article').filter({ hasText: foodTopic }).getByRole('checkbox').check();
    await page.getByLabel('搜索知识点').fill('My toys – robot');
    await page.getByRole('article').filter({ hasText: toysTopic }).getByRole('checkbox').check();
    for (const topic of ['people – polite', 'My body – fingers']) {
      await page.getByLabel('搜索知识点').fill(topic);
      await page.getByRole('article').filter({ hasText: topic }).getByRole('checkbox').check();
    }
    await page.getByRole('button', { name: '设置练习单', exact: true }).click();
    const panel = page.getByRole('region', { name: '生成练习单设置' });
    await panel.getByLabel('题目数量').fill('8');
    await panel.getByLabel('其他出题要求').fill(customReq);
  });
  await step(page, info, 2, 'english-worksheet-print', async () => {
    await page.setViewportSize({ width: 820, height: 1180 });
    const response = page.waitForResponse(r => r.url().endsWith('/api/practice'));
    await page.getByRole('region', { name: '生成练习单设置' }).getByRole('button', { name: '生成练习单', exact: true }).click();
    const { items } = await (await response).json();
    expect(items).toHaveLength(8);
    expect(items.some((it: { choices: string[] }) => it.choices.length === 0)).toBe(true);
    expect(items.some((it: { choices: string[] }) => it.choices.length > 0)).toBe(true);
    await expect(page.locator('.print-sheet .qcard')).toHaveCount(8);
    await expect(page.locator('.print-sheet .qcard .qs')).toHaveCount(0);
    await expect(page.locator('.pcard')).not.toContainText('知识点 ·');
    await expect(page.locator('.pcard')).not.toContainText(foodTopic);
    const qcardTexts = await page.locator('.print-sheet .qcard').allTextContents();
    for (const qt of qcardTexts) {
      expect(qt).not.toContain(foodTopic);
      expect(qt).not.toContain(toysTopic);
      expect(qt).not.toMatch(/[\u4e00-\u9fff]/);
    }
    const assertKeyPoints = (body: string) => {
      for (const word of ['peaches', 'plane', 'polite', 'shoulders']) expect(body).toContain(word);
      expect(body).not.toMatch(/bread|salad|dumplings|robot|telescope|\bcar\b/i);
    };
    const firstSection = page.locator('.worksheet-intro article').first();
    await expect(firstSection.locator('h3')).toHaveText('Key Points');
    assertKeyPoints(await firstSection.innerText());
    const regenerated = page.waitForResponse(r => r.url().endsWith('/api/practice'));
    await page.getByRole('button', { name: '再来一组' }).click();
    expect((await regenerated).ok()).toBeTruthy();
    await expect(firstSection.locator('h3')).toHaveText('Key Points');
    assertKeyPoints(await firstSection.innerText());
    const pdf = info.outputPath('english-diverse.pdf');
    await page.pdf({ path: pdf, format: 'A4', preferCSSPageSize: true, printBackground: true });
    const printed = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
    expect(printed).not.toMatch(/[\u4e00-\u9fff]/);
    expect(printed.replace(/\s/g, '')).toContain('MeowTutorWorksheet');
    const points = printed.match(/Key Points([\s\S]*?)Study Tips/);
    expect(points).not.toBeNull();
    assertKeyPoints(points![1]);
    expect(printed).toContain('Answer Key');
    await info.attach('english-diverse.pdf', { path: pdf, contentType: 'application/pdf' });
  });
  expect(errors).toEqual([]);
});

test('J16 grade and semester tags default, persist, filter and fit phone width', ({ page }, info) =>
  runJ16Terms(page, info));
