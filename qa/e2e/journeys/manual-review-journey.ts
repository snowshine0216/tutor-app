import { expect, type Page, type TestInfo } from '@playwright/test';
import { step } from './steps';
import { expectReceipt, expectSingleAttempt, openQuestion, rowsFor } from './reading-receipts';

type Ctx = { page: Page; info: TestInfo };
const save = ({ page }: Ctx) => page.getByRole('button', { name: /^记为待复习题/ }).click();
const practice = ({ page }: Ctx) => page.locator('.study-later').getByRole('button', { name: '生成练习单' });
const button = ({ page }: Ctx, name: string) => page.getByRole('button', { name, exact: true });
const card = ({ page }: Ctx) => page.locator('.question-card .original');

const navigateAwayAndBack = async (c: Ctx, q: string) => {
  const { page } = c;
  await button(c, '下一题').click();
  await expect(card(c)).not.toHaveText(q);
  await expectReceipt(page, 'none');
  await button(c, '上一步').click();
  await expect(card(c)).toHaveText(q);
  await expectReceipt(page, 'manual'); // the observed bug read 自动 here
  await expect(practice(c)).toBeVisible();
  await button(c, '下一题').click();
  await button(c, '上一步').click();
  await expectReceipt(page, 'manual');
  await expectSingleAttempt(page, q);
};

const manualSaveAndReturn = async (c: Ctx) => {
  const { page, info } = c;
  const q = await openQuestion(page, 's19-english-fills.png', '第2题');
  await expectReceipt(page, 'none');
  await save(c);
  await expectReceipt(page, 'manual');
  await expect(practice(c)).toBeVisible();
  await expectSingleAttempt(page, q);
  await step(page, info, 2, 'navigate-away-and-back', () => navigateAwayAndBack(c, q));
};

type Fake = { status: number; json: unknown };
const failuresFor = (q: string): Fake[] => {
  const wrongPage = { saved: true, id: 'another-lesson', mistake: { saved: true, status: 'review', n: 1, question: q, failCount: 1, updated: false } };
  return [
    { status: 500, json: { error: 'db fail' } }, { status: 409, json: { saved: false, code: 'not_recorded', retryable: true } },
    { status: 404, json: { code: 'expired' } }, { status: 200, json: { saved: true } }, { status: 200, json: wrongPage },
  ];
};

const expectSaveFails = async (c: Ctx, q: string) => {
  const { page } = c;
  await save(c);
  await expect(page.locator('.study-later').getByRole('alert')).toContainText('没能记下来');
  await expectReceipt(page, 'none');
  await expect(practice(c)).toHaveCount(0);
  expect(await rowsFor(page, q)).toHaveLength(0);
};

const failedSaveThenRetry = async (c: Ctx) => {
  const { page } = c;
  const q = await openQuestion(page, 's21-two-passages.png', '20'); // the second numbered passage
  let fake: Fake | null = null;
  await page.route('**/api/read/review', route => (fake ? route.fulfill(fake) : route.continue()));
  for (const failure of failuresFor(q)) {
    fake = failure;
    await expectSaveFails(c, q);
  }
  fake = null;
  await save(c); // the retry reaches the server once
  await expectReceipt(page, 'manual');
  await expectSingleAttempt(page, q);
};

export const manualReviewReceipt = async (page: Page, info: TestInfo) => {
  const c = { page, info };
  await step(page, info, 1, 'manual-save-and-return', () => manualSaveAndReturn(c));
  await step(page, info, 6, 'failed-save-then-retry', () => failedSaveThenRetry(c));
};
