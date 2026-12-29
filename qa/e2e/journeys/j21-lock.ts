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

const holdCancelCheck = async (page: Page, addForm: ReturnType<Page['getByRole']>) => {
  const release = await holdNext(page, '**/api/attempts/*', 'GET');
  try {
    await addForm.getByRole('button', { name: '取消', exact: true }).click();
    await addForm.getByRole('button', { name: '不保存关闭', exact: true }).click();
    await expect(addForm.getByLabel('题目')).toBeDisabled();
    await page.getByRole('tab', { name: '知识库' }).click();
    await page.getByRole('tab', { name: '学习情况' }).click();
    await expect(addForm.getByLabel('题目')).toBeDisabled();
    await expect(addForm.getByRole('button', { name: '取消', exact: true })).toBeDisabled();
  } finally { release(); }
};

const checkSlowCancelLock = async (page: Page) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const addForm = page.getByRole('form', { name: '添加题目' });
  await addForm.getByLabel('题目').fill('取消检查锁定题目');
  await page.route('**/api/attempts/added', (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status: 502, contentType: 'application/json', body: '{}' }) : r.continue()), { times: 1 });
  await addForm.getByRole('button', { name: '保存', exact: true }).click();
  await expect(addForm.getByRole('alert').first()).toContainText('HTTP 502');
  await holdCancelCheck(page, addForm);
  await expect(addForm).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('这道题没有保存。');
  await page.unroute('**/api/attempts/*');
};

const checkEditStatusCleared = async (page: Page) => {
  await expect(page.getByRole('status')).toHaveText('已保存修改');
  await page.locator('.mist').filter({ hasText: '慢保存修改题目' }).getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('');
  await page.getByRole('button', { name: '取消编辑', exact: true }).click();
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
  await checkEditStatusCleared(page);
  await checkSlowCancelLock(page);
  await checkWidth(page, width);
};
