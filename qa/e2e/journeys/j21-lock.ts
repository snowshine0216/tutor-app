import { expect, type Page } from '@playwright/test';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

const holdNext = async (page: Page, pattern: string, method: string) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(pattern, async (route) => {
    if (route.request().method() !== method) { await route.continue(); return; }
    await gate;
    await route.continue();
  });
  return () => release();
};

const checkSlowSaveLock = async (page: Page, form: ReturnType<Page['getByRole']>, pattern: string, method: string, label: string, fill: () => Promise<void>) => {
  const release = await holdNext(page, pattern, method);
  try {
    await fill();
    await form.getByRole('button', { name: label, exact: true }).click();
    await expect(form.getByRole('button', { name: '正在保存…', exact: true })).toBeDisabled();
    await page.getByRole('tab', { name: '知识库' }).click();
    expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(false);
    await page.getByRole('tab', { name: '学习情况' }).click();
    await expect(form.getByRole('button', { name: '正在保存…', exact: true })).toBeDisabled();
    await expect(form.getByLabel('题目')).toBeDisabled();
  } finally { release(); }
  await expect(form).toBeHidden();
  await page.unroute(pattern);
};

export const keepUnloadAndSavingLock = async (page: Page, width: number) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const addForm = page.getByRole('form', { name: '添加题目' });
  await addForm.getByLabel('题目').fill('跨页警告草稿');
  await page.getByRole('tab', { name: '知识库' }).click();
  expect(await page.evaluate("window.dispatchEvent(new Event('beforeunload', { cancelable: true }))")).toBe(false);
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(addForm.getByLabel('题目')).toHaveValue('跨页警告草稿');
  await checkSlowSaveLock(page, addForm, '**/api/attempts/added', 'POST', '保存', async () => { await addForm.getByLabel('题目').fill('慢保存添加题目'); });
  await page.locator('.mist').filter({ hasText: '慢保存添加题目' }).getByRole('button', { name: '编辑', exact: true }).click();
  const editForm = page.getByRole('form', { name: '编辑答题记录' });
  await checkSlowSaveLock(page, editForm, '**/api/attempts/*', 'PATCH', '保存修改', async () => { await editForm.getByLabel('题目').fill('慢保存修改题目'); });
  await expect(page.locator('.mist').filter({ hasText: '慢保存修改题目' })).toBeVisible();
  await checkWidth(page, width);
};
