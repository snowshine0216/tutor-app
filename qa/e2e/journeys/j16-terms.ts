import { expect, type Page, type TestInfo } from '@playwright/test';
import { consoleErrors, step } from './steps';

const controlsOf = (page: Page) => ({
  button: (name: string) => page.getByRole('button', { name, exact: true }),
  termSelect: page.getByRole('combobox', { name: '年级学期', exact: true }),
  filterSelect: page.getByRole('combobox', { name: '筛选年级学期', exact: true }),
  search: page.getByLabel('搜索知识点'),
  rowOf: (name: string) => page.getByRole('article').filter({ hasText: name }),
});
type Controls = ReturnType<typeof controlsOf>;

const createEntry = async (page: Page, c: Controls, topic: string, term?: string, state: 'learned' | 'review' = 'learned') => {
  if (term) await c.termSelect.selectOption(term);
  await page.getByRole('combobox', { name: '掌握情况', exact: true }).selectOption(state);
  await page.getByLabel('知识点、词语或题目', { exact: true }).fill(topic);
  await c.button('保存记录').click();
  await expect(page.getByRole('status')).toContainText('已保存 · ' + topic);
};

const createStep = async (page: Page, c: Controls) => {
  await page.goto('/parent/knowledge');
  await expect(c.termSelect).toHaveValue('一年级 上半学期');
  await createEntry(page, c, '学期测试 · 默认');
  await expect(c.termSelect).toHaveValue('一年级 上半学期');
  await createEntry(page, c, '学期测试 · 整年级', '一年级', 'review');
  await createEntry(page, c, '学期测试 · 一下', '一年级 下半学期');
  await createEntry(page, c, '学期测试 · 二上', '二年级 上半学期');
  await c.search.fill('学期测试 ·');
  await expect(c.rowOf('学期测试 · 默认')).toContainText('数学 · 一年级 上半学期 ·');
  await expect(c.rowOf('学期测试 · 整年级')).toContainText('数学 · 一年级 ·');
  await expect(c.rowOf('学期测试 · 一下')).toContainText('数学 · 一年级 下半学期 ·');
  await expect(c.rowOf('学期测试 · 二上')).toContainText('数学 · 二年级 上半学期 ·');
};

const quickLearnKeepsNewerTerm = async (page: Page, c: Controls) => {
  const listed = await (await page.request.get('/api/knowledge?q=' + encodeURIComponent('学期测试 · 整年级'))).json();
  const row = listed.entries[0] as { id: number; subject: string; topic: string; note: string; pitfalls: string; state: string; learnedOn: string };
  const upd = await page.request.post('/api/knowledge', { data: { ...row, term: '一年级 上半学期' } });
  expect(upd.status()).toBe(200);
  await c.rowOf('学期测试 · 整年级').getByRole('button', { name: '已学会' }).click();
  await expect(c.rowOf('学期测试 · 整年级').getByRole('button', { name: '已学会' })).toHaveCount(0);
  await page.reload();
  await expect(c.rowOf('学期测试 · 整年级')).toContainText('数学 · 一年级 上半学期 ·');
  await expect(c.rowOf('学期测试 · 整年级').getByRole('button', { name: '已学会' })).toHaveCount(0);
};

const editAndReloadStep = async (page: Page, c: Controls) => {
  await c.rowOf('学期测试 · 二上').getByRole('button', { name: '编辑' }).click();
  await expect(c.termSelect).toHaveValue('二年级 上半学期');
  await c.termSelect.selectOption('二年级 下半学期');
  await page.getByLabel('知识点、词语或题目', { exact: true }).fill('学期测试 · 二下已改');
  await c.button('保存修改').click();
  await expect(page.getByRole('status')).toContainText('已保存 · 学期测试 · 二下已改');
  await c.search.fill('学期测试 ·');
  await expect(c.rowOf('学期测试 · 二下已改')).toContainText('数学 · 二年级 下半学期 ·');
  await quickLearnKeepsNewerTerm(page, c);
  await expect(c.rowOf('学期测试 · 二下已改')).toContainText('数学 · 二年级 下半学期 ·');
};

const checkPhoneLayout = async (page: Page, c: Controls) => {
  await c.button('清除筛选').click();
  await expect(c.filterSelect).toHaveValue('');
  await expect(c.search).toHaveValue('');
  await c.search.fill('学期测试 ·');
  await expect(page.getByRole('article')).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
};

const filterClearAndPhoneStep = async (page: Page, c: Controls) => {
  await c.filterSelect.selectOption('一年级 下半学期');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(c.rowOf('学期测试 · 一下')).toBeVisible();
  await page.reload();
  await expect(c.filterSelect).toHaveValue('一年级 下半学期');
  await expect(page.getByRole('article')).toHaveCount(1);
  await c.filterSelect.selectOption('一年级');
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(c.rowOf('学期测试 · 默认')).toBeVisible();
  await expect(c.rowOf('学期测试 · 整年级')).toBeVisible();
  await expect(c.rowOf('学期测试 · 一下')).toBeVisible();
  await expect(c.rowOf('学期测试 · 二下已改')).toHaveCount(0);
  await checkPhoneLayout(page, c);
};

export const runJ16Terms = async (page: Page, info: TestInfo) => {
  const errors = consoleErrors(page);
  const c = controlsOf(page);
  await step(page, info, 1, 'term-default-and-create', () => createStep(page, c));
  await step(page, info, 2, 'term-edit-quick-learned-and-reload', () => editAndReloadStep(page, c));
  await step(page, info, 3, 'term-filter-clear-and-phone', () => filterClearAndPhoneStep(page, c));
  expect(errors).toEqual([]);
};
