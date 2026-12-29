import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { sheet } from './steps';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

const addQ = async (page: Page, q: string, file?: string) => {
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

const testBrokenAndGoodUpload = async (page: Page) => {
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await group.getByRole('checkbox').first().check();
  await page.getByLabel('其他出题要求').fill('切换 tab 和加题都要保留');
  await group.getByLabel('从相册选参考图片').setInputFiles([
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not-an-image') },
    { name: 'sheet-2.png', mimeType: 'image/png', buffer: readFileSync(sheet('sheet-2.png')) },
  ]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await expect(group.getByRole('alert')).toContainText('有 1 张打不开，没有加入。');
};

const testKeepAcrossAddAndTab = async (page: Page) => {
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await page.getByRole('checkbox', { name: '选择错题 F158第三题 5+2=?' }).check();
  await expect(page.getByLabel('其他出题要求')).toHaveValue('切换 tab 和加题都要保留');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await page.getByRole('tab', { name: '知识库' }).click();
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(page.getByLabel('其他出题要求')).toHaveValue('切换 tab 和加题都要保留');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
};

const deleteFirstAndSubmit = async (page: Page, url: string) => {
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=20`)).json()) as { rows: { id: string; question: string }[] }).rows;
  const first = rows.find((r) => r.question === 'F158共享一 2+3=?');
  if (!first) throw new Error('missing first shared row');
  await page.request.post(`${url}/api/attempts/delete`, { data: { ids: [first.id] } });
  const reqPromise = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  const resPromise = page.waitForResponse((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  expect(((await reqPromise).postDataJSON() as { photos: Array<{ file?: string }> }).photos.filter((p) => p.file)).toHaveLength(1);
  expect((await resPromise).status()).toBe(200);
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
};

export const sharedUploadMsgAndDraftKeep = async (page: Page, url: string, width: number) => {
  await page.goto(`${url}/parent/dashboard`);
  await addQ(page, 'F158共享一 2+3=?', 'sheet-1.png');
  await addQ(page, 'F158共享二 4+1=?', 'sheet-1.png');
  await addQ(page, 'F158第三题 5+2=?');
  await page.getByRole('checkbox', { name: '选择错题 F158共享一 2+3=?' }).check();
  await page.getByRole('checkbox', { name: '选择错题 F158共享二 4+1=?' }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  await testBrokenAndGoodUpload(page);
  await testKeepAcrossAddAndTab(page);
  await deleteFirstAndSubmit(page, url);
  await checkWidth(page, width);
};

const deleteByQuestion = async (page: Page, url: string, question: string) => {
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=30`)).json()) as { rows: { id: string; question: string }[] }).rows;
  const hit = rows.find((r) => r.question === question);
  if (!hit) throw new Error(`missing row ${question}`);
  await page.request.post(`${url}/api/attempts/delete`, { data: { ids: [hit.id] } });
};

const checkSkillLeavesDraft = async (page: Page) => {
  await page.getByRole('tab', { name: '练一练', exact: true }).click();
  const skillBtn = page.locator('.skillpick .skills button').first();
  if (!(await skillBtn.isVisible())) await page.locator('.skillpick summary').click();
  await skillBtn.click();
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
  await page.getByRole('tab', { name: '家长', exact: true }).click();
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await expect(page.getByLabel('其他出题要求')).toHaveValue('草稿不能被练一练清掉');
  await expect(group.getByRole('checkbox')).toHaveCount(2);
  await expect(group.getByRole('checkbox').nth(0)).toBeChecked();
  await expect(group.getByRole('checkbox').nth(1)).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
};

const checkDeletedLeavesSelection = async (page: Page, url: string) => {
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await page.getByRole('tab', { name: '知识库' }).click();
  await deleteByQuestion(page, url, 'S13共享甲 1+2=?');
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(page.locator('.worksheet-options ul')).not.toContainText('S13共享甲');
  await expect(page.locator('.worksheet-options ul')).toContainText('S13共享乙');
  await expect(group.getByRole('checkbox')).toHaveCount(2);
  await expect(group.getByRole('checkbox').nth(0)).toBeChecked();

  await page.getByRole('tab', { name: '知识库' }).click();
  await deleteByQuestion(page, url, 'S13独图丙 3+4=?');
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(page.locator('.worksheet-options ul')).not.toContainText('S13独图丙');
  await expect(group.getByRole('checkbox')).toHaveCount(1);
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await expect(page.getByLabel('其他出题要求')).toHaveValue('草稿不能被练一练清掉');
};

export const draftKeptAfterSkillAndPrunesDeleted = async (page: Page, url: string, width: number) => {
  await page.goto(`${url}/parent/dashboard`);
  await addQ(page, 'S13共享甲 1+2=?', 'sheet-1.png');
  await addQ(page, 'S13共享乙 2+2=?', 'sheet-1.png');
  await addQ(page, 'S13独图丙 3+4=?', 'sheet-2.png');
  await page.getByRole('checkbox', { name: '选择错题 S13共享甲 1+2=?' }).check();
  await page.getByRole('checkbox', { name: '选择错题 S13共享乙 2+2=?' }).check();
  await page.getByRole('checkbox', { name: '选择错题 S13独图丙 3+4=?' }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await group.getByRole('checkbox').nth(0).check();
  await group.getByRole('checkbox').nth(1).check();
  await group.getByLabel('从相册选参考图片').setInputFiles([sheet('sheet-3.png')]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await page.getByLabel('其他出题要求').fill('草稿不能被练一练清掉');
  await checkSkillLeavesDraft(page);
  await checkDeletedLeavesSelection(page, url);
  await checkWidth(page, width);
};
