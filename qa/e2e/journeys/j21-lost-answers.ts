import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { sheet } from './steps';

const abortAfterForward = async (page: Page, pattern: string, method: 'PATCH' | 'PUT') => {
  let capturedUrl = '';
  let done = false;
  const handler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    if (done || route.request().method() !== method) { await route.continue(); return; }
    done = true;
    capturedUrl = route.request().url();
    const data = route.request().postData() ?? '{}';
    const headers = { 'content-type': 'application/json' };
    if (method === 'PATCH') await page.request.patch(capturedUrl, { headers, data });
    else await page.request.put(capturedUrl, { headers, data });
    await route.abort('failed');
  };
  await page.route(pattern, handler);
  return { url: () => capturedUrl, stop: () => page.unroute(pattern, handler) };
};

const checkEditLostPatchSave = async (page: Page, origin: string, id: string, question: string) => {
  await page.locator('.mist').filter({ hasText: question }).getByRole('button', { name: '编辑', exact: true }).click();
  const form = page.getByRole('form', { name: '编辑答题记录' });
  const trap = await abortAfterForward(page, `**/api/attempts/${id}`, 'PATCH');
  await form.getByRole('button', { name: '只是收藏', exact: true }).click();
  await form.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('连不上，请再试一次。');
  await trap.stop();
  expect((await (await page.request.get(`${origin}/api/attempts/${id}`)).json())).toMatchObject({ added: 'saved', student: '' });
  await form.getByRole('button', { name: '错题', exact: true }).click();
  await form.getByLabel('孩子的答案').fill('4');
  await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
  await expect(form.getByAltText('配图预览')).toBeVisible();
  await form.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(form).toBeHidden();
  const saved = await (await page.request.get(`${origin}/api/attempts/${id}`)).json();
  expect(saved).toMatchObject({ added: 'wrong', student: '4' });
  expect(saved.photo?.url).toBeTruthy();
};

const checkEditLostPatchCancel = async (page: Page, origin: string, id: string, question: string) => {
  await page.locator('.mist').filter({ hasText: question }).getByRole('button', { name: '编辑', exact: true }).click();
  const form = page.getByRole('form', { name: '编辑答题记录' });
  const trap = await abortAfterForward(page, `**/api/attempts/${id}`, 'PATCH');
  await form.getByRole('button', { name: '只是收藏', exact: true }).click();
  await form.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('连不上，请再试一次。');
  await trap.stop();
  await form.getByRole('button', { name: '错题', exact: true }).click();
  await form.getByLabel('孩子的答案').fill('4');
  await page.getByRole('tab', { name: '知识库' }).click();
  await page.getByRole('tab', { name: '学习情况' }).click();
  await form.getByRole('button', { name: '取消编辑', exact: true }).click();
  await expect(form.getByText('不保存就关闭吗？')).toBeVisible();
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click();
  await expect(form).toBeHidden();
  expect((await (await page.request.get(`${origin}/api/attempts/${id}`)).json())).toMatchObject({ added: 'saved', student: '' });
  await expect(page.locator('.mist').filter({ hasText: question })).toHaveCount(0);
};

const checkAddLostPutRemove = async (page: Page, origin: string) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  const putTrap = await abortAfterForward(page, '**/api/attempts/*/photo', 'PUT');
  await form.getByLabel('题目').fill('丢图删除测试题');
  await form.getByLabel('孩子的答案').fill('1');
  await form.getByLabel('正确答案').fill('2');
  await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
  await expect(form.getByAltText('配图预览')).toBeVisible();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('图片没保存，请重试。');
  await putTrap.stop();
  const id = putTrap.url().match(/\/api\/attempts\/([^/]+)\/photo$/)?.[1] ?? '';
  expect(id).toBeTruthy();
  expect((await (await page.request.get(`${origin}/api/attempts/${id}`)).json()).photo?.url).toBeTruthy();
  await deleteThenConfirm(page, origin, form, id);
};

const deleteThenConfirm = async (page: Page, origin: string, form: ReturnType<Page['getByRole']>, id: string) => {
  let failOnce = true;
  const delRoute = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    if (failOnce && route.request().method() === 'DELETE') {
      failOnce = false;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'boom' }) });
    } else await route.continue();
  };
  await page.route(`**/api/attempts/${id}/photo`, delRoute);
  await form.getByRole('button', { name: '移除图片', exact: true }).click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('图片没保存，请重试。');
  expect((await (await page.request.get(`${origin}/api/attempts/${id}`)).json()).photo?.url).toBeTruthy();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form).toBeHidden();
  await page.unroute(`**/api/attempts/${id}/photo`, delRoute);
  expect((await (await page.request.get(`${origin}/api/attempts/${id}`)).json()).photo).toBeUndefined();
};

export const lostEditAndAddPhoto = async (page: Page, width?: number) => {
  const origin = new URL(page.url()).origin;
  const id = randomUUID();
  const question = '2 + 3 = 丢答复测试';
  await page.request.post(`${origin}/api/attempts/added`, {
    data: { id, kind: 'wrong', subject: 'math', day: '2026-12-20', question, student: '4', correct: '5', err: 'careless', topics: [] },
  });
  await page.reload();
  await checkEditLostPatchSave(page, origin, id, question);
  await checkEditLostPatchCancel(page, origin, id, question);
  await checkAddLostPutRemove(page, origin);
  if (width) expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};
