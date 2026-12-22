// J11 manual-review-receipt (reading.receipt.source): each scenario owns a question no earlier journey touched, so attempts
// are counted exactly. Steps keep their numbers and names; step 2 runs inside step 1 and step 4 inside step 3, as before.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { step } from './steps';
import { prepareReadingActions } from './reading-actions';
import { sayLine } from './mic';
import { askText, expectReceipt, heldHelpReceipts, expectSingleAttempt, openQuestion, rowsFor } from './reading-receipts';

type Ctx = { page: Page; info: TestInfo };
const save = ({ page }: Ctx) => page.getByRole('button', { name: /^记为待复习题/ }).click();
const practice = ({ page }: Ctx) => page.locator('.study-later').getByRole('button', { name: '生成练习单' });
const button = ({ page }: Ctx, name: string) => page.getByRole('button', { name, exact: true });
const card = ({ page }: Ctx) => page.locator('.question-card .original');

type Voice = Awaited<ReturnType<typeof heldHelpReceipts>>;

// The child asks for help by voice; the server saves it and emits its help receipt, which the proxy holds.
const helpReceiptHeld = async (c: Ctx, voice: Voice) => {
  const { page } = c;
  await button(c, '语音追问').click();
  await expect(page.getByText('我在听，你说吧。')).toBeVisible();
  await sayLine(page, 'tian.wav');
  await expect.poll(voice.held, { message: 'the server emitted no help receipt (mistakeSaved, status help) for the spoken help question' }).toBe(1);
  expect(await voice.processed(), 'the page has not seen the held receipt').toBe(0);
  await expectReceipt(page, 'none');
};

const manualThenLateHelp = async (c: Ctx, q: string, voice: Voice) => {
  const { page } = c;
  await helpReceiptHeld(c, voice);
  await save(c);
  await expectReceipt(page, 'manual');
  await expect(practice(c)).toBeVisible();
  await expectSingleAttempt(page, q);
  // The server's own help receipt, emitted before the manual save and delivered after it, never overwrites 已手动.
  voice.release();
  await expect.poll(voice.processed, { message: 'the page dispatched the released help receipt' }).toBe(1);
  await expect(page.getByText(/已(?:手动|自动)加入学习情况/)).toHaveCount(1);
  await expectReceipt(page, 'manual');
  await expectSingleAttempt(page, q);
  expect((await rowsFor(page, q))[0]).toMatchObject({ right: false, err: 'review' }); // the stored status is still manual
};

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

const freshManualThenLateHelp = async (c: Ctx) => {
  const { page, info } = c;
  await prepareReadingActions(page);
  const voice = await heldHelpReceipts(page);
  const q = await openQuestion(page, 's19-english-fills.png', '第2题');
  await expectReceipt(page, 'none');
  await manualThenLateHelp(c, q, voice);
  await button(c, '结束语音').click();
  await step(page, info, 2, 'navigate-away-and-back', () => navigateAwayAndBack(c, q));
};

const automaticAlone = async (c: Ctx) => {
  const { page, info } = c;
  const q = await openQuestion(page, 's19-english-fills.png', '第3题');
  await askText(page, '什么意思呀？');
  await expectReceipt(page, 'auto');
  await expect(practice(c)).toHaveCount(0);
  await expectSingleAttempt(page, q);
  await step(page, info, 4, 'automatic-then-manual', async () => {
    await save(c);
    await expectReceipt(page, 'manual');
    await expectSingleAttempt(page, q);
  });
};

const helpCorrectManual = async (c: Ctx) => {
  const { page } = c;
  const q = await openQuestion(page, 's21-two-passages.png');
  await askText(page, '什么意思呀？');
  await expectReceipt(page, 'auto');
  await askText(page, 'Mia');
  await expectReceipt(page, 'none'); // resolved clears the provisional notice
  await save(c);
  await expectReceipt(page, 'manual');
  await expectSingleAttempt(page, q);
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
  await step(page, info, 1, 'fresh-manual-then-late-help', () => freshManualThenLateHelp(c));
  await step(page, info, 3, 'automatic-alone', () => automaticAlone(c));
  await step(page, info, 5, 'help-correct-manual', () => helpCorrectManual(c));
  await step(page, info, 6, 'failed-save-then-retry', () => failedSaveThenRetry(c));
};
