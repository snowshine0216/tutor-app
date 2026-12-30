import { expect, test, type Page } from '@playwright/test';
import { consoleErrors, pickPhoto, sheet, step } from './steps';

const LONG = 'Look carefully at the big colourful classroom picture and choose the best sentence for the blank space in the story.';

type FakeQ = { n: number; label: string; sentence: string; meaning: string; prompt: string; keywords: []; options: string[] };
const q = (n: number, label: string, sentence: string): FakeQ => ({
  n, label, sentence, meaning: `HIDDEN_${n}`, prompt: '试试看', keywords: [], options: ['A. cat', 'B. dog'],
});

const fullLesson = {
  id: 'j23-whole',
  subject: 'english',
  points: [{ text: 'Key Point: Read every word carefully.', explain: '先读知识点，再选题目。' }],
  questions: [
    q(1, '1', 'Draw a line from each word to what it means.'),
    q(2, '2(1)', 'Look at the picture. Which animal can swim very fast?'),
    q(3, '2(2)', 'Look at the picture. Which animal can fly very high?'),
    q(4, '3', 'What is your favourite colour?'),
    q(5, '4', LONG),
    q(6, '5', 'How many apples are on the table?'),
    q(7, '6', 'Where is the red pencil?'),
    q(8, '7', 'Who is reading a book in the library?'),
    q(9, '9', 'Read the sign and choose the right meaning.'),
    q(10, '10', 'Complete the sentence with am, is or are.'),
    q(11, '11', 'Which word sounds like cat?'),
    q(12, '12', 'Look at the clock and say the time.'),
    q(13, '13', 'Count the blue stars in the box.'),
    q(14, '14', 'Write one polite sentence to ask for water.'),
  ],
  skipped: ['8'],
};

const closeupLesson = {
  id: 'j23-closeup',
  subject: 'english',
  points: [],
  questions: [q(1, '8', 'Spell the missing word for the sunny weather.')],
  skipped: [],
};

const singleLesson = {
  id: 'j23-single',
  subject: 'english',
  points: [],
  questions: [q(1, '1', 'Only one question on this page.')],
  skipped: [],
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const list = (page: Page) => page.getByRole('region', { name: '题目列表' });
const noOverflow = async (page: Page, width: number) => {
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width);
};

const verifyList = async (page: Page, width: number) => {
  await expect(page.getByText('先学知识点', { exact: false })).toBeVisible();
  await expect(list(page)).toContainText('共 15 题');
  await expect(list(page).getByRole('button', { name: /第 2\(1\) 题.*…swim very fast/ })).toBeVisible();
  await expect(list(page).getByRole('button', { name: /第 2\(2\) 题.*…fly very high/ })).toBeVisible();
  await expect(list(page).getByText('第 8 题 · 没读清楚')).toBeVisible();
  await expect(page.locator('.question-card')).toBeHidden();
  await expect(page.getByText('HIDDEN_1')).toHaveCount(0);
  const heights = await list(page).locator('button.q-row').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate('window.scrollY')).toBe(0);
  await noOverflow(page, width);
};

const openSevenAndNext = async (page: Page, width: number) => {
  await list(page).getByRole('button', { name: /第 7 题/ }).click();
  await expect(page.locator('.question-card .original')).toHaveText('Who is reading a book in the library?');
  await expect(page.locator('.question-card h3')).toBeFocused();
  await expect(button(page, '回到题目列表')).toBeVisible();
  await page.getByLabel('继续提问').fill('library 是什么意思？');
  await button(page, '下一题').click();
  await expect(page.locator('.question-card .original')).toHaveText('Read the sign and choose the right meaning.');
  await noOverflow(page, width);
};

const backAndKeepState = async (page: Page, width: number) => {
  await button(page, '回到题目列表').click();
  await expect(list(page)).toBeVisible();
  await expect(list(page).getByRole('button', { name: /第 9 题/ })).toBeFocused();
  await expect(list(page).locator('.q-row-seen')).toHaveCount(2);
  await expect(list(page).getByRole('button', { name: /第 7 题/ })).toContainText('看过');
  await expect(list(page).getByRole('button', { name: /第 9 题/ })).toContainText('看过');
  await list(page).getByRole('button', { name: /第 7 题/ }).click();
  await expect(page.getByLabel('继续提问')).toHaveValue('library 是什么意思？');
  await button(page, '回到题目列表').click();
  await page.getByRole('tab', { name: '练一练' }).click();
  await page.getByRole('tab', { name: '拍照读题' }).click();
  await expect(list(page).locator('.q-row-seen')).toHaveCount(2);
  await noOverflow(page, width);
};

const retakeFailThenOrdinary = async (page: Page, state: { mode: string }) => {
  state.mode = 'fail';
  await list(page).locator('.q-row-skipped input[type=file]:not([capture])').setInputFiles(sheet('sheet-1.png'));
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(button(page, '回到整页题目')).toBeVisible();
  await expect(page.getByLabel('想看哪一题？')).toHaveValue('8');
  state.mode = 'closeup';
  await page.locator('.photo-desk input[type=file][capture]').setInputFiles(sheet('sheet-1.png'));
  await expect(button(page, '回到整页题目')).toHaveCount(0);
  await expect(page.locator('.question-card .original')).toHaveText('Spell the missing word for the sunny weather.');
  state.mode = 'whole';
  await page.getByLabel('想看哪一题？').fill('');
  await page.locator('.photo-desk input[type=file]:not([capture])').setInputFiles(sheet('sheet-7.png'));
  await expect(list(page)).toContainText('共 15 题');
};

const retakeAndRestore = async (page: Page, width: number, state: { mode: string; reads: number }) => {
  await retakeFailThenOrdinary(page, state);
  state.mode = 'closeup';
  await list(page).locator('.q-row-skipped input[type=file]:not([capture])').setInputFiles(sheet('sheet-1.png'));
  await expect(page.locator('.question-card .original')).toHaveText('Spell the missing word for the sunny weather.');
  await button(page, '重新识别').click();
  await expect(button(page, '回到整页题目')).toBeVisible();
  const readsBefore = state.reads;
  await button(page, '回到整页题目').click();
  expect(state.reads).toBe(readsBefore);
  await expect(button(page, '回到整页题目')).toHaveCount(0);
  await expect(list(page)).toContainText('共 15 题');
  await expect(list(page).getByRole('button', { name: /第 7 题/ })).toContainText('看过');
  await expect(list(page).getByRole('button', { name: /第 9 题/ })).toContainText('看过');
  await expect(page.getByLabel('想看哪一题？')).toHaveValue('');
  await noOverflow(page, width);
};

const focusAndSingle = async (page: Page, width: number, state: { mode: string }) => {
  const speaks: string[] = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/speak') speaks.push(r.url()); });
  state.mode = 'whole';
  await page.getByLabel('想看哪一题？').fill('第 2(2) 题');
  await button(page, '重新识别').click();
  await expect(page.locator('.question-card .original')).toHaveText('Look at the picture. Which animal can fly very high?');
  await expect(button(page, '回到题目列表')).toBeVisible();
  expect(speaks).toEqual([]);

  state.mode = 'single';
  await page.getByLabel('想看哪一题？').fill('');
  await pickPhoto(page, 'sheet-1.png');
  await expect(page.locator('.question-card .original')).toHaveText('Only one question on this page.');
  await expect(list(page)).toHaveCount(0);
  await expect(button(page, '回到题目列表')).toHaveCount(0);
  await noOverflow(page, width);
};

const longPageFollowUp = async (page: Page, width: number) => {
  // Hit the real /api/read and /api/read/ask routes so the server's order-list limit (30) is exercised end to end.
  await page.unroute('**/api/read');
  await page.getByLabel('想看哪一题？').fill('');
  await pickPhoto(page, 'read-24.png');
  await expect(list(page)).toContainText('共 24 题');
  await expect(list(page).locator('button.q-row')).toHaveCount(24);
  await list(page).getByRole('button', { name: /第 24 题/ }).click();
  await expect(page.locator('.question-card .original')).toHaveText('Read each word on the last question carefully.');
  const askRes = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/read/ask');
  await page.getByLabel('继续提问').fill('each 是什么意思？');
  await button(page, '提问').click();
  const res = await askRes;
  expect(res.status()).toBe(200);
  expect(res.request().postDataJSON().order).toHaveLength(24);
  await expect(page.getByText('each 是每一个。你能指指每一个单词吗？')).toBeVisible();
  await button(page, '回到题目列表').click();
  await expect(list(page)).toContainText('共 24 题');
  await expect(list(page).getByRole('button', { name: /第 24 题/ })).toBeFocused();
  await expect(list(page).getByRole('button', { name: /第 24 题/ })).toContainText('看过');
  await noOverflow(page, width);
};

const setupPage = async (page: Page, width: number, state: { mode: string; reads: number }) => {
  const errors = consoleErrors(page);
  await page.setViewportSize({ width, height: 844 });
  await page.route('**/api/read', (route) => {
    state.reads += 1;
    if (state.mode === 'fail') return route.fulfill({ status: 500, json: { error: 'boom' } });
    if (state.mode === 'closeup') return route.fulfill({ json: closeupLesson });
    if (state.mode === 'single') return route.fulfill({ json: singleLesson });
    return route.fulfill({ json: fullLesson });
  });
  return errors;
};

const ERR_READ_500 = [
  'HTTP 500 /api/read',
  expect.stringMatching(/^console: Failed to load resource:.*500/),
];

const finishErrors = (errors: string[]) => {
  expect(errors).toEqual(ERR_READ_500);
};

test('J23 question list at 1280px', async ({ page }, info) => {
  const state = { mode: 'whole', reads: 0 };
  const errors = await setupPage(page, 1280, state);
  await step(page, info, 1, 'list-1280', async () => { await page.goto('/read'); await pickPhoto(page, 'sheet-7.png'); await verifyList(page, 1280); });
  await step(page, info, 2, 'open-and-next-1280', () => openSevenAndNext(page, 1280));
  await step(page, info, 3, 'back-seen-kept-1280', () => backAndKeepState(page, 1280));
  await step(page, info, 4, 'retake-and-restore-1280', () => retakeAndRestore(page, 1280, state));
  await step(page, info, 5, 'focus-and-single-1280', () => focusAndSingle(page, 1280, state));
  await step(page, info, 6, 'long-page-24-1280', () => longPageFollowUp(page, 1280));
  finishErrors(errors);
});

test('J23 question list at 390px', async ({ page }, info) => {
  const state = { mode: 'whole', reads: 0 };
  const errors = await setupPage(page, 390, state);
  await step(page, info, 1, 'list-390', async () => { await page.goto('/read'); await pickPhoto(page, 'sheet-7.png'); await verifyList(page, 390); });
  await step(page, info, 2, 'open-and-next-390', () => openSevenAndNext(page, 390));
  await step(page, info, 3, 'back-seen-kept-390', () => backAndKeepState(page, 390));
  await step(page, info, 4, 'retake-and-restore-390', () => retakeAndRestore(page, 390, state));
  await step(page, info, 5, 'focus-and-single-390', () => focusAndSingle(page, 390, state));
  await step(page, info, 6, 'long-page-24-390', () => longPageFollowUp(page, 390));
  finishErrors(errors);
});
