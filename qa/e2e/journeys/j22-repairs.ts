import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { sheet } from './steps';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

export const sharedUploadMsgAndDraftKeep = async (page: Page, url: string, width: number) => {
  await page.goto(`${url}/parent/dashboard`);
  const addQ = async (q: string, file?: string) => {
    await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
    const form = page.getByRole('form', { name: '添加题目' });
    await form.getByLabel('题目').fill(q);
    await form.getByLabel('孩子的答案').fill('1');
    await form.getByLabel('正确答案').fill('2');
    if (file) {
      await form.locator('input[type=file]').setInputFiles(sheet(file));
      await expect(form.getByAltText('配图预览')).toBeVisible();
    }
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await expect(form).toBeHidden();
  };
  await addQ('F158共享一 2+3=?', 'sheet-1.png');
  await addQ('F158共享二 4+1=?', 'sheet-1.png');
  await addQ('F158第三题 5+2=?');
  await page.getByRole('checkbox', { name: '选择错题 F158共享一 2+3=?' }).check();
  await page.getByRole('checkbox', { name: '选择错题 F158共享二 4+1=?' }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await group.getByRole('checkbox').first().check();
  await page.getByLabel('其他出题要求').fill('切换 tab 和加题都要保留');
  // F158.2: broken file alongside a good file keeps the good one and reports count.
  await group.getByLabel('从相册选参考图片').setInputFiles([
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not-an-image') },
    { name: 'sheet-2.png', mimeType: 'image/png', buffer: readFileSync(sheet('sheet-2.png')) },
  ]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await expect(group.getByRole('alert')).toContainText('有 1 张打不开，没有加入。');
  // F158.3: ticking another question and switching tab keep ticks, uploads, and typed text.
  await page.getByRole('checkbox', { name: '选择错题 F158第三题 5+2=?' }).check();
  await expect(page.getByLabel('其他出题要求')).toHaveValue('切换 tab 和加题都要保留');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await page.getByRole('link', { name: '知识库', exact: true }).click();
  await page.getByRole('link', { name: '学习情况', exact: true }).click();
  await expect(page.getByLabel('其他出题要求')).toHaveValue('切换 tab 和加题都要保留');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  // F158.1: deleting the first of two questions sharing the page still succeeds!
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=20`)).json()) as { rows: { id: string; question: string }[] }).rows;
  const first = rows.find((r) => r.question === 'F158共享一 2+3=?');
  if (!first) throw new Error('missing first shared row');
  await page.request.post(`${url}/api/attempts/delete`, { data: { ids: [first.id] } });
  const reqPromise = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  const resPromise = page.waitForResponse((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  const payload = (await reqPromise).postDataJSON() as { photos: Array<{ file?: string; image?: string }> };
  expect(payload.photos.filter((p) => p.file)).toHaveLength(1);
  expect((await resPromise).status()).toBe(200);
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
  await checkWidth(page, width);
};
