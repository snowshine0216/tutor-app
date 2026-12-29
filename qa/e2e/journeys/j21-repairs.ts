import { expect, type Page } from '@playwright/test';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

export const seedManyTopics = async (page: Page, url: string) => {
  await Promise.all([
    ...Array.from({ length: 12 }, (_, i) => page.request.post(`${url}/api/knowledge`, {
      data: { subject: 'math', state: 'review', topic: `数学分页${String(i + 1).padStart(2, '0')}`, note: '', learnedOn: '2026-12-20' },
    })),
    page.request.post(`${url}/api/knowledge`, {
      data: { subject: 'english', state: 'review', topic: 'EnglishAnimals', note: '', learnedOn: '2026-12-20' },
    }),
  ]);
};

export const enterTopicPageAndFocus = async (page: Page, width: number) => {
  const openBtn = page.getByRole('button', { name: '＋ 添加题目', exact: true });
  await openBtn.click();
  const form = page.getByRole('form', { name: '添加题目' });
  await expect(form).toBeVisible();
  expect(await form.evaluate("el => el.contains(document.activeElement)")).toBe(true);
  const topics = form.getByRole('group', { name: '知识点' });
  const nextBtn = topics.getByRole('button', { name: '下一页' });
  await expect(nextBtn).toBeVisible();
  await nextBtn.click();
  await form.getByLabel('科目').selectOption('english');
  await expect(topics.getByText('EnglishAnimals')).toBeVisible();
  const search = topics.getByRole('searchbox', { name: '查找知识点' });
  await search.fill('EnglishAnimals');
  await expect(topics.getByText('EnglishAnimals')).toBeVisible();
  await search.press('Enter');
  await expect(form).toBeVisible();
  await expect(topics.getByRole('button', { name: '移除知识点 EnglishAnimals' })).toBeVisible();
  await form.getByRole('button', { name: '取消', exact: true }).click();
  const dlg = form.getByRole('alertdialog', { name: '确认关闭' });
  await expect(dlg).toBeVisible();
  expect(await dlg.evaluate("el => el === document.activeElement || el.contains(document.activeElement)")).toBe(true);
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(openBtn).toBeFocused();
  await checkWidth(page, width);
};

export const keepDraftAndConfirmSwitch = async (page: Page, width: number) => {
  await page.locator('.mist').filter({ hasText: '8 + 5 =' }).getByRole('button', { name: '编辑', exact: true }).click();
  const editForm = page.getByRole('form', { name: '编辑答题记录' });
  await editForm.getByLabel('题目').fill('8 + 5 = 未保存草稿');
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(false);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  await expect(editForm.getByText('不保存就关闭吗？')).toBeVisible();
  await editForm.getByRole('button', { name: '继续编辑', exact: true }).click();
  await page.getByRole('link', { name: '知识库', exact: true }).click();
  await page.getByRole('link', { name: '学习情况', exact: true }).click();
  await expect(editForm.getByLabel('题目')).toHaveValue('8 + 5 = 未保存草稿');
  await page.route('**/api/attempts?*', async (route) => {
    await route.abort('failed');
  });
  await page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '对错', exact: true }).selectOption('all');
  await expect(page.getByText('连不上后端')).toBeVisible();
  await expect(editForm.getByLabel('题目')).toHaveValue('8 + 5 = 未保存草稿');
  await page.unroute('**/api/attempts?*');
  await page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '对错', exact: true }).selectOption('');
  await editForm.getByRole('button', { name: '取消编辑', exact: true }).click();
  await editForm.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(editForm).toBeHidden();
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(true);
  await checkWidth(page, width);
};

const fulfillLostOnce = async (page: Page, counter: { posts: number; patches: number }) => {
  let dropNext = true;
  await page.route('**/api/attempts/added', async (route) => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    counter.posts += 1;
    if (dropNext) {
      dropNext = false;
      const body = route.request().postData() ?? '{}';
      await page.request.post(route.request().url(), { headers: { 'content-type': 'application/json' }, data: body });
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  await page.route('**/api/attempts/*', async (route) => {
    if (route.request().method() === 'PATCH') counter.patches += 1;
    await route.continue();
  });
};

export const lostAnswerAndDoubleTap = async (page: Page, width: number) => {
  const counts = { posts: 0, patches: 0 };
  await fulfillLostOnce(page, counts);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('丢失答复第一版');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('连不上，请再试一次。');
  await form.getByLabel('题目').fill('丢失答复修改版');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form).toBeHidden();
  expect(counts.posts).toBe(1);
  expect(counts.patches).toBe(1);
  await expect(page.locator('.mist').filter({ hasText: '丢失答复修改版' })).toBeVisible();
  await page.unroute('**/api/attempts/added');
  await page.unroute('**/api/attempts/*');
  // Cancel after a lost answer refreshes list and says what is stored.
  const counts2 = { posts: 0, patches: 0 };
  await fulfillLostOnce(page, counts2);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  await form.getByLabel('题目').fill('取消前已保存的题');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('连不上，请再试一次。');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: '这道题已经保存了：「取消前已保存的题」' })).toBeVisible();
  await expect(page.locator('.mist').filter({ hasText: '取消前已保存的题' })).toBeVisible();
  await page.unroute('**/api/attempts/added');
  await page.unroute('**/api/attempts/*');
  // Double tap on 保存 sends only one POST.
  let doublePosts = 0;
  await page.route('**/api/attempts/added', async (route) => {
    doublePosts += 1;
    await new Promise((r) => setTimeout(r, 150));
    await route.continue();
  });
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  await form.getByLabel('题目').fill('防连点测试题');
  const saveBtn = form.getByRole('button', { name: '保存', exact: true });
  await Promise.all([saveBtn.click(), saveBtn.click({ force: true })]);
  await expect(form).toBeHidden();
  expect(doublePosts).toBe(1);
  await page.unroute('**/api/attempts/added');
  await checkWidth(page, width);
};
