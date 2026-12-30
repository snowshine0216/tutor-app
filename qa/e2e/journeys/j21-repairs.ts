import { expect, type Page } from '@playwright/test';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

export const seedManyTopics = async (page: Page, url: string) => {
  await Promise.all([
    ...Array.from({ length: 22 }, (_, i) => page.request.post(`${url}/api/knowledge`, {
      data: { subject: 'math', state: 'review', topic: `数学分页${String(i + 1).padStart(2, '0')}`, note: '', learnedOn: '2026-12-20' },
    })),
    page.request.post(`${url}/api/knowledge`, {
      data: { subject: 'english', state: 'review', topic: 'EnglishAnimals', note: '', learnedOn: '2026-12-20' },
    }),
  ]);
};

const checkSubjectResetsPage = async (page: Page) => {
  const form = page.getByRole('form', { name: '添加题目' });
  const topics = form.getByRole('group', { name: '知识点' });
  await topics.getByRole('button', { name: '下一页' }).click();
  await expect(topics.getByText(/第 2 \/ \d+ 页/)).toBeVisible();
  await form.getByLabel('科目').selectOption('english');
  await expect(topics.getByText('EnglishAnimals')).toBeVisible();
  await form.getByLabel('科目').selectOption('math');
  await expect(topics.getByText(/第 1 \/ \d+ 页/)).toBeVisible();
};

const pickEnglishTopicByEnter = async (page: Page) => {
  const form = page.getByRole('form', { name: '添加题目' });
  const topics = form.getByRole('group', { name: '知识点' });
  await form.getByLabel('科目').selectOption('english');
  const search = topics.getByRole('searchbox', { name: '查找知识点' });
  await search.fill('EnglishAnimals');
  await expect(topics.getByText('EnglishAnimals')).toBeVisible();
  await search.press('Enter');
  await expect(form).toBeVisible();
  await expect(topics.getByRole('button', { name: '移除知识点 EnglishAnimals' })).toBeVisible();
};

const checkContinueRestoresFieldFocus = async (page: Page) => {
  const form = page.getByRole('form', { name: '添加题目' });
  const question = form.getByLabel('题目');
  await question.fill('聚焦测试');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  const dlg = form.getByRole('alertdialog', { name: '确认关闭' });
  await expect(dlg).toBeVisible();
  expect(await page.evaluate("(() => { const d = document.querySelector('.dirty-confirm'); return Boolean(d && (d === document.activeElement || d.contains(document.activeElement))); })()")).toBe(true);
  await form.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(question).toBeFocused();
};

export const enterTopicPageAndFocus = async (page: Page, width: number) => {
  const openBtn = page.getByRole('button', { name: '＋ 添加题目', exact: true });
  await openBtn.click();
  const form = page.getByRole('form', { name: '添加题目' });
  await expect(form).toBeVisible();
  expect(await page.evaluate("Boolean(document.querySelector('.add-question-form')?.contains(document.activeElement))")).toBe(true);
  await checkSubjectResetsPage(page);
  await pickEnglishTopicByEnter(page);
  await checkContinueRestoresFieldFocus(page);
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(openBtn).toBeFocused();
  await checkWidth(page, width);
};

const checkTabAndFailedLoadKeepEdit = async (page: Page, editForm: ReturnType<Page['getByRole']>) => {
  await page.getByRole('tab', { name: '知识库' }).click();
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(false);
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(editForm.getByLabel('题目')).toHaveValue('8 + 5 = 未保存草稿');
  await page.route(/\/api\/attempts(\?|$)/, (route) => route.request().method() === 'GET' ? route.abort('failed') : route.continue());
  await page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '对错', exact: true }).selectOption('all');
  await expect(page.getByText('连不上后端')).toBeVisible();
  await expect(editForm.getByLabel('题目')).toHaveValue('8 + 5 = 未保存草稿');
  await page.unroute(/\/api\/attempts(\?|$)/);
  await page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '对错', exact: true }).selectOption('');
};

export const keepDraftAndConfirmSwitch = async (page: Page, width: number) => {
  await page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '对错', exact: true }).selectOption('');
  await page.locator('.mist').filter({ hasText: '8 + 5 =' }).getByRole('button', { name: '编辑', exact: true }).click();
  const editForm = page.getByRole('form', { name: '编辑答题记录' });
  await editForm.getByLabel('题目').fill('8 + 5 = 未保存草稿');
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(false);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  await expect(editForm.getByText('不保存就关闭吗？')).toBeVisible();
  await editForm.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(editForm.getByLabel('题目')).toBeFocused();
  await checkTabAndFailedLoadKeepEdit(page, editForm);
  await editForm.getByRole('button', { name: '取消编辑', exact: true }).click();
  await editForm.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(editForm).toBeHidden();
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(true);
  await checkWidth(page, width);
};

const fulfillLostOnce = async (page: Page, counter: { posts: number; patches: number }, status?: number) => {
  let dropNext = true;
  await page.route('**/api/attempts/*', async (route) => {
    if (route.request().method() === 'PATCH') counter.patches += 1;
    await route.continue();
  });
  await page.route('**/api/attempts/added', async (route) => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    counter.posts += 1;
    if (!dropNext) { await route.continue(); return; }
    dropNext = false;
    await page.request.post(route.request().url(), { headers: { 'content-type': 'application/json' }, data: route.request().postData() ?? '{}' });
    if (status) await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ message: 'Bad Gateway' }) });
    else await route.abort('failed');
  });
};

const retryAfterLost = async (page: Page) => {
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
  expect([counts.posts, counts.patches]).toEqual([1, 1]);
  await expect(page.locator('.mist').filter({ hasText: '丢失答复修改版' })).toBeVisible();
  await page.unroute('**/api/attempts/added');
  await page.unroute('**/api/attempts/*');
};

const cancelAfterLost = async (page: Page) => {
  await fulfillLostOnce(page, { posts: 0, patches: 0 });
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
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
};

const cancelAfter502AndRefusedPatch = async (page: Page) => {
  await fulfillLostOnce(page, { posts: 0, patches: 0 }, 502);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('502第一版');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('Bad Gateway');
  await form.getByLabel('题目').fill('3+5=');
  await form.getByLabel('孩子的答案').fill('9');
  await form.getByLabel('正确答案').fill('9');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('计算器');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '这道题已保存的是旧内容：「502第一版」，你后来改的「3+5=」没有保存。' })).toBeVisible();
  await expect(page.locator('.mist').filter({ hasText: '502第一版' })).toBeVisible();
  await page.unroute('**/api/attempts/added'); await page.unroute('**/api/attempts/*');
};

const checkDoubleTap = async (page: Page) => {
  let doublePosts = 0;
  await page.route('**/api/attempts/added', async (route) => {
    doublePosts += 1;
    await new Promise((r) => setTimeout(r, 150));
    await route.continue();
  });
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('防连点测试题');
  await page.evaluate("(() => { const b = document.querySelector('.add-question-form button.pri'); b?.click(); b?.click(); })()");
  await expect(form).toBeHidden();
  expect(doublePosts).toBe(1);
  await page.unroute('**/api/attempts/added');
};

export const lostAnswerAndDoubleTap = async (page: Page, width: number) => {
  await retryAfterLost(page);
  await cancelAfterLost(page);
  await cancelAfter502AndRefusedPatch(page);
  await checkDoubleTap(page);
  await checkWidth(page, width);
};
