import { expect, test, type Page } from '@playwright/test';
import { startFollowupOff } from '../followup-world';
import { deletedAllQuestionsRefusedAndKeepsDraft, draftKeptAfterSkillAndPrunesDeleted, sharedUploadMsgAndDraftKeep } from './j22-repairs';
import { editAfterRestoreKeepsDraft, slowWorksheetReplacedByNewer } from './j22-review3';
import { consoleErrors, sheet, step } from './steps';

const clearAttempts = async (page: Page, url: string) => {
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=100`)).json()) as { rows: { id: string }[] }).rows;
  if (rows.length) await page.request.post(`${url}/api/attempts/delete`, { data: { ids: rows.map((r) => r.id) } });
};

const checkWidth = async (page: Page, width: number) => { expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width); };
const seedSharedViaUi = async (page: Page, url: string, q1: string, q2: string) => {
  await page.goto(`${url}/parent/dashboard`);
  const add = async (q: string) => {
    await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
    const form = page.getByRole('form', { name: '添加题目' });
    await form.getByLabel('题目').fill(q); await form.getByLabel('孩子的答案').fill('1'); await form.getByLabel('正确答案').fill('2');
    await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
    await expect(form.getByAltText('配图预览')).toBeVisible();
    await form.getByRole('button', { name: '保存', exact: true }).click(); await expect(form).toBeHidden();
  };
  await add(q1); await add(q2);
};

const openPanelWithTwo = async (page: Page, q1: string, q2: string) => {
  await page.getByRole('checkbox', { name: `选择错题 ${q1}` }).check();
  await page.getByRole('checkbox', { name: `选择错题 ${q2}` }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
};

const traceForSet = async (page: Page, url: string, setId: string) => {
  const calls = (await (await page.request.get(`${url}/api/usage/calls?purpose=practice&size=50`)).json()) as {
    rows: Array<{ id: number; model: string; purpose: string; ref: string; imageCount: number }>;
  };
  const top = calls.rows.find((r) => r.ref === setId);
  if (!top) throw new Error(`no usage row for setId ${setId}`);
  const detail = (await (await page.request.get(`${url}/api/trace/${top.id}`)).json()) as {
    model: string; purpose: string; prompt: string; images: string[];
  };
  return { top, detail };
};

const selectSharedAndUploadTwo = async (page: Page, width: number) => {
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await expect(group.getByRole('checkbox')).toHaveCount(1);
  await expect(group.getByRole('checkbox').first()).not.toBeChecked();
  await group.getByRole('checkbox').first().check();
  await group.getByLabel('从相册选参考图片').setInputFiles([sheet('sheet-2.png'), sheet('sheet-3.png')]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(2);
  await expect(group).toContainText('会用看图的模型（');
  await checkWidth(page, width);
};

const spyHistoryState = async (page: Page) => {
  await page.evaluate(`(() => {
    const captured = [];
    window.__navStates = captured;
    for (const name of ['pushState', 'replaceState']) {
      const orig = window.history[name].bind(window.history);
      window.history[name] = (state, ...rest) => { captured.push(state); return orig(state, ...rest); };
    }
  })()`);
};

const verifyPhotoRequestAndTrace = async (page: Page, url: string, width: number) => {
  await spyHistoryState(page);
  const reqPromise = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  const resPromise = page.waitForResponse((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  const payload = (await reqPromise).postDataJSON() as { photos: Array<{ attempt?: string; file?: string; image?: string }> };
  const setId = ((await (await resPromise).json()) as { setId: string }).setId;
  expect([payload.photos.length, payload.photos.filter((p) => p.file).length, payload.photos.filter((p) => p.image).length]).toEqual([3, 1, 2]);
  const navJson = await page.evaluate('JSON.stringify(window.__navStates ?? [])');
  expect(navJson).not.toContain('data:image');
  expect(navJson).not.toMatch(/[A-Za-z0-9+/]{120,}={0,2}/);
  expect(await page.evaluate('JSON.stringify(window.history.state)')).not.toContain('data:image');
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
  const { top, detail } = await traceForSet(page, url, setId);
  expect([top.model, top.purpose, detail.images.length]).toEqual(['fake-qwen', 'practice', 3]);
  expect(detail.prompt).toContain('whole worksheet page');
  await checkWidth(page, width);
};

const pickSharedAndUploadTwo = async (page: Page, url: string, q1: string, q2: string, width: number) => {
  await seedSharedViaUi(page, url, q1, q2);
  await openPanelWithTwo(page, q1, q2);
  await selectSharedAndUploadTwo(page, width);
  await verifyPhotoRequestAndTrace(page, url, width);
};

const assertRefusalKept = async (page: Page, group: ReturnType<Page['getByRole']>) => {
  await expect(page.getByRole('alert')).toContainText(/不属于选中的题目|删除或找不到/);
  await page.getByRole('button', { name: '返回修改', exact: true }).click();
  await expect(page.getByLabel('难度')).toHaveValue('challenge');
  await expect(page.getByLabel('其他出题要求')).toHaveValue('保留这些要求');
  await expect(group.getByRole('checkbox').first()).toBeChecked();
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
};

const refusedKeepsChoices = async (page: Page, url: string, q1: string, q2: string, width: number) => {
  await page.goto(`${url}/parent/dashboard`);
  await openPanelWithTwo(page, q1, q2);
  await page.getByLabel('难度').selectOption('challenge');
  await page.getByLabel('其他出题要求').fill('保留这些要求');
  const group = page.getByRole('group', { name: '参考图片（可选，最多 6 张）' });
  await group.getByRole('checkbox').first().check();
  await group.getByLabel('从相册选参考图片').setInputFiles([sheet('sheet-2.png')]);
  await expect(group.getByRole('button', { name: /移除上传图片/ })).toHaveCount(1);
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=10`)).json()) as { rows: { id: string; question: string }[] }).rows;
  for (const r of rows.filter((x) => x.question === q1 || x.question === q2)) {
    await page.request.delete(`${url}/api/attempts/${r.id}/photo`);
  }
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  await assertRefusalKept(page, group);
  await checkWidth(page, width);
};

const addNoPhotoQuestion = async (page: Page, url: string, label: string) => {
  await page.goto(`${url}/parent/dashboard`);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill(label);
  await form.getByLabel('孩子的答案').fill('1');
  await form.getByLabel('正确答案').fill('2');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form).toBeHidden();
};

const withoutPhotosUsesPracticeModel = async (page: Page, url: string, q2: string, width: number) => {
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await addNoPhotoQuestion(page, url, `${q2} 无图`);
  await page.getByRole('checkbox', { name: `选择错题 ${q2} 无图` }).check();
  await page.getByRole('button', { name: '用选中的错题出练习' }).click();
  const reqPromise = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  const resPromise = page.waitForResponse((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '生成练习单', exact: true }).click();
  expect(((await reqPromise).postDataJSON() as Record<string, unknown>).photos).toBeUndefined();
  const setId = ((await (await resPromise).json()) as { setId: string }).setId;
  await expect(page.getByRole('button', { name: '打印练习卷' })).toBeVisible();
  const { top, detail } = await traceForSet(page, url, setId);
  expect([top.model, detail.images]).toEqual(['fake-deepseek', []]);
  expect(detail.prompt).not.toContain('whole worksheet page');
  const remakeReq = page.waitForRequest((r) => r.url().endsWith('/api/practice'));
  await page.getByRole('button', { name: '再来一组', exact: true }).click();
  expect(((await remakeReq).postDataJSON() as Record<string, unknown>).photos).toBeUndefined();
  await checkWidth(page, width);
};

type ExpectedErr = string | ReturnType<typeof expect.stringMatching>;
const makeErrorLog = (page: Page) => {
  const errors = consoleErrors(page);
  let expected: ExpectedErr[] = [];
  const check = async (run: () => Promise<void>, stepExpected: ExpectedErr[]) => {
    const from = errors.length; expected = [...expected, ...stepExpected];
    await run(); expect(errors.slice(from)).toEqual(stepExpected);
  };
  return { check, verifyAll: () => expect(errors).toEqual(expected) };
};
const ERR_PRACTICE_400: ExpectedErr[] = ['HTTP 400 /api/practice', expect.stringMatching(/^console: Failed to load resource:.*400/)];

const runAt = async (page: Page, width: number, run: (url: string, log: ReturnType<typeof makeErrorLog>) => Promise<void>) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 844 });
    const log = makeErrorLog(page);
    await clearAttempts(page, world.url);
    await run(world.url, log);
    log.verifyAll();
  } finally { await world.close(); }
};

test('J22 worksheet photos at 1280px', ({ page }, info) => runAt(page, 1280, async (url, log) => {
  const [q1, q2] = ['J22第一题 5+3=?', 'J22第二题 6+4=?'];
  await log.check(() => step(page, info, 1, 'shared-tick-upload-two-1280', () => pickSharedAndUploadTwo(page, url, q1, q2, 1280)), []);
  await log.check(() => step(page, info, 2, 'refused-keeps-choices-1280', () => refusedKeepsChoices(page, url, q1, q2, 1280)), ERR_PRACTICE_400);
  await log.check(() => step(page, info, 3, 'without-photos-1280', () => withoutPhotosUsesPracticeModel(page, url, q2, 1280)), []);
  await log.check(() => step(page, info, 4, 'shared-upload-msg-and-draft-keep-1280', () => sharedUploadMsgAndDraftKeep(page, url, 1280)), []);
  await log.check(() => step(page, info, 5, 'draft-kept-after-skill-and-prunes-deleted-1280', () => draftKeptAfterSkillAndPrunesDeleted(page, url, 1280)), []);
  await log.check(() => step(page, info, 6, 'deleted-questions-keeps-draft-1280', () => deletedAllQuestionsRefusedAndKeepsDraft(page, url, 1280)), ERR_PRACTICE_400);
  await log.check(() => step(page, info, 7, 'edit-after-restore-keeps-draft-1280', () => editAfterRestoreKeepsDraft(page, url, 1280)), []);
  await log.check(() => step(page, info, 8, 'slow-worksheet-replaced-by-newer-1280', () => slowWorksheetReplacedByNewer(page, url, 1280)), []);
}));

test('J22 worksheet photos at 390px', ({ page }, info) => runAt(page, 390, async (url, log) => {
  const [q1, q2] = ['J22手机第一题 5+3=?', 'J22手机第二题 6+4=?'];
  await log.check(() => step(page, info, 1, 'shared-tick-upload-two-390', () => pickSharedAndUploadTwo(page, url, q1, q2, 390)), []);
  await log.check(() => step(page, info, 2, 'refused-keeps-choices-390', () => refusedKeepsChoices(page, url, q1, q2, 390)), ERR_PRACTICE_400);
  await log.check(() => step(page, info, 3, 'without-photos-390', () => withoutPhotosUsesPracticeModel(page, url, q2, 390)), []);
  await log.check(() => step(page, info, 4, 'shared-upload-msg-and-draft-keep-390', () => sharedUploadMsgAndDraftKeep(page, url, 390)), []);
  await log.check(() => step(page, info, 5, 'draft-kept-after-skill-and-prunes-deleted-390', () => draftKeptAfterSkillAndPrunesDeleted(page, url, 390)), []);
  await log.check(() => step(page, info, 6, 'deleted-questions-keeps-draft-390', () => deletedAllQuestionsRefusedAndKeepsDraft(page, url, 390)), ERR_PRACTICE_400);
  await log.check(() => step(page, info, 7, 'edit-after-restore-keeps-draft-390', () => editAfterRestoreKeepsDraft(page, url, 390)), []);
  await log.check(() => step(page, info, 8, 'slow-worksheet-replaced-by-newer-390', () => slowWorksheetReplacedByNewer(page, url, 390)), []);
}));
