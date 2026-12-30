import { expect, type Page } from '@playwright/test';
import { sheet } from './steps';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

const holdNextDecode = async (page: Page) => {
  await page.evaluate(`(() => {
    const orig = HTMLImageElement.prototype.decode;
    let release;
    const gate = new Promise((r) => { release = r; });
    window.__releaseDecode = () => {
      HTMLImageElement.prototype.decode = orig;
      release();
    };
    HTMLImageElement.prototype.decode = function () {
      const p = orig.call(this);
      return gate.then(() => p);
    };
  })()`);
  return () => page.evaluate('window.__releaseDecode && window.__releaseDecode()');
};

const assertLockedAcrossTab = async (page: Page, form: ReturnType<Page['getByRole']>, saveLabel: string) => {
  await expect(form.getByText('正在读取图片…')).toBeVisible();
  await expect(form.getByLabel('题目')).toBeDisabled();
  await expect(form.getByRole('button', { name: saveLabel, exact: true })).toBeDisabled();
  await page.getByRole('tab', { name: '知识库' }).click();
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(form.getByText('正在读取图片…')).toBeVisible();
  await expect(form.getByLabel('题目')).toBeDisabled();
  await expect(form.getByRole('button', { name: saveLabel, exact: true })).toBeDisabled();
};

const checkSlowAddPhoto = async (page: Page, question: string) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill(question);
  await form.getByLabel('孩子的答案').fill('1');
  await form.getByLabel('正确答案').fill('2');
  const release = await holdNextDecode(page);
  try {
    await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
    await assertLockedAcrossTab(page, form, '保存');
  } finally { await release(); }
  await expect(form.getByText('正在读取图片…')).toBeHidden();
  await expect(form.getByAltText('配图预览')).toBeVisible();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form).toBeHidden();
  const row = page.locator('.mist').filter({ hasText: question });
  await expect(row).toBeVisible();
  await expect(row.getByRole('button', { name: `放大作业照片：${question}` })).toBeVisible();
};

const checkSlowEditPhoto = async (page: Page, question: string) => {
  await page.locator('.mist').filter({ hasText: question }).getByRole('button', { name: '编辑', exact: true }).click();
  const form = page.getByRole('form', { name: '编辑答题记录' });
  const release = await holdNextDecode(page);
  try {
    await form.locator('input[type=file]').setInputFiles(sheet('sheet-2.png'));
    await assertLockedAcrossTab(page, form, '保存修改');
  } finally { await release(); }
  await expect(form.getByText('正在读取图片…')).toBeHidden();
  await expect(form.getByRole('button', { name: '保存修改', exact: true })).toBeEnabled();
  await form.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(form).toBeHidden();
};

export const slowPhotoReadLock = async (page: Page, width: number) => {
  const question = `慢读图片-${width} 2+3=?`;
  await checkSlowAddPhoto(page, question);
  await checkSlowEditPhoto(page, question);
  await checkWidth(page, width);
};
