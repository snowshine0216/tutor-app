import { expect, test, type Page } from '@playwright/test';
import { startFollowupOff } from '../followup-world';
import { keepUnloadAndSavingLock } from './j21-lock';
import { lostEditAndAddPhoto } from './j21-lost-answers';
import { slowPhotoReadLock } from './j21-reading';
import { enterTopicPageAndFocus, keepDraftAndConfirmSwitch, lostAnswerAndDoubleTap, seedManyTopics } from './j21-repairs';
import { consoleErrors, sheet, step } from './steps';

const clearAttempts = async (page: Page, url: string) => {
  const rows = ((await (await page.request.get(`${url}/api/attempts?size=100`)).json()) as { rows: { id: string }[] }).rows;
  if (rows.length) await page.request.post(`${url}/api/attempts/delete`, { data: { ids: rows.map((r) => r.id) } });
};

const seedTopics = async (page: Page, url: string) => {
  const make = (topic: string) => page.request.post(`${url}/api/knowledge`, { data: { subject: 'math', state: 'review', topic, note: '', learnedOn: '2026-12-20' } });
  await make('凑十法'); await make('看图列式');
};

const readKpis = (page: Page) => page.locator('.kpi b').allInnerTexts();
const checkWidth = async (page: Page, width: number) => expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);

const fillWrongForm = async (page: Page) => {
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('8 + 5 ='); await form.getByLabel('孩子的答案').fill('12'); await form.getByLabel('正确答案').fill('13'); await form.getByLabel('错误类型').fill('careless');
  const topics = form.getByRole('group', { name: '知识点' });
  await topics.getByRole('button', { name: '选择', exact: true }).first().click(); await topics.getByRole('button', { name: '选择', exact: true }).first().click();
  await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
  await expect(form.getByAltText('配图预览')).toBeVisible();
  await form.getByRole('button', { name: '保存', exact: true }).click(); await expect(form).toBeHidden();
};

const addWrongWithPhotoAndTopics = async (page: Page, width: number) => {
  await expect(page.getByText('没有符合条件的记录。')).toBeVisible();
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  await fillWrongForm(page); await page.reload();
  const row = page.locator('.mist').filter({ hasText: '8 + 5 =' });
  await expect(row).toBeVisible(); await expect(row.getByText('自己添加', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: '放大作业照片：8 + 5 =' })).toBeVisible();
  const pick = page.getByRole('group', { name: '筛选' }).getByRole('combobox', { name: '知识点', exact: true });
  await expect(pick.locator('option')).toHaveCount(2); await pick.selectOption({ index: 1 }); await expect(row).toBeVisible(); await pick.selectOption('');
  await checkWidth(page, width);
};

const verifySavedRow = async (page: Page, before: string[], width: number) => {
  await page.getByRole('button', { name: '看看这道题', exact: true }).click();
  const row = page.locator('.mist').filter({ hasText: '6 + 7 =' });
  await expect(row).toBeVisible(); await expect(row.getByText('自己添加', { exact: true })).toBeVisible(); await expect(row.getByText('收藏', { exact: true })).toBeVisible();
  await expect(row).not.toContainText('✓'); await expect(row).not.toContainText('✗');
  expect(await readKpis(page)).toEqual(before); await checkWidth(page, width);
};

const addSavedKeepsKpis = async (page: Page, width: number) => {
  const before = await readKpis(page);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByRole('button', { name: '只是收藏', exact: true }).click(); await expect(form.getByLabel('孩子的答案')).toHaveCount(0);
  await form.getByLabel('题目').fill('6 + 7 ='); await form.getByLabel('正确答案').fill('13'); await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已添加。现在的筛选里看不到它。')).toBeVisible();
  expect(await readKpis(page)).toEqual(before); await verifySavedRow(page, before, width);
};

const calculatorRefusesAndDirtyConfirm = async (page: Page) => {
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('3+5='); await form.getByLabel('孩子的答案').fill('9'); await form.getByLabel('正确答案').fill('9');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert').first()).toContainText('计算器');
  await form.getByRole('button', { name: '取消', exact: true }).click(); await expect(form.getByText('不保存就关闭吗？')).toBeVisible();
  await form.getByRole('button', { name: '不保存关闭', exact: true }).click(); await expect(form).toBeHidden();
};

const trackPhotoRetry = async (page: Page) => {
  const counts = { posts: 0, puts: 0 };
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/attempts/added')) counts.posts += 1;
    if (r.method() === 'PUT' && /\/api\/attempts\/[^/]+\/photo$/.test(r.url())) counts.puts += 1;
  });
  await page.route('**/api/attempts/*/photo', async (route) => {
    if (route.request().method() === 'PUT' && counts.puts === 1) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'boom' }) });
    else await route.continue();
  });
  return counts;
};

const photoRetrySendsOnlyPhoto = async (page: Page, width: number) => {
  const counts = await trackPhotoRetry(page);
  await page.getByRole('button', { name: '＋ 添加题目', exact: true }).click();
  const form = page.getByRole('form', { name: '添加题目' });
  await form.getByLabel('题目').fill('9 + 4 ='); await form.getByLabel('孩子的答案').fill('12'); await form.getByLabel('正确答案').fill('13');
  await form.locator('input[type=file]').setInputFiles(sheet('sheet-1.png'));
  await form.getByRole('button', { name: '保存', exact: true }).click(); await expect(form).toContainText('图片没保存，请重试。');
  expect(counts).toEqual({ posts: 1, puts: 1 });
  await form.getByRole('button', { name: '保存', exact: true }).click(); await expect(form).toBeHidden();
  expect(counts).toEqual({ posts: 1, puts: 2 });
  await page.unroute('**/api/attempts/*/photo'); await checkWidth(page, width);
};

type ExpectedErr = string | ReturnType<typeof expect.stringMatching>;
const makeErrorLog = (page: Page) => {
  const errors = consoleErrors(page);
  let expected: ExpectedErr[] = [];
  const check = async (run: () => Promise<void>, stepExpected: ExpectedErr[]) => {
    const from = errors.length;
    expected = [...expected, ...stepExpected];
    await run();
    expect(errors.slice(from)).toEqual(stepExpected);
  };
  return { check, verifyAll: () => expect(errors).toEqual(expected) };
};
const ERR_400 = ['HTTP 400 /api/attempts/added', expect.stringMatching(/^console: Failed to load resource:.*400/)];
const ERR_PHOTO_500 = [expect.stringMatching(/^HTTP 500 \/api\/attempts\/[^/]+\/photo$/), expect.stringMatching(/^console: Failed to load resource:.*500/)];
const ERR_LIST_NET = [expect.stringMatching(/^requestfailed: .*\/api\/attempts net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED'];
const FAILED_ADDED = [expect.stringMatching(/^requestfailed: .*\/api\/attempts\/added net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED'];
const FAILED_PATCH = [expect.stringMatching(/^requestfailed: .*\/api\/attempts\/[^/]+ net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED'];
const FAILED_PUT_PHOTO = [expect.stringMatching(/^requestfailed: .*\/api\/attempts\/[^/]+ net::ERR_FAILED$/), 'console: Failed to load resource: net::ERR_FAILED'];
const ERR_LOST = [
  ...FAILED_ADDED, ...FAILED_ADDED,
  'HTTP 502 /api/attempts/added', expect.stringMatching(/^console: Failed to load resource:.*502/),
  expect.stringMatching(/^HTTP 400 \/api\/attempts\/[^/]+$/), expect.stringMatching(/^console: Failed to load resource:.*400/),
  ...FAILED_PATCH, ...FAILED_PATCH, ...FAILED_PUT_PHOTO, ...ERR_PHOTO_500,
];
const ERR_CANCEL_LOCK = ['HTTP 502 /api/attempts/added', expect.stringMatching(/^console: Failed to load resource:.*502/), expect.stringMatching(/^HTTP 404 \/api\/attempts\/[^/]+$/), expect.stringMatching(/^console: Failed to load resource:.*404/)];

const runJourney = async (page: Page, width: number, runSteps: (log: ReturnType<typeof makeErrorLog>) => Promise<void>) => {
  const world = await startFollowupOff();
  try {
    await page.setViewportSize({ width, height: 844 });
    const log = makeErrorLog(page);
    await clearAttempts(page, world.url); await seedTopics(page, world.url);
    await page.goto(`${world.url}/parent/dashboard`);
    await runSteps(log);
    log.verifyAll();
  } finally { await world.close(); }
};

test('J21 add question by hand at 1280px', ({ page }, info) => runJourney(page, 1280, async (log) => {
  await log.check(() => step(page, info, 1, 'add-wrong-photo-topics-1280', () => addWrongWithPhotoAndTopics(page, 1280)), []);
  await log.check(() => step(page, info, 2, 'add-saved-keeps-kpis-1280', () => addSavedKeepsKpis(page, 1280)), []);
  await log.check(() => step(page, info, 3, 'calc-refuses-and-dirty-cancel-1280', () => calculatorRefusesAndDirtyConfirm(page)), ERR_400);
  await log.check(() => step(page, info, 4, 'photo-retry-only-photo-1280', () => photoRetrySendsOnlyPhoto(page, 1280)), ERR_PHOTO_500);
  await seedManyTopics(page, new URL(page.url()).origin); await page.reload();
  await log.check(() => step(page, info, 5, 'enter-topic-page-and-focus-1280', () => enterTopicPageAndFocus(page, 1280)), []);
  await log.check(() => step(page, info, 6, 'keep-draft-and-confirm-switch-1280', () => keepDraftAndConfirmSwitch(page, 1280)), ERR_LIST_NET);
  await log.check(() => step(page, info, 7, 'lost-answer-retry-and-cancel-1280', async () => { await lostAnswerAndDoubleTap(page, 1280); await lostEditAndAddPhoto(page, 1280); }), ERR_LOST);
  await log.check(() => step(page, info, 8, 'keep-unload-and-saving-lock-1280', () => keepUnloadAndSavingLock(page, 1280)), ERR_CANCEL_LOCK);
  await log.check(() => step(page, info, 9, 'slow-photo-read-lock-1280', () => slowPhotoReadLock(page, 1280)), []);
}));

test('J21 add question by hand at 390px', ({ page }, info) => runJourney(page, 390, async (log) => {
  await log.check(() => step(page, info, 1, 'add-wrong-photo-topics-390', () => addWrongWithPhotoAndTopics(page, 390)), []);
  await log.check(() => step(page, info, 2, 'add-saved-keeps-kpis-390', () => addSavedKeepsKpis(page, 390)), []);
  await log.check(() => step(page, info, 3, 'calc-refuses-and-dirty-cancel-390', () => calculatorRefusesAndDirtyConfirm(page)), ERR_400);
  await log.check(() => step(page, info, 4, 'photo-retry-only-photo-390', () => photoRetrySendsOnlyPhoto(page, 390)), ERR_PHOTO_500);
  await seedManyTopics(page, new URL(page.url()).origin); await page.reload();
  await log.check(() => step(page, info, 5, 'enter-topic-page-and-focus-390', () => enterTopicPageAndFocus(page, 390)), []);
  await log.check(() => step(page, info, 6, 'keep-draft-and-confirm-switch-390', () => keepDraftAndConfirmSwitch(page, 390)), ERR_LIST_NET);
  await log.check(() => step(page, info, 7, 'lost-answer-retry-and-cancel-390', async () => { await lostAnswerAndDoubleTap(page, 390); await lostEditAndAddPhoto(page, 390); }), ERR_LOST);
  await log.check(() => step(page, info, 8, 'keep-unload-and-saving-lock-390', () => keepUnloadAndSavingLock(page, 390)), ERR_CANCEL_LOCK);
  await log.check(() => step(page, info, 9, 'slow-photo-read-lock-390', () => slowPhotoReadLock(page, 390)), []);
}));
