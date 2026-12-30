import { expect, type Page } from '@playwright/test';
import { sheet } from './steps';

const checkWidth = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

const addWithPhoto = async (page: Page, q: string) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill(q);
  await form.getByLabel('孩子的答案').fill('1');
  await form.getByLabel('正确答案').fill('2');
  await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
  await expect(form.getByAltText('配图预览')).toBeVisible();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form).toBeHidden();
};

const prepareRestoredPanel = async (page: Page, q: string) => {
  await page.getByRole('checkbox', { name: `选择错题 ${q}` }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  await page.getByLabel('难度').selectOption('challenge');
  await page.getByLabel('其他出题要求').fill('编辑后不能报错删题');
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await group.getByRole('checkbox').first().check();
  await group.getByLabel('从相册选参考图片').setInputFiles([sheet('sheet-2.png')]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await page.getByRole('tab', { name: '知识库' }).click();
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(page.getByLabel('其他出题要求')).toHaveValue('编辑后不能报错删题');
};

const editAndAssertNoFalseDelete = async (page: Page, q: string, edited: string) => {
  await page.locator('.mist').filter({ hasText: q }).getByRole('button', { name: '编辑', exact: true }).click();
  const form = page.getByRole('form', { name: '编辑答题记录' });
  await form.getByLabel('题目').fill(edited);
  await form.getByRole('button', { name: '保存修改' }).click();
  await expect(form).toBeHidden();
  await expect(page.locator('.dash')).toContainText('已保存修改');
  await expect(page.locator('.worksheet-options')).toBeHidden();
  await expect(page.locator('body')).not.toContainText('选中的题目已被删除');
};

const patchFromAnotherDevice = async (page: Page, url: string, question: string, next: { question: string; student: string; correct: string; skill: string }) => {
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=30`)).json()) as { rows: Array<{ id: string; question: string; day: string; subject: string; err: string; added?: string }> }).rows;
  const hit = rows.find((r) => r.question === question);
  if (!hit) throw new Error(`missing row ${question}`);
  const res = await page.request.patch(`${url}/api/attempts/${hit.id}`, {
    data: { subject: hit.subject, day: hit.day, skill: next.skill, question: next.question, student: next.student, correct: next.correct, right: false, err: hit.err, ...(hit.added ? { kind: hit.added } : {}) },
  });
  expect(res.status()).toBe(200);
};

const verifyFreshPracticeRequest = async (page: Page, url: string, edited: string, width: number) => {
  const remote = { question: `F158他端新题-${width} 7+8=?`, student: '14', correct: '15', skill: '进位加法新技能' };
  await page.getByRole('tab', { name: '知识库' }).click();
  await patchFromAnotherDevice(page, url, edited, remote);
  await page.getByRole('tab', { name: '学习情况' }).click();
  await expect(page.locator('.worksheet-options ul')).toContainText(remote.question);
  await expect(page.locator('body')).not.toContainText('选中的题目已被删除');
  const reqPromise = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  const body = (await reqPromise).postDataJSON() as { skill: string; mistakes: Array<{ question: string; student: string; correct: string }> };
  expect(body.skill).toBe(remote.skill);
  expect(body.mistakes[0]).toMatchObject({ question: remote.question, student: remote.student, correct: remote.correct });
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
};

export const editAfterRestoreKeepsDraft = async (page: Page, url: string, width: number) => {
  const q = `F158编辑原题-${width} 5+2=?`, edited = `F158编辑已修改-${width} 5+2=?`;
  await page.goto(`${url}/parent/dashboard`);
  await addWithPhoto(page, q);
  await prepareRestoredPanel(page, q);
  await editAndAssertNoFalseDelete(page, q, edited);
  await page.getByRole('checkbox', { name: `选择错题 ${edited}` }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await expect(page.locator('.worksheet-options ul')).toContainText(edited);
  await expect(page.getByLabel('难度')).toHaveValue('challenge');
  await expect(page.getByLabel('其他出题要求')).toHaveValue('编辑后不能报错删题');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  await expect(page.locator('body')).not.toContainText('选中的题目已被删除');
  await verifyFreshPracticeRequest(page, url, edited, width);
  await checkWidth(page, width);
};

const openSkillPicker = async (page: Page) => {
  const details = page.locator('details.skillpick');
  await expect(details).toBeVisible();
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
  return page.locator('.skillpick .skills button');
};

const routeHoldFirst = async (page: Page) => {
  let held = false;
  let release: () => void = () => undefined;
  let markHeld: () => void = () => undefined;
  const firstHeld = new Promise<void>((r) => { markHeld = r; });
  const released = new Promise<void>((r) => { release = r; });
  await page.route('**/api/practice', async (route) => {
    if (!held) {
      held = true;
      const res = await route.fetch();
      markHeld();
      await released;
      await route.fulfill({ response: res });
      return;
    }
    await route.continue();
  });
  return { firstHeld, release };
};

const verifyNewerWins = async (page: Page, skill2: string, release: () => void) => {
  await page.getByRole('tab', { name: '家长', exact: true }).click();
  await page.getByRole('tab', { name: '练一练', exact: true }).click();
  await (await openSkillPicker(page)).nth(1).click();
  await expect(page.locator('.practice h2')).toContainText(skill2);
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
  release();
  await page.waitForTimeout(300);
  await expect(page.locator('.practice h2')).toContainText(skill2);
  await expect(page.locator('.practice .status')).toBeHidden();
};

export const slowWorksheetReplacedByNewer = async (page: Page, url: string, width: number) => {
  await page.goto(`${url}/practice`);
  const gate = await routeHoldFirst(page);
  try {
    const btns = await openSkillPicker(page);
    const skill2 = (await btns.nth(1).textContent())!.trim();
    await btns.nth(0).click();
    await gate.firstHeld;
    await verifyNewerWins(page, skill2, gate.release);
    const remakeReq = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
    await page.getByRole('button', { name: '再来一组', exact: true }).click();
    expect(((await remakeReq).postDataJSON() as { skill: string }).skill).toBe(skill2);
    await checkWidth(page, width);
  } finally { await page.unroute('**/api/practice'); }
};
